# Mock Interview App

Next.js (App Router, TypeScript, Tailwind) app. Upload a resume, get a tailored mock interview/quiz with technical and behavioral questions, scored feedback, and a final report.

## Run

```bash
cd mock-interview-app
npm install
npm run dev                  # http://localhost:3000
```

**AI providers** (`lib/ai.ts`): Claude, OpenAI, Google Gemini, Groq and xAI Grok. Gemini, Groq, xAI and OpenAI share one OpenAI-compatible client.

- **Users bring their own key; server keys are never used.** The header's **AI** / **Add AI key** button (or the banner on the upload screen) opens *AI settings*. Pick a provider (Gemini and Groq have free tiers), paste a key, **Test key**, pick a model (or Automatic), **Save**. `.env*` AI keys are ignored, so nobody can run on the app owner's key.
- The key is stored only in the browser (sessionStorage, or localStorage with "Remember on this device"), sent to this app's API routes in `x-ai-provider` / `x-ai-key` / `x-ai-model` headers, forwarded to the provider, and never stored or logged on the server.
- **Test key** (`POST /api/ai-check`) makes a tiny request and returns the chat models the key can use (embeddings, audio, image models filtered out), which fill the Model dropdown.
- **Automatic model:** OpenAI `gpt-4o-mini`, Claude `claude-sonnet-5-5`; Gemini/Groq/xAI pick from their `/models` list (Gemini: newest stable flash; Groq: `llama-3.3-70b-versatile` if available).
- If the user's key fails (invalid, quota), the session falls back to the offline bank and shows why.

