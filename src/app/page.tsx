"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Send,
  Trash2,
  Mic,
  MicOff,
  Volume2,
  Square,
  ExternalLink,
  AlertCircle,
  Loader2,
  FileText,
  Info,
  Plus,
  MessageSquare,
  Settings,
} from "lucide-react";
import type { ChatMessage } from "@/lib/types";
import { MarkdownText } from "@/components/MarkdownText";
import {
  AppSettings,
  DEFAULT_SETTINGS,
  getStoredSettings,
  saveStoredSettings,
} from "@/lib/settings";

const SUGGESTED_QUESTIONS = [
  "പുതിയ റേഷൻ കാർഡ് എങ്ങനെ അപേക്ഷിക്കാം?",
  "വരുമാന സർട്ടിഫിക്കറ്റ് എങ്ങനെ ലഭിക്കും?",
  "ജനന സർട്ടിഫിക്കറ്റിൽ തിരുത്തൽ വരുത്തുന്നത് എങ്ങനെ?",
  "അപേക്ഷിക്കാൻ ആവശ്യമായ രേഖകൾ എന്തൊക്കെയാണ്?",
  "ഈ സേവനത്തിന് എത്ര ഫീസ് നൽകണം?",
  "How can I apply for an income certificate?",
  "What documents are required for a new ration card?",
  "Income certificate engane apply cheyyam?",
];

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

