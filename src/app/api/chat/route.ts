import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { getDb } from "@/lib/db";
import {
  detectLanguage,
  resolveResponseLanguage,
  ResponseLanguagePreference,
} from "@/lib/language";
import { generateGroqResponse, GroqServiceError, ConversationTurn } from "@/lib/groq";
import {
  retrieveBasicRag,
  retrieveHybridRag,
  extractCitations,
} from "@/lib/retrieval";
import { RetrievalMode, RetrievedChunk, SourceCitation } from "@/lib/types";

function buildSharedContext(chatId: string | null): string {
  const db = getDb();
  const parts: string[] = [];

  // 1. Explicit shared memory notes
  const notes = db
    .prepare("SELECT content FROM shared_memory ORDER BY created_at DESC LIMIT 10")
    .all() as Array<{ content: string }>;

  if (notes.length > 0) {
    parts.push(
      "Saved User Notes:\n" + notes.map((n) => `- ${n.content}`).join("\n")
    );
  }

  // 2. Recent turns from other chats for cross-chat continuity
  const otherMessages = (
    chatId
      ? db
          .prepare(
            `SELECT c.title, m.role, m.content
             FROM chat_messages m
             JOIN chats c ON c.id = m.chat_id
             WHERE m.chat_id != ? AND (m.error IS NULL OR m.error = '')
             ORDER BY m.created_at DESC
             LIMIT 6`
          )
          .all(chatId)
      : db
          .prepare(
            `SELECT c.title, m.role, m.content
             FROM chat_messages m
             JOIN chats c ON c.id = m.chat_id
             WHERE (m.error IS NULL OR m.error = '')
             ORDER BY m.created_at DESC
             LIMIT 6`
          )
          .all()
  ) as Array<{ title: string; role: string; content: string }>;

  if (otherMessages.length > 0) {
    const formatted = otherMessages
      .reverse()
      .map(
        (m) =>
          `[${m.title}] ${m.role === "user" ? "User" : "Assistant"}: ${
            m.content.length > 260 ? m.content.slice(0, 260) + "..." : m.content
          }`
      )
      .join("\n");
    parts.push("Recent context from other chats:\n" + formatted);
  }

  return parts.join("\n\n");
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();
  try {
    const body = await req.json();
    const question = typeof body.question === "string" ? body.question.trim() : "";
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
    const db = getDb();

    let retrievedChunks: RetrievedChunk[] = [];
    let sources: SourceCitation[] = [];

    if (mode !== "llm_only") {
      const countRow = db
        .prepare("SELECT COUNT(*) as count FROM chunks")
        .get() as { count: number };

      if (!countRow || countRow.count === 0) {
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

    const sharedContext = useSharedMemory ? buildSharedContext(chatId) : "";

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

    // Persist messages to chat_messages if chat_id is provided
    if (chatId) {
      const now = new Date().toISOString();
      const chatRow = db
        .prepare("SELECT id, title FROM chats WHERE id = ?")
        .get(chatId) as { id: string; title: string } | undefined;

      if (chatRow) {
        db.prepare(
          `INSERT INTO chat_messages (id, chat_id, role, content, created_at)
           VALUES (?, ?, 'user', ?, ?)`
        ).run(crypto.randomUUID(), chatId, question, now);

        db.prepare(
          `INSERT INTO chat_messages (
            id, chat_id, role, content, mode, detected_language,
            response_language, sources_json, latency_ms, created_at
          ) VALUES (?, ?, 'assistant', ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          chatId,
          answer,
          mode,
          detectedLang,
          responseLang,
          JSON.stringify(sources),
          latencyMs,
          new Date(Date.now() + 1).toISOString()
        );

        const newTitle =
          chatRow.title === "New Chat"
            ? question.slice(0, 48) + (question.length > 48 ? "..." : "")
            : chatRow.title;

        db.prepare(
          "UPDATE chats SET title = ?, updated_at = ? WHERE id = ?"
        ).run(newTitle, now, chatId);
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
