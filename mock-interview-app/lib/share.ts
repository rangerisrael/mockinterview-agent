"use client";

import { isCodeShape, newAccessCode, normalizeCode } from "./accessCode";
import { currentStorageMode, ownerKey } from "./history";
import { reportSchema, slimResults, type StoredReport } from "./report";

/**
 * Share a report by link + access code. The viewer needs both.
 * - online (MongoDB): short link `/#s=<id>`. The server keeps a copy for 180 days, sends it only
 *   for the right code (10 wrong tries lock it for 15 minutes), and the sharer can revoke it.
 * - local: `/#r=<data>`, the report encrypted with the code (PBKDF2 + AES-GCM) inside the link.
 *   Nothing is stored anywhere, so it can't be revoked; without the code the link is unreadable.
 * Both live in the URL #fragment, which browsers don't send when loading the page.
 */
export type SharedReport = StoredReport;

export interface CreatedShare {
  url: string;
  code: string;
  kind: "short" | "data";
  expiresInDays?: number;
}

/** A share link found in the address bar, before the code is entered. */
export type ShareTarget = { kind: "short"; id: string } | { kind: "data"; data: string };

/** Thrown when opening fails; `triesLeft` / `locked` come from the server's attempt limit. */
export interface ShareErrorInfo {
  wrongCode?: boolean;
  triesLeft?: number;
  locked?: boolean;
  gone?: boolean;
}

export class ShareError extends Error {
  readonly opts: ShareErrorInfo;
  constructor(message: string, opts: ShareErrorInfo = {}) {
    super(message);
    this.opts = opts;
  }
}

/* ---------- bytes helpers ---------- */

function toB64url(bytes: Uint8Array) {
  let bin = "";
  for (let k = 0; k < bytes.length; k += 0x8000) bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

const base = () => `${location.origin}${location.pathname}`;
const slim = (r: SharedReport): SharedReport => ({ role: r.role, level: r.level, createdAt: r.createdAt, results: slimResults(r.results, true) });

/* ---------- Encrypted #r= links ---------- */

const PBKDF2_ITERATIONS = 250_000;
const FORMAT = "2"; // 2 = deflate-raw + AES-GCM; layout: salt(16) | iv(12) | ciphertext

async function keyFrom(code: string, salt: Uint8Array) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(code), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function encryptedLink(report: SharedReport, code: string): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(slim(report)));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFrom(code, salt), packed as BufferSource));
  const all = new Uint8Array(salt.length + iv.length + ct.length);
  all.set(salt);
  all.set(iv, 16);
  all.set(ct, 28);
  return `${base()}#r=${FORMAT}${toB64url(all)}`;
}

async function decryptLink(data: string, code: string): Promise<SharedReport> {
  let bytes: Uint8Array;
  try {
    if (data[0] !== FORMAT) throw new Error();
    bytes = fromB64url(data.slice(1));
    if (bytes.length < 29) throw new Error();
  } catch {
    throw new ShareError("This share link is damaged. It may have been cut off when it was copied. Ask for the link again.", { gone: true });
  }
  let plain: Uint8Array;
  try {
    plain = new Uint8Array(
      await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(16, 28) as BufferSource }, await keyFrom(code, bytes.subarray(0, 16)), bytes.subarray(28) as BufferSource),
    );
  } catch {
    // AES-GCM fails the same way for a wrong code and a damaged link; a wrong code is far more likely.
    throw new ShareError("That code isn't right.", { wrongCode: true });
  }
  return reportSchema.parse(JSON.parse(new TextDecoder().decode(await pipe(plain, new DecompressionStream("deflate-raw"))))) as SharedReport;
}

/* ---------- Online helpers ---------- */

async function call<T>(path: string, init: RequestInit & { owner?: boolean } = {}): Promise<{ ok: boolean; status: number; data: T & { error?: string } }> {
  const { owner, ...rest } = init;
  const res = await fetch(path, {
    ...rest,
    headers: { "Content-Type": "application/json", ...(owner ? { "x-owner": ownerKey() } : {}) },
    signal: AbortSignal.timeout(20_000),
  });
  return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
}

/* ---------- Public API ---------- */

/** Creates a link and its access code: short and revocable when online, encrypted in the link otherwise. */
export async function createShare(report: SharedReport): Promise<CreatedShare> {
  if ((await currentStorageMode()) === "online") {
    const r = await call<{ id: string; code: string; expiresInDays: number }>("/api/share", { method: "POST", owner: true, body: JSON.stringify(slim(report)) }).catch(() => null);
    if (r?.ok && r.data.id) return { url: `${base()}#s=${r.data.id}`, code: r.data.code, kind: "short", expiresInDays: r.data.expiresInDays };
    // Server unreachable: fall back to an encrypted link.
  }
  const code = newAccessCode();
  return { url: await encryptedLink(report, code), code, kind: "data" };
}

/** Finds a share link in a location hash; null when there is none. */
export function shareTarget(hash: string): ShareTarget | null {
  const p = new URLSearchParams(hash.replace(/^#/, ""));
  const id = p.get("s");
  if (id) return { kind: "short", id };
  const data = p.get("r");
  return data ? { kind: "data", data } : null;
}

/** Checks that a short link still exists before asking for its code. */
export async function shareExists(target: ShareTarget): Promise<void> {
  if (target.kind !== "short") return;
  const r = await call(`/api/share/${encodeURIComponent(target.id)}`);
  if (!r.ok) throw new ShareError(r.data.error ?? "Couldn't load this shared report.", { gone: r.status === 404 });
}

/** Opens a shared report with its access code. Throws ShareError. */
export async function openShare(target: ShareTarget, rawCode: string): Promise<SharedReport> {
  const code = normalizeCode(rawCode);
  if (!isCodeShape(code)) throw new ShareError("Access codes have 8 letters and numbers, like K7P4-2QXM.", { wrongCode: true });
  if (target.kind === "data") return decryptLink(target.data, code);
  const r = await call<{ triesLeft?: number; locked?: boolean }>(`/api/share/${encodeURIComponent(target.id)}`, { method: "POST", body: JSON.stringify({ code }) });
  if (!r.ok)
    throw new ShareError(r.data.error ?? "Couldn't open this shared report.", {
      wrongCode: r.status === 403,
      triesLeft: r.data.triesLeft,
      locked: r.data.locked,
      gone: r.status === 404,
    });
  return reportSchema.parse(r.data) as SharedReport;
}

export interface MyShare {
  id: string;
  role: string;
  level: string;
  reportCreatedAt: number;
  createdAt: number;
  expiresAt: number;
}

/** Links this browser shared online (newest first). */
export async function listMyShares(): Promise<MyShare[]> {
  const r = await call<{ shares: MyShare[] }>("/api/share", { owner: true });
  if (!r.ok) throw new Error(r.data.error ?? "Couldn't load your shared links.");
  return r.data.shares;
}

export async function revokeShare(id: string): Promise<void> {
  const r = await call(`/api/share/${encodeURIComponent(id)}`, { method: "DELETE", owner: true });
  if (!r.ok && r.status !== 404) throw new Error(r.data.error ?? "Couldn't revoke that link.");
}

export const shortUrl = (id: string) => `${base()}#s=${id}`;
