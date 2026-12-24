// Live voice conversation: shared settings for the setup screen and the /api/realtime route.

export const ACCENTS = [
  { id: "us", label: "American", hint: "General American English" },
  { id: "uk", label: "British", hint: "Southern British English" },
  { id: "au", label: "Australian", hint: "General Australian English" },
  { id: "ca", label: "Canadian", hint: "Canadian English" },
  { id: "ie", label: "Irish", hint: "Irish English" },
  { id: "in", label: "Indian", hint: "Indian English" },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

/** OpenAI Realtime voices, by the avatar's voice type. Marin and Cedar are OpenAI's most natural voices. */
export const REALTIME_VOICE = { female: "marin", male: "cedar" } as const;

export const DURATIONS = [5, 10, 15, 20] as const;

export interface VoiceSetup {
  role: string;
  level: "junior" | "mid" | "senior";
  accent: AccentId;
  /** Avatar id from lib/avatars: its name, title and voice type. */
  interviewer: string;
  minutes: number;
  jobDescription: string;
}

export interface TranscriptLine {
  id: string;
  who: "interviewer" | "you";
  text: string;
  /** Still being spoken or transcribed. */
  live: boolean;
}

export interface VoiceFeedback {
  overall: number;
  verdict: string;
  summary: string;
  scores: { label: string; score: number; note: string }[];
  strengths: string[];
  improvements: string[];
  betterAnswers: { question: string; tip: string }[];
  source: "ai" | "basic";
}

/** Words that pad speech; counted in the report. */
export const FILLERS = ["um", "uh", "erm", "like", "you know", "basically", "actually", "sort of", "kind of", "i mean"];

/** Plain speaking stats from the transcript, available even without an AI. */
export function speechStats(lines: TranscriptLine[]) {
  const mine = lines.filter((l) => l.who === "you" && l.text.trim());
  const text = mine.map((l) => l.text.toLowerCase()).join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  const fillers = FILLERS.map((f) => ({ word: f, count: (text.match(new RegExp(`\\b${f}\\b`, "g")) ?? []).length }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count);
  return {
    answers: mine.length,
    words,
    avgWords: mine.length ? Math.round(words / mine.length) : 0,
    fillers,
    fillerCount: fillers.reduce((t, f) => t + f.count, 0),
  };
}
