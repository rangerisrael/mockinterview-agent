---
name: interview-quiz
description: Generate and grade a resume-tailored quiz with technical questions (multiple choice, short answer, code/debug) and behavioral questions (situational judgment and STAR prompts), plus an answer key. Use when the user wants a quiz, practice questions, or a self-test based on their resume.
---

# Interview Quiz

Requires `output/candidate_profile.md` (run `resume-intake` first if missing).

## Quiz composition (default 20 questions, adjustable)

| Type | Count | Format |
|---|---|---|
| Technical, multiple choice | 8 | 4 options, one correct, plausible distractors |
| Technical, short answer | 4 | 2-4 sentence answers |
| Technical, code / debug | 2 | Short snippet: find the bug or predict output |
| Behavioral, situational judgment | 4 | Scenario, pick the best of 4 responses and explain why |
| Behavioral, STAR prompt | 2 | Free-form answer using STAR |

Questions come from skills on the resume (weighted to *strong* skills) and, if given, the job description. Tag each question with topic and difficulty (easy/medium/hard).

## Output files
- `output/quiz.md`: questions only, numbered, no answers. Present to the user one section at a time if they want to take it interactively.
- `output/quiz_answer_key.md`: correct answer, explanation, common wrong answers, and for behavioral items a scoring checklist (STAR elements present, specific action, measurable result).

## Interactive mode
Ask questions in order, collect answers, then grade. Do not show the key until the user finishes (or says "reveal").

## Grading
- MC and code: 1 point each. Short answer: 0-2 (partial credit). Situational: 1 for best choice, plus 1 for sound reasoning. STAR: 0-4 (one per STAR element).
- Report score by category and topic, flag weak topics, and recommend what to study.
- Keep feedback specific and constructive.

## Quality checks
- Exactly one defensible correct option per MC question; verify code snippets actually behave as the key states.
- No trick questions or trivia without practical relevance.
- Distribute correct options across A-D.
