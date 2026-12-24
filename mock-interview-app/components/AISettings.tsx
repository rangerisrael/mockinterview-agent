"use client";

import { useEffect, useRef, useState } from "react";
import {
  OPEN_AI_SETTINGS,
  PROVIDER_INFO,
  aiHeaders,
  cleanToken,
  clearAISettings,
  maskKey,
  saveAISettings,
  setAIProblem,
  useAIProblem,
  useAISettings,
  type AISettings,
  type ProviderId,
} from "@/lib/aiSettings";
import { describeAIProblem } from "@/lib/aiErrors";
import { notifyError } from "@/lib/notify";

type Status = { kind: "idle" } | { kind: "testing" } | { kind: "ok"; text: string } | { kind: "error"; text: string };

const MODELS_KEY = "mock-interview.models";

/** Header button that shows the current AI source and opens the settings dialog. */
export function AISettingsButton() {
  const settings = useAISettings();
  const [open, setOpen] = useState(false);

  // Other parts of the app (e.g. the upload screen banner) can open the dialog.
  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(OPEN_AI_SETTINGS, show);
    return () => window.removeEventListener(OPEN_AI_SETTINGS, show);
  }, []);

  const problem = useAIProblem();
  const label = settings?.key ? PROVIDER_INFO[settings.provider].name.replace("Google ", "").replace("Anthropic ", "") : "Add AI key";
  // Red: the key can't work until fixed (rejected, no quota). Amber: temporary (rate limit, slow) or no key.
  const serious = problem?.kind === "invalid_key" || problem?.kind === "quota" || problem?.kind === "model";
  const dot = !settings?.key ? "bg-warning" : problem ? (serious ? "bg-danger" : "bg-warning") : "bg-success";
  const status = settings?.key && problem ? describeAIProblem(problem) : null;

  return (
    <>
      <button
        type="button"
        className="btn-secondary min-w-11 px-3!"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        title={status ? `${status.title}. Open AI settings.` : "AI settings"}
      >
        <span className="relative grid size-2.5 place-items-center" aria-hidden="true">
          <span className={`absolute -inset-[3px] rounded-full opacity-20 ${dot}`} />
          <span className={`relative size-2 rounded-full ring-2 ring-surface ${dot}`} />
        </span>
        <span className="sr-only sm:not-sr-only">
          {settings?.key ? `AI: ${label}` : label}
          {status && <span className={serious ? "text-danger" : "text-warning"}> · {status.badge}</span>}
        </span>
        <span className="sm:hidden" aria-hidden="true">
          AI
        </span>
      </button>
      {open && <AISettingsDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function AISettingsDialog({ onClose }: { onClose: () => void }) {
  const saved = useAISettings();
  const ref = useRef<HTMLDialogElement>(null);
  const [form, setForm] = useState<AISettings>(() => saved ?? { provider: "gemini", key: "", model: "", remember: false });
  const [reveal, setReveal] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  // Models the key can use, filled by "Test key" (kept for the session so the list survives reopening).
  const [models, setModels] = useState<string[]>(() => {
    try {
      const m = JSON.parse(sessionStorage.getItem(MODELS_KEY) ?? "null") as { provider: string; list: string[] } | null;
      return m && m.provider === (saved?.provider ?? "gemini") ? m.list : [];
    } catch {
      return [];
    }
  });
  const [autoModel, setAutoModel] = useState("");
  const info = PROVIDER_INFO[form.provider];
  const set = <K extends keyof AISettings>(k: K, v: AISettings[K]) => {
    setForm((f) => ({ ...f, [k]: v, ...(k === "provider" || k === "key" ? { model: "" } : {}) }));
    if (k === "provider" || k === "key") {
      setModels([]);
      setAutoModel("");
    }
    setStatus({ kind: "idle" });
  };

  // Open as a modal on mount. Idempotent for Strict Mode's double effect run; no close() in
  // cleanup, because that fires the close event and would unmount the dialog immediately.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function test() {
    setStatus({ kind: "testing" });
    try {
      const res = await fetch("/api/ai-check", { method: "POST", headers: aiHeaders(form) });
      const d = await res.json();
      if (d.ok) {
        setStatus({ kind: "ok", text: `Connected to ${d.provider}. ${d.models?.length ? `${d.models.length} models available.` : ""}` });
        setAIProblem(null);
        setAutoModel(form.model ? "" : d.model);
        setModels(d.models ?? []);
        sessionStorage.setItem(MODELS_KEY, JSON.stringify({ provider: form.provider, list: d.models ?? [] }));
      } else if (d.aiError) {
        // Explain the kind of failure (quota used up, rate limited, ...) instead of a raw status code.
        const { title, text } = describeAIProblem(d.aiError);
        setStatus({ kind: "error", text: `${title}. ${text}` });
      } else setStatus({ kind: "error", text: d.error ?? "Test failed." });
    } catch {
      setStatus({ kind: "error", text: "Could not reach the server." });
      notifyError("Couldn't test your key", "The app's server did not answer. Check your connection and try again.");
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="ai-title"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[min(100%-2rem,32rem)] overflow-y-auto overscroll-contain rounded-card border border-border bg-surface p-0 text-fg shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-sm"
    >
      <form
        method="dialog"
        className="space-y-5 p-5 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (cleanToken(form.key)) saveAISettings(form);
          onClose();
        }}
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="ai-title" className="text-lg font-semibold">
              AI settings
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">Use your own API key to generate and score questions.</p>
          </div>
          <button type="button" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-control text-muted-foreground hover:bg-surface-2" aria-label="Close">
            ✕
          </button>
        </div>

        <fieldset>
          <legend className="label">Provider</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {(Object.keys(PROVIDER_INFO) as ProviderId[]).map((id) => {
              const p = PROVIDER_INFO[id];
              const on = form.provider === id;
              return (
                <label
                  key={id}
                  className={`flex min-h-11 cursor-pointer flex-col justify-center rounded-control border px-3 py-2 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--ring)] ${
                    on ? "border-brand bg-brand/10" : "border-border hover:bg-surface-2"
                  }`}
                >
                  <input type="radio" name="provider" className="sr-only" checked={on} onChange={() => set("provider", id)} />
                  <span className="font-medium">{p.name}</span>
                  <span className={`text-xs ${p.free ? "text-success" : "text-muted-foreground"}`}>{p.free ? "Free tier" : "Paid"}</span>
                </label>
              );
            })}
          </div>
          <p className="hint">
            {info.note}{" "}
            <a href={info.keyUrl} target="_blank" rel="noreferrer" className="font-medium text-brand underline underline-offset-2">
              Get a {info.name} key ↗
            </a>
          </p>
        </fieldset>

        <div>
          <label htmlFor="ai-key" className="label">
            API key
          </label>
          <div className="flex gap-2">
            <input
              id="ai-key"
              type={reveal ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              className="field font-mono"
              placeholder={info.placeholder}
              value={form.key}
              onChange={(e) => set("key", e.target.value)}
            />
            <button type="button" className="btn-secondary shrink-0 px-3!" onClick={() => setReveal(!reveal)} aria-pressed={reveal}>
              {reveal ? "Hide" : "Show"}
            </button>
          </div>
        </div>

        <div>
          <label htmlFor="ai-model" className="label">
            Model <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <select id="ai-model" className="field font-mono" value={form.model} onChange={(e) => set("model", e.target.value)}>
            <option value="">Automatic{autoModel ? ` (${autoModel})` : " (recommended)"}</option>
            {form.model && !models.includes(form.model) && <option value={form.model}>{form.model}</option>}
            {models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <span className="hint">{models.length ? "Models your key can use." : "Press Test key to load the models your key can use."}</span>
        </div>

        <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
          <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--brand)]" checked={form.remember} onChange={(e) => set("remember", e.target.checked)} />
          <span>
            Remember on this device
            <span className="block text-xs text-muted-foreground">Otherwise the key is cleared when you close the tab.</span>
          </span>
        </label>

        {status.kind !== "idle" && (
          <p
            role="status"
            className={`rounded-control p-3 text-sm ${
              status.kind === "ok" ? "bg-success/10 text-success" : status.kind === "error" ? "bg-danger/10 text-danger" : "bg-surface-2 text-muted-foreground"
            }`}
          >
            {status.kind === "testing" ? "Testing your key…" : status.text}
          </p>
        )}

        <p className="rounded-control bg-surface-2 p-3 text-xs text-muted-foreground">
          🔒 Your key stays in this browser. It is sent to this app&apos;s server only to call {info.name} for your requests and is never stored there.
          {" "}Without a key, the app runs in offline mode with a built-in question bank.
        </p>

        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          {saved?.key ? (
            <button
              type="button"
              className="btn-secondary text-danger!"
              onClick={() => {
                clearAISettings();
                setForm((f) => ({ ...f, key: "" }));
                setStatus({ kind: "idle" });
              }}
            >
              Remove saved key ({maskKey(saved.key)})
            </button>
          ) : (
            <span />
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" className="btn-secondary" disabled={!form.key.trim() || status.kind === "testing"} onClick={test}>
              Test key
            </button>
            <button className="btn-primary" disabled={!form.key.trim()}>
              Save
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
