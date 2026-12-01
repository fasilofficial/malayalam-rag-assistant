"use client";

import React, { useEffect, useState } from "react";
import { Download, AlertTriangle, BarChart3 } from "lucide-react";

interface ModeSummary {
  mode: "llm_only" | "basic_rag" | "hybrid_rag";
  total_runs: number;
  evaluated_count: number;
  avg_correctness: number | null;
  avg_faithfulness: number | null;
  avg_malayalam_quality: number | null;
  avg_citation_accuracy: number | null;
  hallucination_pct: number | null;
  avg_latency_ms: number | null;
  precision_at_k: number | null;
  recall_at_k: number | null;
  mrr: number | null;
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

function BarRow({
  label,
  value,
  max = 5,
  unit = "/5",
  colorClass = "bg-emerald-600",
}: {
  label: string;
  value: number | null;
  max?: number;
  unit?: string;
  colorClass?: string;
}) {
  const pct = value !== null ? Math.min(100, Math.round((value / max) * 100)) : 0;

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
  const [failures, setFailures] = useState<FailureCase[]>([]);
  const [totalResults, setTotalResults] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/evaluations")
      .then((res) => res.json())
      .then((data) => {
        setSummary(data.summary || []);
        setFailures(data.failure_cases || []);
        setTotalResults(data.total_results || 0);
      })
      .finally(() => setLoading(false));
  }, []);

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
            responses to see real comparison metrics, charts, and failure
            analysis here.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Evaluation Results Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Comparison of LLM-only, Basic RAG, and Hybrid RAG based on{" "}
            {totalResults} recorded experiment result(s).
          </p>
        </div>

        <a
          href="/api/experiments/export"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium bg-emerald-700 hover:bg-emerald-800 text-white rounded-md"
        >
          <Download className="w-4 h-4" />
          Export All Results (CSV)
        </a>
      </div>

      {/* Summary Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-base font-medium text-slate-900">
            Summary Metrics by Mode
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
              <tr>
                <th className="px-4 py-3">Mode</th>
                <th className="px-4 py-3">Runs / Eval</th>
                <th className="px-4 py-3">Correctness</th>
                <th className="px-4 py-3">Faithfulness</th>
                <th className="px-4 py-3">Malayalam</th>
                <th className="px-4 py-3">Citation Acc.</th>
                <th className="px-4 py-3">Hallucination</th>
                <th className="px-4 py-3">Avg Latency</th>
                <th className="px-4 py-3">P@K / R@K / MRR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {summary.map((row) => (
                <tr key={row.mode} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {MODE_LABELS[row.mode]}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.total_runs} / {row.evaluated_count}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.avg_correctness !== null
                      ? `${row.avg_correctness} / 5`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.mode === "llm_only"
                      ? "N/A"
                      : row.avg_faithfulness !== null
                      ? `${row.avg_faithfulness} / 5`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.avg_malayalam_quality !== null
                      ? `${row.avg_malayalam_quality} / 5`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.mode === "llm_only"
                      ? "N/A"
                      : row.avg_citation_accuracy !== null
                      ? `${row.avg_citation_accuracy} / 5`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.hallucination_pct !== null
                      ? `${row.hallucination_pct}%`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.avg_latency_ms !== null
                      ? `${(row.avg_latency_ms / 1000).toFixed(2)}s`
                      : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {row.mode === "llm_only"
                      ? "N/A"
                      : row.precision_at_k !== null
                      ? `${row.precision_at_k} / ${row.recall_at_k} / ${row.mrr}`
                      : "No ref doc"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Comparison Charts */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Average Answer Correctness (1–5)
          </h3>
          {summary.map((s) => (
            <BarRow
              key={s.mode}
              label={MODE_LABELS[s.mode]}
              value={s.avg_correctness}
              colorClass="bg-emerald-600"
            />
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Average Faithfulness to Retrieved Docs (1–5)
          </h3>
          {summary.map((s) => (
            <BarRow
              key={s.mode}
              label={MODE_LABELS[s.mode]}
              value={s.mode === "llm_only" ? null : s.avg_faithfulness}
              colorClass="bg-blue-600"
            />
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Malayalam Language Quality (1–5)
          </h3>
          {summary.map((s) => (
            <BarRow
              key={s.mode}
              label={MODE_LABELS[s.mode]}
              value={s.avg_malayalam_quality}
              colorClass="bg-teal-600"
            />
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">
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

      {/* Failure Analysis */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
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
      </div>
    </div>
  );
}
