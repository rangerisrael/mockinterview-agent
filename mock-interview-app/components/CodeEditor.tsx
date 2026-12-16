"use client";

import { useEffect, useRef, useState } from "react";
import Editor, { type OnMount } from "@monaco-editor/react";

/** Monaco language ids and file extensions for the languages challenges use. */
const LANGS: Record<string, { id: string; ext: string; label: string; color: string; tab: number }> = {
  javascript: { id: "javascript", ext: "js", label: "JavaScript", color: "#f1e05a", tab: 2 },
  js: { id: "javascript", ext: "js", label: "JavaScript", color: "#f1e05a", tab: 2 },
  typescript: { id: "typescript", ext: "ts", label: "TypeScript", color: "#3178c6", tab: 2 },
  ts: { id: "typescript", ext: "ts", label: "TypeScript", color: "#3178c6", tab: 2 },
  python: { id: "python", ext: "py", label: "Python", color: "#3572a5", tab: 4 },
  java: { id: "java", ext: "java", label: "Java", color: "#b07219", tab: 4 },
  sql: { id: "sql", ext: "sql", label: "SQL", color: "#e38c00", tab: 2 },
  php: { id: "php", ext: "php", label: "PHP", color: "#4f5d95", tab: 4 },
  go: { id: "go", ext: "go", label: "Go", color: "#00add8", tab: 4 },
  csharp: { id: "csharp", ext: "cs", label: "C#", color: "#178600", tab: 4 },
  "c#": { id: "csharp", ext: "cs", label: "C#", color: "#178600", tab: 4 },
  cpp: { id: "cpp", ext: "cpp", label: "C++", color: "#f34b7d", tab: 4 },
  "c++": { id: "cpp", ext: "cpp", label: "C++", color: "#f34b7d", tab: 4 },
  ruby: { id: "ruby", ext: "rb", label: "Ruby", color: "#701516", tab: 2 },
  kotlin: { id: "kotlin", ext: "kt", label: "Kotlin", color: "#a97bff", tab: 4 },
  rust: { id: "rust", ext: "rs", label: "Rust", color: "#dea584", tab: 4 },
};

export const langInfo = (language?: string) =>
  LANGS[(language ?? "").toLowerCase()] ?? { id: "plaintext", ext: "txt", label: language || "Plain text", color: "#858585", tab: 2 };

const MONO = "var(--font-geist-mono), Consolas, 'Courier New', monospace";

interface Props {
  value: string;
  language?: string;
  disabled: boolean;
  onChange: (v: string) => void;
  onSubmit: () => void;
}

/** Touch devices get a lightweight editor: Monaco's touch support is poor. */
const prefersSimpleEditor = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

