import { dbError, historyCol, noOwner, offline, onlineEnabled, ownerOf } from "@/lib/mongo";

/** One full entry from this browser's history. */
export async function GET(req: Request, ctx: RouteContext<"/api/history/[id]">) {
  if (!onlineEnabled()) return offline();
  const owner = ownerOf(req);
  if (!owner) return noOwner();
  const { id } = await ctx.params;
  try {
    const doc = await (await historyCol()).findOne({ _id: id, owner }, { projection: { owner: 0 } });
    if (!doc) return Response.json({ error: "Not found." }, { status: 404 });
    const { _id, ...rest } = doc;
    return Response.json({ ...rest, id: _id });
  } catch (e) {
    return dbError(e);
  }
}
