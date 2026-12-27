"use client";

import { Check, Combine, LoaderCircle, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { plural, titleOf } from "@/lib/format";
import { useCombine } from "@/lib/combine";
import { searchNotes } from "@/lib/knowledge";
import { reasonOf, relatedTo } from "@/lib/relations";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { useSearch } from "@/lib/use-search";
import { EchoFigure } from "./echo";
import { NoteIcon } from "./note-row";

interface Row {
  note: Note;
  detail: string;
  group: string;
  /** Close in meaning, with no words in common. */
  byMeaning?: boolean;
}

const MOST = 10;

export function SearchDialog() {
  const router = useRouter();
  const { notes, study } = useStore();
  const setUi = useUi((state) => state.set);
  const dialog = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState("");
  /** The highlighted note. Kept by id, so it stays put when better results arrive. */
  const [chosen, setChosen] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const { response, loading, failed } = useSearch(query);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const rows = useMemo<Row[]>(() => {
    if (!query.trim()) {
      return Object.values(notes)
        .filter((note) => !note.trashedAt)
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, 7)
        .map((note) => ({ note, detail: note.text.split("\n")[0] ?? "", group: "Recent" }));
    }
    // The server's order first. Notes it does not know yet follow, found by the words in this browser.
    // A note deleted or trashed a moment ago may still come back from the server, so check it is here.
    const hits: Row[] = (response?.results ?? [])
      .filter(({ noteId }) => notes[noteId] && !notes[noteId].trashedAt)
      .map(({ noteId, snippet, sources }) => ({
        note: notes[noteId],
        detail: snippet,
        group: "Matches",
        byMeaning: !sources.includes("keyword"),
      }));
    const found = new Set(hits.map(({ note }) => note.id));
    for (const { note, excerpt } of searchNotes(notes, query, 7)) {
      if (hits.length >= MOST) break;
      if (found.has(note.id)) continue;
      found.add(note.id);
      hits.push({ note, detail: excerpt, group: "Matches" });
    }
    const nearby = hits.length
      ? relatedTo(notes, study, hits[0].note.id).filter(({ note }) => !found.has(note.id)).slice(0, 3)
      : [];
    return [
      ...hits,
      ...nearby.map(({ note, relation }) => ({
        note,
        detail: reasonOf(relation),
        group: `Close to “${titleOf(hits[0].note)}”`,
      })),
    ];
  }, [notes, study, query, response]);

  const cursor = Math.max(0, rows.findIndex(({ note }) => note.id === chosen));
  const status = loading
    ? "Searching…"
    : failed
      ? "Search is offline. Showing word matches from this browser."
      : response?.unavailable.includes("semantic")
        ? "Search by meaning is unavailable right now. Showing word matches."
        : response?.pending
          ? `${plural(response.pending, "note")} can’t be found by meaning yet. Try again in a moment.`
          : "";

  const close = () => setUi({ searchOpen: false });
  const go = (href: string) => {
    close();
    router.push(href);
  };
  const { combine, writing, problem } = useCombine((id) => go(`/note/${id}`));
  const toggle = (id: string) =>
    setPicked((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!rows.length) return;
      const next = (cursor + (event.key === "ArrowDown" ? 1 : -1) + rows.length) % rows.length;
      setChosen(rows[next].note.id);
      document.getElementById(`hit-${rows[next].note.id}`)?.scrollIntoView({ block: "nearest" });
    }
    if (event.key === "Enter" && rows[cursor]) {
      event.preventDefault();
      if (event.shiftKey) toggle(rows[cursor].note.id);
      else go(`/note/${rows[cursor].note.id}`);
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-label="Search notes"
      // The event arrives late. In development React mounts twice, so by then the dialog may be open again.
      onClose={(event) => !event.currentTarget.open && close()}
      onClick={(event) => event.target === event.currentTarget && close()}
      className="mx-auto mt-[12dvh] w-[min(720px,calc(100vw-24px))] rounded-lg bg-raised text-ink shadow-pop"
    >
      <div className="flex max-h-[76dvh] flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search size={20} className="shrink-0 text-faint" />
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls="search-hits"
            aria-activedescendant={rows[cursor] ? `hit-${rows[cursor].note.id}` : undefined}
            aria-label="Search notes"
            placeholder="Search for a word, a tag or a half-remembered idea"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setChosen(null);
            }}
            onKeyDown={onKeyDown}
            className="h-13 min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-faint"
          />
          {loading && <LoaderCircle size={18} aria-hidden className="shrink-0 animate-spin text-faint" />}
        </div>
        <ul id="search-hits" role="listbox" aria-label="Notes" aria-multiselectable className="min-h-0 flex-1 overflow-y-auto p-2">
          {rows.map(({ note, detail, group, byMeaning }, index) => (
            <li key={note.id} role="presentation">
              {rows[index - 1]?.group !== group && (
                <p className="truncate px-2 pb-1.5 pt-2.5 text-xs font-medium text-soft">{group}</p>
              )}
              <div
                id={`hit-${note.id}`}
                role="option"
                aria-selected={picked.includes(note.id)}
                onPointerMove={() => setChosen(note.id)}
                onClick={() => go(`/note/${note.id}`)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors duration-100 ${index === cursor ? "bg-hover" : ""}`}
              >
                <NoteIcon note={note} size={18} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{titleOf(note)}</span>
                  <span className="block truncate text-xs text-soft">{detail}</span>
                </span>
                {byMeaning && <span className="shrink-0 text-xs text-faint">Similar meaning</span>}
                <button
                  tabIndex={-1}
                  aria-label={`Select ${titleOf(note)} to combine`}
                  title="Select to combine (Shift+Enter)"
                  onClick={(event) => {
                    event.stopPropagation();
                    toggle(note.id);
                  }}
                  className="grid size-8 shrink-0 place-items-center"
                >
                  <span className={`grid size-4 place-items-center rounded-[3px] border-[1.5px] ${picked.includes(note.id) ? "border-primary bg-primary text-white" : "border-faint"}`}>
                    {picked.includes(note.id) && <Check size={12} strokeWidth={3} />}
                  </span>
                </button>
              </div>
            </li>
          ))}
          {rows.length === 0 && <li className="px-2 py-6 text-soft">{loading ? "Searching…" : query.trim() ? "Nothing in your notes matches that." : "No notes yet."}</li>}
        </ul>
        <p role="status" className={status && !loading ? "border-t border-line px-4 py-2 text-xs text-soft" : "sr-only"}>
          {status}
        </p>
        <div className="flex min-h-11 items-center gap-2 border-t border-line px-3 py-1.5">
          {picked.length > 0 ? (
            <>
              <span role="status" className={`flex-1 ${problem ? "text-danger" : "text-soft"}`}>
                {writing
                  ? "Echo is writing a new note from these. Closing this stops it."
                  : problem || (picked.length === 1 ? "Select one more to combine" : `${picked.length} notes selected`)}
              </span>
              <button
                disabled={picked.length < 2 || writing}
                onClick={() => void combine(picked)}
                className="btn btn-primary shrink-0"
              >
                {writing ? <LoaderCircle size={16} className="animate-spin" /> : <Combine size={16} />} {writing ? "Writing…" : "Combine into one note"}
              </button>
            </>
          ) : query.trim() ? (
            <button
              onClick={() => go(`/discussion?ask=${encodeURIComponent(query.trim())}`)}
              className="btn btn-ghost min-w-0 shrink!"
            >
              <EchoFigure size={26} alt="" className="shrink-0" /> <span className="truncate">Ask Echo about “{query.trim()}”</span>
            </button>
          ) : (
            <p className="px-1 text-xs text-soft">Tick two or more notes and Echo writes one new note from them.</p>
          )}
        </div>
      </div>
    </dialog>
  );
}
