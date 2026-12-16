---
name: resume-intake
description: Accept an uploaded resume (PDF, DOCX, TXT or pasted text), extract it, and build a verified candidate profile used by the mock-interview and interview-quiz skills. Use when the user uploads or mentions their resume, or before starting any mock interview.
---

# Resume Intake

Turns a resume into a structured candidate profile. Never invent facts; only record what the resume states.

## Steps

1. **Locate the resume**, in this order:
   - A path the user gave.
   - Files in `uploads/` in the project folder.
   - Files attached in chat (e.g. `/mnt/user-data/uploads/`).
   - Text pasted into chat.
   If none exists, ask the user to upload one (PDF, DOCX or TXT) into `uploads/`. Do not fabricate.
2. **Extract text**: `python .claude/skills/resume-intake/scripts/extract_resume.py <file> output/resume.txt`
   If a library is missing, `pip install pypdf python-docx`. If extraction yields almost nothing (scanned image), ask for a text version.
3. **Build the profile** and save it to `output/candidate_profile.md` with these sections:
   - Name, headline, years of experience (computed from dates)
   - Roles (title, company, dates, key bullets)
   - Skills grouped by category, marked as *strong* (used in multiple roles or recently) or *light* (listed once)
   - Projects and achievements
   - Education and certifications
   - Gaps/oddities worth probing (short stints, employment gaps, unquantified claims, vague bullets)
4. **Collect interview settings**; ask only what is missing:
   - Target role and level (junior / mid / senior)
   - Optional job description (paste it; extract required skills)
   - Format: full mock interview, quiz only, or both
   - Difficulty and length
5. Hand off to `mock-interview` and/or `interview-quiz`.

## Privacy
Resume content is personal data. Keep it local, and do not send it to outside services.
