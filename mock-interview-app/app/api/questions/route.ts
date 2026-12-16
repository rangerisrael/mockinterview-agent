import { NextResponse } from "next/server";
import { z } from "zod";
import { aiFor, type AI } from "@/lib/ai";
import { fallbackCoding, fallbackQuestions } from "@/lib/fallback";
import type { Profile, Question, SetupOptions } from "@/lib/types";

// Models vary casing/labels/shapes, so normalize instead of rejecting.
const optionalString = z.unknown().transform((v) => (typeof v === "string" && v.trim() ? v : undefined)).optional();
const keyPoints = z
  .unknown()
  .transform((v) => {
    if (v == null) return undefined;
    if (typeof v === "string") return [v];
    const items = Array.isArray(v) ? v : typeof v === "object" ? Object.entries(v as object).map(([k, val]) => `${k}: ${val}`) : [];
    const out = items.map((x) => (typeof x === "string" ? x : JSON.stringify(x)));
    return out.length ? out : undefined;
  })
  .optional();
const difficulty = z
  .string()
  .transform((v) => (/easy|junior/i.test(v) ? ("easy" as const) : /hard|senior/i.test(v) ? ("hard" as const) : ("medium" as const)))
  .catch("medium" as const);

const QuestionSchema = z.object({
  type: z.string().transform((v) => (/mcq|multiple|choice|judg/i.test(v) ? ("mcq" as const) : ("open" as const))),
  category: z.string().transform((v) => (/behav/i.test(v) ? ("behavioral" as const) : ("technical" as const))),
  topic: z.string().catch("General"),
  difficulty,
  prompt: z.string(),
  code: optionalString,
  options: z.unknown().transform((v) => (Array.isArray(v) ? v.map(String) : undefined)).optional(),
  answerIndex: z.coerce.number().nullish().transform((v) => v ?? undefined).optional(),
  explanation: optionalString,
  keyPoints,
});
const Schema = z.object({ questions: z.array(QuestionSchema) });

const CodingSchema = z.object({
  challenges: z.array(
    z.object({
      topic: z.string().catch("Coding"),
      difficulty,
      prompt: z.string(),
      language: z.string().transform((v) => v.toLowerCase().trim()),
      functionName: z.string(),
      starterCode: z.string(),
      tests: z
        .array(z.object({ args: z.unknown().transform((v) => (Array.isArray(v) ? v : [v])), expected: z.unknown() }))
        .catch([]),
      keyPoints,
    }),
  ),
});

async function aiQuestions(ai: AI, profile: Profile, resumeText: string, options: SetupOptions, count: number): Promise<Question[]> {
  const typeRule =
    options.mode === "quiz"
      ? "All questions must be type 'mcq' (4 options, exactly one correct, answerIndex 0-3, with explanation), except behavioral ones may be 'mcq' situational judgment."
      : options.mode === "interview"
        ? "All questions must be type 'open' with keyPoints (3-6 items a strong answer includes)."
        : "Mix roughly 50% 'mcq' (4 options, answerIndex, explanation) and 50% 'open' (with keyPoints).";
  const focus = options.focusSkills.length
    ? `FOCUS: the candidate wants to practice ONLY these skills/languages: ${options.focusSkills.join(", ")}. Every technical question must be about one of them; spread questions across them evenly and set 'topic' to the skill name.`
    : "Cover the candidate's strongest resume skills.";
  const kinds = options.kinds;
  const mix =
    kinds.includes("technical") && kinds.includes("behavioral")
      ? "about 70% technical (incl. one scenario/system-design style and, if mcq is allowed, one code snippet in 'code') and 30% behavioral"
      : kinds.includes("technical")
        ? "ALL technical (category 'technical'; incl. one scenario/system-design style and, if mcq is allowed, one code snippet in 'code'), no behavioral questions"
        : "ALL behavioral (category 'behavioral'), no technical questions";
  const data = await ai.askJson(
    "You are a senior technical interviewer writing a professional mock interview. Tailor every question to the candidate's real resume skills and the target role. Behavioral 'open' questions use STAR framing and their keyPoints are: situation, task, specific action, measurable result, lesson learned. Never invent facts about the candidate.",
    `Candidate profile: ${JSON.stringify(profile)}\n\nResume excerpt:\n${resumeText.slice(0, 6000)}\n\nTarget role: ${options.role}\nLevel: ${options.level}\nJob description: ${options.jobDescription || "(none)"}\n${focus}\n\nWrite exactly ${count} questions: ${mix}. Order easy to hard. ${typeRule}\nReturn {"questions":[{type,category,topic,difficulty,prompt,code?,options?,answerIndex?,explanation?,keyPoints?}]}`,
    Schema,
    8000,
  );
  return data.questions
    .filter((q) => (q.type === "mcq" ? q.options?.length === 4 && q.answerIndex !== undefined && q.answerIndex >= 0 && q.answerIndex < 4 : true))
    .map((q, i) => ({ ...q, id: `q${i + 1}` }));
}

