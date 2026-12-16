import type { SetupOptions } from "./types";

/** Most technical + behavioral questions in one session. */
export const MAX_QUESTIONS = 50;
/** Most questions for one skill (or for behavioral) in per-skill mode. */
export const MAX_PER_SKILL = 15;
/** Count a skill starts with when per-skill mode is turned on or a skill is added. */
export const DEFAULT_PER_SKILL = 3;

/** One slice of a per-skill plan: questions about one skill, or the behavioral questions (skill null). */
export interface PlanPart {
  skill: string | null;
  count: number;
}

const clampCount = (n: unknown, fallback: number) => Math.min(Math.max(Math.round(Number(n ?? fallback)) || 0, 0), MAX_PER_SKILL);

/** True when the setup asks for a count per skill: per-skill mode on, technical questions on, specific skills chosen. */
export function usesSkillPlan(o: SetupOptions): boolean {
  return !!o.perSkill && o.kinds.includes("technical") && o.focusSkills.length > 0;
}

/**
 * The per-skill plan: one part per focus skill, then behavioral (if chosen).
 * Each count is clamped to 0..MAX_PER_SKILL and the total to MAX_QUESTIONS (trimmed from the end).
 * Returns null when the setup is not in per-skill mode.
 */
export function skillPlan(o: SetupOptions): PlanPart[] | null {
  if (!usesSkillPlan(o)) return null;
  const parts: PlanPart[] = o.focusSkills.map((skill) => ({ skill, count: clampCount(o.skillCounts?.[skill], DEFAULT_PER_SKILL) }));
  if (o.kinds.includes("behavioral")) parts.push({ skill: null, count: clampCount(o.behavioralCount, DEFAULT_PER_SKILL) });
  let over = parts.reduce((t, p) => t + p.count, 0) - MAX_QUESTIONS;
  for (let i = parts.length - 1; over > 0 && i >= 0; i--) {
    const cut = Math.min(parts[i].count, over);
    parts[i].count -= cut;
    over -= cut;
  }
  return parts;
}

/** Technical + behavioral questions the setup asks for (coding challenges not included). */
export function questionTotal(o: SetupOptions): number {
  if (!o.kinds.includes("technical") && !o.kinds.includes("behavioral")) return 0;
  const plan = skillPlan(o);
  return plan ? plan.reduce((t, p) => t + p.count, 0) : o.count;
}
