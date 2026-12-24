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
  /** The focus skill this question was written for (per-skill mode); the report groups scores by it. */
  skill?: string;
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
  /** What modelAnswer is: the candidate's own answer rewritten stronger, or a sample answer (skipped or offline). */
  answerKind?: "improved" | "sample";
}

/** Short candidate background sent with an answer, so suggested answers sound like this person. */
export interface Background {
  headline: string;
  skills: string[];
  recentRole?: { title: string; company: string };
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
  /**
   * Per-skill mode: set a question count for each focus skill (and for behavioral) instead of
   * one total. Applies only with technical questions and specific focus skills (see lib/plan).
   */
  perSkill: boolean;
  /** Questions per focus skill in per-skill mode; a missing skill uses DEFAULT_PER_SKILL. */
  skillCounts: Record<string, number>;
  /** Behavioral questions in per-skill mode. */
  behavioralCount: number;
  /** Talking 3D interviewer: an avatar id from lib/avatars, or "off". */
  interviewer: string;
  /** How the interviewer is posed: standing behind the desk, or seated on a chair. Missing = "stand". */
  interviewerPose?: InterviewerPose;
  /** Browser voice (voiceURI); empty = pick automatically. */
  voiceURI: string;
  /** Speech rate, 0.8-1.25. */
  speechRate: number;
}

export type InterviewerPose = "stand" | "sit";

export interface Result {
  question: Question;
  answer: string; // text answer, or chosen option index as string for mcq
  evaluation: Evaluation;
  secondsUsed: number;
  timedOut: boolean;
}
