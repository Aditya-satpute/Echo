import { blocksToLinks, blocksToText, callout, h, li, noteLink, p, quote, todo } from "../src/lib/blocks";
import { versionOf } from "../src/lib/relations";
import type { Folder, Note, StoredBlock, Study, Tie } from "../src/lib/types";

const DAY = 86_400_000;

/** Notes for the tests and `check:ui`. People never see these: what a new account gets is in src/lib/starter.ts. */
export function createSeed() {
  const now = Date.now();
  const folders: Record<string, Folder> = {};
  const notes: Record<string, Note> = {};

  const folder = (id: string, name: string, parentId: string | null = null) => {
    folders[id] = { id, name, parentId, createdAt: now - 60 * DAY, sample: true };
  };
  const note = (
    id: string,
    daysAgo: number,
    icon: string,
    title: string,
    folderId: string | null,
    category: string,
    tags: string[],
    content: StoredBlock[],
    favorite = false,
  ) => {
    const at = now - daysAgo * DAY;
    notes[id] = {
      id, title, icon, folderId, category, tags, content, favorite,
      text: blocksToText(content),
      links: blocksToLinks(content),
      createdAt: at - 2 * DAY,
      updatedAt: at,
      trashedAt: null,
      sample: true,
    };
  };

  folder("s-journal", "Journal");
  folder("s-ideas", "Ideas");
  folder("s-product", "Product", "s-ideas");
  folder("s-learning", "Learning");
  folder("s-books", "Books", "s-learning");
  folder("s-decisions", "Decisions");

  note("s-connections", 0.1, "🕸️", "Knowledge is mostly connections", "s-ideas", "Idea", ["knowledge", "thinking"], [
    p("The value of knowledge might depend more on its connections than its quantity."),
    p("A hundred isolated facts feel heavier than ten that explain each other. When I remember something well, it is because it is attached to something else."),
    h("What this would mean"),
    li("Collecting more is not the same as understanding more."),
    li("Revisiting an old idea next to a new one is where the insight happens."),
    li("Forgetting may be a missing connection, not a missing fact."),
    p("Close to what I wrote in ", noteLink("s-memory", "How memory actually works"), "."),
    callout("What if the best notes app is the one that helps you discover things you never knew you knew?", "🔍"),
  ], true);

  note("s-memory", 6, "🧠", "How memory actually works", "s-learning", "Learning", ["memory", "learning"], [
    p("Recall strengthens memory more than rereading does. Pulling an idea out of your head is the practice."),
    h("Spacing"),
    p("Reviewing after a gap feels harder and works better. The effort of recall is the signal that learning is happening."),
    h("Association"),
    p("New facts stick when they connect to knowledge that is already there. Isolated facts fade first."),
    todo("Try recall before opening the book again", true),
    todo("Write one connection for every new idea"),
  ]);

  note("s-walks", 2, "🚶", "I think better when I walk", "s-journal", "Journal", ["thinking", "focus"], [
    p("Third time this month that a stuck problem came loose on a walk, away from the screen."),
    p("At the desk I push. On a walk my attention goes soft and ideas that were far apart bump into each other."),
    p("Is it the walking, or is it being away from the screen?"),
  ]);

  note("s-boredom", 11, "🌫️", "In defence of boredom", "s-ideas", "Idea", ["focus", "thinking"], [
    p("I fill every quiet minute with a screen. Queue, lift, kettle."),
    p("But my attention needs slack. Ideas arrive in the quiet minutes, not while I am consuming something."),
    quote("Boredom is attention with nowhere to go yet."),
  ]);

  note("s-mornings", 1, "🌅", "Mornings without the phone", "s-journal", "Journal", ["focus", "habits"], [
    p("Four mornings in a row with the phone in another room. The first hour felt twice as long."),
    p("My attention is best before anything else has claimed it. I wrote more in that hour than all of yesterday."),
    todo("Charger out of the bedroom", true),
    todo("Same rule on weekends"),
  ]);

  note("s-habits", 18, "🔁", "Small habits, honest ones", "s-learning", "Learning", ["habits", "systems"], [
    p("A habit survives when it is small enough to do on a bad day."),
    li("Make the start easy: the running shoes by the door, the phone in another room."),
    li("Never miss twice."),
    li("Track the start, not the result."),
    p("Which habit am I keeping only because I like the idea of being that person?"),
  ]);

  note("s-running", 9, "🏃", "What running is teaching me", "s-journal", "Journal", ["habits", "patience"], [
    p("The slow runs are the ones that make me faster. I keep wanting to skip them because slow does not feel like progress."),
    p("Patience is a skill, and I practise it on bad days: shoes on, out of the door, small distance."),
  ]);

  note("s-deep-work", 25, "📘", "Deep Work: what I kept", "s-books", "Reference", ["focus", "books"], [
    p("Attention residue: switching tasks leaves part of your attention behind on the previous one."),
    li("Long blocks beat scattered hours."),
    li("Decide in advance when the screen is allowed, not when it is banned."),
    p("Shallow work is comfortable because progress is visible. Deep work looks like nothing until it is finished."),
  ]);

  note("s-systems", 32, "📗", "Thinking in Systems: feedback loops", "s-books", "Reference", ["systems", "books"], [
    p("A system’s behaviour comes from its structure, not from the events passing through it."),
    p("Delays in feedback loops make people overcorrect. You turn the tap, nothing happens, you turn it more."),
    p("Leverage is often in the connections between parts, not in the parts."),
  ]);

  note("s-feedback", 14, "🎚️", "Short feedback loops in products", "s-product", "Idea", ["product", "systems"], [
    p("The best products answer you quickly. You act, you see the result, you adjust."),
    p("Long delays in feedback make a team overcorrect: big launches, big surprises. Ship something small and listen."),
    p("Where in my own week is the feedback loop too slow to learn from?"),
  ]);

  note("s-tools", 4, "🛠️", "Tools that disappear", "s-product", "Idea", ["product", "design"], [
    p("A good tool leaves my attention on the work. A bad tool keeps asking to be looked at."),
    li("Calm by default."),
    li("Fast enough that I never wait."),
    li("Simple on the surface, deep when I need it."),
  ]);

  note("s-job", 3, "⚖️", "Stay in the job or build my own product?", "s-decisions", "Decision", ["work", "decisions"], [
    p("The safe job gives me money and people I like. My own product gives me ownership and the chance to learn faster."),
    h("What matters to me here"),
    li("I regret things I did not try more than things that failed."),
    li("I need six months of savings before I take a risk with income."),
    li("I want to work on something small that I own."),
    p("Can I test the product on evenings for three months before I decide?"),
  ], true);

  note("s-regret", 21, "🧭", "How I make hard decisions", "s-decisions", "Decision", ["decisions", "values"], [
    p("Is it reversible? If yes, decide quickly and learn. If no, sleep on it twice."),
    p("Looking back, I regret waiting more than I regret the choices that failed."),
    p("When I am tired I choose the safe option and call it wisdom."),
    li("Write down what I expect to happen, then check it later."),
    li("Ask what I would tell a friend to do."),
  ]);

  note("s-friend", 7, "☕", "Coffee with an old friend", "s-journal", "Journal", ["people", "values"], [
    p("We talked for three hours and neither of us looked at a screen."),
    p("They took the risk I keep writing about: left a safe job, started something small they own. They were tired and completely alive."),
    p("What am I waiting for, exactly?"),
  ]);

  return { folders, notes, threads: {} };
}

