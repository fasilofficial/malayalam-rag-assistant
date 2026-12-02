import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import { getSupabase } from "@/lib/supabase";
import { computeRetrievalMetrics } from "@/lib/metrics";
import { RetrievedChunk } from "@/lib/types";

const MODES = ["llm_only", "basic_rag", "hybrid_rag"] as const;
const LANGUAGES = ["Malayalam", "English", "Manglish"] as const;

function computeAggregateForRows(
  mode: string,
  modeRows: Array<Record<string, unknown>>
) {
  const evaluatedRows = modeRows.filter(
    (r) => r.evaluated_at !== null && !r.error_status
  );

  const avg = (field: string) => {
    const vals = evaluatedRows
      .map((r) => r[field])
      .filter((v): v is number => typeof v === "number");
    if (vals.length === 0) return null;
    return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2));
  };

  const toPct = (score: number | null) =>
    score !== null ? Number(((score / 5) * 100).toFixed(1)) : null;

  const avgCorrectness = avg("correctness");
  const avgCompleteness = avg("completeness");
  const avgRelevance = avg("relevance");
  const avgFaithfulness = mode === "llm_only" ? null : avg("faithfulness");
  const avgMalayalamQuality = avg("malayalam_quality");
  const avgClarity = avg("clarity");
  const avgNaturalness = avg("naturalness");
  const avgGrammar = avg("grammar");
  const avgTerminology = avg("terminology");
  const avgCitationAccuracy =
    mode === "llm_only" ? null : avg("citation_accuracy");

  const avgLatencyMs =
    modeRows.length > 0
      ? Math.round(
          modeRows.reduce(
            (acc, r) => acc + Number(r.response_time_ms || 0),
            0
          ) / modeRows.length
        )
      : null;

  const hallucinationCount = evaluatedRows.filter((r) =>
    Boolean(r.hallucination_detected)
  ).length;
  const hallucinationPct =
    evaluatedRows.length > 0
      ? Number(((hallucinationCount / evaluatedRows.length) * 100).toFixed(1))
      : null;

  let avgPrecision: number | null = null;
  let avgRecall: number | null = null;
  let avgMrr: number | null = null;

  if (mode !== "llm_only") {
    const retMetrics = modeRows
      .map((r) => {
        const chunks: RetrievedChunk[] = Array.isArray(r.retrieved_chunks_json)
          ? (r.retrieved_chunks_json as RetrievedChunk[])
          : JSON.parse(String(r.retrieved_chunks_json || "[]"));
        return computeRetrievalMetrics(chunks, String(r.source_document || ""));
      })
      .filter((m) => m.precision_at_k !== null);

    if (retMetrics.length > 0) {
      avgPrecision = Number(
        (
          retMetrics.reduce((a, b) => a + (b.precision_at_k || 0), 0) /
          retMetrics.length
        ).toFixed(3)
      );
      avgRecall = Number(
        (
          retMetrics.reduce((a, b) => a + (b.recall_at_k || 0), 0) /
          retMetrics.length
        ).toFixed(3)
      );
      avgMrr = Number(
        (
          retMetrics.reduce((a, b) => a + (b.mrr || 0), 0) / retMetrics.length
        ).toFixed(3)
      );
    }
  }

  return {
    mode,
    total_runs: modeRows.length,
    evaluated_count: evaluatedRows.length,
    avg_correctness: avgCorrectness,
    avg_completeness: avgCompleteness,
    avg_relevance: avgRelevance,
    avg_faithfulness: avgFaithfulness,
    accuracy_pct: toPct(avgCorrectness),
    completeness_pct: toPct(avgCompleteness),
    relevance_pct: toPct(avgRelevance),
    faithfulness_pct: toPct(avgFaithfulness),
    avg_malayalam_quality: avgMalayalamQuality,
    avg_clarity: avgClarity,
    avg_naturalness: avgNaturalness,
    avg_grammar: avgGrammar,
    avg_terminology: avgTerminology,
    avg_citation_accuracy: avgCitationAccuracy,
    hallucination_pct: hallucinationPct,
    avg_latency_ms: avgLatencyMs,
    precision_at_k: avgPrecision,
    recall_at_k: avgRecall,
    recall_at_k_pct:
      avgRecall !== null ? Number((avgRecall * 100).toFixed(1)) : null,
    precision_at_k_pct:
      avgPrecision !== null ? Number((avgPrecision * 100).toFixed(1)) : null,
    mrr: avgMrr,
  };
}

