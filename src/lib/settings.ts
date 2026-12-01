import type { RetrievalMode } from "./types";
import type { ResponseLanguagePreference } from "./language";

export interface AppSettings {
  mode: RetrievalMode;
  languagePreference: ResponseLanguagePreference;
  model: string;
  topK: number;
  useSharedMemory: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  mode: "hybrid_rag",
  languagePreference: "Auto",
  model: "",
  topK: 5,
  useSharedMemory: true,
};

const STORAGE_KEY = "malayalam_rag_settings_v1";

export function getStoredSettings(): AppSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      mode:
        parsed.mode === "llm_only" ||
        parsed.mode === "basic_rag" ||
        parsed.mode === "hybrid_rag"
          ? parsed.mode
          : DEFAULT_SETTINGS.mode,
      languagePreference:
        parsed.languagePreference === "Malayalam" ||
        parsed.languagePreference === "English" ||
        parsed.languagePreference === "Auto"
          ? parsed.languagePreference
          : DEFAULT_SETTINGS.languagePreference,
      model: typeof parsed.model === "string" ? parsed.model : "",
      topK:
        typeof parsed.topK === "number" && parsed.topK >= 1 && parsed.topK <= 20
          ? parsed.topK
          : DEFAULT_SETTINGS.topK,
      useSharedMemory:
        typeof parsed.useSharedMemory === "boolean"
          ? parsed.useSharedMemory
          : DEFAULT_SETTINGS.useSharedMemory,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveStoredSettings(settings: AppSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}
