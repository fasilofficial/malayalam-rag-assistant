"use client";

import React, { useEffect, useState } from "react";
import {
  Play,
  Upload,
  Download,
  ClipboardCheck,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  DatasetRecord,
  ExperimentRun,
  RetrievalMode,
  RetrievedChunk,
  SourceCitation,
} from "@/lib/types";
import { getStoredSettings } from "@/lib/settings";

interface ExperimentResultWithEval {
  id: string;
  run_id: string;
  question_id: string;
  group_id: string;
  question: string;
  language: string;
  category: string;
  reference_answer: string;
  expected_facts: string[];
  source_document: string;
  source_url: string;
  mode: RetrievalMode;
  generated_answer: string;
  retrieved_chunks: RetrievedChunk[];
  citations: SourceCitation[];
  response_time_ms: number;
  error_status: string;
  retrieval_metrics: {
    precision_at_k: number | null;
    recall_at_k: number | null;
    mrr: number | null;
  };
  evaluation: {
    id: string;
    correctness: number | null;
    completeness: number | null;
    relevance: number | null;
    faithfulness: number | null;
    malayalam_quality: number | null;
    clarity: number | null;
    naturalness: number | null;
    grammar: number | null;
    terminology: number | null;
    citation_accuracy: number | null;
    hallucination_detected: boolean;
    failure_category: string;
    comments: string;
  } | null;
}

const FAILURE_CATEGORIES = [
  "",
  "Incorrect answer",
  "Missing information",
  "Incorrect retrieval",
  "Poor Malayalam",
  "Unsupported claim",
  "Incorrect citation",
  "Query not understood",
  "Other",
];

