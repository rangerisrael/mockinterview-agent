import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";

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

interface Candidate {
  def: ProviderDef;
  key: string;
  model?: string;
}

/** Reads and validates a user-supplied key from request headers. Never logged or stored. */
function userCandidate(req: Request): Candidate | null {
  const id = req.headers.get("x-ai-provider")?.trim() as ProviderId | undefined;
  const key = req.headers.get("x-ai-key")?.trim();
  const model = req.headers.get("x-ai-model")?.trim();
  const def = PROVIDERS.find((p) => p.id === id);
  if (!def || !key || key.length > 400 || /\s/.test(key)) return null;
  return { def, key, model: model && /^[\w.\-/:]{1,100}$/.test(model) ? model : undefined };
}

async function callAnthropic(c: Candidate, system: string, user: string, maxTokens: number): Promise<string> {
  const res = await new Anthropic({ apiKey: c.key }).messages.create({
    model: c.model || c.def.defaultModel!,
    max_tokens: maxTokens,
    system,
    messages: [{ role: "user", content: user }],
  });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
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
      ? await fetch("https://api.anthropic.com/v1/models?limit=100", { headers: { "x-api-key": c.key, "anthropic-version": "2023-06-01" } })
      : await fetch(`${c.def.baseUrl}/models`, { headers: { Authorization: `Bearer ${c.key}` } });
  // Gemini and xAI answer a bad key with 400, others with 401/403.
  if (!res.ok) throw new Error(`${[400, 401, 403].includes(res.status) ? "invalid API key" : "could not list models"} (${res.status})`);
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
      if (!model) throw new Error("no suitable model found; enter a model name");
      return model;
    })();
    cached.catch(() => modelCache.delete(c.def.id)); // retry discovery next time
    modelCache.set(c.def.id, cached);
  }
  return cached;
}

async function callOpenAICompat(c: Candidate, system: string, user: string, maxTokens: number): Promise<{ text: string; model: string }> {
  const model = await resolveModel(c);
  const send = (jsonMode: boolean) =>
    fetch(`${c.def.baseUrl}/chat/completions`, {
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
  // Some models reject JSON mode; retry once without it (the prompt still asks for JSON).
  if (res.status === 400) res = await send(false);
  if (!res.ok) {
    const why = res.status === 401 || res.status === 403 ? "invalid API key" : res.status === 429 ? "rate limit or quota exceeded" : "request failed";
    throw new Error(`${why} (${res.status}, model ${model})`);
  }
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
  /** Calls candidates in order until one returns valid JSON; throws with all errors otherwise. */
  askJson<T>(system: string, user: string, schema: z.ZodType<T>, maxTokens?: number): Promise<T>;
  /** Failures of the user's own key during this request (e.g. "Gemini (your key): invalid API key"). */
  userKeyErrors: string[];
  /** Sends a tiny request with the user's key; reports the model used and the models available. */
  test(): Promise<{ provider: string; model: string; models: string[] }>;
}

/** AI client for one request, using only the user's own key from the request headers. */
export function aiFor(req: Request): AI {
  const user = userCandidate(req);
  const candidates = user ? [user] : [];

  async function once(c: Candidate, system: string, userMsg: string, maxTokens: number) {
    if (c.def.id === "anthropic") return { text: await callAnthropic(c, system, userMsg, maxTokens), model: c.model || c.def.defaultModel! };
    return callOpenAICompat(c, system, userMsg, maxTokens);
  }

  const userKeyErrors: string[] = [];
  return {
    available: candidates.length > 0,
    userKeyErrors,
    async askJson<T>(system: string, userMsg: string, schema: z.ZodType<T>, maxTokens = 4096) {
      const sys = `${system}\nRespond with a single valid JSON object only, no markdown fences, no commentary.`;
      if (!candidates.length) throw new Error("No AI API key configured.");
      const errors: string[] = [];
      for (const c of candidates) {
        try {
          return parseJson((await once(c, sys, userMsg, maxTokens)).text, schema);
        } catch (e) {
          const msg = (e instanceof Error ? e.message : String(e)).slice(0, 200);
          const label = `${c.def.name} (your key)`;
          errors.push(`${label}: ${msg}`);
          if (!userKeyErrors.length) userKeyErrors.push(`${label}: ${msg}`);
          console.error(`[ai] ${label} failed, trying next:`, msg);
        }
      }
      throw new Error(errors.join(" | "));
    },
    async test() {
      if (!user) throw new Error("No key provided.");
      const models = await listModels(user).catch((e: Error) => {
        if (/invalid API key/.test(e.message)) throw e;
        return [] as string[];
      });
      const { text, model } = await once(user, 'Reply with the JSON object {"ok":true} only.', "ping", 300);
      if (!text.includes("ok")) throw new Error("Unexpected reply from the model.");
      return { provider: user.def.name, model, models };
    },
  };
}
