"use client";

import { useSyncExternalStore } from "react";
import { scorePct, slimResults } from "./report";
import type { Level, QuestionKind, Result } from "./types";

/**
 * Interview history. A session is saved once it has a final result (the report).
 * No resume text, name or profile is stored.
 *
 * Two places, picked automatically:
 * - online (MongoDB, through /api/history) when the server has MONGODB_URI set and the user hasn't
 *   chosen "this device only";
 * - local (IndexedDB through localforage) otherwise, and as the fallback when the server can't be reached.
 *
 * Online entries belong to a random owner key kept in this browser (see ownerKey). The same key
 * on another device (the "sync code") shows the same history.
 */
export interface HistoryEntry {
  id: string;
  createdAt: number;
  role: string;
  level: Level;
  kinds: QuestionKind[];
  /** Overall score, 0-100. */
  pct: number;
  results: Result[];
}

/** What the history list needs, without the full results. */
export type HistorySummary = Omit<HistoryEntry, "results"> & { count: number };

export type StorageMode = "local" | "online";

const MAX_ENTRIES = 100;
const OWNER_KEY = "mock-interview.owner";
const PREF_KEY = "mock-interview.storage";

/* ---------- Owner key (online identity, no account) ---------- */

const newKey = () => {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export const isValidSyncCode = (code: string) => /^[\w-]{32,128}$/.test(code.trim());

/** This browser's secret key for online history. Anyone with it can read and delete that history. */
export function ownerKey(): string {
  let k = localStorage.getItem(OWNER_KEY);
  if (!k || !isValidSyncCode(k)) {
    k = newKey();
    localStorage.setItem(OWNER_KEY, k);
  }
  return k;
}

/** Switches this browser to another device's online history. */
export function applySyncCode(code: string) {
  localStorage.setItem(OWNER_KEY, code.trim());
  changed();
}

/* ---------- Which storage is in use ---------- */

interface StorageState {
  /** Whether the server has online storage; null until known. */
  serverOnline: boolean | null;
  /** The user's choice: false = keep history on this device even when online is available. */
  preferOnline: boolean;
  mode: StorageMode;
}

let storage: StorageState = { serverOnline: null, preferOnline: true, mode: "local" };
let checking = false;

function setStorage(next: Partial<StorageState>) {
  const s = { ...storage, ...next };
  s.mode = s.serverOnline && s.preferOnline ? "online" : "local";
  const modeChanged = s.mode !== storage.mode;
  storage = s;
  emit();
  if (modeChanged) changed();
}

async function checkServer() {
  if (checking || storage.serverOnline !== null) return;
  checking = true;
  let online = false;
  try {
    const r = await fetch("/api/storage", { signal: AbortSignal.timeout(8000) });
    online = r.ok && (await r.json()).online === true;
  } catch {
    online = false;
  }
  checking = false;
  setStorage({ serverOnline: online, preferOnline: localStorage.getItem(PREF_KEY) !== "local" });
}

/** Keep history on this device (false) or online when available (true). */
export function setPreferOnline(on: boolean) {
  localStorage.setItem(PREF_KEY, on ? "online" : "local");
  setStorage({ preferOnline: on });
}

/** Resolves once we know whether online storage is in use. */
async function currentMode(): Promise<StorageMode> {
  if (storage.serverOnline === null) await checkServer();
  return storage.mode;
}

/* ---------- Local driver: IndexedDB ---------- */

type Store = Awaited<ReturnType<typeof openLocal>>;
let storePromise: Promise<Store> | null = null;

async function openLocal() {
  // Imported lazily: localforage needs the browser, and this module is also rendered on the server.
  const lf = (await import("localforage")).default;
  return lf.createInstance({ name: "mock-interview", storeName: "history", description: "Finished interview reports" });
}

const local = () => (storePromise ??= openLocal());

const localDriver = {
  async list(): Promise<HistorySummary[]> {
    const list: HistorySummary[] = [];
    await (await local()).iterate<HistoryEntry, void>((e) => {
      const { results, ...rest } = e;
      list.push({ ...rest, count: results.length });
    });
    return list.sort((a, b) => b.createdAt - a.createdAt);
  },
  async save(e: HistoryEntry) {
    const s = await local();
    await s.setItem(e.id, e);
    const keys: { id: string; at: number }[] = [];
    await s.iterate<HistoryEntry, void>((x) => {
      keys.push({ id: x.id, at: x.createdAt });
    });
    await Promise.all(keys.sort((a, b) => b.at - a.at).slice(MAX_ENTRIES).map((k) => s.removeItem(k.id)));
  },
  async get(id: string) {
    return (await local()).getItem<HistoryEntry>(id);
  },
  async remove(ids: string[]) {
    const s = await local();
    const removed = (await Promise.all(ids.map((id) => s.getItem<HistoryEntry>(id)))).filter((e): e is HistoryEntry => !!e);
    await Promise.all(ids.map((id) => s.removeItem(id)));
    return removed;
  },
  async clear() {
    await (await local()).clear();
  },
};

/* ---------- Online driver: /api/history (MongoDB) ---------- */

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "Content-Type": "application/json", "x-owner": ownerKey(), ...init.headers },
    signal: AbortSignal.timeout(20_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const onlineDriver = {
  async list() {
    return (await api<{ entries: HistorySummary[] }>("/api/history")).entries;
  },
  async save(e: HistoryEntry) {
    await api("/api/history", { method: "POST", body: JSON.stringify(e) });
  },
  async get(id: string) {
    return api<HistoryEntry>(`/api/history/${encodeURIComponent(id)}`).catch(() => null);
  },
  async remove(ids: string[]) {
    return (await api<{ removed: HistoryEntry[] }>("/api/history", { method: "DELETE", body: JSON.stringify({ ids }) })).removed;
  },
  async clear() {
    await api("/api/history", { method: "DELETE", body: JSON.stringify({ all: true }) });
  },
};

const driver = async () => ((await currentMode()) === "online" ? onlineDriver : localDriver);

/* ---------- Change notifications, so the list stays in sync (also across tabs) ---------- */

const listeners = new Set<() => void>();
let channel: BroadcastChannel | null = null;
let summaries: HistorySummary[] | null = null;
let listError = "";
let loadId = 0;

function emit() {
  listeners.forEach((l) => l());
}

async function refresh() {
  const id = ++loadId;
  try {
    const list = await (await driver()).list();
    if (id !== loadId) return; // a newer load (e.g. after switching mode) wins
    summaries = list;
    listError = "";
  } catch (e) {
    if (id !== loadId) return;
    summaries = [];
    listError = e instanceof Error ? e.message : "Couldn't load your history.";
  }
  emit();
}

function changed() {
  channel?.postMessage("changed");
  void refresh();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (!channel && typeof BroadcastChannel !== "undefined") {
    channel = new BroadcastChannel("mock-interview-history");
    channel.onmessage = () => void refresh();
  }
  if (storage.serverOnline === null) void checkServer();
  if (summaries === null && loadId === 0) void refresh();
  return () => listeners.delete(cb);
}

/* ---------- Public API ---------- */

/**
 * Saves a finished interview. Online first when that's the mode; if the server can't be reached,
 * it is kept on this device instead, and `where` says which happened.
 */
export async function saveSession(entry: { role: string; level: Level; kinds: QuestionKind[]; results: Result[] }): Promise<{ entry: HistoryEntry; where: StorageMode; fellBack: boolean } | null> {
  if (!entry.results.length) return null;
  const results = slimResults(entry.results);
  const full: HistoryEntry = { ...entry, results, id: crypto.randomUUID(), createdAt: Date.now(), pct: scorePct(results) };
  const mode = await currentMode();
  if (mode === "online") {
    try {
      await onlineDriver.save(full);
      changed();
      return { entry: full, where: "online", fellBack: false };
    } catch {
      // fall through to this device
    }
  }
  await localDriver.save(full);
  changed();
  return { entry: full, where: "local", fellBack: mode === "online" };
}

export async function getSession(id: string): Promise<HistoryEntry | null> {
  return (await driver()).get(id);
}

/** Deletes the given sessions and returns them, so the caller can offer Undo. */
export async function deleteSessions(ids: string[]): Promise<HistoryEntry[]> {
  const removed = await (await driver()).remove(ids);
  changed();
  return removed;
}

/** Puts deleted sessions back (Undo). */
export async function restoreSessions(entries: HistoryEntry[]) {
  const d = await driver();
  await Promise.all(entries.map((e) => d.save(e)));
  changed();
}

export async function clearHistory() {
  await (await driver()).clear();
  changed();
}

/** Moves this device's saved interviews to online history (each is removed locally once the server has it). */
export async function uploadLocalHistory(): Promise<number> {
  const list = await localDriver.list();
  let n = 0;
  for (const s of list) {
    const e = await localDriver.get(s.id);
    if (e) {
      await onlineDriver.save(e);
      await localDriver.remove([e.id]);
      n++;
    }
  }
  changed();
  return n;
}

export async function localCount(): Promise<number> {
  return (await localDriver.list()).length;
}

/** Newest first; null while loading the first time. */
export function useHistory(): HistorySummary[] | null {
  return useSyncExternalStore(subscribe, () => summaries, () => null);
}

/** Last error from loading the list (e.g. the database is unreachable); empty when fine. */
export function useHistoryError(): string {
  return useSyncExternalStore(subscribe, () => listError, () => "");
}

/** Which storage is in use, and whether online is available on this server. */
export function useStorage(): StorageState {
  return useSyncExternalStore(subscribe, () => storage, () => storage);
}

export const currentStorageMode = currentMode;
