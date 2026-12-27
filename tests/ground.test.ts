import assert from "node:assert/strict";
import { test } from "node:test";
import type { Source } from "../src/server/echo/context";
import { isQuoted } from "../src/lib/quoted";
import { ground, NOTHING_FOUND, type Basis, type Draft } from "../src/server/echo/ground";

const at = new Date("2026-11-03");
const source = (label: string, kind: Source["kind"], text: string): [string, Source] => [label, { label, kind, parentId: `id-${label}`, title: `Title ${label}`, text, at }];
const sources = new Map([
  source("N1", "note", "Coffee after 3pm ruins my night. I don’t sleep until 2 am."),
  source("N2", "related", "Walking helps me think."),
  source("D1", "discussion", "You said: I want to move to Lisbon."),
  source("C1", "conversation", "I feel tired today."),
]);
const claim = (text: string, ...support: [string, string][]) => ({ basis: "notes" as const, text, support: support.map(([source, quote]) => ({ source, quote })) });
const say = (basis: Basis, text: string) => ({ basis, text });
const check = (parts: Draft["parts"], read = "") => ground({ parts }, sources, read);

test("a backed claim is kept and cited with the note's id and title", () => {
  const { text, quotes } = check([claim("Late coffee costs you sleep.", ["N1", "coffee after 3PM ruins my night"])]);
  assert.equal(text, "Late coffee costs you sleep. [1]");
  assert.deepEqual(quotes[0], { noteId: "id-N1", excerpt: "coffee after 3PM ruins my night", title: "Title N1" });
});

test("a claim with no quote, a made-up quote or an unknown source is removed", () => {
  const answer = check([claim("You are kind."), claim("You love tea.", ["N1", "I love green tea"]), claim("You run.", ["N7", "Walking helps me think"])]);
  assert.deepEqual([answer.dropped, answer.text, answer.quotes.length], [3, NOTHING_FOUND, 0]);
});

test("a part that doesn't say where it comes from is held to the strictest check", () => {
  assert.equal(check([{ text: "You love tea." } as Draft["parts"][number]]).dropped, 1);
});

test("a claim may not bring numbers of its own", () => {
  const quote: [string, string] = ["N1", "Coffee after 3pm ruins my night"];
  assert.equal(check([claim("You sleep 45 minutes less.", quote)]).dropped, 1);
  assert.equal(check([claim("On 2026-11-03 you blamed coffee.", quote)]).dropped, 0);
});

test("one number per source, and discussions link to the discussion", () => {
  const { text, quotes } = check([claim("A.", ["N1", "Coffee after 3pm"]), claim("B.", ["N1", "ruins my night"], ["D1", "move to Lisbon"])]);
  assert.equal(text, "A. [1]\n\nB. [1][2]");
  assert.deepEqual([quotes[1].noteId, quotes[1].threadId], ["", "id-D1"]);
});

test("words from this discussion count but need no citation", () => {
  const answer = check([claim("You feel tired.", ["C1", "I feel tired today"])]);
  assert.deepEqual([answer.text, answer.quotes.length], ["You feel tired.", 0]);
});

test("Echo can simply talk", () => {
  const answer = check([say("talk", "I’m Echo. I help you think with your own notes.")]);
  assert.deepEqual([answer.dropped, answer.quotes.length, answer.outside], [0, 0, undefined]);
});

test("facts about the app may only use numbers that were read", () => {
  assert.equal(check([say("app", "You have 14 notes.")], "Total: 14 notes").dropped, 0);
  assert.equal(check([say("app", "You have 15 notes.")], "Total: 14 notes").dropped, 1);
});

test("general knowledge is always marked", () => {
  const answer = check([say("general", "Adults need 7 to 9 hours, about 480 minutes.")]);
  assert.deepEqual([answer.dropped, answer.outside], [0, true]);
});

test("a citation beside anything but a claim is left out", () => {
  const answer = check([{ ...claim("Your notes don’t mention a dog.", ["N2", "Walking helps me think"]), basis: "talk" }]);
  assert.deepEqual([answer.text, answer.quotes.length], ["Your notes don’t mention a dog.", 0]);
});

test("only one question is asked", () => {
  const ask = (text: string) => ground({ parts: [say("talk", text)], question: "What now?" }, sources).question;
  assert.deepEqual([ask("Shall we look?"), ask("Here it is.")], [undefined, "What now?"]);
});

test("labels that slip into the text are removed", () => {
  assert.equal(check([claim("Coffee [N1, N2] hurts (N1).", ["N1", "ruins my night"])]).text, "Coffee hurts. [1]");
});

test("quotes forgive punctuation and an ellipsis, not words", () => {
  const text = "I don’t sleep until 2 am, because coffee keeps me up.";
  assert.ok(isQuoted("I don't sleep until 2 am", text));
  assert.ok(isQuoted("I don’t sleep … coffee keeps me up", text));
  assert.ok(!isQuoted("I never sleep until 2 am", text));
  assert.ok(!isQuoted("up", text));
});
