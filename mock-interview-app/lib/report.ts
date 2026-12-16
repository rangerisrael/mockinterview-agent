import { z } from "zod";
import type { Level, QuestionKind, Result } from "./types";

/**
 * The stored / shared shape of a finished report, used on both sides:
 * the browser (IndexedDB history, #r= links) and the server (MongoDB history and share links).
 * Only what the report screen shows is kept, so records stay small.
 */
export interface StoredReport {
  role: string;
  level: Level;
  createdAt: number;
  results: Result[];
}

const str = z.string().max(20_000).catch("");
const list = z.array(z.string().max(5_000)).max(30).catch([]);

export const resultSchema = z.object({
  question: z.object({
    id: z.string().max(200).catch(""),
    type: z.enum(["mcq", "open", "coding"]).catch("open"),
    category: z.enum(["technical", "behavioral"]).catch("technical"),
    topic: str,
    difficulty: z.enum(["easy", "medium", "hard"]).catch("medium"),
    prompt: str,
    skill: z.string().max(200).optional().catch(undefined),
    language: z.string().max(50).optional().catch(undefined),
  }),
  answer: str,
  evaluation: z.object({
    score: z.number().min(0).max(5).catch(0),
    feedback: str,
    strengths: list,
    improvements: list,
    modelAnswer: str,
    answerKind: z.enum(["improved", "sample"]).optional().catch(undefined),
  }),
  secondsUsed: z.number().min(0).catch(0),
  timedOut: z.boolean().catch(false),
});

export const reportSchema = z.object({
  role: z.string().max(300).catch(""),
  level: z.enum(["junior", "mid", "senior"]).catch("mid"),
  createdAt: z.number().catch(() => Date.now()),
  results: z.array(resultSchema).min(1).max(120),
});

const kinds = z.array(z.enum(["technical", "behavioral", "coding"])).max(3).catch([]);

/** A history entry as the server accepts it (id and createdAt are kept for Undo). */
export const historyInputSchema = reportSchema.extend({
  id: z.string().regex(/^[\w-]{8,64}$/).optional(),
  kinds,
});

export type HistoryInput = StoredReport & { id?: string; kinds: QuestionKind[] };

export const scorePct = (results: Result[]) =>
  results.length ? Math.round((results.reduce((s, r) => s + r.evaluation.score, 0) / results.length / 5) * 100) : 0;

/** Keeps only what the report shows. `forShare` also drops multiple-choice picks (the report never shows them). */
export function slimResults(results: Result[], forShare = false): Result[] {
  return results.map(({ question: q, answer, evaluation: e, secondsUsed, timedOut }) => ({
    question: { id: q.id, type: q.type, category: q.category, topic: q.topic, difficulty: q.difficulty, prompt: q.prompt, skill: q.skill, language: q.language },
    answer: forShare && q.type === "mcq" ? "" : answer,
    evaluation: { score: e.score, feedback: e.feedback, strengths: e.strengths, improvements: e.improvements, modelAnswer: e.modelAnswer, answerKind: e.answerKind },
    secondsUsed,
    timedOut,
  }));
}