async function aiCoding(ai: AI, profile: Profile, options: SetupOptions, n: number): Promise<Question[]> {
  const langs = options.focusSkills.length ? options.focusSkills.join(", ") : profile.skills.slice(0, 12).join(", ");
  const data = await ai.askJson(
    "You write fair, self-contained coding interview challenges with correct test cases. Double-check every expected value.",
    `Write exactly ${n} coding challenges for a ${options.level} ${options.role}.\nLanguages/skills to practice: ${langs}.\nRules:\n- Pick the programming language from that list (javascript, typescript, python, java, php, sql, etc.). If JavaScript or a JS framework (React, Node.js, Next.js) is listed, prefer "javascript" for at least one challenge, because JavaScript tests run in the browser.\n- Difficulty for ${options.level}: junior = easy, mid = easy/medium, senior = medium/hard.\n- Each challenge is ONE pure, deterministic function named functionName: no network/fetch, no files, no DOM, no timers, no randomness, no current date, no imports. Async/fetch tasks are NOT allowed; test pure logic instead.
- Expected values must be complete literal JSON (never truncated, never "..."), and short (under 200 characters).\n- prompt: clear task with one example input/output.\n- starterCode: the function signature in that language, formatted on multiple lines with an indented placeholder comment line "your code here" (e.g. "function f(a) {\\n  // your code here\\n}\\n", "def f(a):\\n    # your code here\\n    pass\\n").\n- tests: 3-5 cases; args is a JSON array of arguments, expected is the JSON return value. Include an edge case.\n- keyPoints: 3-5 items (approach, time complexity, edge cases).\nReturn {"challenges":[{topic,difficulty,prompt,language,functionName,starterCode,tests:[{args,expected}],keyPoints}]}`,
    CodingSchema,
    6000,
  );
  return data.challenges.slice(0, n).map((c, i) => ({
    ...c,
    starterCode: formatStarter(c.starterCode, c.language),
    tests: cleanTests(c.prompt + c.starterCode, fixArity(c.starterCode, c.functionName, c.tests)),
    type: "coding" as const,
    category: "technical" as const,
    id: `c${i + 1}`,
  }));
}

/** Expands one-line bodies like `function f(a) {  }` into an editable multi-line stub. */
function formatStarter(code: string, language: string): string {
  const comment = /python|ruby/.test(language) ? "#" : language === "sql" ? "--" : "//";
  let out = code.replace(/\{\s*(?:\/\/[^\n]*)?\s*\}\s*$/, `{\n  ${comment} your code here\n}`);
  if (!out.includes("your code here") && language === "python") out = out.replace(/:\s*pass\s*$/, `:\n    # your code here\n    pass`);
  return out.endsWith("\n") ? out : out + "\n";
}

