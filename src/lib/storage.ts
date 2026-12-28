import type { PersistStorage, StorageValue } from "zustand/middleware";

/** IndexedDB, not localStorage: notes can hold images, which outgrow 5 MB quickly. */
const DB = "personal-space";
const STORE = "state";
const CHANNEL = "personal-space-sync";

let opening: Promise<IDBDatabase> | null = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(STORE, mode);
    const request = action(transaction.objectStore(STORE));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

/** Small records kept beside the notes. */
export const readRecord = <T>(name: string) => run<T | undefined>("readonly", (store) => store.get(name));
export const writeRecord = async (name: string, value: unknown) => {
  if (!signedOut) await run("readwrite", (store) => store.put(value, name));
};
export const deleteRecord = (name: string) => run("readwrite", (store) => store.delete(name));

/** While this tab signs out, sync must not leave the page first, or the notes would stay in the browser. */
export const leaving = { now: false };

/** Once true, nothing more is written, so a late save can't bring back what signing out removed. */
let signedOut = false;

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);

/** Calls back when another tab has saved. */
export function onExternalSave(callback: () => void) {
  const listen = ({ data }: MessageEvent) => {
    if (data === "saved") callback();
  };
  channel?.addEventListener("message", listen);
  return () => channel?.removeEventListener("message", listen);
}

channel?.addEventListener("message", ({ data }) => {
  if (data !== "signed out") return;
  signedOut = true;
  location.replace("/signin");
});

/** Removes this person's notes from the browser, and closes the app in other tabs. Unsent work set aside for someone else stays. */
export async function forget() {
  signedOut = true;
  channel?.postMessage("signed out");
  await new Promise((resolve) => setTimeout(resolve, 200)); // For saves already on their way in other tabs.
  for (const name of ["data", "synced", "person"]) await deleteRecord(name);
  // The back button may show this page again from memory.
  window.addEventListener("pageshow", (event) => event.persisted && location.reload());
}

export function createIdbStorage<T>(onWrite: (error: unknown | null) => void): PersistStorage<T> {
  // Never write before a successful read, or a failed load would replace real notes with an empty state.
  let readable = false;
  return {
    async getItem(name) {
      const value = await run<StorageValue<T> | undefined>("readonly", (store) => store.get(name));
      readable = true;
      return value ?? null;
    },
    async setItem(name, value) {
      if (!readable || signedOut) return;
      try {
        await run("readwrite", (store) => store.put(value, name));
        channel?.postMessage("saved");
        onWrite(null);
      } catch (error) {
        console.error("Saving failed", error);
        onWrite(error);
      }
    },
    async removeItem(name) {
      await run("readwrite", (store) => store.delete(name));
    },
  };
}
