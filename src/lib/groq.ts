import Groq from "groq-sdk";
import { getConfig } from "./config";
import { DetectedLanguage } from "./language";
import { RetrievalMode, RetrievedChunk } from "./types";

export class GroqServiceError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = "GROQ_ERROR") {
    super(message);
    this.name = "GroqServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function buildSystemPrompt(
  mode: RetrievalMode,
  detectedLang: DetectedLanguage,
  responseLang: "Malayalam" | "English"
): string {
  const baseRules = `You are a Malayalam assistant that helps users understand Kerala government public services.
Your job is to explain government service information clearly using the available knowledge base.

Rules:
1. Answer in the language requested/used: respond in ${responseLang}.
2. If the user asks in Malayalam, answer in natural, understandable Malayalam.
3. If the user asks in English, answer in clear English.
4. If the user asks in Manglish (Malayalam written in English letters), understand the question and respond in simple Malayalam unless the user explicitly requested English.
5. For Basic RAG and Hybrid RAG, use ONLY the retrieved documents as the factual basis of your answer.
6. Do not invent government rules, fees, eligibility requirements, deadlines, application procedures, required documents, or contact information.
7. If the retrieved documents do not contain enough information, clearly state that the information could not be verified from the available sources.
8. Do not pretend that you are an official Kerala government service.
9. Do not claim that an application has been submitted or processed.
10. Explain complex government information in simple, easy-to-understand language.
11. Use bullet points when listing documents and numbered steps when explaining application procedures.
12. Include source citations (e.g., [Document Name, Page X]) whenever retrieved documents are used.
13. If the retrieved documents contain conflicting information, mention the conflict clearly instead of silently choosing one.
14. If information may be outdated, advise the user to verify it using the official department source.
15. Clearly distinguish information supported by the documents from general explanation.

Detected user input language: ${detectedLang}.
Target response language: ${responseLang}.`;

  if (mode === "llm_only") {
    return `${baseRules}

MODE: LLM-only Baseline (No Knowledge Base Retrieval)
- You are answering without retrieved official documents from the knowledge base.
- Do NOT fabricate source citations, document names, or official URLs.
- If you are uncertain about specific Kerala government fees, dates, or procedures, state clearly that the user should verify with the official Kerala government department.`;
  }

  return `${baseRules}

MODE: ${mode === "hybrid_rag" ? "Hybrid RAG (Vector + BM25)" : "Basic RAG (Vector Search)"}
- You MUST base all factual claims strictly on the RETRIEVED CONTEXT provided below.
- Do NOT use unsupported outside facts beyond the supplied context.
- If the retrieved context does not answer the question, explicitly state that the information could not be verified from the uploaded/indexed documents.
- When explaining a scheme or service, structure it clearly (e.g., What it is, Who can apply / Eligibility, Benefits, Required documents, Step-by-step application process, Fees/Deadlines if documented).`;
}

export function formatContextForPrompt(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) {
    return "No relevant documents were retrieved from the knowledge base.";
  }

  return chunks
    .map((chunk, idx) => {
      const metaParts = [
        `Source ${idx + 1}: ${chunk.document_name}`,
        chunk.department ? `Department: ${chunk.department}` : null,
        chunk.category ? `Category: ${chunk.category}` : null,
        chunk.page_number ? `Page: ${chunk.page_number}` : null,
        chunk.source_url ? `URL: ${chunk.source_url}` : null,
      ]
        .filter(Boolean)
        .join(" | ");

      return `[${metaParts}]\n${chunk.content}`;
    })
    .join("\n\n---\n\n");
}

