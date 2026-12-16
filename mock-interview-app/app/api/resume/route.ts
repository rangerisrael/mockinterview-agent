import { NextResponse } from "next/server";
import { z } from "zod";
import { extractText } from "unpdf";
import mammoth from "mammoth";
import { aiFor } from "@/lib/ai";
import { heuristicProfile } from "@/lib/fallback";
import type { Profile } from "@/lib/types";

const MAX_BYTES = 5 * 1024 * 1024;

const ProfileSchema = z.object({
  name: z.string(),
  headline: z.string(),
  yearsExperience: z.number().nullable(),
  skills: z.array(z.string()),
  roles: z.array(z.object({ title: z.string(), company: z.string(), dates: z.string() })),
  summary: z.string(),
});

async function readFile(file: File): Promise<string> {
  if (file.size > MAX_BYTES) throw new Error("File is larger than 5 MB.");
  const buf = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
    return text;
  }
  if (name.endsWith(".docx")) return (await mammoth.extractRawText({ buffer: buf })).value;
  if (name.endsWith(".txt")) return buf.toString("utf-8");
  throw new Error("Unsupported file type. Use PDF, DOCX or TXT.");
}

export async function POST(req: Request) {
  const ai = aiFor(req);
  try {
    const form = await req.formData();
    const file = form.get("file");
    const pasted = String(form.get("text") ?? "");
    const text = (file instanceof File && file.size > 0 ? await readFile(file) : pasted).trim();
    if (text.length < 50) {
      return NextResponse.json(
        { error: "Could not read enough text. Upload a text-based PDF/DOCX/TXT or paste your resume." },
        { status: 400 },
      );
    }
    let profile: Profile;
    let source: "ai" | "heuristic" = "heuristic";
    if (ai.available) {
      try {
        profile = await ai.askJson(
          "You extract structured data from resumes. Only use facts stated in the resume; never invent anything.",
          `Extract: name, headline, yearsExperience (number or null), skills (flat list), roles (title, company, dates), summary (max 2 sentences).\n\nRESUME:\n${text.slice(0, 15000)}`,
          ProfileSchema,
        );
        source = "ai";
      } catch {
        profile = heuristicProfile(text);
      }
    } else {
      profile = heuristicProfile(text);
    }
    return NextResponse.json({ profile, resumeText: text.slice(0, 15000), source });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upload failed" }, { status: 400 });
  }
}
