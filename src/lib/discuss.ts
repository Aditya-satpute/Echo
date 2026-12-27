import { titleOf } from "./format";
import { relatedTo, type EchoPrompt } from "./knowledge";
import { useStore } from "./store";

/** Opens a discussion with Echo's question already asked. Returns the thread id. */
export function startDiscussion(prompt: Pick<EchoPrompt, "text" | "quotes">) {
  const { createThread, addMessage } = useStore.getState();
  const id = createThread();
  addMessage(id, { from: "echo", text: prompt.text, quotes: prompt.quotes });
  return id;
}

export function startDiscussionAbout(noteId: string) {
  const { notes } = useStore.getState();
  const nearest = relatedTo(notes, noteId)[0];
  const title = titleOf(notes[noteId]);
  return startDiscussion({
    text: nearest
      ? `Let’s talk about “${title}”. It sits close to “${titleOf(nearest.note)}”. What do you think ties them together?`
      : `Let’s talk about “${title}”. What made you write it down?`,
    quotes: [],
  });
}
