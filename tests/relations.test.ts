import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuoted } from "../src/lib/quoted";
import { addGroups, clustersOf, membersOf, relatedTo, versionOf, webOf } from "../src/lib/relations";
import { createSeed, sampleStudy } from "../src/lib/seed";
import type { Note, Study } from "../src/lib/types";
import { checkDraft, copied } from "../src/server/insight/draft";
import { checkGroups } from "../src/server/insight/groups";

const NOTES = [
  { id: "a", title: "Job", text: "I feel invisible in meetings. The pay is 4200 a month." },
  { id: "b", title: "School", text: "At school I never raised my hand either." },
  { id: "c", title: "Soup", text: "Leek soup needs more salt." },
  { id: "d", title: "Bread", text: "Bread needs more salt than soup." },
];
const link = (a: number, b: number, quote_a: string, quote_b: string, strength = 3) => ({ a, b, quote_a, quote_b, strength, why: "You go quiet in groups." });
const group = (...connections: ReturnType<typeof link>[]) => ({ title: "Going quiet", similarity: "Silence in groups", connections });

test("a connection needs a real quote from both notes", () => {
  const good = link(1, 2, "I feel invisible in meetings", "I never raised my hand");
  assert.equal(checkGroups({ groups: [group(good)] }, NOTES).groups[0].ties.length, 1);
  for (const bad of [
    link(1, 2, "I feel invisible in meetings", "I hated school"), link(1, 9, "I feel invisible", "I never raised my hand"),
    link(1, 1, "I feel invisible", "I feel invisible"), { ...good, strength: 1 }, { ...good, why: " " },
  ]) assert.deepEqual(checkGroups({ groups: [group(bad)] }, NOTES), { groups: [], dropped: 1, split: [] });
});

test("a note is in one group, and a pair counts once", () => {
  const first = group(link(1, 2, "I feel invisible in meetings", "I never raised my hand"), link(2, 1, "I never raised my hand", "I feel invisible in meetings"));
  const { groups, dropped } = checkGroups({ groups: [first, group(link(2, 3, "I never raised my hand", "Leek soup needs more salt"))] }, NOTES);
  assert.deepEqual([groups.length, groups[0].ties.length, dropped], [1, 1, 2]);
});

test("a title only covers notes that are joined to each other", () => {
  const parts = group(link(1, 2, "I feel invisible in meetings", "I never raised my hand"), link(3, 4, "Leek soup needs more salt", "Bread needs more salt"));
  const { groups, split, dropped } = checkGroups({ groups: [parts] }, NOTES);
  assert.deepEqual([membersOf(groups[0]), split, dropped], [["a", "b"], [[1, 2], [3, 4]], 1]);
});

test("a combined note keeps only blocks with a source and no invented numbers", () => {
  const block = (kind: "heading" | "paragraph", text: string, from: number[] = []) => ({ kind, text, from });
  const { note, dropped, missing } = checkDraft({
    title: "Quiet",
    blocks: [
      block("paragraph", "I earn 4200 but nobody hears me.", [1]), block("paragraph", "I earn 9900.", [1]), block("paragraph", "No source.", []),
      block("heading", "Nothing under this"), block("heading", "School"), block("paragraph", "It started at school.", [2]), block("heading", "Trailing"),
    ],
  }, NOTES.slice(0, 3));
  assert.deepEqual(note.blocks.map(({ text }) => text), ["I earn 4200 but nobody hears me.", "School", "It started at school."]);
  assert.deepEqual([dropped, missing], [2, [3]]);
});

test("pasting is told apart from writing", () => {
  assert.equal(copied([{ kind: "paragraph", text: "I feel invisible in meetings." }], NOTES), 1);
  assert.equal(copied([{ kind: "paragraph", text: "Groups make me go quiet, and have since school." }], NOTES), 0);
});

const seed = createSeed();
const live = seed.notes as Record<string, Note>;

test("every sample connection is proven by its notes, and nothing needs reading again", () => {
  const study = sampleStudy();
  for (const { ties, title } of study.groups) for (const { a, b, quotes } of ties) {
    assert.ok(isQuoted(quotes[0], live[a].text), `${title}: ${quotes[0]}`);
    assert.ok(isQuoted(quotes[1], live[b].text), `${title}: ${quotes[1]}`);
  }
  const all = study.groups.flatMap(membersOf);
  assert.equal(new Set(all).size, all.length, "a note is in two groups");
  assert.ok(Object.values(live).every((note) => study.read[note.id] === versionOf(note)));
});

test("a connection goes when its proof is edited away or a note is trashed", () => {
  const study = sampleStudy();
  assert.ok(relatedTo(live, study, "s-habits").some(({ note }) => note.id === "s-running"));
  const edited = { ...live, "s-running": { ...live["s-running"], text: "Something else entirely." } };
  assert.equal(relatedTo(edited, study, "s-habits").length, 0);
  assert.equal(relatedTo({ ...live, "s-running": { ...live["s-running"], trashedAt: 1 } }, study, "s-habits").length, 0);
});

test("linking a note does not make it count as changed", () => {
  const note = live["s-habits"];
  assert.equal(versionOf({ ...note, text: `${note.text}\nRelated: What running is teaching me` }), versionOf(note));
});

test("groups stay apart even when the person links across them", () => {
  const study: Study = sampleStudy();
  const notes = { ...live, "s-habits": { ...live["s-habits"], links: ["s-mornings"] }, x: { ...live["s-habits"], id: "x", text: "Mine", links: ["s-running"] } };
  const { relations, groups } = webOf(notes, study);
  const clusters = clustersOf(Object.keys(notes), relations, groups);
  assert.equal(clusters.length, 5);
  assert.deepEqual(clusters.find(({ group }) => group?.id === "s-small")?.ids.sort(), ["s-habits", "s-running", "x"]);
});

test("new connections are added to what is known, which stays", () => {
  const tie = (a: string, b: string) => ({ a, b, why: "w", quotes: ["q", "q"] as [string, string], strength: 1 });
  const make = (title: string, ...ties: ReturnType<typeof tie>[]) => ({ id: title, title, similarity: "", ties });
  const known = [make("One", tie("a", "b")), make("Two", tie("c", "d"))];
  const shape = (groups: typeof known) => groups.map((group) => `${group.title}:${membersOf(group).join("")}`);
  assert.deepEqual(shape(addGroups(known, [])), ["One:ab", "Two:cd"]);
  assert.deepEqual(shape(addGroups(known, [make("One", tie("e", "f"), tie("a", "e"))])), ["One:abef", "Two:cd"]);
  assert.deepEqual(shape(addGroups(known, [make("Three", tie("e", "f"))])), ["One:ab", "Two:cd", "Three:ef"]);
  assert.deepEqual(shape(addGroups(known, [make("One", tie("e", "f"))])), ["One:ab", "Two:cd"], "an old title needs a shared note");
  assert.deepEqual(shape(addGroups(known, [make("X", tie("a", "e"), tie("e", "c"))])), ["One:abe", "Two:cd"], "two groups never merge");
  assert.equal(known[0].ties.length, 1);
});
