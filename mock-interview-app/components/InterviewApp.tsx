"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Background, Evaluation, Level, Mode, Profile, Question, QuestionKind, Result, SetupOptions, TestCase } from "@/lib/types";
import { isRunnable, runTests, type RunOutcome } from "@/lib/runTests";
import CodeEditor from "./CodeEditor";
import { AISettingsButton } from "./AISettings";
import { aiHeaders, openAISettings, useAISettings } from "@/lib/aiSettings";
import { InterviewerPanel, InterviewerPicker, type Cue } from "./Interviewer";
import { avatarById } from "@/lib/avatars";
import { describeAIProblem, type AIProblem } from "@/lib/aiErrors";
import { notifyError, reportAI } from "@/lib/notify";
import {
  applySyncCode,
  clearHistory,
  deleteSessions,
  getSession,
  isValidSyncCode,
  localCount,
  ownerKey,
  restoreSessions,
  saveSession,
  setPreferOnline,
  uploadLocalHistory,
  useHistory,
  useHistoryError,
  useStorage,
  type HistoryEntry,
  type HistorySummary,
} from "@/lib/history";
import { toast } from "sonner";
import {
  createShare,
  listMyShares,
  openShare,
  revokeShare,
  ShareError,
  shareExists,
  shareTarget,
  shortUrl,
  type CreatedShare,
  type MyShare,
  type SharedReport,
  type ShareTarget,
} from "@/lib/share";
import { formatCode } from "@/lib/accessCode";
import { animate, AnimatePresence, motion, useMotionValue, useTransform } from "framer-motion";
import { DISTANCE, fade, fadeUp, fadeUpIndexed, pageTransition, press, slideIn, staggerContainer, staggerDelay, transition, useReduceMotion } from "@/lib/motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Clock,
  CloudUpload,
  CodeXml,
  Eye,
  EyeOff,
  FileText,
  HistoryIcon,
  KeyRound,
  MessageCircle,
  Minus,
  Network,
  Plus,
  RotateCcw,
  Sparkles,
  AudioLines,
  ListChecks,
  X,
} from "lucide-react";
import { LogoMark } from "@/components/Logo";
import { Mascot, MascotSays } from "@/components/Mascot";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CheckBox, RadioDot, choiceCard } from "@/components/ui/choice";
import { NativeSelect } from "@/components/ui/native-select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** shadcn Button with motion gestures (press feedback on primary actions). */
const MotionButton = motion.create(Button);
import { isITRole } from "@/lib/roles";
import { jobFromHash, type JobHandoff } from "@/lib/handoff";
import { Hero, SAMPLE_RESUME, SessionPreview } from "./Landing";
import VoiceInterview from "./VoiceInterview";
import { ThemeToggle } from "./ThemeToggle";
import { DEFAULT_PER_SKILL, MAX_PER_SKILL, MAX_QUESTIONS, questionTotal, usesSkillPlan } from "@/lib/plan";
import {
  canSpeak,
  feedbackSpeech,
  introSpeech,
  pickVoice,
  questionSpeech,
  speak,
  stopSpeaking,
  useCanDictate,
  useDictation,
  useVoices,
} from "@/lib/speech";

type Step = "upload" | "setup" | "session" | "report" | "voice";
/** What the candidate chose on the landing page. */
type Practice = "structured" | "voice";

const STEPS: { id: Step; label: string }[] = [
  { id: "upload", label: "Resume" },
  { id: "setup", label: "Setup" },
  { id: "session", label: "Interview" },
  { id: "report", label: "Report" },
];

/** Longest the browser waits for one of this app's API routes (the server gives up on the AI sooner). */
const REQUEST_TIMEOUT_MS = 150_000;

