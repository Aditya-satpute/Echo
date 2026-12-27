/**
 * Reports on the three Atlas search indexes, and with --create makes the missing ones.
 * Usage: npm run search:indexes [-- --create]
 */
import { database } from "../src/server/db";
import { SEARCH_INDEXES } from "../src/server/search-indexes";

const create = process.argv.includes("--create");
const { client, db } = await database();
console.log(`Database "${db.databaseName}"`);
const listOn = async (name: string) =>
  (await db.collection(name).listSearchIndexes().toArray()) as { name: string; status: string; queryable: boolean }[];
for (const { collection, ...index } of SEARCH_INDEXES) {
  const found = (await listOn(collection)).find(({ name }) => name === index.name);
  if (found) console.log(`  ${index.name}: ${found.queryable ? "ready" : `not ready yet (${found.status})`}`);
  else if (create) console.log(`  ${await db.collection(collection).createSearchIndex(index)}: created, usually ready within a minute`);
  else {
    console.log(`  ${index.name}: MISSING. Collection "${collection}", type "${index.type}", definition:`);
    console.log(JSON.stringify(index.definition, null, 2));
  }
}
await client.close();
