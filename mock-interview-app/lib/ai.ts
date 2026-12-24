import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { classifyAIError, type AIErrorKind, type AIProblem } from "./aiErrors";

/**
 * AI providers. Only the user's own key is used: entered in the app's AI settings and sent with
 * each request in x-ai-* headers. Server/env keys are deliberately NOT used, so nobody can run on
 * the app owner's key. Without a user key, routes fall back to the offline question bank.
 *
 * Gemini, Groq, xAI and OpenAI share one OpenAI-compatible client. If no model is given, a
 * suitable one is picked from the provider's /models list (cached per provider).
 */
export type ProviderId = "anthropic" | "openai" | "gemini" | "groq" | "xai";

interface ProviderDef {
  id: ProviderId;
  name: string;
  baseUrl?: string; // OpenAI-compatible providers
  defaultModel?: string;
  pickModel?: (ids: string[]) => string | undefined;
}

const versionOf = (id: string) => Number(id.match(/(\d+(?:\.\d+)?)/)?.[1] ?? 0);

export const PROVIDERS: ProviderDef[] = [
  { id: "anthropic", name: "Claude", defaultModel: "claude-sonnet-5-5" },
  { id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", defaultModel: "gpt-4o-mini" },
  {
    id: "gemini",
    name: "Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    // Newest stable "flash" text model; avoid lite, preview, image, audio and embedding variants.
    pickModel: (ids) => {
      const text = ids.filter((id) => /gemini/.test(id) && /flash/.test(id) && !/lite|image|tts|audio|live|embed|vision|exp|thinking/.test(id));
      const stable = text.filter((id) => !/preview/.test(id));
      const pool = stable.length ? stable : text;
      return [...pool].sort((a, b) => versionOf(b) - versionOf(a) || a.length - b.length)[0];
    },
  },
  {
    id: "groq",
    name: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    pickModel: (ids) =>
      ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "openai/gpt-oss-20b", "llama-3.1-8b-instant"].find((m) => ids.includes(m)) ??
      ids.find((id) => !/whisper|guard|tts|playai|distil|embed/.test(id)),
  },
  {
    id: "xai",
    name: "xAI Grok",
    baseUrl: "https://api.x.ai/v1",
    pickModel: (ids) => {
      const grok = ids.filter((id) => /grok/.test(id) && !/image|vision|imagine/.test(id));
      return grok.find((id) => /mini|fast/.test(id)) ?? grok[0];
    },
  },
];

export interface Candidate {
  def: ProviderDef;
  key: string;
  model?: string;
}

/** Reads and validates a user-supplied key from request headers. Never logged or stored. */
export function userCandidate(req: Request): Candidate | null {
  const id = req.headers.get("x-ai-provider")?.trim() as ProviderId | undefined;
  const key = req.headers.get("x-ai-key")?.trim();
  const model = req.headers.get("x-ai-model")?.trim();
  const def = PROVIDERS.find((p) => p.id === id);
  if (!def || !key || key.length > 400 || /\s/.test(key)) return null;
  return { def, key, model: model && /^[\w.\-/:]{1,100}$/.test(model) ? model : undefined };
}

/** A provider failure sorted into a kind the user can act on (see lib/aiErrors). */
export class AIError extends Error {
  constructor(
    readonly kind: AIErrorKind,
    message: string,
    readonly retryAfter?: number,
  ) {
    super(message);
  }
}

/** Builds an AIError from a failed HTTP response, reading the provider's error text. */
export async function errorFrom(res: Response, what: string): Promise<AIError> {
  const body = (await res.text().catch(() => "")).slice(0, 600);
  const { kind, retryAfter } = classifyAIError(res.status, body, res.headers.get("retry-after"));
  const reason = body.match(/"message"\s*:\s*"([^"]{1,160})/)?.[1] ?? "";
  return new AIError(kind, `${what} failed (${res.status})${reason ? `: ${reason}` : ""}`, retryAfter);
}

/** fetch with a hard time limit, so a stuck provider can't hang the request. */
export async function fetchWithin(ms: number, url: string, init: RequestInit = {}): Promise<Response> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) throw new AIError("timeout", `no answer within ${Math.round(ms / 1000)}s`);
    throw new AIError("unavailable", `could not reach the provider (${e instanceof Error ? e.message.slice(0, 80) : "network error"})`);
  }
}

