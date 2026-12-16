"use client";

// Free, on-device voice using the browser's Web Speech API (no API key needed).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Evaluation, Question } from "./types";

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

/** Shared with the 3D avatar: set to 1 on every spoken word, decays each frame. */
export const speechActivity = { pulse: 0, speaking: false };

/* ---------- Voices ---------- */
const EMPTY: SpeechSynthesisVoice[] = [];
let voices = EMPTY;

function readVoices() {
  const v = window.speechSynthesis.getVoices();
  if (v.length !== voices.length) voices = v.length ? v : EMPTY;
  return voices;
}

function subscribeVoices(cb: () => void) {
  if (!canSpeak()) return () => {};
  const s = window.speechSynthesis;
  s.addEventListener("voiceschanged", cb);
  return () => s.removeEventListener("voiceschanged", cb);
}

export function useVoices() {
  return useSyncExternalStore(subscribeVoices, () => (canSpeak() ? readVoices() : EMPTY), () => EMPTY);
}

const FEMALE = /aria|jenny|ava|emma|michelle|sonia|libby|natasha|zira|samantha|victoria|karen|moira|tessa|fiona|female|susan|hazel|google us english|google uk english female/i;
const MALE = /guy|davis|andrew|brian|christopher|eric|roger|ryan|william|david|mark|daniel|alex|fred|george|\bmale\b/i;

/** Best English voice for the avatar: natural/online voices first, then by gender. */
export function pickVoice(list: SpeechSynthesisVoice[], gender: "female" | "male", uri?: string) {
  if (uri) {
    const exact = list.find((v) => v.voiceURI === uri);
    if (exact) return exact;
  }
  const en = list.filter((v) => /^en[-_]/i.test(v.lang));
  const pool = en.length ? en : list;
  const genderRe = gender === "female" ? FEMALE : MALE;
  const other = gender === "female" ? MALE : FEMALE;
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|online|neural/i.test(v.name) ? 4 : 0) +
    (genderRe.test(v.name) ? 3 : other.test(v.name) ? -3 : 0) +
    (/^en[-_]us/i.test(v.lang) ? 1 : 0) +
    (v.localService ? 0 : 1);
  return [...pool].sort((a, b) => score(b) - score(a))[0];
}

/* ---------- Speaking ---------- */
let token = 0;

export interface SpeakOptions {
  voice?: SpeechSynthesisVoice;
  rate?: number;
  onStart?: () => void;
  onEnd?: () => void;
}

/** Speaks text sentence by sentence (avoids Chrome cutting off long utterances). */
export function speak(text: string, { voice, rate = 1, onStart, onEnd }: SpeakOptions = {}) {
  if (!canSpeak() || !text.trim()) {
    onEnd?.();
    return;
  }
  const s = window.speechSynthesis;
  const mine = ++token;
  s.cancel();
  // Split at sentence ends only (keeps "Next.js" or "3.5" intact), then pack into ~180-char chunks.
  const chunks = text.split(/(?<=[.!?])\s+/).reduce<string[]>((acc, part) => {
    const last = acc[acc.length - 1];
    if (last && last.length + part.length < 180) acc[acc.length - 1] = `${last} ${part}`;
    else acc.push(part);
    return acc;
  }, []);

  let started = false;
  let done = false;
  const finish = () => {
    if (mine !== token || done) return;
    done = true;
    clearTimeout(watchdog);
    speechActivity.speaking = false;
    onEnd?.();
  };
  // Some browsers occasionally never fire "end"; don't leave the timer paused forever.
  const watchdog = setTimeout(() => {
    if (mine === token && !done) {
      s.cancel();
      finish();
    }
  }, (text.length / 9 / rate) * 1000 + 6000);
  const next = (k: number) => {
    if (mine !== token) return;
    if (k >= chunks.length) return finish();
    const u = new SpeechSynthesisUtterance(chunks[k].trim());
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = rate;
    u.onstart = () => {
      speechActivity.speaking = true;
      speechActivity.pulse = 1;
      if (!started) {
        started = true;
        onStart?.();
      }
    };
    u.onboundary = () => {
      speechActivity.pulse = 1;
    };
    u.onend = () => next(k + 1);
    u.onerror = () => next(k + 1);
    s.speak(u);
  };
  next(0);
}