async function post<T>(url: string, body: BodyInit | object): Promise<T> {
  const isForm = body instanceof FormData;
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      // The user's own AI key (if set) rides along in x-ai-* headers.
      headers: isForm ? aiHeaders() : { "Content-Type": "application/json", ...aiHeaders() },
      body: isForm ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    throw new Error(timedOut ? "The server took too long to answer. Try again, or ask for fewer questions." : "Could not reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
  return data as T;
}

const scoreTone = (score: number) =>
  score >= 4 ? "text-success bg-success/10" : score >= 2.5 ? "text-warning bg-warning/10" : "text-danger bg-danger/10";

function Spinner() {
  return (
    <svg className="size-4 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Splits a prompt into a title and any fenced code / extra paragraphs that follow it. */
function parsePrompt(prompt: string): { title: string; blocks: { kind: "code" | "text"; value: string }[] } {
  const parts = prompt.split(/```[\w+-]*\n?([\s\S]*?)```/g);
  const blocks: { kind: "code" | "text"; value: string }[] = [];
  parts.forEach((p, k) => {
    const value = k % 2 ? p.replace(/\n$/, "") : p.trim();
    if (value) blocks.push({ kind: k % 2 ? "code" : "text", value });
  });
  const first = blocks[0]?.kind === "text" ? blocks.shift()!.value : "";
  return { title: first || prompt.replace(/```[\s\S]*?```/g, "").trim() || "Question", blocks };
}

/** Renders `inline code` spans. */
function Inline({ text }: { text: string }) {
  return (
    <>
      {text.split(/`([^`]+)`/g).map((t, k) =>
        k % 2 ? (
          <code key={k} className="rounded bg-surface-2 px-1.5 py-0.5 font-mono text-[0.9em]">
            {t}
          </code>
        ) : (
          t
        ),
      )}
    </>
  );
}

/* ---------- Privacy: resume details are blurred until the user reveals them ---------- */
const PrivacyContext = createContext<{ shown: boolean; toggle: () => void }>({ shown: false, toggle: () => {} });

/** Blurs its content while resume details are hidden. Content is also hidden from screen readers. */
function Private({
  children,
  label = "Hidden",
  className = "",
  block = false,
}: {
  children: ReactNode;
  label?: string;
  className?: string;
  block?: boolean;
}) {
  const { shown } = useContext(PrivacyContext);
  const Tag = block ? "div" : "span";
  if (shown) return <Tag className={className}>{children}</Tag>;
  return (
    <Tag className={`relative ${className}`}>
      <Tag aria-hidden="true" className="pointer-events-none select-none blur-[6px]">
        {children}
      </Tag>
      <span className="sr-only">{label}</span>
    </Tag>
  );
}

function PrivacyToggle({ compact = false }: { compact?: boolean }) {
  const { shown, toggle } = useContext(PrivacyContext);
  return (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={shown}
      title={shown ? "Hide resume details" : "Show resume details"}
      className={compact ? "btn-secondary min-w-11 px-3!" : "btn-secondary min-h-9! px-3! text-xs"}
    >
      {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      <span className={compact ? "sr-only sm:not-sr-only" : ""}>{shown ? "Hide resume" : "Show resume"}</span>
    </button>
  );
}

/* ---------- Shell ---------- */
export default function InterviewApp() {
  const [step, setStep] = useState<Step>("upload");
  const [practice, setPractice] = useState<Practice>("structured");
  const [showPrivate, setShowPrivate] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [resumeText, setResumeText] = useState("");
  const [options, setOptions] = useState<SetupOptions>({
    role: "Full-Stack Developer",
    level: "mid",
    mode: "both",
    count: 10,
    jobDescription: "",
    timePerQuestion: 120,
    focusSkills: [],
    kinds: ["technical", "behavioral", "coding"],
    codingCount: 1,
    perSkill: false,
    skillCounts: {},
    behavioralCount: DEFAULT_PER_SKILL,
    interviewer: "business-f",
    voiceURI: "",
    speechRate: 1,
    interviewerPose: "stand",
  });
  const [questions, setQuestions] = useState<Question[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  /** History view: the list, or one past report. Shown instead of the current step, which keeps its state. */
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewing, setViewing] = useState<HistoryEntry | null>(null);
  const [finishedAt, setFinishedAt] = useState(0);
  /** A share link in the address bar (#s=… or #r=…): shown instead of the app, behind its access code. */
  const [shared, setShared] = useState<ShareTarget | null>(null);
  /** The job JobMate sent to practice for, if any. */
  const [job, setJob] = useState<JobHandoff | null>(null);

  useEffect(() => {
    const load = () => {
      setShared(shareTarget(location.hash));
      const sent = jobFromHash(location.hash);
      if (!sent) return;
      setJob(sent);
      setOptions((o) => ({ ...o, role: sent.role, level: sent.level ?? o.level, jobDescription: sent.jobDescription }));
      // Keep the job post out of the address bar, the history and analytics.
      history.replaceState(null, "", location.pathname + location.search);
    };
    load();
    window.addEventListener("hashchange", load);
    return () => window.removeEventListener("hashchange", load);
  }, []);

  const clearJob = () => {
    setJob(null);
    setOptions((o) => ({ ...o, jobDescription: "" }));
  };

  const leaveShared = () => {
    history.replaceState(null, "", location.pathname + location.search);
    setShared(null);
  };

  const closeHistory = () => {
    setHistoryOpen(false);
    setViewing(null);
  };

  const reset = () => {
    closeHistory();
    setStep("upload");
    setProfile(null);
    setQuestions([]);
    setResults([]);
    setError("");
  };

  async function handleUpload(form: FormData) {
    setBusy(true);
    setError("");
    try {
      const data = await post<{ profile: Profile; resumeText: string }>("/api/resume", form);
      setProfile(data.profile);
      setResumeText(data.resumeText);
      // A job from JobMate already set the role.
      if (data.profile.headline && !job) setOptions((o) => ({ ...o, role: data.profile.headline }));
      setStep(practice === "voice" ? "voice" : "setup");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Upload failed";
      setError(msg);
      notifyError("Couldn't read your resume", msg);
    } finally {
      setBusy(false);
    }
  }

  async function startSession() {
    if (!profile) return;
    setBusy(true);
    setError("");
    try {
      const data = await post<{ questions: Question[]; source: string; reason?: string; aiError?: AIProblem | null; note?: string }>("/api/questions", {
        profile,
        resumeText,
        options: optionsForRole(options),
      });
      if (!data.questions.length) throw new Error("No questions could be generated for these settings. Try adding another question type.");
      setQuestions(data.questions);
      setResults([]);
      // A key problem pops up as a toast (with an AI settings button) and the banner says what it means here.
      if (data.aiError) reportAI(data.aiError);
      else if (data.source === "ai") reportAI(null);
      const why = data.aiError ? `${describeAIProblem(data.aiError).title}.` : data.reason || "";
      setNotice(
        data.source === "ai"
          ? [data.aiError && `${describeAIProblem(data.aiError).title}.`, data.note].filter(Boolean).join(" ")
          : `Using the offline question bank, so questions are less tailored. ${why} ${data.note || ""}`.trim(),
      );
      setStep("session");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not generate questions";
      setError(msg);
      notifyError("Couldn't prepare your questions", msg);
    } finally {
      setBusy(false);
    }
  }

  /** Which view is on screen; drives the main width and the step transition. */
  const view = shared ? "shared" : historyOpen ? (viewing ? "past" : "history") : step;
  const viewKey = shared ? `shared:${shared.kind === "short" ? shared.id : shared.data.slice(0, 64)}` : viewing ? `past:${viewing.id}` : view;

  return (
    <PrivacyContext.Provider value={{ shown: showPrivate, toggle: () => setShowPrivate((v) => !v) }}>
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-40 border-b border-glass-border bg-glass shadow-[var(--glass-highlight)] backdrop-blur-xl backdrop-saturate-150 print:hidden">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <LogoMark />
            <span className="hidden font-display text-[17px] font-semibold tracking-tight min-[420px]:inline sm:text-lg">MockMate</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <AISettingsButton />
            <HistoryButton open={historyOpen} onClick={() => (historyOpen ? closeHistory() : (setViewing(null), setHistoryOpen(true)))} />
            <PrivacyToggle compact />
            <ThemeToggle />
            {step !== "upload" && !historyOpen && !shared && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button className="btn-secondary min-w-11 px-3! sm:px-4!" onClick={reset}>
                    <RotateCcw className="size-4 sm:hidden" aria-hidden="true" />
                    <span className="sr-only sm:not-sr-only">Start over</span>
                  </button>
                </TooltipTrigger>
                <TooltipContent sideOffset={6}>Start over with a new resume</TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
      </header>

      <main
        id="main"
        className={cn(
          "mx-auto w-full flex-1 px-4 py-6 transition-[max-width] duration-300 ease-out sm:px-6 sm:py-10",
          view === "upload" || view === "setup" || view === "voice" || (view === "session" && options.interviewer !== "off")
            ? "max-w-6xl"
            : view === "report" || view === "past" || view === "shared"
              ? "max-w-5xl"
              : "max-w-3xl",
        )}
      >
        {!shared && !historyOpen && step !== "voice" && <Stepper current={step} />}

        {!shared && !historyOpen && error && (
          <p role="alert" className="mb-4 rounded-control border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            {error}
          </p>
        )}

        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={viewKey} {...pageTransition}>
        {shared ? (
          <SharedView key={shared.kind === "short" ? shared.id : shared.data.slice(0, 64)} target={shared} onLeave={leaveShared} />
        ) : historyOpen ? (
          viewing ? (
            <PastReport entry={viewing} onBack={() => setViewing(null)} />
          ) : (
            <HistoryStep onOpen={setViewing} onClose={closeHistory} />
          )
        ) : (
        <>
        {step === "upload" && job && (
          <Card className="mb-6 flex-row flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="min-w-0 text-sm break-words">
              Practicing for <strong className="font-semibold">{job.role}</strong>
              {job.company && ` at ${job.company}`}. Add your resume to start.
            </p>
            <Button variant="ghost" className="min-h-11" onClick={clearJob}>
              <X aria-hidden="true" />
              Remove job
            </Button>
          </Card>
        )}
        {step === "upload" && <UploadStep busy={busy} onSubmit={handleUpload} practice={practice} onPractice={setPractice} />}
        {step === "voice" && profile && (
          <VoiceInterview profile={profile} resumeText={resumeText} role={options.role} level={options.level} jobDescription={options.jobDescription} onExit={() => setStep("upload")} />
        )}
        {step === "setup" && profile && (
          <SetupStep profile={profile} options={options} setOptions={setOptions} busy={busy} onStart={startSession} />
        )}
        {step === "session" && (
          <SessionStep
            questions={questions}
            options={options}
            background={
              profile
                ? { headline: profile.headline, skills: profile.skills.slice(0, 15), recentRole: profile.roles[0] && { title: profile.roles[0].title, company: profile.roles[0].company } }
                : undefined
            }
            notice={notice}
            onDone={(r) => {
              setResults(r);
              setFinishedAt(Date.now());
              setStep("report");
              // Only a finished interview with a final result goes into history.
              saveSession({ role: options.role, level: options.level, kinds: options.kinds, results: r })
                .then((saved) => {
                  if (!saved) return;
                  if (saved.fellBack) toast.warning("Saved on this device only", { description: "Online history couldn't be reached.", duration: 6000 });
                  else toast.success("Saved to your history", { description: saved.where === "online" ? "Saved online." : "Saved on this device.", duration: 4000 });
                })
                .catch(() => notifyError("Couldn't save to history", "Your browser blocked storage. The report is still shown here."));
            }}
          />
        )}
        {step === "report" && (
          <ReportStep
            results={results}
            actions={
              <>
                <motion.button className="btn-primary" onClick={() => setStep("setup")} {...press}>
                  Practice again
                </motion.button>
                <ShareButton report={{ role: options.role, level: options.level, createdAt: finishedAt, results }} />
                <button className="btn-secondary" onClick={() => window.print()}>
                  Save as PDF
                </button>
                <button className="btn-secondary" onClick={reset}>
                  Use another resume
                </button>
              </>
            }
          />
        )}
        </>
        )}
          </motion.div>
        </AnimatePresence>
      </main>

      {/* The button that started the work announces it, so this is only visual. */}
      {busy && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4" aria-hidden="true">
          <MascotSays pose="think" className="glass rounded-2xl bg-surface! p-3">
            {step === "upload" ? "Reading your resume…" : "Writing your questions…"}
          </MascotSays>
        </div>
      )}

      <footer className="px-4 py-6 text-center text-xs text-muted-foreground print:hidden">
        Your resume is processed only to generate questions and is not stored. Finished reports are kept in this browser, or in our database when online history is on. We count visits with a random browser ID, a scrambled IP address and Google Analytics.
      </footer>
    </div>
    </PrivacyContext.Provider>
  );
}

function Stepper({ current }: { current: Step }) {
  const idx = STEPS.findIndex((s) => s.id === current);
  return (
    <nav aria-label="Progress" className="mb-6 print:hidden sm:mb-8">
      <ol className="flex items-center gap-1.5 sm:gap-2">
        {STEPS.map((s, n) => {
          const done = n < idx;
          const active = n === idx;
          return (
            <li key={s.id} className={cn("flex items-center gap-1.5 sm:gap-2", n < STEPS.length - 1 && "flex-1")} aria-current={active ? "step" : undefined}>
              <span
                className={cn(
                  "relative inline-flex shrink-0 items-center gap-2 rounded-full border p-1 transition-colors duration-200 sm:pr-3.5",
                  active
                    ? "border-transparent text-fg"
                    : done
                      ? "border-border bg-surface text-fg"
                      : "border-border bg-transparent text-muted-foreground",
                )}
              >
                {/* One highlight that glides to the active step (a layout animation; instant with reduced motion). */}
                {active && (
                  <motion.span
                    layoutId="stepper-active"
                    className="absolute -inset-px rounded-full border border-brand/30 bg-brand-soft shadow-xs"
                    transition={transition.layout}
                    aria-hidden="true"
                  />
                )}
                <span
                  className={cn(
                    "relative grid size-7 place-items-center rounded-full font-mono text-[11px] font-semibold tabular-nums transition-colors duration-200",
                    active ? "bg-brand text-on-brand" : done ? "bg-success text-on-brand" : "bg-surface-2 text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-3.5" strokeWidth={3} aria-hidden="true" /> : String(n + 1).padStart(2, "0")}
                  {done && <span className="sr-only">Done: </span>}
                </span>
                <span className={cn("relative hidden text-sm sm:inline", active ? "font-semibold" : "font-medium")}>{s.label}</span>
              </span>
              {n < STEPS.length - 1 && (
                <span className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true">
                  <span
                    className={cn(
                      "absolute inset-y-0 left-0 bg-success transition-[width] duration-300 ease-out",
                      done ? "w-full" : "w-0",
                    )}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-sm font-medium sm:hidden">
        Step {idx + 1} of {STEPS.length}: {STEPS[idx].label}
      </p>
    </nav>
  );
}

/* ---------- Upload ---------- */
const MAX_BYTES = 5 * 1024 * 1024;

const PRACTICE: { id: Practice; title: string; text: string; icon: typeof AudioLines }[] = [
  { id: "structured", title: "Structured interview", text: "Questions on screen, a timer, coding challenges and a scored report.", icon: ListChecks },
  { id: "voice", title: "Live voice conversation", text: "Talk naturally with an AI interviewer who listens and follows up. Needs an OpenAI key.", icon: AudioLines },
];

/** Landing: how to practice. */
function PracticePicker({ value, onChange }: { value: Practice; onChange: (p: Practice) => void }) {
  return (
    <fieldset>
      <legend className="label">How do you want to practice?</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {PRACTICE.map(({ id, title, text, icon: Icon }) => (
          <label key={id} className={choiceCard(value === id, "items-start p-4")}>
            <input type="radio" name="practice" value={id} checked={value === id} onChange={() => onChange(id)} className="sr-only" />
            <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", value === id ? "bg-brand text-on-brand" : "bg-surface-2 text-brand")} aria-hidden="true">
              <Icon className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold">{title}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function UploadStep({
  busy,
  onSubmit,
  practice,
  onPractice,
}: {
  busy: boolean;
  onSubmit: (f: FormData) => void;
  practice: Practice;
  onPractice: (p: Practice) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [drag, setDrag] = useState(false);
  const [fileError, setFileError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const ai = useAISettings();
  const ready = !!file || text.trim().length >= 50;

  function accept(f: File | null | undefined) {
    setFileError("");
    if (!f) return;
    if (!/\.(pdf|docx|txt)$/i.test(f.name)) return setFileError("Please choose a PDF, DOCX or TXT file.");
    if (f.size > MAX_BYTES) return setFileError("That file is larger than 5 MB.");
    setFile(f);
  }

  /** "Try sample resume": sends the fictional sample as pasted text, through the same path as a real upload. */
  function trySample() {
    const fd = new FormData();
    fd.set("text", SAMPLE_RESUME);
    onSubmit(fd);
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:gap-12">
      <div className="min-w-0 space-y-8 lg:col-span-7">
        <Hero />

        <motion.div initial={{ opacity: 0, y: DISTANCE.md }} animate={{ opacity: 1, y: 0 }} transition={{ ...transition.slow, delay: 0.16 }}>
          <Card className="gap-0 overflow-hidden py-0 shadow-[var(--card-shadow)]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const fd = new FormData();
                if (file) fd.set("file", file);
                fd.set("text", text);
                onSubmit(fd);
              }}
            >
              <div className="space-y-5 p-4 sm:p-6">
                <PracticePicker value={practice} onChange={onPractice} />
                <motion.div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    accept(e.dataTransfer.files?.[0]);
                  }}
                  animate={{ scale: drag ? 1.015 : 1 }}
                  whileHover={file ? undefined : { scale: 1.005 }}
                  transition={transition.fast}
                  className={cn(
                    "rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors duration-200 sm:px-8 sm:py-10",
                    drag ? "border-brand bg-brand-soft" : "border-input/45 bg-surface-2/50 hover:border-brand/55 hover:bg-brand-soft/40",
                  )}
                >
                  {file ? (
                    <motion.div className="flex flex-wrap items-center justify-center gap-2" variants={fade} initial="hidden" animate="show">
                      <span className="inline-flex min-h-11 max-w-full items-center gap-2.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium shadow-xs">
                        <FileText className="size-4 shrink-0 text-brand" aria-hidden="true" />
                        <span className="min-w-0 truncate">
                          <Private label="File name hidden">{file.name}</Private>
                        </span>
                      </span>
                      <button
                        type="button"
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-3 text-sm font-medium text-brand transition-colors hover:bg-brand-soft"
                        onClick={() => {
                          setFile(null);
                          if (inputRef.current) inputRef.current.value = "";
                        }}
                      >
                        <X className="size-4" aria-hidden="true" />
                        Remove
                      </button>
                    </motion.div>
                  ) : (
                    <>
                      <motion.span
                        className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/10"
                        animate={{ y: drag ? -3 : 0 }}
                        transition={transition.fast}
                        aria-hidden="true"
                      >
                        <CloudUpload className="size-6" />
                      </motion.span>
                      <p className="mt-4 font-display text-lg font-semibold tracking-tight">Drag and drop your resume here</p>
                      <p className="mt-1 text-sm text-muted-foreground">PDF, DOCX or TXT, up to 5 MB</p>
                    </>
                  )}
                  <input
                    ref={inputRef}
                    id="resume-file"
                    type="file"
                    accept=".pdf,.docx,.txt"
                    className="peer sr-only"
                    onChange={(e) => accept(e.target.files?.[0])}
                  />
                  {!file && (
                    <div className="mt-5 flex flex-col items-stretch justify-center gap-2 peer-focus-visible:[&>label]:outline-2 peer-focus-visible:[&>label]:outline-offset-2 peer-focus-visible:[&>label]:outline-ring min-[400px]:flex-row min-[400px]:items-center">
                      <label htmlFor="resume-file" className={cn(buttonVariants({ variant: "outline" }), "h-11 cursor-pointer rounded-control px-5 font-semibold")}>
                        Browse files
                      </label>
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11 rounded-control px-4 font-semibold text-brand hover:bg-brand-soft hover:text-brand"
                        disabled={busy}
                        onClick={trySample}
                      >
                        <Sparkles aria-hidden="true" />
                        Try sample resume
                      </Button>
                    </div>
                  )}
                </motion.div>
                {fileError && (
                  <p role="alert" className="text-sm text-danger">
                    {fileError}
                  </p>
                )}

                <details className="group rounded-xl border border-border transition-colors open:bg-surface-2/40">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-2 text-sm font-medium text-brand [&::-webkit-details-marker]:hidden">
                    Or paste your resume text instead
                    <ChevronDown className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="px-4 pb-4">
                    <label htmlFor="resume-text" className="label mt-1">
                      Resume text
                    </label>
                    <textarea
                      id="resume-text"
                      className="field h-36 resize-y"
                      placeholder="Paste your resume here…"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </div>
                </details>

                {!ai?.key && (
                  <div className="flex flex-col gap-3 rounded-xl border border-brand/20 bg-brand-soft p-4 text-sm sm:flex-row sm:items-center sm:gap-4">
                    <span className="hidden size-9 shrink-0 place-items-center rounded-lg bg-surface text-brand shadow-xs sm:grid" aria-hidden="true">
                      <KeyRound className="size-4" />
                    </span>
                    <p className="flex-1">
                      <b>Add your own AI key</b> for questions tailored to your resume and detailed feedback.{" "}
                      <span className="text-muted-foreground">Gemini and Groq have free tiers. Without a key, a built-in question bank is used.</span>
                    </p>
                    <button type="button" className="btn-secondary shrink-0" onClick={openAISettings}>
                      Add AI key
                    </button>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse gap-3 border-t border-border bg-surface-2/50 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <p className="text-center text-sm text-muted-foreground sm:text-left">
                  {ready ? (
                    <span className="inline-flex items-center gap-1.5 font-medium text-fg">
                      <Check className="size-4 text-success" aria-hidden="true" />
                      Resume ready
                    </span>
                  ) : (
                    "Upload or paste your resume to continue"
                  )}
                </p>
                <MotionButton
                  type="submit"
                  size="lg"
                  className="h-11 w-full rounded-control px-5 font-semibold shadow-xs sm:w-auto"
                  disabled={busy || !ready}
                  {...press}
                >
                  {busy ? (
                    <>
                      <Spinner /> Reading your resume…
                    </>
                  ) : (
                    <>
                      Continue to Setup
                      <ArrowRight aria-hidden="true" />
                    </>
                  )}
                </MotionButton>
              </div>
            </form>
          </Card>
        </motion.div>
      </div>

      <div className="min-w-0 lg:col-span-5">
        <div className="lg:sticky lg:top-24">
          <SessionPreview />
        </div>
      </div>
    </div>
  );
}

/**
 * A short value that cross-fades when it changes (counts, labels in the summary).
 * The animated copy is aria-hidden; screen readers get one plain copy, so live regions never read it twice.
 */
function Swap({ value, className }: { value: ReactNode; className?: string }) {
  const key = typeof value === "string" || typeof value === "number" ? String(value) : undefined;
  return (
    <span className={cn("relative inline-block", className)}>
      <span className="sr-only">{value}</span>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span
          key={key}
          aria-hidden="true"
          className="block truncate"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4, transition: transition.exit }}
          transition={transition.fast}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/* ---------- Setup ---------- */
/** Shows or hides a block with a short height + fade (instant when the user prefers reduced motion). */
function Reveal({ show, children }: { show: boolean; children: ReactNode }) {
  const reduce = useReduceMotion();
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="reveal"
          initial={{ height: 0, opacity: 0, overflow: "hidden" }}
          animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
          exit={{ height: 0, opacity: 0, overflow: "hidden" }}
          transition={reduce ? { duration: 0 } : transition.base}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Segmented<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className={`grid gap-2 ${options.length === 4 ? "grid-cols-2 sm:grid-cols-4" : "sm:grid-cols-3"}`}>
        {options.map((o) => {
          const on = value === o.value;
          return (
            <label key={o.value} className={choiceCard(on, "items-center")}>
              <input type="radio" name={legend} className="sr-only" checked={on} onChange={() => onChange(o.value)} />
              <RadioDot on={on} />
              <span className="min-w-0">
                <span className="block font-medium">{o.label}</span>
                {o.hint && <span className="block text-xs text-muted-foreground">{o.hint}</span>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const KINDS: { value: QuestionKind; label: string; hint: string; icon: typeof Network }[] = [
  { value: "technical", label: "Technical", hint: "Concepts, scenarios, system design", icon: Network },
  { value: "behavioral", label: "Behavioral", hint: "STAR stories about your experience", icon: MessageCircle },
  { value: "coding", label: "Coding", hint: "Write code and run tests", icon: CodeXml },
];

/** `it`: the target role is an IT role. Otherwise Coding is disabled and Technical means job knowledge. */
function KindPicker({ value, onChange, it }: { value: QuestionKind[]; onChange: (v: QuestionKind[]) => void; it: boolean }) {
  const toggle = (k: QuestionKind) =>
    onChange(value.includes(k) ? value.filter((x) => x !== k) : KINDS.map((x) => x.value).filter((x) => x === k || value.includes(x)));
  return (
    <fieldset>
      <legend className="label">Question types</legend>
      <p className="hint mt-0! mb-2.5">{it ? "Pick one or more. Choose only Coding for a pure coding round." : "Pick one or more. Questions are matched to your target role."}</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {KINDS.map((k) => {
          const on = value.includes(k.value);
          const Icon = k.icon;
          const off = k.value === "coding" && !it;
          const hint = off ? "Only for IT roles" : k.value === "technical" && !it ? "Job knowledge and real work situations" : k.hint;
          return (
            <label key={k.value} className={cn(choiceCard(on, "items-start sm:flex-col sm:gap-2.5 sm:p-4"), off && "cursor-not-allowed opacity-55")}>
              <input type="checkbox" className="sr-only" checked={on} disabled={off} onChange={() => toggle(k.value)} />
              <span className="flex shrink-0 items-center justify-between sm:w-full">
                <span
                  aria-hidden="true"
                  className={cn(
                    "grid size-9 place-items-center rounded-lg transition-colors duration-150",
                    on ? "bg-brand text-on-brand" : "bg-surface-2 text-muted-foreground",
                  )}
                >
                  <Icon className="size-[18px]" />
                </span>
                <CheckBox on={on} className="hidden sm:grid" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{k.label}</span>
                <span className="block text-xs text-muted-foreground">{hint}</span>
              </span>
              <CheckBox on={on} className="mt-0.5 sm:hidden" />
            </label>
          );
        })}
      </div>
      {value.length === 0 && (
        <p role="alert" className="mt-2 text-sm text-danger">
          Choose at least one question type.
        </p>
      )}
    </fieldset>
  );
}

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm transition-colors duration-150 pointer-fine:min-h-9",
    on ? "border-brand/40 bg-brand-soft font-medium text-brand" : "border-border bg-surface text-fg hover:border-fg/25 hover:bg-surface-2",
  );

function FocusPicker({ it, skills, value, onChange }: { it: boolean; skills: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const [custom, setCustom] = useState("");
  const [showAll, setShowAll] = useState(false);
  const all = [...skills, ...value.filter((v) => !skills.includes(v))];
  // Selected skills (including ones the user just added) are never hidden behind "+N more".
  const visible = showAll ? all : all.filter((s, i) => i < 14 || value.includes(s));
  const hidden = all.length - visible.length;
  const toggle = (s: string) => onChange(value.includes(s) ? value.filter((x) => x !== s) : [...value, s]);
  const add = () => {
    const s = custom.trim();
    if (s && !value.some((v) => v.toLowerCase() === s.toLowerCase())) onChange([...value, s]);
    setCustom("");
  };
  return (
    <fieldset>
      <legend className="label">What do you want to practice?</legend>
      <p className="hint mt-0! mb-2.5">
        {value.length ? `Focused on ${value.length} skill${value.length > 1 ? "s" : ""}.` : it ? "All resume skills. Tap to focus on specific languages or tools." : "Everything the role needs. Tap or add a skill to focus on it."}
      </p>
      <div className="relative flex flex-wrap gap-2">
        <motion.button
          layout="position"
          transition={transition.layout}
          type="button"
          aria-pressed={value.length === 0}
          onClick={() => onChange([])}
          className={cn(
            "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors duration-150 pointer-fine:min-h-9",
            value.length === 0 ? "border-brand bg-brand text-on-brand" : "border-border bg-surface hover:bg-surface-2",
          )}
        >
          {value.length === 0 && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
          All skills
        </motion.button>
        {/* popLayout: a removed chip leaves the flow at once, so the others glide into place while it fades. */}
        <AnimatePresence initial={false} mode="popLayout">
          {visible.map((s) => {
            const on = value.includes(s);
            return (
              <motion.button
                key={s}
                layout="position"
                type="button"
                aria-pressed={on}
                onClick={() => toggle(s)}
                className={chip(on)}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92, transition: transition.exit }}
                transition={transition.fast}
              >
                {on && <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
                {s}
              </motion.button>
            );
          })}
        </AnimatePresence>
        {(showAll ? all.length > 14 : hidden > 0) && (
          <motion.button
            layout="position"
            transition={transition.layout}
            type="button"
            onClick={() => setShowAll(!showAll)}
            className="inline-flex min-h-11 items-center rounded-full border border-dashed border-input/60 px-3.5 text-sm font-medium text-brand transition-colors hover:bg-brand-soft pointer-fine:min-h-9"
          >
            {showAll ? "Show less" : `+${hidden} more`}
          </motion.button>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <label htmlFor="custom-skill" className="sr-only">
          {it ? "Add a language or skill" : "Add a skill"}
        </label>
        <input
          id="custom-skill"
          className="field"
          autoComplete="off"
          placeholder={it ? "Add another, e.g. Python, Go, SQL" : "Add a skill, e.g. Customer service, Bookkeeping"}
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <button type="button" className="btn-secondary shrink-0 px-4!" onClick={add} disabled={!custom.trim()}>
          <Plus className="size-4" aria-hidden="true" />
          Add
        </button>
      </div>
    </fieldset>
  );
}

/** Must stay within MAX_QUESTIONS (lib/plan.ts). */
const QUESTION_COUNTS = [3, 5, 8, 10, 15, 20, 25, 30, 40, 50];

const TIMERS = [
  { value: 0, label: "Off" },
  { value: 30, label: "30 seconds" },
  { value: 60, label: "1 minute" },
  { value: 120, label: "2 minutes" },
  { value: 180, label: "3 minutes" },
  { value: 300, label: "5 minutes" },
];

const LEVELS: { value: Level; label: string; hint: string }[] = [
  { value: "junior", label: "Junior", hint: "0-2 years" },
  { value: "mid", label: "Mid", hint: "2-5 years" },
  { value: "senior", label: "Senior", hint: "5+ years" },
];

/** Per-skill mode: a − / + counter for each focus skill, plus behavioral, with a live total. */
function SkillCounts({ options, setOptions }: { options: SetupOptions; setOptions: (o: SetupOptions) => void }) {
  const total = questionTotal(options);
  const countOf = (skill: string | null) => (skill === null ? options.behavioralCount : (options.skillCounts[skill] ?? DEFAULT_PER_SKILL));
  const setCount = (skill: string | null, n: number) =>
    setOptions(skill === null ? { ...options, behavioralCount: n } : { ...options, skillCounts: { ...options.skillCounts, [skill]: n } });
  const rows: (string | null)[] = [...options.focusSkills, ...(options.kinds.includes("behavioral") ? [null] : [])];
  const reduce = useReduceMotion();
  const stepBtn =
    "grid size-11 shrink-0 place-items-center text-fg transition-colors hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent pointer-fine:size-9";
  return (
    <fieldset>
      <legend className="label">Questions per skill</legend>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
        <AnimatePresence initial={false}>
        {rows.map((skill) => {
          const n = countOf(skill);
          const name = skill ?? "Behavioral";
          return (
            // Rows open and close as skills are added or removed (height is instant with reduced motion).
            <motion.li
              key={name}
              className="overflow-hidden"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0, transition: reduce ? { duration: 0 } : transition.exit }}
              transition={reduce ? { duration: 0 } : transition.base}
            >
            <div className="flex items-center gap-3 py-1.5 pr-1.5 pl-3.5">
              <span className={`min-w-0 flex-1 truncate text-sm ${n ? "font-medium" : "text-muted-foreground line-through"}`}>{name}</span>
              <span className="inline-flex items-center overflow-hidden rounded-control border border-border bg-surface">
                <button type="button" className={stepBtn} aria-label={`Fewer ${name} questions`} disabled={n <= 0} onClick={() => setCount(skill, n - 1)}>
                  <Minus className="size-4" aria-hidden="true" />
                </button>
                <output
                  className="grid h-11 w-9 place-items-center overflow-hidden border-x border-border text-sm font-semibold tabular-nums pointer-fine:h-9"
                  aria-live="polite"
                  aria-label={`${name} questions`}
                >
                  <Swap value={n} />
                </output>
                <button
                  type="button"
                  className={stepBtn}
                  aria-label={`More ${name} questions`}
                  disabled={n >= MAX_PER_SKILL || total >= MAX_QUESTIONS}
                  onClick={() => setCount(skill, n + 1)}
                >
                  <Plus className="size-4" aria-hidden="true" />
                </button>
              </span>
            </div>
            </motion.li>
          );
        })}
        </AnimatePresence>
      </ul>
      <p className="hint">
        Total: <Swap value={total} className="font-bold text-fg tabular-nums" /> question{total === 1 ? "" : "s"} (up to {MAX_PER_SKILL} per skill, {MAX_QUESTIONS} in all). Set a skill to 0 to skip it.
      </p>
    </fieldset>
  );
}

/** One titled, numbered group of setup controls. */
function SetupSection({ n, id, title, description, children }: { n: number; id: string; title: string; description: string; children: ReactNode }) {
  return (
    // Staggered in by SetupStep's column; a section that appears later (Skills focus) fades up on its own.
    <motion.section aria-labelledby={`${id}-title`} className="card space-y-5" variants={fadeUp}>
      <header className="flex items-start gap-3">
        <span
          className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-soft font-mono text-xs font-semibold text-brand tabular-nums"
          aria-hidden="true"
        >
          {String(n).padStart(2, "0")}
        </span>
        <div className="min-w-0">
          <h2 id={`${id}-title`} className="font-display text-lg leading-tight font-semibold tracking-tight">
            {title}
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
        </div>
      </header>
      {children}
    </motion.section>
  );
}

/** The analyzed resume: name, headline and detected skills, blurred until revealed. */
function ResumeSummary({ profile, className }: { profile: Profile; className?: string }) {
  return (
    <section className={className} aria-label="Your profile">
      <div className="flex items-center justify-between gap-3">
        <p className="inline-flex items-center gap-1.5 font-mono text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <FileText className="size-3.5 text-brand" aria-hidden="true" />
          Resume analyzed
        </p>
        <PrivacyToggle />
      </div>
      <p className="mt-2 font-display text-xl leading-tight font-semibold tracking-tight">
        <Private label="Name hidden">{profile.name}</Private>
      </p>
      <p className="text-sm text-muted-foreground">
        <Private label="Headline hidden">
          {profile.headline}
          {profile.yearsExperience ? ` · ${profile.yearsExperience}+ years` : ""}
        </Private>
      </p>
      <Private label="Skills hidden" className="mt-3" block>
        <ul className="flex flex-wrap gap-1.5" aria-label="Detected skills">
          {profile.skills.slice(0, 20).map((s) => (
            <li key={s} className="badge border-brand/15 bg-brand-soft! text-brand!">
              {s}
            </li>
          ))}
          {profile.skills.length > 20 && <li className="badge">+{profile.skills.length - 20} more</li>}
        </ul>
      </Private>
    </section>
  );
}

/** The setup as it applies to the target role: no coding challenges outside IT. */
function optionsForRole(o: SetupOptions): SetupOptions {
  return isITRole(o.role) ? o : { ...o, kinds: o.kinds.filter((k) => k !== "coding") };
}

function SetupStep(props: {
  profile: Profile;
  options: SetupOptions;
  setOptions: (o: SetupOptions) => void;
  busy: boolean;
  onStart: () => void;
}) {
  const { profile, setOptions, busy, onStart } = props;
  // Starts open when JobMate sent a job description, so it can be checked.
  const [jdOpen] = useState(() => !!props.options.jobDescription);
  const it = isITRole(props.options.role);
  // What this role allows. Edits go to the user's own options, so Coding comes back if the role changes back to IT.
  const options = optionsForRole(props.options);
  const set = <K extends keyof SetupOptions>(k: K, v: SetupOptions[K]) => setOptions({ ...props.options, [k]: v });
  const setKinds = (v: QuestionKind[]) => set("kinds", !it && props.options.kinds.includes("coding") ? [...v, "coding"] : v);
  const has = (k: QuestionKind) => options.kinds.includes(k);
  const hasQuestions = has("technical") || has("behavioral");
  const needsFocus = has("technical") || has("coding");
  const total = questionTotal(options) + (has("coding") ? options.codingCount : 0);
  const aiReady = !!useAISettings()?.key;
  const canPlan = has("technical") && options.focusSkills.length > 0;
  const planOn = usesSkillPlan(options);
  const bigSetHint =
    questionTotal(options) > 20 ? (
      <p className="hint">
        {aiReady
          ? "Large sets are written in batches, so preparing them takes a little longer."
          : "Without your own AI key, the offline bank has about 20 questions, so you may get fewer."}
      </p>
    ) : null;

  const disabled = busy || !options.role.trim() || options.kinds.length === 0 || total === 0;
  // Rough length: the timer per question (2 minutes when off); coding challenges get 3× that.
  const per = options.timePerQuestion || 120;
  const minutes = Math.max(1, Math.round((questionTotal(options) * per + (has("coding") ? options.codingCount * per * 3 : 0)) / 60));
  const itemsText = (
    <>
      {total} item{total === 1 ? "" : "s"}
      {options.timePerQuestion > 0 && " · timed"}
    </>
  );
  const startLabel = busy ? (
    <>
      <Spinner /> Preparing your questions…
    </>
  ) : (
    <>
      Start interview
      <ArrowRight aria-hidden="true" />
    </>
  );

  const sections = ["role", "mix", ...(needsFocus ? ["skills"] : []), "settings", "interviewer"];
  const num = (id: string) => sections.indexOf(id) + 1;

  const summary: { label: string; value: ReactNode }[] = [
    { label: "Role", value: options.role.trim() || "—" },
    { label: "Level", value: LEVELS.find((l) => l.value === options.level)?.label },
    ...(hasQuestions ? [{ label: "Questions", value: questionTotal(options) }] : []),
    ...(has("coding") ? [{ label: "Coding exercises", value: options.codingCount }] : []),
    ...(needsFocus ? [{ label: "Focus", value: options.focusSkills.length ? `${options.focusSkills.length} skill${options.focusSkills.length > 1 ? "s" : ""}` : "All skills" }] : []),
    { label: "Timer", value: TIMERS.find((t) => t.value === options.timePerQuestion)?.label ?? `${options.timePerQuestion}s` },
    { label: "Interviewer", value: options.interviewer === "off" ? "Off" : avatarById(options.interviewer).name },
    { label: "Estimated time", value: total ? `~${minutes} min` : "—" },
  ];

  return (
    <form
      className="grid gap-6 lg:grid-cols-12 lg:gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        onStart();
      }}
    >
      <motion.div className="min-w-0 space-y-4 lg:col-span-7 xl:col-span-8" variants={staggerContainer(0.05)} initial="hidden" animate="show">
        <div className="flex items-center justify-between gap-3 pb-1">
          <h1 className="font-display text-3xl leading-tight font-semibold tracking-[-0.02em] sm:text-4xl">Set up your interview</h1>
          <Mascot pose="notes" className="size-20 sm:size-24" />
        </div>

        <ResumeSummary profile={profile} className="card lg:hidden" />

        <SetupSection n={num("role")} id="setup-role" title="Role & level" description="The job and seniority you're preparing for.">
          <div>
            <label htmlFor="role" className="label">
              Target role
            </label>
            <input id="role" className="field" value={options.role} onChange={(e) => set("role", e.target.value)} required />
          </div>
          <Segmented<Level> legend="Level" value={options.level} onChange={(v) => set("level", v)} options={LEVELS} />
        </SetupSection>

        <SetupSection n={num("mix")} id="setup-mix" title="Question mix" description="The kinds of questions, and how you answer them.">
          <KindPicker value={options.kinds} onChange={setKinds} it={it} />
          <Reveal show={hasQuestions}>
            <Segmented<Mode>
              legend="Answer format"
              value={options.mode}
              onChange={(v) => set("mode", v)}
              options={[
                { value: "both", label: "Mixed", hint: "Written + multiple choice" },
                { value: "interview", label: "Written", hint: "Explain in your words" },
                { value: "quiz", label: "Multiple choice", hint: "Quick quiz" },
              ]}
            />
          </Reveal>
        </SetupSection>

        {needsFocus && (
          <SetupSection n={num("skills")} id="setup-skills" title="Skills focus" description={it ? "Aim technical and coding questions at specific skills." : "Aim job-knowledge questions at specific skills."}>
            <FocusPicker it={it} skills={profile.skills} value={options.focusSkills} onChange={(v) => set("focusSkills", v)} />

            <Reveal show={canPlan}>
              <label className={choiceCard(options.perSkill, "items-start")}>
                <input type="checkbox" className="sr-only" checked={options.perSkill} onChange={(e) => set("perSkill", e.target.checked)} />
                <CheckBox on={options.perSkill} className="mt-0.5" />
                <span className="text-sm">
                  <span className="font-medium">Set a count for each skill</span>
                  <span className="block text-xs text-muted-foreground">{it ? "For example 10 React and 3 TypeScript. " : ""}Your report then shows a score for each skill.</span>
                </span>
              </label>
            </Reveal>

            <Reveal show={planOn}>
              <div>
                <SkillCounts options={props.options} setOptions={setOptions} />
                {bigSetHint}
              </div>
            </Reveal>
          </SetupSection>
        )}

        <SetupSection n={num("settings")} id="setup-settings" title="Interview settings" description="Length, timing and extra context.">
          <div className="grid gap-5 sm:grid-cols-2">
            {hasQuestions && !planOn && (
              <div>
                <label htmlFor="count" className="label">
                  {has("technical") && has("behavioral") ? "Technical + behavioral questions" : has("technical") ? "Technical questions" : "Behavioral questions"}
                </label>
                <NativeSelect id="count" value={options.count} onChange={(e) => set("count", Number(e.target.value))}>
                  {QUESTION_COUNTS.map((n) => (
                    <option key={n} value={n}>
                      {n} questions
                    </option>
                  ))}
                </NativeSelect>
                {bigSetHint}
              </div>
            )}
            {has("coding") && (
              <div>
                <label htmlFor="coding-count" className="label">
                  Coding exercises
                </label>
                <NativeSelect id="coding-count" value={options.codingCount} onChange={(e) => set("codingCount", Number(e.target.value))}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} exercise{n > 1 ? "s" : ""}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            )}
            <div className="sm:col-span-2">
              <label htmlFor="timer" className="label">
                Timer per question
              </label>
              <NativeSelect
                id="timer"
                wrapperClassName="sm:max-w-[calc(50%-0.625rem)]"
                value={options.timePerQuestion}
                onChange={(e) => set("timePerQuestion", Number(e.target.value))}
              >
                {TIMERS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </NativeSelect>
              <span className="hint">When time runs out, your answer is submitted automatically.{has("coding") && " Coding challenges get 3× this time."}</span>
            </div>
          </div>

          <details open={jdOpen} className="group rounded-xl border border-border transition-colors open:bg-surface-2/40">
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-4 py-2 text-sm font-medium text-brand [&::-webkit-details-marker]:hidden">
              Add a job description (optional)
              <ChevronDown className="size-4 shrink-0 transition-transform duration-200 group-open:rotate-180" aria-hidden="true" />
            </summary>
            <div className="px-4 pb-4">
              <label htmlFor="jd" className="label mt-1">
                Job description
              </label>
              <textarea
                id="jd"
                className="field h-32 resize-y"
                placeholder="Paste the job posting to tailor questions…"
                value={options.jobDescription}
                onChange={(e) => set("jobDescription", e.target.value)}
              />
            </div>
          </details>
        </SetupSection>

        <SetupSection n={num("interviewer")} id="setup-interviewer" title="Talking interviewer" description="An optional avatar that reads each question aloud.">
          <InterviewerPicker
            value={options.interviewer}
            voiceURI={options.voiceURI}
            rate={options.speechRate}
            pose={options.interviewerPose}
            onChange={(v) => setOptions({ ...options, ...v })}
            hideLegend
          />
        </SetupSection>

        {/* Mobile and tablet: the start button stays in reach at the bottom of the screen. */}
        <div className="sticky bottom-0 z-30 -mx-4 flex items-center gap-3 border-t border-border bg-bg/90 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:-mx-6 sm:px-6 lg:hidden">
          {options.kinds.length > 0 && (
            <p className="min-w-0 flex-1 text-sm leading-tight text-muted-foreground" aria-live="polite">
              <span className="block font-medium text-fg">{itemsText}</span>
              {total > 0 && <span className="text-xs">~{minutes} min</span>}
            </p>
          )}
          <MotionButton type="submit" size="lg" className="ml-auto h-11 rounded-control px-5 font-semibold shadow-xs" disabled={disabled} {...press}>
            {startLabel}
          </MotionButton>
        </div>
      </motion.div>

      {/* Desktop: resume, live summary and the start button, kept in view while the form scrolls. */}
      <aside className="hidden lg:col-span-5 lg:block xl:col-span-4" aria-label="Interview summary">
        <Card className="sticky top-24 max-h-[calc(100dvh-7.5rem)] gap-0 overflow-hidden py-0 shadow-[var(--card-shadow)]">
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ResumeSummary profile={profile} className="border-b border-border p-5" />
            <div className="p-5">
              <h2 className="font-mono text-xs font-medium uppercase tracking-wide text-muted-foreground">Your interview</h2>
              <dl className="mt-3 space-y-2.5 text-sm">
                {summary.map((r) => (
                  <div key={r.label} className="flex items-baseline justify-between gap-4">
                    <dt className="shrink-0 text-muted-foreground">{r.label}</dt>
                    <dd className="min-w-0 truncate text-right font-medium tabular-nums">
                      {/* The role follows typing, so it updates in place; the other values cross-fade. */}
                      {r.label === "Role" ? r.value : <Swap value={r.value} className="max-w-full align-bottom" />}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div className="space-y-2 border-t border-border bg-surface-2/50 p-5">
            <MotionButton type="submit" size="lg" className="h-11 w-full rounded-control font-semibold shadow-xs" disabled={disabled} {...press}>
              {startLabel}
            </MotionButton>
            {options.kinds.length > 0 && (
              <p className="text-center text-sm text-muted-foreground" aria-live="polite">
                {itemsText}
              </p>
            )}
          </div>
        </Card>
      </aside>
    </form>
  );
}

/* ---------- Session ---------- */
const STAR = ["Situation", "Task", "Action", "Result"];

function SessionStep({
  questions,
  options,
  background,
  notice,
  onDone,
}: {
  questions: Question[];
  options: SetupOptions;
  /** Sent with each answer so suggested answers fit this candidate. */
  background?: Background;
  notice: string;
  onDone: (r: Result[]) => void;
}) {
  const [i, setI] = useState(0);
  const [answer, setAnswer] = useState(() => questions[0]?.starterCode ?? "");
  const [results, setResults] = useState<Result[]>([]);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [busy, setBusy] = useState(false);
  const [testRun, setTestRun] = useState<RunOutcome | null>(null);
  const [running, setRunning] = useState(false);
  const answerRef = useRef(questions[0]?.starterCode ?? "");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [now, setNow] = useState(() => Date.now());
  const q = questions[i];
  const isCoding = q.type === "coding";
  const canRun = isCoding && isRunnable(q.language) && !!q.functionName && !!q.tests?.length;
  const isLast = i + 1 >= questions.length;

  // Talking interviewer: reads questions aloud; the timer waits until it finishes.
  const interviewer = options.interviewer !== "off";
  const avatar = avatarById(options.interviewer);
  const voices = useVoices();
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [caption, setCaption] = useState("");
  const [cue, setCue] = useState<Cue>(null);
  const voiceOn = interviewer && !muted && canSpeak();
  // The interview office opens with a short walk-in; questions and the timer wait until you're seated.
  const [entered, setEntered] = useState(!interviewer);
  const enteredRef = useRef(!interviewer);
  function handleEntered() {
    if (enteredRef.current) return;
    enteredRef.current = true;
    setEntered(true);
    setStartedAt(Date.now());
    setNow(Date.now());
  }
  // Safety net: never hold the interview if the 3D view can't load at all.
  useEffect(() => {
    if (entered) return;
    const id = setTimeout(handleEntered, 15_000);
    return () => clearTimeout(id);
  }, [entered]);

  function say(text: string, opts: { restartTimer?: boolean; cue?: Cue; force?: boolean } = {}) {
    setCaption(text);
    if (!(opts.force ? interviewer && canSpeak() : voiceOn)) return;
    speak(text, {
      voice: pickVoice(voices, avatar.voice, options.voiceURI),
      rate: options.speechRate,
      onStart: () => {
        setSpeaking(true);
        if (opts.cue) setCue(opts.cue);
      },
      onEnd: () => {
        setSpeaking(false);
        if (opts.restartTimer) {
          setStartedAt(Date.now());
          setNow(Date.now());
        }
      },
    });
  }

  function askQuestion(withIntro: boolean, force = false) {
    const intro = withIntro ? `${introSpeech(avatar.name, avatar.title, options.role, questions.length)} ` : "";
    say(intro + questionSpeech(q, i, questions.length), {
      // Re-reading after the answer was scored must not reset the finished timer.
      restartTimer: !evaluation,
      // No greeting cue here: the office scene greets you during the walk-in.
      force,
    });
  }

  useEffect(() => {
    if (!interviewer || !entered) return;
    // Deferred so the state updates in say() don't run synchronously inside the effect.
    const id = setTimeout(() => askQuestion(i === 0), 150);
    return () => {
      clearTimeout(id);
      stopSpeaking();
      setSpeaking(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i, interviewer, entered]);

  function toggleMute() {
    if (!muted) {
      stopSpeaking();
      setSpeaking(false);
    }
    setMuted(!muted);
  }

  const dictation = useDictation((t) => {
    const nextText = `${answerRef.current}${answerRef.current && !/\s$/.test(answerRef.current) ? " " : ""}${t}`;
    answerRef.current = nextText;
    setAnswer(nextText);
  });
  const canDictate = useCanDictate();

  // Coding challenges get three times the configured time; paused while the question is read.
  const limit = isCoding ? options.timePerQuestion * 3 : options.timePerQuestion;
  const timerPaused = (speaking && voiceOn) || !entered;
  const left = limit ? (timerPaused ? limit : Math.max(0, limit - Math.floor((now - startedAt) / 1000))) : 0;

  async function runCode() {
    if (!canRun) return;
    setRunning(true);
    try {
      setTestRun(await runTests(answerRef.current, q.functionName!, q.tests!));
    } finally {
      setRunning(false);
    }
  }

  async function submit(value: string, timedOut = false) {
    if (busy || evaluation) return;
    const secondsUsed = Math.min(Math.round((Date.now() - startedAt) / 1000), limit || Infinity);
    setBusy(true);
    try {
      // Run the tests on submit so the score always reflects the latest code.
      let tests: { passed: number; total: number; failures: string[] } | undefined;
      if (canRun && value.trim()) {
        const run = await runTests(value, q.functionName!, q.tests!);
        setTestRun(run);
        tests = {
          passed: run.results.filter((r) => r.pass).length,
          total: q.tests!.length,
          failures: run.error
            ? [run.error]
            : run.results.flatMap((r, k) =>
                r.pass ? [] : [`${q.functionName}(${JSON.stringify(q.tests![k].args).slice(1, -1)}) expected ${JSON.stringify(q.tests![k].expected)}, got ${r.error ?? r.got}`],
              ),
        };
      }
      const ev = await post<Evaluation & { aiError?: AIProblem | null }>("/api/evaluate", { question: q, answer: value, role: options.role, level: options.level, tests, background });
      // Scored offline because the key failed: say why once (toasts are de-duplicated); clear it once the AI works again.
      if (ev.aiError) reportAI(ev.aiError);
      else if (ev.answerKind === "improved") reportAI(null);
      delete ev.aiError;
      if (timedOut) ev.feedback = `Time's up. ${ev.feedback}`;
      setEvaluation(ev);
      dictation.stop();
      if (interviewer) say(feedbackSpeech(ev, isLast), { cue: isLast ? { kind: "handshake", key: Date.now() } : null });
      setResults((r) => [...r, { question: q, answer: value, evaluation: ev, secondsUsed, timedOut }]);
    } catch (e) {
      // The answer stays on screen, so the user can simply submit again.
      notifyError("Couldn't score your answer", e instanceof Error ? e.message : "Please try submitting again.");
    } finally {
      setBusy(false);
    }
  }

  function next() {
    dictation.stop();
    if (isLast) {
      stopSpeaking();
      return onDone(results);
    }
    const starter = questions[i + 1].starterCode ?? "";
    setI(i + 1);
    setAnswer(starter);
    answerRef.current = starter;
    setTestRun(null);
    setEvaluation(null);
    setStartedAt(Date.now());
    setNow(Date.now());
  }

  // Move focus to the new question for keyboard and screen-reader users.
  useEffect(() => {
    headingRef.current?.focus();
  }, [i]);

  // Countdown display.
  useEffect(() => {
    if (!limit || evaluation || timerPaused) return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [limit, evaluation, i, timerPaused]);

  // Auto-submit at the deadline (reads the latest typed text from a ref).
  useEffect(() => {
    if (!limit || evaluation || timerPaused) return;
    const id = setTimeout(
      () => void submit(q.type === "mcq" ? "-1" : answerRef.current, true),
      Math.max(0, startedAt + limit * 1000 - Date.now()),
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [limit, evaluation, startedAt, i, timerPaused]);

  // Keyboard shortcuts: A-D or 1-4 pick an option.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "TEXTAREA" || tag === "INPUT" || tag === "SELECT" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (q.type === "mcq" && !evaluation && !busy) {
        const idx = "abcd1234".indexOf(e.key.toLowerCase()) % 4;
        if (e.key.length === 1 && "abcd1234".includes(e.key.toLowerCase()) && idx < (q.options?.length ?? 0)) void submit(String(idx));
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, evaluation, busy, startedAt]);

  const words = answer.trim() ? answer.trim().split(/\s+/).length : 0;
  const prompt = parsePrompt(q.prompt);
  const doneCount = i + (evaluation ? 1 : 0);
  const reduce = useReduceMotion();

  return (
    <div className="space-y-4">
      {notice && <p className="rounded-control border border-warning/30 bg-warning/10 p-3 text-sm text-warning">{notice}</p>}

      <div className="sticky top-[69px] z-10 -mx-4 border-b border-border bg-bg/90 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6 print:static">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">
            Question {i + 1} <span className="text-muted-foreground">of {questions.length}</span>
          </span>
          {limit > 0 && !evaluation && <TimerReadout left={left} limit={limit} />}
        </div>
        <div
          className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-2"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={questions.length}
          aria-valuenow={doneCount}
          aria-label="Interview progress"
        >
          <motion.div
            className="h-full rounded-full bg-brand"
            initial={false}
            animate={{ width: `${(doneCount / questions.length) * 100}%` }}
            transition={reduce ? { duration: 0 } : transition.slow}
          />
        </div>
      </div>

      <div className={cn("grid gap-4", interviewer && !isCoding && "lg:grid-cols-[minmax(0,1.12fr)_minmax(0,1fr)] lg:items-start")}>
      {interviewer && (
        <div className={cn(!isCoding && "lg:sticky lg:top-[136px]")}>
        <InterviewerPanel
          avatarId={options.interviewer}
          pose={options.interviewerPose}
          onEntered={handleEntered}
          compact={isCoding}
          speaking={speaking}
          cue={cue}
          caption={caption}
          muted={muted || !canSpeak()}
          onToggleMute={toggleMute}
          onRepeat={() => {
            setMuted(false);
            askQuestion(false, true);
          }}
          status={
            speaking && voiceOn
              ? "Speaking"
              : busy
                ? "Reviewing"
                : dictation.listening
                  ? "Hearing you"
                  : evaluation
                    ? "Done"
                    : "Your turn"
          }
        />
        </div>
      )}

      <section className="card min-w-0 space-y-5" aria-labelledby="q-title">
        {/* Enter-only (no exit wait), so the next question is answerable at once. There is no "previous", so it always moves forward. */}
        <motion.div key={i} className="space-y-5" {...slideIn(1)}>
        <div className="flex flex-wrap gap-2 text-xs">
          <span className="badge capitalize bg-brand/10! text-brand!">{q.category}</span>
          <span className="badge">{q.topic}</span>
          <span className="badge capitalize">{q.difficulty}</span>
          <span className="badge">{q.type === "mcq" ? "Multiple choice" : isCoding ? "Coding challenge" : "Written answer"}</span>
          {isCoding && q.language && <span className="badge font-mono">{q.language}</span>}
        </div>

        <h2 id="q-title" ref={headingRef} tabIndex={-1} className="text-xl font-semibold leading-snug outline-none sm:text-2xl">
          <Inline text={prompt.title} />
        </h2>
        {prompt.blocks.map((b, k) =>
          b.kind === "code" ? (
            <pre key={k} className="overflow-x-auto rounded-control bg-zinc-950 p-4 font-mono text-sm leading-relaxed text-zinc-100">
              <code>{b.value}</code>
            </pre>
          ) : (
            <p key={k} className="text-muted-foreground">
              <Inline text={b.value} />
            </p>
          ),
        )}
        {q.code && (
          <pre className="overflow-x-auto rounded-control bg-zinc-950 p-4 font-mono text-sm leading-relaxed text-zinc-100">
            <code>{q.code}</code>
          </pre>
        )}
        </motion.div>

        {q.type === "mcq" ? (
          <motion.div
            key={`options-${i}`}
            role="group"
            aria-label="Answer options"
            className="space-y-2.5"
            variants={staggerContainer(0.04, 0.05)}
            initial="hidden"
            animate="show"
          >
            {q.options?.map((o, idx) => {
              const picked = evaluation && results[results.length - 1]?.answer === String(idx);
              const correct = evaluation && idx === q.answerIndex;
              const locked = busy || !!evaluation;
              return (
                <motion.button
                  key={idx}
                  variants={fadeUp}
                  whileTap={locked ? undefined : { scale: 0.99 }}
                  disabled={locked}
                  onClick={() => submit(String(idx))}
                  className={`flex min-h-12 w-full items-start gap-3 rounded-control border px-4 py-3 text-left text-base transition-colors disabled:cursor-default sm:text-sm ${
                    correct
                      ? "border-success bg-success/10"
                      : picked
                        ? "border-danger bg-danger/10"
                        : "border-border bg-surface hover:border-brand hover:bg-brand/5"
                  }`}
                >
                  <span
                    className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-md text-xs font-bold ${
                      correct ? "bg-success text-on-brand" : picked ? "bg-danger text-on-brand" : "bg-surface-2 text-muted-foreground"
                    }`}
                    aria-hidden="true"
                  >
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span className="flex-1">{o}</span>
                  {correct && (
                    <motion.span className="text-sm font-semibold text-success" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={transition.fast}>
                      Correct
                    </motion.span>
                  )}
                  {picked && !correct && (
                    <motion.span className="text-sm font-semibold text-danger" initial={{ opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }} transition={transition.fast}>
                      Your answer
                    </motion.span>
                  )}
                </motion.button>
              );
            })}
            {!evaluation && <p className="hint hidden sm:block">Tip: press A, B, C or D to answer.</p>}
          </motion.div>
        ) : isCoding ? (
          <div className="space-y-3">
            <CodeEditor
              value={answer}
              language={q.language}
              disabled={!!evaluation || busy}
              onChange={(v) => {
                answerRef.current = v;
                setAnswer(v);
              }}
              onSubmit={() => void submit(answerRef.current)}
            />
            {!canRun && !evaluation && (
              <p className="hint">
                {q.language ?? "This language"} can&apos;t run in the browser, so your solution is reviewed against the tests below
                {" "}instead of executed.
              </p>
            )}
            <TestPanel tests={q.tests ?? []} functionName={q.functionName} run={testRun} />
          </div>
        ) : (
          <div>
            {q.category === "behavioral" && !evaluation && (
              <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                Structure with STAR:
                {STAR.map((s) => (
                  <span key={s} className="badge">
                    {s}
                  </span>
                ))}
              </p>
            )}
            <label htmlFor="answer" className="sr-only">
              Your answer
            </label>
            <textarea
              id="answer"
              className="field h-48 resize-y leading-relaxed sm:h-44"
              placeholder={q.category === "behavioral" ? "Describe the situation, your task, what you did, and the result…" : "Type your answer…"}
              value={answer}
              disabled={!!evaluation || busy}
              onChange={(e) => {
                answerRef.current = e.target.value;
                setAnswer(e.target.value);
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && answer.trim()) void submit(answer);
              }}
            />
            {!evaluation && (
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                {canDictate ? (
                  <button
                    type="button"
                    className={`btn-secondary min-h-9! px-3! py-1! text-xs ${dictation.listening ? "border-danger! text-danger!" : ""}`}
                    onClick={dictation.listening ? dictation.stop : dictation.start}
                    disabled={busy}
                    aria-pressed={dictation.listening}
                  >
                    <span
                      className={`size-2 rounded-full ${dictation.listening ? "bg-danger motion-safe:animate-pulse" : "bg-muted-foreground/60"}`}
                      aria-hidden="true"
                    />
                    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                      <rect x="9" y="3" width="6" height="11" rx="3" />
                      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                    </svg>
                    {dictation.listening ? "Stop recording" : "Answer by voice"}
                  </button>
                ) : (
                  <span />
                )}
                <p className="hint m-0! flex gap-3">
                  <span>{words} words</span>
                  <span className="hidden sm:inline">Ctrl + Enter to submit</span>
                </p>
              </div>
            )}
            {dictation.listening && dictation.interim && (
              <p className="mt-1 text-sm italic text-muted-foreground" aria-live="polite">
                {dictation.interim}…
              </p>
            )}
            {dictation.error && <p className="mt-1 text-sm text-danger">{dictation.error}</p>}
          </div>
        )}

        <div aria-live="polite">
          {evaluation && (
            <motion.div key={i} variants={fadeUp} initial="hidden" animate="show">
              <FeedbackBlock ev={evaluation} code={isCoding} />
            </motion.div>
          )}
        </div>

        {/* Action bar: sticks to the bottom on phones so the button is always reachable. */}
        <div className="sticky bottom-0 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-border bg-surface/95 p-4 backdrop-blur sm:static sm:m-0 sm:flex-row sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
          {!evaluation && isCoding && (
            <>
              <button className="btn-secondary" disabled={busy || running} onClick={() => submit("")}>
                Skip
              </button>
              {canRun && (
                <button className="btn-secondary" disabled={busy || running} onClick={runCode}>
                  {running ? (
                    <>
                      <Spinner /> Running…
                    </>
                  ) : (
                    "▶ Run tests"
                  )}
                </button>
              )}
              <motion.button
                className="btn-primary"
                disabled={busy || running}
                onClick={() => submit(answerRef.current)}
                whileTap={busy || running ? undefined : press.whileTap}
                transition={press.transition}
              >
                {busy ? (
                  <>
                    <Spinner /> Reviewing…
                  </>
                ) : (
                  "Submit solution"
                )}
              </motion.button>
            </>
          )}
          {!evaluation && q.type === "open" && (
            <>
              <button className="btn-secondary" disabled={busy} onClick={() => submit("")}>
                Skip
              </button>
              <motion.button
                className="btn-primary"
                disabled={busy || !answer.trim()}
                onClick={() => submit(answer)}
                whileTap={busy || !answer.trim() ? undefined : press.whileTap}
                transition={press.transition}
              >
                {busy ? (
                  <>
                    <Spinner /> Scoring…
                  </>
                ) : (
                  "Submit answer"
                )}
              </motion.button>
            </>
          )}
          {!evaluation && q.type === "mcq" && busy && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Spinner /> Checking…
            </p>
          )}
          {evaluation && (
            <motion.button className="btn-primary w-full sm:w-auto" onClick={next} autoFocus {...press}>
              {isLast ? "Finish and see report" : "Next question"}
            </motion.button>
          )}
        </div>
      </section>
      </div>
    </div>
  );
}

function TestPanel({ tests, functionName, run }: { tests: TestCase[]; functionName?: string; run: RunOutcome | null }) {
  if (!tests.length) return null;
  const passed = run?.results.filter((r) => r.pass).length ?? 0;
  const fmtArgs = (args: unknown[]) => JSON.stringify(args).slice(1, -1);
  return (
    <div className="rounded-control border border-border" aria-live="polite">
      <div className="flex items-center justify-between border-b border-border px-3 py-2 text-sm">
        <span className="font-medium">Tests</span>
        {run && !run.error && (
          <span className={`font-semibold ${passed === tests.length ? "text-success" : "text-danger"}`}>
            {passed}/{tests.length} passed
          </span>
        )}
      </div>
      {run?.error && <p className="border-b border-border bg-danger/10 px-3 py-2 text-sm text-danger">{run.error}</p>}
      <ul className="divide-y divide-border">
        {tests.map((t, k) => {
          const r = run?.results[k];
          return (
            <li key={k} className="flex items-start gap-2.5 px-3 py-2 font-mono text-xs">
              <span
                className={`mt-px shrink-0 font-sans font-bold ${!r ? "text-muted-foreground" : r.pass ? "text-success" : "text-danger"}`}
                aria-label={!r ? "not run" : r.pass ? "passed" : "failed"}
              >
                {!r ? "○" : r.pass ? "✓" : "✗"}
              </span>
              <span className="min-w-0 flex-1 break-all">
                {functionName ?? "f"}({fmtArgs(t.args)}) → {JSON.stringify(t.expected)}
                {r && !r.pass && <span className="block text-danger">got {r.error ?? r.got}</span>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TimerReadout({ left, limit }: { left: number; limit: number }) {
  const urgent = left <= Math.max(10, limit * 0.15);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  return (
    <span
      role="timer"
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-sm font-semibold ${urgent ? "bg-danger/10 text-danger" : "bg-surface-2"}`}
    >
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="13" r="8" />
        <path d="M12 9v4l2 2M9 2h6" />
      </svg>
      <span aria-label={`${left} seconds left`}>
        {mm}:{ss}
      </span>
    </span>
  );
}

function FeedbackBlock({ ev, code = false }: { ev: Evaluation; code?: boolean }) {
  return (
    <div className="space-y-3 rounded-control bg-surface-2 p-4 text-sm">
      <div className="flex items-start gap-3">
        <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${scoreTone(ev.score)}`}>{ev.score}/5</span>
        <p className="pt-0.5 font-medium">{ev.feedback}</p>
      </div>
      {ev.strengths.length > 0 && <List title="What went well" items={ev.strengths} tone="text-success" />}
      {ev.improvements.filter(Boolean).length > 0 && <List title="To improve" items={ev.improvements.filter(Boolean)} tone="text-warning" />}
      {ev.modelAnswer && (
        <div>
          <p className="font-semibold">
            {code ? "Reference solution" : ev.answerKind === "improved" ? "Your answer, improved" : ev.answerKind === "sample" ? "How you could answer" : "A strong answer"}
          </p>
          {code ? (
            <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-words rounded-control bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100">
              <code>{ev.modelAnswer}</code>
            </pre>
          ) : (
            <>
              <blockquote className="mt-1.5 whitespace-pre-line border-l-2 border-brand/50 pl-3 leading-relaxed text-fg/85">
                <Inline text={ev.modelAnswer} />
              </blockquote>
              {/\[[^\]]+\]/.test(ev.modelAnswer) && <p className="mt-1.5 text-xs text-muted-foreground">Fill the [brackets] with your own details.</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function List({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  return (
    <div>
      <p className={`font-semibold ${tone}`}>{title}</p>
      <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground">
        {items.map((s, k) => (
          <li key={k}>{s}</li>
        ))}
      </ul>
    </div>
  );
}

/* ---------- Report ---------- */
/** Score reveal: the ring fills and the number counts up together; both jump straight to the score with reduced motion. */
function ScoreRing({ pct }: { pct: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const tone = pct >= 75 ? "var(--success)" : pct >= 50 ? "var(--warning)" : "var(--danger)";
  const reduce = useReduceMotion();
  const count = useMotionValue(reduce ? pct : 0);
  const shown = useTransform(count, (v) => Math.round(v));
  useEffect(() => {
    if (reduce) {
      count.set(pct);
      return;
    }
    const run = animate(count, pct, transition.reveal);
    return () => run.stop();
  }, [count, pct, reduce]);
  return (
    <div className="relative mx-auto size-36" role="img" aria-label={`Overall score ${pct} percent`}>
      <svg viewBox="0 0 120 120" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
        <motion.circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={reduce ? false : { strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct / 100) }}
          transition={reduce ? { duration: 0 } : transition.reveal}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-3xl font-bold tabular-nums" aria-hidden="true">
        <span>
          <motion.span>{shown}</motion.span>%
        </span>
      </span>
    </div>
  );
}

function ReportStep({ results, actions }: { results: Result[]; actions: ReactNode }) {
  const avg = (rs: Result[]) => (rs.length ? rs.reduce((s, r) => s + r.evaluation.score, 0) / rs.length : 0);
  const pct = Math.round((avg(results) / 5) * 100);
  const verdict = pct >= 75 ? "Interview ready" : pct >= 50 ? "Getting there" : "Needs more practice";
  const verdictTone = pct >= 75 ? "text-success" : pct >= 50 ? "text-warning" : "text-danger";
  const cats = [
    { c: "Technical", rs: results.filter((r) => r.question.category === "technical" && r.question.type !== "coding") },
    { c: "Coding", rs: results.filter((r) => r.question.type === "coding") },
    { c: "Behavioral", rs: results.filter((r) => r.question.category === "behavioral") },
  ].filter(({ c, rs }) => c !== "Coding" || rs.length > 0);
  const avgSeconds = results.length ? Math.round(results.reduce((t, r) => t + r.secondsUsed, 0) / results.length) : 0;
  const timedOutCount = results.filter((r) => r.timedOut).length;
  const weak = [...results].sort((a, b) => a.evaluation.score - b.evaluation.score).slice(0, 3).filter((r) => r.evaluation.score < 4);
  // Per-skill mode tags each technical question with its skill: score each one, weakest first.
  const groups = new Map<string, Result[]>();
  for (const r of results) if (r.question.skill) groups.set(r.question.skill, [...(groups.get(r.question.skill) ?? []), r]);
  const bySkill = [...groups]
    .map(([skill, rs]) => ({ skill, rs, score: avg(rs) }))
    .sort((a, b) => a.score - b.score);
  const reduce = useReduceMotion();

  const tileTone = (score: number) => (score >= 3.75 ? "text-success" : score >= 2.5 ? "text-warning" : "text-danger");
  /** Opens a question in the review list (from "Focus on these next"); the link itself scrolls to it. */
  const openReview = (id: string) => {
    const d = document.getElementById(`review-${id}`);
    if (d instanceof HTMLDetailsElement) d.open = true;
  };

  return (
    <motion.div className="grid items-start gap-5 lg:grid-cols-12 lg:gap-6" variants={staggerContainer(0.06)} initial="hidden" animate="show">
      {/* Summary: score, verdict, stats and actions. Sticky beside the details on large screens. */}
      <motion.aside className="space-y-4 lg:sticky lg:top-6 lg:col-span-5 xl:col-span-4 print:static" variants={fadeUp}>
        <section className="card text-center" aria-labelledby="report-title">
          <h1 id="report-title" className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Your interview report
          </h1>
          <div className="mt-4">
            <ScoreRing pct={pct} />
          </div>
          <Mascot pose={pct >= 75 ? "cheer" : pct >= 50 ? "wave" : "notes"} className="mx-auto mt-3 size-24" />
          <p className={`mt-3 text-xl font-bold tracking-tight ${verdictTone}`}>{verdict}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {results.length} question{results.length === 1 ? "" : "s"} answered
          </p>
          <dl className="mt-5 grid grid-cols-2 gap-2 text-left">
            {cats.map(({ c, rs }) => (
              <div key={c} className="rounded-control border border-border bg-surface-2/60 px-3 py-2.5">
                <dt className="font-mono text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{c}</dt>
                <dd className={`mt-0.5 text-lg font-semibold tabular-nums ${rs.length ? tileTone(avg(rs)) : "text-muted-foreground"}`}>
                  {rs.length ? (
                    <>
                      {avg(rs).toFixed(1)}
                      <span className="text-sm font-normal text-muted-foreground">/5</span>
                    </>
                  ) : (
                    <span className="text-sm font-normal">Not asked</span>
                  )}
                </dd>
              </div>
            ))}
            <div className="rounded-control border border-border bg-surface-2/60 px-3 py-2.5">
              <dt className="font-mono text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Avg. time</dt>
              <dd className="mt-0.5 text-lg font-semibold tabular-nums">
                {avgSeconds}
                <span className="text-sm font-normal text-muted-foreground">s</span>
              </dd>
            </div>
          </dl>
          {timedOutCount > 0 && (
            <p className="mt-4 flex items-start gap-2 rounded-control border border-warning/30 bg-warning/10 p-3 text-left text-sm text-warning">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                You ran out of time on {timedOutCount} question{timedOutCount > 1 ? "s" : ""}. Try a tighter structure: point, example, result.
              </span>
            </p>
          )}
        </section>
        <div className="flex flex-col gap-2 print:hidden [&>*]:w-full">{actions}</div>
      </motion.aside>

      <div className="min-w-0 space-y-5 lg:col-span-7 xl:col-span-8">
        {bySkill.length > 0 && (
          <motion.section className="card" aria-labelledby="skills-title" variants={fadeUp}>
            <h2 id="skills-title" className="mb-4 text-lg font-semibold">
              Score by skill
            </h2>
            <ul className="space-y-4">
              {bySkill.map(({ skill, rs, score }, k) => (
                <li key={skill}>
                  <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium">{skill}</span>
                    <span className="shrink-0 text-muted-foreground">
                      <b className={`tabular-nums ${tileTone(score)}`}>{score.toFixed(1)}/5</b> · {rs.length} question{rs.length > 1 ? "s" : ""}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${skill}: ${Math.round((score / 5) * 100)}%`}>
                    <motion.div
                      className={`h-full rounded-full ${score >= 3.75 ? "bg-success" : score >= 2.5 ? "bg-warning" : "bg-danger"}`}
                      initial={reduce ? false : { width: 0 }}
                      animate={{ width: `${Math.max(4, (score / 5) * 100)}%` }}
                      transition={reduce ? { duration: 0 } : { ...transition.slow, delay: 0.15 + staggerDelay(k) }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </motion.section>
        )}

        {weak.length > 0 && (
          <motion.section className="card" aria-labelledby="focus-title" variants={fadeUp}>
            <h2 id="focus-title" className="text-lg font-semibold">
              Focus on these next
            </h2>
            <p className="mt-0.5 text-sm text-muted-foreground">Your lowest-scoring answers. Select one to see the full feedback.</p>
            <ul className="mt-3 space-y-2">
              {weak.map((r) => {
                const n = results.indexOf(r);
                return (
                  <li key={r.question.id}>
                    <a
                      href={`#review-${r.question.id}`}
                      onClick={() => openReview(r.question.id)}
                      className="group flex items-start gap-3 rounded-control border border-border p-3 transition-colors hover:border-brand/40 hover:bg-surface-2/60"
                    >
                      <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${scoreTone(r.evaluation.score)}`}>
                        {r.evaluation.score}/5
                      </span>
                      <span className="min-w-0 flex-1 text-sm">
                        <span className="line-clamp-2 font-medium">
                          {n + 1}. <Inline text={parsePrompt(r.question.prompt).title} />
                        </span>
                        {r.evaluation.improvements.find(Boolean) && (
                          <span className="mt-1 line-clamp-2 block text-muted-foreground">{r.evaluation.improvements.find(Boolean)}</span>
                        )}
                      </span>
                      <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted-foreground">{r.question.skill ?? r.question.topic}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </motion.section>
        )}

        <motion.section aria-labelledby="review-title" className="space-y-3" variants={fadeUp}>
          <h2 id="review-title" className="text-lg font-semibold">
            Question review
          </h2>
          {results.map((r, n) => (
            <motion.details
              key={r.question.id}
              id={`review-${r.question.id}`}
              className="group card scroll-mt-6 p-0! transition-colors open:border-brand/30 print:open"
              variants={fadeUpIndexed}
              custom={n}
            >
              <summary className="flex min-h-12 cursor-pointer list-none items-start gap-3 rounded-card p-4 text-sm transition-colors hover:bg-surface-2/40 sm:p-5 [&::-webkit-details-marker]:hidden">
                <span className={`w-11 shrink-0 rounded-full py-0.5 text-center text-xs font-bold tabular-nums ${scoreTone(r.evaluation.score)}`}>
                  {r.evaluation.score}/5
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium leading-snug">
                    {n + 1}. <Inline text={parsePrompt(r.question.prompt).title} />
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="rounded-full bg-surface-2 px-2 py-0.5">{r.question.skill ?? r.question.topic}</span>
                    <span className="tabular-nums">{r.secondsUsed}s</span>
                    {r.timedOut && <span className="rounded-full bg-warning/10 px-2 py-0.5 text-warning">Timed out</span>}
                  </span>
                </span>
                <ChevronDown className="mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180 print:hidden" aria-hidden="true" />
              </summary>
              <div className="space-y-3 border-t border-border p-4 sm:p-5">
                {r.question.type === "coding" && (
                  <pre className="overflow-x-auto rounded-control bg-zinc-950 p-3 font-mono text-xs leading-relaxed text-zinc-100">
                    <code>{r.answer || "(skipped)"}</code>
                  </pre>
                )}
                {r.question.type === "open" && (
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    <b className="text-fg">Your answer:</b> {r.answer || "(skipped)"}
                  </p>
                )}
                <FeedbackBlock ev={r.evaluation} code={r.question.type === "coding"} />
              </div>
            </motion.details>
          ))}
        </motion.section>
      </div>
    </motion.div>
  );
}

/* ---------- History (finished reports, kept in this browser via IndexedDB) ---------- */
function HistoryButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  const count = useHistory()?.length ?? 0;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={open}
      title="Interview history"
      className={cn("btn-secondary relative min-w-11 px-3!", open && "border-brand/40 bg-brand-soft hover:bg-brand-soft")}
    >
      <HistoryIcon className="size-4" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">History</span>
      {count > 0 && (
        <span className="absolute -top-1.5 -right-1.5 grid min-w-5 place-items-center rounded-full bg-brand px-1 font-mono text-[10px] font-bold leading-5 text-on-brand tabular-nums ring-2 ring-bg sm:static sm:min-w-5 sm:bg-surface-2 sm:px-1.5 sm:text-[11px] sm:font-semibold sm:text-muted-foreground sm:ring-0">
          <span className="sr-only">, </span>
          {count}
          <span className="sr-only"> saved</span>
        </span>
      )}
    </button>
  );
}

const dateFmt = (t: number) =>
  new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).format(t);

const pctTone = (pct: number) => (pct >= 75 ? "text-success bg-success/10" : pct >= 50 ? "text-warning bg-warning/10" : "text-danger bg-danger/10");
const kindLabel: Record<QuestionKind, string> = { technical: "Technical", behavioral: "Behavioral", coding: "Coding" };

function HistoryStep({ onOpen, onClose }: { onOpen: (e: HistoryEntry) => void; onClose: () => void }) {
  const list = useHistory();
  const loadError = useHistoryError();
  const [opening, setOpening] = useState<string | null>(null);
  /** Select mode: tick several interviews and delete them together. */
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());

  // Ticks only count for interviews still in the list (one may be deleted in another tab).
  const ids = list?.map((e) => e.id) ?? [];
  const selected = ids.filter((id) => picked.has(id));
  const allPicked = ids.length > 0 && selected.length === ids.length;

  const togglePick = (id: string) =>
    setPicked((p) => {
      const n = new Set(p);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setPicked(new Set());
  };

  async function remove(targets: string[]) {
    if (!targets.length) return;
    try {
      const removed = await deleteSessions(targets);
      const n = removed.length;
      toast(`Deleted ${n} interview${n === 1 ? "" : "s"}`, {
        duration: 8000,
        action: { label: "Undo", onClick: () => void restoreSessions(removed).catch(() => notifyError("Couldn't restore them")) },
      });
    } catch {
      notifyError(targets.length > 1 ? "Couldn't delete those interviews" : "Couldn't delete that interview");
    }
  }

  async function open(s: HistorySummary) {
    setOpening(s.id);
    try {
      const entry = await getSession(s.id);
      if (entry) onOpen(entry);
      else notifyError("That report is no longer saved");
    } catch {
      notifyError("Couldn't open that report");
    } finally {
      setOpening(null);
    }
  }

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Your history</h1>
        <p className="text-sm text-muted-foreground">Finished interviews and how your scores change.</p>
      </div>
      <button className="btn-secondary w-full sm:w-auto" onClick={onClose}>
        Back to interview
      </button>
      <div className="w-full">
        <StoragePanel />
        {loadError && (
          <p role="alert" className="mt-3 rounded-control border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
            {loadError}
          </p>
        )}
      </div>
    </div>
  );

  if (list === null)
    return (
      <div className="space-y-5">
        {header}
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Loading…
        </p>
      </div>
    );

  if (list.length === 0)
    return (
      <div className="space-y-5">
        {header}
        <div className="card text-center">
          <Mascot pose="notes" className="mx-auto mb-2" />
          <p className="font-medium">No saved interviews yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Finish an interview and its report shows up here, so you can track your progress.</p>
        </div>
        <SharedLinks />
      </div>
    );

  const avg = Math.round(list.reduce((s, e) => s + e.pct, 0) / list.length);
  const best = Math.max(...list.map((e) => e.pct));
  const change = list.length > 1 ? list[0].pct - list[1].pct : null;
  const trend = list.slice(0, 12).reverse(); // oldest → newest

  return (
    <div className="space-y-5">
      {header}

      <section className="card space-y-4" aria-labelledby="progress-title">
        <h2 id="progress-title" className="text-lg font-semibold">
          Progress
        </h2>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          {[
            ["Interviews", String(list.length)],
            ["Average", `${avg}%`],
            ["Best", `${best}%`],
            ["Since last", change === null ? "-" : `${change > 0 ? "+" : ""}${change}%`],
          ].map(([k, v]) => (
            <div key={k} className="rounded-control bg-surface-2 p-3">
              <p className="text-xs text-muted-foreground">{k}</p>
              <p className={`text-lg font-semibold ${k === "Since last" && change ? (change > 0 ? "text-success" : "text-danger") : ""}`}>{v}</p>
            </div>
          ))}
        </div>
        {trend.length > 1 && (
          <div>
            <p className="mb-2 text-xs text-muted-foreground">Last {trend.length} scores, oldest to newest</p>
            <ol className="flex h-24 items-end gap-1 sm:gap-1.5" aria-label="Score trend">
              {trend.map((e) => (
                <li key={e.id} className="flex h-full flex-1 flex-col justify-end" title={`${dateFmt(e.createdAt)}: ${e.pct}%`}>
                  <span className="sr-only">
                    {dateFmt(e.createdAt)}: {e.pct}%
                  </span>
                  <motion.span
                    aria-hidden="true"
                    className={`block w-full origin-bottom rounded-t ${e.pct >= 75 ? "bg-success" : e.pct >= 50 ? "bg-warning" : "bg-danger"}`}
                    style={{ height: `${Math.max(4, e.pct)}%` }}
                    initial={{ scaleY: 0 }}
                    animate={{ scaleY: 1 }}
                    transition={transition.slow}
                  />
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>

      <section aria-labelledby="past-title" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="past-title" className="text-lg font-semibold">
            Past interviews
          </h2>
          {selecting ? (
            <div className="flex items-center gap-2">
              <button type="button" className="btn-secondary min-h-9! px-3! text-xs" onClick={() => setPicked(allPicked ? new Set() : new Set(ids))}>
                {allPicked ? "Select none" : "Select all"}
              </button>
              <button type="button" className="btn-secondary min-h-9! px-3! text-xs" onClick={stopSelecting}>
                Cancel
              </button>
            </div>
          ) : (
            <button type="button" className="btn-secondary min-h-9! px-3! text-xs" onClick={() => setSelecting(true)}>
              Select
            </button>
          )}
        </div>
        {/* Rows stagger in; deleted rows fade out while the rest glide up (popLayout + layout). */}
        <ul className="relative space-y-2">
          <AnimatePresence mode="popLayout">
          {list.map((e, k) => {
            const on = picked.has(e.id);
            const meta = (
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{e.role || "Interview"}</span>
                <span className="block text-xs text-muted-foreground">
                  {dateFmt(e.createdAt)} · <span className="capitalize">{e.level}</span> · {e.count} question{e.count === 1 ? "" : "s"}
                  <span className="hidden sm:inline"> · {e.kinds.map((k) => kindLabel[k]).join(", ")}</span>
                </span>
              </span>
            );
            const pill = <span className={`shrink-0 rounded-full px-2.5 py-1 text-sm font-bold ${pctTone(e.pct)}`}>{e.pct}%</span>;
            return (
              <motion.li
                key={e.id}
                layout="position"
                variants={fadeUpIndexed}
                custom={k}
                initial="hidden"
                animate="show"
                exit="exit"
                className={`card flex items-center gap-2 p-0! ${selecting && on ? "border-brand! bg-brand/5!" : ""}`}
              >
                {selecting ? (
                  // The whole row is the checkbox label, so it is easy to tap on a phone.
                  <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-card p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--ring)] sm:p-4">
                    <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={on} onChange={() => togglePick(e.id)} />
                    {pill}
                    {meta}
                  </label>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => open(e)}
                      disabled={opening === e.id}
                      className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-card p-3 text-left hover:bg-surface-2 sm:p-4"
                    >
                      {pill}
                      {meta}
                      {opening === e.id ? <Spinner /> : <span aria-hidden="true" className="text-muted-foreground">›</span>}
                    </button>
                    <button
                      type="button"
                      className="mr-1 grid size-11 shrink-0 place-items-center rounded-control text-muted-foreground hover:bg-danger/10 hover:text-danger"
                      aria-label={`Delete ${e.role || "interview"} from ${dateFmt(e.createdAt)}`}
                      title="Delete"
                      onClick={() => void remove([e.id])}
                    >
                      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" />
                      </svg>
                    </button>
                  </>
                )}
              </motion.li>
            );
          })}
          </AnimatePresence>
        </ul>

        {selecting ? (
          // Sticks to the bottom of the screen on phones, so it stays reachable while scrolling the list.
          <div className="sticky bottom-0 -mx-4 flex items-center justify-between gap-3 border-t border-border bg-surface/95 px-4 py-3 backdrop-blur sm:static sm:mx-0 sm:rounded-control sm:border">
            <span className="text-sm" aria-live="polite">
              <b>{selected.length}</b> selected
            </span>
            <button
              type="button"
              className="btn-primary bg-danger! hover:bg-danger/90!"
              disabled={!selected.length}
              onClick={async () => {
                await remove(selected);
                stopSelecting();
              }}
            >
              Delete{selected.length ? ` ${selected.length}` : ""}
            </button>
          </div>
        ) : (
          <button
            className="min-h-11 text-sm font-medium text-danger underline underline-offset-2"
            onClick={() => {
              if (confirm("Delete all saved interviews from this browser? This can't be undone.")) clearHistory().catch(() => notifyError("Couldn't clear history"));
            }}
          >
            Clear all history
          </button>
        )}
      </section>

      <SharedLinks />
    </div>
  );
}

function PastReport({ entry, onBack }: { entry: HistoryEntry; onBack: () => void }) {
  return (
    <div className="space-y-5">
      <div className="print:hidden">
        <button className="min-h-11 text-sm font-medium text-brand" onClick={onBack}>
          ‹ All interviews
        </button>
        <h1 className="text-xl font-bold">{entry.role || "Interview"}</h1>
        <p className="text-sm text-muted-foreground">
          {dateFmt(entry.createdAt)} · <span className="capitalize">{entry.level}</span>
        </p>
      </div>
      <ReportStep
        results={entry.results}
        actions={
          <>
            <button className="btn-primary" onClick={onBack}>
              Back to history
            </button>
            <ShareButton report={entry} />
            <button className="btn-secondary" onClick={() => window.print()}>
              Save as PDF
            </button>
          </>
        }
      />
    </div>
  );
}

/* ---------- Share by link + access code ---------- */
const SHARES_CHANGED = "shares-changed";

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
    </svg>
  );
}

const copy = (text: string, what: string) =>
  navigator.clipboard
    .writeText(text)
    .then(() => toast.success(`${what} copied`))
    .catch(() => notifyError(`Couldn't copy the ${what.toLowerCase()}`, "Select it and copy it by hand."));

function ShareButton({ report }: { report: SharedReport }) {
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<CreatedShare | null>(null);
  async function share() {
    setBusy(true);
    try {
      setMade(await createShare(report));
      window.dispatchEvent(new Event(SHARES_CHANGED));
    } catch {
      notifyError("Couldn't create the link", "Try again, or use Save as PDF.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="btn-secondary" onClick={share} disabled={busy}>
        {busy ? <Spinner /> : <ShareIcon />}
        Share link
      </button>
      {made && <ShareDialog share={made} onClose={() => setMade(null)} />}
    </>
  );
}

/** Shows a new link and its access code. The code is shown only here, once. */
function ShareDialog({ share, onClose }: { share: CreatedShare; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  const canShareSheet = typeof navigator !== "undefined" && typeof navigator.share === "function";
  const code = formatCode(share.code);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="share-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(100%-2rem,30rem)] overflow-y-auto overscroll-contain rounded-card border border-border bg-surface p-0 text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <div className="space-y-4 p-5">
        <div>
          <h2 id="share-title" className="text-lg font-semibold">
            Share this report
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">The viewer needs the link and the access code. Send the code separately, for example in another message.</p>
        </div>

        <div>
          <p className="label">1. Link</p>
          <div className="flex gap-2">
            <input readOnly aria-label="Share link" className="field min-w-0 font-mono text-xs" value={share.url} onFocus={(e) => e.target.select()} />
            {canShareSheet ? (
              <button
                type="button"
                className="btn-secondary shrink-0 px-3!"
                onClick={() => navigator.share({ title: "MockMate interview report", url: share.url }).catch(() => {})}
              >
                <ShareIcon />
                <span className="sr-only sm:not-sr-only">Send</span>
              </button>
            ) : null}
            <button type="button" className="btn-secondary shrink-0 px-3!" onClick={() => copy(share.url, "Link")}>
              Copy
            </button>
          </div>
        </div>

        <div>
          <p className="label">2. Access code</p>
          <div className="flex items-center gap-2">
            <output aria-label="Access code" className="flex-1 select-all rounded-control border border-border bg-surface-2 px-3 py-2.5 text-center font-mono text-xl font-bold tracking-[0.2em]">
              {code}
            </output>
            <button type="button" className="btn-secondary shrink-0 px-3!" onClick={() => copy(code, "Code")}>
              Copy
            </button>
          </div>
          <p className="hint">Write it down now: it is shown only once.</p>
        </div>

        <p className="rounded-control bg-surface-2 p-3 text-xs text-muted-foreground">
          {share.kind === "short"
            ? `Anyone with both can see this report, including your answers. You can revoke the link any time in History. It stops working after ${share.expiresInDays ?? 180} days.`
            : "The report is encrypted inside the link, so it can't be read without the code. Links like this can't be revoked, because nothing is stored on a server."}
        </p>

        <button type="button" className="btn-primary w-full" onClick={onClose}>
          Done
        </button>
      </div>
    </dialog>
  );
}

/** Opens a share link: asks for the access code, then shows the report read-only. */
function SharedView({ target, onLeave }: { target: ShareTarget; onLeave: () => void }) {
  const [report, setReport] = useState<SharedReport | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [gone, setGone] = useState("");

  // A revoked or expired link says so before asking for a code.
  useEffect(() => {
    shareExists(target).catch((e) => setGone(e instanceof Error ? e.message : "Couldn't load this shared report."));
  }, [target]);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      setReport(await openShare(target, code));
    } catch (e) {
      if (e instanceof ShareError && e.opts.gone) setGone(e.message);
      else if (e instanceof ShareError && e.opts.triesLeft !== undefined) setError(`${e.message} ${e.opts.triesLeft} tr${e.opts.triesLeft === 1 ? "y" : "ies"} left.`);
      else setError(e instanceof Error ? e.message : "Couldn't open this shared report.");
    } finally {
      setBusy(false);
    }
  }

  const leave = (
    <button className="btn-secondary w-full sm:w-auto" onClick={onLeave}>
      Practice your own interview
    </button>
  );

  if (gone)
    return (
      <div className="card space-y-3 text-center">
        <Mascot pose="oops" className="mx-auto" />
        <p className="text-lg font-semibold">This report isn&apos;t available</p>
        <p className="text-sm text-muted-foreground">{gone}</p>
        {leave}
      </div>
    );

  if (!report)
    return (
      <form
        className="card mx-auto max-w-md space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="text-center">
          <Mascot pose="guard" className="mx-auto" />
          <h1 className="mt-3 text-xl font-bold">A protected interview report</h1>
          <p className="mt-1 text-sm text-muted-foreground">Enter the access code the person who shared it gave you.</p>
        </div>
        <div>
          <label htmlFor="access-code" className="label">
            Access code
          </label>
          <input
            id="access-code"
            className="field text-center font-mono text-xl tracking-[0.2em] uppercase"
            placeholder="XXXX-XXXX"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            inputMode="text"
            maxLength={12}
            autoFocus
            aria-invalid={!!error}
            aria-describedby={error ? "access-error" : undefined}
          />
          {error && (
            <p id="access-error" role="alert" className="mt-2 text-sm text-danger">
              {error}
            </p>
          )}
        </div>
        <button className="btn-primary w-full" disabled={busy || code.replace(/[^0-9a-z]/gi, "").length < 8}>
          {busy ? (
            <>
              <Spinner /> Checking…
            </>
          ) : (
            "View report"
          )}
        </button>
        <div className="text-center">{leave}</div>
      </form>
    );

  return (
    <div className="space-y-5">
      <div className="rounded-control border border-brand/30 bg-brand/5 p-4 text-sm print:hidden">
        <p className="font-medium">Shared interview report</p>
        <p className="text-muted-foreground">
          {report.role || "Interview"} · <span className="capitalize">{report.level}</span>
          {report.createdAt ? ` · ${dateFmt(report.createdAt)}` : ""}
        </p>
      </div>
      <ReportStep
        results={report.results}
        actions={
          <>
            <button className="btn-primary" onClick={onLeave}>
              Practice your own interview
            </button>
            <button className="btn-secondary" onClick={() => window.print()}>
              Save as PDF
            </button>
          </>
        }
      />
    </div>
  );
}

/** Links shared online from this browser, with Revoke. */
function SharedLinks() {
  const { mode } = useStorage();
  const [shares, setShares] = useState<MyShare[] | null>(null);
  const [error, setError] = useState("");
  const [revoking, setRevoking] = useState<string | null>(null);

  useEffect(() => {
    if (mode !== "online") return;
    let live = true;
    const load = () =>
      listMyShares()
        .then((s) => {
          if (!live) return;
          setShares(s);
          setError("");
        })
        .catch((e) => live && setError(e instanceof Error ? e.message : "Couldn't load your shared links."));
    void load();
    window.addEventListener(SHARES_CHANGED, load);
    return () => {
      live = false;
      window.removeEventListener(SHARES_CHANGED, load);
    };
  }, [mode]);

  if (mode !== "online" || (!error && !shares?.length)) return null;

  return (
    <section className="card space-y-3" aria-labelledby="links-title">
      <div>
        <h2 id="links-title" className="text-lg font-semibold">
          Shared links
        </h2>
        <p className="text-sm text-muted-foreground">People with a link and its code can see that report. Revoke a link to stop it working right away.</p>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="relative divide-y divide-border rounded-control border border-border">
        <AnimatePresence initial={false} mode="popLayout">
        {shares?.map((s) => (
          <motion.li key={s.id} layout="position" variants={fadeUp} initial="hidden" animate="show" exit="exit" className="flex flex-wrap items-center gap-2 p-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{s.role || "Interview"}</span>
              <span className="block text-xs text-muted-foreground">
                Shared {dateFmt(s.createdAt)} · expires {new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(s.expiresAt)}
              </span>
            </span>
            <div className="flex w-full gap-2 sm:w-auto">
              <button type="button" className="btn-secondary min-h-11 flex-1 px-3! text-xs sm:flex-none" onClick={() => copy(shortUrl(s.id), "Link")}>
                Copy link
              </button>
              <button
                type="button"
                className="btn-secondary min-h-11 flex-1 px-3! text-xs text-danger! sm:flex-none"
                disabled={revoking === s.id}
                onClick={async () => {
                  if (!confirm("Revoke this link? Anyone who has it will no longer be able to open the report.")) return;
                  setRevoking(s.id);
                  try {
                    await revokeShare(s.id);
                    setShares((list) => list?.filter((x) => x.id !== s.id) ?? null);
                    toast.success("Link revoked");
                  } catch (e) {
                    notifyError("Couldn't revoke the link", e instanceof Error ? e.message : undefined);
                  } finally {
                    setRevoking(null);
                  }
                }}
              >
                {revoking === s.id ? <Spinner /> : null} Revoke
              </button>
            </div>
          </motion.li>
        ))}
        </AnimatePresence>
      </ul>
      <p className="hint">Lost a code? Revoke that link and share the report again to get a new one.</p>
    </section>
  );
}

/* ---------- Where history is kept: online (MongoDB) or this device (IndexedDB) ---------- */
function StoragePanel() {
  const { serverOnline, preferOnline, mode } = useStorage();
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [onDevice, setOnDevice] = useState(0);
  const [uploading, setUploading] = useState(false);

  // How many interviews are only on this device, to offer uploading them.
  useEffect(() => {
    if (mode !== "online") return;
    let live = true;
    localCount()
      .then((n) => live && setOnDevice(n))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [mode]);

  if (serverOnline === null) return null;

  const online = mode === "online";
  return (
    <div className="rounded-control border border-border bg-surface p-3 text-sm sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${online ? "bg-success" : "bg-muted-foreground/60"}`} aria-hidden="true" />
          <span>
            <b>{online ? "Saved online" : "Saved on this device"}</b>
            <span className="block text-xs text-muted-foreground">
              {online ? "Open the same history on another device with your sync code." : serverOnline ? "Only this browser can see it." : "Only this browser can see it. Online storage isn't set up on this server."}
            </span>
          </span>
        </p>
        {serverOnline && (
          <label className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="checkbox" className="size-5 accent-brand" checked={preferOnline} onChange={(e) => setPreferOnline(e.target.checked)} />
            <span className="font-medium">Save online</span>
          </label>
        )}
      </div>

      {online && (
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-2 font-medium text-brand">Sync code and other devices</summary>
          <div className="space-y-3 pt-1">
            <p className="text-xs text-muted-foreground">This code is the key to your online history. Anyone who has it can see and delete it, so keep it private.</p>
            <div className="flex gap-2">
              <input readOnly aria-label="Your sync code" className="field font-mono text-xs" type={showCode ? "text" : "password"} value={ownerKey()} />
              <button type="button" className="btn-secondary shrink-0 px-3!" onClick={() => setShowCode(!showCode)}>
                {showCode ? "Hide" : "Show"}
              </button>
              <button
                type="button"
                className="btn-secondary shrink-0 px-3!"
                onClick={() =>
                  navigator.clipboard
                    .writeText(ownerKey())
                    .then(() => toast.success("Sync code copied"))
                    .catch(() => notifyError("Couldn't copy the code"))
                }
              >
                Copy
              </button>
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidSyncCode(code)) return notifyError("That isn't a valid sync code");
                applySyncCode(code);
                setCode("");
                toast.success("Now showing that device's history");
              }}
            >
              <label htmlFor="sync-code" className="sr-only">
                Sync code from another device
              </label>
              <input id="sync-code" className="field font-mono text-xs" placeholder="Paste a code from another device" value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" />
              <button className="btn-secondary shrink-0" disabled={!code.trim()}>
                Use
              </button>
            </form>
          </div>
        </details>
      )}

      {online && onDevice > 0 && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">
            {onDevice} interview{onDevice === 1 ? " is" : "s are"} saved only on this device.
          </p>
          <button
            type="button"
            className="btn-secondary min-h-9! px-3! text-xs"
            disabled={uploading}
            onClick={async () => {
              setUploading(true);
              try {
                const n = await uploadLocalHistory();
                toast.success(`Uploaded ${n} interview${n === 1 ? "" : "s"}`, { description: "They're now in your online history." });
                setOnDevice(0);
              } catch (e) {
                notifyError("Couldn't upload", e instanceof Error ? e.message : undefined);
              } finally {
                setUploading(false);
              }
            }}
          >
            {uploading ? <Spinner /> : null} Move to online history
          </button>
        </div>
      )}
    </div>
  );
}
