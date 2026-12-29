import { NextResponse } from "next/server";
import { z } from "zod";
import { aiFor, type AI } from "@/lib/ai";
import { fallbackCoding, fallbackQuestions } from "@/lib/fallback";
import { MAX_QUESTIONS, skillPlan, type PlanPart } from "@/lib/plan";
import { modernRule } from "@/lib/modern";
import { isITRole } from "@/lib/roles";
import type { AIProblem } from "@/lib/aiErrors";
import type { Profile, Question, QuestionKind, SetupOptions } from "@/lib/types";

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

const QuestionSchema = z
  .object({
    type: z.string().catch("open"),
    category: z.string().catch("technical"),
    topic: z.string().catch("General"),
    difficulty: difficulty.optional().transform((v) => v ?? ("medium" as const)),
    // Some models say "question" or "text" instead of "prompt".
    prompt: optionalString,
    question: optionalString,
    text: optionalString,
    code: optionalString,
    options: z.unknown().transform((v) => (Array.isArray(v) ? v.map((o) => (typeof o === "string" ? o : JSON.stringify(o))) : undefined)).optional(),
    // 1, "1", "B", "B) ..." or the correct option's text.
    answerIndex: z.unknown().optional(),
    answer: z.unknown().optional(),
    explanation: optionalString,
    keyPoints,
  })
  .transform(({ question, text, answer, ...q }) => {
    const prompt = q.prompt ?? question ?? text;
    const options = q.options;
    const answerIndex = toIndex(q.answerIndex ?? answer, options);
    let type: "mcq" | "open" = /mcq|multiple|choice|judg/i.test(q.type) || (options?.length ?? 0) > 0 ? "mcq" : "open";
    // A broken multiple-choice question (not 4 options, or no valid answer) is kept as a written one.
    if (type === "mcq" && !(options?.length === 4 && answerIndex !== undefined)) type = "open";
    return {
      ...q,
      prompt: prompt ?? "",
      type,
      category: /behav/i.test(q.category) ? ("behavioral" as const) : ("technical" as const),
      options: type === "mcq" ? options : undefined,
      answerIndex: type === "mcq" ? answerIndex : undefined,
      keyPoints: q.keyPoints ?? (type === "open" && q.explanation ? [q.explanation] : undefined),
    };
  });

/** Reads a correct-answer marker as an index 0-3: a number, "B", "B) …", or the option's own text. */
function toIndex(v: unknown, options?: string[]): number | undefined {
  let i: number | undefined;
  if (typeof v === "number") i = v;
  else if (typeof v === "string") {
    const s = v.trim();
    if (/^\d+$/.test(s)) i = Number(s);
    else if (/^[A-Da-d](?:[).:\s]|$)/.test(s)) i = s.toUpperCase().charCodeAt(0) - 65;
    else if (options) i = options.findIndex((o) => o.trim().toLowerCase() === s.toLowerCase());
  }
  return i !== undefined && Number.isInteger(i) && i >= 0 && i < 4 ? i : undefined;
}

/** Each question is checked on its own: one malformed item is dropped instead of failing the whole answer. */
const Schema = z.object({ questions: z.array(z.unknown()) }).transform(({ questions }) =>
  questions.flatMap((item) => {
    const r = QuestionSchema.safeParse(item);
    return r.success && r.data.prompt.trim() ? [r.data] : [];
  }),
);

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

/** Questions per AI request. Larger sets are split so each answer stays well within the token limit. */
const BATCH = 15;
const BANDS = ["easy", "easy to medium", "medium", "medium to hard", "hard"];
const THEMES = ["ownership", "conflict", "failure and lessons", "mentoring or leadership", "deadlines and prioritization", "stakeholder communication", "ambiguity", "learning something new fast", "giving and receiving feedback", "teamwork", "customer or user impact", "taking initiative"];

/** A slice of a large question set: its difficulty and the topics it should cover, so batches written in parallel do not repeat each other. */
type Part = { index: number; of: number; band: string; skills: string[]; themes: string[] };

/** Rounds of "write N more" after the first answer, when the model wrote fewer than asked. */
const TOP_UP_ROUNDS = 2;
const promptKey = (p: string) => p.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 80);

