import Groq from "groq-sdk";
import { getConfig } from "./config";
import { RetrievalMode, RetrievedChunk, SourceCitation } from "./types";

export interface AutoEvalResult {
  correctness: number;
  completeness: number;
  relevance: number;
  faithfulness: number | null;
  malayalam_quality: number;
  clarity: number;
  naturalness: number;
  grammar: number;
  terminology: number;
  citation_accuracy: number | null;
  hallucination_detected: boolean;
  failure_category: string;
  comments: string;
}

const VALID_FAILURE_CATEGORIES = new Set([
  "",
  "Incorrect answer",
  "Missing information",
  "Incorrect retrieval",
  "Poor Malayalam",
  "Unsupported claim",
  "Incorrect citation",
  "Query not understood",
  "Other",
]);

function clampScore(v: unknown, fallback = 3): number {
  const n = Number(v);
  if (Number.isFinite(n)) {
    return Math.max(1, Math.min(5, Math.round(n)));
  }
  return fallback;
}

export async function autoEvaluateResult(params: {
  question: string;
  language: string;
  reference_answer: string;
  expected_facts: string[];
  mode: RetrievalMode;
  generated_answer: string;
  retrieved_chunks: RetrievedChunk[];
  citations: SourceCitation[];
  error_status: string;
  modelOverride?: string;
}): Promise<AutoEvalResult> {
  const isLlmOnly = params.mode === "llm_only";

  // Deterministic handling if generation errored
  if (params.error_status || !params.generated_answer.trim()) {
    return {
      correctness: 1,
      completeness: 1,
      relevance: 1,
      faithfulness: isLlmOnly ? null : 1,
      malayalam_quality: 1,
      clarity: 1,
      naturalness: 1,
      grammar: 1,
      terminology: 1,
      citation_accuracy: isLlmOnly ? null : 1,
      hallucination_detected: false,
      failure_category: "Other",
      comments: `[Auto-Eval] Generation failed: ${params.error_status || "Empty answer"}`,
    };
  }

  const config = getConfig();
  const hasGemini =
    Boolean(config.geminiApiKey) &&
    config.geminiApiKey !== "your_gemini_api_key_here";
  const requestedModel =
    params.modelOverride && params.modelOverride.trim()
      ? params.modelOverride.trim()
      : "";
  const useGemini =
    requestedModel.toLowerCase().startsWith("gemini") ||
    (!requestedModel && hasGemini);
  const activeModel = useGemini
    ? requestedModel || config.geminiModel || "gemini-3.5-flash-lite"
    : requestedModel || config.groqModel;

  const contextSummary =
    params.retrieved_chunks.length > 0
      ? params.retrieved_chunks
          .map(
            (c, i) =>
              `[${i + 1}] ${c.document_name}: ${c.content.slice(0, 400)}`
          )
          .join("\n")
      : "No retrieved context (LLM-only mode).";

  const citationsSummary =
    params.citations.length > 0
      ? params.citations.map((c) => c.document_name).join(", ")
      : "None";

  const prompt = `You are a strict research evaluator assessing an AI assistant for Kerala Government Public Services.
Evaluate the GENERATED ANSWER against the QUESTION, REFERENCE ANSWER, EXPECTED FACTS, and (for RAG modes) RETRIEVED CONTEXT.

Return ONLY a valid JSON object (no markdown, no extra text) with these exact keys:
{
  "correctness": <integer 1-5>,
  "completeness": <integer 1-5>,
  "relevance": <integer 1-5>,
  "faithfulness": ${isLlmOnly ? "null" : "<integer 1-5>"},
  "malayalam_quality": <integer 1-5>,
  "clarity": <integer 1-5>,
  "naturalness": <integer 1-5>,
  "grammar": <integer 1-5>,
  "terminology": <integer 1-5>,
  "citation_accuracy": ${isLlmOnly ? "null" : "<integer 1-5>"},
  "hallucination_detected": <boolean>,
  "failure_category": <one of: "", "Incorrect answer", "Missing information", "Incorrect retrieval", "Poor Malayalam", "Unsupported claim", "Incorrect citation", "Query not understood", "Other">,
  "comments": <short 1-sentence justification>
}

Scoring guide (1=very poor, 3=acceptable/partial, 5=accurate, complete, natural):
- If the answer repeats words endlessly or has broken script, set malayalam_quality=1 and failure_category="Poor Malayalam".
- For RAG modes, if the answer includes facts not supported by RETRIEVED CONTEXT, set hallucination_detected=true and failure_category="Unsupported claim".
- If the answer honestly says the information is not available in the uploaded documents when the context lacks it, faithfulness=5 and hallucination_detected=false, while completeness/correctness reflect missing info.

MODE: ${params.mode}
LANGUAGE: ${params.language}
QUESTION: ${params.question}
REFERENCE ANSWER: ${params.reference_answer || "Not provided"}
EXPECTED FACTS: ${params.expected_facts.length > 0 ? params.expected_facts.join("; ") : "Not provided"}
RETRIEVED CONTEXT:
${contextSummary}
CITATIONS SHOWN: ${citationsSummary}
GENERATED ANSWER:
${params.generated_answer}`;

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      let rawFull = "";
      if (useGemini) {
        const geminiModels = Array.from(
          new Set([
            activeModel,
            "gemini-2.5-flash-lite",
            "gemini-2.0-flash",
            "gemini-3.5-flash-lite",
          ])
        );
        for (const mName of geminiModels) {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            mName
          )}:generateContent?key=${encodeURIComponent(config.geminiApiKey)}`;
          const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: {
                temperature: 0.1,
                maxOutputTokens: 1200,
                responseMimeType: "application/json",
              },
            }),
            signal: AbortSignal.timeout(30000),
          });
          if (!res.ok) {
            if (res.status === 429 || res.status === 503 || res.status === 400 || res.status === 404) {
              continue;
            }
            throw new Error(`Gemini HTTP ${res.status}`);
          }
          const data = (await res.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          rawFull =
            data?.candidates?.[0]?.content?.parts
              ?.map((p) => p.text || "")
              .join("")
              .trim() || "";
          if (rawFull) break;
        }
        if (!rawFull) {
          throw new Error("All Gemini models unavailable or rate-limited");
        }
      } else {
        const client = new Groq({ apiKey: config.groqApiKey, timeout: 30000 });
        const completion = await client.chat.completions.create({
          model: activeModel,
          messages: [{ role: "user", content: prompt }],
          temperature: 0.1,
          max_tokens: 1200,
        });
        rawFull = completion.choices?.[0]?.message?.content?.trim() || "";
      }

      const raw = rawFull.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : raw) as Record<
        string,
        unknown
      >;

      const failureCat =
        typeof parsed.failure_category === "string" &&
        VALID_FAILURE_CATEGORIES.has(parsed.failure_category)
          ? parsed.failure_category
          : "";

      return {
        correctness: clampScore(parsed.correctness),
        completeness: clampScore(parsed.completeness),
        relevance: clampScore(parsed.relevance),
        faithfulness: isLlmOnly ? null : clampScore(parsed.faithfulness),
        malayalam_quality: clampScore(parsed.malayalam_quality),
        clarity: clampScore(parsed.clarity),
        naturalness: clampScore(parsed.naturalness),
        grammar: clampScore(parsed.grammar),
        terminology: clampScore(parsed.terminology),
        citation_accuracy: isLlmOnly
          ? null
          : clampScore(parsed.citation_accuracy),
        hallucination_detected: Boolean(parsed.hallucination_detected),
        failure_category: failureCat,
        comments: `[Auto-Eval] ${String(parsed.comments || "").trim()}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (
        (msg.toLowerCase().includes("rate limit") || msg.includes("429")) &&
        attempt < maxAttempts
      ) {
        await new Promise((r) => setTimeout(r, attempt * 4000));
        continue;
      }
      if (attempt === maxAttempts) {
        return {
          correctness: 3,
          completeness: 3,
          relevance: 3,
          faithfulness: isLlmOnly ? null : 3,
          malayalam_quality: 3,
          clarity: 3,
          naturalness: 3,
          grammar: 3,
          terminology: 3,
          citation_accuracy: isLlmOnly ? null : 3,
          hallucination_detected: false,
          failure_category: "",
          comments: `[Auto-Eval fallback] Could not parse judge JSON: ${msg}`,
        };
      }
    }
  }

  return {
    correctness: 3,
    completeness: 3,
    relevance: 3,
    faithfulness: isLlmOnly ? null : 3,
    malayalam_quality: 3,
    clarity: 3,
    naturalness: 3,
    grammar: 3,
    terminology: 3,
    citation_accuracy: isLlmOnly ? null : 3,
    hallucination_detected: false,
    failure_category: "",
    comments: "[Auto-Eval fallback] Exhausted retries.",
  };
}
