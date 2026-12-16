import { z } from "zod";
import { isCodeShape, normalizeCode } from "@/lib/accessCode";
import { codeMatches, dbError, LOCK_MINUTES, MAX_TRIES, noOwner, offline, onlineEnabled, ownerOf, sharesCol } from "@/lib/mongo";

const ID = /^[\w-]{16}$/;
const notFound = () => Response.json({ error: "This shared report was revoked or has expired." }, { status: 404 });

/** Whether the link exists. Says nothing about the report until the right code is given. */
export async function GET(_req: Request, ctx: RouteContext<"/api/share/[id]">) {
  if (!onlineEnabled()) return offline();
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();
  try {
    const doc = await (await sharesCol()).findOne({ _id: id }, { projection: { _id: 1 } });
    return doc ? Response.json({ protected: true }) : notFound();
  } catch (e) {
    return dbError(e);
  }
}

/** Opens the report with its access code: { code }. Wrong codes count toward a temporary lock. */
export async function POST(req: Request, ctx: RouteContext<"/api/share/[id]">) {
  if (!onlineEnabled()) return offline();
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();
  const body = z.object({ code: z.string().max(40) }).safeParse(await req.json().catch(() => null));
  const code = normalizeCode(body.success ? body.data.code : "");
  try {
    const col = await sharesCol();
    const doc = await col.findOne({ _id: id });
    if (!doc) return notFound();
    if (doc.lockedUntil && doc.lockedUntil > new Date()) {
      const mins = Math.ceil((doc.lockedUntil.getTime() - Date.now()) / 60_000);
      return Response.json({ error: `Too many wrong codes. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, locked: true }, { status: 429 });
    }
    if (!isCodeShape(code) || !codeMatches(code, doc)) {
      // Atomic, so guesses sent in parallel can't slip past the limit.
      const after = await col.findOneAndUpdate({ _id: id }, { $inc: { fails: 1 } }, { returnDocument: "after", projection: { fails: 1 } });
      const fails = after?.fails ?? MAX_TRIES;
      const lock = fails >= MAX_TRIES;
      if (lock) await col.updateOne({ _id: id }, { $set: { fails: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } });
      return Response.json(
        lock
          ? { error: `Too many wrong codes. Try again in ${LOCK_MINUTES} minutes.`, locked: true }
          : { error: "That code isn't right.", triesLeft: MAX_TRIES - fails },
        { status: lock ? 429 : 403 },
      );
    }
    if (doc.fails) await col.updateOne({ _id: id }, { $set: { fails: 0, lockedUntil: null } });
    return Response.json({ role: doc.role, level: doc.level, createdAt: doc.reportCreatedAt, results: doc.results });
  } catch (e) {
    return dbError(e);
  }
}

/** Revokes a link (only the browser that shared it can). */
export async function DELETE(req: Request, ctx: RouteContext<"/api/share/[id]">) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  const { id } = await ctx.params;
  if (!ID.test(id)) return notFound();
  try {
    const { deletedCount } = await (await sharesCol()).deleteOne({ _id: id, owner });
    return deletedCount ? Response.json({ revoked: true }) : notFound();
  } catch (e) {
    return dbError(e);
  }
}