/**
 * Writes exactly `count` questions if the model allows it. Models often write fewer than asked
 * (or some items are unusable), so it asks again for the missing ones, listing the questions it
 * already has so they are not repeated. Throws only if the first attempt fails outright.
 */
async function aiQuestions(ai: AI, profile: Profile, resumeText: string, options: SetupOptions, count: number): Promise<Question[]> {
  const out: Question[] = [];
  const seen = new Set<string>();
  const take = (qs: Question[]) => {
    for (const q of qs) {
      const k = promptKey(q.prompt);
      if (out.length < count && !seen.has(k)) {
        seen.add(k);
        out.push(q);
      }
    }
  };
  take(await aiQuestionsOnce(ai, profile, resumeText, options, count, []));
  for (let round = 0; round < TOP_UP_ROUNDS && out.length < count; round++) {
    const before = out.length;
    try {
      take(await aiQuestionsOnce(ai, profile, resumeText, options, count - out.length, out.map((q) => q.prompt)));
    } catch (e) {
      console.error("[questions] top-up failed:", e instanceof Error ? e.message.slice(0, 200) : e);
      break;
    }
    if (out.length === before) break; // the model has nothing new to add
  }
  return out.map((q, i) => ({ ...q, id: `q${i + 1}` }));
}

/**
 * One attempt at `count` questions. Up to BATCH it is one request. Above that, the set is split into
 * parallel batches, each with its own difficulty band, focus skills and behavioral themes.
 * Duplicates are removed. Batches that fail are skipped; throws only if all fail.
 */
