import { create } from "zustand";
import { persist } from "zustand/middleware";
import { blocksToLinks, blocksToText } from "./blocks";
import { ownerHere } from "./owner";
import { createIdbStorage } from "./storage";
import type { Folder, Message, Note, Study, Thread } from "./types";
import { useUi } from "./ui-store";

interface Data {
  notes: Record<string, Note>;
  folders: Record<string, Folder>;
  threads: Record<string, Thread>;
  study: Study;
}

/** An empty browser. Starter notes come from the account, never from here. */
export const nothing = (): Data => ({ notes: {}, folders: {}, threads: {}, study: { groups: [], read: {} } });

interface Store extends Data {
  /** arriving: the browser is read, but the person's notes still have to come from their account. */
  status: "loading" | "arriving" | "ready" | "failed";
  createNote: (init?: Partial<Pick<Note, "title" | "folderId" | "tags" | "content" | "icon" | "category">>) => string;
  updateNote: (id: string, patch: Partial<Omit<Note, "id" | "text" | "links">>) => void;
  trashNote: (id: string) => void;
  restoreNote: (id: string) => void;
  deleteNote: (id: string) => void;
  createFolder: (name: string, parentId?: string | null) => string;
  renameFolder: (id: string, name: string) => void;
  trashFolder: (id: string) => void;
  createThread: () => string;
  /** Returns the id. Pass `id` and `at` for a message the server has already stored. */
  addMessage: (threadId: string, message: Omit<Message, "id" | "at"> & Partial<Pick<Message, "id" | "at">>) => string;
  deleteThread: (id: string) => void;
  /** Removes the starter notes the person hasn't edited. */
  clearSamples: () => void;
}

const newId = () => crypto.randomUUID();

function without<T>(record: Record<string, T>, id: string) {
  const next = { ...record };
  delete next[id];
  return next;
}

