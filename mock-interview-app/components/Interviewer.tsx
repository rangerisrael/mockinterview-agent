"use client";

import dynamic from "next/dynamic";
import { AVATARS, avatarById } from "@/lib/avatars";
import { canSpeak, pickVoice, speak, useVoices } from "@/lib/speech";
import type { Cue } from "./Interviewer3D";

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

/** Session panel: the avatar, what it is saying, and voice controls. */
export function InterviewerPanel({
  avatarId,
  speaking,
  cue,
  status,
  caption,
  muted,
  onToggleMute,
  onRepeat,
}: {
  avatarId: string;
  speaking: boolean;
  cue: Cue;
  status: string;
  caption: string;
  muted: boolean;
  onToggleMute: () => void;
  onRepeat: () => void;
}) {
  const a = avatarById(avatarId);
  return (
    <section
      aria-label={`Interviewer ${a.name}`}
      className="card flex flex-col gap-3 overflow-hidden p-0! sm:flex-row sm:items-stretch"
    >
      <Interviewer3D
        avatarId={avatarId}
        speaking={speaking && !muted}
        cue={cue}
        className="h-52 shrink-0 bg-linear-to-b from-brand/10 to-surface-2 sm:h-auto sm:min-h-56 sm:w-56"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2 px-4 pb-4 sm:py-4 sm:pl-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="font-semibold leading-tight">{a.name}</p>
            <p className="text-xs text-muted">{a.title}</p>
          </div>
          <span className="badge flex items-center gap-1.5" aria-live="polite">
            <span
              className={`size-2 rounded-full ${speaking && !muted ? "bg-success motion-safe:animate-pulse" : "bg-muted/50"}`}
              aria-hidden="true"
            />
            {status}
          </span>
        </div>
        <p className="line-clamp-4 min-h-10 text-sm text-muted sm:line-clamp-5" aria-hidden="true">
          {caption ? <>&ldquo;{caption}&rdquo;</> : null}
        </p>
        <div className="mt-auto flex flex-wrap gap-2">
          <button type="button" className="btn-secondary min-h-9! px-3! py-1! text-xs" onClick={onRepeat} disabled={!canSpeak()}>
            <Icon d="M3 12a9 9 0 1 0 3-6.7M3 4v5h5" /> Repeat question
          </button>
          <button type="button" className="btn-secondary min-h-9! px-3! py-1! text-xs" onClick={onToggleMute} aria-pressed={muted}>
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
  onChange,
}: {
  value: string;
  voiceURI: string;
  rate: number;
  onChange: (v: { interviewer?: string; voiceURI?: string; speechRate?: number }) => void;
}) {
  const voices = useVoices();
  const english = voices.filter((v) => /^en[-_]/i.test(v.lang));
  const list = english.length ? english : voices;
  const on = value !== "off";
  const a = avatarById(value);

  function testVoice() {
    const v = pickVoice(voices, a.voice, voiceURI);
    speak(`Hi, I'm ${a.name}, ${a.title}. I'll be your interviewer today.`, { voice: v, rate });
  }

  return (
    <fieldset className="space-y-3">
      <legend className="label">Talking interviewer</legend>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onChange({ interviewer: "off" })}
          aria-pressed={!on}
          className={`min-h-12 rounded-control border px-3 py-2 text-left text-sm transition-colors ${
            !on ? "border-brand bg-brand/10 font-medium" : "border-border bg-surface hover:border-brand"
          }`}
        >
          Off
          <span className="block text-xs text-muted">Text only</span>
        </button>
        {AVATARS.map((x) => (
          <button
            key={x.id}
            type="button"
            onClick={() => onChange({ interviewer: x.id })}
            aria-pressed={value === x.id}
            className={`min-h-12 rounded-control border px-3 py-2 text-left text-sm transition-colors ${
              value === x.id ? "border-brand bg-brand/10 font-medium" : "border-border bg-surface hover:border-brand"
            }`}
          >
            {x.name}
            <span className="block truncate text-xs text-muted">{x.title}</span>
          </button>
        ))}
      </div>

      {on && (
        <div className="flex flex-col gap-4 rounded-control border border-border bg-surface-2/50 p-3 sm:flex-row">
          <Interviewer3D
            avatarId={value}
            speaking={false}
            cue={PREVIEW_CUE}
            className="h-48 shrink-0 rounded-control bg-linear-to-b from-brand/10 to-surface-2 sm:w-44"
          />
          <div className="flex flex-1 flex-col gap-3">
            {canSpeak() ? (
              <>
                <div>
                  <label htmlFor="voice" className="label">
                    Voice
                  </label>
                  <select id="voice" className="field" value={voiceURI} onChange={(e) => onChange({ voiceURI: e.target.value })}>
                    <option value="">Automatic ({pickVoice(voices, a.voice)?.name.replace(/^Microsoft /, "") ?? "default"})</option>
                    {list.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name.replace(/^Microsoft /, "")} · {v.lang}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label htmlFor="rate" className="label">
                      Speaking pace
                    </label>
                    <select id="rate" className="field" value={rate} onChange={(e) => onChange({ speechRate: Number(e.target.value) })}>
                      <option value={0.85}>Slow</option>
                      <option value={1}>Normal</option>
                      <option value={1.15}>Fast</option>
                    </select>
                  </div>
                  <button type="button" className="btn-secondary" onClick={testVoice}>
                    <Icon d="M7 4v16l13-8z" /> Test voice
                  </button>
                </div>
                <p className="hint">
                  Uses your browser&apos;s built-in voice, so no API key is needed. The timer starts after each question is read.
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
