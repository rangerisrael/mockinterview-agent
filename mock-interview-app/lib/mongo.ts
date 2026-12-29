import "server-only";
import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { MongoClient, type Collection, type Db } from "mongodb";
import type { Level, QuestionKind, Result } from "./types";

/**
 * Online storage (MongoDB). On when MONGODB_URI is set; otherwise the app keeps history in the
 * browser (IndexedDB) and share links carry the report themselves.
 *
 * There are no accounts: each browser makes a random owner key and sends it in the x-owner header.
 * Only its SHA-256 hash is stored, so the database alone can't be used to read someone's history.
 */
export interface HistoryDoc {
  _id: string;
  owner: string;
  createdAt: number;
  role: string;
  level: Level;
  kinds: QuestionKind[];
  pct: number;
  results: Result[];
}

export interface ShareDoc {
  _id: string;
  /** Hashed owner key of whoever shared it, so they can list and revoke it. */
  owner: string;
  createdAt: Date;
  role: string;
  level: Level;
  reportCreatedAt: number;
  results: Result[];
  /** scrypt hash of the access code, with its salt (hex). The code itself is never stored. */
  codeHash: string;
  codeSalt: string;
  /** Wrong codes since the last lock; locks for LOCK_MINUTES after MAX_TRIES. */
  fails: number;
  lockedUntil: Date | null;
}

/** One browser on one day. */
export interface VisitDoc {
  /** `day:device` */
  _id: string;
  /** YYYY-MM-DD in VISIT_TIMEZONE. */
  day: string;
  /** Random id kept in the visitor's localStorage. */
  device: string;
  /** Keyed hash of the IP address; the address itself is never stored. */
  ip: string | null;
  userAgent: string;
  views: number;
  firstSeen: Date;
  lastSeen: Date;
}

export const MAX_TRIES = 10;
export const LOCK_MINUTES = 15;

export function hashCode(code: string, salt = randomBytes(16).toString("hex")) {
  return { codeSalt: salt, codeHash: scryptSync(code, salt, 32).toString("hex") };
}

export function codeMatches(code: string, doc: Pick<ShareDoc, "codeHash" | "codeSalt">) {
  const got = scryptSync(code, doc.codeSalt, 32);
  const want = Buffer.from(doc.codeHash, "hex");
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Newest entries kept per owner. */
export const MAX_ONLINE_ENTRIES = 100;
/** Share links stop working after this many days (MongoDB TTL index). */
export const SHARE_TTL_DAYS = 180;
/** Visit records are deleted after this many days (MongoDB TTL index). */
export const VISIT_TTL_DAYS = 90;

export const onlineEnabled = () => !!process.env.MONGODB_URI;

// Reused across requests and hot reloads (one pool per server instance, as Vercel recommends).
const g = globalThis as unknown as { _mongo?: Promise<Db> };

async function connect(): Promise<Db> {
  const client = new MongoClient(process.env.MONGODB_URI!, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
  await client.connect();
  const db = client.db(process.env.MONGODB_DB || "mock-interview");
  await Promise.all([
    db.collection<HistoryDoc>("history").createIndex({ owner: 1, createdAt: -1 }),
    db.collection<ShareDoc>("shares").createIndex({ createdAt: 1 }, { expireAfterSeconds: SHARE_TTL_DAYS * 86_400 }),
    db.collection<ShareDoc>("shares").createIndex({ owner: 1, createdAt: -1 }),
    db.collection<VisitDoc>("visits").createIndex({ day: 1 }),
    db.collection<VisitDoc>("visits").createIndex({ lastSeen: 1 }, { expireAfterSeconds: VISIT_TTL_DAYS * 86_400 }),
  ]);
  return db;
}

async function db(): Promise<Db> {
  g._mongo ??= connect().catch((e) => {
    g._mongo = undefined; // try again on the next request
    throw e;
  });
  return g._mongo;
}

export const historyCol = async (): Promise<Collection<HistoryDoc>> => (await db()).collection<HistoryDoc>("history");
export const sharesCol = async (): Promise<Collection<ShareDoc>> => (await db()).collection<ShareDoc>("shares");
export const visitsCol = async (): Promise<Collection<VisitDoc>> => (await db()).collection<VisitDoc>("visits");

/** The owner key from the request, hashed; null when it's missing or malformed. */
export function ownerOf(req: Request): string | null {
  const key = req.headers.get("x-owner") ?? "";
  return /^[\w-]{32,128}$/.test(key) ? createHash("sha256").update(key).digest("hex") : null;
}

export const offline = () => Response.json({ error: "Online storage is not set up on this server." }, { status: 503 });
export const noOwner = () => Response.json({ error: "Missing or invalid x-owner key." }, { status: 401 });
export const dbError = (e: unknown) => {
  console.error("MongoDB error", e);
  return Response.json({ error: "The history database is not reachable. Try again in a moment." }, { status: 503 });
};
