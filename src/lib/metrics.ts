import { RetrievedChunk } from "./types";

export interface RetrievalMetrics {
  precision_at_k: number | null;
  recall_at_k: number | null;
  mrr: number | null;
}

/**
 * Computes Precision@K, Recall@K, and MRR when a ground-truth source_document
 * or reference_document_id is specified on the test question.
 */
export function computeRetrievalMetrics(
  chunks: RetrievedChunk[],
  sourceDocument?: string,
  referenceDocumentId?: string
): RetrievalMetrics {
  const targetName = (sourceDocument || "").trim().toLowerCase();
  const targetId = (referenceDocumentId || "").trim();

  if (!targetName && !targetId) {
    return { precision_at_k: null, recall_at_k: null, mrr: null };
  }

  if (chunks.length === 0) {
    return { precision_at_k: 0, recall_at_k: 0, mrr: 0 };
  }

  let relevantCount = 0;
  let firstRelevantRank: number | null = null;

  chunks.forEach((chunk, idx) => {
    const nameMatch =
      targetName &&
      chunk.document_name.trim().toLowerCase().includes(targetName);
    const idMatch = targetId && chunk.document_id === targetId;

    if (nameMatch || idMatch) {
      relevantCount++;
      if (firstRelevantRank === null) {
        firstRelevantRank = idx + 1;
      }
    }
  });

  return {
    precision_at_k: relevantCount / chunks.length,
    recall_at_k: relevantCount > 0 ? 1 : 0,
    mrr: firstRelevantRank !== null ? 1 / firstRelevantRank : 0,
  };
}
