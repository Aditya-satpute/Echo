import { useEffect } from "react";
import { create } from "zustand";
import { askServer, Declined } from "./ask-server";
import { addGroups, isCombined, membersOf, readable, versionOf, webOf } from "./relations";
import { useStore } from "./store";
import type { Group, Note } from "./types";

/** The most notes Echo compares at once, latest first. The server has the same limits. */
export const MOST = 150;
const MAX_TEXT = 1500;
/** After a failure, opening the page again does not ask again for this long. The button always does. */
const REST = 60_000;

interface Reading {
  state: "idle" | "reading" | "failed";
  message: string;
}

/** Whether Echo is looking for connections. Outside the page, so it goes on when the person looks elsewhere. */
export const useReading = create<Reading>(() => ({ state: "idle", message: "" }));
let failedAt = 0;

function readableNotes(notes: Record<string, Note>) {
  return Object.values(notes)
    .filter((note) => !note.trashedAt && !isCombined(note) && readable(note).length > 15)
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, MOST);
}

/**
 * Has Echo find what connects the notes. Only new and changed ones are looked at, and what is known stays while its
 * proof does. `again` forgets that and starts over.
 */
export async function findConnections(again = false) {
  if (useReading.getState().state === "reading") return;
  if (!again && Date.now() - failedAt < REST) return;
  const { notes, study } = useStore.getState();
  const list = readableNotes(notes);
  const read = Object.fromEntries(list.map((note) => [note.id, versionOf(note)]));
  const fresh = list.filter(({ id }) => study.read[id] !== read[id]).map(({ id }) => id);
  if (list.length < 2 || (!again && !fresh.length)) return;
  const starting = again || !Object.keys(study.read).some((id) => read[id]);

  useReading.setState({ state: "reading", message: "" });
  try {
    const known = starting ? [] : webOf(notes, study).groups;
    const { groups } = await askServer<{ groups: Group[] }>("relations", {
      notes: list.map((note) => ({ id: note.id, title: note.title, text: readable(note).slice(0, MAX_TEXT) })),
      ...(!starting && { fresh, groups: known.map((group) => ({ title: group.title, noteIds: membersOf(group) })) }),
    });
    useStore.setState({ study: { groups: addGroups(known, groups), read } });
    failedAt = 0;
    useReading.setState({ state: "idle" });
  } catch (error) {
    failedAt = Date.now();
    console.warn("Connections could not be found.", String(error));
    useReading.setState({
      state: "failed",
      message: error instanceof Declined ? error.message : "Echo can’t look for connections right now. These are from the last time.",
    });
  }
}

/** Keeps connections up to date while a page that shows them is open. */
export function useConnections() {
  useEffect(() => void findConnections(), []);
  return useReading();
}
