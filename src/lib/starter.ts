import { blocksToLinks, blocksToText, callout, h, li, noteLink, p, quote, todo } from "./blocks";
import { addGroups, versionOf } from "./relations";
import type { Folder, Note, StoredBlock, Study, Tie } from "./types";

/**
 * What every new account starts with, so a first visit shows what the app is for. Each account gets its own copy once
 * (src/server/starter.ts). Changing the words here costs one new embedding per note, and `starterStudy` quotes them.
 */
const ROUTINE = "starter-daily-routine";
const PROJECT = "starter-project-echo";

const FOLDERS: [id: string, name: string][] = [
  [ROUTINE, "Daily Routine"],
  [PROJECT, "Project Echo"],
];

const TITLES = {
  "starter-nutrition": "Nutrition",
  "starter-training": "Training",
  "starter-academics": "Academics",
  "starter-ideation": "Ideation",
  "starter-architecture": "Architecture",
  "starter-rag": "Echo AI – RAG Architecture & Knowledge Retrieval",
  "starter-semantic": "Semantic Connections – Discovering Related Notes",
  "starter-week": "Weekly Exercise Plan",
  "starter-agents": "Agentic AI",
};
type Id = keyof typeof TITLES;
const to = (id: Id) => noteLink(id, TITLES[id]);

/** Newest first, which is the order Home shows them in. */
const NOTES: { id: Id; icon: string; folderId: string | null; category: string; tags: string[]; content: StoredBlock[] }[] = [
  {
    id: "starter-ideation", icon: "💡", folderId: PROJECT, category: "Idea", tags: ["echo", "ideas"],
    content: [
      p("Most notes apps store thoughts and never bring them back. Echo should help people discover what they never knew they knew."),
      h("What it should do"),
      li("Make writing instant, so a thought is never lost."),
      li("Find an old idea at the moment it becomes useful."),
      li("Answer from my own notes, and say so when they hold nothing."),
      quote("What did I already work out, and then forget?"),
      p("How it is built: ", to("starter-architecture")),
    ],
  },
  {
    id: "starter-nutrition", icon: "🥗", folderId: ROUTINE, category: "Reference", tags: ["health", "routine"],
    content: [
      p("Simple meals I can repeat beat a perfect diet I drop after a week."),
      li("Breakfast: oats, fruit and curd"),
      li("Lunch: dal, rice, vegetables and salad"),
      li("Snack: nuts or a banana, an hour before training"),
      li("Dinner: something light with protein"),
      todo("Fill the water bottle every morning"),
      todo("Prepare tomorrow’s lunch after dinner"),
    ],
  },
  {
    id: "starter-training", icon: "🏋️", folderId: ROUTINE, category: "Reference", tags: ["health", "exercise", "routine"],
    content: [
      p("Showing up matters more than a hard session. On a bad day, ten minutes still counts."),
      h("Every session"),
      li("Warm up for five minutes"),
      li("Do the main exercises slowly and with good form"),
      li("Stretch, then write down what I did"),
      callout("Add a little weight or one more repetition only when the last session felt easy.", "📈"),
      p("The days are in ", to("starter-week")),
    ],
  },
  {
    id: "starter-academics", icon: "📚", folderId: ROUTINE, category: "Learning", tags: ["study", "routine"],
    content: [
      p("Two focused blocks of 45 minutes work better than a whole distracted evening."),
      li("Before class: skim the topic and write one question"),
      li("After class: explain the idea in my own words, without looking"),
      li("Sunday: go over the week and mark what is still unclear"),
      p("A short review every day makes exam week calm."),
      todo("List the topics for the next test"),
    ],
  },
  {
    id: "starter-architecture", icon: "🏗️", folderId: PROJECT, category: "Reference", tags: ["echo", "architecture"],
    content: [
      p("Notes are edited in the browser, so writing stays instant and works offline. The server keeps a copy of each person’s notes, apart from everyone else’s."),
      h("The path of a note"),
      li("Saved in the browser as I type"),
      li("Sent to the database a moment later"),
      li("Turned into a vector, a list of numbers that stands for its meaning"),
      p("That vector is what these two build on: ", to("starter-rag"), " and ", to("starter-semantic")),
    ],
  },
  {
    id: "starter-rag", icon: "🔎", folderId: PROJECT, category: "Reference", tags: ["echo", "ai", "rag"],
    content: [
      p("RAG means retrieval-augmented generation: first find the right notes, then let the model answer from them."),
      h("How Echo answers a question"),
      li("Search the notes by words and by meaning, and merge the two lists"),
      li("Give the model only the passages that fit the question"),
      li("Check every quote against the note it came from"),
      callout("An answer without a source is only a guess, so Echo shows the quote behind each point.", "📌"),
      p("Try it: open Discussion and ask “How does Echo find an answer?”"),
    ],
  },
  {
    id: "starter-semantic", icon: "🕸️", folderId: PROJECT, category: "Reference", tags: ["echo", "ai", "connections"],
    content: [
      p("Two notes can be about the same thing without sharing a single word."),
      p("Echo compares what notes mean. It connects two of them only when it can give a reason and quote a line from both."),
      h("Why it helps"),
      li("An old idea turns up next to a new one"),
      li("Patterns show that I didn’t notice while writing"),
      p("Try it: open Relations to see how these notes are connected, and type @ in a note to link one yourself."),
    ],
  },
  {
    id: "starter-week", icon: "🗓️", folderId: null, category: "Reference", tags: ["exercise", "plan"],
    content: [
      todo("Monday: upper body, push-ups and rows"),
      todo("Tuesday: 30 minutes of easy running"),
      todo("Wednesday: legs, squats and lunges"),
      todo("Thursday: rest, or a walk"),
      todo("Friday: full body and core"),
      todo("Saturday: a sport or a long bike ride"),
      todo("Sunday: rest and stretch"),
      p("If I miss a day I carry on with the next one. A plan I can keep is better than a plan that looks impressive."),
    ],
  },
  {
    id: "starter-agents", icon: "🤖", folderId: null, category: "Learning", tags: ["ai", "agents"],
    content: [
      p("A chatbot answers. An agent works towards a goal: it plans a step, uses a tool, looks at the result and decides what to do next."),
      h("What an agent needs"),
      li("A clear goal, and a way to know it is done"),
      li("Tools, such as search, code or a calendar"),
      li("Memory of what it has already tried"),
      li("Limits, and a person who approves the risky steps"),
      p("An agent should look things up before it acts, not rely on what the model remembers."),
      p("Question: which of my weekly tasks could I trust to an agent?"),
    ],
  },
];

