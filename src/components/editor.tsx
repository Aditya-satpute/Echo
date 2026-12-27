"use client";

import "@blocknote/mantine/style.css";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import { en } from "@blocknote/core/locales";
import { BlockNoteView } from "@blocknote/mantine";
import { getDefaultReactSlashMenuItems, SuggestionMenuController, useCreateBlockNote } from "@blocknote/react";
import { AppWindow, Bookmark, MessageSquareWarning, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type MouseEvent } from "react";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useTheme } from "@/lib/theme";
import type { StoredBlock } from "@/lib/types";
import { useUi } from "@/lib/ui-store";
import { schema } from "./editor-schema";
import { NoteIcon } from "./note-row";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const SAVE_DELAY = 400;

/** Files live inside the note until there is a server to hold them. */
function uploadFile(file: File) {
  if (file.size > MAX_FILE_BYTES) {
    useUi.getState().notify("Files can be up to 10 MB for now");
    return Promise.reject(new Error("File too large"));
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export default function Editor({ noteId }: { noteId: string }) {
  const router = useRouter();
  const theme = useTheme();
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const editor = useCreateBlockNote({
    schema,
    uploadFile,
    dictionary: { ...en, placeholders: { ...en.placeholders, default: "Write, or press ‘/’ for commands" } },
    initialContent: (() => {
      const content = useStore.getState().notes[noteId]?.content;
      return content?.length ? (content as never) : undefined;
    })(),
  });

  useEffect(() => {
    const flush = () => {
      if (!pending.current) return;
      clearTimeout(pending.current);
      pending.current = null;
      useStore.getState().updateNote(noteId, { content: editor.document as unknown as StoredBlock[] });
    };
    const onHide = () => document.visibilityState === "hidden" && flush();
    const stop = editor.onChange(() => {
      if (pending.current) clearTimeout(pending.current);
      pending.current = setTimeout(flush, SAVE_DELAY);
    });
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      stop?.();
      flush();
    };
  }, [editor, noteId]);

  const slashItems = async (query: string) => {
    const items = filterSuggestionItems(
      [
        ...getDefaultReactSlashMenuItems(editor),
        {
          title: "Callout",
          subtext: "Make a thought stand out",
          aliases: ["callout", "note", "tip", "highlight"],
          group: "Basic blocks",
          icon: <MessageSquareWarning size={18} />,
          onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "callout" }),
        },
        {
          title: "Embed",
          subtext: "YouTube, Vimeo, Loom, Figma, Spotify, CodePen",
          aliases: ["embed", "youtube", "figma", "spotify", "loom", "iframe"],
          group: "Links",
          icon: <AppWindow size={18} />,
          onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "embed" }),
        },
        {
          title: "Bookmark",
          subtext: "Save a link as a card",
          aliases: ["bookmark", "url", "link", "website"],
          group: "Links",
          icon: <Bookmark size={18} />,
          onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "bookmark" }),
        },
      ],
      query,
    );
    // Lead with the group whose title matches what was typed, so /embed offers Embed before File.
    const typed = query.trim().toLowerCase();
    const lead = typed && items.find((item) => item.title.toLowerCase().startsWith(typed))?.group;
    return lead ? [...items.filter(({ group }) => group === lead), ...items.filter(({ group }) => group !== lead)] : items;
  };

  const mentionItems = async (query: string) => {
    const insert = (id: string, title: string) =>
      editor.insertInlineContent([{ type: "noteLink", props: { noteId: id, title } }, " "]);
    const { notes, createNote } = useStore.getState();
    const text = query.trim().toLowerCase();
    const matches = Object.values(notes)
      .filter((note) => note.id !== noteId && !note.trashedAt && titleOf(note).toLowerCase().includes(text))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 8)
      .map((note) => ({
        title: titleOf(note),
        icon: <NoteIcon note={note} />,
        onItemClick: () => insert(note.id, titleOf(note)),
      }));
    if (!text) return matches;
    return [
      ...matches,
      {
        title: `New note “${query.trim()}”`,
        icon: <Plus size={16} />,
        onItemClick: () => insert(createNote({ title: query.trim() }), query.trim()),
      },
    ];
  };

  const followNoteLink = (event: MouseEvent) => {
    const link = (event.target as HTMLElement).closest?.<HTMLElement>("[data-note-link]");
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    event.stopPropagation();
    router.push(`/note/${link.dataset.noteLink}`);
  };

  return (
    <div className="note-editor" onClickCapture={followNoteLink}>
      <BlockNoteView editor={editor} theme={theme} slashMenu={false}>
        <SuggestionMenuController triggerCharacter="/" getItems={slashItems} />
        <SuggestionMenuController triggerCharacter="@" getItems={mentionItems} />
      </BlockNoteView>
    </div>
  );
}
