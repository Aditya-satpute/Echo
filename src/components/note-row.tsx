"use client";

import { FileText } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { timeAgo, titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";
import { Tag } from "./tag";

export function NoteIcon({ note, size = 16 }: { note: Pick<Note, "icon">; size?: number }) {
  return note.icon ? (
    <span aria-hidden className="inline-block shrink-0 text-center leading-none" style={{ fontSize: size, width: size * 1.3 }}>
      {note.icon}
    </span>
  ) : (
    <FileText aria-hidden size={size} className="shrink-0 text-faint" strokeWidth={1.75} />
  );
}

export function NoteList({ notes, empty }: { notes: Note[]; empty: ReactNode }) {
  const folders = useStore((state) => state.folders);
  if (notes.length === 0) return <div className="py-6 text-soft">{empty}</div>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {notes.map((note) => (
        <li key={note.id}>
          <Link
            href={`/note/${note.id}`}
            className="flex min-h-9 items-center gap-2 px-2 py-1.5 hover:bg-hover pointer-coarse:min-h-11"
          >
            <NoteIcon note={note} />
            <span className="min-w-0 flex-1 truncate font-medium">{titleOf(note)}</span>
            <span className="hidden max-w-56 gap-1 overflow-hidden sm:flex">
              {note.tags.map((tag) => <Tag key={tag} name={tag} />)}
            </span>
            <span className="hidden w-24 truncate text-soft md:block">
              {note.folderId ? folders[note.folderId]?.name : ""}
            </span>
            <span className="w-24 shrink-0 text-right text-soft">{timeAgo(note.updatedAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
