import path from "node:path";
import crypto from "node:crypto";
import * as cheerio from "cheerio";
import { extractText } from "unpdf";
import { getConfig } from "./config";
import { getSupabase } from "./supabase";
import { chunkPages, PageText } from "./chunker";
import { embedPassages } from "./embeddings";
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
      `Failed to extract text from PDF: ${
        err instanceof Error ? err.message : String(err)
      }`,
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
      throw new IngestionError(`Failed to fetch URL (HTTP ${res.status}).`, 400);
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
  const mainText = (
    $("main").text() ||
    $("article").text() ||
    $("body").text() ||
    ""
  )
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
  const supabase = getSupabase();

  const chunks = chunkPages(pages, config.chunkSize, config.chunkOverlap);
  if (chunks.length === 0) {
    throw new IngestionError(
      "Document produced zero text chunks after cleaning.",
      400
    );
  }

  let embeddings: number[][];
  try {
    embeddings = await embedPassages(chunks.map((c) => c.content));
  } catch (err) {
    throw new IngestionError(
      `Embedding generation failed: ${
        err instanceof Error ? err.message : String(err)
      }`,
      500
    );
  }

  // Delete old chunks for this document before inserting new ones
  await supabase.from("chunks").delete().eq("document_id", doc.id);

  const chunkRows = chunks.map((chunk, i) => ({
    id: `${doc.id}_chunk_${chunk.chunkIndex}`,
    document_id: doc.id,
    chunk_index: chunk.chunkIndex,
    content: chunk.content,
    page_number: chunk.pageNumber,
    metadata_json: {
      document_id: doc.id,
      document_name: doc.name,
      department: doc.department,
      category: doc.category,
      source_url: doc.source_url,
      page_number: chunk.pageNumber,
      language: doc.language,
    },
    embedding: embeddings[i],
  }));

  const { error: insertErr } = await supabase.from("chunks").insert(chunkRows);
  if (insertErr) {
    throw new IngestionError(
      `Failed to store chunks in Supabase: ${insertErr.message}`,
      500
    );
  }

  const { error: updateErr } = await supabase
    .from("documents")
    .update({ status: "indexed", chunk_count: chunks.length, error_message: "" })
    .eq("id", doc.id);

  if (updateErr) {
    throw new IngestionError(
      `Failed to update document status: ${updateErr.message}`,
      500
    );
  }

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
  const supabase = getSupabase();

  const ext = path.extname(params.originalFilename).toLowerCase();
  if (ext !== ".pdf" && ext !== ".txt") {
    throw new IngestionError(
      "Invalid file format. Only PDF (.pdf) and TXT (.txt) documents are supported.",
      400
    );
  }

  const docType = ext === ".pdf" ? "pdf" : "txt";
  const docId = crypto.randomUUID();

  const pages =
    docType === "pdf"
      ? await extractPagesFromPdf(params.fileBuffer)
      : extractPagesFromTxt(params.fileBuffer);

  const rawText = JSON.stringify(pages);

  const doc: DocumentRecord = {
    id: docId,
    name: (params.name || params.originalFilename).trim(),
    department: (params.department || "").trim(),
    category: (params.category || "").trim(),
    source_url: (params.sourceUrl || "").trim(),
    language: (params.language || "Malayalam/English").trim(),
    doc_type: docType,
    file_path: params.originalFilename,
    status: "processing",
    chunk_count: 0,
    error_message: "",
    created_at: new Date().toISOString(),
  };

  const { error: docErr } = await supabase.from("documents").insert({
    ...doc,
    raw_text: rawText,
  });

  if (docErr) {
    throw new IngestionError(
      `Failed to save document metadata: ${docErr.message}`,
      500
    );
  }

  try {
    return await indexPagesForDocument(doc, pages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase
      .from("documents")
      .update({ status: "error", error_message: msg })
      .eq("id", doc.id);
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
  const supabase = getSupabase();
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

  const { error: docErr } = await supabase.from("documents").insert({
    ...doc,
    raw_text: JSON.stringify(pages),
  });

  if (docErr) {
    throw new IngestionError(
      `Failed to save document metadata: ${docErr.message}`,
      500
    );
  }

  try {
    return await indexPagesForDocument(doc, pages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase
      .from("documents")
      .update({ status: "error", error_message: msg })
      .eq("id", doc.id);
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

  const supabase = getSupabase();
  const docId = crypto.randomUUID();
  const pages: PageText[] = [{ pageNumber: null, text: trimmedText }];

  const doc: DocumentRecord = {
    id: docId,
    name: docName,
    department: (params.department || "").trim(),
    category: (params.category || "").trim(),
    source_url: (params.sourceUrl || "").trim(),
    language: (params.language || "Malayalam/English").trim(),
    doc_type: "txt",
    file_path: "pasted_text",
    status: "processing",
    chunk_count: 0,
    error_message: "",
    created_at: new Date().toISOString(),
  };

  const { error: docErr } = await supabase.from("documents").insert({
    ...doc,
    raw_text: JSON.stringify(pages),
  });

  if (docErr) {
    throw new IngestionError(
      `Failed to save document metadata: ${docErr.message}`,
      500
    );
  }

  try {
    return await indexPagesForDocument(doc, pages);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase
      .from("documents")
      .update({ status: "error", error_message: msg })
      .eq("id", doc.id);
    throw err;
  }
}

export async function reindexDocumentById(
  documentId: string
): Promise<DocumentRecord> {
  const supabase = getSupabase();
  const { data: doc, error } = await supabase
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .single();

  if (error || !doc) {
    throw new IngestionError("Document not found.", 404);
  }

  let pages: PageText[] = [];
  if (doc.doc_type === "url") {
    const res = await extractPagesFromUrl(doc.source_url);
    pages = res.pages;
  } else if (doc.raw_text) {
    try {
      pages = JSON.parse(doc.raw_text) as PageText[];
    } catch {
      pages = [{ pageNumber: null, text: String(doc.raw_text) }];
    }
  } else {
    // Fallback: rebuild from existing chunks if raw_text wasn't stored during migration
    const { data: existingChunks } = await supabase
      .from("chunks")
      .select("content, page_number, chunk_index")
      .eq("document_id", documentId)
      .order("chunk_index", { ascending: true });

    if (!existingChunks || existingChunks.length === 0) {
      throw new IngestionError(
        "No stored text available to re-index this document.",
        404
      );
    }
    pages = existingChunks.map((c) => ({
      pageNumber: c.page_number ?? null,
      text: c.content,
    }));
  }

  return await indexPagesForDocument(doc as DocumentRecord, pages);
}

export async function deleteDocumentById(
  documentId: string
): Promise<boolean> {
  const supabase = getSupabase();
  const { data: doc } = await supabase
    .from("documents")
    .select("id")
    .eq("id", documentId)
    .single();

  if (!doc) return false;

  await supabase.from("chunks").delete().eq("document_id", documentId);
  await supabase.from("documents").delete().eq("id", documentId);
  return true;
}
