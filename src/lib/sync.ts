import { readRecord, writeRecord } from "./storage";
import { useStore } from "./store";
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

const RECORD = "synced";
/** Long enough that one burst of typing is one save, and one embedding. */
const QUIET = 2000;
const FIRST_RETRY = 5000;
const LAST_RETRY = 120_000;
const AT_ONCE = 4;

class Refused extends Error {}

async function call(path: string, method: string, body?: unknown) {
  const response = await fetch(`/api/${path}`, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) return response.json();
  if (response.status === 400 || response.status === 413) throw new Refused(`${path}: ${response.status}`);
  throw new Error(`${path}: ${response.status}`);
}

const hashes = new WeakMap<Item, string>();

/** cyrb53. Items are never changed in place, so each version is hashed once. */
function hashOf(item: Item) {
  const known = hashes.get(item);
  if (known) return known;
  const text = JSON.stringify(item);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  hashes.set(item, hash);
  return hash;
}

/** The first time this browser meets an account, bring in what the account already holds. */
async function adopt(userId: string): Promise<Synced> {
  const remote: { notes: Note[]; folders: Folder[]; threads: Thread[] } = await call("notes", "GET");
  const synced: Synced = { userId, notes: {}, folders: {}, threads: {} };
  if (KINDS.every((kind) => !remote[kind].length)) return synced;
  useStore.setState((local) => ({
    notes: merge(local.notes, remote.notes, (mine, theirs) => (mine.updatedAt > theirs.updatedAt ? mine : theirs)),
    folders: merge(local.folders, remote.folders, (_mine, theirs) => theirs),
    threads: merge(local.threads, remote.threads, (mine, theirs) => (mine.messages.length > theirs.messages.length ? mine : theirs)),
  }));
  const merged = useStore.getState();
  for (const kind of KINDS) for (const { id } of remote[kind]) if (merged[kind][id]) synced[kind][id] = "seen";
  return synced;
}

function merge<T extends Item>(local: Record<string, T>, remote: T[], newer: (mine: T, theirs: T) => T) {
  // Untouched samples are only here because this browser is new. The account's own notes replace them.
  const merged = Object.fromEntries(Object.entries(local).filter(([, item]) => !("sample" in item && item.sample)));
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
  const refused = new Set<string>();
  while (!signal.aborted) {
    const before = useStore.getState();
    try {
      const { userId }: { userId: string } = await call("session", "POST");
      if (!synced || synced.userId !== userId) {
        const saved: Synced | undefined = await readRecord<Synced>(RECORD);
        // A record from before discussions were synced has no place for them.
        synced = saved?.userId === userId ? { ...saved, threads: saved.threads ?? {} } : await adopt(userId);
      }
      await push(synced, refused);
      retry = FIRST_RETRY;
      // Something may have changed while this was sending.
      const now = useStore.getState();
      if (unchanged(now, before)) await nextChange(signal);
    } catch (error) {
      if (signal.aborted) return;
      console.warn("Sync will try again.", error);
      await nextChange(signal, retry);
      retry = Math.min(LAST_RETRY, retry * 2);
    }
  }
}

/** Starts syncing. Only one tab does it at a time; another takes over when that one closes. */
export function startSync() {
  const stopper = new AbortController();
  const { signal } = stopper;
  navigator.locks
    .request("echo-sync", { signal }, () => run(signal))
    .catch((error) => !signal.aborted && console.warn("Sync stopped.", error));
  return () => stopper.abort();
}
