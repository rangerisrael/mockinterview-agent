export type Level = "junior" | "mid" | "senior";
export type Mode = "interview" | "quiz" | "both";
export type QuestionKind = "technical" | "behavioral" | "coding";

export interface Profile {
  name: string;
  headline: string;
  yearsExperience: number | null;
  skills: string[];
  roles: { title: string; company: string; dates: string }[];
  summary: string;
}

export interface Question {
  id: string;
  type: "mcq" | "open" | "coding";
  category: "technical" | "behavioral";
  topic: string;
  difficulty: "easy" | "medium" | "hard";
  prompt: string;
  code?: string;
  options?: string[];
  answerIndex?: number;
  explanation?: string;
  keyPoints?: string[];
  /** Coding challenges only. */
  language?: string;
  functionName?: string;
  starterCode?: string;
  tests?: TestCase[];
}

export interface TestCase {
  args: unknown[];
  expected: unknown;
}

export interface TestResult {
  pass: boolean;
  got?: string;
  error?: string;
}

export interface Evaluation {
  score: number; // 0-5
  feedback: string;
  strengths: string[];
  improvements: string[];
  modelAnswer: string;
}

export interface SetupOptions {
  role: string;
  level: Level;
  mode: Mode;
  count: number;
  jobDescription: string;
  /** Seconds allowed per question; 0 = no timer. */
  timePerQuestion: number;
  /** Skills/languages to focus on; empty = everything on the resume. */
  focusSkills: string[];
  /** Which kinds of questions to include (at least one). */
  kinds: QuestionKind[];
  /** Number of coding challenges, used when `kinds` includes "coding". */
  codingCount: number;
  /** Talking 3D interviewer: an avatar id from lib/avatars, or "off". */
  interviewer: string;
  /** Browser voice (voiceURI); empty = pick automatically. */
  voiceURI: string;
  /** Speech rate, 0.8-1.25. */
  speechRate: number;
}

export interface Result {
  question: Question;
  answer: string; // text answer, or chosen option index as string for mcq
  evaluation: Evaluation;
  secondsUsed: number;
  timedOut: boolean;
}
