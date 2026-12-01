import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import * as cheerio from "cheerio";
import { extractText } from "unpdf";
import { getConfig } from "./config";
import { getDb } from "./db";
import { chunkPages, PageText } from "./chunker";
import { embedPassages } from "./embeddings";
import { addVectors, deleteVectorsByDocumentId } from "./vectorStore";
import { DocumentRecord } from "./types";

export class IngestionError extends Error {
  public readonly statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "IngestionError";
    this.statusCode = statusCode;
  }
}

export async function extractPagesFromPdf(buffer: Buffer): Promise<PageText[]> {
  try {
    const result = await extractText(new Uint8Array(buffer), {
      mergePages: false,
    });
    const textPages = Array.isArray(result.text)
      ? result.text
      : [String(result.text || "")];

    const pages: PageText[] = textPages.map((t, idx) => ({
      pageNumber: idx + 1,
      text: t || "",
    }));

    const hasContent = pages.some((p) => p.text.trim().length > 0);
    if (!hasContent) {
      throw new IngestionError(
        "No extractable text found in PDF. The PDF may be a scanned image without an embedded text layer.",
        400
      );
    }
    return pages;
  } catch (err) {
    if (err instanceof IngestionError) throw err;
    throw new IngestionError(
      `Failed to extract text from PDF: ${err instanceof Error ? err.message : String(err)}`,
      400
    );
  }
}

export function extractPagesFromTxt(buffer: Buffer): PageText[] {
  const text = buffer.toString("utf-8");
  if (!text.trim()) {
    throw new IngestionError("The uploaded TXT file is empty.", 400);
  }
  return [{ pageNumber: null, text }];
}

export async function extractPagesFromUrl(
  url: string
): Promise<{ title: string; pages: PageText[] }> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new IngestionError("Invalid URL format.", 400);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new IngestionError(
      "Unsupported URL protocol. Only http:// and https:// URLs are supported.",
      400
    );
  }

  let html: string;
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        "User-Agent": "KeralaGovRAGResearchBot/1.0 (+local-research)",
      },
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) {
      throw new IngestionError(
        `Failed to fetch URL (HTTP ${res.status}).`,
        400
      );
    }
    const contentType = res.headers.get("content-type") || "";
    if (
      !contentType.includes("text/html") &&
      !contentType.includes("text/plain") &&
      !contentType.includes("application/xhtml")
    ) {
      throw new IngestionError(
        `Unsupported content type from URL: ${contentType}. Only HTML and plain text webpages are supported.`,
        400
      );
    }
    html = await res.text();
  } catch (err) {
    if (err instanceof IngestionError) throw err;
    throw new IngestionError(
      `Error fetching URL: ${err instanceof Error ? err.message : String(err)}`,
      400
    );
  }

  const $ = cheerio.load(html);
  const title = $("title").first().text().trim() || parsed.hostname;

  $("script, style, nav, footer, noscript, iframe, svg").remove();
  const mainText = ($("main").text() || $("article").text() || $("body").text() || "")
    .replace(/\s+\n/g, "\n")
    .trim();

  if (!mainText) {
    throw new IngestionError(
      "No readable text could be extracted from the webpage.",
      400
    );
  }

  return {
    title,
    pages: [{ pageNumber: null, text: mainText }],
  };
}