export default function CodeEditor({ value, language, disabled, onChange, onSubmit }: Props) {
  const info = langInfo(language);
  const [simple] = useState(prefersSimpleEditor);
  const [cursor, setCursor] = useState({ line: 1, col: 1 });
  const [height, setHeight] = useState(280);
  const submitRef = useRef(onSubmit);
  useEffect(() => {
    submitRef.current = onSubmit;
  }, [onSubmit]);

  const onMount: OnMount = (editor, monaco) => {
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => submitRef.current());
    editor.onDidChangeCursorPosition((e) => setCursor({ line: e.position.lineNumber, col: e.position.column }));
    // Grow with the code (like an inline VS Code cell), within limits.
    const fit = () => setHeight(Math.min(Math.max(editor.getContentHeight(), 240), 520));
    editor.onDidContentSizeChange(fit);
    fit();
    // Select the "your code here" comment so typing replaces it.
    const match = editor.getModel()?.findMatches("(//|#|--)\\s*your code here", false, true, false, null, false)[0];
    if (match) editor.setSelection(match.range);
    editor.focus();
  };

  return (
    <div className="overflow-hidden rounded-control border border-[#2b2b2b] bg-[#1e1e1e] shadow-card focus-within:border-[#007acc]">
      {/* Tab bar */}
      <div className="flex h-9 items-stretch bg-[#252526] text-[13px]" aria-hidden="true">
        <div className="flex items-center gap-2 border-t-2 border-[#007acc] bg-[#1e1e1e] px-3 text-[#ffffff]">
          <span className="size-2.5 rounded-full" style={{ background: info.color }} />
          <span>solution.{info.ext}</span>
          <span className="ml-1 text-[#858585]">×</span>
        </div>
        <div className="flex-1 border-b border-[#2b2b2b]" />
      </div>
      {/* Breadcrumb */}
      <div className="flex h-6 items-center gap-1 px-3 text-xs text-[#a9a9a9]" aria-hidden="true">
        <span>interview</span>
        <span>›</span>
        <span>solution.{info.ext}</span>
      </div>

      {simple ? (
        <SimpleEditor value={value} disabled={disabled} tab={info.tab} onChange={onChange} onSubmit={onSubmit} onCursor={setCursor} />
      ) : (
        <div style={{ height }}>
          <Editor
            value={value}
            language={info.id}
            theme="vs-dark"
            onChange={(v) => onChange(v ?? "")}
            onMount={onMount}
            loading={<p className="p-4 font-mono text-sm text-[#858585]">Loading editor…</p>}
            options={{
              readOnly: disabled,
              fontFamily: MONO,
              fontSize: 14,
              lineHeight: 22,
              tabSize: info.tab,
              insertSpaces: true,
              minimap: { enabled: false },
              scrollBeyondLastLine: false,
              automaticLayout: true,
              padding: { top: 10, bottom: 10 },
              bracketPairColorization: { enabled: true },
              guides: { bracketPairs: "active", indentation: true },
              renderLineHighlight: "all",
              smoothScrolling: true,
              cursorBlinking: "smooth",
              cursorSmoothCaretAnimation: "on",
              wordWrap: "off",
              fixedOverflowWidgets: true,
              scrollbar: { alwaysConsumeMouseWheel: false, verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
              ariaLabel: "Code editor. Press Ctrl+Enter to submit.",
            }}
          />
        </div>
      )}

      {/* Status bar */}
      <div className="flex h-6 items-center justify-between bg-[#007acc] px-3 text-xs text-white">
        <span className="flex items-center gap-3">
          <span aria-hidden="true">⎇ main</span>
          <span className="hidden sm:inline">Ctrl + Enter to submit</span>
        </span>
        <span className="flex items-center gap-3" aria-live="off">
          <span>
            Ln {cursor.line}, Col {cursor.col}
          </span>
          <span className="hidden sm:inline">Spaces: {info.tab}</span>
          <span className="hidden sm:inline">UTF-8</span>
          <span>{info.label}</span>
        </span>
      </div>
    </div>
  );
}

/** Textarea fallback for touch devices, styled like VS Code Dark+. */
function SimpleEditor({
  value,
  disabled,
  tab,
  onChange,
  onSubmit,
  onCursor,
}: {
  value: string;
  disabled: boolean;
  tab: number;
  onChange: (v: string) => void;
  onSubmit: () => void;
  onCursor: (c: { line: number; col: number }) => void;
}) {
  const lines = Math.max(value.split("\n").length, 10);
  const report = (el: HTMLTextAreaElement) => {
    const before = el.value.slice(0, el.selectionStart).split("\n");
    onCursor({ line: before.length, col: before[before.length - 1].length + 1 });
  };
  return (
    <div className="flex max-h-[60vh] overflow-auto">
      <div aria-hidden="true" className="select-none py-2.5 pl-3 pr-3 text-right text-sm leading-[22px] text-[#858585]" style={{ fontFamily: MONO }}>
        {Array.from({ length: lines }, (_, k) => (
          <div key={k}>{k + 1}</div>
        ))}
      </div>
      <label htmlFor="code" className="sr-only">
        Your solution
      </label>
      <textarea
        id="code"
        value={value}
        disabled={disabled}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        wrap="off"
        rows={lines}
        onChange={(e) => {
          onChange(e.target.value);
          report(e.target);
        }}
        onSelect={(e) => report(e.currentTarget)}
        onKeyDown={(e) => {
          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
            e.preventDefault();
            onSubmit();
          } else if (e.key === "Tab" && !e.shiftKey) {
            e.preventDefault();
            const el = e.currentTarget;
            const { selectionStart: a, selectionEnd: b } = el;
            const pad = " ".repeat(tab);
            onChange(value.slice(0, a) + pad + value.slice(b));
            requestAnimationFrame(() => el.setSelectionRange(a + tab, a + tab));
          }
        }}
        className="min-w-0 flex-1 resize-none overflow-x-auto overflow-y-hidden whitespace-pre bg-transparent py-2.5 pr-3 text-sm leading-[22px] text-[#d4d4d4] caret-[#aeafad] outline-none selection:bg-[#264f78] disabled:opacity-70"
        style={{ fontFamily: MONO }}
      />
    </div>
  );
}
