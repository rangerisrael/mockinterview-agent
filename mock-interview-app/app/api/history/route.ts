import { randomUUID } from "node:crypto";
import { z } from "zod";
import { dbError, historyCol, MAX_ONLINE_ENTRIES, noOwner, offline, onlineEnabled, ownerOf } from "@/lib/mongo";
import { historyInputSchema, scorePct } from "@/lib/report";
import type { Result } from "@/lib/types";

const MAX_BODY = 2_000_000;

/** The signed-in browser's history, newest first, without the full results. */
export async function GET(req: Request) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  try {
    const docs = await (await historyCol())
      .aggregate<Record<string, unknown> & { _id: string }>([
        { $match: { owner } },
        { $sort: { createdAt: -1 } },
        { $limit: MAX_ONLINE_ENTRIES },
        { $addFields: { count: { $size: "$results" } } },
        { $project: { owner: 0, results: 0 } },
      ])
      .toArray();
    return Response.json({ entries: docs.map(({ _id, ...d }) => ({ ...d, id: _id })) });
  } catch (e) {
    return dbError(e);
  }
}

/** Saves a finished interview (or puts a deleted one back, for Undo, when it carries its id). */
export async function POST(req: Request) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return Response.json({ error: "Report is too large." }, { status: 413 });
  const parsed = historyInputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid report." }, { status: 400 });
  const { id, ...entry } = parsed.data;
  const doc = { ...entry, _id: id ?? randomUUID(), owner, pct: scorePct(entry.results as Result[]), results: entry.results as Result[] };
  try {
    const col = await historyCol();
    // Scoped by owner, so one browser can never overwrite another's entry with a guessed id.
    await col.replaceOne({ _id: doc._id, owner }, doc, { upsert: true });
    const old = await col.find({ owner }, { projection: { _id: 1 } }).sort({ createdAt: -1 }).skip(MAX_ONLINE_ENTRIES).toArray();
    if (old.length) await col.deleteMany({ owner, _id: { $in: old.map((o) => o._id) } });
    return Response.json({ id: doc._id, createdAt: doc.createdAt, pct: doc.pct });
  } catch (e) {
    // The id belongs to another owner: replaceOne's filter misses it and the upsert hits the unique _id.
    if ((e as { code?: number }).code === 11000) return Response.json({ error: "That entry id is already taken." }, { status: 409 });
    return dbError(e);
  }
}

const deleteSchema = z.union([z.object({ ids: z.array(z.string().max(64)).min(1).max(200) }), z.object({ all: z.literal(true) })]);

/** Deletes some ({ ids }) or all ({ all: true }) of this browser's entries; returns the deleted ones for Undo. */
export async function DELETE(req: Request) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  const parsed = deleteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Say which entries to delete." }, { status: 400 });
  try {
    const col = await historyCol();
    if ("all" in parsed.data) {
      const { deletedCount } = await col.deleteMany({ owner });
      return Response.json({ deleted: deletedCount, removed: [] });
    }
    const filter = { owner, _id: { $in: parsed.data.ids } };
    const removed = await col.find(filter, { projection: { owner: 0 } }).toArray();
    await col.deleteMany(filter);
    return Response.json({ deleted: removed.length, removed: removed.map(({ _id, ...d }) => ({ ...d, id: _id })) });
  } catch (e) {
    return dbError(e);
  }
}
