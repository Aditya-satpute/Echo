import { hashText } from "./hash";
import { ownerHere, PERSON, SYNCED, type Person } from "./owner";
import { withStarter } from "./starter";
import { deleteRecord, leaving, readRecord, writeRecord } from "./storage";
import { nothing, useStore } from "./store";
import type { Folder, Note, Thread } from "./types";
import { useUi } from "./ui-store";

/**
 * Copies notes, folders and discussions to the server. The browser stays the place where editing happens, so writing never
 * waits for the network. What still has to go is found by comparing with a record of what already went, which means
 * nothing is lost if the tab closes or the connection drops halfway.
 */
const KINDS = ["folders", "notes", "threads"] as const;
type Kind = (typeof KINDS)[number];
type Item = Note | Folder | Thread;

/** Item id to a hash of the version the server has. */
interface Synced extends Record<Kind, Record<string, string>> {
  userId: string;
}

const RECORD = SYNCED;
/** Long enough that one burst of typing is one save, and one embedding. */
const QUIET = 2000;
const FIRST_RETRY = 5000;
const LAST_RETRY = 120_000;
const AT_ONCE = 4;
/** How long a new browser waits for the notes before showing what it has. */
const ARRIVAL = 10_000;

class Refused extends Error {}
class SignedOut extends Error {}

/** Whose notes this tab is sending. The server refuses them if someone else has signed in since. */
let sender = "";

