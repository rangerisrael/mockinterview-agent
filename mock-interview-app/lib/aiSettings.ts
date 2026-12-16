"use client";

import { useSyncExternalStore } from "react";
import type { AIProblem } from "./aiErrors";

/**
 * The user's own AI key, kept only in this browser:
 * sessionStorage by default (cleared when the tab closes), localStorage if "remember" is on.
 * It is sent to this app's API routes in x-ai-* headers and forwarded to the provider; the
 * server never stores it.
 */
export type ProviderId = "gemini" | "groq" | "openai" | "xai" | "anthropic";

export interface AISettings {
  provider: ProviderId;
  key: string;
  model: string;
  remember: boolean;
}

export const PROVIDER_INFO: Record<ProviderId, { name: string; free: boolean; keyUrl: string; placeholder: string; note: string }> = {
  gemini: { name: "Google Gemini", free: true, keyUrl: "https://aistudio.google.com/app/apikey", placeholder: "AIza…", note: "Free tier. Google may use free-tier prompts to improve its products." },
  groq: { name: "Groq", free: true, keyUrl: "https://console.groq.com/keys", placeholder: "gsk_…", note: "Free tier with daily and per-minute limits. Very fast." },
  openai: { name: "OpenAI", free: false, keyUrl: "https://platform.openai.com/api-keys", placeholder: "sk-…", note: "Paid, pay per use." },
  xai: { name: "xAI Grok", free: false, keyUrl: "https://console.x.ai", placeholder: "xai-…", note: "Paid, pay per use." },
  anthropic: { name: "Anthropic Claude", free: false, keyUrl: "https://console.anthropic.com/settings/keys", placeholder: "sk-ant-…", note: "Paid, pay per use." },
};

const STORAGE_KEY = "mock-interview.ai";
const listeners = new Set<() => void>();
let cacheRaw: string | null | undefined;
let cacheValue: AISettings | null = null;

function read(): AISettings | null {
  if (typeof window === "undefined") return null;
  const raw = localStorage.getItem(STORAGE_KEY) ?? sessionStorage.getItem(STORAGE_KEY);
  if (raw !== cacheRaw) {
    cacheRaw = raw;
    try {
      cacheValue = raw ? (JSON.parse(raw) as AISettings) : null;
    } catch {
      cacheValue = null;
    }
  }
  return cacheValue;
}

function emit() {
  listeners.forEach((l) => l());
}

/**
 * API keys and model ids are plain printable ASCII. Mobile keyboards and copy-paste often add
 * invisible characters (zero-width spaces, non-breaking spaces, smart quotes, line breaks), and
 * fetch() refuses any header value outside ISO-8859-1. Keep only visible ASCII.
 */
export const cleanToken = (v: string) => v.replace(/[^\x21-\x7E]/g, "");

export function saveAISettings(s: AISettings) {
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  (s.remember ? localStorage : sessionStorage).setItem(STORAGE_KEY, JSON.stringify({ ...s, key: cleanToken(s.key), model: cleanToken(s.model) }));
  setAIProblem(null); // a new key gets a clean slate
  emit();
}

export function clearAISettings() {
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(STORAGE_KEY);
  setAIProblem(null);
  emit();
}

/** Headers that carry the user's key to this app's API routes. */
export function aiHeaders(s: AISettings | null = read()): Record<string, string> {
  // Cleaned here too, so keys saved before this fix (with hidden characters) still work.
  const key = cleanToken(s?.key ?? "");
  if (!s || !key) return {};
  const model = cleanToken(s.model ?? "");
  return { "x-ai-provider": cleanToken(s.provider), "x-ai-key": key, ...(model ? { "x-ai-model": model } : {}) };
}

export function useAISettings(): AISettings | null {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    read,
    () => null,
  );
}

/* ---------- Last AI problem (for the header badge) ---------- */

let lastProblem: AIProblem | null = null;
const problemListeners = new Set<() => void>();

/** Records the latest AI problem (null = the key just worked). The header badge shows it. */
export function setAIProblem(p: AIProblem | null) {
  if (p === lastProblem || (p && lastProblem && p.kind === lastProblem.kind && p.provider === lastProblem.provider)) return;
  lastProblem = p;
  problemListeners.forEach((l) => l());
}

export function useAIProblem(): AIProblem | null {
  return useSyncExternalStore(
    (cb) => {
      problemListeners.add(cb);
      return () => problemListeners.delete(cb);
    },
    () => lastProblem,
    () => null,
  );
}

/** Event other components dispatch to open the AI settings dialog. */
export const OPEN_AI_SETTINGS = "open-ai-settings";
export const openAISettings = () => window.dispatchEvent(new Event(OPEN_AI_SETTINGS));

export const maskKey = (key: string) => (key.length <= 8 ? "••••" : `${key.slice(0, 4)}••••${key.slice(-4)}`);
