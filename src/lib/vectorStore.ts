import fs from "node:fs";
import path from "node:path";
import { getConfig } from "./config";

export interface VectorEntry {
  chunkId: string;
  documentId: string;
  embedding: number[];
}

const globalForVectors = globalThis as unknown as {
  __vectorIndex?: VectorEntry[];
};

function getVectorFilePath(): string {
  const config = getConfig();
  return path.join(config.vectorStorePath, "vectors.json");
}

function loadVectorIndex(): VectorEntry[] {
  if (globalForVectors.__vectorIndex) {
    return globalForVectors.__vectorIndex;
  }

  const filePath = getVectorFilePath();
  if (!fs.existsSync(filePath)) {
    globalForVectors.__vectorIndex = [];
    return globalForVectors.__vectorIndex;
  }

  try {
    const raw = fs.readFileSync(filePath, "utf-8");
    const parsed = JSON.parse(raw);
    globalForVectors.__vectorIndex = Array.isArray(parsed) ? parsed : [];
  } catch {
    globalForVectors.__vectorIndex = [];
  }

  return globalForVectors.__vectorIndex;
}

function saveVectorIndex(entries: VectorEntry[]): void {
  globalForVectors.__vectorIndex = entries;
  const filePath = getVectorFilePath();
  fs.writeFileSync(filePath, JSON.stringify(entries), "utf-8");
}

export function addVectors(newEntries: VectorEntry[]): void {
  const current = loadVectorIndex();
  const filtered = current.filter(
    (e) => !newEntries.some((ne) => ne.chunkId === e.chunkId)
  );
  saveVectorIndex([...filtered, ...newEntries]);
}

export function deleteVectorsByDocumentId(documentId: string): void {
  const current = loadVectorIndex();
  const remaining = current.filter((e) => e.documentId !== documentId);
  saveVectorIndex(remaining);
}

function dotProduct(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

export function searchVectors(
  queryEmbedding: number[],
  topK: number
): Array<{ chunkId: string; documentId: string; score: number }> {
  const entries = loadVectorIndex();
  if (entries.length === 0) return [];

  const scored = entries.map((entry) => ({
    chunkId: entry.chunkId,
    documentId: entry.documentId,
    score: dotProduct(queryEmbedding, entry.embedding),
  }));

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topK);
}
