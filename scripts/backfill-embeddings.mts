/**
 * Embeds every note that has no vector, or one from another model, size or version. Safe to stop and run again.
 * Usage: npm run embeddings:backfill
 */
import { setTimeout as wait } from "node:timers/promises";
import { database } from "../src/server/db";
import { currentSpace, embedPending, queueOutdated } from "../src/server/embedding";

const TRIES = 5;
const { client, db, notes } = await database();
console.log(`Database "${db.databaseName}", target ${currentSpace()}`);
console.log(`${await queueOutdated()} notes to embed`);

let total = 0;
for (let failures = 0; ; ) {
  const { embedded, error } = await embedPending({ onBatch: (done) => console.log(`  ${total + done} embedded`) });
  total += embedded;
  if (!error) break;
  if (++failures === TRIES) {
    console.error("Giving up for now. What is left stays queued, so run this again later.");
    process.exitCode = 1;
    break;
  }
  console.log(`  Waiting ${30 * failures}s before trying again (${failures} of ${TRIES - 1})`);
  await wait(30_000 * failures);
  await queueOutdated(); // Clears the back-off, since this loop does its own.
}

const counts = await notes.aggregate<{ _id: string; count: number }>([{ $group: { _id: "$embedding.status", count: { $sum: 1 } } }]).toArray();
console.log(`Done. ${counts.map(({ _id, count }) => `${count} ${_id}`).join(", ") || "No notes stored yet"}`);
const trashed = await notes.countDocuments({ trashed: true, "embedding.status": "pending" });
if (trashed) console.log(`${trashed} of the pending notes are in the trash. They are embedded if restored.`);
await client.close();
