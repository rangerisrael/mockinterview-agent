import type { Question } from "./types";

/** Offline questions for roles outside IT: ones that suit any job, plus sets for common fields. */
type Bank = Omit<Question, "id" | "category">;

const open = (topic: string, difficulty: Bank["difficulty"], prompt: string, keyPoints: string[]): Bank => ({ type: "open", topic, difficulty, prompt, keyPoints });
const mcq = (topic: string, difficulty: Bank["difficulty"], prompt: string, options: string[], answerIndex: number, explanation: string): Bank => ({
  type: "mcq", topic, difficulty, prompt, options, answerIndex, explanation,
});

const FIELDS: { match: RegExp; bank: Bank[] }[] = [
  {
    match: /nurs|caregiver|medical|health|clinic|hospital|doctor|physician|pharmac|dental|dentist|therap|midwife|patient/i,
    bank: [
      mcq("Patient safety", "easy", "What should you do before giving a patient medication or treatment?", ["Ask a visitor to confirm who they are", "Check the room number only", "Confirm identity with at least two identifiers", "Rely on recognizing their face"], 2, "Two identifiers, such as full name and date of birth, prevent mix-ups. A room number is not an identifier."),
      mcq("Infection control", "easy", "What is the most basic step for preventing infections spreading between patients?", ["Hand hygiene before and after each contact", "Wearing the same gloves all shift", "Keeping the door open", "Changing uniform at lunch"], 0, "Hand hygiene at each contact is the foundation of infection control. Gloves are changed between patients and don't replace it."),
      open("Patient care", "medium", "A patient is anxious and refuses care. How do you handle it?", ["listen and find the reason", "explain in plain language", "respect the right to refuse", "inform the responsible clinician", "document what happened"]),
      open("Prioritizing", "hard", "Several patients need you at the same time. How do you decide who comes first?", ["assess urgency and risk", "most unstable patient first", "delegate or ask for help", "communicate waiting times", "reassess regularly"]),
    ],
  },
  {
    match: /account(ant|ing|s (payable|receivable))|bookkeep|financ|audit|payroll|tax|treasur|bank|credit|billing/i,
    bank: [
      mcq("Accounting basics", "easy", "Which equation must always balance?", ["Revenue = Cash + Profit", "Assets = Liabilities + Equity", "Assets = Revenue - Expenses", "Equity = Assets + Liabilities"], 1, "Assets = Liabilities + Equity is the accounting equation behind double-entry bookkeeping."),
      mcq("Controls", "medium", "Why should different people approve payments and record them?", ["It is faster", "It reduces tax", "It lowers the risk of error and fraud", "It avoids bank fees"], 2, "Separating duties means one person can't both make and hide an improper payment."),
      open("Reconciliation", "medium", "The bank statement and the books don't match at month end. How do you find the difference?", ["compare transactions line by line", "timing differences such as uncleared items", "bank fees or missing entries", "correct with documented entries", "review and sign-off"]),
      open("Accuracy", "medium", "How do you keep financial records accurate when deadlines are tight?", ["checklists and schedule", "supporting documents", "review by a second person", "early follow-up on missing items", "flag problems early"]),
    ],
  },
  {
    match: /sales|retail|cashier|customer|call cent|account (executive|manager)|business develop|merchandis|store|real estate|marketing|brand|social media|advertis/i,
    bank: [
      mcq("Customer service", "easy", "A customer is upset about a mistake your company made. What do you do first?", ["Explain company policy", "Listen, acknowledge the problem and apologize", "Transfer them right away", "Offer the largest refund possible"], 1, "People need to feel heard before a solution lands. Then fix the problem or explain the next step."),
      open("Customer needs", "medium", "How do you find out what a customer really needs before you recommend something?", ["ask open questions", "listen and confirm understanding", "match benefits to needs", "be honest about limits", "agree on a next step"]),
      open("Handling objections", "medium", "A customer says your price is too high. How do you respond?", ["stay calm and acknowledge", "ask what they compare it with", "explain value for their need", "offer suitable options", "know when to walk away"]),
      open("Results", "hard", "Results have been below target for two months. What do you look at and what do you change?", ["review the numbers by stage", "find the main cause", "talk to customers", "test one change", "measure and report"]),
    ],
  },
  {
    match: /teach|tutor|instructor|professor|lecturer|education|school|trainer/i,
    bank: [
      mcq("Assessment", "easy", "What is the main purpose of a quick check for understanding during a lesson?", ["To give the final grade", "To fill time", "To adjust teaching while there is still time", "To rank students"], 2, "This is formative assessment: it tells you what to reteach before moving on."),
      open("Lesson planning", "medium", "Walk me through how you plan a lesson.", ["clear learning objective", "what learners already know", "activities matched to the objective", "check for understanding", "adapt for different needs"]),
      open("Different needs", "medium", "Some learners are far ahead and others are struggling. How do you teach them together?", ["assess levels", "flexible groups", "tasks at different levels", "extra support", "track progress"]),
      open("Classroom management", "hard", "One learner keeps disrupting the class. What do you do?", ["stay calm", "clear expectations", "talk privately", "find the cause", "involve parents or colleagues if needed"]),
    ],
  },
  {
    match: /admin|assistant|secretar|reception|clerk|office|encoder|human resource|\bhr\b|recruit|talent/i,
    bank: [
      mcq("Confidentiality", "easy", "A colleague asks to see another employee's personal file out of curiosity. What do you do?", ["Show it quickly", "Refuse politely, because access needs a work reason", "Summarize it for them", "Email them a copy"], 1, "Personal records are shared only with authorized people who need them for their work."),
      open("Organization", "medium", "Three managers give you urgent tasks at once. How do you handle it?", ["clarify deadlines and impact", "agree priorities with the managers", "communicate realistic times", "track tasks", "follow up when done"]),
      open("Accuracy", "easy", "How do you make sure documents and records you prepare have no mistakes?", ["check against the source", "templates or checklists", "proofread after a break", "version control", "ask for a second check on important items"]),
      open("Process improvement", "medium", "Describe how you would improve a slow, paper-based office process.", ["map current steps", "find delays", "ask the people who use it", "small trial", "measure time saved"]),
    ],
  },
  {
    match: /driver|warehouse|logistic|construct|electric|plumb|mechanic|weld|carpent|civil|factory|production|manufactur|maintenance|technician|operator|security guard|safety/i,
    bank: [
      mcq("Safety", "easy", "You notice damaged equipment that others are still using. What do you do first?", ["Finish the shift, then report it", "Stop its use, mark it and report it", "Fix it yourself without telling anyone", "Warn only your friends"], 1, "Taking it out of use removes the danger. Reporting it gets it repaired by someone qualified."),
      open("Safety", "medium", "How do you prepare for a job that carries a safety risk?", ["identify hazards", "correct protective equipment", "follow the procedure or permit", "check tools", "stop if it is unsafe"]),
      open("Quality", "medium", "How do you check that your work meets the required standard before you hand it over?", ["know the specification", "inspect or measure", "record results", "fix defects", "clear handover"]),
      open("Fault finding", "hard", "Equipment stops working in the middle of a job. Walk me through what you do.", ["make it safe first", "check simple causes", "isolate the fault", "repair within your authority or escalate", "record and prevent it happening again"]),
    ],
  },
  {
    match: /chef|cook|kitchen|barista|waiter|waitress|server|hotel|hospitality|restaurant|housekeep|bartend|front desk|tour/i,
    bank: [
      mcq("Food and guest safety", "easy", "A guest says they have a food allergy. What is the right response?", ["Say it should be fine", "Suggest they eat elsewhere", "Remove the ingredient after plating", "Check the ingredients with the kitchen and prevent cross-contact"], 3, "Even traces can cause a serious reaction, so check ingredients and keep preparation separate."),
      open("Guest service", "medium", "A guest complains in front of other guests. How do you handle it?", ["stay calm and listen", "apologize", "move the conversation somewhere quieter", "offer a solution quickly", "follow up"]),
      open("Busy periods", "medium", "How do you keep quality and service high during a rush?", ["prepare in advance", "clear roles", "prioritize orders or guests", "communicate with the team", "keep hygiene standards"]),
    ],
  },
];

