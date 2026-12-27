"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Quote } from "@/lib/types";
import { NoteIcon } from "./note-row";

const source = "-ml-1.5 mt-1 inline-flex max-w-full items-center gap-1.5 rounded-[6px] px-1.5 py-0.5 text-soft hover:bg-hover";

/** The person's own words, always with the note or discussion they came from. */
export function Quotes({ quotes, messageId }: { quotes: Quote[]; messageId: string }) {
  const { notes, threads } = useStore();
  return (
    <ul className="space-y-4">
      {quotes.map(({ noteId, threadId, excerpt }, index) => {
        const note = notes[noteId];
        const thread = threadId ? threads[threadId] : undefined;
        return (
          <li key={index} id={`${messageId}-${index + 1}`} className="scroll-m-8 rounded-r-[6px] border-l-[3px] border-ink pl-3.5 transition-colors duration-200 target:bg-primary-wash">
            <p className="whitespace-pre-line text-[15px] leading-normal text-charcoal">“{excerpt}”</p>
            {note ? (
              <Link href={`/note/${noteId}`} className={source}>
                <NoteIcon note={note} size={14} /> <span className="truncate">{titleOf(note)}</span>
              </Link>
            ) : thread ? (
              <Link href={`/discussion?thread=${threadId}`} className={source}>
                <MessageCircle size={14} className="shrink-0" /> <span className="truncate">{thread.title}</span>
              </Link>
            ) : (
              <span className="text-[13px] text-faint">From a deleted {threadId ? "discussion" : "note"}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
