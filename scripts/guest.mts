/** Temporary people for the live checks. They use the app as a browser would, and are removed at the end. */
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import type { ObjectId } from "mongodb";
import { database } from "../src/server/db";

const guests: ObjectId[] = [];

export async function guest(base: string) {
  const { db, sessions } = await database();
  const opened = await fetch(`${base}/api/session`, { method: "POST" });
  const cookie = opened.headers.get("set-cookie")?.split(";")[0] ?? "";
  if (!opened.ok || !cookie) throw new Error(`No session from ${base} (${opened.status}). Is the app running?`);
  const id = createHash("sha256").update(cookie.slice(cookie.indexOf("=") + 1)).digest("hex");
  const session = await sessions.findOne({ _id: id });
  if (!session) throw new Error(`The app is not using database "${db.databaseName}". Restart it after changing .env.`);
  guests.push(session.userId);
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
  return { userId: session.userId, send, save };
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
