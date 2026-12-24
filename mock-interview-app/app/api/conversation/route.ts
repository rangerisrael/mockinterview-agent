import { NextResponse } from "next/server";
import { z } from "zod";
import { aiFor } from "@/lib/ai";
import { speechStats, type TranscriptLine, type VoiceFeedback, type VoiceSetup } from "@/lib/voice";

/** Feedback on a finished live voice conversation, from its transcript. */

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const strings = z.array(z.unknown()).catch([]).transform((a) => a.filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 6));

const Schema = z.object({
  overall: z.coerce.number().catch(0).transform((n) => Math.round(clamp(n, 0, 100))),
  verdict: z.string().catch(""),
  summary: z.string().catch(""),
  scores: z
    .array(z.object({ label: z.string(), score: z.coerce.number().transform((n) => clamp(n, 0, 5)), note: z.string().catch("") }))
    .catch([]),
  strengths: strings,
  improvements: strings,
  betterAnswers: z.array(z.object({ question: z.string(), tip: z.string() })).catch([]),
});

function basic(lines: TranscriptLine[]): VoiceFeedback {
  const s = speechStats(lines);
  return {
    overall: 0,
    verdict: "Practice complete",
    summary: `You gave ${s.answers} answer${s.answers === 1 ? "" : "s"} averaging ${s.avgWords} words. Add an AI key for a full review of what you said.`,
    scores: [],
    strengths: s.answers ? ["You completed a live spoken interview."] : [],
    improvements: [
      ...(s.avgWords && s.avgWords < 40 ? ["Your answers were short. Aim for 60-150 words: point, example, result."] : []),
      ...(s.fillerCount > 3 ? [`You used filler words ${s.fillerCount} times. Pause briefly instead.`] : []),
    ],
    betterAnswers: [],
    source: "basic",
  };
}

export async function POST(req: Request) {
  const { setup, lines } = (await req.json()) as { setup: VoiceSetup; lines: TranscriptLine[] };
  const clean = (lines ?? []).filter((l) => l.text?.trim()).slice(-200);
  if (!clean.some((l) => l.who === "you")) return NextResponse.json({ feedback: basic(clean) });

  const ai = aiFor(req, { budgetMs: 60_000 });
  if (!ai.available) return NextResponse.json({ feedback: basic(clean) });

  const transcript = clean
    .map((l) => `${l.who === "you" ? "CANDIDATE" : "INTERVIEWER"}: ${l.text.replace(/\s+/g, " ").slice(0, 1500)}`)
    .join("\n")
    .slice(-24_000);
  try {
    const data = await ai.askJson(
      "You are an experienced interview coach reviewing a spoken mock interview transcript. The candidate's side was transcribed from speech, so ignore transcription glitches and judge content and delivery. Be specific, kind and direct; quote or paraphrase what they actually said.",
      `Role: ${setup?.role} (${setup?.level})\n\nTranscript:\n${transcript}\n\nReturn JSON {"overall":0-100,"verdict":"2-4 words","summary":"2-3 sentences","scores":[{"label":"Communication"|"Relevance"|"Structure"|"Technical depth"|"Confidence","score":0-5,"note":"one sentence"}],"strengths":["..."],"improvements":["..."],"betterAnswers":[{"question":"an interviewer question they answered weakly","tip":"how a stronger answer would go, 1-2 sentences"}]}. Give all five scores, 2-4 strengths, 2-4 improvements and up to 3 betterAnswers.`,
      Schema,
      2500,
    );
    return NextResponse.json({ feedback: { ...data, source: "ai" } satisfies VoiceFeedback, aiError: ai.problem });
  } catch (e) {
    console.error("[conversation] feedback failed:", e instanceof Error ? e.message.slice(0, 200) : e);
    return NextResponse.json({ feedback: basic(clean), aiError: ai.problem });
  }
}