async function callAnthropic(c: Candidate, system: string, user: string, maxTokens: number, timeoutMs: number): Promise<string> {
  try {
    // Retries are handled by aiFor, so the SDK's own are off.
    const res = await new Anthropic({ apiKey: c.key, timeout: timeoutMs, maxRetries: 0 }).messages.create({
      model: c.model || c.def.defaultModel!,
      max_tokens: maxTokens,
      system,
      messages: [{ role: "user", content: user }],
    });
    return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
  } catch (e) {
    const err = e as { status?: number; message?: string; name?: string; headers?: Headers | Record<string, string> };
    if (/timeout/i.test(err.name ?? "") || /timed out/i.test(err.message ?? "")) throw new AIError("timeout", `no answer within ${Math.round(timeoutMs / 1000)}s`);
    const retryHeader = err.headers instanceof Headers ? err.headers.get("retry-after") : err.headers?.["retry-after"];
    const { kind, retryAfter } = classifyAIError(err.status, err.message ?? "", retryHeader);
    throw new AIError(kind, `request failed${err.status ? ` (${err.status})` : ""}: ${(err.message ?? "").slice(0, 160)}`, retryAfter);
  }
}

/** Chat-capable models for each provider (drops embeddings, audio, image, moderation, etc.). */
const CHAT_FILTER: Record<ProviderId, (id: string) => boolean> = {
  anthropic: (id) => /claude/.test(id),
  openai: (id) => /^(gpt-|o\d|chatgpt)/.test(id) && !/audio|realtime|image|tts|transcribe|search|instruct|embedding/.test(id),
  gemini: (id) => /gemini/.test(id) && !/embed|image|tts|audio|live|aqa/.test(id),
  groq: (id) => !/whisper|guard|tts|playai|distil|embed|prompt-guard/.test(id),
  xai: (id) => /grok/.test(id) && !/image|imagine|vision/.test(id),
};

/** Lists the models the user's key can use (newest-looking first). */
async function listModels(c: Candidate): Promise<string[]> {
  const res =
    c.def.id === "anthropic"
      ? await fetchWithin(15_000, "https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": c.key, "anthropic-version": "2023-06-01" } })
      : await fetchWithin(15_000, `${c.def.baseUrl}/models`, { headers: { Authorization: `Bearer ${c.key}` } });
  if (!res.ok) {
    const err = await errorFrom(res, "listing models");
    // Gemini and xAI answer a bad key with a plain 400.
    throw res.status === 400 && err.kind === "failed" ? new AIError("invalid_key", err.message) : err;
  }
  const data = (await res.json()) as { data?: { id: string }[] };
  const ids = (data.data ?? []).map((m) => m.id.replace(/^models\//, "")).filter(CHAT_FILTER[c.def.id]);
  return [...new Set(ids)].sort((a, b) => versionOf(b) - versionOf(a) || a.localeCompare(b));
}

const modelCache = new Map<ProviderId, Promise<string>>();

/** Model: explicit, then provider default, then discovery via GET /models (cached per provider). */
function resolveModel(c: Candidate): Promise<string> {
  if (c.model) return Promise.resolve(c.model);
  if (c.def.defaultModel) return Promise.resolve(c.def.defaultModel);
  let cached = modelCache.get(c.def.id);
  if (!cached) {
    cached = (async () => {
      const model = c.def.pickModel?.(await listModels(c));
      if (!model) throw new AIError("model", "no suitable model found; enter a model name");
      return model;
    })();
    cached.catch(() => modelCache.delete(c.def.id)); // retry discovery next time
    modelCache.set(c.def.id, cached);
  }
  return cached;
}

async function callOpenAICompat(c: Candidate, system: string, user: string, maxTokens: number, timeoutMs: number): Promise<{ text: string; model: string }> {
  const model = await resolveModel(c);
  const send = (jsonMode: boolean) =>
    fetchWithin(timeoutMs, `${c.def.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.key}` },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
    });
  let res = await send(true);
  if (res.status === 400) {
    // Some models reject JSON mode; retry once without it (the prompt still asks for JSON).
    // A 400 can also be a bad key (Gemini, xAI): don't retry that.
    const err = await errorFrom(res, `model ${model}`);
    if (err.kind !== "failed") throw err;
    res = await send(false);
  }
  if (!res.ok) throw await errorFrom(res, `model ${model}`);
  const data = await res.json();
  return { text: data.choices?.[0]?.message?.content ?? "", model };
}

function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("Model returned no JSON");
  return schema.parse(JSON.parse(text.slice(start, end + 1)));
}