export const isStarter = (id: string) => id in TITLES || FOLDERS.some(([folder]) => folder === id);

/** A fresh copy. `sample` lets the person remove all of it at once, until they edit a note and make it their own. */
export function createStarter(now = Date.now()): { folders: Folder[]; notes: Note[] } {
  return {
    folders: FOLDERS.map(([id, name], index) => ({ id, name, parentId: null, createdAt: now + index, sample: true })),
    notes: NOTES.map((note, index) => ({
      ...note,
      title: TITLES[note.id],
      favorite: false,
      text: blocksToText(note.content),
      links: blocksToLinks(note.content),
      createdAt: now - index * 1000,
      updatedAt: now - index * 1000,
      trashedAt: null,
      sample: true,
    })),
  };
}

/** What connects the starter notes, written by hand so that nobody's first look at Relations has to ask Gemini. */
export function starterStudy(): Study {
  const tie = (a: Id, b: Id, why: string, one: string, two: string, strength = 1): Tie => ({ a, b, why, quotes: [one, two], strength });
  return {
    read: Object.fromEntries(createStarter().notes.map((note) => [note.id, versionOf(note)])),
    groups: [
      {
        id: "starter-steady", title: "Small and steady lasts", similarity: "What you can repeat beats what looks perfect",
        ties: [
          tie("starter-training", "starter-week", "Both choose turning up again over doing something impressive once.", "Showing up matters more than a hard session", "A plan I can keep is better than a plan that looks impressive"),
          tie("starter-nutrition", "starter-week", "Food and exercise follow one rule here: pick what you can keep doing.", "Simple meals I can repeat beat a perfect diet I drop after a week", "A plan I can keep is better than a plan that looks impressive"),
          tie("starter-training", "starter-academics", "Short, regular effort carries both your training and your studies.", "On a bad day, ten minutes still counts", "A short review every day makes exam week calm"),
        ],
      },
      {
        id: "starter-look-first", title: "Look it up before you answer", similarity: "Good answers start from what is already written down",
        ties: [
          tie("starter-rag", "starter-agents", "Echo and a good agent share a habit: find the facts first, then respond.", "first find the right notes, then let the model answer from them", "An agent should look things up before it acts"),
          tie("starter-ideation", "starter-semantic", "The first idea was to bring old thoughts back, and connecting by meaning is how it happens.", "Find an old idea at the moment it becomes useful", "An old idea turns up next to a new one"),
          tie("starter-ideation", "starter-rag", "The wish for answers from your own notes became the rule that every point needs a source.", "Answer from my own notes, and say so when they hold nothing", "An answer without a source is only a guess"),
        ],
      },
    ],
  };
}

/** Adds what is known about the starter notes, for a browser that has just received them. */
export function withStarter(study: Study, notes: Record<string, Note>): Study {
  const starter = starterStudy();
  if (!Object.keys(starter.read).some((id) => notes[id] && !study.read[id])) return study;
  return { groups: addGroups(study.groups, starter.groups), read: { ...starter.read, ...study.read } };
}
