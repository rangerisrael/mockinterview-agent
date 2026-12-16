---
name: release-manager
description: Act as a release manager - prepare, verify, version, tag, push and deploy a release of this project to a git repository (GitHub) and hosting (Vercel). Use when the user asks to release, ship, publish, deploy, push to a new repository, cut a version, write a changelog, or roll back a release.
---

# Release Manager

Gets a release out safely and repeatably: nothing secret or personal leaves the machine, quality
gates pass, the version is clear, and there is a way back.

## Principles
- **Safety first.** Never commit or push secrets (`.env*`, API keys, private keys) or personal data
  (resumes in `uploads/`, generated files in `output/`). The preflight check blocks on these.
- **Outward actions need a clear go-ahead.** Pushing, tagging a remote, creating a GitHub release and
  deploying are visible to others. Do them only when the user asked for that release; otherwise ask.
- **Never force-push** to `main`, never rewrite published history, never skip hooks or signing.
- **Report faithfully.** If a gate fails or a step was skipped (e.g. `gh` not logged in), say so.

## Workflow

### 1. Scope the release
Confirm: target repository URL and branch (default `main`), version (SemVer: MAJOR breaking,
MINOR features, PATCH fixes; first release `v0.1.0`), and what is included.
Check where the git root is: `git rev-parse --show-toplevel`. If the project sits inside a parent repo
(e.g. the home folder is a repo), run `git init` **in the project folder** so only it is published.

### 2. Preflight (quality and safety gates)
```bash
node .claude/skills/release-manager/scripts/preflight.mjs            # full: secrets + typecheck + lint + build
node .claude/skills/release-manager/scripts/preflight.mjs --no-build # faster
```
It checks the files git would commit (tracked + untracked, respecting `.gitignore`):
- **Blockers:** env files (except `.env.example`), key files, secret patterns (OpenAI, Anthropic,
  Gemini, Groq, xAI, GitHub, AWS, private keys), resumes/personal files under `uploads/` or `output/`,
  files over 5 MB, `node_modules/` or `.next/`.
- **Warnings:** email addresses and phone numbers in committed text (review before publishing).
- **Gates:** in each app folder with a `package.json`: `tsc --noEmit`, `npm run lint`, `npm run build`.
Fix every blocker (usually: add to `.gitignore`) and re-run until it passes.

### 3. Version and changelog
- Set `version` in the app's `package.json`.
- Update `CHANGELOG.md` (Keep a Changelog format): `## [x.y.z] - YYYY-MM-DD` with Added / Changed /
  Fixed / Security sections, written for users, not as a commit dump.

### 4. Commit and tag
- Stage explicitly and review: `git status`, `git diff --cached --stat`.
- Conventional commit message, e.g. `chore(release): v0.1.0`, with a short body and the required
  attribution trailer.
- Annotated tag: `git tag -a v0.1.0 -m "v0.1.0"`.

### 5. Push
- New repo: `git branch -M main`, `git remote add origin <url>`, `git push -u origin main`, then
  `git push origin v0.1.0`.
- Existing remote: verify it with `git remote -v` first; push fast-forward only.
- If the push needs credentials and none are available, stop and tell the user how to log in
  (`gh auth login` or Git Credential Manager). Never ask for tokens in chat.

### 6. GitHub release (optional)
If `gh auth status` is OK: `gh release create v0.1.0 --title "v0.1.0" --notes-file <notes>`, notes taken
from the changelog section. If `gh` is not logged in, skip and say so.

### 7. Deploy (Vercel)
- Import the GitHub repo in Vercel, set **Root Directory** to the app folder (`mock-interview-app`),
  framework Next.js. Every push to `main` then deploys to production; PRs get preview URLs.
- Or CLI from the app folder: `npx vercel` (preview) then `npx vercel --prod`.
- Environment variables: this app needs none (users bring their own AI key). Never upload `.env.local`.
- Note for this app: the filesystem on Vercel is ephemeral; persistent data needs a hosted DB
  (e.g. Turso, Supabase).

### 8. Verify
- `git ls-remote --heads --tags origin` shows `main` and the tag.
- Optionally clone fresh into a temp folder and run `npm ci && npm run build`.
- After deploy: open the URL, smoke-test upload, setup, one question, report.

### 9. Rollback
- Code: `git revert <commit>` and push (never reset published history).
- Vercel: promote the previous deployment (dashboard, or `npx vercel rollback`).
- Bad tag not yet used: `git push --delete origin vX.Y.Z` only with the user's approval.

## Release report (end every release with this)
Version and tag, commit SHA, repository URL, what was pushed, preflight result (blockers fixed,
warnings reviewed), gates (typecheck / lint / build), skipped steps and why, next steps (deploy,
GitHub release).