export default function ExperimentsPage() {
  const [datasets, setDatasets] = useState<DatasetRecord[]>([]);
  const [runs, setRuns] = useState<ExperimentRun[]>([]);
  const [selectedDatasetId, setSelectedDatasetId] = useState("");
  const [mode, setMode] = useState<RetrievalMode>("hybrid_rag");
  const [topK, setTopK] = useState(5);
  const [running, setRunning] = useState(false);

  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [results, setResults] = useState<ExperimentResultWithEval[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [autoEvaluating, setAutoEvaluating] = useState(false);

  // Dataset upload state
  const [datasetFile, setDatasetFile] = useState<File | null>(null);
  const [datasetName, setDatasetName] = useState("");
  const [uploadingDataset, setUploadingDataset] = useState(false);

  // Evaluation modal state
  const [activeResult, setActiveResult] =
    useState<ExperimentResultWithEval | null>(null);
  const [correctness, setCorrectness] = useState<number>(3);
  const [completeness, setCompleteness] = useState<number>(3);
  const [relevance, setRelevance] = useState<number>(3);
  const [faithfulness, setFaithfulness] = useState<number>(3);
  const [malayalamQuality, setMalayalamQuality] = useState<number>(3);
  const [clarity, setClarity] = useState<number>(3);
  const [naturalness, setNaturalness] = useState<number>(3);
  const [grammar, setGrammar] = useState<number>(3);
  const [terminology, setTerminology] = useState<number>(3);
  const [citationAccuracy, setCitationAccuracy] = useState<number>(3);
  const [hallucination, setHallucination] = useState(false);
  const [failureCategory, setFailureCategory] = useState("");
  const [comments, setComments] = useState("");
  const [savingEval, setSavingEval] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadDatasetsAndRuns = async () => {
    try {
      const [dsRes, expRes] = await Promise.all([
        fetch("/api/datasets"),
        fetch("/api/experiments"),
      ]);
      const dsData = await dsRes.json();
      const expData = await expRes.json();

      const dsList: DatasetRecord[] = dsData.datasets || [];
      setDatasets(dsList);
      if (dsList.length > 0 && !selectedDatasetId) {
        setSelectedDatasetId(dsList[0].id);
      }

      const runList: ExperimentRun[] = expData.runs || [];
      setRuns(runList);
      if (runList.length > 0 && !selectedRunId) {
        setSelectedRunId(runList[0].id);
      }
    } catch {
      setError("Failed to load datasets or experiment runs.");
    }
  };

  useEffect(() => {
    loadDatasetsAndRuns();
  }, []);

  useEffect(() => {
    if (!selectedRunId) {
      setResults([]);
      return;
    }
    setLoadingResults(true);
    fetch(`/api/experiments?run_id=${encodeURIComponent(selectedRunId)}`)
      .then((res) => res.json())
      .then((data) => {
        setResults(data.results || []);
      })
      .catch(() => setError("Failed to load experiment results."))
      .finally(() => setLoadingResults(false));
  }, [selectedRunId]);

  const handleUploadDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!datasetFile) return;

    setUploadingDataset(true);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", datasetFile);
      formData.append("name", datasetName.trim() || datasetFile.name);

      const res = await fetch("/api/datasets/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to upload dataset.");
      } else {
        setSuccess(
          `Imported dataset "${data.dataset.name}" (${data.dataset.question_count} questions).`
        );
        setDatasetFile(null);
        setDatasetName("");
        setSelectedDatasetId(data.dataset.id);
        await loadDatasetsAndRuns();
      }
    } catch {
      setError("Network error while uploading dataset.");
    } finally {
      setUploadingDataset(false);
    }
  };

  const handleRunExperiment = async () => {
    if (!selectedDatasetId) {
      setError("Please select a dataset.");
      return;
    }

    setRunning(true);
    setError(null);
    setSuccess(null);

    try {
      const settings = getStoredSettings();
      const res = await fetch("/api/experiments/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dataset_id: selectedDatasetId,
          mode,
          top_k: topK,
          model: settings.model || undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Experiment run failed.");
      } else {
        setSuccess(
          `Completed ${data.run.mode} run on "${data.run.dataset_name}" (${data.run.total_questions} questions).`
        );
        await loadDatasetsAndRuns();
        setSelectedRunId(data.run.id);
      }
    } catch {
      setError("Network error while running experiment.");
    } finally {
      setRunning(false);
    }
  };

  const handleAutoEvaluateRun = async () => {
    if (!selectedRunId) return;
    setAutoEvaluating(true);
    setError(null);
    setSuccess(null);

    try {
      const settings = getStoredSettings();
      const res = await fetch("/api/evaluations/auto", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run_id: selectedRunId,
          model: settings.model || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Auto-evaluation failed.");
      } else {
        setSuccess(
          `Auto-evaluated ${data.evaluated_count} question(s) in this run.`
        );
        const expRes = await fetch(
          `/api/experiments?run_id=${encodeURIComponent(selectedRunId)}`
        );
        const expData = await expRes.json();
        setResults(expData.results || []);
      }
    } catch {
      setError("Network error while auto-evaluating run.");
    } finally {
      setAutoEvaluating(false);
    }
  };

  const handleClearAllResults = async () => {
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/experiments", { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to clear test results.");
      } else {
        setRuns([]);
        setResults([]);
        setSelectedRunId("");
        setSuccess("Cleared all test results.");
      }
    } catch {
      setError("Network error while clearing test results.");
    }
  };

  const openEvaluationModal = (resItem: ExperimentResultWithEval) => {
    setActiveResult(resItem);
    const ev = resItem.evaluation;
    setCorrectness(ev?.correctness ?? 3);
    setCompleteness(ev?.completeness ?? 3);
    setRelevance(ev?.relevance ?? 3);
    setFaithfulness(ev?.faithfulness ?? 3);
    setMalayalamQuality(ev?.malayalam_quality ?? 3);
    setClarity(ev?.clarity ?? 3);
    setNaturalness(ev?.naturalness ?? 3);
    setGrammar(ev?.grammar ?? 3);
    setTerminology(ev?.terminology ?? 3);
    setCitationAccuracy(ev?.citation_accuracy ?? 3);
    setHallucination(ev?.hallucination_detected ?? false);
    setFailureCategory(ev?.failure_category ?? "");
    setComments(ev?.comments ?? "");
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeResult) return;

    setSavingEval(true);
    setError(null);

    try {
      const isLlmOnly = activeResult.mode === "llm_only";
      const res = await fetch("/api/evaluations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          result_id: activeResult.id,
          run_id: activeResult.run_id,
          correctness,
          completeness,
          relevance,
          faithfulness: isLlmOnly ? null : faithfulness,
          malayalam_quality: malayalamQuality,
          clarity,
          naturalness,
          grammar,
          terminology,
          citation_accuracy: isLlmOnly ? null : citationAccuracy,
          hallucination_detected: hallucination,
          failure_category: failureCategory,
          comments,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to save evaluation.");
      } else {
        setActiveResult(null);
        // Refresh current run results
        const expRes = await fetch(
          `/api/experiments?run_id=${encodeURIComponent(selectedRunId)}`
        );
        const expData = await expRes.json();
        setResults(expData.results || []);
        setSuccess("Saved human evaluation.");
      }
    } catch {
      setError("Network error while saving evaluation.");
    } finally {
      setSavingEval(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          Experiments &amp; Evaluation
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Run reproducible experiments comparing LLM-only, Basic RAG, and Hybrid
          RAG on the same test dataset, and perform human evaluation.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-2 text-sm text-red-900">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-start gap-2 text-sm text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Run Experiment Card */}
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h2 className="text-base font-medium text-slate-900">
            Run Experiment
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Test Dataset
            </label>
            <select
              value={selectedDatasetId}
              onChange={(e) => setSelectedDatasetId(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name} ({ds.question_count} questions)
                  {ds.is_sample ? " [Sample Template]" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Experiment Mode
              </label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as RetrievalMode)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                <option value="llm_only">LLM-only (Baseline)</option>
                <option value="basic_rag">Basic RAG (Vector)</option>
                <option value="hybrid_rag">Hybrid RAG (Vector + BM25)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Top K (for RAG)
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value) || 5)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-2"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={running || !selectedDatasetId}
            onClick={handleRunExperiment}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
          >
            {running ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>
              {running ? "Running Experiment..." : "Run Evaluation Experiment"}
            </span>
          </button>
        </div>

        {/* Import Dataset Card */}
        <form
          onSubmit={handleUploadDataset}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <h2 className="text-base font-medium text-slate-900">
            Import Verified Test Dataset (JSON / CSV)
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dataset Name
            </label>
            <input
              type="text"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              placeholder="e.g., Kerala Gov 100 Questions v1"
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Dataset File (.json or .csv)
            </label>
            <input
              type="file"
              accept=".json,.csv"
              onChange={(e) => setDatasetFile(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-slate-100 file:text-slate-700 hover:file:bg-slate-200"
            />
            <p className="text-xs text-slate-500 mt-1">
              Supports fields: <code>id</code>, <code>group_id</code>,{" "}
              <code>question</code>, <code>language</code>,{" "}
              <code>category</code>, <code>reference_answer</code>,{" "}
              <code>expected_facts</code>, <code>source_url</code>,{" "}
              <code>source_document</code>.
            </p>
          </div>

          <button
            type="submit"
            disabled={uploadingDataset || !datasetFile}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
          >
            {uploadingDataset ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>Import Dataset</span>
          </button>
        </form>
      </div>

      {/* Experiment Runs & Results Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="text-base font-medium text-slate-900">
              Experiment Results
            </h2>
            {runs.length > 0 && (
              <select
                value={selectedRunId}
                onChange={(e) => setSelectedRunId(e.target.value)}
                className="text-sm border border-slate-300 rounded-md px-2.5 py-1 bg-white"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.mode} — {r.dataset_name} ({r.total_questions} Qs) —{" "}
                    {new Date(r.created_at).toLocaleString()}
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedRunId && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={autoEvaluating}
                onClick={handleAutoEvaluateRun}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white rounded-md"
              >
                {autoEvaluating ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {autoEvaluating ? "Auto-Evaluating..." : "Auto-Evaluate Run"}
                </span>
              </button>
              <a
                href={`/api/experiments/export?run_id=${encodeURIComponent(
                  selectedRunId
                )}`}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md"
              >
                <Download className="w-3.5 h-3.5" />
                Export Run CSV
              </a>
              <button
                type="button"
                onClick={handleClearAllResults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-md"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear All Results
              </button>
            </div>
          )}
        </div>

        {runs.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No experiments have been run yet. Select a dataset and mode above to
            run your first experiment.
          </div>
        ) : loadingResults ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading experiment results...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">ID / Group</th>
                  <th className="px-4 py-3">Question</th>
                  <th className="px-4 py-3">Generated Answer</th>
                  <th className="px-4 py-3">Latency</th>
                  <th className="px-4 py-3">Evaluation</th>
                  <th className="px-4 py-3 text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {results.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50 align-top">
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="font-medium text-slate-900">
                        {item.question_id}
                      </div>
                      {item.group_id && (
                        <div className="text-xs text-slate-500">
                          {item.group_id}
                        </div>
                      )}
                      <span className="inline-block mt-1 px-1.5 py-0.5 text-xs rounded bg-slate-100 text-slate-700">
                        {item.language}
                      </span>
                    </td>
                    <td className="px-4 py-3 max-w-xs font-malayalam text-slate-800">
                      {item.question}
                    </td>
                    <td className="px-4 py-3 max-w-md font-malayalam text-slate-700">
                      {item.error_status ? (
                        <span className="text-red-600 text-xs">
                          Error: {item.error_status}
                        </span>
                      ) : (
                        <div className="line-clamp-4 whitespace-pre-wrap">
                          {item.generated_answer}
                        </div>
                      )}
                      {item.citations.length > 0 && (
                        <div className="text-xs text-emerald-700 mt-1">
                          Citations:{" "}
                          {item.citations
                            .map(
                              (c) =>
                                `${c.document_name}${
                                  c.page_number ? ` (p.${c.page_number})` : ""
                                }`
                            )
                            .join(", ")}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {(item.response_time_ms / 1000).toFixed(2)}s
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {item.evaluation ? (
                        <div className="text-xs space-y-0.5">
                          <div className="text-emerald-700 font-medium">
                            {item.evaluation.comments?.startsWith("[Auto-Eval")
                              ? "Auto-Evaluated"
                              : "Human-Evaluated"}
                          </div>
                          <div>
                            Accuracy: {item.evaluation.correctness}/5
                          </div>
                          {item.evaluation.hallucination_detected && (
                            <div className="text-red-600 font-medium">
                              Hallucination
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          Not evaluated
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEvaluationModal(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded border border-slate-300 hover:bg-slate-100 text-slate-700"
                      >
                        <ClipboardCheck className="w-3.5 h-3.5" />
                        Evaluate
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Human Evaluation Modal */}
      {activeResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Human Evaluation — {activeResult.question_id} (
                  {activeResult.mode})
                </h3>
                <p className="text-xs text-slate-500">
                  Language: {activeResult.language} | Latency:{" "}
                  {(activeResult.response_time_ms / 1000).toFixed(2)}s
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveResult(null)}
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase">
                  Question
                </p>
                <p className="font-malayalam text-slate-900 mt-0.5">
                  {activeResult.question}
                </p>
              </div>

              {activeResult.reference_answer && (
                <div className="bg-slate-50 p-3 rounded border border-slate-200">
                  <p className="text-xs font-semibold text-slate-500 uppercase">
                    Reference Answer
                  </p>
                  <p className="font-malayalam text-slate-800 mt-0.5">
                    {activeResult.reference_answer}
                  </p>
                </div>
              )}

              <div className="bg-emerald-50/50 p-3 rounded border border-emerald-200">
                <p className="text-xs font-semibold text-emerald-800 uppercase">
                  Generated Answer
                </p>
                <p className="font-malayalam text-slate-900 mt-0.5 whitespace-pre-wrap">
                  {activeResult.generated_answer || activeResult.error_status}
                </p>
              </div>

              {activeResult.retrieved_chunks.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-slate-500 uppercase mb-1">
                    Retrieved Context ({activeResult.retrieved_chunks.length}{" "}
                    chunks)
                  </p>
                  <div className="max-h-40 overflow-y-auto space-y-2 border border-slate-200 rounded p-2.5 bg-slate-50">
                    {activeResult.retrieved_chunks.map((c, idx) => (
                      <div key={idx} className="text-xs text-slate-700">
                        <span className="font-semibold">
                          [{c.document_name}
                          {c.page_number ? `, p.${c.page_number}` : ""}]
                        </span>{" "}
                        {c.content}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleSaveEvaluation} className="space-y-4 pt-2 border-t border-slate-200">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Accuracy / Correctness (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={correctness}
                    onChange={(e) => setCorrectness(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Completeness (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={completeness}
                    onChange={(e) => setCompleteness(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Response Relevance (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={relevance}
                    onChange={(e) => setRelevance(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Faithfulness (1–5)
                  </label>
                  {activeResult.mode === "llm_only" ? (
                    <div className="text-xs text-slate-400 py-2">
                      N/A (LLM-only)
                    </div>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={faithfulness}
                      onChange={(e) => setFaithfulness(Number(e.target.value))}
                      className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Malayalam Quality (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={malayalamQuality}
                    onChange={(e) => setMalayalamQuality(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Citation Accuracy (1–5)
                  </label>
                  {activeResult.mode === "llm_only" ? (
                    <div className="text-xs text-slate-400 py-2">
                      N/A (LLM-only)
                    </div>
                  ) : (
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={citationAccuracy}
                      onChange={(e) =>
                        setCitationAccuracy(Number(e.target.value))
                      }
                      className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Clarity (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={clarity}
                    onChange={(e) => setClarity(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Naturalness (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={naturalness}
                    onChange={(e) => setNaturalness(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Grammar (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={grammar}
                    onChange={(e) => setGrammar(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Terminology (1–5)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={terminology}
                    onChange={(e) => setTerminology(Number(e.target.value))}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Failure Category (if applicable)
                  </label>
                  <select
                    value={failureCategory}
                    onChange={(e) => setFailureCategory(e.target.value)}
                    className="w-full text-sm border border-slate-300 rounded px-2.5 py-1.5 bg-white"
                  >
                    {FAILURE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat || "None / No Failure"}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="flex items-center gap-2 text-sm text-slate-800 pt-4">
                  <input
                    type="checkbox"
                    checked={hallucination}
                    onChange={(e) => setHallucination(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Hallucination / Unsupported claim detected</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Evaluator Comments
                </label>
                <textarea
                  rows={2}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Notes on answer quality, retrieval, or Malayalam phrasing..."
                  className="w-full text-sm border border-slate-300 rounded px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveResult(null)}
                  className="px-4 py-2 text-sm text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEval}
                  className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                >
                  {savingEval ? "Saving..." : "Save Evaluation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