export const useStore = create<Store>()(
  persist(
    (set, get) => ({
      ...nothing(),
      status: "loading",

      createNote: (init = {}) => {
        const id = newId();
        const now = Date.now();
        const content = init.content ?? [];
        const note: Note = {
          id,
          title: "",
          icon: "",
          folderId: null,
          category: null,
          tags: [],
          favorite: false,
          ...init,
          content,
          text: blocksToText(content),
          links: blocksToLinks(content),
          createdAt: now,
          updatedAt: now,
          trashedAt: null,
        };
        set(({ notes }) => ({ notes: { ...notes, [id]: note } }));
        return id;
      },

      updateNote: (id, patch) =>
        set(({ notes }) => {
          const note = notes[id];
          if (!note) return {};
          const derived = patch.content
            ? { text: blocksToText(patch.content), links: blocksToLinks(patch.content) }
            : {};
          // Filing or starring a note is not an edit.
          const edited = patch.content !== undefined || patch.title !== undefined;
          return {
            notes: {
              ...notes,
              [id]: {
                ...note,
                ...patch,
                ...derived,
                // An edited sample is the person's own note now, so clearing samples must not remove it.
                sample: edited ? undefined : note.sample,
                updatedAt: edited ? Date.now() : note.updatedAt,
              },
            },
          };
        }),

      trashNote: (id) => {
        set(({ notes }) => (notes[id] ? { notes: { ...notes, [id]: { ...notes[id], trashedAt: Date.now() } } } : {}));
        useUi.getState().notify("Moved to trash", () => get().restoreNote(id));
      },

      restoreNote: (id) =>
        set(({ notes, folders }) => {
          const note = notes[id];
          if (!note) return {};
          const folderId = note.folderId && folders[note.folderId] ? note.folderId : null;
          return { notes: { ...notes, [id]: { ...note, folderId, trashedAt: null } } };
        }),

      deleteNote: (id) => set(({ notes }) => ({ notes: without(notes, id) })),

      createFolder: (name, parentId = null) => {
        const id = newId();
        set(({ folders }) => ({ folders: { ...folders, [id]: { id, name, parentId, createdAt: Date.now() } } }));
        return id;
      },

      renameFolder: (id, name) =>
        set(({ folders }) => (folders[id] ? { folders: { ...folders, [id]: { ...folders[id], name } } } : {})),

      trashFolder: (id) => {
        const { folders, notes } = get();
        const removed = new Set([id]);
        for (let size = 0; size !== removed.size; ) {
          size = removed.size;
          for (const folder of Object.values(folders)) {
            if (folder.parentId && removed.has(folder.parentId)) removed.add(folder.id);
          }
        }
        const now = Date.now();
        const moved = Object.values(notes).filter(
          (note) => !note.trashedAt && note.folderId && removed.has(note.folderId),
        );
        set({
          folders: Object.fromEntries(Object.entries(folders).filter(([key]) => !removed.has(key))),
          notes: { ...notes, ...Object.fromEntries(moved.map((note) => [note.id, { ...note, trashedAt: now }])) },
        });
        const count = moved.length;
        useUi
          .getState()
          .notify(
            count ? `Folder deleted, ${count} ${count === 1 ? "note" : "notes"} moved to trash` : "Folder deleted",
            () =>
              set((state) => {
                const restored = moved
                  .filter((note) => state.notes[note.id])
                  .map((note) => [note.id, { ...state.notes[note.id], trashedAt: null }]);
                const back = [...removed].map((key) => [key, folders[key]]);
                return {
                  folders: { ...state.folders, ...Object.fromEntries(back) },
                  notes: { ...state.notes, ...Object.fromEntries(restored) },
                };
              }),
          );
      },

      createThread: () => {
        const id = newId();
        const now = Date.now();
        set(({ threads }) => ({
          threads: { ...threads, [id]: { id, title: "New discussion", messages: [], createdAt: now, updatedAt: now } },
        }));
        return id;
      },

      addMessage: (threadId, message) => {
        const id = message.id ?? newId();
        set(({ threads }) => {
          const thread = threads[threadId];
          if (!thread || thread.messages.some((known) => known.id === id)) return {};
          const now = message.at ?? Date.now();
          const untitled = !thread.messages.some(({ from }) => from === "you");
          return {
            threads: {
              ...threads,
              [threadId]: {
                ...thread,
                title: untitled && message.from === "you" ? message.text.slice(0, 60) : thread.title,
                messages: [...thread.messages, { ...message, id, at: now }],
                updatedAt: now,
              },
            },
          };
        });
        return id;
      },

      deleteThread: (id) => set(({ threads }) => ({ threads: without(threads, id) })),

      clearSamples: () =>
        set(({ notes, folders }) => {
          const keptNotes = Object.values(notes).filter((note) => !note.sample);
          // A sample folder stays if the person has put something of their own in it.
          const needed = new Set<string>();
          const keep = (id: string | null) => {
            while (id && folders[id] && !needed.has(id)) {
              needed.add(id);
              id = folders[id].parentId;
            }
          };
          keptNotes.forEach((note) => keep(note.folderId));
          Object.values(folders).forEach((folder) => !folder.sample && keep(folder.id));
          return {
            notes: Object.fromEntries(keptNotes.map((note) => [note.id, note])),
            folders: Object.fromEntries(Object.entries(folders).filter(([id]) => needed.has(id))),
          };
        }),
    }),
    {
      name: "data",
      version: 1,
      skipHydration: true,
      storage: createIdbStorage<Data>((error) => {
        const failed = error !== null;
        if (useUi.getState().saveFailed !== failed) useUi.getState().set({ saveFailed: failed });
      }),
      partialize: ({ notes, folders, threads, study }) => ({ notes, folders, threads, study }),
      merge: (saved, current) => ({ ...current, ...(saved as Data | undefined) }),
      onRehydrateStorage: () => (_state, error) => {
        // Only on the first load: setting state again here would echo saves between tabs forever.
        if (error) {
          console.error("Loading failed", error);
          if (useStore.getState().status === "loading") useStore.setState({ status: "failed" });
        } else if (useStore.getState().status !== "ready") {
          void ownerHere()
            .catch(() => "them" as const)
            .then((owner) => {
              if (useStore.getState().status !== "ready") useStore.setState({ status: owner === "them" ? "ready" : "arriving" });
            });
        }
      },
    },
  ),
);
