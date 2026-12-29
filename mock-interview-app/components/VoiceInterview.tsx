"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { toast } from "sonner";
import { AudioLines, ChevronDown, KeyRound, Mic, MicOff, PhoneOff, Send, Sparkles, Video, VideoOff } from "lucide-react";
import { AVATARS, avatarById } from "@/lib/avatars";
import { aiHeaders, openAISettings, useAISettings } from "@/lib/aiSettings";
import { reportAI } from "@/lib/notify";
import { fadeUp, press, staggerContainer, transition } from "@/lib/motion";
import { startRealtimeCall, type RealtimeCall, type RealtimeEvent } from "@/lib/realtimeClient";
import { speechActivity } from "@/lib/speech";
import { ACCENTS, DURATIONS, speechStats, type TranscriptLine, type VoiceFeedback, type VoiceSetup } from "@/lib/voice";
import type { AIProblem } from "@/lib/aiErrors";
import type { Profile } from "@/lib/types";
import { Mascot } from "@/components/Mascot";
import { RadioDot, choiceCard } from "@/components/ui/choice";
import { NativeSelect } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";

const Interviewer3D = dynamic(() => import("./Interviewer3D"), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <span className="size-8 animate-spin rounded-full border-2 border-brand/30 border-t-brand" aria-hidden="true" />
    </div>
  ),
});

type Phase = "setup" | "connecting" | "call" | "report";

async function postJson<T>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...aiHeaders() }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const mmss = (s: number) => `${s < 0 ? "-" : ""}${String(Math.floor(Math.abs(s) / 60)).padStart(2, "0")}:${String(Math.abs(s) % 60).padStart(2, "0")}`;

