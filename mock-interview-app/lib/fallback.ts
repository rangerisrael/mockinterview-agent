import { jobSkillQuestions, ROLE_BEHAVIORAL, roleQuestions } from "./roleBank";
import { isITRole } from "./roles";
import type { Background, Evaluation, Profile, Question, QuestionKind } from "./types";

/** Skill dictionary used for heuristic parsing and offline question selection. */
const SKILLS = [
  "JavaScript", "TypeScript", "React", "Next.js", "Node.js", "Express", "NestJS", "PostgreSQL",
  "MySQL", "MongoDB", "Docker", "AWS", "GraphQL", "Redux", "Laravel", "PHP", "Python", "Angular",
  "Flutter", "NGINX", "Git", "Jest", "Firebase", "Supabase", "Vue", "Java", "C#", "Kubernetes",
];

export function heuristicProfile(text: string): Profile {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lower = text.toLowerCase();
  const skills = SKILLS.filter((s) =>
    new RegExp(`(?<![a-z0-9])${s.toLowerCase().replace(/[.+#]/g, "\\$&")}(?![a-z0-9])`).test(lower),
  );
  const years = text.match(/(\d+)\+?\s*years/i);
  return {
    name: lines[0] ?? "Candidate",
    headline: lines[1] ?? "",
    yearsExperience: years ? Number(years[1]) : null,
    skills,
    roles: [],
    summary: lines.filter((l) => l.length > 60).slice(0, 2).join(" ").slice(0, 300),
  };
}

type Bank = Omit<Question, "id" | "category">;
const T = (b: Bank): Bank => b;

