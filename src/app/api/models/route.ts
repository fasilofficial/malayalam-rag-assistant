import { NextResponse } from "next/server";
import Groq from "groq-sdk";
import { getConfig } from "@/lib/config";

const FALLBACK_GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-2.5-flash-lite",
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
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(
          config.geminiApiKey
        )}`,
        { signal: AbortSignal.timeout(10000) }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          models?: Array<{
            name?: string;
            supportedGenerationMethods?: string[];
          }>;
        };
        const liveGemini = (data.models || [])
          .filter(
            (m) =>
              m.name &&
              m.supportedGenerationMethods?.includes("generateContent") &&
              !m.name.includes("embedding") &&
              !m.name.includes("aqa")
          )
          .map((m) => String(m.name).replace(/^models\//, ""))
          .sort((a, b) => {
            if (a === "gemini-3.5-flash-lite") return -1;
            if (b === "gemini-3.5-flash-lite") return 1;
            return b.localeCompare(a);
          });
        models.push(...(liveGemini.length > 0 ? liveGemini : FALLBACK_GEMINI_MODELS));
      } else {
        models.push(...FALLBACK_GEMINI_MODELS);
      }
    } catch {
      models.push(...FALLBACK_GEMINI_MODELS);
    }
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
