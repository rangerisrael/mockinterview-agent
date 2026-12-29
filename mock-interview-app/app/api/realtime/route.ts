import { NextResponse } from "next/server";
import { AIError, errorFrom, fetchWithin, userCandidate } from "@/lib/ai";
import { avatarById } from "@/lib/avatars";
import { ACCENTS, REALTIME_VOICE, type VoiceSetup } from "@/lib/voice";
import type { Profile } from "@/lib/types";

/**
 * Live voice conversation: mints a short-lived OpenAI Realtime key from the user's own OpenAI key.
 * The browser then talks to OpenAI directly over WebRTC with that key; the user's key never goes
 * to OpenAI from the browser and is never stored here.
 */

const OPENAI = "https://api.openai.com/v1";

/** "gpt-realtime-2.1" → 2.1; dated snapshots and previews rank below the plain aliases. */
function rank(id: string) {
  const base = id.replace(/-\d{4}-\d{2}-\d{2}$/, "");
  const version = Number(base.match(/realtime-(\d+(?:\.\d+)?)/)?.[1] ?? (/^gpt-realtime$/.test(base) ? 1 : 0));
  return (
    version * 100 +
    (base.startsWith("gpt-realtime") ? 50 : 0) -
    (/mini/.test(base) ? 20 : 0) -
    (/preview/.test(base) ? 30 : 0) -
    (base !== id ? 5 : 0)
  );
}

const modelCache = new Map<string, Promise<{ realtime: string; transcribe: string | null }>>();

/** Picks the best realtime model and a transcription model the key can use (cached per key). */
function pickModels(key: string) {
  const cacheKey = key.slice(-12);
  let p = modelCache.get(cacheKey);
  if (!p) {
    p = (async () => {
      const res = await fetchWithin(15_000, `${OPENAI}/models`, { headers: { Authorization: `Bearer ${key}` } });
      if (!res.ok) throw await errorFrom(res, "listing models");
      const ids = (((await res.json()) as { data?: { id: string }[] }).data ?? []).map((m) => m.id);
      const realtime = ids.filter((id) => /realtime/.test(id) && !/transcri|audio-preview/.test(id)).sort((a, b) => rank(b) - rank(a))[0];
      if (!realtime) throw new AIError("model", "this OpenAI key has no access to a realtime voice model");
      // Transcription runs alongside the conversation (live models need other settings, so skip them).
      const transcribe =
        ids.find((id) => /^gpt-4o-transcribe$/.test(id)) ??
        ids.find((id) => /^gpt-.*transcribe$/.test(id) && !/live|diariz/.test(id)) ??
        (ids.includes("whisper-1") ? "whisper-1" : null);
      return { realtime, transcribe };
    })();
    p.catch(() => modelCache.delete(cacheKey));
    modelCache.set(cacheKey, p);
  }
  return p;
}

function instructions(setup: VoiceSetup, profile: Profile, resumeText: string) {
  const who = avatarById(setup.interviewer);
  const accent = ACCENTS.find((a) => a.id === setup.accent) ?? ACCENTS[0];
  return `You are ${who.name}, ${who.title}, running a live spoken job interview by voice.

VOICE: speak natural, fluent English with a ${accent.hint} accent, like a native speaker. Warm, professional and conversational: contractions, short sentences, natural pauses. Never read lists or markdown aloud.

ROLE: the candidate is interviewing for "${setup.role}" at ${setup.level} level.${setup.jobDescription ? `\nJob description:\n${setup.jobDescription.slice(0, 2500)}` : ""}

CANDIDATE (from their resume; never invent other facts about them):
${JSON.stringify({ headline: profile.headline, skills: profile.skills.slice(0, 25), roles: profile.roles.slice(0, 5) })}
Resume excerpt:
${resumeText.slice(0, 4000)}

HOW TO RUN IT:
- Start: greet them, introduce yourself in one sentence, say the call takes about ${setup.minutes} minutes, then ask them to introduce themselves.
- Ask ONE question at a time and keep each turn short (1-3 sentences). Then stop and listen.
- Base questions on their real experience: projects, skills and roles from the resume, mixing job-knowledge and behavioral questions suited to the target role and level. Ask about software or programming only if the target role is an IT role.
- Follow up naturally on what they say: ask for specifics, numbers, trade-offs, or "what would you do differently?". Acknowledge answers briefly ("Got it", "That makes sense") without grading them out loud.
- If they go quiet or seem stuck, rephrase the question more simply. If they ask you to repeat, repeat.
- Do not give feedback or scores during the call; that comes in the written report afterwards.
- When told time is nearly up, ask a final question, then invite their questions, answer briefly, and close politely.
- Stay in character as the interviewer. Keep the whole conversation in English.`;
}

export async function POST(req: Request) {
  const user = userCandidate(req);
  if (!user || user.def.id !== "openai") {
    return NextResponse.json(
      { error: "Live voice conversations need an OpenAI API key. Add one in AI settings.", kind: "needs_openai" },
      { status: 400 },
    );
  }
  const { setup, profile, resumeText } = (await req.json()) as { setup: VoiceSetup; profile: Profile; resumeText: string };
  if (!setup || !profile) return NextResponse.json({ error: "Missing interview settings." }, { status: 400 });
  setup.minutes = Math.min(Math.max(Number(setup.minutes) || 10, 3), 30);

  try {
    const { realtime, transcribe } = await pickModels(user.key);
    const session = (withTranscription: boolean) => ({
      // A little longer than the call itself, so a late reconnect still works.
      expires_after: { anchor: "created_at", seconds: Math.min(7200, (setup.minutes + 10) * 60) },
      session: {
        type: "realtime",
        model: realtime,
        instructions: instructions(setup, profile, resumeText ?? ""),
        audio: {
          input: {
            ...(withTranscription && transcribe ? { transcription: { model: transcribe, language: "en" } } : {}),
            // Waits for the candidate to finish a thought instead of cutting in on short pauses.
            turn_detection: { type: "semantic_vad", eagerness: "low", create_response: true, interrupt_response: true },
          },
          output: { voice: REALTIME_VOICE[avatarById(setup.interviewer).voice] },
        },
      },
    });
    const mint = (withTranscription: boolean) =>
      fetchWithin(20_000, `${OPENAI}/realtime/client_secrets`, {
        method: "POST",
        headers: { Authorization: `Bearer ${user.key}`, "Content-Type": "application/json" },
        body: JSON.stringify(session(withTranscription)),
      });
    let res = await mint(true);
    // Some keys can't use the transcription model: the conversation still works without a transcript of the candidate.
    let transcript = !!transcribe;
    if (res.status === 400 && transcribe) {
      res = await mint(false);
      transcript = false;
    }
    if (!res.ok) throw await errorFrom(res, `starting a ${realtime} session`);
    const data = (await res.json()) as { value?: string; client_secret?: { value?: string }; expires_at?: number };
    const value = data.value ?? data.client_secret?.value;
    if (!value) throw new AIError("failed", "OpenAI did not return a session key");
    return NextResponse.json({ key: value, expiresAt: data.expires_at ?? null, model: realtime, transcript });
  } catch (e) {
    const err = e instanceof AIError ? e : new AIError("failed", e instanceof Error ? e.message : "unknown error");
    console.error("[realtime]", err.kind, err.message.slice(0, 200));
    return NextResponse.json({ error: err.message, kind: err.kind }, { status: 502 });
  }
}
