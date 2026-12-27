/**
 * Reports on the two Atlas search indexes, and with --create makes the missing ones.
 * Usage: npm run search:indexes [-- --create]
 */
import { database } from "../src/server/db";
import { SEARCH_INDEXES } from "../src/server/search-indexes";

const create = process.argv.includes("--create");
const { client, db, notes } = await database();
console.log(`Database "${db.databaseName}", collection "notes"`);
const existing = (await notes.listSearchIndexes().toArray()) as { name: string; status: string; queryable: boolean }[];
for (const index of SEARCH_INDEXES) {
  const found = existing.find(({ name }) => name === index.name);
  if (found) console.log(`  ${index.name}: ${found.queryable ? "ready" : `not ready yet (${found.status})`}`);
  else if (create) console.log(`  ${await notes.createSearchIndex(index)}: created, usually ready within a minute`);
  else {
    console.log(`  ${index.name}: MISSING. Type "${index.type}", definition:`);
    console.log(JSON.stringify(index.definition, null, 2));
  }
}
await client.close();
