import { NextResponse } from "next/server";
import { z } from "zod";
import { aiFor } from "@/lib/ai";
import { fallbackEvaluate, fallbackEvaluateCoding } from "@/lib/fallback";
import type { Background, Question } from "@/lib/types";
import { modernRule } from "@/lib/modern";
import { isITRole } from "@/lib/roles";

const EvalSchema = z.object({
  score: z.number().min(0).max(5),
  feedback: z.string(),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
  modelAnswer: z.string(),
});

export async function POST(req: Request) {
  // Feedback should feel quick: give up on the AI after 45s and score offline instead.
  const ai = aiFor(req, { budgetMs: 45_000 });
  const { question, answer, role, level, tests, background } = (await req.json()) as {
    question: Question;
    answer: string;
    role: string;
    level: string;
    background?: Background;
    /** Browser test-run summary for coding challenges, if tests were run. */
    tests?: { passed: number; total: number; failures?: string[] };
  };

  if (question.type === "coding") {
    const untouched = !answer.trim() || answer.trim() === (question.starterCode ?? "").trim();
    if (untouched) {
      return NextResponse.json({
        score: 0,
        feedback: "No solution submitted.",
        strengths: [],
        improvements: ["Write a solution and run the tests before submitting"],
        modelAnswer: question.keyPoints?.length ? `A strong solution: ${question.keyPoints.join("; ")}.` : "",
      });
    }
    if (ai.available) {
      try {
        const testInfo = tests
          ? `Browser test run: ${tests.passed}/${tests.total} passed.${tests.failures?.length ? ` Failures: ${tests.failures.slice(0, 5).join(" | ")}` : ""}`
          : `Tests were not run in the browser. Mentally check the code against these tests: ${JSON.stringify(question.tests ?? []).slice(0, 1500)}`;
        const ev = await ai.askJson(
          "You are a senior engineer reviewing a coding interview solution. Score 0-5: correctness (weighted most, use the test results), edge cases, time/space complexity, readability and idiomatic use of the language. Be specific and constructive. modelAnswer must be a clean, correct reference solution in the same language: code only, properly formatted across multiple lines with newline characters and indentation, ending with a one-line complexity comment.",
          `Role: ${role} (${level})\nLanguage: ${question.language}\nChallenge: ${question.prompt}\nKey points: ${(question.keyPoints ?? []).join("; ")}\n${testInfo}\n\nCandidate code:\n${answer.slice(0, 6000)}\n\nReturn {"score":number,"feedback":string,"strengths":string[],"improvements":string[],"modelAnswer":string}`,
          EvalSchema,
          2500,
        );
        return NextResponse.json(ev);
      } catch {
        /* fall through */
      }
    }
    return NextResponse.json({ ...fallbackEvaluateCoding(question, answer, tests), aiError: ai.problem });
  }

  if (question.type === "mcq") {
    // "" or "-1" means no option was chosen (skipped or time ran out); Number("") would be 0, i.e. option A.
    const chosen = answer.trim() === "" ? -1 : Number(answer);
    const correct = chosen === question.answerIndex;
    const idx = question.answerIndex ?? 0;
    const right = question.options?.[idx] ?? "";
    const why = question.explanation?.trim() ?? "";
    return NextResponse.json({
      score: correct ? 5 : 0,
      feedback: correct ? "Correct." : chosen < 0 ? `No answer. The best answer: ${right}` : `Incorrect. The best answer: ${right}`,
      strengths: correct ? ["Chose the correct option"] : [],
      improvements: correct ? [] : [why],
      // Said the way you'd explain your pick to an interviewer.
      modelAnswer: `I'd go with ${String.fromCharCode(65 + idx)}, ${right.replace(/[.\s]+$/, "")}.${why ? ` ${why}` : ""}`,
      answerKind: "sample",
    });
  }

  const context = `Role: ${role} (${level})\nCandidate background: ${describe(background)}\nCategory: ${question.category}\nQuestion: ${question.prompt}\nKey points a strong answer includes: ${(question.keyPoints ?? []).join("; ")}` +
    (question.category !== "technical" ? "" : !isITRole(role) ? "\nThis is not an IT role: judge job knowledge and sound practice for this role, not software skills." : `\n${modernRule([question.skill, question.topic].filter((x): x is string => !!x))} When scoring, accept a correct older approach but point to the current one.`);
  const voice = question.category === "behavioral" ? BEHAVIORAL_VOICE : TECHNICAL_VOICE;

  if (ai.available && !answer.trim()) {
    // Skipped: no score to give, but show how this candidate could have answered.
    try {
      const { modelAnswer } = await ai.askJson(
        `You are an interview coach. The candidate skipped this question. Write the answer they could have given. ${voice}`,
        `${context}\n\nReturn {"modelAnswer":string}`,
        z.object({ modelAnswer: z.string() }),
        900,
      );
      return NextResponse.json({
        score: 0,
        feedback: "Skipped. Here is how you could answer it.",
        strengths: [],
        improvements: (question.keyPoints ?? []).map((p) => `Cover: ${p}`),
        modelAnswer: tidy(modelAnswer),
        answerKind: "sample",
      });
    } catch {
      /* fall through */
    }
  }

  if (ai.available && answer.trim()) {
    try {
      const ev = await ai.askJson(
        "You are a fair, rigorous interviewer scoring an answer. Score 0-5 (0 none, 3 acceptable, 5 excellent). Technical: correctness, depth, trade-offs, clarity. Behavioral: STAR completeness, own contribution, measurable result, reflection. Be specific and constructive. Do not reward claims that are vague. " +
          `modelAnswer is the candidate's OWN answer rewritten into a stronger version they could say next time: keep their examples, facts and voice, fix anything wrong, and add what is missing. If their answer is off-topic or nearly empty, write a fresh answer instead. ${voice}`,
        `${context}\n\nCandidate answer:\n${answer.slice(0, 5000)}\n\nReturn {"score":number,"feedback":string,"strengths":string[],"improvements":string[],"modelAnswer":string}`,
        EvalSchema,
        2000,
      );
      return NextResponse.json({ ...ev, modelAnswer: tidy(ev.modelAnswer), answerKind: "improved" });
    } catch {
      /* fall through */
    }
  }
  // aiError tells the browser why the AI wasn't used (e.g. quota used up), so it can say so.
  return NextResponse.json({ ...fallbackEvaluate(question, answer, background), aiError: ai.problem });
}