async function aiQuestionsOnce(ai: AI, profile: Profile, resumeText: string, options: SetupOptions, count: number, avoid: string[]): Promise<Question[]> {
  const n = Math.ceil(count / BATCH);
  if (n === 1) return aiQuestionBatch(ai, profile, resumeText, options, count, null, avoid);
  const sizes = Array.from({ length: n }, (_, k) => Math.floor(count / n) + (k < count % n ? 1 : 0));
  // Outside IT the resume may be about another field, so only skills the user chose lead a batch.
  const skills = options.focusSkills.length ? options.focusSkills : isITRole(options.role) ? profile.skills.slice(0, 12) : [];
  const parts: Part[] = sizes.map((_, k) => ({
    index: k + 1,
    of: n,
    // Spread easy to hard; with only 2 or 3 parts stay off the extremes ("easy to medium" … "medium to hard").
    band: n <= 3 ? BANDS[1 + Math.round((k * 2) / (n - 1))] : BANDS[Math.round((k * (BANDS.length - 1)) / (n - 1))],
    // Rotate the skills so each batch leads with different ones.
    skills: skills.length ? skills.map((_, j) => skills[(j + k * Math.ceil(skills.length / n)) % skills.length]) : [],
    themes: THEMES.filter((_, j) => j % n === k),
  }));
  const results = await Promise.allSettled(parts.map((p, k) => aiQuestionBatch(ai, profile, resumeText, options, sizes[k], p, avoid)));
  const ok = results.filter((r) => r.status === "fulfilled");
  if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
  const seen = new Set<string>();
  return ok
    .flatMap((r) => r.value)
    .filter((q) => {
      const key = promptKey(q.prompt);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, count);
}

/** Runs `fn` over `items` with at most `limit` at a time (keeps free-tier rate limits happy). */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]).then(
        (value) => ({ status: "fulfilled" as const, value }),
        (reason) => ({ status: "rejected" as const, reason }),
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * Per-skill mode: one request per skill (and one for behavioral), each asking for that part's exact
 * count. A part the AI could not fill is topped up from the offline bank. Technical questions are
 * tagged with their skill so the report can score each skill.
 */
async function perSkillQuestions(ai: AI, profile: Profile, resumeText: string, options: SetupOptions, plan: PlanPart[]) {
  const parts = plan.filter((p) => p.count > 0);
  const kindOf = (p: PlanPart) => (p.skill ? ("technical" as const) : ("behavioral" as const));
  const partOptions = (p: PlanPart): SetupOptions => ({ ...options, focusSkills: p.skill ? [p.skill] : [], kinds: [kindOf(p)] });
  const settled = ai.available
    ? await mapLimit(parts, 4, (p) => aiQuestions(ai, profile, resumeText, partOptions(p), p.count))
    : parts.map(() => ({ status: "rejected" as const, reason: new Error("no AI key") }));

  const seen = new Set<string>();
  const errors: string[] = [];
  let fromAI = 0;
  let fromBank = 0;
  const groups = parts.map((p, k) => {
    const r = settled[k];
    if (r.status === "rejected" && ai.available) errors.push(`${p.skill ?? "Behavioral"}: ${r.reason instanceof Error ? r.reason.message.slice(0, 120) : r.reason}`);
    const fresh = (qs: Question[]) => qs.filter((q) => !seen.has(q.prompt) && seen.add(q.prompt));
    const got = fresh((r.status === "fulfilled" ? r.value : []).map((q) => ({ ...q, category: kindOf(p) }))).slice(0, p.count);
    fromAI += got.length;
    if (got.length < p.count) {
      const extra = fresh(fallbackQuestions(options.role, profile, options.mode, p.count, p.skill ? [p.skill] : [], [kindOf(p)])).slice(0, p.count - got.length);
      fromBank += extra.length;
      got.push(...extra);
    }
    return got.map((q) => (p.skill ? { ...q, skill: p.skill } : q));
  });
  const questions = groups.flat().map((q, i) => ({ ...q, id: `q${i + 1}` }));
  const asked = parts.reduce((t, p) => t + p.count, 0);
  const missing = asked - questions.length;
  const note = !ai.available
    ? missing
      ? `The offline bank had ${questions.length} of the ${asked} questions you asked for. Add your own AI key for the full set.`
      : ""
    : fromBank || missing
      ? `The AI wrote ${fromAI} of ${asked} questions` +
        (fromBank ? `; ${fromBank} more ${fromBank === 1 ? "comes" : "come"} from the offline bank` : "") +
        (missing ? `; ${missing} could not be filled` : "") +
        "."
      : "";
  return { questions, note, errors, usedAI: fromAI > 0 };
}

async function aiQuestionBatch(
  ai: AI,
  profile: Profile,
  resumeText: string,
  options: SetupOptions,
  count: number,
  part: Part | null,
  avoid: string[] = [],
): Promise<Question[]> {
  const it = isITRole(options.role);
  const typeRule =
    options.mode === "quiz"
      ? "All questions must be type 'mcq' (4 options, exactly one correct, answerIndex 0-3, with explanation), except behavioral ones may be 'mcq' situational judgment."
      : options.mode === "interview"
        ? "All questions must be type 'open' with keyPoints (3-6 items a strong answer includes)."
        : "Mix roughly 50% 'mcq' (4 options, answerIndex, explanation) and 50% 'open' (with keyPoints).";
  const focus = options.focusSkills.length
    ? `FOCUS: the candidate wants to practice ONLY these skills/languages: ${options.focusSkills.join(", ")}. Every technical question must be about one of them, even if the resume never mentions it; spread questions across them evenly and set 'topic' to exactly that skill name. Do NOT ask about any other technology from the resume (use the resume only to judge the candidate's level).`
    : `Cover the skills a ${options.role} needs, starting with the ones on the resume. Skip resume skills that have nothing to do with this role.`;
  const roleRule = it
    ? ""
    : `\nROLE: this is NOT an IT or software job. 'technical' here means job knowledge: the methods, tools, regulations, safety, calculations and day-to-day situations of a ${options.role}. Do not ask about programming, code, software architecture, databases or IT infrastructure, even if the resume mentions them, and never set 'code'. If the resume is from another field, ask what this role needs and use the resume only for level and transferable experience.`;
  const technicalMix = it ? "incl. one scenario/system-design style and, if mcq is allowed, one code snippet in 'code'" : "job knowledge, incl. one realistic on-the-job scenario";
  const kinds = options.kinds;
  const mix =
    kinds.includes("technical") && kinds.includes("behavioral")
      ? `about 70% technical (${technicalMix}) and 30% behavioral`
      : kinds.includes("technical")
        ? `ALL technical (category 'technical'; ${technicalMix}), no behavioral questions`
        : "ALL behavioral (category 'behavioral'), no technical questions";
  const partRule = part
    ? `\nThis is part ${part.index} of ${part.of} of a longer interview written in parallel. Make every question in this part ${part.band} difficulty.` +
      (part.skills.length && kinds.includes("technical") ? ` Lead with these skills first: ${part.skills.slice(0, 4).join(", ")}.` : "") +
      (part.themes.length && kinds.includes("behavioral") ? ` Behavioral questions in this part cover only these themes: ${part.themes.join(", ")}.` : "") +
      " Prefer specific, less common angles over the most typical textbook questions so the parts do not overlap."
    : "";
  const order = part ? "" : " Order easy to hard.";
  const avoidRule = avoid.length
    ? `\nThese questions are already in the interview; write different ones (no rewording of them):\n${avoid
        .slice(0, 40)
        .map((p) => `- ${p.replace(/\s+/g, " ").slice(0, 100)}`)
        .join("\n")}`
    : "";
  const data = await ai.askJson(
    `You are a senior ${it ? "technical interviewer" : "interviewer who hires for the target role"} writing a professional mock interview. Every question must be one a real interviewer would ask for the target role; use the candidate's resume to make it personal, unless a FOCUS list is given: then technical questions cover only the FOCUS skills. Behavioral 'open' questions use STAR framing and their keyPoints are: situation, task, specific action, measurable result, lesson learned. Never invent facts about the candidate.`,
    `Candidate profile: ${JSON.stringify(profile)}\n\nResume excerpt:\n${resumeText.slice(0, 6000)}\n\nTarget role: ${options.role}\nLevel: ${options.level}\nJob description: ${options.jobDescription || "(none)"}\n${focus}${roleRule}${it ? `\n${modernRule(options.focusSkills.length ? options.focusSkills : profile.skills)}` : ""}\n\nWrite exactly ${count} questions: ${mix}.${order} ${typeRule}${partRule}${avoidRule}\nReturn {"questions":[{type,category,topic,difficulty,prompt,code?,options?,answerIndex?,explanation?,keyPoints?}]}`,
    Schema,
    8000,
  );
  // The schema already repaired broken items and dropped unusable ones.
  // With a focus, drop technical questions about other skills (models drift to the resume's main stack);
  // the top-up rounds and the offline bank fill the gap.
  return data
    .flatMap((q) => {
      if (!options.focusSkills.length || q.category !== "technical") return [q];
      const skill = focusSkillOf(q, options.focusSkills);
      return skill ? [{ ...q, topic: skill }] : [];
    })
    .slice(0, count)
    .map((q, i) => ({ ...q, id: `q${i + 1}` }));
}

/** The focus skill a question is about: its topic names it, or its text mentions it. Null if it is about something else. */
function focusSkillOf(q: { topic: string; prompt: string; code?: string }, skills: string[]): string | null {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9#+]/g, "");
  const topic = norm(q.topic);
  const text = `${q.prompt}\n${q.code ?? ""}`.toLowerCase();
  for (const skill of skills) {
    const s = norm(skill);
    if (s && topic && (topic === s || topic.includes(s) || s.includes(topic))) return skill;
    // "AWS (ECS, S3, SQS)" -> "aws"; "Node.js" -> "node.js"
    const word = skill.toLowerCase().split(/[\s(),/]+/).find((w) => w.length >= 2); // one letter ("C", "R") would match too much text
    if (word && new RegExp(`(?<![a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9])`).test(text)) return skill;
  }
  return null;
}

async function aiCoding(ai: AI, profile: Profile, options: SetupOptions, n: number): Promise<Question[]> {
  const langs = options.focusSkills.length ? options.focusSkills.join(", ") : profile.skills.slice(0, 12).join(", ");
  const data = await ai.askJson(
    "You write fair, self-contained coding interview challenges with correct test cases. Double-check every expected value.",
    `Write exactly ${n} coding challenges for a ${options.level} ${options.role}.\nLanguages/skills to practice: ${langs}.\n${modernRule(options.focusSkills.length ? options.focusSkills : profile.skills)}\nRules:\n- Pick the programming language from that list (javascript, typescript, python, java, php, sql, etc.). If JavaScript or a JS framework (React, Node.js, Next.js) is listed, prefer "javascript" for at least one challenge, because JavaScript tests run in the browser.\n- Difficulty for ${options.level}: junior = easy, mid = easy/medium, senior = medium/hard.\n- Each challenge is ONE pure, deterministic function named functionName: no network/fetch, no files, no DOM, no timers, no randomness, no current date, no imports. Async/fetch tasks are NOT allowed; test pure logic instead.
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
  const count = Math.min(Math.max(options.count || 10, 3), MAX_QUESTIONS);
  const asked: QuestionKind[] = options.kinds?.length ? options.kinds : ["technical", "behavioral", "coding"];
  // Coding challenges are only for IT roles; the setup screen disables them too.
  const allowed = isITRole(options.role) ? asked : asked.filter((k) => k !== "coding");
  const kinds: QuestionKind[] = allowed.length ? allowed : ["technical", "behavioral"];
  options.kinds = kinds;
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
  let note = "";

  // Per-skill mode: a count for each skill. Its own path, with offline top-up per skill.
  const plan = wantsQuestions ? skillPlan(options) : null;
  if (plan) {
    const [per, c] = await Promise.allSettled([
      perSkillQuestions(ai, profile, resumeText, options, plan),
      codingCount && ai.available ? aiCoding(ai, profile, options, codingCount) : Promise.resolve(null),
    ]);
    const done = per.status === "fulfilled" ? per.value : null;
    if (done) done.errors.forEach((e) => fail("Questions", e));
    else if (per.status === "rejected") fail("Questions", per.reason);
    if (!ai.available) reasons.push("No AI key. Add your own key in AI settings for tailored questions.");
    const aiCoded = c.status === "fulfilled" && c.value?.length ? c.value : null;
    if (codingCount && ai.available && !aiCoded) fail("Coding challenges", c.status === "rejected" ? c.reason : "none returned");
    return respond(
      done?.questions ?? fallbackQuestions(options.role, profile, options.mode, count, options.focusSkills, options.kinds),
      codingCount ? (aiCoded ?? fallbackCoding(options.focusSkills, codingCount)) : [],
      !done?.usedAI || (codingCount > 0 && !aiCoded),
      reasons,
      done?.note ?? "",
      ai.problem,
    );
  }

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
  // A large set can come back short if a batch failed: top it up from the offline bank.
  if (questions && wantsQuestions && questions.length < count) {
    const have = new Set(questions.map((q) => q.prompt));
    const extra = fallbackQuestions(options.role, profile, options.mode, count - questions.length, options.focusSkills, options.kinds).filter((q) => !have.has(q.prompt));
    note = `The AI wrote ${questions.length} of ${count} questions${extra.length ? `; ${extra.length} more ${extra.length === 1 ? "comes" : "come"} from the offline bank` : ""}.`;
    questions = [...questions, ...extra].map((q, i) => ({ ...q, id: `q${i + 1}` }));
  }
  questions ??= fallbackQuestions(options.role, profile, options.mode, count, options.focusSkills, options.kinds);
  coding ??= fallbackCoding(options.focusSkills, codingCount);
  return respond(questions, coding, usedFallback, reasons, note, ai.problem);
}

function respond(questions: Question[], coding: Question[], usedFallback: boolean, reasons: string[], note: string, aiError: AIProblem | null) {
  // Coding challenges go after the warm-up questions, before behavioral ones.
  const tech = questions.filter((q) => q.category === "technical");
  const beh = questions.filter((q) => q.category === "behavioral");
  return NextResponse.json({
    questions: [...tech, ...coding, ...beh],
    source: usedFallback ? "fallback" : "ai",
    reason: reasons.join(" "),
    note,
    // What went wrong with the user's key (quota used up, rate limited, ...), even if the offline bank covered for it.
    aiError,
  });
}
