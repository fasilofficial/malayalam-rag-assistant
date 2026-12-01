/**
 * Unicode-aware BM25 keyword search supporting Malayalam (\p{L}\p{M}) and English.
 */
export function tokenizeUnicode(text: string): string[] {
  const matches = text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu);
  return matches ? matches : [];
}

export interface Bm25Document {
  id: string;
  content: string;
}

export interface Bm25Result {
  id: string;
  score: number;
}

export function searchBm25(
  query: string,
  documents: Bm25Document[],
  topK: number,
  k1 = 1.5,
  b = 0.75
): Bm25Result[] {
  if (documents.length === 0) return [];
  const queryTokens = tokenizeUnicode(query);
  if (queryTokens.length === 0) return [];

  const N = documents.length;
  const docTokensList: string[][] = [];
  const docTermFreqs: Array<Map<string, number>> = [];
  const docLengths: number[] = [];
  const df = new Map<string, number>();

  let totalLength = 0;

  for (const doc of documents) {
    const tokens = tokenizeUnicode(doc.content);
    docTokensList.push(tokens);
    docLengths.push(tokens.length);
    totalLength += tokens.length;

    const tf = new Map<string, number>();
    const seen = new Set<string>();
    for (const token of tokens) {
      tf.set(token, (tf.get(token) || 0) + 1);
      if (!seen.has(token)) {
        seen.add(token);
        df.set(token, (df.get(token) || 0) + 1);
      }
    }
    docTermFreqs.push(tf);
  }

  const avgdl = totalLength / N || 1;
  const uniqueQueryTokens = Array.from(new Set(queryTokens));

  const results: Bm25Result[] = [];

  for (let i = 0; i < N; i++) {
    const tfMap = docTermFreqs[i];
    const dl = docLengths[i];
    let score = 0;

    for (const term of uniqueQueryTokens) {
      const termFreq = tfMap.get(term) || 0;
      if (termFreq === 0) continue;

      const docFreq = df.get(term) || 0;
      const idf = Math.log((N - docFreq + 0.5) / (docFreq + 0.5) + 1);
      const numerator = termFreq * (k1 + 1);
      const denominator = termFreq + k1 * (1 - b + b * (dl / avgdl));
      score += idf * (numerator / denominator);
    }

    if (score > 0) {
      results.push({ id: documents[i].id, score });
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, topK);
}
