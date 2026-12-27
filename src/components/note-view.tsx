"use client";

import { CircleChevronDown, Folder as FolderIcon, List, MessageCircle, SmilePlus, Star, Trash2, X } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState, type ReactNode } from "react";
import { plural, timeAgo, titleOf } from "@/lib/format";
import { relatedTo } from "@/lib/knowledge";
import { useStore } from "@/lib/store";
import type { Folder, Note } from "@/lib/types";
import { Menu } from "./menu";
import { NoteIcon } from "./note-row";
import { Page, type Crumb } from "./page";
import { Tag } from "./tag";
import { startDiscussionAbout } from "@/lib/discuss";

const Editor = dynamic(() => import("./editor"), {
  ssr: false,
  loading: () => <p className="py-2 text-faint md:pl-[54px]">Opening…</p>,
});

const ICONS = "📝 💡 🧠 🌱 🔍 🕸️ 🧭 ⚖️ 🎯 🔁 📘 📗 📕 🎧 🎨 🛠️ 💬 ☕ 🏃 🚶 🌅 🌙 🌫️ 🔥 ⭐ ❤️ 🧩 🗺️ 🏠 💼 💸 ✈️ 🍳 🎵 📷 🌍".split(" ");
const CATEGORIES = ["Idea", "Journal", "Learning", "Decision", "Question", "Reference"];
const control = "flex min-h-[34px] min-w-0 flex-1 items-center rounded-[6px] px-2 text-left hover:bg-hover";

export function folderPath(folders: Record<string, Folder>, id: string | null) {
  const path: Folder[] = [];
  while (id && folders[id] && path.length < 20) {
    path.unshift(folders[id]);
    id = folders[id].parentId;
  }
  return path;
}

export const folderCrumbs = (folders: Record<string, Folder>, id: string | null): Crumb[] =>
  folderPath(folders, id).map((folder) => ({
    label: folder.name,
    icon: <FolderIcon size={16} className="shrink-0 text-soft" />,
    href: `/folder/${folder.id}`,
  }));

export function NoteView() {
  const { id } = useParams<{ id: string }>();
  const note = useStore((state) => state.notes[id]);
  if (!note) {
    return (
      <Page crumbs={[{ label: "Missing note" }]}>
        <div className="mx-auto max-w-md px-6 py-24">
          <h1 className="text-[22px] font-bold tracking-[-0.25px]">This note isn’t here</h1>
          <p className="mt-2 text-soft">It may have been deleted, or it was written in another browser.</p>
          <Link href="/" className="inline-link mt-4 inline-block">Back to Home</Link>
        </div>
      </Page>
    );
  }
  return <OpenNote key={note.id} note={note} />;
}

