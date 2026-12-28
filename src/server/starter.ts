import "server-only";
import type { ObjectId } from "mongodb";
import { createStarter, isStarter } from "@/lib/starter";
import { database } from "./db";
import { saveFolder, saveNote } from "./notes";

/**
 * Gives an account its own copy of the starter notes. It is marked as done last, so a failure halfway is simply repeated.
 * They replace the untouched sample notes that guests of an older version still hold.
 */
export async function giveStarter(userId: ObjectId) {
  const { users, notes, folders, passages } = await database();
  const starter = createStarter();
  const old = (await notes.find({ userId, sample: true }, { projection: { id: 1 } }).toArray()).map(({ id }) => id).filter((id) => !isStarter(id));
  if (old.length) {
    await notes.deleteMany({ userId, sample: true, id: { $in: old } });
    await passages.deleteMany({ userId, kind: "note", parentId: { $in: old } });
    // The browser sends back any of these folders that still holds the person's own notes.
    await folders.deleteMany({ userId, sample: true, id: { $nin: starter.folders.map(({ id }) => id) } });
  }
  await Promise.all([
    ...starter.folders.map((folder) => saveFolder(userId, folder.id, folder)),
    ...starter.notes.map((note) => saveNote(userId, note.id, note)),
  ]);
  await users.updateOne({ _id: userId }, { $set: { starter: "given" } });
}
