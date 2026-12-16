/**
 * AI provider failures, sorted into a few kinds the user can act on. Shared by the server (which
 * classifies provider responses) and the browser (which explains them and offers next steps).
 */
export type AIErrorKind =
  /** Key rejected: wrong, revoked or expired. */
  | "invalid_key"
  /** No credit or free quota left (daily free tier used up, billing needed). Won't recover by waiting a minute. */
  | "quota"
  /** Too many requests right now (per-minute limit). Recovers after a short wait. */
  | "rate_limit"
  /** The provider did not answer in time. */
  | "timeout"
  /** Provider-side outage or overload (5xx). */
  | "unavailable"
  /** The chosen model does not exist or the key cannot use it. */
  | "model"
  | "failed";

export interface AIProblem {
  kind: AIErrorKind;
  /** Provider name, e.g. "OpenAI". */
  provider: string;
  /** Short technical detail (status code, provider message) for the curious; never contains the key. */
  detail: string;
  /** Seconds until a rate limit is expected to clear, when the provider said so. */
  retryAfter?: number;
}

/** Providers with a usable free tier, suggested when a paid key runs out. */
export const FREE_PROVIDERS = "Google Gemini or Groq";

/** Sorts a provider error response into a kind. `body` is the raw error text from the provider. */
export function classifyAIError(status: number | undefined, body: string, retryAfterHeader?: string | null): { kind: AIErrorKind; retryAfter?: number } {
  const text = body.toLowerCase();
  if (status === 401 || status === 403 || /api key not valid|invalid api key|incorrect api key|invalid x-api-key|api_key_invalid|permission_denied/.test(text)) {
    return { kind: "invalid_key" };
  }
  if (
    status === 402 ||
    /insufficient_quota|exceeded your current quota|billing|credit balance|out of credits|payment required|no credits|spending limit/.test(text) ||
    // Daily free-tier limits (Gemini "PerDay" quota metrics, Groq "tokens per day (TPD)" / "requests per day (RPD)").
    (status === 429 && /per ?day|perday|per_day|daily|\(tpd\)|\(rpd\)/.test(text))
  ) {
    return { kind: "quota" };
  }
  if (status === 429 || /rate limit|rate_limit|too many requests|resource_exhausted|resource has been exhausted/.test(text)) {
    return { kind: "rate_limit", retryAfter: retryAfterSeconds(retryAfterHeader, text) };
  }
  if (status === 408 || status === 504 || /timed out|timeout|aborted/.test(text)) return { kind: "timeout" };
  if (status === 404 || /model_not_found|does not exist|not found for api version|unknown model|model not found|decommissioned/.test(text)) return { kind: "model" };
  if ((status !== undefined && status >= 500) || /overloaded|unavailable|internal error/.test(text)) return { kind: "unavailable" };
  return { kind: "failed" };
}

/** Retry-After header (seconds or HTTP date), or "try again in 7.5s" / "retry in 20s" / "retryDelay": "31s" in the body. */
function retryAfterSeconds(header: string | null | undefined, text: string): number | undefined {
  if (header) {
    const n = Number(header);
    if (Number.isFinite(n)) return Math.max(0, n);
    const at = Date.parse(header);
    if (!Number.isNaN(at)) return Math.max(0, (at - Date.now()) / 1000);
  }
  const m = text.match(/(?:try again in|retry in|retrydelay"?:\s*"?)\s*([\d.]+)\s*(ms|s|m)?/);
  if (!m) return undefined;
  const v = Number(m[1]);
  return m[2] === "ms" ? v / 1000 : m[2] === "m" ? v * 60 : v;
}

/** What to tell the user: a short title, an explanation, and what they can do about it. */
export function describeAIProblem(p: AIProblem): { title: string; text: string; badge: string } {
  const who = p.provider || "Your AI provider";
  switch (p.kind) {
    case "invalid_key":
      return {
        title: `${who} rejected your API key`,
        text: "The key may be mistyped, revoked or expired. Paste a fresh key in AI settings and press Test.",
        badge: "key rejected",
      };
    case "quota":
      return {
        title: `Your ${who} key has no quota left`,
        text: `The free allowance or credit on this key is used up. Free tiers usually reset daily; paid keys need billing or credit added. Meanwhile, add a free ${FREE_PROVIDERS} key in AI settings, or keep practising with the offline questions.`,
        badge: "quota used up",
      };
    case "rate_limit":
      return {
        title: `${who} is limiting requests right now`,
        text: `Free tiers allow only a few requests per minute.${p.retryAfter ? ` Try again in about ${Math.ceil(p.retryAfter)} seconds,` : " Wait a minute and try again,"} or ask for fewer questions at once.`,
        badge: "rate limited",
      };
    case "timeout":
      return {
        title: `${who} took too long to answer`,
        text: "The provider may be busy. Try again, or ask for fewer questions at once.",
        badge: "slow",
      };
    case "unavailable":
      return {
        title: `${who} is having problems right now`,
        text: "This is on the provider's side. Try again in a few minutes, or switch provider in AI settings.",
        badge: "unavailable",
      };
    case "model":
      return {
        title: "That model isn't available for your key",
        text: "Clear the model field in AI settings to pick one automatically, or choose another from the list after Test.",
        badge: "model error",
      };
    default:
      return { title: `${who} request failed`, text: "Try again. If it keeps failing, check your key in AI settings.", badge: "error" };
  }
}
