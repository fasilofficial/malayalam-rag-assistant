import { getDb } from "./db";
import { embedQuery } from "./embeddings";
import { searchVectors } from "./vectorStore";
import { searchBm25 } from "./bm25";
import { RetrievedChunk, SourceCitation } from "./types";

interface ChunkRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  page_number: number | null;
  metadata_json: string;
}

function hydrateChunk(row: ChunkRow, score: number, vectorScore?: number, bm25Score?: number): RetrievedChunk {
  let meta: Record<string, unknown> = {};
  try {
    meta = JSON.parse(row.metadata_json);
  } catch {
    meta = {};
  }

  return {
    id: row.id,
    document_id: row.document_id,
    document_name: String(meta.document_name || "Unknown Document"),
    department: String(meta.department || ""),
    category: String(meta.category || ""),
    source_url: String(meta.source_url || ""),
    page_number: row.page_number ?? null,
    language: String(meta.language || ""),
    content: row.content,
    score,
    vector_score: vectorScore,
    bm25_score: bm25Score,
  };
}

export async function retrieveBasicRag(
  query: string,
  topK = 5
): Promise<RetrievedChunk[]> {
  const db = getDb();
  const queryEmbedding = await embedQuery(query);
  const vectorHits = searchVectors(queryEmbedding, topK);

  if (vectorHits.length === 0) return [];

  const getChunkStmt = db.prepare("SELECT * FROM chunks WHERE id = ?");
  const results: RetrievedChunk[] = [];

  for (const hit of vectorHits) {
    const row = getChunkStmt.get(hit.chunkId) as ChunkRow | undefined;
    if (row) {
      results.push(hydrateChunk(row, hit.score, hit.score, undefined));
    }
  }

  return results;
}

export async function retrieveHybridRag(
  query: string,
  topK = 5
): Promise<RetrievedChunk[]> {
  const db = getDb();
  const candidateK = Math.max(topK * 3, 15);

  // 1. Vector search
  const queryEmbedding = await embedQuery(query);
  const vectorHits = searchVectors(queryEmbedding, candidateK);

  // 2. BM25 keyword search over all chunks
  const allRows = db
    .prepare("SELECT id, content FROM chunks")
    .all() as Array<{ id: string; content: string }>;

  const bm25Hits = searchBm25(query, allRows, candidateK);

  // 3. Reciprocal Rank Fusion (RRF) with k = 60
  const RRF_K = 60;
  const rrfScores = new Map<
    string,
    { rrf: number; vectorScore?: number; bm25Score?: number }
  >();

  vectorHits.forEach((hit, index) => {
    const rank = index + 1;
    const current = rrfScores.get(hit.chunkId) || { rrf: 0 };
    current.rrf += 1 / (RRF_K + rank);
    current.vectorScore = hit.score;
    rrfScores.set(hit.chunkId, current);
  });

  bm25Hits.forEach((hit, index) => {
    const rank = index + 1;
    const current = rrfScores.get(hit.id) || { rrf: 0 };
    current.rrf += 1 / (RRF_K + rank);
    current.bm25Score = hit.score;
    rrfScores.set(hit.id, current);
  });

  const fused = Array.from(rrfScores.entries())
    .map(([chunkId, scores]) => ({
      chunkId,
      ...scores,
    }))
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, topK);

  const getChunkStmt = db.prepare("SELECT * FROM chunks WHERE id = ?");
  const results: RetrievedChunk[] = [];

  for (const item of fused) {
    const row = getChunkStmt.get(item.chunkId) as ChunkRow | undefined;
    if (row) {
      results.push(
        hydrateChunk(row, item.rrf, item.vectorScore, item.bm25Score)
      );
    }
  }

  return results;
}

export function extractCitations(chunks: RetrievedChunk[]): SourceCitation[] {
  const seen = new Set<string>();
  const citations: SourceCitation[] = [];

  for (const chunk of chunks) {
    const key = `${chunk.document_id}::${chunk.page_number ?? "none"}`;
    if (seen.has(key)) continue;
    seen.add(key);

    citations.push({
      document_id: chunk.document_id,
      document_name: chunk.document_name,
      department: chunk.department,
      category: chunk.category,
      page_number: chunk.page_number,
      source_url: chunk.source_url,
      score: Number(chunk.score.toFixed(4)),
      snippet:
        chunk.content.length > 180
          ? `${chunk.content.slice(0, 180)}...`
          : chunk.content,
    });
  }

  return citations;
}
