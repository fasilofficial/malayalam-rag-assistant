import { NextRequest, NextResponse } from "next/server";
import { getSupabase } from "@/lib/supabase";
import { computeRetrievalMetrics } from "@/lib/metrics";
import { RetrievedChunk } from "@/lib/types";

export async function GET(req: NextRequest) {
  try {
    const supabase = getSupabase();
    const runId = req.nextUrl.searchParams.get("run_id");

    const { data: runs, error: runsErr } = await supabase
      .from("experiment_runs")
      .select("*")
      .order("created_at", { ascending: false });

    if (runsErr) {
      return NextResponse.json({ error: runsErr.message }, { status: 500 });
    }

    if (runId) {
      const { data: rawResults, error: resErr } = await supabase
        .from("experiment_results")
        .select("*, evaluations(*)")
        .eq("run_id", runId)
        .order("created_at", { ascending: true });

      if (resErr) {
        return NextResponse.json({ error: resErr.message }, { status: 500 });
      }

      const results = (rawResults || []).map((row: Record<string, unknown>) => {
        const retrievedChunks: RetrievedChunk[] = Array.isArray(
          row.retrieved_chunks_json
        )
          ? (row.retrieved_chunks_json as RetrievedChunk[])
          : JSON.parse(String(row.retrieved_chunks_json || "[]"));

        const retrievalMetrics =
          row.mode !== "llm_only"
            ? computeRetrievalMetrics(
                retrievedChunks,
                String(row.source_document || "")
              )
            : { precision_at_k: null, recall_at_k: null, mrr: null };

        const evalData = Array.isArray(row.evaluations)
          ? (row.evaluations[0] as Record<string, unknown> | undefined)
          : (row.evaluations as Record<string, unknown> | null);

        return {
          id: row.id,
          run_id: row.run_id,
          question_id: row.question_id,
          group_id: row.group_id,
          question: row.question,
          language: row.language,
          category: row.category,
          reference_answer: row.reference_answer,
          expected_facts: Array.isArray(row.expected_facts_json)
            ? row.expected_facts_json
            : JSON.parse(String(row.expected_facts_json || "[]")),
          source_document: row.source_document,
          source_url: row.source_url,
          mode: row.mode,
          generated_answer: row.generated_answer,
          retrieved_chunks: retrievedChunks,
          citations: Array.isArray(row.citations_json)
            ? row.citations_json
            : JSON.parse(String(row.citations_json || "[]")),
          response_time_ms: row.response_time_ms,
          error_status: row.error_status,
          created_at: row.created_at,
          retrieval_metrics: retrievalMetrics,
          evaluation: evalData
            ? {
                id: evalData.id,
                correctness: evalData.correctness,
                completeness: evalData.completeness,
                relevance: evalData.relevance,
                faithfulness: evalData.faithfulness,
                malayalam_quality: evalData.malayalam_quality,
                clarity: evalData.clarity,
                naturalness: evalData.naturalness,
                grammar: evalData.grammar,
                terminology: evalData.terminology,
                citation_accuracy: evalData.citation_accuracy,
                hallucination_detected: Boolean(evalData.hallucination_detected),
                failure_category: evalData.failure_category,
                comments: evalData.comments,
                evaluated_at: evalData.evaluated_at,
              }
            : null,
        };
      });

      return NextResponse.json({ runs: runs || [], results });
    }

    return NextResponse.json({ runs: runs || [] });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to fetch experiments: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const supabase = getSupabase();
    await supabase.from("evaluations").delete().neq("id", "");
    await supabase.from("experiment_results").delete().neq("id", "");
    await supabase.from("experiment_runs").delete().neq("id", "");
    return NextResponse.json({ cleared: true });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to clear experiment results: ${String(err)}` },
      { status: 500 }
    );
  }
}