function generateDataDrivenFindings(
  summary: ReturnType<typeof computeAggregateForRows>[],
  languageSummary: Array<{
    language: string;
    llm_only: ReturnType<typeof computeAggregateForRows>;
    basic_rag: ReturnType<typeof computeAggregateForRows>;
    hybrid_rag: ReturnType<typeof computeAggregateForRows>;
  }>,
  failureCases: Array<{
    mode: string;
    failure_category: string;
    language: string;
  }>
): string[] {
  const findings: string[] = [];
  const llm = summary.find((s) => s.mode === "llm_only");
  const basic = summary.find((s) => s.mode === "basic_rag");
  const hybrid = summary.find((s) => s.mode === "hybrid_rag");

  const totalEval = summary.reduce((acc, s) => acc + s.evaluated_count, 0);

  if (totalEval === 0) {
    findings.push(
      "No human evaluations have been recorded yet. Evaluate experiment runs on the Experiments page to generate accuracy, completeness, faithfulness, and relevance comparisons."
    );
  } else {
    const scoredModes = summary.filter((s) => s.accuracy_pct !== null);
    if (scoredModes.length >= 2) {
      const best = [...scoredModes].sort(
        (a, b) => (b.accuracy_pct || 0) - (a.accuracy_pct || 0)
      )[0];
      findings.push(
        `Overall Accuracy: ${best.mode.replace("_", " ").toUpperCase()} achieved the highest Answer Accuracy (${best.accuracy_pct}%) across ${best.evaluated_count} evaluated question(s).`
      );
    }

    if (
      llm?.hallucination_pct !== null &&
      hybrid?.hallucination_pct !== null &&
      llm &&
      hybrid
    ) {
      findings.push(
        `Hallucination Comparison: LLM-only recorded ${llm.hallucination_pct}% hallucination rate vs ${hybrid.hallucination_pct}% for Hybrid RAG.`
      );
    }
  }

  if (basic?.recall_at_k_pct !== null || hybrid?.recall_at_k_pct !== null) {
    const parts = [];
    if (basic?.recall_at_k_pct !== null && basic) {
      parts.push(
        `Basic RAG Recall@K=${basic.recall_at_k_pct}%, MRR=${basic.mrr}`
      );
    }
    if (hybrid?.recall_at_k_pct !== null && hybrid) {
      parts.push(
        `Hybrid RAG Recall@K=${hybrid.recall_at_k_pct}%, MRR=${hybrid.mrr}`
      );
    }
    findings.push(`Retrieval Performance: ${parts.join(" | ")}.`);
  }

  const runModes = summary.filter((s) => s.avg_latency_ms !== null);
  if (runModes.length > 0) {
    const latencyParts = runModes.map(
      (m) =>
        `${m.mode.replace("_", " ")}: ${(
          (m.avg_latency_ms || 0) / 1000
        ).toFixed(2)}s`
    );
    findings.push(`Average Response Latency: ${latencyParts.join(", ")}.`);
  }

  const langAccs = languageSummary
    .map((l) => {
      const scores = [l.llm_only, l.basic_rag, l.hybrid_rag]
        .map((m) => m.accuracy_pct)
        .filter((v): v is number => v !== null);
      if (scores.length === 0) return null;
      const avg = Number(
        (scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)
      );
      return { language: l.language, avg };
    })
    .filter((x): x is { language: string; avg: number } => x !== null);

  if (langAccs.length > 1) {
    langAccs.sort((a, b) => b.avg - a.avg);
    findings.push(
      `Language-wise Accuracy: ${langAccs[0].language} scored highest overall (${langAccs[0].avg}% avg), while ${langAccs[langAccs.length - 1].language} scored lowest (${langAccs[langAccs.length - 1].avg}% avg).`
    );
  }

  if (failureCases.length > 0) {
    const counts = new Map<string, number>();
    for (const f of failureCases) {
      counts.set(
        f.failure_category,
        (counts.get(f.failure_category) || 0) + 1
      );
    }
    const topFailure = Array.from(counts.entries()).sort(
      (a, b) => b[1] - a[1]
    )[0];
    findings.push(
      `Primary Failure Pattern: "${topFailure[0]}" accounted for ${topFailure[1]} of ${failureCases.length} flagged failure case(s).`
    );
  }

  return findings;
}

