import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";
import {
  detectLanguage,
  resolveResponseLanguage,
  ResponseLanguagePreference,
} from "@/lib/language";
import {
  generateGroqResponse,
  GroqServiceError,
  ConversationTurn,
} from "@/lib/groq";
import {
  retrieveBasicRag,
  retrieveHybridRag,
  extractCitations,
} from "@/lib/retrieval";
import { RetrievalMode, RetrievedChunk, SourceCitation } from "@/lib/types";

async function buildSharedContext(chatId: string | null): Promise<string> {
  const supabase = getSupabase();
  const parts: string[] = [];

  const { data: notes } = await supabase
    .from("shared_memory")
    .select("content")
    .order("created_at", { ascending: false })
    .limit(10);

  if (notes && notes.length > 0) {
    parts.push(
      "Saved User Notes:\n" + notes.map((n) => `- ${n.content}`).join("\n")
    );
  }

  let query = supabase
    .from("chat_messages")
    .select("role, content, chats(title)")
    .or("error.is.null,error.eq.")
    .order("created_at", { ascending: false })
    .limit(6);

  if (chatId) {
    query = query.neq("chat_id", chatId);
  }

  const { data: otherMessages } = await query;

  if (otherMessages && otherMessages.length > 0) {
    const formatted = [...otherMessages]
      .reverse()
      .map((m: Record<string, unknown>) => {
        const chatObj = m.chats as { title?: string } | null;
        const title = chatObj?.title || "Chat";
        const content = String(m.content || "");
        return `[${title}] ${m.role === "user" ? "User" : "Assistant"}: ${
          content.length > 260 ? content.slice(0, 260) + "..." : content
        }`;
      })
      .join("\n");
    parts.push("Recent context from other chats:\n" + formatted);
  }

  return parts.join("\n\n");
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const body = await req.json();
    const question =
      typeof body.question === "string" ? body.question.trim() : "";
    const chatId =
      typeof body.chat_id === "string" && body.chat_id.trim()
        ? body.chat_id.trim()
        : null;
    const useSharedMemory = body.use_shared_memory !== false;

    const mode: RetrievalMode =
      body.mode === "basic_rag" || body.mode === "hybrid_rag"
        ? body.mode
        : "llm_only";
    const languagePref: ResponseLanguagePreference =
      body.language_preference === "Malayalam" ||
      body.language_preference === "English"
        ? body.language_preference
        : "Auto";
    const history: ConversationTurn[] = Array.isArray(body.history)
      ? body.history.filter(
          (m: unknown): m is ConversationTurn =>
            typeof m === "object" &&
            m !== null &&
            ((m as ConversationTurn).role === "user" ||
              (m as ConversationTurn).role === "assistant") &&
            typeof (m as ConversationTurn).content === "string"
        )
      : [];

    if (!question) {
      return NextResponse.json(
        { error: "Question cannot be empty. Please enter a question." },
        { status: 400 }
      );
    }

    const config = getConfig();
    const topK =
      typeof body.top_k === "number" && body.top_k > 0
        ? Math.min(body.top_k, 20)
        : config.topK;

    const detectedLang = detectLanguage(question);
    const responseLang = resolveResponseLanguage(detectedLang, languagePref);
    const supabase = getSupabase();

    let retrievedChunks: RetrievedChunk[] = [];
    let sources: SourceCitation[] = [];

    if (mode !== "llm_only") {
      const { count } = await supabase
        .from("chunks")
        .select("*", { count: "exact", head: true });

      if (!count || count === 0) {
        return NextResponse.json(
          {
            error:
              "The knowledge base is currently empty. Please upload or ingest official Kerala government documents on the Knowledge Base page before using Basic RAG or Hybrid RAG.",
            code: "EMPTY_KNOWLEDGE_BASE",
          },
          { status: 400 }
        );
      }

      retrievedChunks =
        mode === "hybrid_rag"
          ? await retrieveHybridRag(question, topK)
          : await retrieveBasicRag(question, topK);

      sources = extractCitations(retrievedChunks);
    }

    const sharedContext = useSharedMemory
      ? await buildSharedContext(chatId)
      : "";

    const answer = await generateGroqResponse({
      question,
      mode,
      detectedLang,
      responseLang,
      chunks: retrievedChunks,
      history,
      modelOverride: typeof body.model === "string" ? body.model : undefined,
      sharedContext,
    });

    const latencyMs = Date.now() - startTime;

    if (chatId) {
      const now = new Date().toISOString();
      const { data: chatRow } = await supabase
        .from("chats")
        .select("id, title")
        .eq("id", chatId)
        .single();

      if (chatRow) {
        await supabase.from("chat_messages").insert([
          {
            id: crypto.randomUUID(),
            chat_id: chatId,
            role: "user",
            content: question,
            created_at: now,
          },
          {
            id: crypto.randomUUID(),
            chat_id: chatId,
            role: "assistant",
            content: answer,
            mode,
            detected_language: detectedLang,
            response_language: responseLang,
            sources_json: sources,
            latency_ms: latencyMs,
            created_at: new Date(Date.now() + 1).toISOString(),
          },
        ]);

        const newTitle =
          chatRow.title === "New Chat"
            ? question.slice(0, 48) + (question.length > 48 ? "..." : "")
            : chatRow.title;

        await supabase
          .from("chats")
          .update({ title: newTitle, updated_at: now })
          .eq("id", chatId);
      }
    }

    return NextResponse.json({
      answer,
      mode,
      top_k: topK,
      detected_language: detectedLang,
      response_language: responseLang,
      sources,
      retrieved_chunks: retrievedChunks,
      latency_ms: latencyMs,
    });
  } catch (err) {
    if (err instanceof GroqServiceError) {
      return NextResponse.json(
        { error: err.message, code: err.code },
        { status: err.statusCode }
      );
    }
    return NextResponse.json(
      { error: `Unexpected server error: ${String(err)}` },
      { status: 500 }
    );
  }
}
