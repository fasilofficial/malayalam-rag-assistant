import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { getConfig } from "@/lib/config";

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.5-pro",
  "gemini-2.0-flash",
];

const PREFERRED_GROQ_ORDER = [
  "llama-3.3-70b-versatile",
  "openai/gpt-oss-120b",
  "meta-llama/llama-4-maverick-17b-128e-instruct",
  "meta-llama/llama-4-scout-17b-16e-instruct",
  "qwen/qwen3-32b",
  "openai/gpt-oss-20b",
  "llama-3.1-8b-instant",
];

function groqRank(id: string): number {
  const idx = PREFERRED_GROQ_ORDER.indexOf(id);
  if (idx !== -1) return idx;
  if (id.toLowerCase().includes("allam")) return 999;
  return 100;
}

export async function GET() {
  const config = getConfig();
  const hasGemini =
    Boolean(config.geminiApiKey) &&
    config.geminiApiKey !== "your_gemini_api_key_here";
  const hasGroq =
    Boolean(config.groqApiKey) &&
    config.groqApiKey !== "your_groq_api_key_here";

  const models: string[] = [];
  if (hasGemini) {
    models.push(...GEMINI_MODELS);
  }

  if (hasGroq) {
    try {
      const client = new Groq({ apiKey: config.groqApiKey, timeout: 15000 });
      const list = await client.models.list();
      const groqModels = (list.data || [])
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
          const ra = groqRank(a);
          const rb = groqRank(b);
          if (ra !== rb) return ra - rb;
          return a.localeCompare(b);
        });
      models.push(...groqModels);
    } catch {
      // Ignore Groq model list errors if Gemini is available
    }
  }

  return NextResponse.json({
    models,
    configured_model: hasGemini ? config.geminiModel : config.groqModel,
  });
}
