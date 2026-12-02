import path from "node:path";
import fs from "node:fs";

export interface AppConfig {
  groqApiKey: string;
  groqModel: string;
  geminiApiKey: string;
  geminiModel: string;
  embeddingModel: string;
  vectorStorePath: string;
  uploadDir: string;
  databasePath: string;
  datasetDir: string;
  topK: number;
  chunkSize: number;
  chunkOverlap: number;
}

function copyDirIfExists(src: string, dest: string) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirIfExists(srcPath, destPath);
    } else if (!fs.existsSync(destPath)) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function getConfig(): AppConfig {
  const root = process.cwd();
  const isVercel = process.env.VERCEL === "1";

  let vectorStorePath: string;
  let uploadDir: string;
  let databasePath: string;
  let datasetDir: string;

  if (isVercel) {
    // Vercel's deployed filesystem is read-only; seed bundled ./data into writable /tmp/data once per cold start
    const tmpData = "/tmp/data";
    const bundledData = path.resolve(root, "./data");
    if (!fs.existsSync(tmpData)) {
      copyDirIfExists(bundledData, tmpData);
    }
    vectorStorePath = path.join(tmpData, "vectors");
    uploadDir = path.join(tmpData, "uploads");
    databasePath = path.join(tmpData, "app.db");
    datasetDir = path.join(tmpData, "datasets");
  } else {
    const resolveDir = (envVal: string | undefined, fallback: string) =>
      path.resolve(root, envVal && envVal.trim() ? envVal.trim() : fallback);

    vectorStorePath = resolveDir(process.env.VECTOR_STORE_PATH, "./data/vectors");
    uploadDir = resolveDir(process.env.UPLOAD_DIR, "./data/uploads");
    databasePath = resolveDir(process.env.DATABASE_PATH, "./data/app.db");
    datasetDir = resolveDir(process.env.DATASET_DIR, "./data/datasets");
  }

  for (const dir of [vectorStorePath, uploadDir, datasetDir, path.dirname(databasePath)]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  return {
    groqApiKey: (process.env.GROQ_API_KEY || "").trim(),
    groqModel: (process.env.GROQ_MODEL || "llama-3.3-70b-versatile").trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || "").trim(),
    geminiModel: (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim(),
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