export interface AI {
  /** True when the request carries the user's own key. */
  available: boolean;
  /** Asks the model for JSON matching `schema`. Throws (often an AIError) if it can't. */
  askJson<T>(system: string, user: string, schema: z.ZodType<T>, maxTokens?: number): Promise<T>;
  /**
   * The most serious provider problem seen during this request (key rejected, quota used up,
   * rate limited, ...), for the browser to explain. Null if every call worked.
   */
  readonly problem: AIProblem | null;
  /** Sends a tiny request with the user's key; reports the model used and the models available. */
  test(): Promise<{ provider: string; model: string; models: string[] }>;
}

/** Longest single provider call. */
const CALL_TIMEOUT_MS = 60_000;
/** Longest wait for a rate limit to clear before retrying; longer limits are reported instead. */
const MAX_RATE_WAIT_S = 20;
/** Problems that will fail every later call in the same request too, so later calls stop at once. */
const FATAL: AIErrorKind[] = ["invalid_key", "quota", "model", "rate_limit", "unavailable"];
/** Which problem to report when several happen: the one the user most needs to act on. */
const SEVERITY: AIErrorKind[] = ["invalid_key", "quota", "model", "rate_limit", "unavailable", "timeout", "failed"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * AI client for one request, using only the user's own key from the request headers.
 * `budgetMs` caps the whole request: once it is spent, further calls fail fast as timeouts, so a
 * slow or stuck provider can't keep the user waiting (the routes then use the offline bank).
 */
export function aiFor(req: Request, { budgetMs = 110_000 }: { budgetMs?: number } = {}): AI {
  const user = userCandidate(req);
  const started = Date.now();
  const remaining = () => budgetMs - (Date.now() - started);
  let problem: AIProblem | null = null;
  let blocked: AIError | null = null;

  const note = (e: unknown) => {
    const err = e instanceof AIError ? e : new AIError("failed", e instanceof Error ? e.message : String(e));
    const p: AIProblem = { kind: err.kind, provider: user?.def.name ?? "", detail: err.message.slice(0, 200), retryAfter: err.retryAfter };
    if (!problem || SEVERITY.indexOf(p.kind) < SEVERITY.indexOf(problem.kind)) problem = p;
    if (FATAL.includes(err.kind)) blocked ??= err;
    console.error(`[ai] ${p.provider} (user key) ${p.kind}: ${p.detail}`);
    return err;
  };

  /** One call, retried on a short rate limit (waiting as told) or a passing provider hiccup. */
  async function once(c: Candidate, system: string, userMsg: string, maxTokens: number) {
    for (let attempt = 0; ; attempt++) {
      if (blocked) throw blocked;
      const left = remaining();
      if (left < 3_000) throw new AIError("timeout", "time budget for this request used up");
      const timeout = Math.min(CALL_TIMEOUT_MS, left);
      try {
        if (c.def.id === "anthropic") return { text: await callAnthropic(c, system, userMsg, maxTokens, timeout), model: c.model || c.def.defaultModel! };
        return await callOpenAICompat(c, system, userMsg, maxTokens, timeout);
      } catch (e) {
        if (!(e instanceof AIError) || attempt >= 2) throw e;
        const wait =
          e.kind === "rate_limit" && (e.retryAfter ?? 3) <= MAX_RATE_WAIT_S
            ? ((e.retryAfter ?? 3) + 0.5) * 1000
            : e.kind === "unavailable" && attempt === 0
              ? 1_500
              : -1;
        if (wait < 0 || wait > remaining() - 5_000) throw e;
        await sleep(wait);
      }
    }
  }

  return {
    available: !!user,
    get problem() {
      return problem;
    },
    async askJson<T>(system: string, userMsg: string, schema: z.ZodType<T>, maxTokens = 4096) {
      if (!user) throw new Error("No AI API key configured.");
      const sys = `${system}\nRespond with a single valid JSON object only, no markdown fences, no commentary.`;
      let text: string;
      try {
        text = (await once(user, sys, userMsg, maxTokens)).text;
      } catch (e) {
        throw note(e);
      }
      // A reply that isn't the JSON we asked for is not the key's fault: don't block later calls.
      return parseJson(text, schema);
    },
    async test() {
      if (!user) throw new Error("No key provided.");
      try {
        const models = await listModels(user).catch((e: unknown) => {
          if (e instanceof AIError && e.kind !== "failed" && e.kind !== "unavailable") throw e;
          return [] as string[];
        });
        const { text, model } = await once(user, 'Reply with the JSON object {"ok":true} only.', "ping", 300);
        if (!text.includes("ok")) throw new AIError("failed", "Unexpected reply from the model.");
        return { provider: user.def.name, model, models };
      } catch (e) {
        throw note(e);
      }
    },
  };
}
