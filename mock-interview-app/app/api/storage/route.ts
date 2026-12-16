import { connection } from "next/server";
import { onlineEnabled } from "@/lib/mongo";

/** Tells the browser whether online storage (MongoDB) is available on this server. */
export async function GET() {
  await connection(); // read the env at request time, not at build time
  return Response.json({ online: onlineEnabled() });
}