function cleanModelOutput(text: string): string {
  // Strip any <think>...</think> reasoning blocks if a reasoning model emits them
  const withoutThink = text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  // Collapse any phrase/word repeated 4+ consecutive times (common LLM greedy-loop artifact)
  return withoutThink.replace(/(.{2,60}?)\1{3,}/gu, "$1").trim();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface ConversationTurn {
  role: "user" | "assistant";
  content: string;
}

async function generateGeminiResponse(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  history?: ConversationTurn[];
  userContent: string;
}): Promise<string> {
  const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> =
    [];

  if (params.history && params.history.length > 0) {
    for (const turn of params.history.slice(-6)) {
      contents.push({
        role: turn.role === "assistant" ? "model" : "user",
        parts: [{ text: turn.content }],
      });
    }
  }

  contents.push({
    role: "user",
    parts: [{ text: params.userContent }],
  });

  const candidateModels = Array.from(
    new Set([
      params.model,
      "gemini-2.5-flash-lite",
      "gemini-2.0-flash",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash",
    ])
  );

  let lastError: GroqServiceError | null = null;

  for (const modelName of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:generateContent?key=${encodeURIComponent(params.apiKey)}`;

    const maxAttempts = 2;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: params.systemPrompt }] },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 1500,
          },
        }),
        signal: AbortSignal.timeout(45000),
      });

      if ((res.status === 429 || res.status === 503 || res.status === 500) && attempt < maxAttempts) {
        await sleep(attempt * 2000);
        continue;
      }

      const data = (await res.json().catch(() => ({}))) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
        error?: { message?: string; status?: string };
      };

      if (!res.ok) {
        const errMsg = data?.error?.message || `HTTP ${res.status}`;
        if (res.status === 401 || res.status === 403) {
          throw new GroqServiceError(
            `Gemini API error: ${errMsg}`,
            res.status,
            "GEMINI_API_ERROR"
          );
        }
        // On 400/404/429/503/500 for this specific model, try the next fallback model
        lastError = new GroqServiceError(
          `Gemini API error (${modelName}): ${errMsg}`,
          res.status,
          res.status === 429 ? "RATE_LIMIT" : "GEMINI_API_ERROR"
        );
        break;
      }

      const rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("")
          .trim() || "";

      if (!rawText) {
        lastError = new GroqServiceError(
          `Gemini (${modelName}) returned an empty response.`,
          502,
          "EMPTY_RESPONSE"
        );
        break;
      }

      return cleanModelOutput(rawText);
    }
  }

  throw (
    lastError ||
    new GroqServiceError(
      "Gemini API request failed across all fallback models.",
      503,
      "GEMINI_API_ERROR"
    )
  );
}

export async function generateGroqResponse(params: {
  question: string;
  mode: RetrievalMode;
  detectedLang: DetectedLanguage;
  responseLang: "Malayalam" | "English";
  chunks?: RetrievedChunk[];
  history?: ConversationTurn[];
  modelOverride?: string;
  sharedContext?: string;
}): Promise<string> {
  const config = getConfig();
  const hasGemini =
    Boolean(config.geminiApiKey) &&
    config.geminiApiKey !== "your_gemini_api_key_here";
  const hasGroq =
    Boolean(config.groqApiKey) &&
    config.groqApiKey !== "your_groq_api_key_here";

  const requestedModel =
    params.modelOverride && params.modelOverride.trim()
      ? params.modelOverride.trim()
      : "";

  const useGemini =
    requestedModel.toLowerCase().startsWith("gemini") ||
    (!requestedModel && hasGemini);

  const baseSystemPrompt = buildSystemPrompt(
    params.mode,
    params.detectedLang,
    params.responseLang
  );

  const systemPrompt =
    params.sharedContext && params.sharedContext.trim()
      ? `${baseSystemPrompt}\n\nSHARED MEMORY & CONTEXT FROM OTHER CHATS:\n${params.sharedContext.trim()}\n(Use this shared user/conversation context for continuity across chats, while still grounding factual government rules/fees strictly in retrieved documents when in RAG mode.)`
      : baseSystemPrompt;

  const userContent =
    params.mode === "llm_only"
      ? params.question
      : `RETRIEVED CONTEXT:\n${formatContextForPrompt(
          params.chunks || []
        )}\n\nUSER QUESTION:\n${params.question}`;

  if (useGemini) {
    if (!hasGemini) {
      throw new GroqServiceError(
        "GEMINI_API_KEY is missing or not configured. Please set GEMINI_API_KEY in .env.",
        400,
        "MISSING_API_KEY"
      );
    }
    return await generateGeminiResponse({
      apiKey: config.geminiApiKey,
      model: requestedModel || config.geminiModel || "gemini-3.5-flash-lite",
      systemPrompt,
      history: params.history,
      userContent,
    });
  }

  const activeModel = requestedModel || config.groqModel;

  if (!hasGroq) {
    throw new GroqServiceError(
      "No LLM API key is configured. Please set GEMINI_API_KEY or GROQ_API_KEY in your .env file.",
      400,
      "MISSING_API_KEY"
    );
  }

  if (!activeModel) {
    throw new GroqServiceError(
      "GROQ_MODEL is not configured. Please set GROQ_MODEL in your .env file.",
      400,
      "MISSING_MODEL"
    );
  }

  const client = new Groq({
    apiKey: config.groqApiKey,
    timeout: 45000,
  });

  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt },
  ];

  // Include recent conversation history for follow-up questions (last 6 turns)
  if (params.history && params.history.length > 0) {
    const recent = params.history.slice(-6);
    for (const turn of recent) {
      messages.push({
        role: turn.role,
        content: turn.content,
      });
    }
  }

  messages.push({
    role: "user",
    content: userContent,
  });

  const maxAttempts = 3;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const completion = await client.chat.completions.create({
        model: activeModel,
        messages,
        temperature: 0.4,
        max_tokens: 1500,
      });

      const rawAnswer = completion.choices?.[0]?.message?.content?.trim();
      if (!rawAnswer) {
        throw new GroqServiceError(
          "Groq returned an empty response. Please try again.",
          502,
          "EMPTY_RESPONSE"
        );
      }

      return cleanModelOutput(rawAnswer);
    } catch (err: unknown) {
      if (err instanceof GroqServiceError) throw err;

      const errorObj = err as { status?: number; message?: string; code?: string };
      const status = errorObj?.status || 500;
      const msg = errorObj?.message || String(err);

      if (
        (status === 429 || msg.toLowerCase().includes("rate limit")) &&
        attempt < maxAttempts
      ) {
        await sleep(attempt * 4000);
        continue;
      }

      if (status === 401 || msg.toLowerCase().includes("invalid api key") || msg.toLowerCase().includes("authentication")) {
        throw new GroqServiceError(
          "Invalid GROQ_API_KEY. Please check your Groq API key in .env.",
          401,
          "INVALID_API_KEY"
        );
      }

      if (status === 404 || (msg.toLowerCase().includes("model") && (msg.toLowerCase().includes("not found") || msg.toLowerCase().includes("decommissioned") || msg.toLowerCase().includes("does not exist")))) {
        throw new GroqServiceError(
          `The configured Groq model "${activeModel}" is unavailable on your account. Please select an available model in Settings or update GROQ_MODEL in .env.`,
          400,
          "MODEL_UNAVAILABLE"
        );
      }

      if (status === 429 || msg.toLowerCase().includes("rate limit")) {
        throw new GroqServiceError(
          "Groq API rate limit reached. Please wait a moment and try again.",
          429,
          "RATE_LIMIT"
        );
      }

      if (msg.toLowerCase().includes("timeout") || errorObj?.code === "ETIMEDOUT") {
        throw new GroqServiceError(
          "Groq API request timed out. Please try again.",
          504,
          "TIMEOUT"
        );
      }

      throw new GroqServiceError(
        `Groq API error: ${msg}`,
        status >= 400 ? status : 500,
        "GROQ_API_ERROR"
      );
    }
  }

  throw new GroqServiceError("Groq API request failed after retries.", 500, "GROQ_API_ERROR");
}
