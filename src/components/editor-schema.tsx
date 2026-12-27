"use client";

import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs } from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { ExternalLink, Link2 } from "lucide-react";
import { useState } from "react";
import { titleOf } from "@/lib/format";
import { useStore } from "@/lib/store";
import { hostOf, parseUrl, toEmbedUrl } from "@/lib/urls";
import { NoteIcon } from "./note-row";

const CALLOUT_ICONS = ["💡", "🔍", "⚠️", "✅", "❓", "📌"];

const callout = createReactBlockSpec(
  { type: "callout", propSchema: { icon: { default: "💡" } }, content: "inline" },
  {
    render: ({ block, editor, contentRef }) => (
      <div className="flex w-full gap-2 rounded-[10px] bg-(--callout) py-3 pl-3 pr-4">
        <button
          type="button"
          contentEditable={false}
          aria-label="Change callout icon"
          className="grid size-6 shrink-0 place-items-center rounded text-[18px] leading-none hover:bg-hover"
          onClick={() => {
            const next = (CALLOUT_ICONS.indexOf(block.props.icon) + 1) % CALLOUT_ICONS.length;
            editor.updateBlock(block, { type: "callout", props: { icon: CALLOUT_ICONS[next] } });
          }}
        >
          {block.props.icon}
        </button>
        <div ref={contentRef} className="min-w-0 flex-1" />
      </div>
    ),
  },
);

function UrlForm({ label, onSubmit }: { label: string; onSubmit: (url: string) => void }) {
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  const submit = () => {
    const url = parseUrl(value);
    if (url) onSubmit(url.href);
    else setInvalid(true);
  };
  return (
    <div className="w-full rounded-[10px] bg-(--callout) p-2">
      <div className="flex gap-2">
        <input
          autoFocus
          type="url"
          aria-label={label}
          aria-invalid={invalid}
          placeholder={label}
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            setInvalid(false);
          }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") {
              event.preventDefault();
              submit();
            }
          }}
          className="h-8 min-w-0 flex-1 rounded-xs border border-[#dddddd] bg-raised px-2 text-[15px] placeholder:text-faint dark:border-line"
        />
        <button type="button" onClick={submit} className="btn btn-primary">
          Add
        </button>
      </div>
      {invalid && <p className="mt-1.5 text-xs text-danger">Enter a full web address, like https://example.com</p>}
    </div>
  );
}

function Bookmark({ url }: { url: string }) {
  const parsed = parseUrl(url);
  if (!parsed) return null;
  return (
    <a
      href={parsed.href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex w-full items-center gap-3 rounded-md border border-line px-3.5 py-3 text-[14px] no-underline! hover:bg-hover"
    >
      <Link2 size={18} className="shrink-0 text-faint" />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-ink">{hostOf(parsed)}</span>
        <span className="block truncate text-xs text-soft">{parsed.href}</span>
      </span>
      <ExternalLink size={15} className="shrink-0 text-faint" />
    </a>
  );
}

const embed = createReactBlockSpec(
  { type: "embed", propSchema: { url: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) => {
      const { url } = block.props;
      if (!url) {
        return (
          <UrlForm
            label="Paste a YouTube, Vimeo, Loom, Figma, Spotify or CodePen link"
            onSubmit={(next) => editor.updateBlock(block, { type: "embed", props: { url: next } })}
          />
        );
      }
      const frame = toEmbedUrl(url);
      // A site we can't frame still gets a useful link.
      if (!frame) return <Bookmark url={url} />;
      return (
        <iframe
          src={frame.src}
          title={`Embedded content from ${frame.provider}`}
          loading="lazy"
          allowFullScreen
          sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-forms"
          referrerPolicy="strict-origin-when-cross-origin"
          className="w-full rounded-md border border-line"
          style={frame.height ? { height: frame.height } : { aspectRatio: "16 / 9" }}
        />
      );
    },
  },
);

const bookmark = createReactBlockSpec(
  { type: "bookmark", propSchema: { url: { default: "" } }, content: "none" },
  {
    render: ({ block, editor }) =>
      block.props.url ? (
        <Bookmark url={block.props.url} />
      ) : (
        <UrlForm
          label="Paste a link"
          onSubmit={(next) => editor.updateBlock(block, { type: "bookmark", props: { url: next } })}
        />
      ),
  },
);

function NoteLinkView({ noteId, title }: { noteId: string; title: string }) {
  const note = useStore((state) => state.notes[noteId]);
  if (!note || note.trashedAt) return <span className="text-faint line-through">{title || "Untitled"}</span>;
  // The editor wrapper turns clicks on these into in-app navigation.
  return (
    <a
      href={`/note/${noteId}`}
      data-note-link={noteId}
    >
      <NoteIcon note={note} size={14} /> {titleOf(note)}
    </a>
  );
}

const noteLink = createReactInlineContentSpec(
  { type: "noteLink", propSchema: { noteId: { default: "" }, title: { default: "" } }, content: "none" },
  { render: ({ inlineContent }) => <NoteLinkView {...inlineContent.props} /> },
);

export const schema = BlockNoteSchema.create({
  blockSpecs: { ...defaultBlockSpecs, callout: callout(), embed: embed(), bookmark: bookmark() },
  inlineContentSpecs: { ...defaultInlineContentSpecs, noteLink },
});