/** Drops tests that can never pass reliably: truncated values or network-dependent tasks. */
function cleanTests(source: string, tests: { args: unknown[]; expected: unknown }[]) {
  if (/\bfetch\b|https?:\/\/|XMLHttpRequest|axios/i.test(source)) return [];
  return tests.filter((t) => !/\.\.\.|…/.test(JSON.stringify(t)));
}

/** Counts the declared parameters of `fn` in the starter code (JS/TS/Python), or null if unknown. */
function paramCount(starter: string, fn: string): number | null {
  const name = fn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m =
    starter.match(new RegExp(`(?:function\\s+${name}|def\\s+${name}|${name}\\s*=\\s*(?:async\\s*)?(?:function)?)\\s*\\(([^)]*)\\)`)) ??
    starter.match(new RegExp(`${name}\\s*\\(([^)]*)\\)`));
  if (!m) return null;
  const params = m[1].split(",").map((x) => x.trim()).filter((x) => x && x !== "self");
  return params.length;
}

/**
 * Models sometimes spread a single array argument ("args": [1,2,3] for f(arr)).
 * If the function takes one parameter but a test has several args, wrap them.
 */
function fixArity(starter: string, fn: string, tests: { args: unknown[]; expected: unknown }[]) {
  const n = paramCount(starter, fn);
  if (n !== 1) return tests;
  return tests.map((t) => (t.args.length === 1 ? t : { ...t, args: [t.args] }));
}

export async function POST(req: Request) {
  const ai = aiFor(req);
  const { profile, resumeText, options } = (await req.json()) as {
    profile: Profile;
    resumeText: string;
    options: SetupOptions;
  };
  options.focusSkills = (options.focusSkills ?? []).slice(0, 12);
  const count = Math.min(Math.max(options.count || 10, 3), 25);
  const kinds = options.kinds?.length ? options.kinds : (["technical", "behavioral", "coding"] as const);
  options.kinds = [...kinds];
  const wantsQuestions = kinds.includes("technical") || kinds.includes("behavioral");
  const codingCount = kinds.includes("coding") ? Math.min(Math.max(options.codingCount || 1, 1), 5) : 0;
  const reasons: string[] = [];
  const fail = (what: string, e: unknown) => {
    const msg = e instanceof Error ? e.message.slice(0, 200) : String(e);
    console.error(`[questions] ${what} failed:`, msg);
    reasons.push(`${what}: ${msg}`);
  };

  let questions: Question[] | null = wantsQuestions ? null : [];
  let coding: Question[] | null = codingCount ? null : [];

  if (ai.available) {
    const [q, c] = await Promise.allSettled([
      wantsQuestions ? aiQuestions(ai, profile, resumeText, options, count) : Promise.resolve([]),
      codingCount ? aiCoding(ai, profile, options, codingCount) : Promise.resolve([]),
    ]);
    if (!wantsQuestions) questions = [];
    else if (q.status === "fulfilled" && q.value.length >= Math.min(3, count)) questions = q.value;
    else fail("Questions", q.status === "rejected" ? q.reason : "too few valid questions");
    if (c.status === "fulfilled" && c.value.length) coding = c.value;
    else if (codingCount) fail("Coding challenges", c.status === "rejected" ? c.reason : "none returned");
  } else {
    reasons.push("No AI key. Add your own key in AI settings for tailored questions.");
  }

  const usedFallback = !questions || !coding;
  questions ??= fallbackQuestions(profile, options.mode, count, options.focusSkills, options.kinds);
  coding ??= fallbackCoding(options.focusSkills, codingCount);

  // Coding challenges go after the warm-up questions, before behavioral ones.
  const tech = questions.filter((q) => q.category === "technical");
  const beh = questions.filter((q) => q.category === "behavioral");
  const all = [...tech, ...coding, ...beh];

  return NextResponse.json({
    questions: all,
    source: usedFallback ? "fallback" : "ai",
    reason: reasons.join(" "),
    // Tell the user when their own key failed even if a server key or the offline bank covered for it.
    warning: ai.userKeyErrors[0],
  });
}
