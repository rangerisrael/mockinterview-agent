# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-16

First release.

### Added
- **Mock interview web app** (`mock-interview-app/`, Next.js): upload a resume (PDF, DOCX, TXT or pasted text), get a tailored interview, scored feedback and a final report.
- **Question types:** technical, behavioral (STAR) and coding, in any combination; written or multiple-choice answers; focus on chosen languages and skills.
- **Coding exercises:** VS Code-style editor (Monaco), JavaScript tests run in a sandboxed Web Worker with a timeout; other languages reviewed by AI; reference solutions.
- **Timer** per question with auto-submit (coding gets 3x the time).
- **Bring your own AI key:** Google Gemini, Groq, OpenAI, xAI Grok or Anthropic Claude, entered in the app, kept in the browser, never stored on the server. Offline question bank when no key is set.
- **Privacy:** resume details blurred by default with a show/hide toggle.
- **Accessible, responsive UI:** light/dark themes, keyboard shortcuts, WCAG AA contrast, works from 375px phones to desktop.
- **Claude Code skills** (`.claude/skills/`): resume-intake, mock-interview, interview-quiz, ui-design, release-manager.
