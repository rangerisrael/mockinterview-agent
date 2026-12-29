import type { Level } from "./types";

/**
 * A job sent by JobMate (the job-finder app) in the link: /#job=<JSON>. It is after the "#", so the browser
 * never sends it to a server. Anyone can make such a link, so treat every field as plain, untrusted text.
 * JobMate builds it in its lib/mockmate.mjs; keep the two in step.
 */
export interface JobHandoff {
  role: string;
  company: string;
  level?: Level;
  jobDescription: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function jobFromHash(hash: string): JobHandoff | null {
  const raw = new URLSearchParams(hash.replace(/^#/, "")).get("job");
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Record<string, unknown> | null;
    const role = text(j?.role, 100);
    if (!role) return null;
    const level = (["junior", "mid", "senior"] as const).find((l) => l === j?.level);
    return { role, company: text(j?.company, 100), ...(level ? { level } : {}), jobDescription: text(j?.description, 6000) };
  } catch {
    return null;
  }
}
