import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { cookies } from "next/headers";
import { SESSION_COOKIE, USER_COOKIE } from "@/lib/cookies";
import { database } from "./db";
import { env } from "./env";
import { HttpError } from "./http";

/** Who is asking. A session starts when someone signs in with Google, and the database holds only a hash of its cookie. */
const DAY = 86_400_000;
const LIFETIME = 365 * DAY;

const digest = (token: string) => createHash("sha256").update(token).digest("hex");

export async function currentUserId(): Promise<ObjectId | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const { sessions } = await database();
  // The TTL index removes expired sessions about once a minute, so check the date as well.
  const session = await sessions.findOne({ _id: digest(token), expiresAt: { $gt: new Date() } });
  return session?.userId ?? null;
}

/** The person signed in. Null for a guest. */
export async function currentPerson() {
  const _id = await currentUserId();
  if (!_id) return null;
  const { users } = await database();
  return users.findOneAndUpdate({ _id, kind: "member" }, { $set: { lastSeenAt: new Date() } });
}

/** This browser's guest, or a new one. Only while sign-in isn't required. Signing in later turns the guest into the person. */
async function guest() {
  const { users } = await database();
  const now = new Date();
  const known = await currentUserId();
  const same = known && (await users.findOneAndUpdate({ _id: known }, { $set: { lastSeenAt: now } }));
  if (same) return same;
  const made = { _id: new ObjectId(), kind: "guest" as const, name: null, email: null, image: null, accounts: [], starter: "due" as const, createdAt: now, lastSeenAt: now };
  await users.insertOne(made);
  await openSession(made._id, true);
  return made;
}

/**
 * What the browser needs to know about who signed in. `known` is whose notes it holds. `keep` is false when that is
 * another person, whose notes must not end up in this account. `starter` is true while the starter notes are due.
 */
export async function describePerson(known: unknown) {
  const person = (await currentPerson()) ?? (env.signInRequired() ? null : await guest());
  if (!person) throw new HttpError(401, "Not signed in.");
  const { users } = await database();
  const other = typeof known === "string" && ObjectId.isValid(known) ? new ObjectId(known) : null;
  const keep = !other || other.equals(person._id) || !(await users.countDocuments({ _id: other, kind: "member" }, { limit: 1 }));
  const starter = person.starter === "due" || (person.kind === "guest" && !person.starter);
  return { userId: person._id.toHexString(), name: person.name, email: person.email, image: person.image, guest: person.kind === "guest", keep, starter };
}

/** Replaces this browser's session, if it has one. */
export async function openSession(userId: ObjectId, isGuest = false) {
  const jar = await cookies();
  const old = jar.get(SESSION_COOKIE)?.value;
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const { sessions } = await database();
  await sessions.insertOne({
    _id: digest(token),
    userId,
    createdAt: new Date(now),
    expiresAt: new Date(now + LIFETIME),
  });
  if (old) await sessions.deleteOne({ _id: digest(old) });
  const options = { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: LIFETIME / 1000 } as const;
  jar.set(SESSION_COOKIE, token, { ...options, httpOnly: true });
  // A guest goes without, which is how proxy.ts tells that they still have to sign in.
  if (isGuest) jar.delete(USER_COOKIE);
  else jar.set(USER_COOKIE, userId.toHexString(), options);
}

/** Signs this browser out, even while the database can't be reached. */
export async function closeSession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  jar.delete(SESSION_COOKIE);
  jar.delete(USER_COOKIE);
  if (!token) return;
  try {
    const { sessions } = await database();
    await sessions.deleteOne({ _id: digest(token) });
  } catch {
    console.warn("Signed out in the browser, but the session couldn't be removed from the database. It will expire.");
  }
}