/** What connects the sample notes, written by hand so the checks have something to show without asking Gemini. */
export function sampleStudy(): Study {
  const tie = (a: string, b: string, why: string, one: string, two: string, strength = 1): Tie => ({ a: `s-${a}`, b: `s-${b}`, why, quotes: [one, two], strength });
  return {
    read: Object.fromEntries(Object.values(createSeed().notes).map((note) => [note.id, versionOf(note)])),
    groups: [
      {
        id: "s-attention", title: "Attention needs empty space", similarity: "Your best thinking comes when no screen claims it",
        ties: [
          tie("walks", "boredom", "Your ideas arrive in the gaps, on a walk or in a dull minute, not while you push.", "On a walk my attention goes soft", "Ideas arrive in the quiet minutes"),
          tie("mornings", "boredom", "You fill quiet minutes with a screen, yet the hour without one gave you the most.", "I wrote more in that hour than all of yesterday", "I fill every quiet minute with a screen"),
          tie("mornings", "deep-work", "Your phone-free hour works for the reason the book gives: nothing has left a residue yet.", "My attention is best before anything else has claimed it", "switching tasks leaves part of your attention behind"),
          tie("deep-work", "tools", "You judge tools and work by the same test: whether they leave your attention whole.", "switching tasks leaves part of your attention behind", "A bad tool keeps asking to be looked at", 0.67),
        ],
      },
      {
        id: "s-leap", title: "Regret over playing safe", similarity: "You fear not trying more than you fear failing",
        ties: [
          tie("job", "regret", "You already answered part of the job question: looking back, waiting hurts you more than failing.", "I regret things I did not try more than things that failed", "I regret waiting more than I regret the choices that failed"),
          tie("job", "friend", "Your friend took the exact step you are weighing, and you noticed how alive they were.", "I want to work on something small that I own", "left a safe job, started something small they own"),
          tie("regret", "friend", "You call the safe option wisdom when tired, then ask yourself what you are waiting for.", "When I am tired I choose the safe option and call it wisdom", "What am I waiting for, exactly?", 0.67),
        ],
      },
      {
        id: "s-loops", title: "Slow feedback misleads", similarity: "Late feedback makes people overcorrect",
        ties: [tie("systems", "feedback", "The rule you kept from the book is the one you apply to products: delay causes overcorrection.", "Delays in feedback loops make people overcorrect", "Long delays in feedback make a team overcorrect")],
      },
      {
        id: "s-small", title: "Showing up on bad days", similarity: "Small, easy starts are what last",
        ties: [tie("habits", "running", "Your running is your own habit rule in practice: small enough to do on a bad day.", "A habit survives when it is small enough to do on a bad day", "I practise it on bad days: shoes on, out of the door, small distance")],
      },
      {
        id: "s-links", title: "Facts stick through connections", similarity: "What is connected is remembered, what is isolated fades",
        ties: [tie("connections", "memory", "Your idea about knowledge and what you learned about recall say the same: isolated facts fade.", "Forgetting may be a missing connection, not a missing fact", "New facts stick when they connect to knowledge that is already there")],
      },
    ],
  };
}
