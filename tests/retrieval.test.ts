import assert from "node:assert/strict";
import { test } from "node:test";
import { chunk, CHUNK } from "../src/server/chunk";
import { fuse, relevant, type Candidate } from "../src/server/rank";

const found = (noteId: string, passage = noteId): Candidate => ({ noteId, title: noteId, passage, score: 0 });

test("every chunk is an exact slice, none is too long, and nothing is lost", () => {
  const paragraphs = Array.from({ length: 60 }, (_, i) => `Paragraph ${i} says something. ${"It goes on for a while. ".repeat(i % 9)}`);
  const text = paragraphs.join("\n");
  const chunks = chunk(text);
  assert.ok(chunks.length > 3);
  for (const piece of chunks) assert.ok(piece.length <= CHUNK && text.includes(piece));
  for (let i = 0; i < 60; i++) assert.ok(chunks.some((piece) => piece.includes(`Paragraph ${i} says`)), `paragraph ${i} is missing`);
});

test("text with nowhere to break still ends", () => {
  const chunks = chunk("x".repeat(10_000));
  assert.ok(chunks.length >= 6 && chunks.every((piece) => piece.length <= CHUNK));
  assert.deepEqual(chunk("  \n "), []);
  assert.deepEqual(chunk("Short."), ["Short."]);
});

test("a note found by both searches beats one found by either", () => {
  const [first] = fuse([{ source: "keyword", found: [found("a"), found("both")] }, { source: "semantic", found: [found("b"), found("both")] }]);
  assert.equal(first.noteId, "both");
  assert.deepEqual(first.sources, ["keyword", "semantic"]);
});

test("several passages of one note count once and are all kept", () => {
  const ranked = fuse([{ source: "semantic", found: [found("a", "a1"), found("a", "a2"), found("b")] }, { source: "semantic", found: [found("a", "a3")] }]);
  assert.deepEqual(ranked[0].passages, ["a1", "a2", "a3"]);
  assert.equal(ranked.length, 2);
  assert.ok(Math.abs(ranked[1].score - 1 / 62) < 1e-9);
});

test("a level field is nonsense, a note that stands out is not", () => {
  assert.equal(relevant([0.809, 0.808, 0.806, 0.804, 0.803].map((score) => ({ score }))).length, 0);
  assert.equal(relevant([0.808, 0.77, 0.765, 0.76, 0.758].map((score) => ({ score }))).length, 1);
});