interface SpeechRecognitionEventLike {
  results: {
    [index: number]: {
      [index: number]: { transcript: string };
      isFinal: boolean;
    };
    length: number;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/[^\s)]+/g, "")
    .replace(/\[[^\]]*Page\s*\d+[^\]]*\]/gi, "")
    .replace(/[#*_`>~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function shouldShowServiceActions(message: ChatMessage): boolean {
  if (message.role !== "assistant" || message.error) return false;
  const text = message.content.toLowerCase();
  return (
    text.length > 60 &&
    !text.includes("could not be verified") &&
    !text.includes("knowledge base is currently empty")
  );
}

export default function ChatPage() {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [healthInfo, setHealthInfo] = useState<{
    groq_configured: boolean;
    groq_model: string;
    indexed_documents: number;
  } | null>(null);

  // Voice input state
  const [voiceLang, setVoiceLang] = useState<"ml-IN" | "en-IN">("ml-IN");
  const [isListening, setIsListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Voice output (TTS) state
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [ttsWarning, setTtsWarning] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadChats = async (selectId?: string) => {
    try {
      const res = await fetch("/api/chats");
      const data = await res.json();
      const list: ChatSession[] = data.chats || [];
      setChats(list);
      if (selectId) {
        setActiveChatId(selectId);
      } else if (list.length > 0 && !activeChatId) {
        setActiveChatId(list[0].id);
      }
    } catch {
      // Ignore initial load error
    }
  };

  useEffect(() => {
    const stored = getStoredSettings();
    setSettings(stored);
    loadChats();

    fetch("/api/health")
      .then((res) => res.json())
      .then((data) => {
        if (data && typeof data.groq_configured === "boolean") {
          setHealthInfo(data);
        }
      })
      .catch(() => {});

    fetch("/api/models")
      .then((res) => res.json())
      .then((data) => {
        if (data && Array.isArray(data.models) && data.models.length > 0) {
          const needsUpgrade =
            !stored.model ||
            !data.models.includes(stored.model) ||
            stored.model.toLowerCase().includes("allam");
          if (needsUpgrade) {
            const chosen =
              data.configured_model && data.models.includes(data.configured_model)
                ? data.configured_model
                : data.models[0];
            const updated = { ...stored, model: chosen };
            setSettings(updated);
            saveStoredSettings(updated);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!activeChatId) return;
    fetch(`/api/chats/${encodeURIComponent(activeChatId)}`)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.messages)) {
          setMessages(data.messages);
        }
      })
      .catch(() => {});
  }, [activeChatId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      recognitionRef.current?.stop();
    };
  }, []);

  const handleNewChat = async () => {
    try {
      const res = await fetch("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Chat" }),
      });
      const data = await res.json();
      if (data.chat) {
        setChats((prev) => [data.chat, ...prev]);
        setActiveChatId(data.chat.id);
        setMessages([]);
        setTtsWarning(null);
      }
    } catch {
      // Ignore error
    }
  };

  const handleDeleteChat = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await fetch(`/api/chats/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const remaining = chats.filter((c) => c.id !== id);
      if (remaining.length === 0) {
        await handleNewChat();
        const res = await fetch("/api/chats");
        const data = await res.json();
        const list: ChatSession[] = data.chats || [];
        setChats(list);
        if (list[0]) setActiveChatId(list[0].id);
      } else {
        setChats(remaining);
        if (activeChatId === id) {
          setActiveChatId(remaining[0].id);
        }
      }
    } catch {
      // Ignore error
    }
  };

  const handleClear = async () => {
    if (!activeChatId) return;
    setMessages([]);
    setTtsWarning(null);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setSpeakingIdx(null);
    }
    try {
      await fetch(`/api/chats/${encodeURIComponent(activeChatId)}?clear=true`, {
        method: "DELETE",
      });
      await loadChats(activeChatId);
    } catch {
      // Ignore error
    }
  };

  const sendMessage = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const currentSettings = getStoredSettings();
    setSettings(currentSettings);

    let targetChatId = activeChatId;
    if (!targetChatId) {
      const chatRes = await fetch("/api/chats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "New Chat" }),
      });
      const chatData = await chatRes.json();
      if (chatData.chat) {
        targetChatId = chatData.chat.id;
        setActiveChatId(targetChatId);
      }
    }

    const userMsg: ChatMessage = { role: "user", content: trimmed };
    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setInput("");
    setLoading(true);
    setChatError(null);
    setTtsWarning(null);

    try {
      const history = updatedMessages
        .slice(-7, -1)
        .filter((m) => !m.error)
        .map((m) => ({ role: m.role, content: m.content }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: targetChatId,
          question: trimmed,
          mode: currentSettings.mode,
          language_preference: currentSettings.languagePreference,
          model: currentSettings.model || undefined,
          top_k: currentSettings.topK,
          use_shared_memory: currentSettings.useSharedMemory,
          history,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setMessages((prev) => prev.slice(0, -1));
        setInput(trimmed);
        setChatError(data.error || "Failed to generate a response.");
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.answer,
            mode: data.mode,
            detected_language: data.detected_language,
            response_language: data.response_language,
            sources: data.sources || [],
            latency_ms: data.latency_ms,
          },
        ]);
        await loadChats(targetChatId || undefined);
      }
    } catch {
      setMessages((prev) => prev.slice(0, -1));
      setInput(trimmed);
      setChatError(
        "Network error while contacting the server. Please check that the server is running."
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      setVoiceStatus(null);
      return;
    }

    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceStatus(
        "Voice input is not supported in this browser. You can type your question below."
      );
      return;
    }

    try {
      const recognition = new SpeechRec();
      recognition.lang = voiceLang;
      recognition.interimResults = true;
      recognition.continuous = false;

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(transcript);
      };

      recognition.onerror = (event: { error: string }) => {
        setIsListening(false);
        if (
          event.error === "not-allowed" ||
          event.error === "service-not-allowed"
        ) {
          setVoiceStatus(
            "Microphone permission denied. Please allow microphone access or type your question."
          );
        } else if (event.error === "no-speech") {
          setVoiceStatus("No speech detected. Please try again.");
        } else if (event.error === "network") {
          setVoiceStatus(
            "Voice recognition network blocked (common in Brave browser). Use Google Chrome, Edge, or Safari for voice input, or type your question below."
          );
        } else {
          setVoiceStatus(
            `Voice input error (${event.error}). You can type your question instead.`
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      setVoiceStatus(
        `Listening (${
          voiceLang === "ml-IN" ? "Malayalam" : "English"
        })... Speak now, then review or edit the text before sending.`
      );
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatus(
        "Could not start voice recognition in this browser. Please type your question."
      );
    }
  };

  const handleSpeak = (idx: number, msg: ChatMessage) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setTtsWarning("Text-to-speech is not supported in this browser.");
      return;
    }

    const synth = window.speechSynthesis;
    if (speakingIdx === idx) {
      synth.cancel();
      setSpeakingIdx(null);
      return;
    }

    synth.cancel();
    setTtsWarning(null);

    const isMalayalam =
      msg.response_language === "Malayalam" ||
      /[\u0D00-\u0D7F]/.test(msg.content);

    const voices = synth.getVoices();
    const targetLang = isMalayalam ? "ml" : "en";

    if (isMalayalam) {
      const mlVoice = voices.find((v) =>
        v.lang.toLowerCase().startsWith("ml")
      );
      if (!mlVoice) {
        setTtsWarning(
          "Malayalam voice is not available in this browser/device. The text answer remains available above."
        );
        return;
      }
      const cleaned = cleanTextForSpeech(msg.content);
      const utterance = new SpeechSynthesisUtterance(cleaned);
      utterance.voice = mlVoice;
      utterance.lang = "ml-IN";
      utterance.onend = () => setSpeakingIdx(null);
      utterance.onerror = () => setSpeakingIdx(null);
      setSpeakingIdx(idx);
      synth.speak(utterance);
      return;
    }

    const enVoice =
      voices.find((v) => v.lang.toLowerCase() === "en-in") ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetLang));

    const cleaned = cleanTextForSpeech(msg.content);
    const utterance = new SpeechSynthesisUtterance(cleaned);
    if (enVoice) utterance.voice = enVoice;
    utterance.lang = "en-IN";
    utterance.onend = () => setSpeakingIdx(null);
    utterance.onerror = () => setSpeakingIdx(null);
    setSpeakingIdx(idx);
    synth.speak(utterance);
  };

  const handleQuickAction = (actionPrompt: string) => {
    sendMessage(actionPrompt);
  };

  const activeChat = chats.find((c) => c.id === activeChatId);

  return (
    <div className="flex flex-col gap-4">
      {/* Warning if Groq API key missing or KB empty for RAG */}
      {healthInfo && !healthInfo.groq_configured && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 flex items-start gap-2.5 text-sm text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <strong>GROQ_API_KEY is not configured.</strong> Add your Groq API
            key to <code>.env</code> and restart the server to generate answers.
          </div>
        </div>
      )}

      {healthInfo &&
        healthInfo.indexed_documents === 0 &&
        settings.mode !== "llm_only" && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 flex items-start gap-2.5 text-sm text-blue-900">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              Knowledge base is empty. Upload official PDF/TXT documents or
              paste portal text on the <strong>Knowledge Base</strong> page to
              use {settings.mode === "hybrid_rag" ? "Hybrid RAG" : "Basic RAG"},
              or switch to <strong>LLM-only</strong> in{" "}
              <Link href="/settings" className="underline font-medium">
                Settings
              </Link>
              .
            </div>
          </div>
        )}

      {/* Main Chat Layout: Chats Sidebar + Active Chat */}
      <div className="grid grid-cols-1 md:grid-cols-[240px_minmax(0,1fr)] gap-4 w-full">
        {/* Chats Sidebar */}
        <aside className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col gap-2 max-h-[70vh]">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-medium rounded-md transition-colors"
          >
            <Plus className="w-4 h-4" />
            New Chat
          </button>

          <div className="text-xs font-medium text-slate-500 uppercase tracking-wide px-1 pt-1">
            Chats {settings.useSharedMemory ? "(Shared Memory)" : ""}
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {chats.map((c) => (
              <div
                key={c.id}
                onClick={() => setActiveChatId(c.id)}
                className={`group flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-sm cursor-pointer transition-colors ${
                  c.id === activeChatId
                    ? "bg-emerald-50 text-emerald-900 border border-emerald-200 font-medium"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span className="truncate font-malayalam">{c.title}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => handleDeleteChat(c.id, e)}
                  className="opacity-60 group-hover:opacity-100 p-1 text-slate-400 hover:text-red-600 rounded"
                  title="Delete chat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>

        {/* Active Chat Panel */}
        <div className="bg-white border border-slate-200 rounded-lg flex flex-col min-h-[500px] max-h-[70vh] min-w-0 overflow-hidden">
          {/* Clean Chat Header: Title + Clear Conversation + Settings link */}
          <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-medium text-slate-900 truncate font-malayalam">
                {activeChat?.title || "New Chat"}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Link
                href="/settings"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                title="Configure mode, language, model, and shared memory"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Settings</span>
              </Link>
              <button
                type="button"
                onClick={handleClear}
                disabled={messages.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Conversation
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="py-6 text-center max-w-2xl mx-auto">
                <h2 className="text-lg font-semibold text-slate-900">
                  Ask about Kerala Government Public Services
                </h2>
                <p className="text-sm text-emerald-700 font-malayalam mt-1">
                  കേരള സർക്കാർ പൊതുസേവനങ്ങളെക്കുറിച്ച് മലയാളത്തിലോ
                  ഇംഗ്ലീഷിലോ മംഗ്ലീഷിലോ ചോദിക്കാം
                </p>

                <div className="mt-6 text-left">
                  <p className="text-xs font-medium text-slate-500 uppercase tracking-wide mb-2.5">
                    Suggested Questions
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {SUGGESTED_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        className="text-left text-sm px-3 py-2 rounded-md border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/50 text-slate-700 transition-colors font-malayalam"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[85%] min-w-0 break-words rounded-lg px-4 py-3 text-sm leading-relaxed ${
                      msg.role === "user"
                        ? "bg-emerald-700 text-white"
                        : msg.error
                        ? "bg-red-50 border border-red-200 text-red-900"
                        : "bg-slate-50 border border-slate-200 text-slate-900"
                    }`}
                  >
                    {msg.role === "assistant" && !msg.error && (
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-200/80 text-xs text-slate-500">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded font-medium ${
                              msg.mode === "llm_only"
                                ? "bg-slate-200 text-slate-700"
                                : msg.mode === "basic_rag"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-emerald-100 text-emerald-800"
                            }`}
                          >
                            {msg.mode === "llm_only"
                              ? "LLM-only Response"
                              : msg.mode === "basic_rag"
                              ? "Basic RAG"
                              : "Hybrid RAG"}
                          </span>
                          {msg.latency_ms !== undefined && (
                            <span>{(msg.latency_ms / 1000).toFixed(2)}s</span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSpeak(idx, msg)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 transition-colors"
                          title="Listen to answer"
                        >
                          {speakingIdx === idx ? (
                            <>
                              <Square className="w-3 h-3 text-red-600" />
                              <span>Stop</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3.5 h-3.5" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    {msg.role === "assistant" && !msg.error ? (
                      <MarkdownText content={msg.content} />
                    ) : (
                      <div className="whitespace-pre-wrap font-malayalam">
                        {msg.content}
                      </div>
                    )}

                    {msg.role === "assistant" &&
                      msg.sources &&
                      msg.sources.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200">
                          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-1.5">
                            Sources
                          </p>
                          <ul className="space-y-1.5">
                            {msg.sources.map((src, sIdx) => (
                              <li
                                key={`${src.document_id}-${src.page_number}-${sIdx}`}
                                className="text-xs text-slate-700 flex items-start gap-1.5"
                              >
                                <FileText className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
                                <div>
                                  <span className="font-medium">
                                    {src.document_name}
                                  </span>
                                  {src.department && (
                                    <span className="text-slate-500">
                                      {" "}
                                      — {src.department}
                                    </span>
                                  )}
                                  {src.page_number && (
                                    <span className="text-slate-500">
                                      {" "}
                                      (Page {src.page_number})
                                    </span>
                                  )}
                                  {src.source_url && (
                                    <a
                                      href={src.source_url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 ml-1.5 text-emerald-700 hover:underline"
                                    >
                                      <span>Official Link</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                    {shouldShowServiceActions(msg) && (
                      <div className="mt-3 pt-2.5 border-t border-slate-200 flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            handleQuickAction(
                              msg.response_language === "Malayalam"
                                ? "ഇത് കൂടുതൽ ലളിതമായ ഭാഷയിൽ വിശദീകരിക്കാമോ?"
                                : "Explain this in simple language."
                            )
                          }
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                        >
                          Explain simply
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            handleQuickAction(
                              msg.response_language === "Malayalam"
                                ? "അപേക്ഷിക്കാനുള്ള ഘട്ടം ഘട്ടമായുള്ള നടപടിക്രമങ്ങൾ (Step-by-step) പറയാമോ?"
                                : "Show step-by-step application steps."
                            )
                          }
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                        >
                          Show application steps
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            handleQuickAction(
                              msg.response_language === "Malayalam"
                                ? "ഇതിന് ആവശ്യമായ രേഖകൾ എന്തൊക്കെയാണ്?"
                                : "What are the required documents?"
                            )
                          }
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                        >
                          Required documents
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() =>
                            handleQuickAction(
                              msg.response_language === "Malayalam"
                                ? "ആർക്കാണ് ഇതിന് അപേക്ഷിക്കാൻ അർഹതയുള്ളത് (Eligibility)?"
                                : "Who is eligible to apply?"
                            )
                          }
                          className="text-xs px-2.5 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-slate-700"
                        >
                          Eligibility
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                <span>Generating response...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {chatError && (
            <div className="px-4 py-2.5 bg-red-50 border-t border-red-200 text-xs text-red-900 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                <span>
                  {chatError}{" "}
                  <Link href="/settings" className="underline font-medium">
                    Open Settings
                  </Link>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChatError(null)}
                className="text-red-700 hover:text-red-900 underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {(voiceStatus || ttsWarning) && (
            <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 text-xs text-slate-700 flex items-center justify-between gap-2">
              <span>{voiceStatus || ttsWarning}</span>
              <button
                type="button"
                onClick={() => {
                  setVoiceStatus(null);
                  setTtsWarning(null);
                }}
                className="text-slate-500 hover:text-slate-800 underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Input Form */}
          <form
            onSubmit={handleSubmit}
            className="p-3 border-t border-slate-200 flex flex-wrap sm:flex-nowrap items-center gap-2 bg-white rounded-b-lg"
          >
            <div className="flex items-center gap-1">
              <select
                aria-label="Voice recognition language"
                value={voiceLang}
                onChange={(e) =>
                  setVoiceLang(e.target.value as "ml-IN" | "en-IN")
                }
                disabled={isListening}
                className="text-xs border border-slate-300 rounded-md px-2 py-2 bg-slate-50 text-slate-700"
                title="Voice input language"
              >
                <option value="ml-IN">ML Voice</option>
                <option value="en-IN">EN Voice</option>
              </select>

              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`p-2 rounded-md border transition-colors ${
                  isListening
                    ? "bg-red-50 border-red-300 text-red-700"
                    : "bg-slate-50 border-slate-300 text-slate-700 hover:bg-slate-100"
                }`}
                title={isListening ? "Stop listening" : "Speak your question"}
              >
                {isListening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
            </div>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask in Malayalam, English, or Manglish..."
              className="flex-1 min-w-[200px] text-sm border border-slate-300 rounded-md px-3 py-2 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-malayalam"
            />

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white text-sm font-medium rounded-md transition-colors"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </form>
        </div>
      </div>

      {/* Disclaimer */}
      <div className="w-full text-xs text-slate-500 bg-white border border-slate-200 rounded-lg p-3 space-y-1">
        <p>
          <strong>Disclaimer:</strong> This AI assistant provides information
          based on the documents available in its knowledge base. It is not an
          official Kerala government service. Please verify important
          information with the relevant government department or official
          portal.
        </p>
        <p className="font-malayalam">
          <strong>അറിയിപ്പ്:</strong> ഈ AI സഹായി വിജ്ഞാനശേഖരത്തിൽ (Knowledge
          Base) ലഭ്യമായ രേഖകളെ അടിസ്ഥാനമാക്കിയാണ് വിവരങ്ങൾ നൽകുന്നത്. ഇത് ഒരു
          ഔദ്യോഗിക കേരള സർക്കാർ സേവനമല്ല. പ്രധാന വിവരങ്ങൾ ബന്ധപ്പെട്ട സർക്കാർ
          വകുപ്പുമായോ ഔദ്യോഗിക പോർട്ടലുമായോ പരിശോധിച്ച് ഉറപ്പുവരുത്തുക.
        </p>
      </div>
    </div>
  );
}
