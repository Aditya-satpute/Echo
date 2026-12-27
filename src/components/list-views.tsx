"use client";

import { Folder as FolderIcon, Hash, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import { NoteIcon, NoteList } from "./note-row";
import { folderCrumbs } from "./note-view";
import { Page, type Crumb } from "./page";

function ListPage(props: { title: string; crumbs?: Crumb[]; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  const { title, crumbs = [], icon, action, children } = props;
  return (
    <Page crumbs={[...crumbs, { label: title }]}>
      <div className="mx-auto max-w-[828px] px-5 pb-24 pt-8 md:px-[54px] md:pt-16">
        {icon && <div className="mb-3 text-faint">{icon}</div>}
        <div className="mb-5 flex items-center justify-between gap-4">
          <h1 className="min-w-0 break-words text-[32px] font-bold leading-[1.2] tracking-[-0.5px] md:text-[40px] md:tracking-[-1px]">{title}</h1>
          {action}
        </div>
        {children}
      </div>
    </Page>
  );
}

const recentFirst = (a: { updatedAt: number }, b: { updatedAt: number }) => b.updatedAt - a.updatedAt;

export function FolderView() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { folders, notes, createNote } = useStore();
  const folder = folders[id];
  if (!folder) {
    return (
      <ListPage title="This folder isn’t here">
        <Link href="/" className="inline-link">Back to Home</Link>
      </ListPage>
    );
  }
  const inside = Object.values(notes).filter((note) => note.folderId === id && !note.trashedAt).sort(recentFirst);
  const subfolders = Object.values(folders).filter((other) => other.parentId === id);
  return (
    <ListPage
      title={folder.name}
      crumbs={folderCrumbs(folders, folder.parentId)}
      icon={<FolderIcon size={64} strokeWidth={1.25} />}
      action={
        <button
          className="btn btn-primary"
          onClick={() => router.push(`/note/${createNote({ folderId: id })}`)}
        >
          <Plus size={16} /> New note
        </button>
      }
    >
      {subfolders.length > 0 && (
        <ul className="mb-6 flex flex-wrap gap-2">
          {subfolders.map((child) => (
            <li key={child.id}>
              <Link href={`/folder/${child.id}`} className="btn btn-secondary">
                <FolderIcon size={16} className="text-soft" /> {child.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
      <NoteList notes={inside} empty="No notes in this folder. Start one, or drag a note here from the sidebar." />
    </ListPage>
  );
}

export function TagView() {
  const { tag: raw } = useParams<{ tag: string }>();
  const notes = useStore((state) => state.notes);
  let tag = raw;
  try {
    tag = decodeURIComponent(raw);
  } catch {
    // A stray % in the address. Use it as typed.
  }
  const tagged = Object.values(notes).filter((note) => !note.trashedAt && note.tags.includes(tag)).sort(recentFirst);
  return (
    <ListPage title={tag} icon={<Hash size={64} strokeWidth={1.25} />}>
      <NoteList notes={tagged} empty="No notes have this tag." />
    </ListPage>
  );
}

export function TrashView() {
  const { notes, restoreNote, deleteNote } = useStore();
  const trashed = Object.values(notes).filter((note) => note.trashedAt).sort((a, b) => b.trashedAt! - a.trashedAt!);
  return (
    <ListPage title="Trash" icon={<Trash2 size={64} strokeWidth={1.25} />}>
      {trashed.length === 0 ? (
        <p className="text-soft">The trash is empty. Deleted notes wait here until you remove them for good.</p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {trashed.map((note) => (
            <li key={note.id} className="flex min-h-10 items-center gap-2 px-2">
              <NoteIcon note={note} />
              <Link href={`/note/${note.id}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{titleOf(note)}</Link>
              <button className="btn btn-ghost h-7!" onClick={() => restoreNote(note.id)}>Restore</button>
              <button
                className="btn btn-ghost h-7! text-danger"
                onClick={() =>
                  useUi.getState().ask({
                    title: `Delete “${titleOf(note)}” forever?`,
                    detail: "This can’t be undone.",
                    action: "Delete forever",
                    onConfirm: () => deleteNote(note.id),
                  })
                }
              >
                Delete forever
              </button>
            </li>
          ))}
        </ul>
      )}
    </ListPage>
  );
}