export function stopSpeaking() {
  token++;
  speechActivity.speaking = false;
  if (canSpeak()) window.speechSynthesis.cancel();
}

/* ---------- What the interviewer says ---------- */
const plain = (t: string) =>
  t
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[*_#>]/g, "")
    .replace(/\s+/g, " ")
    .trim();

export function questionSpeech(q: Question, index: number, total: number) {
  const parts = [index + 1 === total && total > 1 ? "Last question." : `Question ${index + 1}.`];
  const hasCode = /```/.test(q.prompt) || !!q.code;
  parts.push(plain(q.prompt));
  if (q.type === "coding") {
    parts.push(`This one is a coding challenge${q.language ? ` in ${q.language}` : ""}. The details and tests are on your screen.`);
  } else if (hasCode) {
    parts.push("Take a look at the code on your screen.");
  }
  if (q.type === "mcq" && q.options?.length) {
    parts.push(q.options.map((o, k) => `${"ABCD"[k]}: ${plain(o)}.`).join(" "));
  }
  return parts.join(" ").slice(0, 900);
}

export function introSpeech(name: string, title: string, role: string, total: number) {
  // Resume headlines can be whole sentences; only say short role titles.
  const r = role.trim();
  const forRole = r && r.length <= 40 && !/[.,;]/.test(r) ? ` for the ${r} role` : "";
  return `Hi, I'm ${name}, ${title}. Thanks for joining me today. We'll go through ${total} question${total === 1 ? "" : "s"}${forRole}. Take your time, and answer as you would in a real interview. Let's begin.`;
}

const firstSentence = (t: string) => plain(t).split(/(?<=[.!?])\s+/)[0] ?? "";

export function feedbackSpeech(ev: Evaluation, isLast: boolean) {
  const lead = ev.score >= 4 ? "Great answer." : ev.score >= 3 ? "Good answer." : ev.score >= 2 ? "Okay." : "Let's review that one.";
  // A concrete point is more useful spoken than a summary line.
  const praise = ev.strengths[0];
  const fix = ev.improvements[0];
  const tip =
    ev.score >= 3 && praise
      ? firstSentence(praise)
      : fix
        ? `Next time, ${firstSentence(fix)
            .replace(/^(address|mention|cover)\s*:\s*/i, "also cover ")
            .replace(/^\w/, (c) => c.toLowerCase())}`
        : firstSentence(ev.feedback);
  const close = isLast ? " That's the end of the interview. Thank you for your time, it was great talking with you." : "";
  return `${lead} ${tip}${/[.!?]$/.test(tip) ? "" : "."}${close}`.trim();
}

/* ---------- Answering by voice ---------- */
interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: { length: number; [i: number]: RecognitionResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}
type RecognitionCtor = new () => Recognition;

function recognitionCtor(): RecognitionCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

const noop = () => () => {};
export const useCanDictate = () => useSyncExternalStore(noop, () => !!recognitionCtor(), () => false);

/** Dictation: appends final phrases through onText; exposes the live (interim) phrase. */
export function useDictation(onText: (text: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState("");
  const rec = useRef<Recognition | null>(null);
  const cb = useRef(onText);
  useEffect(() => {
    cb.current = onText;
  });

  const stop = useCallback(() => {
    rec.current?.stop();
  }, []);

  const start = useCallback(() => {
    const Ctor = recognitionCtor();
    if (!Ctor || rec.current) return;
    stopSpeaking();
    const r = new Ctor();
    r.lang = "en-US";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let live = "";
      for (let k = e.resultIndex; k < e.results.length; k++) {
        const res = e.results[k];
        if (res.isFinal) cb.current(res[0].transcript.trim());
        else live += res[0].transcript;
      }
      setInterim(live);
    };
    r.onerror = (e) => {
      setError(e.error === "not-allowed" ? "Microphone access was blocked. Allow it in your browser to answer by voice." : "");
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
      setInterim("");
    };
    rec.current = r;
    setError("");
    setListening(true);
    r.start();
  }, []);

  useEffect(() => () => rec.current?.stop(), []);

  return { listening, interim, error, start, stop };
}
