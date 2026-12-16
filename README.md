# mockinterview-agent

Practice job interviews built from your own resume: a Next.js web app plus Claude Code agent skills.

- **Web app** (`mock-interview-app/`): upload a resume, choose technical / behavioral / coding questions, answer with a timer and a VS Code-style editor, get scored feedback and a report. Users bring their own AI key (Gemini and Groq have free tiers). See [`mock-interview-app/DOCS.md`](mock-interview-app/DOCS.md).
- **Agent skills** (`.claude/skills/`): resume intake, mock interview, interview quiz, UI design and release management for Claude Code.

## Run the app

```bash
cd mock-interview-app
npm install
npm run dev   # http://localhost:3000
```

Then click **Add AI key** in the app (optional; without a key it uses a built-in question bank).

## Deploy

Import this repository in Vercel and set **Root Directory** to `mock-interview-app`. No environment variables are needed.

## Agent skills

## Layout

```
mock-agent/
├── .claude/skills/
│   ├── resume-intake/        # upload + extract + candidate profile
│   │   ├── SKILL.md
│   │   └── scripts/extract_resume.py
│   ├── mock-interview/SKILL.md   # interactive interview + feedback report
│   ├── interview-quiz/SKILL.md   # quiz + answer key + grading
│   ├── ui-design/                # design system, checklist, contrast checker
│   └── release-manager/          # preflight checks, versioning, push, deploy
├── mock-interview-app/       # Next.js web app
├── uploads/                  # put resumes here (git-ignored, stays local)
└── output/                   # generated files (git-ignored, stays local)
```

## Workflow

1. Drop your resume into `uploads/` (or attach/paste it in chat).
2. Run `resume-intake`: extracts text, writes `output/candidate_profile.md`, asks for target role/level and optional job description.
3. Run `mock-interview` for a live interview (warm-up, technical, design, behavioral, closing) and get `output/interview_report.md`.
4. Run `interview-quiz` for a self-test: `output/quiz.md` and `output/quiz_answer_key.md`.

Invoke by asking, e.g. "use resume-intake on uploads/my_resume.pdf, then start a mock interview for a mid-level full-stack role".

## Design skill

`ui-design` keeps the app professional and consistent: design tokens (Tailwind v4 theme with light/dark), component recipes, a visual/accessibility/responsive checklist, and `check_contrast.py` for WCAG ratios. Ask e.g. "use ui-design to polish the report page".

## Requirements

`pip install pypdf python-docx`

## Design notes

- Questions are grounded in what the resume claims; skills are weighted strong vs light.
- Behavioral questions use the STAR framework and are scored with a rubric.
- Skills never invent resume facts or metrics.
- Resume data stays local.
