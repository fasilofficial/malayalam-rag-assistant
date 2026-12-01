import path from "node:path";
import fs from "node:fs";

export interface AppConfig {
  groqApiKey: string;
  groqModel: string;
  embeddingModel: string;
  vectorStorePath: string;
  uploadDir: string;
  databasePath: string;
  datasetDir: string;
  topK: number;
  chunkSize: number;
  chunkOverlap: number;
}

export function getConfig(): AppConfig {
  const root = process.cwd();
  const resolveDir = (envVal: string | undefined, fallback: string) =>
    path.resolve(root, envVal && envVal.trim() ? envVal.trim() : fallback);

  const vectorStorePath = resolveDir(process.env.VECTOR_STORE_PATH, "./data/vectors");
  const uploadDir = resolveDir(process.env.UPLOAD_DIR, "./data/uploads");
  const databasePath = resolveDir(process.env.DATABASE_PATH, "./data/app.db");
  const datasetDir = resolveDir(process.env.DATASET_DIR, "./data/datasets");

  // Ensure storage directories exist
  for (const dir of [vectorStorePath, uploadDir, datasetDir, path.dirname(databasePath)]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return {
    groqApiKey: (process.env.GROQ_API_KEY || "").trim(),
    groqModel: (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim(),
    embeddingModel: (process.env.EMBEDDING_MODEL || "Xenova/multilingual-e5-base").trim(),
    vectorStorePath,
    uploadDir,
    databasePath,
    datasetDir,
    topK: Math.max(1, parseInt(process.env.TOP_K || "5", 10) || 5),
    chunkSize: Math.max(100, parseInt(process.env.CHUNK_SIZE || "500", 10) || 500),
    chunkOverlap: Math.max(0, parseInt(process.env.CHUNK_OVERLAP || "100", 10) || 100),
  };
}
