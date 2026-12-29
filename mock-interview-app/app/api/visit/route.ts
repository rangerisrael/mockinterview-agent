import { createHmac } from "node:crypto";
import { z } from "zod";
import { dbError, offline, onlineEnabled, visitsCol } from "@/lib/mongo";
import { visitDay } from "@/lib/visits";

const visitSchema = z.object({ device: z.uuid() });

/** Records a page load: one document per device per day. */
export async function POST(req: Request) {
  const secret = process.env.VISIT_SECRET;
  if (!onlineEnabled() || !secret) return offline();
  const parsed = visitSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid device id." }, { status: 400 });

  const { device } = parsed.data;
  const address = req.headers.get("x-forwarded-for")?.split(",")[0].trim();
  const ip = address ? createHmac("sha256", secret).update(address).digest("hex") : null;
  const now = new Date();
  const day = visitDay(now);
  try {
    await (await visitsCol()).updateOne(
      { _id: `${day}:${device}` },
      {
        $setOnInsert: { day, device, firstSeen: now },
        $set: { ip, lastSeen: now, userAgent: (req.headers.get("user-agent") ?? "").slice(0, 300) },
        $inc: { views: 1 },
      },
      { upsert: true },
    );
    return new Response(null, { status: 204 });
  } catch (e) {
    return dbError(e);
  }
}
