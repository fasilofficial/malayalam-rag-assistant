import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { getConfig } from "@/lib/config";

const PREFERRED_ORDER = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "qwen/qwen3-32b",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
];

function modelRank(id: string): number {
  const idx = PREFERRED_ORDER.indexOf(id);
  if (idx !== -1) return idx;
  if (id.toLowerCase().includes("allam")) return 999;
  return 100;
}

export async function GET() {
  const config = getConfig();

  if (
    !config.groqApiKey ||
    config.groqApiKey === "your_groq_api_key_here"
  ) {
    return NextResponse.json({
      models: [],
      configured_model: config.groqModel,
      error: "GROQ_API_KEY is not configured.",
    });
  }

  try {
    const client = new Groq({ apiKey: config.groqApiKey, timeout: 15000 });
    const list = await client.models.list();

    const models = (list.data || [])
      .filter((m) => {
        const id = (m.id || "").toLowerCase();
        return (
          !id.includes("whisper") &&
          !id.includes("tts") &&
          !id.includes("guard") &&
          !id.includes("playai")
        );
      })
      .map((m) => m.id)
      .sort((a, b) => {
        const ra = modelRank(a);
        const rb = modelRank(b);
        if (ra !== rb) return ra - rb;
        return a.localeCompare(b);
      });

    return NextResponse.json({
      models,
      configured_model: config.groqModel,
    });
  } catch (err) {
    return NextResponse.json({
      models: [],
      configured_model: config.groqModel,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
