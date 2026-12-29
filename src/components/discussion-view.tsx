"use client";

import { ArrowUp, FileText, MessageCircle, Plus, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { h, noteLink, p, quote } from "@/lib/blocks";
import { answerLast, startDiscussion } from "@/lib/discuss";
import { timeAgo, titleOf } from "@/lib/format";
import { promptOfTheDay } from "@/lib/knowledge";
import { useStore } from "@/lib/store";
import { useUi } from "@/lib/ui-store";
import type { Message, StoredBlock, Thread } from "@/lib/types";
import { EchoClip, EchoFigure } from "./echo";
import { Page } from "./page";
import { Quotes } from "./quotes";

const STARTERS = ["What decision would I make about my job?", "What do I believe about focus?", "What do I keep avoiding?"];

/** An answer kept from before comes back at once. This leaves Echo time to be seen thinking. */
const THINKING_MS = 900;

export function DiscussionView() {
  const router = useRouter();
  const params = useSearchParams();
  const { notes, study, threads, createThread, addMessage, deleteThread, createNote } = useStore();
  const keyMissing = useUi((state) => state.keyMissing);
  const [draft, setDraft] = useState(params.get("ask") ?? "");
  const [thinking, setThinking] = useState<string | null>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const thread: Thread | undefined = threads[params.get("thread") ?? ""];
  const past = useMemo(() => Object.values(threads).sort((a, b) => b.updatedAt - a.updatedAt), [threads]);
  const prompt = useMemo(() => promptOfTheDay(notes, study), [notes, study]);
  const count = thread?.messages.length ?? 0;

  useEffect(() => {
    if (count) end.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [count, thinking]);

  useEffect(() => {
    // Fetched ahead, so Echo is already moving the moment a question is sent.
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) new Image().src = "/echo-thinking.webp";
  }, []);

  const open = (id: string) => router.replace(`/discussion?thread=${id}`);

  const answer = async (id: string) => {
    setThinking(id);
    try {
      await Promise.all([answerLast(id), new Promise((resolve) => setTimeout(resolve, THINKING_MS))]);
    } finally {
      setThinking(null);
    }
  };

  const send = (value: string) => {
    const text = value.trim();
    if (!text || thinking) return;
    const id = thread?.id ?? createThread();
    addMessage(id, { from: "you", text });
    setDraft("");
    if (!thread) open(id);
    void answer(id);
  };
  // The page was closed while Echo was thinking, or Echo had to decline.
  const unanswered = thread?.messages.at(-1)?.from === "you" && thinking !== thread.id;

  const saveAsNote = () => {
    if (!thread) return;
    const content: StoredBlock[] = thread.messages.flatMap((message) =>
      message.from === "you"
        ? [h(message.text, 3)]
        : [
            ...message.text.replace(/\s*\[\d+\]/g, "").split("\n\n").map((part) => p(part)),
            ...(message.quotes ?? []).flatMap(({ noteId, excerpt }) => [
              quote(excerpt),
              ...(notes[noteId] ? [p("From ", noteLink(noteId, titleOf(notes[noteId])))] : []),
            ]),
            ...(message.question ? [p(message.question)] : []),
          ],
    );
    router.push(`/note/${createNote({ title: thread.title, icon: "💬", content, tags: ["discussion"] })}`);
  };

  return (
    <Page
      fixed
      crumbs={[
        { label: "Discussion", icon: <MessageCircle size={16} className="shrink-0 text-soft" />, href: thread ? "/discussion" : undefined },
        ...(thread ? [{ label: thread.title }] : []),
      ]}
      actions={
        thread && (
          <>
            <button onClick={saveAsNote} className="btn btn-ghost h-7! font-normal!"><FileText size={16} /> Save as note</button>
            <button aria-label="New discussion" title="New discussion" onClick={() => router.replace("/discussion")} className="btn-icon lg:hidden">
              <Plus size={18} />
            </button>
          </>
        )
      }
    >
    <div className="flex h-full">
      <section className="flex min-w-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-2xl px-5 py-8">
            {thread ? (
              <ol className="space-y-8" aria-live="polite">
                {thread.messages.map((message) => <Bubble key={message.id} message={message} />)}
                {thinking === thread.id && (
                  <li className="animate-rise"><EchoClip clip="thinking" className="w-24" /></li>
                )}
                {unanswered && keyMissing && <KeyNeeded />}
                {unanswered && (
                  <li><button className="btn btn-secondary" disabled={thinking !== null} onClick={() => void answer(thread.id)}>Get Echo’s answer</button></li>
                )}
              </ol>
            ) : (
              <div>
                <div className="flex items-center gap-5 sm:gap-8">
                  <EchoClip clip="reading" className="w-28 sm:w-40" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-pretty text-[20px] font-semibold leading-[1.4] tracking-[-0.125px] sm:text-[22px] sm:font-bold sm:leading-[1.27] sm:tracking-[-0.25px]">
                      {prompt?.invite ?? "Let’s discuss whatever is on your mind. The more you write down, the more I can bring up."}
                    </h2>
                    <button className="btn btn-primary mt-4" onClick={() => (prompt ? open(startDiscussion(prompt)) : composer.current?.focus())}>
                      Start discussion
                    </button>
                  </div>
                </div>
                {prompt && (
                  <>
                    <h3 className="mt-10 text-xs font-medium text-soft">Or ask Echo</h3>
                    <ul className="mt-1">
                      {STARTERS.map((starter) => (
                        <li key={starter}>
                          <button className="-mx-2 min-h-8 rounded-[6px] px-2 text-left hover:bg-hover" onClick={() => send(starter)}>
                            {starter}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {past.length > 0 && (
                  <div className="mt-10 lg:hidden">
                    <h3 className="text-xs font-medium text-soft">Past discussions</h3>
                    <Threads threads={past} current={undefined} open={open} remove={deleteThread} />
                  </div>
                )}
              </div>
            )}
            <div ref={end} />
          </div>
        </div>

        <div className="px-5 pb-4 pt-2">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(draft);
            }}
            className="mx-auto card flex max-w-2xl items-end gap-2 rounded-xl! p-2 shadow-soft transition-shadow duration-200 focus-within:shadow-pop"
          >
            <textarea
              ref={composer}
              rows={1}
              aria-label="Message Echo"
              placeholder={thread ? "Reply" : "Ask what you’d do, or what you think"}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send(draft);
                }
              }}
              className="max-h-48 min-h-8 flex-1 resize-none bg-transparent px-2 py-1 text-[16px] leading-6 outline-none placeholder:text-faint [field-sizing:content]"
            />
            <button aria-label="Send" disabled={!draft.trim() || thinking !== null} className="btn btn-primary w-8 rounded-full! p-0!">
              <ArrowUp size={18} />
            </button>
          </form>
          <p className="mx-auto mt-2 max-w-2xl text-center text-xs text-soft">
            Echo talks from your notes and discussions. It can misread them, so check the quotes.
          </p>
        </div>
      </section>

      <aside className="hidden w-64 shrink-0 overflow-y-auto border-l border-line p-3 lg:block">
        <button onClick={() => router.replace("/discussion")} className="btn btn-ghost w-full justify-start!">
          <Plus size={16} /> New discussion
        </button>
        <Threads threads={past} current={thread?.id} open={open} remove={(id) => {
          deleteThread(id);
          if (id === thread?.id) router.replace("/discussion");
        }} />
      </aside>
    </div>
    </Page>
  );
}

/** Shown in place of an answer. Not kept in the discussion, so the question can still be answered later. */
function KeyNeeded() {
  return (
    <li className="flex animate-rise gap-3">
      <EchoFigure size={48} alt="Echo" className="shrink-0 self-start" />
      <p className="min-w-0 flex-1 break-words pt-2 text-[16px] leading-6">
        I need a Gemini API key to keep talking with you. Get one from{" "}
        <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer" className="text-primary underline">Google AI Studio</a>,
        add it to the .env file as GEMINI_API_KEY and restart the app. Then ask me again.
      </p>
    </li>
  );
}

function Bubble({ message }: { message: Message }) {
  if (message.from === "you") {
    return <li className="ml-auto w-fit max-w-[85%] animate-rise whitespace-pre-wrap break-words rounded-xl bg-hover px-3.5 py-2 text-[16px] leading-6">{message.text}</li>;
  }
  return (
    <li className="flex animate-rise gap-3">
      <EchoFigure size={48} alt="Echo" className="shrink-0 self-start" />
      <div className="min-w-0 flex-1 space-y-4 pt-2">
        {message.text.split("\n\n").map((part, index) => (
          <p key={index} className="whitespace-pre-line break-words text-[16px] leading-6"><Cited text={part} message={message} /></p>
        ))}
        {message.quotes && message.quotes.length > 0 && <Quotes quotes={message.quotes} messageId={message.id} />}
        {message.question && <p className="text-[16px] leading-6">{message.question}</p>}
        {message.outside && <p className="text-xs text-soft">Includes general knowledge that isn’t from your notes.</p>}
      </div>
    </li>
  );
}

/** Turns [1] into a link to the first quote. */
function Cited({ text, message }: { text: string; message: Message }) {
  return text.split(/(\[\d+\])/).map((piece, index) => {
    const number = Number(/^\[(\d+)\]$/.exec(piece)?.[1]);
    const quoted = message.quotes?.[number - 1];
    if (!quoted) return piece;
    return (
      <a
        key={index}
        href={`#${message.id}-${number}`}
        aria-label={`Source ${number}: ${quoted.title || "Untitled"}`}
        className="mx-0.5 inline-grid h-4 min-w-4 place-items-center rounded-[4px] bg-hover px-1 align-[2px] text-[11px] font-medium leading-none text-soft hover:bg-press hover:text-ink"
      >
        {number}
      </a>
    );
  });
}

function Threads(props: { threads: Thread[]; current?: string; open: (id: string) => void; remove: (id: string) => void }) {
  return (
    <ul className="mt-2">
      {props.threads.map((thread) => (
        <li key={thread.id} className={`group flex items-center rounded-[6px] pr-1 hover:bg-hover ${thread.id === props.current ? "bg-hover" : ""}`}>
          <button onClick={() => props.open(thread.id)} className="min-w-0 flex-1 px-2 py-1.5 text-left">
            <span className="block truncate">{thread.title}</span>
            <span className="block text-xs text-soft">{timeAgo(thread.updatedAt)}</span>
          </button>
          <button
            aria-label={`Delete discussion ${thread.title}`}
            className="btn-icon opacity-0 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
            onClick={() =>
              useUi.getState().ask({
                title: "Delete this discussion?",
                detail: "This can’t be undone.",
                action: "Delete",
                onConfirm: () => props.remove(thread.id),
              })
            }
          >
            <Trash2 size={14} />
          </button>
        </li>
      ))}
    </ul>
  );
}
