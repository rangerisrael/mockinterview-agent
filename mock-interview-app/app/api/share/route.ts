import { randomBytes } from "node:crypto";
import { newAccessCode } from "@/lib/accessCode";
import { dbError, hashCode, noOwner, offline, onlineEnabled, ownerOf, SHARE_TTL_DAYS, sharesCol } from "@/lib/mongo";
import { reportSchema, slimResults } from "@/lib/report";
import type { Result } from "@/lib/types";

const MAX_BODY = 2_000_000;

/**
 * Stores a copy of a report behind an access code. Returns the short id (for /#s=<id>) and the
 * code, once: only its hash is kept, so a lost code means revoking and sharing again.
 */
export async function POST(req: Request) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return Response.json({ error: "Report is too large." }, { status: 413 });
  const parsed = reportSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid report." }, { status: 400 });
  const r = parsed.data;
  const id = randomBytes(12).toString("base64url");
  const code = newAccessCode();
  try {
    await (await sharesCol()).insertOne({
      _id: id,
      owner,
      createdAt: new Date(),
      role: r.role,
      level: r.level,
      reportCreatedAt: r.createdAt,
      results: slimResults(r.results as Result[], true),
      ...hashCode(code),
      fails: 0,
      lockedUntil: null,
    });
    return Response.json({ id, code, expiresInDays: SHARE_TTL_DAYS });
  } catch (e) {
    return dbError(e);
  }
}

/** The links this browser has shared (without the reports), newest first. */
export async function GET(req: Request) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  try {
    const docs = await (await sharesCol())
      .find({ owner }, { projection: { role: 1, level: 1, createdAt: 1, reportCreatedAt: 1 } })
      .sort({ createdAt: -1 })
      .limit(200)
      .toArray();
    return Response.json({
      shares: docs.map((d) => ({
        id: d._id,
        role: d.role,
        level: d.level,
        reportCreatedAt: d.reportCreatedAt,
        createdAt: d.createdAt.getTime(),
        expiresAt: d.createdAt.getTime() + SHARE_TTL_DAYS * 86_400_000,
      })),
    });
  } catch (e) {
    return dbError(e);
  }
}