const TECH: Record<string, Bank[]> = {
  JavaScript: [
    T({ type: "mcq", topic: "JavaScript", difficulty: "medium", prompt: "What does `console.log(typeof null, typeof undefined)` print?", options: ["object undefined", "null undefined", "object object", "undefined undefined"], answerIndex: 0, explanation: "typeof null is the historical quirk 'object'; typeof undefined is 'undefined'." }),
    T({ type: "open", topic: "JavaScript", difficulty: "medium", prompt: "Explain the event loop. How do microtasks (promises) differ from macrotasks (setTimeout)?", keyPoints: ["call stack", "task queue", "microtask queue runs before next macrotask", "non-blocking I/O"] }),
  ],
  TypeScript: [
    T({ type: "open", topic: "TypeScript", difficulty: "medium", prompt: "When would you use `unknown` instead of `any`, and what are generics for?", keyPoints: ["unknown requires narrowing", "any disables checking", "generics preserve type relationships", "reusable typed code"] }),
  ],
  React: [
    T({ type: "mcq", topic: "React", difficulty: "medium", prompt: "Which causes a React component to re-render?", options: ["Mutating a state object directly", "Calling setState with a new value", "Changing a local variable", "Reading a ref"], answerIndex: 1, explanation: "State updates via the setter schedule a re-render; direct mutation and local variables do not." }),
    T({ type: "open", topic: "React", difficulty: "hard", prompt: "A list page feels slow after adding filters. How do you find and fix the performance problem in React?", keyPoints: ["React Profiler", "avoid unnecessary re-renders", "memoization (memo/useMemo/useCallback)", "keys", "virtualization or pagination"] }),
  ],
  "Next.js": [
    T({ type: "open", topic: "Next.js", difficulty: "medium", prompt: "Compare server components, client components, SSR and static generation. How do you choose?", keyPoints: ["server components ship no JS", "client components for interactivity", "static for cacheable content", "SSR for per-request data"] }),
  ],
  "Node.js": [
    T({ type: "open", topic: "Node.js", difficulty: "medium", prompt: "How would you design authentication and input validation for an Express/NestJS REST API?", keyPoints: ["JWT or sessions", "password hashing", "validation (zod/DTO)", "rate limiting", "error handling middleware"] }),
  ],
  PostgreSQL: [
    T({ type: "mcq", topic: "SQL", difficulty: "medium", prompt: "A query filtering on `WHERE email = ?` is slow on a large table. What is the best first step?", options: ["Add an index on email", "Add more columns", "Use SELECT *", "Restart the database"], answerIndex: 0, explanation: "An index on the filtered column avoids a full table scan; confirm with EXPLAIN." }),
    T({ type: "open", topic: "SQL", difficulty: "hard", prompt: "You must change a production table schema with no downtime. Describe your approach.", keyPoints: ["backward-compatible migration", "add nullable column first", "backfill in batches", "deploy code then drop old", "backup/rollback plan"] }),
  ],
  Docker: [
    T({ type: "open", topic: "Docker / DevOps", difficulty: "medium", prompt: "Walk through how you deploy a Node app with Docker, NGINX and CI/CD to production with minimal downtime.", keyPoints: ["Dockerfile/multi-stage", "CI build and test", "reverse proxy and SSL", "health checks", "rolling or blue-green deploy", "rollback"] }),
  ],
  AWS: [
    T({ type: "mcq", topic: "AWS", difficulty: "easy", prompt: "Which AWS service is object storage commonly used for static assets and uploads?", options: ["S3", "RDS", "SQS", "Route 53"], answerIndex: 0, explanation: "Amazon S3 is object storage." }),
  ],
  Git: [
    T({ type: "mcq", topic: "Git", difficulty: "easy", prompt: "Which command safely undoes a pushed commit without rewriting history?", options: ["git revert", "git reset --hard", "git push --force", "git clean"], answerIndex: 0, explanation: "revert creates a new commit that reverses the change." }),
  ],
  Rust: [
    T({ type: "mcq", topic: "Rust", difficulty: "medium", prompt: "Which statement about Rust borrowing is true?", options: ["You can have many `&mut` references to a value at once", "You can have either one `&mut` reference or any number of `&` references at a time", "Borrowing copies the value", "References may outlive the value they point to"], answerIndex: 1, explanation: "The borrow checker allows one mutable reference or any number of shared references, never both, and references cannot outlive their owner." }),
    T({ type: "open", topic: "Rust", difficulty: "medium", prompt: "Explain ownership, moves and borrowing in Rust. How do they prevent memory bugs without a garbage collector?", keyPoints: ["each value has one owner", "move transfers ownership", "drop when owner goes out of scope", "shared vs mutable borrows", "lifetimes checked at compile time"] }),
    T({ type: "open", topic: "Rust", difficulty: "medium", prompt: "How do you handle errors in Rust? Compare `Result`, `Option`, the `?` operator and `panic!`.", keyPoints: ["Result for recoverable errors", "Option for absence", "? propagates errors", "panic for unrecoverable bugs", "custom error types (thiserror/anyhow)"] }),
    T({ type: "open", topic: "Rust", difficulty: "hard", prompt: "How do you share state safely between threads or async tasks in Rust?", keyPoints: ["Send and Sync", "Arc for shared ownership", "Mutex/RwLock", "channels", "avoid holding locks across .await"] }),
  ],
  Jest: [
    T({ type: "open", topic: "Testing", difficulty: "medium", prompt: "How do you decide what to unit test versus integration test, and how do you avoid flaky tests?", keyPoints: ["test pyramid", "mock external services", "deterministic data", "avoid timing dependence"] }),
  ],
};

/** Skill-specific questions for a skill the bank has no entries for (e.g. one the user typed in). */
const skillQuestions = (skill: string): Bank[] => [
  T({ type: "open", topic: skill, difficulty: "easy", prompt: `What problems is ${skill} best suited for, and when would you choose something else?`, keyPoints: ["core strengths", "typical use cases", "limitations", "alternatives and trade-offs"] }),
  T({ type: "open", topic: skill, difficulty: "medium", prompt: `Describe a project where you used ${skill}. What design decisions and trade-offs did you make?`, keyPoints: ["context and goal", "key design decisions", "trade-offs", "measurable result"] }),
  T({ type: "open", topic: skill, difficulty: "medium", prompt: `How do you handle errors and edge cases when working with ${skill}? Give a concrete example.`, keyPoints: ["idiomatic error handling", "validation of inputs", "logging/observability", "concrete example"] }),
  T({ type: "open", topic: skill, difficulty: "hard", prompt: `How do you test, debug and find performance problems in a ${skill} codebase?`, keyPoints: ["testing tools and strategy", "debugging approach", "profiling/measuring", "fixing and verifying"] }),
];

