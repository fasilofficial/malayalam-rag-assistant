"use client";

import React, { useEffect, useState } from "react";
import {
  Upload,
  Globe,
  Trash2,
  RefreshCw,
  FileText,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ClipboardPaste,
} from "lucide-react";
import type { DocumentRecord } from "@/lib/types";

const SERVICE_CATEGORIES = [
  "Ration Card",
  "Income Certificate",
  "Birth Certificate",
  "e-District Services",
  "Welfare Schemes",
  "Other",
];

export default function KnowledgeBasePage() {
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submittingType, setSubmittingType] = useState<"file" | "url" | "text" | null>(null);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Upload form state
  const [file, setFile] = useState<File | null>(null);
  const [docName, setDocName] = useState("");
  const [department, setDepartment] = useState("");
  const [category, setCategory] = useState("Ration Card");
  const [sourceUrl, setSourceUrl] = useState("");
  const [language, setLanguage] = useState("Malayalam/English");

  // URL form state
  const [ingestUrl, setIngestUrl] = useState("");
  const [urlName, setUrlName] = useState("");
  const [urlDepartment, setUrlDepartment] = useState("");
  const [urlCategory, setUrlCategory] = useState("e-District Services");
  const [urlLanguage, setUrlLanguage] = useState("Malayalam/English");

  // Paste Text form state
  const [pasteName, setPasteName] = useState("");
  const [pasteDepartment, setPasteDepartment] = useState("");
  const [pasteCategory, setPasteCategory] = useState("Income Certificate");
  const [pasteLanguage, setPasteLanguage] = useState("Malayalam/English");
  const [pasteSourceUrl, setPasteSourceUrl] = useState("");
  const [pasteText, setPasteText] = useState("");

  const fetchDocuments = async () => {
    try {
      const res = await fetch("/api/documents");
      const data = await res.json();
      setDocuments(data.documents || []);
    } catch {
      setError("Failed to load documents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDocuments();
  }, []);

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError("Please select a PDF or TXT file.");
      return;
    }

    setSubmittingType("file");
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("name", docName.trim() || file.name);
      formData.append("department", department.trim());
      formData.append("category", category);
      formData.append("source_url", sourceUrl.trim());
      formData.append("language", language);

      const res = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to upload document.");
      } else {
        setSuccess(
          `Uploaded and indexed "${data.document.name}" (${data.document.chunk_count} chunks).`
        );
        setFile(null);
        setDocName("");
        setDepartment("");
        setSourceUrl("");
        const fileInput = document.getElementById(
          "file-upload-input"
        ) as HTMLInputElement | null;
        if (fileInput) fileInput.value = "";
        await fetchDocuments();
      }
    } catch {
      setError("Network error while uploading document.");
    } finally {
      setSubmittingType(null);
    }
  };

  const handleUrlIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestUrl.trim()) {
      setError("Please enter an official webpage URL.");
      return;
    }

    setSubmittingType("url");
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/documents/ingest-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: ingestUrl.trim(),
          name: urlName.trim() || undefined,
          department: urlDepartment.trim(),
          category: urlCategory,
          language: urlLanguage,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setError(data.error || "Failed to ingest URL.");
      } else {
        setSuccess(
          `Ingested and indexed "${data.document.name}" (${data.document.chunk_count} chunks).`
        );
        setIngestUrl("");
        setUrlName("");
        setUrlDepartment("");
        await fetchDocuments();
      }
    } catch {
      setError("Network error while ingesting URL.");
    } finally {
      setSubmittingType(null);
    }
  };

  const handlePasteText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteName.trim() || !pasteText.trim()) {
      setError("Please enter both a document name and text content.");
      return;
    }

    setSubmittingType("text");
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch("/api/documents/ingest-text", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: pasteName.trim(),
          department: pasteDepartment.trim(),
          category: pasteCategory,
          source_url: pasteSourceUrl.trim(),
          language: pasteLanguage,
          text: pasteText.trim(),
        }),
      });
      const rawText = await res.text();
      let data: { error?: string; document?: { name: string; chunk_count: number } } = {};
      try {
        data = JSON.parse(rawText);
      } catch {
        // Non-JSON response (e.g., 502/504 from reverse proxy)
      }

      if (!res.ok) {
        setError(
          data.error ||
            `Server returned HTTP ${res.status}. If running on Render Free tier (512 MB RAM), try setting EMBEDDING_MODEL=Xenova/multilingual-e5-small in Environment Variables.`
        );
      } else if (data.document) {
        setSuccess(
          `Indexed "${data.document.name}" (${data.document.chunk_count} chunks).`
        );
        setPasteName("");
        setPasteDepartment("");
        setPasteSourceUrl("");
        setPasteText("");
        await fetchDocuments();
      }
    } catch {
      setError("Network error while indexing pasted text.");
    } finally {
      setSubmittingType(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    setActionId(id);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json();
        setError(data.error || "Failed to delete document.");
      } else {
        setSuccess(`Deleted "${name}".`);
        await fetchDocuments();
      }
    } catch {
      setError("Network error while deleting document.");
    } finally {
      setActionId(null);
    }
  };

  const handleReindex = async (id: string, name: string) => {
    setActionId(id);
    setError(null);
    setSuccess(null);

    try {
      const res = await fetch(`/api/documents/${id}/reindex`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to re-index document.");
      } else {
        setSuccess(
          `Re-indexed "${name}" (${data.document.chunk_count} chunks).`
        );
        await fetchDocuments();
      }
    } catch {
      setError("Network error while re-indexing document.");
    } finally {
      setActionId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          RAG Knowledge Base
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Upload official Kerala government PDF or TXT documents, or ingest
          official webpages. Only uploaded/indexed documents are used in Basic
          RAG and Hybrid RAG modes.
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
        {/* Upload PDF / TXT */}
        <form
          onSubmit={handleFileUpload}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-base font-medium text-slate-900">
            <Upload className="w-4 h-4 text-emerald-700" />
            <h2>Upload PDF / TXT Document</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Document File (.pdf or .txt) *
            </label>
            <input
              id="file-upload-input"
              type="file"
              accept=".pdf,.txt"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setFile(f);
                if (f && !docName) setDocName(f.name);
              }}
              className="block w-full text-sm text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-medium file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Name
              </label>
              <input
                type="text"
                value={docName}
                onChange={(e) => setDocName(e.target.value)}
                placeholder="e.g., Ration Card Guidelines"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g., Civil Supplies Dept"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Service / Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Language
              </label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
              >
                <option value="Malayalam/English">Malayalam / English</option>
                <option value="Malayalam">Malayalam</option>
                <option value="English">English</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Official Source URL (optional)
            </label>
            <input
              type="url"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://civilsupplieskerala.gov.in/..."
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
            />
          </div>

          <button
            type="submit"
            disabled={submittingType !== null || !file}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
          >
            {submittingType === "file" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            <span>
              {submittingType === "file"
                ? "Processing & Indexing..."
                : "Upload & Index"}
            </span>
          </button>
        </form>

        {/* Webpage URL Ingestion */}
        <form
          onSubmit={handleUrlIngest}
          className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
        >
          <div className="flex items-center gap-2 text-base font-medium text-slate-900">
            <Globe className="w-4 h-4 text-emerald-700" />
            <h2>Ingest Official Webpage URL</h2>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Webpage URL *
            </label>
            <input
              type="url"
              value={ingestUrl}
              onChange={(e) => setIngestUrl(e.target.value)}
              placeholder="https://edistrict.kerala.gov.in/..."
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Name (optional)
              </label>
              <input
                type="text"
                value={urlName}
                onChange={(e) => setUrlName(e.target.value)}
                placeholder="Auto-detected from page title"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Department
              </label>
              <input
                type="text"
                value={urlDepartment}
                onChange={(e) => setUrlDepartment(e.target.value)}
                placeholder="e.g., Revenue Department"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Service / Category
              </label>
              <select
                value={urlCategory}
                onChange={(e) => setUrlCategory(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
              >
                {SERVICE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Language
              </label>
              <select
                value={urlLanguage}
                onChange={(e) => setUrlLanguage(e.target.value)}
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
              >
                <option value="Malayalam/English">Malayalam / English</option>
                <option value="Malayalam">Malayalam</option>
                <option value="English">English</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={submittingType !== null || !ingestUrl.trim()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
          >
            {submittingType === "url" ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Globe className="w-4 h-4" />
            )}
            <span>
              {submittingType === "url"
                ? "Fetching & Indexing..."
                : "Ingest URL"}
            </span>
          </button>
        </form>
      </div>

      {/* Paste Text / Portal Content */}
      <form
        onSubmit={handlePasteText}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <div className="flex items-center gap-2 text-base font-medium text-slate-900">
          <ClipboardPaste className="w-4 h-4 text-emerald-700" />
          <h2>Paste Text / Portal Content</h2>
        </div>
        <p className="text-xs text-slate-500">
          Useful for copying service details directly from portals like
          e-District modals where static URL fetching cannot read popup content.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Document Name *
            </label>
            <input
              type="text"
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              placeholder="e.g., e-District Income Certificate"
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department
            </label>
            <input
              type="text"
              value={pasteDepartment}
              onChange={(e) => setPasteDepartment(e.target.value)}
              placeholder="e.g., Revenue Department"
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Service / Category
            </label>
            <select
              value={pasteCategory}
              onChange={(e) => setPasteCategory(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
            >
              {SERVICE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Language
            </label>
            <select
              value={pasteLanguage}
              onChange={(e) => setPasteLanguage(e.target.value)}
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5 bg-white"
            >
              <option value="Malayalam/English">Malayalam / English</option>
              <option value="Malayalam">Malayalam</option>
              <option value="English">English</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Official Source URL (optional)
          </label>
          <input
            type="url"
            value={pasteSourceUrl}
            onChange={(e) => setPasteSourceUrl(e.target.value)}
            placeholder="https://edistrict.kerala.gov.in/..."
            className="w-full text-sm border border-slate-300 rounded-md px-3 py-1.5"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Content *
          </label>
          <textarea
            rows={5}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder="Paste official service details, fees, processing time, required documents, or guidelines here..."
            className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 font-malayalam"
          />
        </div>

        <button
          type="submit"
          disabled={submittingType !== null || !pasteName.trim() || !pasteText.trim()}
          className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
        >
          {submittingType === "text" ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ClipboardPaste className="w-4 h-4" />
          )}
          <span>
            {submittingType === "text" ? "Indexing..." : "Index Pasted Text"}
          </span>
        </button>
      </form>

      {/* Document List */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-medium text-slate-900">
            Indexed Documents ({documents.length})
          </h2>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Loading documents...
          </div>
        ) : documents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No documents uploaded yet. Official Kerala government documents must
            be uploaded or ingested before Basic RAG or Hybrid RAG answers can
            be generated.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600 uppercase">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3">Department / Category</th>
                  <th className="px-4 py-3">Type & Lang</th>
                  <th className="px-4 py-3">Chunks</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="flex items-start gap-2">
                        <FileText className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-medium text-slate-900">
                            {doc.name}
                          </div>
                          {doc.source_url && (
                            <a
                              href={doc.source_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:underline mt-0.5"
                            >
                              <span className="truncate max-w-[220px]">
                                {doc.source_url}
                              </span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          )}
                          <div className="text-xs text-slate-400 mt-0.5">
                            {new Date(doc.created_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <div>{doc.department || "—"}</div>
                      <div className="text-xs text-slate-500">
                        {doc.category || "—"}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      <span className="uppercase text-xs font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                        {doc.doc_type}
                      </span>
                      <div className="text-xs text-slate-500 mt-1">
                        {doc.language}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {doc.chunk_count}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                          doc.status === "indexed"
                            ? "bg-emerald-100 text-emerald-800"
                            : doc.status === "error"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {doc.status}
                      </span>
                      {doc.error_message && (
                        <div className="text-xs text-red-600 mt-1 max-w-[180px]">
                          {doc.error_message}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={actionId === doc.id}
                          onClick={() => handleReindex(doc.id, doc.name)}
                          className="p-1.5 rounded border border-slate-300 hover:bg-slate-100 text-slate-700 disabled:opacity-40"
                          title="Re-index document"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${
                              actionId === doc.id ? "animate-spin" : ""
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          disabled={actionId === doc.id}
                          onClick={() => handleDelete(doc.id, doc.name)}
                          className="p-1.5 rounded border border-red-200 hover:bg-red-50 text-red-700 disabled:opacity-40"
                          title="Delete document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
