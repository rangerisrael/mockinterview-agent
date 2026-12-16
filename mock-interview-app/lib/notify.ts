"use client";

import { toast } from "sonner";
import { describeAIProblem, type AIProblem } from "./aiErrors";
import { openAISettings, setAIProblem } from "./aiSettings";

/** When each AI problem kind was last toasted, so a run of failing answers doesn't stack toasts. */
const lastShown = new Map<string, number>();
const REPEAT_AFTER_MS = 60_000;

/**
 * Shows an AI problem as a toast (with an "AI settings" button when the fix is there) and records
 * it for the header badge. Pass null after a call that worked, to clear the badge.
 */
export function reportAI(problem: AIProblem | null | undefined) {
  setAIProblem(problem ?? null);
  if (!problem) return;
  const id = `ai-${problem.kind}`;
  const now = Date.now();
  if (now - (lastShown.get(id) ?? 0) < REPEAT_AFTER_MS) return;
  lastShown.set(id, now);
  const { title, text } = describeAIProblem(problem);
  const fixInSettings = problem.kind !== "unavailable" && problem.kind !== "timeout";
  const show = problem.kind === "rate_limit" || problem.kind === "timeout" || problem.kind === "unavailable" ? toast.warning : toast.error;
  show(title, {
    id,
    description: problem.kind === "quota" ? text : `${text} Using the offline questions and scoring for now.`,
    duration: 12_000,
    action: fixInSettings ? { label: "AI settings", onClick: openAISettings } : undefined,
  });
}

/** A plain error toast for anything else that failed (upload, network, server). */
export function notifyError(title: string, description?: string) {
  toast.error(title, { description, duration: 8_000 });
}