export async function GET() {
  try {
    const supabase = getSupabase();
    const { data: rawRows, error } = await supabase
      .from("experiment_results")
      .select("*, evaluations(*)")
      .order("created_at", { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const rows: Array<Record<string, unknown>> = (rawRows || []).map(
      (r: Record<string, unknown>) => {
      const ev = Array.isArray(r.evaluations)
        ? (r.evaluations[0] as Record<string, unknown> | undefined)
        : (r.evaluations as Record<string, unknown> | null);

      return {
        ...r,
        result_id: r.id,
        correctness: ev?.correctness ?? null,
        completeness: ev?.completeness ?? null,
        relevance: ev?.relevance ?? null,
        faithfulness: ev?.faithfulness ?? null,
        malayalam_quality: ev?.malayalam_quality ?? null,
        clarity: ev?.clarity ?? null,
        naturalness: ev?.naturalness ?? null,
        grammar: ev?.grammar ?? null,
        terminology: ev?.terminology ?? null,
        citation_accuracy: ev?.citation_accuracy ?? null,
        hallucination_detected: ev?.hallucination_detected ?? false,
        failure_category: ev?.failure_category ?? "",
        comments: ev?.comments ?? "",
        evaluated_at: ev?.evaluated_at ?? null,
      };
    });

    const summary = MODES.map((mode) =>
      computeAggregateForRows(
        mode,
        rows.filter((r) => r.mode === mode)
      )
    );

    const languageSummary = LANGUAGES.map((lang) => {
      const langRows = rows.filter(
        (r) => String(r.language || "").toLowerCase() === lang.toLowerCase()
      );
      return {
        language: lang,
        llm_only: computeAggregateForRows(
          "llm_only",
          langRows.filter((r) => r.mode === "llm_only")
        ),
        basic_rag: computeAggregateForRows(
          "basic_rag",
          langRows.filter((r) => r.mode === "basic_rag")
        ),
        hybrid_rag: computeAggregateForRows(
          "hybrid_rag",
          langRows.filter((r) => r.mode === "hybrid_rag")
        ),
      };
    });

    const failureCases = rows
      .filter(
        (r) =>
          (r.failure_category && String(r.failure_category).trim() !== "") ||
          Boolean(r.hallucination_detected)
      )
      .map((r) => ({
        result_id: String(r.result_id),
        mode: String(r.mode),
        question_id: String(r.question_id),
        language: String(r.language),
        question: String(r.question),
        failure_category: String(r.failure_category || "Unsupported claim"),
        hallucination_detected: Boolean(r.hallucination_detected),
        comments: String(r.comments || ""),
      }));

    const findings = generateDataDrivenFindings(
      summary,
      languageSummary,
      failureCases
    );

    return NextResponse.json({
      summary,
      language_summary: languageSummary,
      failure_cases: failureCases,
      findings,
      total_results: rows.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to fetch evaluations: ${String(err)}` },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const resultId = typeof body.result_id === "string" ? body.result_id : "";
    const runId = typeof body.run_id === "string" ? body.run_id : "";

    if (!resultId || !runId) {
      return NextResponse.json(
        { error: "result_id and run_id are required." },
        { status: 400 }
      );
    }

    const supabase = getSupabase();
    const evalId = crypto.randomUUID();
    const evaluatedAt = new Date().toISOString();

    const toScore = (v: unknown) =>
      typeof v === "number" && v >= 1 && v <= 5 ? Math.round(v) : null;

    const { error } = await supabase.from("evaluations").upsert(
      {
        id: evalId,
        result_id: resultId,
        run_id: runId,
        correctness: toScore(body.correctness),
        completeness: toScore(body.completeness),
        relevance: toScore(body.relevance),
        faithfulness: toScore(body.faithfulness),
        malayalam_quality: toScore(body.malayalam_quality),
        clarity: toScore(body.clarity),
        naturalness: toScore(body.naturalness),
        grammar: toScore(body.grammar),
        terminology: toScore(body.terminology),
        citation_accuracy: toScore(body.citation_accuracy),
        hallucination_detected: Boolean(body.hallucination_detected),
        failure_category:
          typeof body.failure_category === "string" ? body.failure_category : "",
        comments: typeof body.comments === "string" ? body.comments : "",
        evaluated_at: evaluatedAt,
      },
      { onConflict: "result_id" }
    );

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      saved: true,
      result_id: resultId,
      evaluated_at: evaluatedAt,
    });
  } catch (err) {
    return NextResponse.json(
      { error: `Failed to save evaluation: ${String(err)}` },
      { status: 500 }
    );
  }
}
