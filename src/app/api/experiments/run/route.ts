import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getConfig } from "@/lib/config";
import { getSupabase } from "@/lib/supabase";
import { detectLanguage, resolveResponseLanguage } from "@/lib/language";
import { generateGroqResponse } from "@/lib/groq";
import {
  retrieveBasicRag,
  retrieveHybridRag,
  extractCitations,
} from "@/lib/retrieval";
import { autoEvaluateResult } from "@/lib/autoEvaluator";
import {
  DatasetQuestion,
  RetrievalMode,
  RetrievedChunk,
  SourceCitation,
} from "@/lib/types";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const datasetId =
      typeof body.dataset_id === "string" ? body.dataset_id : "";
    const mode: RetrievalMode =
      body.mode === "basic_rag" || body.mode === "hybrid_rag"
        ? body.mode
        : "llm_only";

    const config = getConfig();
    const topK =
      typeof body.top_k === "number" && body.top_k > 0
        ? Math.min(body.top_k, 20)
        : config.topK;

    if (!datasetId) {
      return NextResponse.json(
        { error: "Please select a dataset to run the experiment." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const { data: datasetRow, error: dsErr } = await supabase
      .from("datasets")
      .select("*")
      .eq("id", datasetId)
      .single();

    if (dsErr || !datasetRow) {
      return NextResponse.json(
        { error: "Dataset not found." },
        { status: 404 }
      );
    }

    if (mode !== "llm_only") {
      const { count } = await supabase
        .from("chunks")
        .select("*", { count: "exact", head: true });
      if (!count || count === 0) {
        return NextResponse.json(
          {
            error:
              "Knowledge base is empty. Upload or ingest official documents before running Basic RAG or Hybrid RAG experiments.",
          },
          { status: 400 }
        );
      }
    }

    const questions: DatasetQuestion[] = Array.isArray(datasetRow.data_json)
      ? datasetRow.data_json
      : JSON.parse(String(datasetRow.data_json || "[]"));

    const runId = crypto.randomUUID();
    const runCreatedAt = new Date().toISOString();

    await supabase.from("experiment_runs").insert({
      id: runId,
      dataset_id: datasetRow.id,
      dataset_name: datasetRow.name,
      mode,
      top_k: topK,
      total_questions: questions.length,
      status: "running",
      created_at: runCreatedAt,
    });

    const resultRows = [];
    const savedSummary = [];

    for (const q of questions) {
      const qStart = Date.now();
      let generatedAnswer = "";
      let retrievedChunks: RetrievedChunk[] = [];
      let citations: SourceCitation[] = [];
      let errorStatus = "";

      try {
        const detectedLang = detectLanguage(q.question);
        const responseLang =
          q.language === "English"
            ? "English"
            : q.language === "Malayalam"
            ? "Malayalam"
            : resolveResponseLanguage(detectedLang, "Auto");

        if (mode === "basic_rag") {
          retrievedChunks = await retrieveBasicRag(q.question, topK);
          citations = extractCitations(retrievedChunks);
        } else if (mode === "hybrid_rag") {
          retrievedChunks = await retrieveHybridRag(q.question, topK);
          citations = extractCitations(retrievedChunks);
        }

        generatedAnswer = await generateGroqResponse({
          question: q.question,
          mode,
          detectedLang,
          responseLang,
          chunks: retrievedChunks,
          modelOverride: typeof body.model === "string" ? body.model : undefined,
        });
      } catch (err) {
        errorStatus = err instanceof Error ? err.message : String(err);
      }

      const elapsed = Date.now() - qStart;
      const resultId = crypto.randomUUID();
      const createdAt = new Date().toISOString();

      resultRows.push({
        id: resultId,
        run_id: runId,
        question_id: q.id,
        group_id: q.group_id || "",
        question: q.question,
        language: q.language,
        category: q.category || "",
        reference_answer: q.reference_answer || "",
        expected_facts_json: q.expected_facts || [],
        source_document: q.source_document || "",
        source_url: q.source_url || "",
        mode,
        generated_answer: generatedAnswer,
        retrieved_chunks_json: retrievedChunks,
        citations_json: citations,
        response_time_ms: elapsed,
        error_status: errorStatus,
        created_at: createdAt,
      });

      savedSummary.push({
        id: resultId,
        question_id: q.id,
        mode,
        response_time_ms: elapsed,
        error_status: errorStatus,
      });

      // Gentle pacing to avoid hitting Groq free-tier RPM/TPM rate limits
      await new Promise((r) => setTimeout(r, 1000));
    }

    if (resultRows.length > 0) {
      await supabase.from("experiment_results").insert(resultRows);

      // Automatically evaluate each result unless disabled
      if (body.auto_evaluate !== false) {
        const evalRows = [];
        for (const r of resultRows) {
          const ev = await autoEvaluateResult({
            question: r.question,
            language: r.language,
            reference_answer: r.reference_answer,
            expected_facts: r.expected_facts_json,
            mode: r.mode,
            generated_answer: r.generated_answer,
            retrieved_chunks: r.retrieved_chunks_json,
            citations: r.citations_json,
            error_status: r.error_status,
            modelOverride:
              typeof body.model === "string" ? body.model : undefined,
          });
          evalRows.push({
            id: crypto.randomUUID(),
            result_id: r.id,
            run_id: runId,
            ...ev,
            evaluated_at: new Date().toISOString(),
          });
        }
        if (evalRows.length > 0) {
          await supabase.from("evaluations").insert(evalRows);
        }
      }
    }

    await supabase
      .from("experiment_runs")
      .update({ status: "completed" })
      .eq("id", runId);

    return NextResponse.json(
      {
        run: {
          id: runId,
          dataset_id: datasetRow.id,
          dataset_name: datasetRow.name,
          mode,
          top_k: topK,
          total_questions: questions.length,
          status: "completed",
          created_at: runCreatedAt,
        },
        results_summary: savedSummary,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: `Experiment execution failed: ${String(err)}` },
      { status: 500 }
    );
  }
}
