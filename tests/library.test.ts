import assert from "node:assert/strict";
import { test } from "node:test";
import { describeLibrary } from "../src/lib/library";

const folders = [{ id: "a", name: "Work", parentId: null }, { id: "b", name: "Ideas", parentId: "a" }, { id: "c", name: "Empty", parentId: null }];
const note = (title: string, folderId: string | null, updatedAt: number, tags: string[] = []) => ({ title, folderId, tags, favorite: false, updatedAt });

test("lists every folder with its path and count, even an empty one", () => {
  const text = describeLibrary([note("One", "a", 1), note("Two", "b", 2, ["x"]), note("Loose", null, 3)], folders);
  assert.match(text, /^Total: 3 notes, 3 folders, 1 tag\.$/m);
  assert.match(text, /^- Work, 1 note: “One”$/m);
  assert.match(text, /^- Work \/ Ideas, 1 note: “Two”$/m);
  assert.match(text, /^- Empty, 0 notes$/m);
  assert.match(text, /^- Not in a folder, 1 note: “Loose”$/m);
});

test("a folder that is asked about is listed in full, others say how many are left out", () => {
  const notes = Array.from({ length: 20 }, (_, i) => note(`N${i}`, "a", i));
  assert.match(describeLibrary(notes, folders), /and 14 more/);
  assert.doesNotMatch(describeLibrary(notes, folders, "what is in work?").split("\n").find((line) => line.startsWith("- Work,"))!, /more/);
});

test("folders that contain each other don't hang it", () => {
  assert.ok(describeLibrary([], [{ id: "a", name: "A", parentId: "b" }, { id: "b", name: "B", parentId: "a" }]));
});
