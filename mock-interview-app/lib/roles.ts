/**
 * Decides from a job title whether it is an IT role. Coding challenges and software questions are only for IT roles.
 * Runs in the browser (as the title is typed) and on the server, so it is a word check rather than an AI call.
 */

/** Titles that contain a software word but aren't IT jobs. Checked first. */
const NOT_IT =
  /\b(business|real estate|property|land|sales|leadership|curriculum|course|training|talent|community|organi[sz]ational|career|child|youth|fund|franchise)\s+(developer|development)\b|\bcnc\b|\b(interior|fashion|landscape)\b/i;

/** Clear IT job titles. These win over the job words in OTHER_JOB ("Software Engineer, Marketing Platform"). */
const IT_TITLE = new RegExp(
  [
    String.raw`\b(software|web|full[\s-]?stack|front[\s-]?end|back[\s-]?end|mobile|app|application|applications|ios|android|cloud|devops|dev\s?sec\s?ops|platform|site reliability|data|database|machine learning|ml|ai|network|systems?|embedded|firmware|game|blockchain|qa|test|automation|integration|cyber\s?security|information security|infosec|security operations|solutions?|java|javascript|typescript|python|php|\.net|ruby|golang|react|angular|vue|node(\.?js)?|next(\.?js)?|laravel|wordpress|shopify|salesforce|sap|sql|unity|erp|rpa|bi)\s+(software\s+)?(engineer|developer|programmer|architect|administrator|admin|analyst|scientist|tester|specialist|technician)s?\b`,
    String.raw`\b(developer|programmer|coder|webmaster|sysadmin|dba|sre|sdet|swe|devops|dev\s?sec\s?ops|ethical hacker|penetration tester|pentester|computer (engineer|scientist|programmer|technician)|(security|prompt) engineer)s?\b`,
    String.raw`\b(help\s?desk|service desk|(tech|technical|desktop|computer|application) support)\b`,
    String.raw`\b(information technology|computer science|information systems?)\b`,
    String.raw`\b(tech(nical)? lead|engineering manager|cto|chief technology officer|chief information officer)\b`,
    String.raw`\bmember of technical staff\b`,
  ].join("|"),
  "i",
);

/** Jobs that only mention technology ("IT Recruiter", "SaaS Account Executive", "Data Entry Clerk"). */
const OTHER_JOB =
  /\b(recruit\w*|talent acquisition|sales|account (executive|manager)|marketing|marketer|accountant|bookkeeper|auditor|attorney|lawyer|paralegal|writer|copywriter|clerk|encoder|secretary|receptionist|nurse|teacher|guard|driver|cashier|virtual assistant|customer (service|support|success))\b/i;

/** Technology words that make a title IT when no other job is named ("Cybersecurity", "React / Node"). */
const TECH_WORD =
  /\b(software|full[\s-]?stack|front[\s-]?end|back[\s-]?end|programming|coding|cyber\s?security|infosec|machine learning|artificial intelligence|data (engineering|science|analytics)|cloud (computing|infrastructure|operations)|networking|kubernetes|docker|javascript|typescript|python|java|php|laravel|react(\.?js)?|angular|vue|node\.?js|next\.?js|golang|sql)\b|(?<![a-z])(c#|c\+\+|\.net)(?![a-z])/i;

/** "IT" in capitals, or lower-case "it" followed by a job word, so the pronoun doesn't count. */
const IT_WORD = /\bIT\b|\bI\.T\.|\bit[\s-]+(staff|support|specialist|officer|manager|admin\w*|technician|analyst|consultant|engineer|head|director|intern|associate|assistant|professional|operations|project)\b/;

export function isITRole(role: string): boolean {
  const title = role.trim();
  if (NOT_IT.test(title)) return false;
  if (IT_TITLE.test(title)) return true;
  if (OTHER_JOB.test(title)) return false;
  return IT_WORD.test(title) || /^it\b/i.test(title) || TECH_WORD.test(title);
}
