"use client";

import { ArrowRight, ArrowUp, Clock, Home, Waypoints } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { p } from "@/lib/blocks";
import { greeting, timeAgo, titleOf } from "@/lib/format";
import { promptOfTheDay } from "@/lib/knowledge";
import { webOf } from "@/lib/relations";
import { useStore } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import { EchoClip } from "./echo";
import { NoteIcon } from "./note-row";
import { Page } from "./page";

const heading = "mb-3 flex items-center gap-2 text-xs font-medium text-soft";

export function HomeView() {
  const router = useRouter();
  const { notes, study, folders, createNote, clearSamples } = useStore();
  const [thought, setThought] = useState("");

  const { recent, prompt, pairs, samples } = useMemo(() => {
    const all = Object.values(notes);
    return {
      recent: all.filter((note) => !note.trashedAt).sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 6),
      prompt: promptOfTheDay(notes, study),
      pairs: webOf(notes, study).relations.filter(({ kind }) => kind === "found").slice(0, 3),
      samples: all.filter((note) => note.sample).length,
    };
  }, [notes, study]);

  const capture = (event: FormEvent) => {
    event.preventDefault();
    const text = thought.trim();
    if (!text) return;
    const first = text.split(/(?<=[.!?])\s|\n/)[0];
    const id = createNote({ title: first.length > 70 ? `${first.slice(0, 67)}…` : first, content: text.split("\n").map((line) => p(line)) });
    setThought("");
    useUi.getState().notify("Thought saved");
    router.push(`/note/${id}`);
  };

  return (
    <Page crumbs={[{ label: "Home", icon: <Home size={16} className="text-soft" /> }]} className="bg-side">
      <div className="mx-auto max-w-[860px] px-5 pb-24 pt-6 md:px-12 md:pt-10">
        <section aria-label="Echo" className="flex items-center gap-5 sm:gap-8">
          <EchoClip clip="hello" className="w-28 sm:w-44" />
          <div className="min-w-0 flex-1">
            <h1 className="text-[26px] font-bold leading-[1.23] tracking-[-0.625px]">{greeting()}</h1>
            <p className="mt-1.5 text-pretty text-[16px] leading-normal text-soft">
              {prompt?.short ?? "What’s on your mind today?"}
            </p>
            <Link href="/discussion" className="btn btn-primary mt-4">Talk to Echo</Link>
          </div>
        </section>

        <form onSubmit={capture} className="card mt-6 flex items-end gap-2 p-2 transition-shadow duration-200 focus-within:shadow-soft">
          <textarea
            rows={1}
            aria-label="Capture a thought"
            placeholder="Capture a thought"
            value={thought}
            onChange={(event) => setThought(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) capture(event);
            }}
            className="max-h-60 min-h-8 flex-1 resize-none bg-transparent px-2 py-1 text-[16px] leading-6 outline-none placeholder:text-faint [field-sizing:content]"
          />
          <button aria-label="Save" disabled={!thought.trim()} className="btn btn-primary w-8 rounded-full! p-0!">
            <ArrowUp size={18} />
          </button>
        </form>

        <section className="mt-10">
          <h2 className={heading}><Clock size={14} /> Recent notes</h2>
          {recent.length === 0 ? (
            <p className="text-soft">No notes yet. Capture a thought above to begin.</p>
          ) : (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {recent.map((note) => (
                <li key={note.id} className="flex min-w-0">
                  <Link href={`/note/${note.id}`} className="card flex min-h-36 w-full flex-col overflow-hidden hover:bg-press">
                    <span aria-hidden className="block h-11 shrink-0 bg-hover" />
                    <span className="-mt-3.5 block px-4 text-ink"><NoteIcon note={note} size={26} /></span>
                    <span className="mt-2 line-clamp-2 px-4 font-medium">{titleOf(note)}</span>
                    <span className="mt-auto truncate px-4 pb-3 pt-2 text-xs text-soft">
                      {[note.folderId && folders[note.folderId]?.name, timeAgo(note.updatedAt)].filter(Boolean).join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {pairs.length > 0 && (
          <section className="mt-10">
            <div className="flex items-start justify-between">
              <h2 className={heading}><Waypoints size={14} /> Connections you haven’t made yet</h2>
              <Link href="/relations" className="inline-link flex items-center gap-1 text-xs">See the web <ArrowRight size={13} /></Link>
            </div>
            <ul className="card divide-y divide-line">
              {pairs.map(({ a, b, why }) => (
                <li key={a + b} className="px-4 py-3">
                  <p>
                    <Link href={`/note/${a}`} className="font-medium hover:underline">{titleOf(notes[a])}</Link>
                    <span className="text-soft"> and </span>
                    <Link href={`/note/${b}`} className="font-medium hover:underline">{titleOf(notes[b])}</Link>
                  </p>
                  <p className="mt-0.5 text-xs text-soft">{why}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {samples > 0 && (
          <p className="mt-10 text-soft">
            You’re looking at sample notes, here to show how things connect.{" "}
            <button
              className="inline-link"
              onClick={() =>
                useUi.getState().ask({
                  title: `Remove ${samples} sample notes?`,
                  detail: "Notes you wrote or edited stay.",
                  action: "Remove",
                  onConfirm: clearSamples,
                })
              }
            >
              Remove sample notes
            </button>
          </p>
        )}
      </div>
    </Page>
  );
}
