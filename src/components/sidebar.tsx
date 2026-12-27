"use client";

import {
  ChevronRight, ChevronsLeft, Ellipsis, Folder as FolderIcon, FolderPlus, Home, MessageCircle, Moon, Pencil, Plus, Search,
  SquarePen, Sun, Trash2, Waypoints,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, type DragEvent, type ReactNode } from "react";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import { setTheme, useTheme } from "@/lib/theme";
import type { Folder, Note } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { AccountMenu } from "./account-menu";
import { EchoFigure } from "./echo";
import { Menu } from "./menu";
import { NoteIcon } from "./note-row";
import { Tag } from "./tag";

const DRAG_TYPE = "application/x-note";
const row = "flex h-[30px] w-full items-center gap-2 rounded-[6px] px-2 text-left font-medium text-soft hover:bg-hover active:bg-press pointer-coarse:h-9";
const active = "bg-hover text-ink";
const iconButton = "grid size-5 shrink-0 place-items-center rounded text-faint hover:bg-press hover:text-soft pointer-coarse:size-8";

export function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const { notes, folders, createNote, createFolder } = useStore();
  const setUi = useUi((state) => state.set);
  const [naming, setNaming] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);

  const { live, tags } = useMemo(() => {
    const live = Object.values(notes)
      .filter((note) => !note.trashedAt)
      .sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
    const counts = new Map<string, number>();
    live.forEach((note) => note.tags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1)));
    return { live, tags: [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])) };
  }, [notes]);

  const close = () => setUi({ sidebarOpen: false });
  const newNote = (folderId: string | null = null) => {
    router.push(`/note/${createNote({ folderId })}`);
    close();
  };
  const newFolder = (parentId: string | null = null) => setNaming(createFolder("New folder", parentId));
  const loose = live.filter((note) => !note.folderId || !folders[note.folderId]);
  const starred = live.filter((note) => note.favorite);

  return (
    <nav aria-label="Main" className="group/side flex h-full w-62 md:w-[min(var(--side-width),50vw)] flex-col">
      <div className={`space-y-px border-b px-2 pb-1.5 transition-colors duration-200 ${scrolled ? "border-line" : "border-transparent"}`}>
        <div className="flex h-11 items-center gap-2 pl-2">
          <EchoFigure size={28} alt="" className="shrink-0" />
          <span className="min-w-0 flex-1 truncate font-semibold">Personal Space</span>
          <button
            aria-label="Close sidebar"
            title="Close sidebar (Ctrl+\)"
            className="btn-icon focus-visible:opacity-100 md:opacity-0 md:group-hover/side:opacity-100 pointer-coarse:opacity-100"
            onClick={() => setUi({ sidebarOpen: false, sidebarHidden: true })}
          >
            <ChevronsLeft size={18} />
          </button>
          <button aria-label="New note" title="New note" className="btn-icon" onClick={() => newNote()}>
            <SquarePen size={17} />
          </button>
        </div>
        <button
          className={row}
          onClick={() => {
            close();
            setUi({ searchOpen: true });
          }}
        >
          <Search size={18} /> <span className="flex-1">Search</span>
          <kbd className="font-sans text-xs font-normal text-faint opacity-0 group-hover/side:opacity-100">Ctrl K</kbd>
        </button>
        <NavLink href="/" icon={<Home size={18} />} label="Home" current={pathname === "/"} onClick={close} />
        <NavLink href="/discussion" icon={<MessageCircle size={18} />} label="Discussion" current={pathname === "/discussion"} onClick={close} />
        <NavLink href="/relations" icon={<Waypoints size={18} />} label="Relations" current={pathname === "/relations"} onClick={close} />
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-6" onScroll={(event) => setScrolled(event.currentTarget.scrollTop > 0)}>
        {starred.length > 0 && (
          <section className="mt-3">
            <Heading>Favorites</Heading>
            <ul>{starred.map((note) => <NoteItem key={note.id} note={note} depth={0} />)}</ul>
          </section>
        )}

        <section className="mt-3">
          <Heading
            actions={
              <button aria-label="New folder" title="New folder" className={iconButton} onClick={() => newFolder()}>
                <Plus size={16} />
              </button>
            }
          >
            Folders
          </Heading>
          <ul>
            {childrenOf(folders, null).map((folder) => (
              <FolderItem
                key={folder.id}
                folder={folder}
                depth={0}
                live={live}
                naming={naming}
                setNaming={setNaming}
                newNote={newNote}
                newFolder={newFolder}
              />
            ))}
          </ul>
          {Object.keys(folders).length === 0 && <p className="px-2 text-[13px] text-faint">No folders yet.</p>}
        </section>

        <LooseNotes notes={loose} />

        {tags.length > 0 && (
          <section className="mt-3">
            <Heading>Tags</Heading>
            <ul className="flex flex-wrap gap-1.5 px-2 pt-1">
              {tags.map(([tag, count]) => (
                <li key={tag} className="flex max-w-full">
                  <Link href={`/tag/${encodeURIComponent(tag)}`} title={`${count} tagged ${tag}`} onClick={close} className="flex min-w-0 hover:opacity-75">
                    <Tag name={tag} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div className="space-y-px border-t border-line p-2">
        <NavLink href="/trash" icon={<Trash2 size={18} />} label="Trash" current={pathname === "/trash"} onClick={close} />
        <button className={row} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />} Use {theme === "dark" ? "light" : "dark"} theme
        </button>
        <AccountMenu />
      </div>
    </nav>
  );
}

function childrenOf(folders: Record<string, Folder>, parentId: string | null) {
  return Object.values(folders)
    .filter((folder) => folder.parentId === parentId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function Heading({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-[30px] items-center justify-between pl-2 pr-1.5">
      <h2 className="text-xs font-medium text-faint">{children}</h2>
      {actions}
    </div>
  );
}

function NavLink(props: { href: string; icon: ReactNode; label: string; current: boolean; onClick: () => void }) {
  return (
    <Link
      href={props.href}
      onClick={props.onClick}
      aria-current={props.current ? "page" : undefined}
      className={`${row} ${props.current ? active : ""}`}
    >
      {props.icon} {props.label}
    </Link>
  );
}

function useNoteDrop(folderId: string | null) {
  const [over, setOver] = useState(false);
  const updateNote = useStore((state) => state.updateNote);
  return {
    over,
    handlers: {
      onDragOver: (event: DragEvent) => {
        if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        setOver(true);
      },
      onDragLeave: () => setOver(false),
      onDrop: (event: DragEvent) => {
        const id = event.dataTransfer.getData(DRAG_TYPE);
        setOver(false);
        if (!id) return;
        event.preventDefault();
        event.stopPropagation();
        updateNote(id, { folderId });
      },
    },
  };
}

function LooseNotes({ notes }: { notes: Note[] }) {
  const { over, handlers } = useNoteDrop(null);
  return (
    <section {...handlers} className={`mt-3 rounded-[6px] ${over ? "bg-primary-wash" : ""}`}>
      <Heading>Not in a folder</Heading>
      {notes.length > 0 ? (
        <ul>{notes.map((note) => <NoteItem key={note.id} note={note} depth={0} />)}</ul>
      ) : (
        <p className="px-2 pb-1 text-[13px] text-faint">Everything is filed.</p>
      )}
    </section>
  );
}

function FolderItem(props: {
  folder: Folder;
  depth: number;
  live: Note[];
  naming: string | null;
  setNaming: (id: string | null) => void;
  newNote: (folderId: string) => void;
  newFolder: (parentId: string) => void;
}) {
  const { folder, depth, live, naming, setNaming, newNote, newFolder } = props;
  const pathname = usePathname();
  const { folders, renameFolder, trashFolder } = useStore();
  const setUi = useUi((state) => state.set);
  const [open, setOpen] = useState(false);
  const { over, handlers } = useNoteDrop(folder.id);
  const inside = live.filter((note) => note.folderId === folder.id);
  const subfolders = childrenOf(folders, folder.id);
  const href = `/folder/${folder.id}`;
  const indent = { paddingLeft: 5 + depth * 16 };

  if (naming === folder.id) {
    const save = (value: string) => {
      if (value.trim()) renameFolder(folder.id, value.trim());
      setNaming(null);
    };
    return (
      <li style={indent} className="py-0.5 pr-1">
        <input
          autoFocus
          aria-label="Folder name"
          defaultValue={folder.name}
          onFocus={(event) => event.target.select()}
          onBlur={(event) => save(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") setNaming(null);
          }}
          className="h-7 w-full rounded-xs border border-line bg-page px-1.5"
        />
      </li>
    );
  }

  return (
    <li>
      <div
        {...handlers}
        style={indent}
        className={`group flex min-h-[30px] items-center rounded-[6px] pr-1.5 font-medium text-soft transition-colors duration-100 ease-in-out hover:bg-hover ${
          pathname === href ? active : ""
        } ${over ? "bg-primary-wash" : ""}`}
      >
        <button
          aria-label={`${open ? "Collapse" : "Expand"} ${folder.name}`}
          aria-expanded={open}
          className="group/toggle grid size-6 shrink-0 place-items-center rounded text-faint hover:bg-press"
          onClick={() => setOpen(!open)}
        >
          {/* The folder's icon gives way to a chevron, as page icons do in Notion. */}
          <FolderIcon size={17} className="col-start-1 row-start-1 text-soft group-hover:opacity-0 group-focus-visible/toggle:opacity-0 pointer-coarse:opacity-0" />
          <ChevronRight
            size={15}
            className={`col-start-1 row-start-1 opacity-0 transition-transform duration-200 ease-out group-hover:opacity-100 group-focus-visible/toggle:opacity-100 pointer-coarse:opacity-100 ${open ? "rotate-90" : ""}`}
          />
        </button>
        <Link
          href={href}
          onClick={() => {
            setOpen(true);
            setUi({ sidebarOpen: false });
          }}
          className="min-w-0 flex-1 truncate py-1 pl-1.5"
        >
          {folder.name}
        </Link>
        <span className="flex w-0 gap-0.5 overflow-hidden group-focus-within:w-auto group-hover:w-auto has-[[aria-expanded=true]]:w-auto pointer-coarse:w-auto">
          <Menu
            label={`Options for ${folder.name}`}
            className={iconButton}
            items={[
              {
                label: "New folder inside",
                icon: <FolderPlus size={16} />,
                onSelect: () => {
                  setOpen(true);
                  newFolder(folder.id);
                },
              },
              { label: "Rename", icon: <Pencil size={16} />, onSelect: () => setNaming(folder.id) },
              { label: "Move to trash", icon: <Trash2 size={16} />, danger: true, onSelect: () => trashFolder(folder.id) },
            ]}
          >
            <Ellipsis size={16} />
          </Menu>
          <button aria-label={`New note in ${folder.name}`} title="New note" className={iconButton} onClick={() => newNote(folder.id)}>
            <Plus size={16} />
          </button>
        </span>
      </div>
      {open && (
        <ul>
          {subfolders.map((child) => <FolderItem key={child.id} {...props} folder={child} depth={depth + 1} />)}
          {inside.map((note) => <NoteItem key={note.id} note={note} depth={depth + 1} />)}
          {subfolders.length + inside.length === 0 && (
            <li className="py-1 text-[13px] text-faint" style={{ paddingLeft: 38 + depth * 16 }}>No notes inside</li>
          )}
        </ul>
      )}
    </li>
  );
}

function NoteItem({ note, depth }: { note: Note; depth: number }) {
  const pathname = usePathname();
  const setUi = useUi((state) => state.set);
  const href = `/note/${note.id}`;
  return (
    <li>
      <Link
        href={href}
        draggable
        onDragStart={(event) => event.dataTransfer.setData(DRAG_TYPE, note.id)}
        onClick={() => setUi({ sidebarOpen: false })}
        aria-current={pathname === href ? "page" : undefined}
        style={{ paddingLeft: 8 + depth * 16 }}
        className={`${row} ${pathname === href ? active : ""}`}
      >
        <NoteIcon note={note} size={17} />
        <span className="truncate">{titleOf(note)}</span>
      </Link>
    </li>
  );
}