async function call(path: string, method: string, body?: unknown) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: {
      ...(body !== undefined && { "content-type": "application/json" }),
      ...(path !== "session" && sender && { "x-echo-user": sender }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return response.json();
  if (response.status === 400 || response.status === 413) throw new Refused(`${path}: ${response.status}`);
  if (response.status === 401 && path === "session") throw new SignedOut();
  throw new Error(`${path}: ${response.status}`);
}

const hashes = new WeakMap<Item, string>();

/** Items are never changed in place, so each version is hashed once. */
function hashOf(item: Item) {
  const known = hashes.get(item);
  if (known) return known;
  const hash = hashText(JSON.stringify(item));
  hashes.set(item, hash);
  return hash;
}

/** How many notes, folders and discussions differ from what the server has. */
export async function countUnsent() {
  return unsent(await readRecord<Synced>(RECORD));
}

function unsent(synced: Synced | undefined) {
  const state = useStore.getState();
  return KINDS.reduce((count, kind) => {
    const items: Record<string, Item> = state[kind];
    const known = synced?.[kind] ?? {};
    const changed = Object.values(items).filter((item) => known[item.id] !== hashOf(item)).length;
    return count + changed + Object.keys(known).filter((id) => !items[id]).length;
  }, 0);
}

const asideFor = (userId: string) => `aside ${userId}`;
type Aside = Pick<Stores, Kind>;

/**
 * Someone else has signed in. The notes here must not end up in their account, so they leave. What the first person's
 * account doesn't have yet is set aside for when they return.
 */
async function handOver(before: Synced) {
  const { notes, folders, threads } = useStore.getState();
  if (unsent(before)) await writeRecord(asideFor(before.userId), { notes, folders, threads } satisfies Aside);
  useStore.setState(nothing());
}

/**
 * The first time this browser meets an account, bring in what the account already holds. `other` is the record of someone
 * else, if the notes here are theirs.
 */
async function adopt(userId: string, other?: Synced): Promise<Synced> {
  const remote: { notes: Note[]; folders: Folder[]; threads: Thread[] } = await call("notes", "GET");
  const synced: Synced = { userId, notes: {}, folders: {}, threads: {} };
  if (other) await handOver(other); // Only now, so a failed download changes nothing.
  useStore.getState().clearSamples(); // Starter notes are nobody's own, so they join no other account. This one's come with the download.
  const aside = await readRecord<Aside>(asideFor(userId));
  if (aside) {
    useStore.setState((local) => Object.fromEntries(KINDS.map((kind) => [kind, { ...local[kind], ...aside[kind] }])));
    await deleteRecord(asideFor(userId));
  }
  if (KINDS.every((kind) => !remote[kind].length)) return synced;
  useStore.setState((local) => ({
    notes: merge(local.notes, remote.notes, (mine, theirs) => (mine.updatedAt > theirs.updatedAt ? mine : theirs)),
    folders: merge(local.folders, remote.folders, (_mine, theirs) => theirs),
    threads: merge(local.threads, remote.threads, (mine, theirs) => (mine.messages.length > theirs.messages.length ? mine : theirs)),
  }));
  const merged = useStore.getState();
  useStore.setState({ study: withStarter(merged.study, merged.notes) });
  for (const kind of KINDS) for (const { id } of remote[kind]) if (merged[kind][id]) synced[kind][id] = "seen";
  return synced;
}

function merge<T extends Item>(local: Record<string, T>, remote: T[], newer: (mine: T, theirs: T) => T) {
  const merged = { ...local };
  for (const item of remote) merged[item.id] = merged[item.id] ? newer(merged[item.id], item) : item;
  return merged;
}

/** Sends everything the server does not have yet. */
async function push(synced: Synced, refused: Set<string>) {
  const state = useStore.getState();
  const jobs: (() => Promise<void>)[] = [];
  for (const kind of KINDS) {
    const items: Record<string, Item> = state[kind];
    for (const item of Object.values(items)) {
      const hash = hashOf(item);
      if (synced[kind][item.id] === hash || refused.has(hash)) continue;
      synced[kind][item.id] ??= "sending";
      jobs.push(async () => {
        try {
          await call(`${kind}/${item.id}`, "PUT", item);
          synced[kind][item.id] = hash;
        } catch (error) {
          if (!(error instanceof Refused)) throw error;
          refused.add(hash); // The same version would be refused again. An edited one gets another try.
          console.warn("Not synced", error.message);
          const name = ("title" in item ? item.title : item.name) || "Untitled";
          useUi.getState().notify(`“${name}” is too large to sync. It’s still saved in this browser.`);
        }
      });
    }
    for (const id of Object.keys(synced[kind])) {
      if (items[id]) continue;
      jobs.push(async () => {
        await call(`${kind}/${id}`, "DELETE");
        delete synced[kind][id];
      });
    }
  }
  if (!jobs.length) return;
  // Note what is about to go before it goes. If the tab closes halfway, a note deleted later is still known to be there.
  await writeRecord(RECORD, synced);
  try {
    await Promise.all(
      Array.from({ length: AT_ONCE }, async () => {
        for (let job = jobs.shift(); job; job = jobs.shift()) await job();
      }),
    );
  } finally {
    await writeRecord(RECORD, synced);
  }
}

const unchanged = (a: Stores, b: Stores) => KINDS.every((kind) => a[kind] === b[kind]);
type Stores = ReturnType<typeof useStore.getState>;

/** Waits for a change and then for typing to pause, or for `limit` when there is something to retry. */
function nextChange(signal: AbortSignal, limit?: number) {
  return new Promise<void>((resolve) => {
    let timer = limit === undefined ? undefined : setTimeout(done, limit);
    const stop = useStore.subscribe((now, before) => {
      if (limit !== undefined || unchanged(now, before)) return;
      clearTimeout(timer);
      timer = setTimeout(done, QUIET);
    });
    function done() {
      clearTimeout(timer);
      stop();
      signal.removeEventListener("abort", done);
      window.removeEventListener("online", done);
      resolve();
    }
    signal.addEventListener("abort", done);
    window.addEventListener("online", done);
  });
}

async function run(signal: AbortSignal) {
  let retry = FIRST_RETRY;
  let synced: Synced | null = null;
  let starter = false;
  const refused = new Set<string>();
  while (!signal.aborted) {
    const before = useStore.getState();
    try {
      const saved: Synced | undefined = synced ?? (await readRecord<Synced>(RECORD));
      const { userId, keep, starter: given, ...person }: Person & { userId: string; keep: boolean; starter: boolean } = await call("session", "POST", { known: saved?.userId });
      sender = userId;
      starter ||= given; // Said only once, so remember it if the download fails.
      if (!synced || synced.userId !== userId || starter) {
        const same: boolean = saved?.userId === userId;
        // A record from before discussions were synced has no place for them.
        synced = saved && same && !starter ? { ...saved, threads: saved.threads ?? {} } : await adopt(userId, keep || same ? undefined : saved);
        starter = false;
        await writeRecord(RECORD, synced);
        await writeRecord(PERSON, person);
        useUi.getState().set({ person });
      }
      arrive();
      await push(synced, refused);
      retry = FIRST_RETRY;
      // Something may have changed while this was sending.
      const now = useStore.getState();
      if (unchanged(now, before)) await nextChange(signal);
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof SignedOut) {
        if (leaving.now) return;
        const to = location.pathname + location.search;
        location.replace(`/signin?${new URLSearchParams({ notice: "ended", ...(to !== "/" && { to }) })}`);
        return;
      }
      void arriveAnyway();
      console.warn("Sync will try again.", String(error));
      await nextChange(signal, retry);
      retry = Math.min(LAST_RETRY, retry * 2);
    }
  }
}

/** Shows the notes, now that they are the person's. */
function arrive() {
  if (useStore.getState().status === "arriving") useStore.setState({ status: "ready" });
}

/** Their account can't be reached. Show what is here, unless it belongs to someone else. */
async function arriveAnyway() {
  if ((await ownerHere()) !== "other") arrive();
}

/** Starts syncing. Only one tab does it at a time; another takes over when that one closes. */
export function startSync() {
  const stopper = new AbortController();
  const { signal } = stopper;
  navigator.locks
    .request("echo-sync", { signal }, () => run(signal))
    .catch((error) => !signal.aborted && console.warn("Sync stopped.", error));
  const waited = setTimeout(() => void arriveAnyway(), ARRIVAL);
  return () => {
    clearTimeout(waited);
    stopper.abort();
  };
}