const anyJob = (role: string): Bank[] => [
  open("Role knowledge", "easy", `What do you think matters most to do well as ${article(role)}, and why?`, ["main responsibilities", "key skills", "who depends on the work", "how success is measured", "example from experience"]),
  open("First 90 days", "medium", `You start here as ${article(role)}. What do you do in your first 90 days?`, ["learn people and processes", "clarify expectations", "early useful result", "ask for feedback", "plan improvements"]),
  open("Quality of work", "medium", "How do you check the quality of your own work before anyone else sees it?", ["clear standard", "checklist or method", "review step", "fix the cause of errors", "feedback"]),
  open("Problem solving", "medium", "Something in your daily work keeps going wrong. How do you find the cause and fix it?", ["gather facts", "find the root cause", "options and trade-offs", "try a fix", "check that it worked"]),
  open("Prioritizing", "medium", "You have more work than time today. How do you decide what gets done?", ["urgency and impact", "agree with your manager", "communicate early", "delegate or postpone", "review at the end of the day"]),
  mcq("Judgment", "easy", "You realize you made a mistake that affects someone else's work. What is the best response?", ["Wait to see if anyone notices", "Tell them promptly, correct it and prevent a repeat", "Blame the process", "Fix it quietly and say nothing"], 1, "Telling people early limits the damage and keeps trust. Preventing a repeat shows ownership."),
  mcq("Confidentiality", "easy", "Someone outside the company asks you for internal information. What do you do?", ["Share it if they seem trustworthy", "Share only part of it", "Decline and check who is authorized to answer", "Ignore them"], 2, "Internal information goes out only through people who are authorized to share it."),
  mcq("Working with a manager", "medium", "Your manager's instructions seem unclear and the deadline is close. What is the best first step?", ["Guess and start", "Ask short, specific questions to confirm the goal", "Wait for more detail", "Pass the task to a colleague"], 1, "A quick clarification costs minutes. A wrong guess can cost the deadline."),
];