const GENERIC_TECH: Bank[] = [
  T({ type: "open", topic: "Problem solving", difficulty: "medium", prompt: "Production is suddenly slow. Walk me through how you diagnose it end to end.", keyPoints: ["check monitoring/logs", "isolate frontend vs backend vs database", "recent deploys", "reproduce", "fix and add alert"] }),
  T({ type: "open", topic: "Code quality", difficulty: "easy", prompt: "What do you look for when reviewing a teammate's pull request?", keyPoints: ["correctness", "readability", "tests", "security", "constructive tone"] }),
  T({ type: "open", topic: "System design", difficulty: "hard", prompt: "Design a URL shortener. Cover data model, API, scaling and failure handling.", keyPoints: ["unique id generation", "database choice", "caching", "redirect latency", "rate limiting"] }),
];

const BEHAVIORAL: Bank[] = [
  T({ type: "open", topic: "Ownership", difficulty: "medium", prompt: "Tell me about a time you fixed a critical production issue under pressure.", keyPoints: ["situation", "task", "specific action", "measurable result", "lesson learned"] }),
  T({ type: "open", topic: "Leadership", difficulty: "medium", prompt: "Describe a time you mentored a teammate. What did you do and what changed?", keyPoints: ["situation", "task", "specific action", "measurable result", "lesson learned"] }),
  T({ type: "open", topic: "Conflict", difficulty: "medium", prompt: "Tell me about a disagreement with a teammate over a technical decision. How was it resolved?", keyPoints: ["situation", "task", "specific action", "measurable result", "lesson learned"] }),
  T({ type: "open", topic: "Failure", difficulty: "medium", prompt: "Tell me about a mistake you made at work and what you learned.", keyPoints: ["situation", "task", "specific action", "measurable result", "lesson learned"] }),
  T({ type: "open", topic: "Deadlines", difficulty: "easy", prompt: "Describe a time you had a tight deadline and had to prioritize. What did you cut or keep?", keyPoints: ["situation", "task", "specific action", "measurable result", "lesson learned"] }),
  T({ type: "mcq", topic: "Teamwork", difficulty: "easy", prompt: "A teammate's PR has a serious bug but the release is today. What is the best response?", options: ["Merge it and fix later", "Raise it with them privately and constructively, agree on a fix or a safe scope cut", "Rewrite their code without telling them", "Complain to the manager first"], answerIndex: 1, explanation: "Direct, respectful communication that protects quality and the deadline is the strongest response." }),
];

function shuffle<T>(a: T[]): T[] {
  return [...a].sort(() => Math.random() - 0.5);
}