With no key (or if the user's key fails) the app falls back to **offline mode**: heuristic resume parsing, a built-in question bank matched to detected skills, and key-point scoring. The session shows a notice with the reason.

Model JSON varies in casing and shape, so `app/api/questions/route.ts` normalizes fields (category, type, keyPoints, code) instead of rejecting them.

## Flow

1. **Upload** (PDF, DOCX, TXT up to 5 MB, or pasted text) -> `POST /api/resume`
2. **Setup**: role, level, format (interview / quiz / both), question count, optional job description -> `POST /api/questions`
3. **Session**: one question at a time, with an optional countdown timer (Off, 30s, 1, 2, 3 or 5 min). When time runs out the current answer is auto-submitted (blank MCQ counts as wrong). MCQ is graded instantly; open answers (technical and STAR behavioral) -> `POST /api/evaluate`. Feedback shown after each answer.
4. **Report**: overall %, average time per answer, timed-out count, technical vs behavioral scores, focus areas, per-question review, print to PDF.

## Skill focus and coding challenges

- **Question types:** Setup has a "Question types" multi-select: Technical, Behavioral, Coding (any combination, at least one). Only relevant settings appear: Answer format and question count for technical/behavioral, skill focus for technical/coding, exercise count (1-5) for coding. Choosing only Coding gives a pure coding round. A live summary shows the total number of items.

- **Focus:** in Setup, "What do you want to practice?" lists the resume skills as toggle chips (default: all skills). Pick one or more, or add a language not on the resume (e.g. Go, Python). Technical questions, coding challenges and offline fallback questions are limited to the focus.
- **Coding challenges:** 1-5 exercises when Coding is selected, placed after the technical questions. Each has a prompt, starter code, a code editor (line numbers, Tab indents, Ctrl/Cmd+Enter submits) and test cases.
  - **Editor** (`components/CodeEditor.tsx`): Monaco, the editor engine of VS Code, with the Dark+ theme, syntax highlighting, JS/TS IntelliSense, bracket colorization, indent guides, a `solution.<ext>` tab, breadcrumb, and a blue status bar (line/column, indentation, language). Ctrl/Cmd+Enter submits; the `your code here` placeholder starts selected. Grows with the code (240-520px). Monaco is loaded from the jsDelivr CDN, so it needs internet. Touch devices get a lightweight VS Code-styled textarea instead (Monaco's touch support is poor).
  - **JavaScript** tests run in the browser in a sandboxed Web Worker (`lib/runTests.ts`): async functions are awaited, no DOM access, 3-second timeout to stop infinite loops, deep-equality comparison. "Run tests" shows pass/fail per case; submitting re-runs the tests so the score uses the latest code.
  - **Other languages** (Python, TypeScript, SQL, Java, ...) can't execute in the browser; the AI reviews the code against the listed tests.
  - Scoring: AI review weighted on test results (correctness, edge cases, complexity, readability) plus a formatted reference solution. Offline: score = passed/total × 5.
  - The timer gives coding challenges 3× the per-question time.
- AI challenges are cleaned up: one-line `{ }` starters are expanded to a multi-line stub, tests with truncated `...` values are dropped, network/fetch tasks lose their tests (reviewed by AI instead), and the prompt forbids network, timers and randomness.
- The questions route normalizes AI test cases: if the starter function takes one parameter but a test spreads the array across several args, the args are wrapped (`fixArity`).

## UI / UX

Designed with the `ui-design` skill (`../.claude/skills/ui-design`).

- **Tokens and components:** `app/globals.css` holds light/dark color tokens (follows the OS setting), radius and shadow tokens, and reusable classes (`card`, `btn-primary`, `btn-secondary`, `field`, `label`, `badge`). All text/background pairs were checked with `check_contrast.py` and pass WCAG AA in both themes.
- **Responsive:** mobile-first. Verified in a real browser at 375px (phone) and 1280px (desktop) with no horizontal overflow. Controls are at least 44px tall, inputs use 16px text on phones (no iOS zoom), and the Next/Submit bar sticks to the bottom of the screen on phones.
- **Guidance:** step indicator, drag-and-drop upload with file validation, segmented choices for level and format, STAR hint chips and a word counter on behavioral answers, a score ring and color-coded scores in the report.
- **Keyboard:** A-D or 1-4 answer multiple choice, Ctrl/Cmd+Enter submits a written answer, focus moves to each new question, visible focus rings, skip link.
- **Accessibility:** labelled inputs, `role="timer"`, `role="progressbar"`, live-region feedback, `aria-current` on the active step, reduced-motion support.
- **Privacy blur:** resume details (name, headline, years, skills on the "Resume analyzed" card, and the uploaded file name) are blurred by default. "Show resume" / "Hide resume" in the header or on the card toggles them everywhere (shared via `PrivacyContext`). While hidden, the text is also hidden from screen readers ("Name hidden") and cannot be selected.
- **Print:** "Save as PDF" prints the report with all answers expanded and the controls hidden.

## Structure

| Path | Purpose |
|---|---|
| `app/api/resume/route.ts` | File/text extraction (`unpdf`, `mammoth`), profile via Claude or heuristic |
| `app/api/questions/route.ts` | Question generation (validated with zod), offline fallback |
| `app/api/evaluate/route.ts` | MCQ grading, AI scoring, offline fallback |
| `lib/ai.ts` | Claude client + JSON parsing helper |
| `lib/fallback.ts` | Heuristic parser, offline question and coding bank (JS/Python), key-point and test-based scorers |
| `lib/runTests.ts` | Sandboxed Web Worker test runner for JavaScript challenges |
| `lib/types.ts` | Shared types |
| `components/InterviewApp.tsx` | Client UI: upload, setup, session, report |

## Notes

- Resume text is only sent to the configured AI provider when an API key is set; nothing is stored on disk or in a database.
- This Next.js version enables `cacheComponents`, so route files must not export `runtime`.
- Behavioral questions are scored on STAR elements (situation, task, action, result, lesson).
- Related Claude Code skills live in `../.claude/skills/` (resume-intake, mock-interview, interview-quiz).

## Limits / next steps

- Scanned (image-only) PDFs are not supported (no OCR).
- Offline scoring is keyword-based and approximate.
- Tested live with OpenAI (`gpt-4o-mini`) for profile extraction, question generation in all three modes, and answer scoring. The Anthropic path is type-checked only.
- Ideas: session history, timed mode, voice answers.