const STAR = ["situation", "task", "specific action", "measurable result", "lesson learned"];

export const ROLE_BEHAVIORAL: Bank[] = [
  open("Ownership", "medium", "Tell me about a time you solved an urgent problem at work under pressure.", STAR),
  open("Teamwork", "medium", "Describe a time you helped a colleague improve or learn something. What changed?", STAR),
  open("Conflict", "medium", "Tell me about a disagreement with someone at work. How was it resolved?", STAR),
  open("Failure", "medium", "Tell me about a mistake you made at work and what you learned.", STAR),
  open("Deadlines", "easy", "Describe a time you had a tight deadline and had to prioritize.", STAR),
  open("Difficult people", "medium", "Tell me about a time you dealt with a difficult customer, client or colleague.", STAR),
  mcq("Teamwork", "easy", "A teammate isn't doing their share and the deadline is close. What is the best first step?", ["Do their work and say nothing", "Complain to others", "Talk to them privately and agree how to finish", "Report them immediately"], 2, "A direct, respectful talk often reveals the cause and protects the deadline. Escalate if it doesn't work."),
];

/** "a Nurse", "an Accountant"; "someone in this role" when the title is missing or too long to read aloud. */
function article(role: string) {
  const r = role.trim().replace(/\s+/g, " ");
  return !r || r.length > 60 ? "someone in this role" : `${/^[aeiou]/i.test(r) ? "an" : "a"} ${r}`;
}

const shuffle = <T,>(a: T[]): T[] => [...a].sort(() => Math.random() - 0.5);

/** Job questions for a role outside IT, best match first: its field's set (if known), then ones that suit any job. */
export function roleQuestions(role: string): Bank[] {
  return [...shuffle(FIELDS.find((f) => f.match.test(role))?.bank ?? []), ...shuffle(anyJob(role))];
}

/** Questions about one skill the user chose, for a role outside IT. */
export const jobSkillQuestions = (skill: string): Bank[] => [
  open(skill, "easy", `Why does ${skill} matter in this job, and what does doing it well look like?`, ["purpose", "good standard", "common mistakes", "effect on others"]),
  open(skill, "medium", `Describe a time you used ${skill} at work. What did you do and what was the result?`, ["context and goal", "your own actions", "choices you made", "measurable result"]),
  open(skill, "medium", `What usually goes wrong with ${skill}, and how do you prevent it?`, ["typical problems", "early warning signs", "prevention", "concrete example"]),
];
