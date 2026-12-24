"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { AVATARS, avatarById } from "@/lib/avatars";
import { canSpeak, pickVoice, speak, stopSpeaking, useVoices } from "@/lib/speech";
import type { Cue } from "./Interviewer3D";
import type { InterviewerPose } from "@/lib/types";
import { Play } from "lucide-react";
import { RadioDot, choiceCard } from "@/components/ui/choice";
import { NativeSelect } from "@/components/ui/native-select";

// three.js is only downloaded when an interviewer is shown.
const Interviewer3D = dynamic(() => import("./Interviewer3D"), {
  ssr: false,
  loading: () => (
    <div className="grid size-full place-items-center">
      <span className="size-8 animate-spin rounded-full border-2 border-brand/30 border-t-brand" aria-hidden="true" />
    </div>
  ),
});

export type { Cue };

const PREVIEW_CUE: Cue = { kind: "greet", key: 0 };

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

/** Session panel: the interview office with the avatar, what it is saying, and voice controls. */
export function InterviewerPanel({
  avatarId,
  speaking,
  cue,
  status,
  caption,
  muted,
  onToggleMute,
  onRepeat,
  onEntered,
  compact = false,
  pose = "stand",
}: {
  avatarId: string;
  speaking: boolean;
  cue: Cue;
  status: string;
  caption: string;
  muted: boolean;
  onToggleMute: () => void;
  onRepeat: () => void;
  /** Called once the walk-in is over (or skipped), so the interview can begin. */
  onEntered?: () => void;
  /** Shorter, wider viewport (used beside the code editor). */
  compact?: boolean;
  pose?: InterviewerPose;
}) {
  const a = avatarById(avatarId);
  const live = speaking && !muted;
  return (
    <section aria-label={`Interviewer ${a.name}`} className="card overflow-hidden p-0!">
      <div
        className={`relative w-full bg-surface-2 transition-[aspect-ratio,height] duration-300 ${
          compact ? "aspect-[16/10] sm:aspect-[21/9] lg:aspect-auto lg:h-72" : "aspect-[16/10] sm:aspect-video"
        }`}
      >
        <div className="absolute inset-0">
          <Interviewer3D variant="office" entrance avatarId={avatarId} pose={pose} speaking={live} cue={cue} onEntered={onEntered} className="size-full" />
        </div>
        {/* Lower third: who is interviewing you. */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-2.5 rounded-xl bg-black/70 py-2 pr-3.5 pl-3 text-white shadow-lg backdrop-blur-md">
          <span className={`size-2 shrink-0 rounded-full ${live ? "bg-[#4ade80] motion-safe:animate-pulse" : "bg-white/60"}`} aria-hidden="true" />
          <span className="min-w-0">
            <span className="block font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-white/85">Your interviewer</span>
            <span className="block truncate text-sm leading-tight font-semibold">
              {a.name} <span className="font-normal text-white/85">· {a.title}</span>
            </span>
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1 space-y-1.5">
          <span className="badge flex w-fit items-center gap-1.5" aria-live="polite">
            <span className={`size-2 rounded-full ${live ? "bg-success motion-safe:animate-pulse" : "bg-muted-foreground/50"}`} aria-hidden="true" />
            {status}
          </span>
          <p className="line-clamp-3 min-h-5 text-sm text-muted-foreground" aria-hidden="true">
            {caption ? <>&ldquo;{caption}&rdquo;</> : null}
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button type="button" className="btn-secondary min-h-11! px-3! py-1! text-xs pointer-fine:min-h-9!" onClick={onRepeat} disabled={!canSpeak()}>
            <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /> Repeat question
          </button>
          <button type="button" className="btn-secondary min-h-11! px-3! py-1! text-xs pointer-fine:min-h-9!" onClick={onToggleMute} aria-pressed={muted}>
            {muted ? (
              <>
                <Icon d="M11 5 6 9H2v6h4l5 4V5zM23 9l-6 6M17 9l6 6" /> Voice off
              </>
            ) : (
              <>
                <Icon d="M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" /> Voice on
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
}

/** Setup: choose the interviewer, voice and pace, with a live preview. */
export function InterviewerPicker({
  value,
  voiceURI,
  rate,
  pose = "stand",
  onChange,
  hideLegend = false,
}: {
  value: string;
  voiceURI: string;
  rate: number;
  pose?: InterviewerPose;
  onChange: (v: { interviewer?: string; voiceURI?: string; speechRate?: number; interviewerPose?: InterviewerPose }) => void;
  /** Visually hide the legend when a surrounding section already shows the same title. */
  hideLegend?: boolean;
}) {
  const voices = useVoices();
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang));
  const list = english.length ? english : voices;
  const on = value !== "off";
  const a = avatarById(value);

  const [speaking, setSpeaking] = useState(false);

  /** Plays the interviewer's greeting. Takes the new values directly, because props update after the click. */
  function preview(id = value, uri = voiceURI, pace = rate) {
    if (id === "off") return;
    const who = avatarById(id);
    speak(`Hi, I'm ${who.name}, ${who.title}. I'll be your interviewer today.`, {
      voice: pickVoice(voices, who.voice, uri),
      rate: pace,
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
    });
  }

  // Stop the greeting when leaving setup.
  useEffect(() => () => stopSpeaking(), []);

  return (
    <fieldset className="space-y-3">
      <legend className={hideLegend ? "sr-only" : "label"}>Talking interviewer</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => {
            stopSpeaking();
            setSpeaking(false);
            onChange({ interviewer: "off" });
          }}
          aria-pressed={!on}
          className={choiceCard(!on, "min-h-12 items-start px-3")}
        >
          <RadioDot on={!on} className="mt-0.5" />
          <span className="min-w-0">
            <span className="block font-medium">Off</span>
            <span className="block text-xs text-muted-foreground">Text only</span>
          </span>
        </button>
        {AVATARS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => {
              onChange({ interviewer: x.id });
              preview(x.id);
            }}
            aria-pressed={value === x.id}
            className={choiceCard(value === x.id, "min-h-12 items-start px-3")}
          >
            <RadioDot on={value === x.id} className="mt-0.5" />
            <span className="min-w-0">
              <span className="block font-medium">{x.name}</span>
              <span className="block truncate text-xs text-muted-foreground">{x.title}</span>
            </span>
          </button>
        ))}
      </div>

      {on && (
        <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-2/50 p-3 sm:flex-row">
          <Interviewer3D
            avatarId={value}
            pose={pose}
            speaking={speaking}
            cue={PREVIEW_CUE}
            className="h-48 shrink-0 rounded-lg bg-linear-to-b from-brand-soft to-surface-2 sm:w-44"
          />
          <div className="flex flex-1 flex-col gap-3">
            <div role="radiogroup" aria-labelledby="pose-label">
              <p id="pose-label" className="label">
                Posture
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["stand", "Standing", "Behind the desk"],
                    ["sit", "Sitting", "On a chair"],
                  ] as const
                ).map(([id, name, hint]) => (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={pose === id}
                    onClick={() => onChange({ interviewerPose: id })}
                    className={choiceCard(pose === id, "min-h-11 items-start px-3")}
                  >
                    <RadioDot on={pose === id} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="block font-medium">{name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
            {canSpeak() ? (
              <>
                <div>
                  <label htmlFor="voice" className="label">
                    Voice
                  </label>
                  <NativeSelect id="voice" value={voiceURI} onChange={(e) => {
                      onChange({ voiceURI: e.target.value });
                      preview(value, e.target.value);
                    }}>
                    <option value="">Automatic ({pickVoice(voices, a.voice)?.name.replace(/^Microsoft /, "") ?? "default"})</option>
                    {list.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name.replace(/^Microsoft /, "")} · {v.lang}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="rate" className="label">
                      Speaking pace
                    </label>
                    <NativeSelect id="rate" value={rate} onChange={(e) => {
                        onChange({ speechRate: Number(e.target.value) });
                        preview(value, voiceURI, Number(e.target.value));
                      }}>
                      <option value={0.85}>Slow</option>
                      <option value={1}>Normal</option>
                      <option value={1.15}>Fast</option>
                    </NativeSelect>
                  </div>
                  <button type="button" className="btn-secondary" onClick={() => preview()}>
                    <Play className="size-4" aria-hidden="true" /> Test voice
                  </button>
                </div>
                <p className="hint">
                  Picking an interviewer, voice or pace plays a short greeting. Uses your browser&apos;s built-in voice, so no API key is needed. The timer starts after each question is read.
                </p>
              </>
            ) : (
              <p className="hint">This browser has no built-in voice, so the interviewer will show questions without audio.</p>
            )}
          </div>
        </div>
      )}
    </fieldset>
  );
}
