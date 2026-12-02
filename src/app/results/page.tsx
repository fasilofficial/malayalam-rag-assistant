"use client";

import React, { useEffect, useState } from "react";
import {
  Download,
  AlertTriangle,
  BarChart3,
  Search,
  Languages,
  ShieldCheck,
  FileText,
  Sparkles,
  Loader2,
  Trash2,
} from "lucide-react";
import { getStoredSettings } from "@/lib/settings";

interface ModeSummary {
  mode: "llm_only" | "basic_rag" | "hybrid_rag";
  total_runs: number;
  evaluated_count: number;
  avg_correctness: number | null;
  avg_completeness: number | null;
  avg_relevance: number | null;
  avg_faithfulness: number | null;
  accuracy_pct: number | null;
  completeness_pct: number | null;
  relevance_pct: number | null;
  faithfulness_pct: number | null;
  avg_malayalam_quality: number | null;
  avg_clarity: number | null;
  avg_naturalness: number | null;
  avg_grammar: number | null;
  avg_terminology: number | null;
  avg_citation_accuracy: number | null;
  hallucination_pct: number | null;
  avg_latency_ms: number | null;
  precision_at_k: number | null;
  recall_at_k: number | null;
  recall_at_k_pct: number | null;
  precision_at_k_pct: number | null;
  mrr: number | null;
}

interface LanguageSummaryRow {
  language: string;
  llm_only: ModeSummary;
  basic_rag: ModeSummary;
  hybrid_rag: ModeSummary;
}

interface FailureCase {
  result_id: string;
  mode: string;
  question_id: string;
  language: string;
  question: string;
  failure_category: string;
  hallucination_detected: boolean;
  comments: string;
}

const MODE_LABELS: Record<string, string> = {
  llm_only: "LLM-only",
  basic_rag: "Basic RAG",
  hybrid_rag: "Hybrid RAG",
};

function fmtPct(val: number | null): string {
  return val !== null ? `${val}%` : "Pending Eval";
}

function fmtScore(val: number | null): string {
  return val !== null ? `${val} / 5` : "—";
}

