import { NextResponse } from "next/server";
import { aiFor } from "@/lib/ai";

/**
 * POST: tests the user's key from the x-ai-* headers with a tiny request and returns the models
 * it can use. The key is not stored. (Server keys are never used by this app.)
 * On failure, `aiError` says what kind of problem it is (key rejected, quota used up, ...).
 */
export async function POST(req: Request) {
  const ai = aiFor(req, { budgetMs: 40_000 });
  try {
    const { provider, model, models } = await ai.test();
    return NextResponse.json({ ok: true, provider, model, models });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Test failed", aiError: ai.problem },
      { status: 400 },
    );
  }
}
