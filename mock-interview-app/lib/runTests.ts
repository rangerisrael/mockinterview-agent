import type { TestCase, TestResult } from "./types";

/** Languages whose tests can run in the browser. */
export const isRunnable = (language?: string) => /^(javascript|js)$/i.test(language ?? "");

// Runs inside a Web Worker: no DOM, no access to the page, killed on timeout.
const WORKER_SRC = `
const canon = (v) => JSON.stringify(v, (k, x) =>
  x && typeof x === "object" && !Array.isArray(x)
    ? Object.keys(x).sort().reduce((o, key) => ((o[key] = x[key]), o), {})
    : x === undefined ? "__undefined__" : x);
self.onmessage = async (e) => {
  const { code, fn, tests } = e.data;
  let f;
  try {
    f = new Function(code + "\\n;return typeof " + fn + " === 'function' ? " + fn + " : undefined;")();
  } catch (err) {
    self.postMessage({ error: "Code does not compile: " + (err && err.message) });
    return;
  }
  if (typeof f !== "function") {
    self.postMessage({ error: "Function '" + fn + "' was not found. Keep the function name from the starter code." });
    return;
  }
  const results = [];
  for (const t of tests) {
    try {
      // Await so async solutions (returning a Promise) are supported.
      const got = await f(...structuredClone(t.args));
      results.push({ pass: canon(got) === canon(t.expected), got: canon(got) });
    } catch (err) {
      results.push({ pass: false, error: String(err && err.message || err) });
    }
  }
  self.postMessage({ results });
};
`;

export interface RunOutcome {
  results: TestResult[];
  error?: string;
}

export function runTests(code: string, functionName: string, tests: TestCase[], timeoutMs = 3000): Promise<RunOutcome> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(new Blob([WORKER_SRC], { type: "text/javascript" }));
    const worker = new Worker(url);
    const done = (out: RunOutcome) => {
      clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      resolve(out);
    };
    const timer = setTimeout(
      () => done({ results: [], error: `Stopped after ${timeoutMs / 1000}s. Check for an infinite loop.` }),
      timeoutMs,
    );
    worker.onmessage = (e: MessageEvent<{ results?: TestResult[]; error?: string }>) =>
      done({ results: e.data.results ?? [], error: e.data.error });
    worker.onerror = (e) => done({ results: [], error: e.message || "Runtime error" });
    worker.postMessage({ code, fn: functionName, tests });
  });
}
