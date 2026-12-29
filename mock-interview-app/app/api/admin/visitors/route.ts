import { createHash, timingSafeEqual } from "node:crypto";
import { dbError, historyCol, onlineEnabled, visitsCol } from "@/lib/mongo";
import { MAX_VISIT_LOG, VISIT_DAYS, visitDay, type AdminSummary, type VisitDay } from "@/lib/visits";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Dashboard numbers: totals and counts for each of the last VISIT_DAYS days, newest first; with ?day=YYYY-MM-DD, that day's visit log. */
export async function GET(req: Request) {
  const given = req.headers.get("x-admin-password") ?? "";
  const password = process.env.ADMIN_PASSWORD;
  if (!onlineEnabled() || !process.env.VISIT_SECRET || !password)
    return Response.json({ error: "Visitor tracking is not set up on this server." }, { status: 503 });
  if (!timingSafeEqual(digest(given), digest(password))) return Response.json({ error: "Wrong password." }, { status: 401 });

  const day = new URL(req.url).searchParams.get("day");
  if (day !== null) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return Response.json({ error: "Invalid day." }, { status: 400 });
    try {
      const docs = await (await visitsCol()).find({ day }).sort({ lastSeen: -1 }).limit(MAX_VISIT_LOG).toArray();
      return Response.json({
        visits: docs.map(({ device, ip, userAgent, views, firstSeen, lastSeen }) => ({
          device: device.slice(0, 8),
          ip: ip && ip.slice(0, 8),
          userAgent,
          views,
          firstSeen,
          lastSeen,
        })),
      });
    } catch (e) {
      return dbError(e);
    }
  }

  // Step back from today's calendar date in UTC, so daylight saving can't skip or repeat a day.
  const today = Date.parse(visitDay());
  const days = Array.from({ length: VISIT_DAYS }, (_, i) => new Date(today - i * 86_400_000).toISOString().slice(0, 10));
  try {
    const [visits, history] = await Promise.all([visitsCol(), historyCol()]);
    // One record per device per day, so unique devices over a range = distinct device ids.
    const unique = async (from: string) => {
      const [row] = await visits
        .aggregate<{ n: number }>([{ $match: { day: { $gte: from } } }, { $group: { _id: "$device" } }, { $count: "n" }])
        .toArray();
      return row?.n ?? 0;
    };
    const [rows, devices7, devices30, interviews] = await Promise.all([
      visits
        .aggregate<VisitDay>([
          { $match: { day: { $gte: days[days.length - 1] } } },
          { $group: { _id: "$day", devices: { $sum: 1 }, ips: { $addToSet: "$ip" }, views: { $sum: "$views" } } },
          { $project: { _id: 0, day: "$_id", devices: 1, views: 1, ips: { $size: { $setDifference: ["$ips", [null]] } } } },
        ])
        .toArray(),
      unique(days[6]),
      unique(days[days.length - 1]),
      history.countDocuments({ createdAt: { $gte: Date.now() - VISIT_DAYS * 86_400_000 } }),
    ]);
    const byDay = new Map(rows.map((r) => [r.day, r]));
    const summary: AdminSummary = {
      days: days.map((day) => byDay.get(day) ?? { day, devices: 0, ips: 0, views: 0 }),
      devices7,
      devices30,
      interviews,
    };
    return Response.json(summary);
  } catch (e) {
    return dbError(e);
  }
}
