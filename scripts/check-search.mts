/**
 * Checks the whole search pipeline through a running app: save, embed, index, both searches, merge, privacy, deletion.
 * It works as two temporary guests and removes them, and their notes, at the end.
 * Usage: npm run check:search [-- http://localhost:3000]
 */
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import type { ObjectId } from "mongodb";
import type { SearchResponse } from "../src/lib/types";
import { database } from "../src/server/db";
import { SEARCH_INDEXES } from "../src/server/search-indexes";

const base = process.argv[2] ?? "http://localhost:3000";
const { client, db, notes, users, sessions } = await database();
const guests: ObjectId[] = [];
let failed = 0;

const report = (ok: boolean, name: string, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "pass" : "FAIL"}  ${name}${ok || !detail ? "" : `\n      ${detail}`}`);
};

async function guest() {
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
  return {
    userId: session.userId,
    send,
    save: async (id: string, title: string, text: string, extra = {}) => {
      const response = await send("PUT", `notes/${id}`, {
        title,
        tags: [],
        content: [{ type: "paragraph", content: text }],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        trashedAt: null,
        ...extra,
      });
      if (!response.ok) throw new Error(`Saving ${id}: ${response.status} ${await response.text()}`);
    },
    search: async (query: string): Promise<SearchResponse> => {
      const response = await send("POST", "search", { query });
      if (!response.ok) throw new Error(`Searching: ${response.status} ${await response.text()}`);
      return response.json();
    },
  };
}

/** Atlas indexes a write a moment after it lands. */
async function eventually<T>(action: () => Promise<T>, good: (value: T) => boolean) {
  let value = await action();
  for (let tries = 0; tries < 20 && !good(value); tries++) {
    await wait(1000);
    value = await action();
  }
  return value;
}

const sourcesOf = (found: SearchResponse, id: string) => found.results.find(({ noteId }) => noteId === id)?.sources ?? [];

try {
  const listed = (await notes.listSearchIndexes().toArray()) as { name: string; queryable: boolean }[];
  for (const { name } of SEARCH_INDEXES) {
    report(listed.some((index) => index.name === name && index.queryable), `index ${name} is ready`, "Run: npm run search:indexes");
  }

  const [me, other] = [await guest(), await guest()];
  await me.save("sleep", "Evenings", "I lie awake for hours and feel exhausted the next morning.");
  await me.save("sourdough", "Sourdough starter", "Feed the culture with rye flour twice a day.");
  await me.save("budget", "Budget $cost", "Rent went up, so I moved money out of savings.");
  await me.save("empty", "", "");
  await other.save("theirs", "Sourdough secrets", "My private sourdough recipe.");

  const statuses = await eventually(
    () => notes.find({ userId: me.userId }).toArray(),
    (docs) => docs.every(({ embedding }) => embedding.status !== "pending"),
  );
  const statusOf = (id: string) => statuses.find((note) => note.id === id)?.embedding;
  report(statusOf("sleep")?.status === "ready", "notes are embedded after saving", statusOf("sleep")?.error);
  report(Boolean(statusOf("sleep")?.vector && statusOf("sleep")?.model), "vector and model are stored with the note");
  report(statusOf("empty")?.status === "empty", "an empty note is skipped");

  const words = await eventually(() => me.search("sourdough"), (found) => sourcesOf(found, "sourdough").includes("keyword"));
  report(sourcesOf(words, "sourdough").includes("keyword"), "keyword search finds a word");
  report(!words.results.some(({ noteId }) => noteId === "theirs"), "another person's notes never appear");

  const meaning = await eventually(() => me.search("insomnia"), (found) => sourcesOf(found, "sleep").length > 0);
  report(sourcesOf(meaning, "sleep").join() === "semantic", "semantic search finds a meaning with no shared words", JSON.stringify(meaning));
  report(meaning.results[0]?.noteId === "sleep", "the closest meaning comes first", JSON.stringify(meaning.results));
  report(Boolean(meaning.results[0]?.snippet), "results carry a snippet");

  const both = await eventually(() => me.search("sourdough starter"), (found) => sourcesOf(found, "sourdough").length === 2);
  report(sourcesOf(both, "sourdough").length === 2 && both.results[0].noteId === "sourdough", "a note found by both searches is merged and first", JSON.stringify(both));

  const before = await notes.findOne({ userId: me.userId, id: "budget" });
  await me.save("budget", "Budget $cost", "Rent went up, so I moved money out of savings.", { favorite: true });
  const starred = await notes.findOne({ userId: me.userId, id: "budget" });
  report(starred?.favorite === true && starred.embedding.embeddedAt?.getTime() === before?.embedding.embeddedAt?.getTime(), "starring a note does not embed it again");
  await me.save("budget", "Budget", "The violin needs new strings before the concert.");
  const edited = await eventually(() => me.search("musical instrument repair"), (found) => found.results[0]?.noteId === "budget");
  report(edited.results[0]?.noteId === "budget", "an edited note is embedded again", JSON.stringify(edited));

  await me.save("sleep", "Evenings", "I lie awake for hours and feel exhausted the next morning.", { trashedAt: Date.now() });
  const trashed = await eventually(() => me.search("insomnia"), (found) => !sourcesOf(found, "sleep").length);
  report(!sourcesOf(trashed, "sleep").length, "a trashed note disappears");
  await me.send("DELETE", "notes/sourdough");
  const deleted = await eventually(() => me.search("sourdough"), (found) => !sourcesOf(found, "sourdough").length);
  report(!sourcesOf(deleted, "sourdough").length, "a deleted note disappears");

  report((await fetch(`${base}/api/search`, { method: "POST", body: '{"query":"rent"}' })).status === 401, "no session, no search");
  report((await me.send("POST", "search", { query: "" })).status === 400, "an empty search is refused");
  await other.send("DELETE", "notes/budget");
  report(Boolean(await notes.findOne({ userId: me.userId, id: "budget" })), "one person can't delete another's note");
} catch (error) {
  report(false, "the check could finish", String(error));
} finally {
  await notes.deleteMany({ userId: { $in: guests } });
  await sessions.deleteMany({ userId: { $in: guests } });
  await users.deleteMany({ _id: { $in: guests } });
  await client.close();
}
console.log(failed ? `${failed} failed` : "All passed");
process.exitCode = failed ? 1 : 0;
