import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";

export async function GET() {
  try {
    const config = getConfig();
    const db = getDb();

    const docRow = db
      .prepare("SELECT COUNT(*) as count FROM documents WHERE status = 'indexed'")
      .get() as { count: number };
    const chunkRow = db
      .prepare("SELECT COUNT(*) as count FROM chunks")
      .get() as { count: number };

    const apiKeyConfigured =
      Boolean(config.groqApiKey) &&
      config.groqApiKey !== "your_groq_api_key_here";

    return NextResponse.json({
      status: "ok",
      groq_configured: apiKeyConfigured,
      groq_model: config.groqModel,
      embedding_model: config.embeddingModel,
      top_k: config.topK,
      indexed_documents: docRow?.count || 0,
      total_chunks: chunkRow?.count || 0,
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: String(err) },
      { status: 500 }
    );
  }
}
