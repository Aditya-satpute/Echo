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
export const writeRecord = (name: string, value: unknown) => run("readwrite", (store) => store.put(value, name));

const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);

/** Calls back when another tab has saved. */
export function onExternalSave(callback: () => void) {
  channel?.addEventListener("message", callback);
  return () => channel?.removeEventListener("message", callback);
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
      if (!readable) return;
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