/** Offline questions for a role: the skill bank for IT roles, the job bank (lib/roleBank.ts) for others. */
export function fallbackQuestions(
  role: string,
  profile: Profile,
  mode: "interview" | "quiz" | "both",
  count: number,
  focus: string[] = [],
  kinds: QuestionKind[] = ["technical", "behavioral"],
): Question[] {
  const it = isITRole(role);
  const tech: Bank[] = [];
  // Outside IT, resume skills the user didn't choose are ignored: this bank only knows software skills.
  const skills = focus.length ? focus : it ? profile.skills : [];
  const norm = (x: string) => x.toLowerCase().replace(/[^a-z0-9#+]/g, "");
  for (const s of skills) {
    const key = Object.keys(TECH).find((k) => norm(k) === norm(s) || (norm(s) === "sql" && k === "PostgreSQL"));
    if (key) tech.push(...TECH[key]);
    // A focus skill the bank doesn't know (e.g. typed in by the user) still gets questions about it.
    else if (focus.length) tech.push(...(it ? skillQuestions(s) : jobSkillQuestions(s)));
  }
  // With a focus, only pad with generic questions when the bank has too few.
  if (!focus.length || tech.length < count) tech.push(...(it ? GENERIC_TECH : roleQuestions(role)));
  const pickType = (b: Bank) => (mode === "both" ? true : mode === "quiz" ? b.type === "mcq" : b.type === "open");
  // roleQuestions is already shuffled, with the best matches first.
  const techPool = it ? shuffle(tech.filter(pickType)) : tech.filter(pickType);
  const behPool = shuffle((it ? BEHAVIORAL : ROLE_BEHAVIORAL).filter(pickType));
  const wantTech = kinds.includes("technical");
  const wantBeh = kinds.includes("behavioral");
  if (!wantTech && !wantBeh) return [];
  const nBeh = !wantBeh ? 0 : !wantTech ? count : Math.max(1, Math.round(count * 0.3));
  const picked = [
    ...techPool.slice(0, count - nBeh).map((q) => ({ ...q, category: "technical" as const })),
    ...behPool.slice(0, nBeh).map((q) => ({ ...q, category: "behavioral" as const })),
  ];
  return picked.map((q, i) => ({ ...q, id: `q${i + 1}` }));
}

const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const pick = <T,>(items: T[], seed: string) => items[[...seed].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % items.length];

/**
 * Offline sample answer, phrased the way a candidate would say it out loud rather than as a list.
 * Technical: the key points woven into spoken sentences, ending with a prompt to add a real example.
 * Behavioral: a STAR story with [blanks] to fill in, using the candidate's latest role when known.
 */
export function sampleAnswer(q: Question, bg?: Background): string {
  const points = (q.keyPoints ?? []).map((p) => lower(p.replace(/[.;]+$/, "").trim())).filter(Boolean);
  if (q.category === "behavioral") {
    const title = bg?.recentRole?.title?.trim();
    const where =
      bg?.recentRole?.company && title
        ? `At ${bg.recentRole.company}, where I work as ${/^[aeiou]/i.test(title) ? "an" : "a"} ${title}`
        : "In my last role, as [your job title]";
    return [
      `${where}, we had [the situation: what was happening and why it mattered]. My part was [your task: what you were responsible for].`,
      `First I [the first concrete thing you did], then I [the next step], and I kept [the people involved] updated along the way, so nobody was surprised.`,
      `In the end, [the result, with a number if you can: e.g. we shipped two days early, or errors dropped by 80%].`,
      `What I took from it is [the lesson], and since then I [what you do differently now].`,
    ].join("\n\n");
  }
  if (!points.length) return "";
  const opener = pick(["Sure. The way I think about it is this.", "Good question. I'd break it into a few parts.", "Let me walk you through how I'd approach it."], q.prompt);
  const [first, ...rest] = points;
  const middle = rest.slice(0, -1);
  const last = rest.at(-1);
  const body = [
    `${opener} I'd start with ${first}.`,
    middle.length ? `From there I'd get into ${middle.join(", then ")}.` : "",
    last ? `And I'd finish with ${last}, because that's usually where the real-world trade-offs show up.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  const skill = bg?.skills.find((s) => s.toLowerCase() === q.topic.toLowerCase()) ?? q.topic;
  return `${body}\n\nTo make it concrete, I'd add a short example from my own work with ${skill}: [a project where this came up], what I did, and what changed because of it.`;
}

export function fallbackEvaluate(q: Question, answer: string, bg?: Background): Evaluation {
  const text = answer.toLowerCase();
  const points = q.keyPoints ?? [];
  const stars: Record<string, string[]> = {
    situation: ["when", "at ", "project", "team"],
    task: ["responsible", "goal", "needed", "my role"],
    "specific action": [" i ", "i built", "i led", "i fixed", "i decided", "implemented"],
    "measurable result": ["%", "reduced", "increased", "improved", "result", "saved"],
    "lesson learned": ["learned", "lesson", "next time", "since then"],
  };
  const hit = points.filter((p) => {
    const probes = stars[p] ?? p.toLowerCase().split(/[\s/()]+/).filter((w) => w.length > 4);
    return probes.some((w) => text.includes(w));
  });
  const coverage = points.length ? hit.length / points.length : 0.5;
  const lengthBonus = answer.trim().split(/\s+/).length >= 40 ? 0.1 : 0;
  const score = answer.trim() ? Math.min(5, Math.round((coverage + lengthBonus) * 5 * 10) / 10) : 0;
  const skipped = !answer.trim();
  return {
    score,
    feedback: skipped
      ? "Skipped. Here is one way you could answer it."
      : "Offline scoring based on key-point coverage. Add your own AI key in AI settings for detailed feedback.",
    strengths: hit.map((p) => `Covered: ${p}`),
    improvements: points.filter((p) => !hit.includes(p)).map((p) => `${skipped ? "Cover" : "Address"}: ${p}`),
    modelAnswer: sampleAnswer(q, bg),
    answerKind: "sample",
  };
}

/* ---------- Coding challenges (offline bank) ---------- */

type CodingBank = Omit<Question, "id" | "category" | "type">;

const CODING_JS: CodingBank[] = [
  {
    topic: "Arrays / hash maps", difficulty: "easy", language: "javascript", functionName: "twoSum",
    prompt: "Write `twoSum(nums, target)` that returns the indices of the two numbers that add up to `target`. Assume exactly one solution. Example: twoSum([2,7,11,15], 9) → [0,1].",
    starterCode: "function twoSum(nums, target) {\n  // your code here\n}\n",
    tests: [
      { args: [[2, 7, 11, 15], 9], expected: [0, 1] },
      { args: [[3, 2, 4], 6], expected: [1, 2] },
      { args: [[3, 3], 6], expected: [0, 1] },
    ],
    keyPoints: ["single pass with a hash map", "O(n) time", "store index by value", "check complement before inserting"],
  },
  {
    topic: "Stacks", difficulty: "medium", language: "javascript", functionName: "isValid",
    prompt: "Write `isValid(s)` that returns true if every bracket in `s` ( (), [], {} ) is closed in the correct order. Example: isValid(\"([]{})\") → true, isValid(\"(]\") → false.",
    starterCode: "function isValid(s) {\n  // your code here\n}\n",
    tests: [
      { args: ["()"], expected: true },
      { args: ["([]{})"], expected: true },
      { args: ["(]"], expected: false },
      { args: ["(("], expected: false },
      { args: [""], expected: true },
    ],
    keyPoints: ["use a stack", "map closing to opening bracket", "stack empty at the end", "O(n) time"],
  },
  {
    topic: "Recursion", difficulty: "medium", language: "javascript", functionName: "flatten",
    prompt: "Write `flatten(arr)` that deeply flattens nested arrays without using `Array.prototype.flat`. Example: flatten([1,[2,[3,[4]]]]) → [1,2,3,4].",
    starterCode: "function flatten(arr) {\n  // your code here\n}\n",
    tests: [
      { args: [[1, [2, [3, [4]]]]], expected: [1, 2, 3, 4] },
      { args: [[]], expected: [] },
      { args: [[[1, 2], 3, [[4], 5]]], expected: [1, 2, 3, 4, 5] },
    ],
    keyPoints: ["recursion or explicit stack", "Array.isArray check", "preserve order", "handle empty arrays"],
  },
  {
    topic: "Strings", difficulty: "easy", language: "javascript", functionName: "isPalindrome",
    prompt: "Write `isPalindrome(s)` that ignores case and non-alphanumeric characters. Example: isPalindrome(\"A man, a plan, a canal: Panama\") → true.",
    starterCode: "function isPalindrome(s) {\n  // your code here\n}\n",
    tests: [
      { args: ["A man, a plan, a canal: Panama"], expected: true },
      { args: ["race a car"], expected: false },
      { args: [" "], expected: true },
    ],
    keyPoints: ["normalize case", "strip non-alphanumerics", "two pointers", "O(n) time, O(1) extra space possible"],
  },
  {
    topic: "Objects", difficulty: "medium", language: "javascript", functionName: "groupBy",
    prompt: "Write `groupBy(items, key)` that groups an array of objects by the value of `key`. Example: groupBy([{t:'a'},{t:'b'},{t:'a'}], 't') → { a: [{t:'a'},{t:'a'}], b: [{t:'b'}] }.",
    starterCode: "function groupBy(items, key) {\n  // your code here\n}\n",
    tests: [
      { args: [[{ t: "a" }, { t: "b" }, { t: "a" }], "t"], expected: { a: [{ t: "a" }, { t: "a" }], b: [{ t: "b" }] } },
      { args: [[], "t"], expected: {} },
    ],
    keyPoints: ["reduce or loop", "initialize missing groups", "do not mutate input", "O(n) time"],
  },
];

const CODING_PY: CodingBank[] = [
  {
    topic: "Arrays / hash maps", difficulty: "easy", language: "python", functionName: "two_sum",
    prompt: "Write `two_sum(nums, target)` returning the indices of the two numbers that add up to `target`. Example: two_sum([2,7,11,15], 9) → [0, 1].",
    starterCode: "def two_sum(nums, target):\n    # your code here\n    pass\n",
    tests: [{ args: [[2, 7, 11, 15], 9], expected: [0, 1] }, { args: [[3, 2, 4], 6], expected: [1, 2] }],
    keyPoints: ["dict of value to index", "single pass", "O(n) time"],
  },
  {
    topic: "Strings", difficulty: "easy", language: "python", functionName: "is_anagram",
    prompt: "Write `is_anagram(a, b)` that returns True if `b` is an anagram of `a`. Example: is_anagram('listen', 'silent') → True.",
    starterCode: "def is_anagram(a, b):\n    # your code here\n    pass\n",
    tests: [{ args: ["listen", "silent"], expected: true }, { args: ["rat", "car"], expected: false }],
    keyPoints: ["Counter or sorted comparison", "length check first", "O(n) with Counter"],
  },
];

/** Picks offline coding challenges, preferring the focus languages. */
export function fallbackCoding(focus: string[], n: number): Question[] {
  if (n <= 0) return [];
  const wantsPython = focus.some((f) => /python/i.test(f)) && !focus.some((f) => /javascript|typescript|node|react/i.test(f));
  const pool = shuffle(wantsPython ? CODING_PY : [...CODING_JS, ...(focus.some((f) => /python/i.test(f)) ? CODING_PY : [])]);
  return pool.slice(0, n).map((c, i) => ({ ...c, type: "coding" as const, category: "technical" as const, id: `c${i + 1}` }));
}

/** Coding score from test results when available, otherwise key-point coverage. */
export function fallbackEvaluateCoding(q: Question, code: string, tests?: { passed: number; total: number }): Evaluation {
  if (tests && tests.total > 0) {
    const score = Math.round((tests.passed / tests.total) * 50) / 10;
    return {
      score,
      feedback: `${tests.passed} of ${tests.total} tests passed. Offline scoring is based on tests only; configure an API key for a code review.`,
      strengths: tests.passed ? [`Passed ${tests.passed} test${tests.passed > 1 ? "s" : ""}`] : [],
      improvements: tests.passed < tests.total ? ["Run the tests, check the failing cases and edge cases"] : [],
      modelAnswer: q.keyPoints?.length ? `A strong solution: ${q.keyPoints.join("; ")}.` : "",
    };
  }
  return fallbackEvaluate(q, code);
}