function BarRow({
  label,
  value,
  max = 100,
  unit = "%",
  colorClass = "bg-emerald-600",
}: {
  label: string;
  value: number | null;
  max?: number;
  unit?: string;
  colorClass?: string;
}) {
  const pct =
    value !== null ? Math.min(100, Math.round((value / max) * 100)) : 0;

  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-slate-700">
        <span className="font-medium">{label}</span>
        <span>{value !== null ? `${value}${unit}` : "N/A"}</span>
      </div>
      <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full ${colorClass}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

export default function ResultsPage() {
  const [summary, setSummary] = useState<ModeSummary[]>([]);
  const [languageSummary, setLanguageSummary] = useState<LanguageSummaryRow[]>(
    []
  );
  const [failures, setFailures] = useState<FailureCase[]>([]);
  const [findings, setFindings] = useState<string[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [loading, setLoading] = useState(true);
  const [autoEvaluating, setAutoEvaluating] = useState(false);

  const loadEvaluations = () => {
    return fetch("/api/evaluations")
      .then((res) => res.json())
      .then((data) => {
        setSummary(data.summary || []);
        setLanguageSummary(data.language_summary || []);
        setFailures(data.failure_cases || []);
        setFindings(data.findings || []);
        setTotalResults(data.total_results || 0);
      });
  };

  useEffect(() => {
    loadEvaluations().finally(() => setLoading(false));
  }, []);

  const handleAutoEvaluateAll = async () => {
    setAutoEvaluating(true);
    try {
      const settings = getStoredSettings();
      await fetch("/api/evaluations/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run_id: "all",
          model: settings.model || undefined,
        }),
      });
      await loadEvaluations();
    } finally {
      setAutoEvaluating(false);
    }
  };

  const handleClearAllResults = async () => {
    const res = await fetch("/api/experiments", { method: "DELETE" });
    if (res.ok) {
      await loadEvaluations();
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        Loading evaluation results...
      </div>
    );
  }

  if (totalResults === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Evaluation Results Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Compare LLM-only, Basic RAG, and Hybrid RAG performance using real
            experiment runs and human evaluations.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
          <BarChart3 className="w-8 h-8 text-slate-400 mx-auto" />
          <h2 className="text-base font-medium text-slate-900">
            No Experiment Results Yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Run experiments on the <strong>Experiments</strong> page and rate
            responses to see overall comparison, retrieval analysis,
            language-wise performance, faithfulness, and findings here.
          </p>
        </div>
      </div>
    );
  }

  const llm = summary.find((s) => s.mode === "llm_only");
  const basic = summary.find((s) => s.mode === "basic_rag");
  const hybrid = summary.find((s) => s.mode === "hybrid_rag");
  const pendingCount = summary.reduce(
    (acc, s) => acc + Math.max(0, s.total_runs - s.evaluated_count),
    0
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Evaluation Results &amp; Research Analysis
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Empirical comparison of LLM-only, Basic RAG, and Hybrid RAG across{" "}
            {totalResults} recorded experiment result(s).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {pendingCount > 0 && (
            <button
              type="button"
              disabled={autoEvaluating}
              onClick={handleAutoEvaluateAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white rounded-md"
            >
              {autoEvaluating ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {autoEvaluating
                  ? "Evaluating Pending..."
                  : `Auto-Evaluate ${pendingCount} Pending`}
              </span>
            </button>
          )}
          <a
            href="/api/experiments/export"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-md"
          >
            <Download className="w-4 h-4" />
            Export All Results (CSV)
          </a>
          <button
            type="button"
            onClick={handleClearAllResults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-md"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Results
          </button>
        </div>
      </div>

      {/* 1. Overall Performance Comparison */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">
            1. Overall Performance Comparison
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Evaluation Metric</th>
                <th className="px-4 py-3">LLM-only</th>
                <th className="px-4 py-3">Basic RAG</th>
                <th className="px-4 py-3">Hybrid RAG</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Runs / Evaluated
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {llm ? `${llm.total_runs} / ${llm.evaluated_count}` : "0 / 0"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {basic
                    ? `${basic.total_runs} / ${basic.evaluated_count}`
                    : "0 / 0"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {hybrid
                    ? `${hybrid.total_runs} / ${hybrid.evaluated_count}`
                    : "0 / 0"}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Answer Accuracy (%)
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(llm?.accuracy_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(basic?.accuracy_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(hybrid?.accuracy_pct ?? null)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Answer Completeness (%)
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(llm?.completeness_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(basic?.completeness_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(hybrid?.completeness_pct ?? null)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Faithfulness (%)
                </td>
                <td className="px-4 py-2.5 text-slate-400">N/A</td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(basic?.faithfulness_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(hybrid?.faithfulness_pct ?? null)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Response Relevance (%)
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(llm?.relevance_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(basic?.relevance_pct ?? null)}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {fmtPct(hybrid?.relevance_pct ?? null)}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Retrieval Recall@K (%)
                </td>
                <td className="px-4 py-2.5 text-slate-400">N/A</td>
                <td className="px-4 py-2.5 text-slate-700">
                  {basic?.recall_at_k_pct !== null &&
                  basic?.recall_at_k_pct !== undefined
                    ? `${basic.recall_at_k_pct}%`
                    : "—"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {hybrid?.recall_at_k_pct !== null &&
                  hybrid?.recall_at_k_pct !== undefined
                    ? `${hybrid.recall_at_k_pct}%`
                    : "—"}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">MRR</td>
                <td className="px-4 py-2.5 text-slate-400">N/A</td>
                <td className="px-4 py-2.5 text-slate-700">
                  {basic?.mrr !== null && basic?.mrr !== undefined
                    ? basic.mrr
                    : "—"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {hybrid?.mrr !== null && hybrid?.mrr !== undefined
                    ? hybrid.mrr
                    : "—"}
                </td>
              </tr>
              <tr className="hover:bg-slate-50">
                <td className="px-4 py-2.5 font-medium text-slate-800">
                  Average Response Latency
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {llm?.avg_latency_ms !== null &&
                  llm?.avg_latency_ms !== undefined
                    ? `${(llm.avg_latency_ms / 1000).toFixed(2)}s`
                    : "—"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {basic?.avg_latency_ms !== null &&
                  basic?.avg_latency_ms !== undefined
                    ? `${(basic.avg_latency_ms / 1000).toFixed(2)}s`
                    : "—"}
                </td>
                <td className="px-4 py-2.5 text-slate-700">
                  {hybrid?.avg_latency_ms !== null &&
                  hybrid?.avg_latency_ms !== undefined
                    ? `${(hybrid.avg_latency_ms / 1000).toFixed(2)}s`
                    : "—"}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Retrieval Performance Analysis */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Search className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">
            2. Retrieval Performance Analysis (Basic RAG vs Hybrid RAG)
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Precision@K (%)
            </h3>
            <BarRow
              label="Basic RAG"
              value={basic?.precision_at_k_pct ?? null}
              colorClass="bg-blue-600"
            />
            <BarRow
              label="Hybrid RAG"
              value={hybrid?.precision_at_k_pct ?? null}
              colorClass="bg-emerald-600"
            />
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Recall@K (%)
            </h3>
            <BarRow
              label="Basic RAG"
              value={basic?.recall_at_k_pct ?? null}
              colorClass="bg-blue-600"
            />
            <BarRow
              label="Hybrid RAG"
              value={hybrid?.recall_at_k_pct ?? null}
              colorClass="bg-emerald-600"
            />
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Mean Reciprocal Rank (MRR)
            </h3>
            <BarRow
              label="Basic RAG"
              value={basic?.mrr ?? null}
              max={1}
              unit=""
              colorClass="bg-blue-600"
            />
            <BarRow
              label="Hybrid RAG"
              value={hybrid?.mrr ?? null}
              max={1}
              unit=""
              colorClass="bg-emerald-600"
            />
          </div>
        </div>
      </section>

      {/* 3. Language-wise Performance Analysis */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <Languages className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">
            3. Language-wise Performance Analysis (Malayalam / English /
            Manglish)
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Language</th>
                <th className="px-4 py-3">LLM-only (Acc / Lat)</th>
                <th className="px-4 py-3">
                  Basic RAG (Acc / Faith / R@K / Lat)
                </th>
                <th className="px-4 py-3">
                  Hybrid RAG (Acc / Faith / R@K / Lat)
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {languageSummary.map((row) => (
                <tr key={row.language} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {row.language}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.llm_only.total_runs === 0
                      ? "—"
                      : `${fmtPct(row.llm_only.accuracy_pct)} / ${
                          row.llm_only.avg_latency_ms !== null
                            ? `${(row.llm_only.avg_latency_ms / 1000).toFixed(2)}s`
                            : "—"
                        }`}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.basic_rag.total_runs === 0
                      ? "—"
                      : `${fmtPct(row.basic_rag.accuracy_pct)} / ${fmtPct(
                          row.basic_rag.faithfulness_pct
                        )} / ${
                          row.basic_rag.recall_at_k_pct !== null
                            ? `${row.basic_rag.recall_at_k_pct}%`
                            : "—"
                        } / ${
                          row.basic_rag.avg_latency_ms !== null
                            ? `${(row.basic_rag.avg_latency_ms / 1000).toFixed(2)}s`
                            : "—"
                        }`}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.hybrid_rag.total_runs === 0
                      ? "—"
                      : `${fmtPct(row.hybrid_rag.accuracy_pct)} / ${fmtPct(
                          row.hybrid_rag.faithfulness_pct
                        )} / ${
                          row.hybrid_rag.recall_at_k_pct !== null
                            ? `${row.hybrid_rag.recall_at_k_pct}%`
                            : "—"
                        } / ${
                          row.hybrid_rag.avg_latency_ms !== null
                            ? `${(row.hybrid_rag.avg_latency_ms / 1000).toFixed(2)}s`
                            : "—"
                        }`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Answer Quality and Faithfulness */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">
            4. Answer Quality &amp; Faithfulness
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Faithfulness to Retrieved Context (%)
            </h3>
            {summary.map((s) => (
              <BarRow
                key={s.mode}
                label={MODE_LABELS[s.mode]}
                value={s.mode === "llm_only" ? null : s.faithfulness_pct}
                colorClass="bg-blue-600"
              />
            ))}
          </div>

          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Hallucination Rate (%)
            </h3>
            {summary.map((s) => (
              <BarRow
                key={s.mode}
                label={MODE_LABELS[s.mode]}
                value={s.hallucination_pct}
                max={100}
                unit="%"
                colorClass="bg-red-500"
              />
            ))}
          </div>
        </div>

        <div className="overflow-x-auto pt-2 border-t border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-2.5">Mode</th>
                <th className="px-4 py-2.5">Malayalam Quality</th>
                <th className="px-4 py-2.5">Clarity</th>
                <th className="px-4 py-2.5">Naturalness</th>
                <th className="px-4 py-2.5">Grammar</th>
                <th className="px-4 py-2.5">Terminology</th>
                <th className="px-4 py-2.5">Citation Acc.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summary.map((s) => (
                <tr key={s.mode}>
                  <td className="px-4 py-2.5 font-medium text-slate-900">
                    {MODE_LABELS[s.mode]}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {fmtScore(s.avg_malayalam_quality)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {fmtScore(s.avg_clarity)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {fmtScore(s.avg_naturalness)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {fmtScore(s.avg_grammar)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {fmtScore(s.avg_terminology)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-700">
                    {s.mode === "llm_only"
                      ? "N/A"
                      : fmtScore(s.avg_citation_accuracy)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 5. Discussion of Findings & Failure Analysis */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <FileText className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-semibold text-slate-900">
            5. Discussion of Findings
          </h2>
        </div>

        <ul className="list-disc pl-5 space-y-1.5 text-sm text-slate-800">
          {findings.map((f, idx) => (
            <li key={idx}>{f}</li>
          ))}
        </ul>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <h2 className="text-base font-medium text-slate-900">
            Failure Analysis ({failures.length} flagged case(s))
          </h2>
        </div>

        {failures.length === 0 ? (
          <div className="p-6 text-sm text-slate-500">
            No failure cases or hallucinations have been flagged during human
            evaluation yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Mode</th>
                  <th className="px-4 py-3">Question ID / Lang</th>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Failure Category</th>
                  <th className="px-4 py-3">Evaluator Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {failures.map((f) => (
                  <tr key={f.result_id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-800">
                      {MODE_LABELS[f.mode] || f.mode}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{f.question_id}</div>
                      <div className="text-xs text-slate-500">{f.language}</div>
                    </td>
                    <td className="px-4 py-3 font-malayalam text-slate-800 max-w-xs">
                      {f.question}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-block px-2 py-0.5 rounded text-xs font-medium bg-red-100 text-red-800">
                        {f.failure_category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600 max-w-xs">
                      {f.comments || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
