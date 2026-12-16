#!/usr/bin/env node
/**
 * Release preflight: scans what git would commit for secrets and personal data, then runs the
 * quality gates (typecheck, lint, build) in every app folder that has a package.json.
 *
 * Usage (from the repository root):
 *   node .claude/skills/release-manager/scripts/preflight.mjs [--no-build] [--no-gates]
 * Exit code 0 = ready to release, 1 = blockers found or a gate failed.
 */
import { execSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const args = new Set(process.argv.slice(2));
const root = process.cwd();
const blockers = [];
const warnings = [];

const sh = (cmd) => execSync(cmd, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

let files;
try {
  // Everything git would commit: tracked + untracked, honoring .gitignore.
  files = sh("git ls-files --cached --others --exclude-standard").split("\n").filter(Boolean);
} catch {
  console.error("Not a git repository here. Run `git init` in the project folder first.");
  process.exit(1);
}

const SECRET_PATTERNS = [
  ["OpenAI key", /sk-(?:proj-)?[A-Za-z0-9_-]{20,}/],
  ["Anthropic key", /sk-ant-[A-Za-z0-9_-]{20,}/],
  ["Google/Gemini key", /AIza[0-9A-Za-z_-]{35}/],
  ["Groq key", /gsk_[A-Za-z0-9]{20,}/],
  ["xAI key", /xai-[A-Za-z0-9]{20,}/],
  ["GitHub token", /(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{20,}/],
  ["AWS access key", /AKIA[0-9A-Z]{16}/],
  ["Private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
];
const TEXT_EXT = /\.(m?[jt]sx?|json|md|txt|ya?ml|toml|env.*|css|html|py|sh|ps1|ini|cfg|xml|sql)$/i;
const SKIP_SCAN = /(^|\/)(package-lock\.json|.*\.min\.js)$/;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE = /\+\d{1,3}[\s-]?\d{2,4}[\s-]?\d{3}[\s-]?\d{3,4}/g;
const EMAIL_OK = /noreply@|example\.(com|org)|@users\.noreply\.github\.com/;

for (const f of files) {
  const p = join(root, f);
  if (!existsSync(p)) continue;
  const size = statSync(p).size;

  if (/(^|\/)\.env(\.|$)/.test(f) && !/\.env\.example$/.test(f)) blockers.push(`${f}: environment file (may contain secrets)`);
  if (/\.(pem|key|p12|pfx)$|(^|\/)id_(rsa|ed25519)$/.test(f)) blockers.push(`${f}: key/certificate file`);
  if (/(^|\/)(uploads|output)\//.test(f) && !/\.gitkeep$/.test(f)) blockers.push(`${f}: personal data folder (resumes / generated output)`);
  if (/(^|\/)(node_modules|\.next|\.vercel)\//.test(f)) blockers.push(`${f}: build/dependency folder should be ignored`);
  if (size > 5 * 1024 * 1024) blockers.push(`${f}: large file (${(size / 1048576).toFixed(1)} MB)`);
  if (/\.(pdf|docx?)$/i.test(f) && !/(^|\/)public\//.test(f)) warnings.push(`${f}: document file, make sure it holds no personal data`);

  if (!TEXT_EXT.test(f) || SKIP_SCAN.test(f) || size > 1024 * 1024) continue;
  const text = readFileSync(p, "utf8");
  for (const [name, re] of SECRET_PATTERNS) if (re.test(text)) blockers.push(`${f}: looks like a ${name}`);
  const emails = [...new Set(text.match(EMAIL) ?? [])].filter((e) => !EMAIL_OK.test(e));
  if (emails.length) warnings.push(`${f}: email address(es) ${emails.slice(0, 3).join(", ")}`);
  const phones = [...new Set(text.match(PHONE) ?? [])];
  if (phones.length) warnings.push(`${f}: phone number(s) ${phones.slice(0, 2).join(", ")}`);
}

console.log(`Scanned ${files.length} files that would be committed.\n`);

// Quality gates in each app folder (a package.json with scripts, outside node_modules).
const gates = [];
if (!args.has("--no-gates")) {
  const apps = files.filter((f) => /(^|\/)package\.json$/.test(f) && !/node_modules/.test(f)).map((f) => dirname(f));
  for (const app of apps) {
    const dir = join(root, app);
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    if (!existsSync(join(dir, "node_modules"))) {
      warnings.push(`${app}: node_modules missing, run npm ci to enable gates`);
      continue;
    }
    const steps = [];
    if (existsSync(join(dir, "tsconfig.json"))) steps.push(["typecheck", "npx tsc --noEmit"]);
    if (pkg.scripts?.lint) steps.push(["lint", "npm run lint"]);
    if (pkg.scripts?.build && !args.has("--no-build")) steps.push(["build", "npm run build"]);
    for (const [name, cmd] of steps) {
      process.stdout.write(`- ${app === "." ? "root" : app}: ${name} … `);
      const r = spawnSync(cmd, { cwd: dir, shell: true, encoding: "utf8" });
      const ok = r.status === 0;
      console.log(ok ? "ok" : "FAILED");
      if (!ok) console.log((r.stdout + r.stderr).split("\n").slice(-15).join("\n"));
      gates.push([app, name, ok]);
    }
  }
}

if (warnings.length) console.log(`\nWarnings (review before publishing):\n${warnings.map((w) => `  ! ${w}`).join("\n")}`);
if (blockers.length) console.log(`\nBLOCKERS:\n${[...new Set(blockers)].map((b) => `  x ${b}`).join("\n")}`);
const failed = gates.filter(([, , ok]) => !ok);
console.log(
  `\nResult: ${blockers.length || failed.length ? "NOT READY" : "READY"} ` +
    `(${new Set(blockers).size} blockers, ${warnings.length} warnings, ${gates.length - failed.length}/${gates.length} gates passed)`,
);
process.exit(blockers.length || failed.length ? 1 : 0);
