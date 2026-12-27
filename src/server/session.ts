import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { database } from "./db";

/**
 * Who is asking. Until Google sign-in arrives, a first visit gets a guest user and a random session cookie.
 * To add OAuth, find the user by account (or link the account to the current guest) in the callback,
 * then call `openSession(userId)`. Nothing else in the server needs to change.
 */
const COOKIE = "echo_session";
const DAY = 86_400_000;
const LIFETIME = 365 * DAY;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentUserId(): Promise<ObjectId | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const { sessions } = await database();
  // The TTL index removes expired sessions about once a minute, so check the date as well.
  const session = await sessions.findOne({ _id: digest(token), expiresAt: { $gt: new Date() } });
  return session?.userId ?? null;
}

export async function openSession(userId: ObjectId) {
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const { sessions } = await database();
  await sessions.insertOne({
    _id: digest(token),
    userId,
    createdAt: new Date(now),
    expiresAt: new Date(now + LIFETIME),
  });
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: LIFETIME / 1000,
  });
}

/** The current user, or a new guest. */
export async function ensureUser(): Promise<ObjectId> {
  const { users } = await database();
  const now = new Date();
  const known = await currentUserId();
  if (known) {
    await users.updateOne({ _id: known }, { $set: { lastSeenAt: now } });
    return known;
  }
  const _id = new ObjectId();
  await users.insertOne({
    _id,
    kind: "guest",
    name: null,
    email: null,
    image: null,
    accounts: [],
    createdAt: now,
    lastSeenAt: now,
  });
  await openSession(_id);
  return _id;
}
