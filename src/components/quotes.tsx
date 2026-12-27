"use client";

import Link from "next/link";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Quote } from "@/lib/types";
import { NoteIcon } from "./note-row";

/** The person's own words, always with the note they came from. */
export function Quotes({ quotes }: { quotes: Quote[] }) {
  const notes = useStore((state) => state.notes);
  return (
    <ul className="space-y-4">
      {quotes.map(({ noteId, excerpt }) => {
        const note = notes[noteId];
        return (
          <li key={noteId} className="border-l-[3px] border-ink pl-3.5">
            <p className="text-[15px] leading-normal text-charcoal">“{excerpt}”</p>
            {note ? (
              <Link href={`/note/${noteId}`} className="-ml-1.5 mt-1 inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 text-soft hover:bg-hover">
                <NoteIcon note={note} size={14} /> <span className="truncate">{titleOf(note)}</span>
              </Link>
            ) : (
              <span className="text-[13px] text-faint">From a deleted note</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
