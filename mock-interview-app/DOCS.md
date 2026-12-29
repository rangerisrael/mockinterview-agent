# MockMate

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
- The key and model are cleaned to visible ASCII (`cleanToken` in `lib/aiSettings.ts`) when saved, tested and sent. Phone keyboards and copy-paste can add invisible characters (zero-width or non-breaking spaces, line breaks). `fetch()` then fails with "String contains non ISO-8859-1 code point". Keys saved before this fix are cleaned when they are sent.
- **Test key** (`POST /api/ai-check`) makes a tiny request and returns the chat models the key can use (embeddings, audio, image models filtered out), which fill the Model dropdown.
- **Automatic model:** OpenAI `gpt-4o-mini`, Claude `claude-sonnet-5-5`; Gemini/Groq/xAI pick from their `/models` list (Gemini: newest stable flash; Groq: `llama-3.3-70b-versatile` if available).
- If the user's key fails (invalid, quota), the session falls back to the offline bank and shows why.

With no key (or if the user's key fails) the app falls back to **offline mode**: heuristic resume parsing, a built-in question bank matched to detected skills, and key-point scoring. The session shows a notice with the reason.

Model JSON varies in casing and shape, so `app/api/questions/route.ts` normalizes fields (category, type, keyPoints, code) instead of rejecting them.

## When the AI key fails (stuck, used up, rate limited)

Free keys run out or hit per-minute limits often, so failures are sorted into kinds the user can act on (`lib/aiErrors.ts`, shared by server and browser):

| Kind | Typical cause | What happens |
|---|---|---|
| `invalid_key` | 401/403, or Gemini/xAI "API key not valid" (400) | Stops at once. Toast with "AI settings" button. Badge: red, "key rejected". |
| `quota` | OpenAI `insufficient_quota`, 402, Anthropic "credit balance", Gemini `…PerDay…` and Groq "tokens/requests per day (TPD/RPD)" 429s | Stops at once. Toast explains free tiers reset daily and suggests a free Gemini or Groq key. Badge: red, "quota used up". |
| `rate_limit` | 429 per-minute limits | Waits the time the provider asks for (Retry-After header, or "try again in 7s" / `retryDelay` in the body) and retries, up to 2 times, if the wait is 20s or less. A longer wait is reported with the number of seconds. Badge: amber. |
| `timeout` | No answer | Each call has a hard limit (60s), and each request has a total budget: questions 110s, evaluate 45s, key test 40s. When the budget is used up, the request falls back to offline straight away. |
| `unavailable` | 5xx, overloaded, network | Retried once after 1.5s. |
| `model` | 404, unknown or retired model | Toast suggests clearing the model field. |

- **Stop early** (`aiFor` in `lib/ai.ts`): after a key-level failure (`invalid_key`, `quota`, `model`, a lasting `rate_limit`, `unavailable`), every later call in the same request fails immediately. A 40-question per-skill run with a dead key makes about 5 provider requests instead of 20 or more, and falls back to the offline bank in well under a second.
- **What the routes return:** `/api/questions` and `/api/evaluate` return `aiError` (kind, provider, short detail, retryAfter) when the AI couldn't be used. `/api/ai-check` returns it on a failed test.
- **Toasts (Sonner):** `<Toaster>` is in `app/layout.tsx`, top center, placed below the header so it never covers the AI settings button. `lib/notify.ts` has `reportAI(problem)`, which shows the toast (with an "AI settings" button when the fix is there; errors in red, temporary problems as amber warnings). The same kind isn't toasted again within 60s, so a run of failing answers doesn't stack toasts. `notifyError()` covers other failures: resume upload, preparing questions, scoring an answer (the answer stays, so the user can submit again), and the key test.
- **Header badge:** the "AI: OpenAI" button shows the latest problem ("· quota used up", "· rate limited", …) with a red or amber dot. It clears after a successful AI call, a passing Test, or saving a new key.
- **Browser time limit:** every API call from the browser gives up after 150s with a readable message, so the UI can't spin forever.

## Flow

1. **Upload** (PDF, DOCX, TXT up to 5 MB, or pasted text) -> `POST /api/resume`
2. **Setup**: role, level, format (interview / quiz / both), question count, optional job description -> `POST /api/questions`
3. **Session**: one question at a time, with an optional countdown timer (Off, 30s, 1, 2, 3 or 5 min). When time runs out the current answer is auto-submitted (blank MCQ counts as wrong). MCQ is graded instantly; open answers (technical and STAR behavioral) -> `POST /api/evaluate`. Feedback shown after each answer.
   - **Suggested answers sound like a person talking.** Every written question shows a suggested answer in first person, with natural spoken sentences and short paragraphs, never a bullet list. The session sends a short `background` (headline, top skills, most recent role) with each answer so the suggestion fits the candidate.
     - **Answered, with AI:** "Your answer, improved". The AI rewrites the candidate's own answer, keeping their examples and voice, fixing mistakes and adding what's missing (`answerKind: "improved"`).
     - **Skipped, with AI:** "How you could answer". A separate short AI request writes a sample answer (score 0, the key points listed under "To improve").
     - **Rules for the AI** (`TECHNICAL_VOICE` / `BEHAVIORAL_VOICE` in `app/api/evaluate/route.ts`): technical answers are 90–170 words and lead with a direct answer, then reasoning, one trade-off and a short example. Behavioral answers are 120–200 words, as one STAR story. No invented employers, numbers or projects: placeholders like `[project name]` are used instead, and the UI then shows "Fill the [brackets] with your own details". `tidy()` strips any markdown the model still sends.
     - **Offline:** `sampleAnswer()` in `lib/fallback.ts` turns the key points into spoken sentences, or for behavioral questions a STAR story with blanks, set in the candidate's latest role.
     - **Multiple choice:** explained as you would say it ("I'd go with A, S3. …"). An empty answer now counts as no answer rather than option A.
4. **Report**: overall %, average time per answer, timed-out count, technical vs behavioral scores, focus areas, per-question review, print to PDF.

## Skill focus and coding challenges

- **IT and other roles:** `isITRole` (`lib/roles.ts`) checks the target role title in the browser and on the server. Outside IT, Coding is disabled, "Technical" means job knowledge for that role, the AI is told not to ask software questions, and offline questions come from `lib/roleBank.ts` (healthcare, finance, sales and service, teaching, office, trades, hospitality, or any job). If a title is judged wrongly, add its words to `lib/roles.ts`.
- **Question types:** Setup has a "Question types" multi-select: Technical, Behavioral, Coding (any combination, at least one). Only relevant settings appear: Answer format and question count for technical/behavioral, skill focus for technical/coding, exercise count (1-5) for coding. Choosing only Coding gives a pure coding round. A live summary shows the total number of items.
- **Question count (3 to 50):** the choices are in `QUESTION_COUNTS` (`components/InterviewApp.tsx`), capped on the server by `MAX_QUESTIONS` (`app/api/questions/route.ts`). Up to 15 questions are written in one AI request. Larger sets are split into parallel batches of about 15 so each answer stays within the token limit. Each batch gets its own difficulty band (easy to hard), leads with different focus skills, and covers different behavioral themes, so the batches don't repeat each other. Near-duplicate prompts are removed.
- **Getting the exact count:** models often write fewer questions than asked or return malformed items. Each question is checked on its own (`QuestionSchema` in the route), so one bad item no longer fails the whole answer. Broken items are repaired where possible: `answerIndex` given as "B", "B) …" or the option's text; `question`/`text` instead of `prompt`; missing `type`/`category`. A multiple-choice question without exactly 4 options and a valid answer is kept as a written question. If the answer is still short, `aiQuestions` asks again up to 2 more times (`TOP_UP_ROUNDS`) for just the missing ones, listing the questions it already has so they aren't repeated. If a batch fails or comes back short, the set is topped up from the offline bank and the session shows a note ("The AI wrote 35 of 50 questions; 10 more come from the offline bank"). The offline bank holds only about 20 technical and behavioral questions, so without an AI key large sets come back shorter; the setup screen says so when more than 20 is picked.
- **Questions per skill (optional):** when Technical is on and specific skills are chosen, a "Set a count for each skill" switch appears. It replaces the total menu with a − / + counter per skill (0 to 15) plus one for Behavioral, with a live total (most 50; coding exercises are counted separately). The rules live in `lib/plan.ts` (`skillPlan`, `questionTotal`, `MAX_QUESTIONS`, `MAX_PER_SKILL`), shared by the setup screen and the server so both agree.
  - Server (`perSkillQuestions` in `app/api/questions/route.ts`): one AI request per skill (and one for behavioral), at most 4 at a time for free-tier rate limits, each asking for that skill's exact count. A skill the AI could not fill is topped up from the offline bank, and duplicates across skills are removed. Technical questions carry a `skill` tag (`Question.skill`). If anything came up short, the session shows a note, e.g. "The AI wrote 14 of 17 questions; 3 more come from the offline bank."
  - Order: skills in the order chosen, then coding, then behavioral.
  - Report: a "Score by skill" card (weakest first, with a bar and question count) appears whenever questions carry a skill tag.
  - Without an AI key the offline bank has only one or two questions per skill, so the set comes back shorter and the note says how many were found.

- **Focus:** in Setup, "What do you want to practice?" lists the resume skills as toggle chips (default: all skills). Pick one or more, or add a language not on the resume (e.g. Go, Python). Technical questions, coding challenges and offline fallback questions are limited to the focus.
- **Coding challenges:** 1-5 exercises when Coding is selected, placed after the technical questions. Each has a prompt, starter code, a code editor (line numbers, Tab indents, Ctrl/Cmd+Enter submits) and test cases.
  - **Editor** (`components/CodeEditor.tsx`): Monaco, the editor engine of VS Code, with the Dark+ theme, syntax highlighting, JS/TS IntelliSense, bracket colorization, indent guides, a `solution.<ext>` tab, breadcrumb, and a blue status bar (line/column, indentation, language). Ctrl/Cmd+Enter submits; the `your code here` placeholder starts selected. Grows with the code (240-520px). Monaco is loaded from the jsDelivr CDN, so it needs internet. Touch devices get a lightweight VS Code-styled textarea instead (Monaco's touch support is poor).
  - **JavaScript** tests run in the browser in a sandboxed Web Worker (`lib/runTests.ts`): async functions are awaited, no DOM access, 3-second timeout to stop infinite loops, deep-equality comparison. "Run tests" shows pass/fail per case; submitting re-runs the tests so the score uses the latest code.
  - **Other languages** (Python, TypeScript, SQL, Java, ...) can't execute in the browser; the AI reviews the code against the listed tests.
  - Scoring: AI review weighted on test results (correctness, edge cases, complexity, readability) plus a formatted reference solution. Offline: score = passed/total × 5.
  - The timer gives coding challenges 3× the per-question time.
- AI challenges are cleaned up: one-line `{ }` starters are expanded to a multi-line stub, tests with truncated `...` values are dropped, network/fetch tasks lose their tests (reviewed by AI instead), and the prompt forbids network, timers and randomness.
- The questions route normalizes AI test cases: if the starter function takes one parameter but a test spreads the array across several args, the args are wrapped (`fixArity`).

## Talking interviewer (3D avatar + voice)

Optional, chosen in setup under **Talking interviewer** (default: Maya; "Off" = text only).

- **Characters:** six POLYGON Office characters (Maya, Daniel, Diana, Marcus, Priya, Leo) plus Mixamo's "Beta". The setup card shows a live preview that waves hello.
- **Animation:** Mixamo clips in `public/mixamo/`: `Talking.fbx` and `Talking (1).fbx` (alternated while speaking), `Standing Greeting.fbx` (intro wave; its first frame is also the held **listening pose**, with breathing and an "mm-hmm" nod added in code) and `Shaking Hands 2.fbx` (end of the interview). Horizontal root motion is stripped so the avatar stays in frame. `Sad Idle.fbx` is no longer used: it is a dejected shuffle (weight shifts, head down) that looked wrong for an interviewer. You can delete it.
- **Retargeting:** POLYGON characters use a different 55-bone rig. `components/Interviewer3D.tsx` animates a hidden Mixamo skeleton and copies it onto the POLYGON bones every frame (map in `lib/avatars.ts`, `POLYGON_BONES`) in two steps: (1) the same world-space rotation change since the rest pose, which keeps the bone's twist; (2) a swing so each limb points in exactly the same direction as the source limb (`AIM` map). Step 2 is needed because the two T-poses differ slightly. Without it, every gesture came out wrong: wide arms, splayed legs and a low wave. Verified side by side against Beta on the same frames; upper-arm direction vectors match exactly.
- **Voice:** the browser's built-in speech (Web Speech API), so **no API key and no cost**. It reads an intro, each question (code is not read aloud; multiple-choice options are), and short spoken feedback after scoring, then says goodbye and offers a handshake on the last question. Pick the voice and pace in setup (Edge's "Online (Natural)" voices sound best). The voice is chosen by the avatar's gender unless one is picked.
- **Timer:** pauses while the question is being read and starts when the interviewer stops talking. A watchdog ends the speech state if the browser never fires `end`.
- **Talking motion:** Beta and the POLYGON characters have no mouth shapes, so speech is shown with the talking clips plus a head nod on every spoken word (`speechActivity.pulse`).
- **Answer by voice:** a mic button on written answers dictates into the textbox (Chrome/Edge; hidden where unsupported). The interviewer stops talking when you start recording.
- **Controls:** Repeat question, Voice on/off, live caption of what the interviewer said.
- **Performance:** three.js loads only when an interviewer is shown (`next/dynamic`). The first view loads about 4.5 MB (Beta rig, talk and idle clips, character, texture); greeting, handshake and the second talk clip load in the background. Rendering pauses when the panel is off-screen or the tab is hidden. Reduced-motion users get the idle pose only.
- **Fallbacks:** missing POLYGON files → Beta; missing Mixamo files or no WebGL → a 2D initial badge that pulses while speaking; no speech support → captions only.

### Asset licensing (important)

- **Committed:** `public/avatars/polygon/`, which holds the six characters the app uses and one texture (about 2.5 MB), so deployments such as Vercel show the real characters instead of Beta. They were extracted from `POLYGON_Office_SourceFiles_v4.zip`: `SourceFiles/Characters/SK_Chr_{Business,Boss,Developer}_{Female,Male}_01.fbx` and `SourceFiles/Textures/PolygonOffice_Texture_01_A.png`.
- **Not committed:** `public/mixamo/Polygon/`, the full Synty source zips (333 MB, over GitHub's 100 MB file limit).
- **Licensing:** the Synty and Mixamo files are licensed assets, and while this repo is public, anyone can download them from it. Synty's licence restricts redistributing raw assets, so consider making the repo private. Any deployed site also serves the files to visitors' browsers.
- If the character files are missing, the app still works and uses Beta.

## UI / UX

Designed with the `ui-design` skill (`../.claude/skills/ui-design`).

- **Tokens and components:** `app/globals.css` holds light/dark color tokens (follows the OS setting), radius and shadow tokens, and reusable classes (`card`, `btn-primary`, `btn-secondary`, `field`, `label`, `badge`). All text/background pairs were checked with `check_contrast.py` and pass WCAG AA in both themes.
- **Responsive:** mobile-first. Verified in a real browser at 375px (phone) and 1280px (desktop) with no horizontal overflow. Controls are at least 44px tall, inputs use 16px text on phones (no iOS zoom), and the Next/Submit bar sticks to the bottom of the screen on phones.
- **Guidance:** step indicator, drag-and-drop upload with file validation, segmented choices for level and format, STAR hint chips and a word counter on behavioral answers, a score ring and color-coded scores in the report.
- **Keyboard:** A-D or 1-4 answer multiple choice, Ctrl/Cmd+Enter submits a written answer, focus moves to each new question, visible focus rings, skip link.
- **Accessibility:** labelled inputs, `role="timer"`, `role="progressbar"`, live-region feedback, `aria-current` on the active step, reduced-motion support.
- **Privacy blur:** resume details (name, headline, years, skills on the "Resume analyzed" card, and the uploaded file name) are blurred by default. "Show resume" / "Hide resume" in the header or on the card toggles them everywhere (shared via `PrivacyContext`). While hidden, the text is also hidden from screen readers ("Name hidden") and cannot be selected.
- **Print:** "Save as PDF" prints the report with all answers expanded and the controls hidden.

## History and share links

Two storage modes, picked automatically:

| | Local (default) | Online |
|---|---|---|
| When | `MONGODB_URI` not set, or the user unticks **Save online** | `MONGODB_URI` set on the server |
| History | Browser IndexedDB via `localforage` | MongoDB `history` collection, through `/api/history` |
| Share links | `/#r=<data>`: the report encrypted with the access code inside the link; nothing stored, can't be revoked | `/#s=<id>`: short link; copy kept in `shares` for 180 days (TTL index), revocable |
| Other devices | No | Yes, with the sync code |

- **What's saved:** only interviews that reach the report. Saved: role, level, question types, overall %, and per question the prompt, answer, score and feedback. Never saved: resume text, name, profile, AI keys. The newest 100 per browser (or per owner online) are kept.
- **No accounts.** Each browser makes a random owner key (`localStorage["mock-interview.owner"]`) and sends it as `x-owner`. The server stores only its SHA-256, and every query is filtered by it, so one key can't list, read, overwrite or delete another key's entries. The key is shown in History as the **sync code**: paste it on another device to see the same history. Anyone with the code can see and delete that history.
- **Fallback:** if MongoDB can't be reached when saving, the interview is saved on the device and the user is told. When online, History offers to move device-only interviews to online history.
- **History view** (header button; icon-only on phones): storage status and the Save online toggle, a progress summary, a bar chart of the last 12 scores, and the list. Open an entry to see its report; delete one with its trash icon, or **Select** several (or Select all) and delete them together. Deletes show an Undo toast; "Clear all history" asks first.
- **Share link + access code.** Every report the user owns has **Share link**. It opens a dialog with the link and an 8-character access code (`XXXX-XXXX`, no look-alike characters), shown only once. The viewer needs both: opening the link asks for the code before anything is shown. Send the code separately from the link.
  - Online: the server stores only an scrypt hash of the code and returns the report only for the right code. 10 wrong codes lock the link for 15 minutes (atomic counter). The sharer sees **Shared links** in History and can **Revoke** any link; it stops working at once. A lost code can't be recovered: revoke and share again.
  - Local: the report is deflated and encrypted (PBKDF2-SHA256, 250k iterations → AES-256-GCM) with the code, inside the link. There is no attempt limit, so the iteration count is what slows guessing.
  - The id or data sits after `#`, which browsers don't send when loading the page. A revoked, expired or cut-off link shows "This report isn't available".

### Setting up online storage

1. Create a free MongoDB Atlas cluster and a database user. You don't need to create the database or collections: the app creates `mock-interview` with its `history` and `shares` collections and indexes on first use.
2. Set `MONGODB_URI` (and optionally `MONGODB_DB`, default `mock-interview`) in `.env.local`, and in Vercel under Project → Settings → Environment Variables.
3. In Atlas → Network Access, allow your own IP for local development. Vercel's functions don't have fixed IPs, so production needs `0.0.0.0/0` (the password still protects the database) or a Vercel ↔ Atlas integration.

| Route | Purpose |
|---|---|
| `GET /api/storage` | `{ online }`: whether `MONGODB_URI` is set |
| `GET /api/history` | This owner's entries (summaries) |
| `POST /api/history` | Save an entry (with `id`: restore after Undo) |
| `DELETE /api/history` | `{ ids }` or `{ all: true }` |
| `GET /api/history/[id]` | One full entry |
| `POST /api/share` | Create a share (owner key) → `{ id, code }`; the code is returned only here |
| `GET /api/share` | This owner's shared links |
| `GET /api/share/[id]` | `{ protected: true }` if the link exists (no report data) |
| `POST /api/share/[id]` | `{ code }` → the report; 403 with `triesLeft`, 429 when locked |
| `DELETE /api/share/[id]` | Revoke (owner only) |

## Jobs from JobMate

JobMate (the `job-finder` project) opens MockMate at `/#job=<JSON>` with `role`, `company`, `level` and `description`. `lib/handoff.ts` reads and trims them, fills in the setup, and removes them from the address bar. The resume is not passed along; the candidate adds it here.

## Visitor tracking

Counts visitors per day. Open `/admin` and enter `ADMIN_PASSWORD` to open the admin dashboard: devices today, over 7 and over 30 days, interviews saved online, and a chart and table per day. Select a day for its visit log: device, IP hash, browser, first and last seen.

- **Setup:** needs `MONGODB_URI`, `VISIT_SECRET` (hashes IPs) and `ADMIN_PASSWORD` (opens the page). Without them, nothing is recorded. `VISIT_TIMEZONE` sets when a day starts (default `Asia/Manila`).
- **Stored:** the `visits` collection has one record per device per day: random device id (`localStorage["mock-interview.visitor"]`), keyed hash of the IP, browser user agent, page loads, first and last seen. Records are deleted after 90 days. The device id is separate from the history owner key, so visits aren't linked to interviews.
- **Limits:** a "device" is one browser; clearing site data or using a private window counts as a new one. `POST /api/visit` is public, so counts can be inflated. Changing `VISIT_SECRET` makes known IPs look new.

| Route | Purpose |
|---|---|
| `POST /api/visit` | `{ device }`: records a page load |
| `GET /api/admin/visitors` | Daily counts; needs the `x-admin-password` header |
| `GET /api/admin/visitors?day=YYYY-MM-DD` | That day's visit log (newest 500 devices); same header |

### Google Analytics

`components/GoogleAnalytics.tsx` loads the tag for the stream in `lib/analytics.ts` on the deployed home page only: not on localhost, `/admin` or shared report links. Ad features are off, and no analytics cookies are set in the EEA, UK and Switzerland because the app has no consent banner. `/admin` links to the reports.

## Brand

- **Logo:** `LogoMark` in `components/Logo.tsx`, a 3D speech bubble with a raised M that follows the theme colour. `app/icon.svg`, `app/apple-icon.png` and `app/favicon.ico` are the same drawing in blue; update them if the logo changes.
- **Mascot:** Mate, in `components/Mascot.tsx`. An SVG with six poses: `wave`, `think`, `cheer`, `notes`, `oops`, `guard`. It is hidden from screen readers and in print, and stays still when the OS asks for reduced motion.
- Internal names (`mock-interview.*` storage keys, the `mock-interview` database, the package and folder) keep the old name so nobody loses saved data.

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
| `components/Interviewer.tsx` | Interviewer panel (session) and picker with preview, voice and pace (setup) |
| `components/Interviewer3D.tsx` | three.js scene: FBX loading, Mixamo → POLYGON retargeting, clip blending |
| `lib/avatars.ts` | Avatar list, clip paths, bone map |
| `lib/speech.ts` | Browser text-to-speech, voice picking, spoken scripts, voice dictation |
| `lib/history.ts` | History in IndexedDB or online (MongoDB), mode switch, owner key / sync code, `useHistory` synced across tabs |
| `lib/share.ts` | Share links + access codes: short `#s=` (online) or encrypted `#r=` (deflate + AES-GCM); list / revoke |
| `lib/accessCode.ts` | Access code generation, normalizing and formatting |
| `lib/report.ts` | Stored report shape, zod schemas shared by browser and server, `slimResults`, `scorePct` |
| `lib/mongo.ts` | Server-only MongoDB client (cached), collections, owner-key hashing |
| `app/api/storage`, `app/api/history`, `app/api/share` | Online storage routes |

## Notes

- Resume text is only sent to the configured AI provider when an API key is set; nothing is stored on disk. Finished reports go to the browser (IndexedDB), or to MongoDB when `MONGODB_URI` is set; see History and share links.
- This Next.js version enables `cacheComponents`, so route files must not export `runtime`.
- Behavioral questions are scored on STAR elements (situation, task, action, result, lesson).
- Related Claude Code skills live in `../.claude/skills/` (resume-intake, mock-interview, interview-quiz).

## Limits / next steps

- Scanned (image-only) PDFs are not supported (no OCR).
- Offline scoring is keyword-based and approximate.
- Tested live with OpenAI (`gpt-4o-mini`) for profile extraction, question generation in all three modes, and answer scoring. The Anthropic path is type-checked only.
- Ideas: a neutral "Standing Idle" Mixamo clip instead of the corrected "Sad Idle", premium AI voices with the user's own key.