function OpenNote({ note }: { note: Note }) {
  const router = useRouter();
  const { folders, updateNote, trashNote, restoreNote } = useStore();
  const [picking, setPicking] = useState(false);
  const [writing, setWriting] = useState(false);
  const path = folderPath(folders, note.folderId);

  return (
    <Page
      quiet={writing}
      crumbs={[...folderCrumbs(folders, note.folderId), { label: titleOf(note), icon: <NoteIcon note={note} size={15} /> }]}
      actions={
        <>
          <span className="hidden whitespace-nowrap px-2 text-faint sm:inline">Edited {timeAgo(note.updatedAt).toLowerCase()}</span>
          <button
            aria-pressed={note.favorite}
            aria-label="Favorite"
            title="Favorite"
            className="btn-icon"
            onClick={() => updateNote(note.id, { favorite: !note.favorite })}
          >
            <Star size={18} className={note.favorite ? "fill-[#f0b429] text-[#f0b429]" : ""} />
          </button>
          <button
            aria-label="Move to trash"
            title="Move to trash"
            className="btn-icon"
            onClick={() => {
              trashNote(note.id);
              router.push("/");
            }}
          >
            <Trash2 size={18} />
          </button>
        </>
      }
      notice={
        note.trashedAt && (
          <p className="flex min-h-11 shrink-0 items-center justify-center gap-3 bg-[#cd3c3a] px-4 text-white">
            This note is in the trash.
            <button className="btn h-7! border border-white/70 hover:bg-white/15" onClick={() => restoreNote(note.id)}>Restore</button>
          </p>
        )
      }
    >
      <div
        className="min-h-full xl:flex"
        onPointerMove={() => writing && setWriting(false)}
        onInput={(event) => {
          if (!writing && (event.target as HTMLElement).closest(".note-editor")) setWriting(true);
        }}
      >
        <article className="min-w-0 flex-1">
        <div className="mx-auto max-w-[828px] px-5 pb-[20vh] pt-8 md:pt-16">
          <div className="group/head md:px-[54px]">
            <div className="relative">
              <button
                aria-label={note.icon ? "Change icon" : "Add icon"}
                aria-expanded={picking}
                className={note.icon ? "-ml-1 rounded-md p-1 text-[64px] leading-none hover:bg-hover" : "btn btn-ghost -ml-2 h-7! font-normal! text-faint focus-visible:opacity-100 md:opacity-0 md:group-hover/head:opacity-100 pointer-coarse:opacity-100"}
                onClick={() => setPicking(!picking)}
              >
                {note.icon || <><SmilePlus size={16} /> Add icon</>}
              </button>
              {picking && (
                <>
                  <button aria-label="Close icon picker" className="fixed inset-0 z-10" onClick={() => setPicking(false)} />
                  <div className="absolute z-20 mt-1 w-72 origin-top-left animate-pop rounded-[10px] bg-raised p-2 shadow-pop">
                    <div className="grid grid-cols-8">
                      {ICONS.map((icon) => (
                        <button
                          key={icon}
                          className="grid size-8 place-items-center rounded-[6px] text-[22px] leading-none hover:bg-hover"
                          onClick={() => {
                            updateNote(note.id, { icon });
                            setPicking(false);
                          }}
                        >
                          {icon}
                        </button>
                      ))}
                    </div>
                    {note.icon && (
                      <button
                        className="btn btn-ghost mt-1 h-7! w-full text-soft"
                        onClick={() => {
                          updateNote(note.id, { icon: "" });
                          setPicking(false);
                        }}
                      >
                        Remove icon
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>

            <textarea
              rows={1}
              aria-label="Title"
              placeholder="Untitled"
              autoFocus={!note.title}
              value={note.title}
              onChange={(event) => updateNote(note.id, { title: event.target.value.replace(/\n/g, " ") })}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
                event.preventDefault();
                document.querySelector<HTMLElement>(".note-editor [contenteditable=true]")?.focus();
              }}
              className="mt-2 block w-full resize-none bg-transparent text-[32px] font-bold leading-[1.2] tracking-[-0.5px] outline-none placeholder:text-faint/50 [field-sizing:content] md:text-[40px] md:tracking-[-1px]"
            />

            <div className="mb-6 mt-3 border-b border-line pb-3">
              <Property icon={<FolderIcon size={16} />} name="Folder">
                <Menu
                  label={`Folder: ${path.at(-1)?.name ?? "None"}`}
                  className={control}
                  items={[
                    { label: "Not in a folder", checked: path.length === 0, onSelect: () => updateNote(note.id, { folderId: null }) },
                    ...Object.values(folders)
                      .map((folder) => ({ id: folder.id, name: folderPath(folders, folder.id).map((part) => part.name).join(" / ") }))
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map(({ id, name }) => ({ label: name, checked: note.folderId === id, onSelect: () => updateNote(note.id, { folderId: id }) })),
                  ]}
                >
                  {path.length ? <span className="truncate">{path.map((folder) => folder.name).join(" / ")}</span> : <span className="text-faint">Empty</span>}
                </Menu>
              </Property>
              <Property icon={<CircleChevronDown size={16} />} name="Category">
                <Menu
                  label={`Category: ${note.category ?? "None"}`}
                  className={control}
                  items={[
                    { label: "None", checked: !note.category, onSelect: () => updateNote(note.id, { category: null }) },
                    ...CATEGORIES.map((category) => ({
                      label: category,
                      checked: note.category === category,
                      onSelect: () => updateNote(note.id, { category }),
                    })),
                  ]}
                >
                  {note.category ? <Tag name={note.category} /> : <span className="text-faint">Empty</span>}
                </Menu>
              </Property>
              <TagField note={note} />
            </div>
          </div>

          <Editor noteId={note.id} />
        </div>
        </article>
        <Connections note={note} />
      </div>
    </Page>
  );
}

function Property({ icon, name, htmlFor, children }: { icon: ReactNode; name: string; htmlFor?: string; children: ReactNode }) {
  const Name = htmlFor ? "label" : "span";
  return (
    <div className="flex items-start gap-1">
      <Name htmlFor={htmlFor} className="flex h-[34px] w-32 shrink-0 items-center gap-1.5 text-soft md:w-40">{icon} {name}</Name>
      {children}
    </div>
  );
}

function TagField({ note }: { note: Note }) {
  const { notes, updateNote } = useStore();
  const [draft, setDraft] = useState("");
  const known = useMemo(
    () => [...new Set(Object.values(notes).flatMap((other) => other.tags))].filter((tag) => !note.tags.includes(tag)).sort(),
    [notes, note.tags],
  );
  const add = (value: string) => {
    const tag = value.trim().replace(/^#+/, "").replace(/\s+/g, "-").toLowerCase();
    if (tag && !note.tags.includes(tag)) updateNote(note.id, { tags: [...note.tags, tag] });
    setDraft("");
  };
  return (
    <Property icon={<List size={16} />} name="Tags" htmlFor="note-tags">
      <div className="flex min-h-[34px] min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-[6px] px-2 py-1 transition-colors duration-100 ease-in-out focus-within:bg-hover hover:bg-hover">
        {note.tags.map((tag) => (
          <Tag key={tag} name={tag}>
            <Link href={`/tag/${encodeURIComponent(tag)}`} className="truncate hover:underline">{tag}</Link>
            <button
              aria-label={`Remove tag ${tag}`}
              className="-mr-1 ml-0.5 grid size-4 shrink-0 place-items-center opacity-50 hover:opacity-100"
              onClick={() => updateNote(note.id, { tags: note.tags.filter((other) => other !== tag) })}
            >
              <X size={12} />
            </button>
          </Tag>
        ))}
        <input
          id="note-tags"
          list="known-tags"
          placeholder={note.tags.length ? "" : "Empty"}
          value={draft}
          onChange={(event) => (event.target.value.endsWith(",") ? add(event.target.value.slice(0, -1)) : setDraft(event.target.value))}
          onBlur={() => add(draft)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              add(draft);
            }
            if (event.key === "Backspace" && !draft && note.tags.length) {
              updateNote(note.id, { tags: note.tags.slice(0, -1) });
            }
          }}
          className="h-6 w-24 min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint"
        />
        <datalist id="known-tags">{known.map((tag) => <option key={tag} value={tag} />)}</datalist>
      </div>
    </Property>
  );
}

function Connections({ note }: { note: Note }) {
  const router = useRouter();
  // Typing stays quick: relations catch up when the browser is free.
  const notes = useDeferredValue(useStore((state) => state.notes));
  const related = useMemo(() => relatedTo(notes, note.id), [notes, note.id]);

  return (
    <aside className="border-t border-line px-5 py-5 xl:w-72 xl:shrink-0 xl:border-l xl:border-t-0">
      <h2 className="font-semibold">Connected notes</h2>
      <p className="mt-0.5 text-xs text-soft">
        {related.length ? `${plural(related.length, "note")} on similar ground` : "Nothing yet. Keep writing, or type @ to link a note."}
      </p>
      <ul className="mt-3 space-y-1">
        {related.map(({ relation, note: other }) => (
          <li key={other.id}>
            <Link href={`/note/${other.id}`} className="-mx-2 block rounded-[6px] px-2 py-1.5 hover:bg-hover">
              <span className="flex items-center gap-2">
                <NoteIcon note={other} size={14} />
                <span className="truncate font-medium">{titleOf(other)}</span>
              </span>
              <span className="mt-0.5 block text-xs text-soft">
                {relation.kind === "linked" ? "Linked by you" : `Both mention ${relation.shared.slice(0, 3).join(", ")}`}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button
        className="btn btn-secondary mt-4"
        onClick={() => router.push(`/discussion?thread=${startDiscussionAbout(note.id)}`)}
      >
        <MessageCircle size={16} /> Discuss with Echo
      </button>
    </aside>
  );
}
