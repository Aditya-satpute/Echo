/** Temporary people for the live checks. They are signed in without Google, and are removed at the end. */
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { ObjectId } from "mongodb";
import { SESSION_COOKIE, USER_COOKIE } from "../src/lib/cookies";
import { database } from "../src/server/db";

const guests: ObjectId[] = [];

/** Starts without notes, so a check knows exactly what is there. `starter` gives what a new account really gets. */
export async function guest(base: string, { starter = false } = {}) {
  const { db, users, sessions } = await database();
  const userId = new ObjectId();
  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  guests.push(userId);
  await users.insertOne({ _id: userId, kind: "member", name: "Test Person", email: null, image: null, accounts: [], ...(starter && { starter: "due" as const }), createdAt: now, lastSeenAt: now });
  await sessions.insertOne({ _id: createHash("sha256").update(token).digest("hex"), userId, createdAt: now, expiresAt: new Date(now.getTime() + 3_600_000) });
  const cookie = `${SESSION_COOKIE}=${token}`;
  const opened = await fetch(`${base}/api/session`, { method: "POST", headers: { cookie }, body: "{}" });
  if (!opened.ok) throw new Error(`No session from ${base} (${opened.status}). Is the app running, and using database "${db.databaseName}"?`);
  const send = (method: string, path: string, body?: unknown) =>
    fetch(`${base}/api/${path}`, {
      method,
      headers: { cookie, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const save = async (id: string, title: string, text: string, extra = {}) => {
    const response = await send("PUT", `notes/${id}`, {
      title,
      tags: [],
      content: text.split("\n").map((content) => ({ type: "paragraph", content })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      trashedAt: null,
      ...extra,
    });
    if (!response.ok) throw new Error(`Saving ${id}: ${response.status} ${await response.text()}`);
  };
  const cookies = [
    { name: SESSION_COOKIE, value: token, url: base },
    { name: USER_COOKIE, value: userId.toHexString(), url: base },
  ];
  return { userId, cookies, send, save };
}

export async function removeGuests() {
  const { notes, folders, passages, threads, messages, sessions, users } = await database();
  const userId = { $in: guests };
  // Twice, because work that follows an answer may still have been writing.
  for (let round = 0; round < 2; round++) {
    await Promise.all([notes, folders, passages, threads, messages, sessions].map((collection) => collection.deleteMany({ userId } as never)));
    await users.deleteMany({ _id: userId });
    if (!round) await wait(4000);
  }
}

/** Atlas indexes a write a moment after it lands. */
export async function eventually<T>(action: () => Promise<T>, good: (value: T) => boolean) {
  let value = await action();
  for (let tries = 0; tries < 25 && !good(value); tries++) {
    await wait(1000);
    value = await action();
  }
  return value;
}

export function reporter() {
  let failed = 0;
  return {
    report: (ok: boolean, name: string, detail = "") => {
      if (!ok) failed++;
      console.log(`${ok ? "pass" : "FAIL"}  ${name}${ok || !detail ? "" : `\n      ${detail}`}`);
    },
    finish: () => {
      console.log(failed ? `${failed} failed` : "All passed");
      process.exitCode = failed ? 1 : 0;
    },
  };
}
