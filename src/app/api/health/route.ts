import { NextResponse } from "next/server";
import { getConfig } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";

export async function GET() {
  try {
    const config = getConfig();
    const supabase = getSupabase();

    const [{ count: docCount }, { count: chunkCount }] = await Promise.all([
      supabase
        .from("documents")
        .select("*", { count: "exact", head: true })
        .eq("status", "indexed"),
      supabase.from("chunks").select("*", { count: "exact", head: true }),
    ]);

    const hasGroq =
      Boolean(config.groqApiKey) &&
      config.groqApiKey !== "your_groq_api_key_here";
    const hasGemini =
      Boolean(config.geminiApiKey) &&
      config.geminiApiKey !== "your_gemini_api_key_here";

    return NextResponse.json({
      status: "ok",
      groq_configured: hasGroq || hasGemini,
      gemini_configured: hasGemini,
      groq_model: hasGemini ? config.geminiModel : config.groqModel,
      embedding_model: config.embeddingModel,
      top_k: config.topK,
      indexed_documents: docCount || 0,
      total_chunks: chunkCount || 0,
    });
  } catch (err) {
    return NextResponse.json(
      { status: "error", error: String(err) },
      { status: 500 }
    );
  }
}
