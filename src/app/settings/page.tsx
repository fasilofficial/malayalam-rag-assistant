"use client";

import React, { useEffect, useState } from "react";
import { Save, Plus, Trash2, CheckCircle2, Brain } from "lucide-react";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  getStoredSettings,
  saveStoredSettings,
} from "@/lib/settings";
import type { RetrievalMode } from "@/lib/types";
import type { ResponseLanguagePreference } from "@/lib/language";

interface MemoryNote {
  id: string;
  content: string;
  created_at: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [healthInfo, setHealthInfo] = useState<{
    groq_configured: boolean;
    groq_model: string;
    embedding_model: string;
    indexed_documents: number;
    total_chunks: number;
  } | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Shared memory notes
  const [notes, setNotes] = useState<MemoryNote[]>([]);
  const [newNote, setNewNote] = useState("");

  useEffect(() => {
    const current = getStoredSettings();
    setSettings(current);

    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data.groq_configured === "boolean") {
          setHealthInfo(data);
          if (!current.model && data.groq_model) {
            setSettings((prev) => ({ ...prev, model: data.groq_model }));
          }
        }
      })
      .catch(() => {});

    fetch("/api/models")
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.models) && data.models.length > 0) {
          setAvailableModels(data.models);
          if (!current.model || !data.models.includes(current.model)) {
            const fallback =
              data.configured_model && data.models.includes(data.configured_model)
                ? data.configured_model
                : data.models[0];
            setSettings((prev) => ({ ...prev, model: fallback }));
          }
        }
      })
      .catch(() => {});

    fetch("/api/memory")
      .then((res) => res.json())
      .then((data) => setNotes(data.notes || []))
      .catch(() => {});
  }, []);

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    saveStoredSettings(settings);
    setSavedMsg("Settings saved. They will be used in all chats.");
    setTimeout(() => setSavedMsg(null), 3000);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    const res = await fetch("/api/memory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content: newNote.trim() }),
    });
    if (res.ok) {
      const data = await res.json();
      setNotes((prev) => [data.note, ...prev]);
      setNewNote("");
    }
  };

  const handleDeleteNote = async (id: string) => {
    const res = await fetch(`/api/memory?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setNotes((prev) => prev.filter((n) => n.id !== id));
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure retrieval mode, response language, Groq model, and shared
          cross-chat memory.
        </p>
      </div>

      {savedMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 flex items-center gap-2 text-sm text-emerald-900">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Assistant Configuration */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white border border-slate-200 rounded-lg p-5 space-y-4"
      >
        <h2 className="text-base font-medium text-slate-900">
          Assistant &amp; Retrieval Settings
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mode
            </label>
            <select
              value={settings.mode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  mode: e.target.value as RetrievalMode,
                })
              }
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              <option value="llm_only">LLM-only (Baseline)</option>
              <option value="basic_rag">Basic RAG (Vector)</option>
              <option value="hybrid_rag">Hybrid RAG (Vector + BM25)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Response Language
            </label>
            <select
              value={settings.languagePreference}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  languagePreference: e.target
                    .value as ResponseLanguagePreference,
                })
              }
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white"
            >
              <option value="Auto">Auto (Match Question)</option>
              <option value="Malayalam">Malayalam (മലയാളം)</option>
              <option value="English">English</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Groq Model
            </label>
            {availableModels.length > 0 ? (
              <select
                value={settings.model}
                onChange={(e) =>
                  setSettings({ ...settings, model: e.target.value })
                }
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-2 bg-white"
              >
                {availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={settings.model}
                onChange={(e) =>
                  setSettings({ ...settings, model: e.target.value })
                }
                placeholder="Configured in .env"
                className="w-full text-sm border border-slate-300 rounded-md px-3 py-2"
              />
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Top K Chunks (RAG)
            </label>
            <input
              type="number"
              min={1}
              max={20}
              value={settings.topK}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  topK: Math.max(1, Math.min(20, Number(e.target.value) || 5)),
                })
              }
              className="w-full text-sm border border-slate-300 rounded-md px-3 py-2"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-800 pt-1">
          <input
            type="checkbox"
            checked={settings.useSharedMemory}
            onChange={(e) =>
              setSettings({ ...settings, useSharedMemory: e.target.checked })
            }
            className="rounded border-slate-300"
          />
          <span>
            Enable <strong>Shared Memory &amp; Cross-Chat Context</strong> across
            all chats
          </span>
        </label>

        <div className="flex items-center justify-between pt-2 border-t border-slate-200">
          {healthInfo ? (
            <span className="text-xs text-slate-500">
              KB: {healthInfo.indexed_documents} doc(s),{" "}
              {healthInfo.total_chunks} chunk(s) | Embeddings:{" "}
              <code>{healthInfo.embedding_model}</code>
            </span>
          ) : (
            <span />
          )}

          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-md transition-colors"
          >
            <Save className="w-4 h-4" />
            Save Settings
          </button>
        </div>
      </form>

      {/* Shared Memory Notes */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-medium text-slate-900">
            Shared Memory Notes
          </h2>
        </div>
        <p className="text-xs text-slate-500">
          Add persistent user context (e.g., district, ration card category, or
          ongoing application) that will be remembered across every chat
          alongside recent cross-chat conversation history.
        </p>

        <form onSubmit={handleAddNote} className="flex gap-2">
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="e.g., District: Kozhikode, Applying under BPL category"
            className="flex-1 text-sm border border-slate-300 rounded-md px-3 py-2 font-malayalam"
          />
          <button
            type="submit"
            disabled={!newNote.trim()}
            className="inline-flex items-center gap-1 px-3.5 py-2 bg-slate-800 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-medium rounded-md"
          >
            <Plus className="w-4 h-4" />
            Add
          </button>
        </form>

        {notes.length === 0 ? (
          <p className="text-xs text-slate-400">
            No custom memory notes saved yet. Recent messages from other chats
            are still shared automatically when Shared Memory is enabled.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
            {notes.map((n) => (
              <li
                key={n.id}
                className="px-3 py-2 flex items-center justify-between gap-2 text-sm text-slate-800"
              >
                <span className="font-malayalam">{n.content}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteNote(n.id)}
                  className="p-1 text-red-600 hover:bg-red-50 rounded"
                  title="Delete note"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
