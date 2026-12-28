import assert from "node:assert/strict";
import { test } from "node:test";
import { isQuoted } from "../src/lib/quoted";
import { membersOf, versionOf, webOf } from "../src/lib/relations";
import { createStarter, isStarter, starterStudy, withStarter } from "../src/lib/starter";
import { CHUNK } from "../src/server/chunk";

const { notes, folders } = createStarter();
const live = Object.fromEntries(notes.map((note) => [note.id, note]));

test("every starter connection is proven, and Gemini has nothing left to read", () => {
  const study = starterStudy();
  const ties = study.groups.flatMap((group) => group.ties);
  for (const { a, b, quotes } of ties) {
    assert.ok(isQuoted(quotes[0], live[a].text), quotes[0]);
    assert.ok(isQuoted(quotes[1], live[b].text), quotes[1]);
  }
  const all = study.groups.flatMap(membersOf);
  assert.equal(new Set(all).size, all.length, "a note is in two groups");
  assert.ok(notes.every((note) => study.read[note.id] === versionOf(note)));
  assert.equal(webOf(live, study).groups.length, study.groups.length);
});

test("starter notes are short, filed and linked to each other only", () => {
  for (const note of notes) {
    assert.ok(note.text.length < CHUNK, `${note.title} would need passages, which are embedded for every account`);
    assert.ok(!note.folderId || folders.some(({ id }) => id === note.folderId), note.title);
    assert.ok(note.links.every((id) => live[id]), note.title);
    assert.ok(isStarter(note.id) && note.sample);
  }
  assert.ok(!isStarter("s-habits"));
});

test("a study is only added to where starter notes have not been read", () => {
  const empty = { groups: [], read: {} };
  assert.equal(withStarter(empty, {}), empty);
  const study = withStarter(empty, live);
  assert.equal(study.groups.length, 2);
  assert.equal(withStarter(study, live), study);
});