/** How a suggested answer should sound: like a real person talking in an interview, not notes. */
const SPOKEN =
  "Write it the way a confident candidate would actually say it out loud: first person, natural conversational English, contractions, short paragraphs separated by a blank line. No bullet points, numbered lists, headings or markdown. Never invent employers, numbers or projects that are not in the candidate background or their answer; where a specific detail is needed, use a short placeholder in square brackets such as [project name] or [30%].";
const TECHNICAL_VOICE = `${SPOKEN} Technical answer: 90-170 words. Lead with a direct answer in one or two sentences, explain the reasoning and one trade-off, then give a brief concrete example from the candidate's kind of work (their skills and role). Inline code in backticks is fine when it helps.`;
const BEHAVIORAL_VOICE = `${SPOKEN} Behavioral answer: 120-200 words, one flowing STAR story (situation, task, the candidate's own actions with "I", a measurable result, and what they learned), set in the candidate's real role when known.`;

function describe(bg?: Background) {
  if (!bg) return "(unknown)";
  const role = bg.recentRole?.title ? `${bg.recentRole.title}${bg.recentRole.company ? ` at ${bg.recentRole.company}` : ""}` : "";
  return [bg.headline, role && `most recent role: ${role}`, bg.skills.length && `skills: ${bg.skills.slice(0, 15).join(", ")}`].filter(Boolean).join("; ");
}

/** Models sometimes still send markdown: strip bullets, headings and bold, and keep paragraph breaks. */
function tidy(text: string) {
  return text
    .replace(/\r/g, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