async function indexPagesForDocument(
  doc: DocumentRecord,
  pages: PageText[]
): Promise<DocumentRecord> {
  const config = getConfig();
  const db = getDb();

  const chunks = chunkPages(pages, config.chunkSize, config.chunkOverlap);
  if (chunks.length === 0) {
    throw new IngestionError(
      "Document produced zero text chunks after cleaning.",
      400
    );
  }

  // Generate local embeddings
  let embeddings: number[][];
  try {
    embeddings = await embedPassages(chunks.map((c) => c.content));
  } catch (err) {
    throw new IngestionError(
      `Embedding generation failed: ${err instanceof Error ? err.message : String(err)}`,
      500
    );
  }

  // Remove old chunks & vectors if re-indexing
  db.prepare("DELETE FROM chunks WHERE document_id = ?").run(doc.id);
  deleteVectorsByDocumentId(doc.id);

  const insertChunk = db.prepare(`
    INSERT INTO chunks (id, document_id, chunk_index, content, page_number, metadata_json)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const vectorEntries: Array<{
    chunkId: string;
    documentId: string;
    embedding: number[];
  }> = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const chunkId = `${doc.id}_chunk_${chunk.chunkIndex}`;
    const metadata = {
      document_id: doc.id,
      document_name: doc.name,
      department: doc.department,
      category: doc.category,
      source_url: doc.source_url,
      page_number: chunk.pageNumber,
      language: doc.language,
    };

    insertChunk.run(
      chunkId,
      doc.id,
      chunk.chunkIndex,
      chunk.content,
      chunk.pageNumber,
      JSON.stringify(metadata)
    );

    vectorEntries.push({
      chunkId,
      documentId: doc.id,
      embedding: embeddings[i],
    });
  }

  addVectors(vectorEntries);

  db.prepare(
    "UPDATE documents SET status = 'indexed', chunk_count = ?, error_message = '' WHERE id = ?"
  ).run(chunks.length, doc.id);

  return {
    ...doc,
    status: "indexed",
    chunk_count: chunks.length,
    error_message: "",
  };
}

export async function ingestUploadedFile(params: {
  fileBuffer: Buffer;
  originalFilename: string;
  name?: string;
  department?: string;
  category?: string;
  sourceUrl?: string;
  language?: string;
}): Promise<DocumentRecord> {
  const config = getConfig();
  const db = getDb();

  const ext = path.extname(params.originalFilename).toLowerCase();
  if (ext !== ".pdf" && ext !== ".txt") {
    throw new IngestionError(
      "Invalid file format. Only PDF (.pdf) and TXT (.txt) documents are supported.",
      400
    );
  }

  const docType = ext === ".pdf" ? "pdf" : "txt";
  const docId = crypto.randomUUID();
  const safeFilename = `${docId}_${params.originalFilename.replace(/[^a-zA-Z0-9._-]/g, "_")}`;
  const filePath = path.join(config.uploadDir, safeFilename);

  fs.writeFileSync(filePath, params.fileBuffer);

  const pages =
    docType === "pdf"
      ? await extractPagesFromPdf(params.fileBuffer)
      : extractPagesFromTxt(params.fileBuffer);

  const doc: DocumentRecord = {
    id: docId,
    name: (params.name || params.originalFilename).trim(),
    department: (params.department || "").trim(),
    category: (params.category || "").trim(),
    source_url: (params.sourceUrl || "").trim(),
    language: (params.language || "Malayalam/English").trim(),
    doc_type: docType,
    file_path: filePath,
    status: "processing",
    chunk_count: 0,
    error_message: "",
    created_at: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO documents (id, name, department, category, source_url, language, doc_type, file_path, status, chunk_count, error_message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    doc.id,
    doc.name,
    doc.department,
    doc.category,
    doc.source_url,
    doc.language,
    doc.doc_type,
    doc.file_path,
    doc.status,
    doc.chunk_count,
    doc.error_message,
    doc.created_at
  );

  try {
    return await indexPagesForDocument(doc, pages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      "UPDATE documents SET status = 'error', error_message = ? WHERE id = ?"
    ).run(msg, doc.id);
    throw err;
  }
}

export async function ingestWebpageUrl(params: {
  url: string;
  name?: string;
  department?: string;
  category?: string;
  language?: string;
}): Promise<DocumentRecord> {
  const db = getDb();
  const { title, pages } = await extractPagesFromUrl(params.url);

  const docId = crypto.randomUUID();
  const doc: DocumentRecord = {
    id: docId,
    name: (params.name || title).trim(),
    department: (params.department || "").trim(),
    category: (params.category || "").trim(),
    source_url: params.url.trim(),
    language: (params.language || "Malayalam/English").trim(),
    doc_type: "url",
    file_path: "",
    status: "processing",
    chunk_count: 0,
    error_message: "",
    created_at: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO documents (id, name, department, category, source_url, language, doc_type, file_path, status, chunk_count, error_message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    doc.id,
    doc.name,
    doc.department,
    doc.category,
    doc.source_url,
    doc.language,
    doc.doc_type,
    doc.file_path,
    doc.status,
    doc.chunk_count,
    doc.error_message,
    doc.created_at
  );

  try {
    return await indexPagesForDocument(doc, pages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      "UPDATE documents SET status = 'error', error_message = ? WHERE id = ?"
    ).run(msg, doc.id);
    throw err;
  }
}

export async function ingestPastedText(params: {
  text: string;
  name: string;
  department?: string;
  category?: string;
  sourceUrl?: string;
  language?: string;
}): Promise<DocumentRecord> {
  const trimmedText = params.text.trim();
  if (!trimmedText) {
    throw new IngestionError("Pasted text content cannot be empty.", 400);
  }
  const docName = params.name.trim();
  if (!docName) {
    throw new IngestionError("Document name is required.", 400);
  }

  const config = getConfig();
  const db = getDb();
  const docId = crypto.randomUUID();
  const safeFilename = `${docId}_pasted.txt`;
  const filePath = path.join(config.uploadDir, safeFilename);

  fs.writeFileSync(filePath, trimmedText, "utf-8");

  const doc: DocumentRecord = {
    id: docId,
    name: docName,
    department: (params.department || "").trim(),
    category: (params.category || "").trim(),
    source_url: (params.sourceUrl || "").trim(),
    language: (params.language || "Malayalam/English").trim(),
    doc_type: "txt",
    file_path: filePath,
    status: "processing",
    chunk_count: 0,
    error_message: "",
    created_at: new Date().toISOString(),
  };

  db.prepare(
    `INSERT INTO documents (id, name, department, category, source_url, language, doc_type, file_path, status, chunk_count, error_message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    doc.id,
    doc.name,
    doc.department,
    doc.category,
    doc.source_url,
    doc.language,
    doc.doc_type,
    doc.file_path,
    doc.status,
    doc.chunk_count,
    doc.error_message,
    doc.created_at
  );

  try {
    return await indexPagesForDocument(doc, [
      { pageNumber: null, text: trimmedText },
    ]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    db.prepare(
      "UPDATE documents SET status = 'error', error_message = ? WHERE id = ?"
    ).run(msg, doc.id);
    throw err;
  }
}

export async function reindexDocumentById(
  documentId: string
): Promise<DocumentRecord> {
  const db = getDb();
  const doc = db
    .prepare("SELECT * FROM documents WHERE id = ?")
    .get(documentId) as DocumentRecord | undefined;

  if (!doc) {
    throw new IngestionError("Document not found.", 404);
  }

  let pages: PageText[];
  if (doc.doc_type === "url") {
    const res = await extractPagesFromUrl(doc.source_url);
    pages = res.pages;
  } else {
    if (!doc.file_path || !fs.existsSync(doc.file_path)) {
      throw new IngestionError(
        "Original uploaded file is missing on disk and cannot be re-indexed.",
        404
      );
    }
    const buffer = fs.readFileSync(doc.file_path);
    pages =
      doc.doc_type === "pdf"
        ? await extractPagesFromPdf(buffer)
        : extractPagesFromTxt(buffer);
  }

  return await indexPagesForDocument(doc, pages);
}

export function deleteDocumentById(documentId: string): boolean {
  const db = getDb();
  const doc = db
    .prepare("SELECT * FROM documents WHERE id = ?")
    .get(documentId) as DocumentRecord | undefined;

  if (!doc) return false;

  if (doc.file_path && fs.existsSync(doc.file_path)) {
    try {
      fs.unlinkSync(doc.file_path);
    } catch {
      // Ignore file unlink failure
    }
  }

  deleteVectorsByDocumentId(documentId);
  db.prepare("DELETE FROM chunks WHERE document_id = ?").run(documentId);
  db.prepare("DELETE FROM documents WHERE id = ?").run(documentId);
  return true;
}
