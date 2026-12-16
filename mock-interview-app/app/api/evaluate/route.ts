import { NextResponse } from "next/server";
import { z } from "zod";
import { aiFor } from "@/lib/ai";
import { fallbackEvaluate, fallbackEvaluateCoding } from "@/lib/fallback";
import type { Question } from "@/lib/types";


const EvalSchema = z.object({
  score: z.number().min(0).max(5),
  feedback: z.string(),
  strengths: z.array(z.string()),
  improvements: z.array(z.string()),
  modelAnswer: z.string(),
});

export async function POST(req: Request) {
  const ai = aiFor(req);
  const { question, answer, role, level, tests } = (await req.json()) as {
    question: Question;
    answer: string;
    role: string;
    level: string;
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
    return NextResponse.json(fallbackEvaluateCoding(question, answer, tests));
  }

  if (question.type === "mcq") {
    const chosen = Number(answer);
    const correct = chosen === question.answerIndex;
    const right = question.options?.[question.answerIndex ?? 0] ?? "";
    return NextResponse.json({
      score: correct ? 5 : 0,
      feedback: correct ? "Correct." : `Incorrect. The best answer: ${right}`,
      strengths: correct ? ["Chose the correct option"] : [],
      improvements: correct ? [] : [question.explanation ?? ""],
      modelAnswer: `${right}. ${question.explanation ?? ""}`,
    });
  }

  if (ai.available && answer.trim()) {
    try {
      const ev = await ai.askJson(
        "You are a fair, rigorous interviewer scoring an answer. Score 0-5 (0 none, 3 acceptable, 5 excellent). Technical: correctness, depth, trade-offs, clarity. Behavioral: STAR completeness, own contribution, measurable result, reflection. Be specific and constructive. Do not reward claims that are vague.",
        `Role: ${role} (${level})\nCategory: ${question.category}\nQuestion: ${question.prompt}\nKey points a strong answer includes: ${(question.keyPoints ?? []).join("; ")}\n\nCandidate answer:\n${answer.slice(0, 5000)}\n\nReturn {"score":number,"feedback":string,"strengths":string[],"improvements":string[],"modelAnswer":string}`,
        EvalSchema,
        2000,
      );
      return NextResponse.json(ev);
    } catch {
      /* fall through */
    }
  }
  return NextResponse.json(fallbackEvaluate(question, answer));
}
