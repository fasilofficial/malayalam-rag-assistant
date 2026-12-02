import { getSupabase } from "./supabase";
import { embedQuery } from "./embeddings";
import { searchBm25 } from "./bm25";
import { RetrievedChunk, SourceCitation } from "./types";

interface SupabaseChunkRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  page_number: number | null;
  metadata_json: Record<string, unknown>;
  similarity?: number;
}

function hydrateChunk(
  row: SupabaseChunkRow,
  score: number,
  vectorScore?: number,
  bm25Score?: number
): RetrievedChunk {
  const meta =
    typeof row.metadata_json === "string"
      ? JSON.parse(row.metadata_json)
      : row.metadata_json || {};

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
  const supabase = getSupabase();
  const queryEmbedding = await embedQuery(query);

  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: queryEmbedding,
    match_count: topK,
  });

  if (error || !Array.isArray(data)) {
    throw new Error(
      `Vector retrieval failed: ${error?.message || "Unknown error"}`
    );
  }

  return (data as SupabaseChunkRow[]).map((row) =>
    hydrateChunk(row, row.similarity || 0, row.similarity || 0, undefined)
  );
}

export async function retrieveHybridRag(
  query: string,
  topK = 5
): Promise<RetrievedChunk[]> {
  const supabase = getSupabase();
  const candidateK = Math.max(topK * 3, 15);

  // 1. Vector search via pgvector RPC
  const queryEmbedding = await embedQuery(query);
  const { data: vectorData, error: vecErr } = await supabase.rpc(
    "match_chunks",
    {
      query_embedding: queryEmbedding,
      match_count: candidateK,
    }
  );

  if (vecErr) {
    throw new Error(`Vector retrieval failed: ${vecErr.message}`);
  }

  const vectorHits = (vectorData || []) as SupabaseChunkRow[];

  // 2. BM25 keyword search over chunks in Supabase
  const { data: allChunksData, error: chunksErr } = await supabase
    .from("chunks")
    .select("id, document_id, chunk_index, content, page_number, metadata_json");

  if (chunksErr) {
    throw new Error(`BM25 chunk fetch failed: ${chunksErr.message}`);
  }

  const allRows = (allChunksData || []) as SupabaseChunkRow[];
  const chunkMap = new Map<string, SupabaseChunkRow>();
  for (const row of allRows) {
    chunkMap.set(row.id, row);
  }

  const bm25Hits = searchBm25(
    query,
    allRows.map((r) => ({ id: r.id, content: r.content })),
    candidateK
  );

  // 3. Reciprocal Rank Fusion (RRF) with k = 60
  const RRF_K = 60;
  const rrfScores = new Map<
    string,
    { rrf: number; vectorScore?: number; bm25Score?: number }
  >();

  vectorHits.forEach((hit, index) => {
    const rank = index + 1;
    const current = rrfScores.get(hit.id) || { rrf: 0 };
    current.rrf += 1 / (RRF_K + rank);
    current.vectorScore = hit.similarity;
    rrfScores.set(hit.id, current);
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

  const results: RetrievedChunk[] = [];
  for (const item of fused) {
    const row = chunkMap.get(item.chunkId);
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