export default function VoiceInterview({
  profile,
  resumeText,
  role,
  level,
  jobDescription = "",
  onExit,
}: {
  profile: Profile;
  resumeText: string;
  role: string;
  level: VoiceSetup["level"];
  jobDescription?: string;
  onExit: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("setup");
  const [setup, setSetup] = useState<VoiceSetup>({ role, level, accent: "us", interviewer: "business-f", minutes: 10, jobDescription });
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [feedback, setFeedback] = useState<VoiceFeedback | null>(null);

  return (
    <AnimatePresence mode="wait" initial={false}>
      {phase === "setup" || phase === "connecting" ? (
        <motion.div key="setup" variants={fadeUp} initial="hidden" animate="show" exit="hidden">
          <VoiceSetupView setup={setup} onChange={(v) => setSetup((s) => ({ ...s, ...v }))} connecting={phase === "connecting"} onStart={() => setPhase("connecting")} onBack={onExit} />
          {phase === "connecting" && (
            <CallView
              hidden
              setup={setup}
              profile={profile}
              resumeText={resumeText}
              onConnected={() => setPhase("call")}
              onFail={() => setPhase("setup")}
              onEnd={() => {}}
            />
          )}
        </motion.div>
      ) : phase === "call" ? (
        <motion.div key="call" variants={fadeUp} initial="hidden" animate="show" exit="hidden">
          <CallView
            setup={setup}
            profile={profile}
            resumeText={resumeText}
            onConnected={() => {}}
            onFail={() => setPhase("setup")}
            onEnd={(l) => {
              setLines(l);
              setFeedback(null);
              setPhase("report");
            }}
          />
        </motion.div>
      ) : (
        <motion.div key="report" variants={fadeUp} initial="hidden" animate="show" exit="hidden">
          <VoiceReport setup={setup} lines={lines} feedback={feedback} setFeedback={setFeedback} onAgain={() => setPhase("setup")} onExit={onExit} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ---------- Setup ---------- */
function VoiceSetupView({
  setup,
  onChange,
  connecting,
  onStart,
  onBack,
}: {
  setup: VoiceSetup;
  onChange: (v: Partial<VoiceSetup>) => void;
  connecting: boolean;
  onStart: () => void;
  onBack: () => void;
}) {
  const ai = useAISettings();
  const hasOpenAI = ai?.provider === "openai" && !!ai.key;
  const who = avatarById(setup.interviewer);
  const people = AVATARS.filter((a) => a.id !== "beta");

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="min-w-0 space-y-5 lg:col-span-8">
        <div>
          <button type="button" className="min-h-11 text-sm font-medium text-brand" onClick={onBack}>
            ‹ Back
          </button>
          <div className="flex items-center justify-between gap-3">
            <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">Live voice conversation</h1>
            <Mascot pose="wave" className="size-20 sm:size-24" />
          </div>
          <p className="mt-1 max-w-prose text-muted-foreground">
            Talk with an AI interviewer like a real call. They ask about your resume, listen to your spoken answers and follow up naturally. You get written feedback when you hang up.
          </p>
        </div>

        {!hasOpenAI && (
          <div className="flex flex-col gap-3 rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm sm:flex-row sm:items-center">
            <KeyRound className="hidden size-5 shrink-0 text-warning sm:block" aria-hidden="true" />
            <p className="flex-1">
              <b>Needs an OpenAI API key.</b>{" "}
              <span className="text-muted-foreground">
                The natural voice runs on OpenAI&apos;s Realtime API with your own key, billed to your OpenAI account per minute of talk.
                {ai?.key ? ` Your current key is for ${ai.provider}.` : ""}
              </span>
            </p>
            <button type="button" className="btn-secondary shrink-0" onClick={openAISettings}>
              {ai?.key ? "Switch to OpenAI" : "Add OpenAI key"}
            </button>
          </div>
        )}

        <section className="card space-y-3" aria-labelledby="vi-who">
          <h2 id="vi-who" className="font-semibold">
            Interviewer
          </h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {people.map((a) => (
              <button key={a.id} type="button" aria-pressed={setup.interviewer === a.id} onClick={() => onChange({ interviewer: a.id })} className={choiceCard(setup.interviewer === a.id, "items-start")}>
                <RadioDot on={setup.interviewer === a.id} className="mt-0.5" />
                <span className="min-w-0">
                  <span className="block font-medium">{a.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{a.title}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="card space-y-3" aria-labelledby="vi-accent">
          <div>
            <h2 id="vi-accent" className="font-semibold">
              Accent
            </h2>
            <p className="text-sm text-muted-foreground">The interviewer speaks as a native English speaker with this accent.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ACCENTS.map((a) => (
              <button key={a.id} type="button" aria-pressed={setup.accent === a.id} onClick={() => onChange({ accent: a.id })} className={choiceCard(setup.accent === a.id, "items-start")}>
                <RadioDot on={setup.accent === a.id} className="mt-0.5" />
                <span className="min-w-0">
                  <span className="block font-medium">{a.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{a.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="card grid gap-4 sm:grid-cols-2" aria-label="Interview details">
          <div className="sm:col-span-2">
            <label htmlFor="vi-role" className="label">
              Role
            </label>
            <input id="vi-role" className="field" value={setup.role} onChange={(e) => onChange({ role: e.target.value })} />
          </div>
          <div>
            <label htmlFor="vi-level" className="label">
              Level
            </label>
            <NativeSelect id="vi-level" value={setup.level} onChange={(e) => onChange({ level: e.target.value as VoiceSetup["level"] })}>
              <option value="junior">Junior</option>
              <option value="mid">Mid</option>
              <option value="senior">Senior</option>
            </NativeSelect>
          </div>
          <div>
            <label htmlFor="vi-len" className="label">
              Length
            </label>
            <NativeSelect id="vi-len" value={setup.minutes} onChange={(e) => onChange({ minutes: Number(e.target.value) })}>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  About {m} minutes
                </option>
              ))}
            </NativeSelect>
          </div>
          <details className="group sm:col-span-2">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-control text-sm font-medium text-brand [&::-webkit-details-marker]:hidden">
              Add a job description (optional)
              <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <textarea className="field mt-2 h-32 resize-y" value={setup.jobDescription} onChange={(e) => onChange({ jobDescription: e.target.value })} placeholder="Paste the job post…" />
          </details>
        </section>
      </div>

      <aside className="lg:col-span-4">
        <div className="card space-y-4 lg:sticky lg:top-24">
          {/* Live 3D preview of the chosen interviewer (waves hello when picked). */}
          <div className="relative -mx-5 -mt-5 h-56 overflow-hidden rounded-t-card bg-linear-to-b from-brand-soft to-surface-2 sm:-mx-6 sm:-mt-6">
            <Interviewer3D avatarId={who.id} speaking={false} cue={{ kind: "greet", key: 0 }} className="size-full" />
          </div>
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-brand-soft text-brand">
              <AudioLines className="size-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="font-semibold">
                {who.name} · {who.title}
              </p>
              <p className="text-sm text-muted-foreground">
                {ACCENTS.find((a) => a.id === setup.accent)?.label} English · ~{setup.minutes} min
              </p>
            </div>
          </div>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>• Use headphones so the interviewer doesn&apos;t hear itself.</li>
            <li>• Speak naturally; it waits until you finish a thought.</li>
            <li>• You can interrupt, or type an answer instead.</li>
            <li>• Turn on your camera during the call to practise eye contact. Only you see it.</li>
          </ul>
          <motion.button type="button" className="btn-primary w-full" disabled={!hasOpenAI || connecting || !setup.role.trim()} onClick={onStart} {...press}>
            {connecting ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-on-brand/30 border-t-on-brand" aria-hidden="true" /> Connecting…
              </>
            ) : (
              <>
                <Mic className="size-4" aria-hidden="true" /> Start conversation
              </>
            )}
          </motion.button>
          <p className="text-xs text-muted-foreground">Your browser will ask to use the microphone. Audio goes straight to OpenAI; nothing is recorded here.</p>
        </div>
      </aside>
    </div>
  );
}

/* ---------- Call ---------- */
function CallView({
  setup,
  profile,
  resumeText,
  hidden = false,
  onConnected,
  onFail,
  onEnd,
}: {
  setup: VoiceSetup;
  profile: Profile;
  resumeText: string;
  /** Connecting happens behind the setup screen; the call screen takes over once it's live. */
  hidden?: boolean;
  onConnected: () => void;
  onFail: () => void;
  onEnd: (lines: TranscriptLine[]) => void;
}) {
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [userTalking, setUserTalking] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [typed, setTyped] = useState("");
  const [camOn, setCamOn] = useState(false);
  const [camBusy, setCamBusy] = useState(false);
  const camRef = useRef<HTMLVideoElement>(null);
  const camStream = useRef<MediaStream | null>(null);
  // Read once: the call (and whether it transcribes) exists before this screen shows.
  const [transcribing] = useState(() => live.transcript);
  const linesRef = useRef<TranscriptLine[]>([]);
  const meterRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const who = avatarById(setup.interviewer);
  const total = setup.minutes * 60;

  // The call lives in a module-level slot so the hidden connecting view can hand it to the visible one.
  useEffect(() => {
    if (hidden) {
      let cancelled = false;
      (async () => {
        try {
          const s = await postJson<{ key: string; transcript: boolean; aiError?: AIProblem }>("/api/realtime", { setup, profile, resumeText });
          if (cancelled) return;
          const call = await startRealtimeCall({
            key: s.key,
            onEvent: (e) => live.onEvent?.(e),
            onOpen: () => {
              // The interviewer opens the conversation.
              live.call?.send({ type: "response.create" });
            },
            onDrop: (why) => live.onDrop?.(why),
          });
          if (cancelled) return call.close();
          live.call = call;
          live.transcript = s.transcript;
          onConnected();
        } catch (e) {
          if (cancelled) return;
          const msg = e instanceof Error ? e.message : "Could not start the call";
          const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
          toast.error("Couldn't start the conversation", { description: denied ? "Microphone access was blocked. Allow it in the address bar and try again." : msg });
          onFail();
        }
      })();
      return () => {
        cancelled = true;
      };
    }
    // Visible call: wire events, meters and the clock. A pending hang-up from a quick remount
    // (React runs effects twice in development) is cancelled.
    if (live.pendingClose) clearTimeout(live.pendingClose);
    live.pendingClose = 0;
    const call = live.call;
    if (!call) {
      onFail();
      return;
    }
    const started = performance.now();
    let warned = false;
    let lastLoud = 0;
    let wasSpeaking = false;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const now = performance.now();
      const v = call.voiceLevel();
      if (v > 0.04) {
        lastLoud = now;
        speechActivity.pulse = Math.max(speechActivity.pulse, Math.min(1, v * 2.5));
      }
      const on = now - lastLoud < 350;
      if (on !== wasSpeaking) {
        wasSpeaking = on;
        speechActivity.speaking = on;
        setSpeaking(on);
      }
      if (meterRef.current) meterRef.current.style.transform = `scaleX(${Math.max(0.04, call.micLevel())})`;
    };
    loop();
    const clock = setInterval(() => {
      const s = Math.floor((performance.now() - started) / 1000);
      setElapsed(s);
      if (!warned && s >= total - 60) {
        warned = true;
        call.send({
          type: "conversation.item.create",
          item: { type: "message", role: "system", content: [{ type: "input_text", text: "About one minute is left. Ask one final question, then invite the candidate's questions and close the interview politely." }] },
        });
      }
      // Hang up on our side if the wrap-up runs long.
      if (s >= total + 90) finish();
    }, 1000);

    const upsert = (id: string, who: TranscriptLine["who"], fn: (l: TranscriptLine) => TranscriptLine) =>
      setLines((ls) => {
        const k = ls.findIndex((l) => l.id === id);
        const next = k < 0 ? [...ls, fn({ id, who, text: "", live: true })] : ls.map((l, i) => (i === k ? fn(l) : l));
        const clean = next.filter((l) => l.live || l.text.trim());
        linesRef.current = clean;
        return clean;
      });

    live.onEvent = (e: RealtimeEvent) => {
      const t = e.type;
      const id = String(e.item_id ?? e.response_id ?? t);
      if (t === "input_audio_buffer.speech_started") {
        setUserTalking(true);
        upsert(id, "you", (l) => l);
      } else if (t === "input_audio_buffer.speech_stopped") {
        setUserTalking(false);
        if (!live.transcript) upsert(id, "you", (l) => ({ ...l, text: "(spoken answer)", live: false }));
      } else if (/input_audio_transcription\.delta$/.test(t)) upsert(id, "you", (l) => ({ ...l, text: l.text + String(e.delta ?? "") }));
      else if (/input_audio_transcription\.completed$/.test(t)) upsert(id, "you", (l) => ({ ...l, text: String(e.transcript ?? l.text), live: false }));
      else if (/input_audio_transcription\.failed$/.test(t)) upsert(id, "you", (l) => ({ ...l, text: l.text || "(couldn't transcribe)", live: false }));
      else if (/audio_transcript\.delta$/.test(t)) upsert(id, "interviewer", (l) => ({ ...l, text: l.text + String(e.delta ?? "") }));
      else if (/audio_transcript\.done$/.test(t)) upsert(id, "interviewer", (l) => ({ ...l, text: String(e.transcript ?? l.text), live: false }));
      else if (t === "error") {
        const err = e.error as { message?: string; code?: string } | undefined;
        // Cancelling a reply that already finished is harmless.
        if (err?.code !== "response_cancel_not_active") toast.error("Interviewer error", { description: err?.message ?? "Something went wrong." });
      }
    };
    live.onDrop = (why) => {
      toast.error("Call ended", { description: why });
      finish();
    };

    let done = false;
    function finish() {
      if (done) return;
      done = true;
      call?.close();
      live.call = null;
      onEnd(linesRef.current.map((l) => ({ ...l, live: false })));
    }
    live.finish = finish;

    return () => {
      cancelAnimationFrame(raf);
      clearInterval(clock);
      speechActivity.speaking = false;
      live.onEvent = live.onDrop = null;
      // Leaving the screen any other way ends the call too (unless the screen remounts at once).
      if (!done)
        live.pendingClose = window.setTimeout(() => {
          live.pendingClose = 0;
          call.close();
          if (live.call === call) live.call = null;
        }, 0);
    };
    // Runs once per mount; the call itself is the shared `live` slot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hidden]);

  // The camera turns off when the call screen goes away.
  useEffect(
    () => () => {
      camStream.current?.getTracks().forEach((t) => t.stop());
      camStream.current = null;
    },
    [],
  );

  // Keep the newest line in view.
  useEffect(() => {
    listRef.current?.lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lines]);

  if (hidden) return null;

  const left = total - elapsed;

  /** Your own camera, shown only on this screen: it is not sent to OpenAI or recorded. */
  async function toggleCamera() {
    if (camOn) {
      camStream.current?.getTracks().forEach((t) => t.stop());
      camStream.current = null;
      setCamOn(false);
      return;
    }
    setCamBusy(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } });
      camStream.current = stream;
      setCamOn(true);
      // The <video> mounts with camOn; attach on the next frame.
      requestAnimationFrame(() => {
        if (camRef.current) camRef.current.srcObject = stream;
      });
    } catch (e) {
      const denied = e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError");
      toast.error("Couldn't turn on the camera", {
        description: denied ? "Camera access was blocked. Allow it in the address bar and try again." : "No camera was found, or another app is using it.",
      });
    } finally {
      setCamBusy(false);
    }
  }
  const sendTyped = () => {
    const text = typed.trim();
    if (!text || !live.call) return;
    live.call.send({ type: "conversation.item.create", item: { type: "message", role: "user", content: [{ type: "input_text", text }] } });
    live.call.send({ type: "response.create" });
    const line = { id: `typed-${Date.now()}`, who: "you" as const, text, live: false };
    setLines((ls) => (linesRef.current = [...ls, line]));
    setTyped("");
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-12">
      <section aria-label={`Call with ${who.name}`} className="card overflow-hidden p-0! lg:col-span-7">
        <div className="relative aspect-[16/10] w-full bg-surface-2 sm:aspect-video">
          <div className="absolute inset-0">
            <Interviewer3D variant="office" avatarId={who.id} speaking={speaking} cue={null} className="size-full" />
          </div>
          <AnimatePresence>
            {camOn && (
              <motion.div
                key="self"
                className="absolute top-3 right-3 w-[30%] max-w-56 min-w-28 overflow-hidden rounded-xl border border-white/20 bg-black shadow-lg"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={transition.fast}
              >
                <video ref={camRef} autoPlay muted playsInline className="aspect-[4/3] w-full -scale-x-100 object-cover" aria-label="Your camera" />
                <span className="absolute bottom-1.5 left-1.5 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-medium text-white">You</span>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2 rounded-full bg-black/65 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md">
            <span className="size-2 animate-pulse rounded-full bg-danger" aria-hidden="true" />
            Live · <span className={cn("font-mono tabular-nums", left <= 60 && "text-warning")}>{mmss(left)}</span>
          </div>
          <div className="pointer-events-none absolute bottom-3 left-3 rounded-xl bg-black/70 px-3.5 py-2 text-white backdrop-blur-md">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/70">{speaking ? "Speaking" : userTalking ? "Listening to you" : "Your interviewer"}</p>
            <p className="text-sm font-semibold">
              {who.name} <span className="font-normal text-white/80">· {who.title}</span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
          <div className="flex min-w-0 flex-1 items-center gap-2.5" aria-label="Your microphone level">
            {muted ? <MicOff className="size-4 shrink-0 text-danger" aria-hidden="true" /> : <Mic className="size-4 shrink-0 text-brand" aria-hidden="true" />}
            <span className="h-1.5 w-full max-w-48 overflow-hidden rounded-full bg-surface-2">
              <span ref={meterRef} className={cn("block h-full origin-left rounded-full transition-transform duration-75", muted ? "bg-muted-foreground" : "bg-brand")} />
            </span>
            <span className="hidden text-xs text-muted-foreground sm:inline">{muted ? "Muted" : userTalking ? "Hearing you…" : "Mic on"}</span>
          </div>
          <button
            type="button"
            className="btn-secondary"
            aria-pressed={muted}
            onClick={() => {
              live.call?.setMuted(!muted);
              setMuted(!muted);
            }}
          >
            {muted ? <MicOff className="size-4" aria-hidden="true" /> : <Mic className="size-4" aria-hidden="true" />}
            {muted ? "Unmute" : "Mute"}
          </button>
          <button type="button" className="btn-secondary" aria-pressed={camOn} disabled={camBusy} onClick={toggleCamera}>
            {camOn ? <VideoOff className="size-4" aria-hidden="true" /> : <Video className="size-4" aria-hidden="true" />}
            {camOn ? "Camera off" : "Camera"}
          </button>
          <motion.button type="button" className="btn-primary bg-danger! text-white! hover:bg-danger/90!" onClick={() => live.finish?.()} {...press}>
            <PhoneOff className="size-4" aria-hidden="true" /> End call
          </motion.button>
        </div>
      </section>

      <section aria-labelledby="vi-transcript" className="card flex max-h-[70vh] min-h-80 flex-col p-0! lg:col-span-5">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 id="vi-transcript" className="font-semibold">
            Live transcript
          </h2>
          {!transcribing && <span className="text-xs text-muted-foreground">Your answers aren&apos;t transcribed with this key</span>}
        </div>
        <ol ref={listRef} className="flex-1 space-y-3 overflow-y-auto px-4 py-3" aria-live="polite">
          {lines.length === 0 && <li className="text-sm text-muted-foreground">{who.name} is about to start…</li>}
          {lines.map((l) => (
            <motion.li key={l.id} className="flex gap-2.5" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={transition.fast}>
              <span
                className={cn(
                  "grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold",
                  l.who === "you" ? "bg-brand text-on-brand" : "bg-surface-2 text-fg ring-1 ring-border",
                )}
                aria-hidden="true"
              >
                {l.who === "you" ? "Y" : who.name[0]}
              </span>
              <div className="min-w-0 text-sm">
                <p className="text-xs font-semibold text-muted-foreground">{l.who === "you" ? "You" : who.name}</p>
                <p className={cn("leading-relaxed", l.live && !l.text && "italic text-muted-foreground")}>{l.text || (l.who === "you" ? "Listening…" : "…")}</p>
              </div>
            </motion.li>
          ))}
        </ol>
        <form
          className="flex gap-2 border-t border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            sendTyped();
          }}
        >
          <label htmlFor="vi-type" className="sr-only">
            Type an answer
          </label>
          <input id="vi-type" className="field flex-1" placeholder="Or type your answer…" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" className="btn-secondary px-3!" disabled={!typed.trim()} aria-label="Send">
            <Send className="size-4" aria-hidden="true" />
          </button>
        </form>
      </section>
    </div>
  );
}

/** The one live call: created while connecting, then driven by the visible call screen. */
const live: {
  call: RealtimeCall | null;
  transcript: boolean;
  onEvent: ((e: RealtimeEvent) => void) | null;
  onDrop: ((why: string) => void) | null;
  finish: (() => void) | null;
  pendingClose: number;
} = { call: null, transcript: true, onEvent: null, onDrop: null, finish: null, pendingClose: 0 };

/* ---------- Report ---------- */
function VoiceReport({
  setup,
  lines,
  feedback,
  setFeedback,
  onAgain,
  onExit,
}: {
  setup: VoiceSetup;
  lines: TranscriptLine[];
  feedback: VoiceFeedback | null;
  setFeedback: (f: VoiceFeedback) => void;
  onAgain: () => void;
  onExit: () => void;
}) {
  const stats = speechStats(lines);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (feedback) return;
    let cancelled = false;
    postJson<{ feedback: VoiceFeedback; aiError?: AIProblem | null }>("/api/conversation", { setup, lines })
      .then((r) => {
        if (cancelled) return;
        if (r.aiError) reportAI(r.aiError);
        setFeedback(r.feedback);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [feedback, setup, lines, setFeedback]);

  const tone = (n: number, max: number) => (n / max >= 0.75 ? "text-success" : n / max >= 0.5 ? "text-warning" : "text-danger");
  const bar = (n: number, max: number) => (n / max >= 0.75 ? "bg-success" : n / max >= 0.5 ? "bg-warning" : "bg-danger");

  return (
    <motion.div className="grid items-start gap-5 lg:grid-cols-12" variants={staggerContainer(0.06)} initial="hidden" animate="show">
      <motion.aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-4" variants={fadeUp}>
        <section className="card text-center" aria-labelledby="vr-title">
          <h1 id="vr-title" className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Conversation feedback
          </h1>
          {!feedback && !failed ? (
            <div className="py-8" role="status">
              <Mascot pose="think" className="mx-auto" />
              <p className="mt-3 text-sm text-muted-foreground">Reviewing your conversation…</p>
            </div>
          ) : feedback?.source === "ai" ? (
            <>
              <p className={cn("mt-4 font-display text-5xl font-bold tabular-nums", tone(feedback.overall, 100))}>{feedback.overall}</p>
              <p className="text-xs text-muted-foreground">out of 100</p>
              <p className={cn("mt-2 text-lg font-bold", tone(feedback.overall, 100))}>{feedback.verdict}</p>
              <Mascot pose={feedback.overall >= 75 ? "cheer" : feedback.overall >= 50 ? "wave" : "notes"} className="mx-auto mt-2 size-24" />
            </>
          ) : (
            <p className="mt-4 text-lg font-bold">{feedback?.verdict ?? "Practice complete"}</p>
          )}
          <dl className="mt-5 grid grid-cols-3 gap-2 text-left">
            {[
              ["Answers", stats.answers],
              ["Avg. words", stats.avgWords],
              ["Fillers", stats.fillerCount],
            ].map(([k, v]) => (
              <div key={k} className="rounded-control border border-border bg-surface-2/60 px-2.5 py-2">
                <dt className="font-mono text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{k}</dt>
                <dd className="text-lg font-semibold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {stats.fillers.length > 0 && (
            <p className="mt-3 text-left text-xs text-muted-foreground">Most used: {stats.fillers.slice(0, 3).map((f) => `"${f.word}" ×${f.count}`).join(", ")}</p>
          )}
        </section>
        <div className="flex flex-col gap-2">
          <motion.button type="button" className="btn-primary w-full" onClick={onAgain} {...press}>
            <Mic className="size-4" aria-hidden="true" /> Talk again
          </motion.button>
          <button type="button" className="btn-secondary w-full" onClick={onExit}>
            Back to start
          </button>
        </div>
      </motion.aside>

      <div className="min-w-0 space-y-5 lg:col-span-8">
        {failed && <p className="card text-sm text-danger">Couldn&apos;t get feedback this time. Your transcript is below.</p>}
        {feedback && (
          <motion.section className="card space-y-4" variants={fadeUp}>
            <div className="flex items-start gap-3">
              <Sparkles className="mt-0.5 size-5 shrink-0 text-brand" aria-hidden="true" />
              <p className="leading-relaxed">{feedback.summary}</p>
            </div>
            {feedback.scores.length > 0 && (
              <ul className="space-y-3">
                {feedback.scores.map((s) => (
                  <li key={s.label}>
                    <div className="mb-1 flex justify-between gap-3 text-sm">
                      <span className="font-medium">{s.label}</span>
                      <b className={cn("tabular-nums", tone(s.score, 5))}>{s.score.toFixed(1)}/5</b>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-surface-2">
                      <motion.div className={cn("h-full rounded-full", bar(s.score, 5))} initial={{ width: 0 }} animate={{ width: `${Math.max(4, (s.score / 5) * 100)}%` }} transition={transition.slow} />
                    </div>
                    {s.note && <p className="mt-1 text-xs text-muted-foreground">{s.note}</p>}
                  </li>
                ))}
              </ul>
            )}
          </motion.section>
        )}
        {feedback && (feedback.strengths.length > 0 || feedback.improvements.length > 0) && (
          <motion.div className="grid gap-4 sm:grid-cols-2" variants={fadeUp}>
            {[
              ["What went well", feedback.strengths, "text-success"],
              ["Work on", feedback.improvements, "text-warning"],
            ].map(([title, items, c]) =>
              (items as string[]).length ? (
                <section key={title as string} className="card">
                  <h2 className={cn("mb-2 font-semibold", c as string)}>{title as string}</h2>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {(items as string[]).map((s, k) => (
                      <li key={k}>{s}</li>
                    ))}
                  </ul>
                </section>
              ) : null,
            )}
          </motion.div>
        )}
        {feedback && feedback.betterAnswers.length > 0 && (
          <motion.section className="card" variants={fadeUp}>
            <h2 className="mb-3 font-semibold">Stronger answers</h2>
            <ul className="space-y-3">
              {feedback.betterAnswers.map((b, k) => (
                <li key={k} className="rounded-control border border-border p-3 text-sm">
                  <p className="font-medium">“{b.question}”</p>
                  <p className="mt-1 text-muted-foreground">{b.tip}</p>
                </li>
              ))}
            </ul>
          </motion.section>
        )}
        <motion.details className="group card" variants={fadeUp} open={!feedback}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold [&::-webkit-details-marker]:hidden">
            Full transcript
            <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="mt-3 space-y-2 text-sm">
            {lines.map((l) => (
              <li key={l.id}>
                <b className={l.who === "you" ? "text-brand" : ""}>{l.who === "you" ? "You" : avatarById(setup.interviewer).name}:</b> <span className="text-muted-foreground">{l.text}</span>
              </li>
            ))}
            {lines.length === 0 && <li className="text-muted-foreground">Nothing was said.</li>}
          </ol>
        </motion.details>
      </div>
    </motion.div>
  );
}
