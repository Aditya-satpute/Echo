/**
 * Sign-in from start to end in installed Chrome, with a stand-in for Google (fake-google.mjs).
 * The app must run with that stand-in and a scratch database, and this must use the same database:
 *   SIGN_IN_REQUIRED=true MONGODB_DB=echo_check NODE_OPTIONS="--import ./scripts/fake-google.mjs" npx next start -p 3100
 *   MONGODB_DB=echo_check npm run check:signin -- http://localhost:3100 [screenshotDir]
 */
import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { chromium, type BrowserContext } from "playwright-core";
import { database } from "../src/server/db";
import { createStarter } from "../src/lib/starter";
import { createSeed } from "../tests/sample-notes";
import { reporter } from "./guest.mts";

const base = process.argv[2] ?? "http://localhost:3100";
const shots = process.argv[3];
const { db, users, sessions, notes, folders } = await database();
if (!/check|test|scratch/.test(db.databaseName)) throw new Error("Set MONGODB_DB to a scratch database, such as echo_check.");
await db.dropDatabase();

const browser = await chromium.launch({ channel: "chrome" });
const { report, finish } = reporter();
const person = (name: string) => ({ sub: `google-${name}`, name, email: `${name.toLowerCase()}@example.com` });

/** Does what Google would: sends the browser back with a code. */
async function comeBack(context: BrowserContext, claims: object, { to = "/", changes = {} as Record<string, string> } = {}) {
  const start = await context.request.get(`${base}/api/auth/google?${new URLSearchParams({ to })}`, { maxRedirects: 0 });
  const google = new URL(start.headers().location).searchParams;
  const code = { nonce: google.get("nonce"), challenge: google.get("code_challenge"), ...claims };
  const back = new URL(google.get("redirect_uri")!);
  back.search = new URLSearchParams({ code: Buffer.from(JSON.stringify(code)).toString("base64url"), state: google.get("state")!, ...changes }).toString();
  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(back.toString());
  return page;
}

async function open(options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...options });
  context.setDefaultTimeout(20_000);
  return context;
}
const idOf = async (name: string) => (await users.findOne({ "accounts.subject": `google-${name}` }))?._id;
const titles = async (name: string) => (await notes.find({ userId: await idOf(name) }).toArray()).map(({ title }) => title);
const until = async (good: () => Promise<boolean>) => {
  for (let tries = 0; tries < 40; tries++) {
    if (await good()) return true;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return false;
};
type Page = Awaited<ReturnType<typeof comeBack>>;
async function write(page: Page, title: string) {
  await page.getByRole("button", { name: "New note" }).first().click();
  await page.waitForURL(/\/note\//);
  await page.getByRole("textbox", { name: "Title" }).fill(title);
}
const starter = createStarter();
const own = async (name: string) => (await titles(name)).filter((title) => !starter.notes.some((note) => note.title === title));
/** A new person has the starter notes and nothing else, even after sync has had time to send. */
async function startsFresh(page: Page, name: string) {
  await page.goto(base);
  await listed(page, "Project Echo").waitFor();
  await page.waitForTimeout(3000);
  const userId = await idOf(name);
  const ids = [...(await notes.find({ userId }).toArray()), ...(await folders.find({ userId }).toArray())].map(({ id }) => id).sort();
  const expected = [...starter.notes, ...starter.folders].map(({ id }) => id).sort();
  report(ids.join() === expected.join(), `${name}, who is new, starts with the starter notes only`, ids.join());
}
const listed = (page: Page, title: string) => page.locator("aside").getByRole("link", { name: title });
async function signOut(page: Page) {
  await page.getByRole("button", { name: /^Account:/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sign out", exact: true }).click();
  await page.waitForURL(/\/signin/);
}
const shoot = (page: Page, name: string) => shots && page.screenshot({ path: `${shots}/${name}.png` });

const checks: Record<string, () => Promise<void>> = {
  async "the way in"() {
    const context = await open();
    const page = await context.newPage();
    await page.goto(`${base}/tag/work?x=1`);
    report(page.url().includes("/signin?to=%2Ftag%2Fwork%3Fx%3D1"), "a page asks for sign-in and remembers where", page.url());
    // The page streams in: at first the button leads home.
    await page.locator('a[href="/api/auth/google?to=%2Ftag%2Fwork%3Fx%3D1"]').waitFor();
    report(true, "the button carries it on");
    await page.waitForTimeout(700);
    await shoot(page, "signin");
    const bad = async (name: string, claims: object, options: object, expected: string) => {
      await comeBack(context, claims, options);
      report(page.url().includes(`notice=${expected}`), name, page.url());
    };
    await bad("a wrong state is refused", person("Mallory"), { changes: { state: "other" } }, "failed");
    await bad("a token for another attempt is refused", { ...person("Mallory"), nonce: "other" }, {}, "failed");
    await bad("a token for another app is refused", { ...person("Mallory"), aud: "other" }, {}, "failed");
    await bad("a wrong PKCE proof is refused", { ...person("Mallory"), challenge: "other" }, {}, "failed");
    await bad("cancelling says so", {}, { changes: { code: "", error: "access_denied" } }, "cancelled");
    await shoot(page, "signin-cancelled");
    report(!(await idOf("Mallory")), "none of these made an account");
    await comeBack(context, person("Dora"), { to: "//evil.example/x" });
    report(new URL(page.url()).origin === base && !page.url().includes("evil"), "it never leads to another site", page.url());
    await page.goto(`${base}/signin`);
    await page.waitForURL(`${base}/`);
    report(true, "someone signed in skips the sign-in screen");
  },

  async "one browser, two people"() {
    const context = await open();
    const page = await comeBack(context, person("Ann"), { to: "/relations" });
    await page.getByRole("button", { name: "Account: ann@example.com" }).waitFor();
    report(page.url() === `${base}/relations`, "signing in returns to the page asked for", page.url());
    await startsFresh(page, "Ann");
    await write(page, "Ann’s private note");
    report(await until(async () => (await titles("Ann")).includes("Ann’s private note")), "a note reaches the account");
    const cookies = await context.cookies();
    const old = cookies.find(({ name }) => name === "echo_session")!;
    report(old.httpOnly && !cookies.find(({ name }) => name === "echo_user")!.httpOnly, "pages can't read the session cookie");
    await page.getByRole("button", { name: /^Account:/ }).click();
    await shoot(page, "account-menu");
    await page.keyboard.press("Escape");

    const second = await context.newPage();
    await second.goto(base);
    await listed(second, "Ann’s private note").waitFor();
    await signOut(page);
    await second.waitForURL(/\/signin/);
    report(true, "signing out closes the other tab too");
    const left = await page.evaluate(() => new Promise((resolve) => {
      const opening = indexedDB.open("personal-space");
      opening.onsuccess = () => {
        const keys = opening.result.transaction("state").objectStore("state").getAllKeys();
        keys.onsuccess = () => { opening.result.close(); resolve(keys.result); };
      };
    }));
    report((left as unknown[]).length === 0, "signing out leaves no notes in the browser", JSON.stringify(left));
    const reuse = await fetch(`${base}/api/notes`, { headers: { cookie: `echo_session=${old.value}` } });
    report(reuse.status === 401, "the old session no longer works", String(reuse.status));

    await comeBack(context, person("Bob"));
    await page.getByRole("button", { name: "Account: bob@example.com" }).waitFor();
    report((await listed(page, "Ann’s private note").count()) === 0, "the next person doesn't see them");
    await startsFresh(page, "Bob");
    await write(page, "Bob’s own note");
    await until(async () => (await titles("Bob")).includes("Bob’s own note"));
    report(!(await titles("Bob")).includes("Ann’s private note"), "and they don't reach the next person's account");
    const theirs = await notes.updateOne({ userId: await idOf("Ann"), id: "starter-nutrition" }, { $set: { title: "Ann’s own meals" } });
    report(theirs.modifiedCount === 1 && (await titles("Bob")).includes("Nutrition"), "each person has a copy of their own");
    const seen = await (await context.request.get(`${base}/api/notes`)).json();
    report(seen.notes.length === starter.notes.length + 1 && !seen.notes.some(({ title }: { title: string }) => title.startsWith("Ann")), "the server gives Bob only Bob's notes", String(seen.notes.length));
    const mixed = await context.request.put(`${base}/api/notes/x1`, { data: { title: "x", content: [] }, headers: { "x-echo-user": (await idOf("Ann"))!.toHexString() } });
    report(mixed.status() === 401, "a tab still sending someone else's notes is refused", String(mixed.status()));

    // Bob's session ends while an edit hasn't been sent, and Ann signs in on the same browser.
    await context.route("**/api/notes/*", (route) => route.abort());
    await write(page, "Bob’s unsent note");
    await page.waitForTimeout(3000);
    await context.clearCookies();
    await context.unroute("**/api/notes/*");
    await comeBack(context, person("Ann"));
    await listed(page, "Ann’s private note").waitFor();
    report((await listed(page, "Bob’s").count()) === 0, "switching without signing out swaps the notes");
    await page.waitForTimeout(3000);
    report(!(await titles("Ann")).some((title) => title.startsWith("Bob")), "and mixes nothing in the database");
    await context.clearCookies();
    await comeBack(context, person("Bob"));
    await listed(page, "Bob’s unsent note").waitFor();
    report(await until(async () => (await titles("Bob")).includes("Bob’s unsent note")), "an edit that was never sent comes back with its owner");
  },

  async "a second browser"() {
    const first = await comeBack(await open(), person("Eve"));
    await first.getByRole("button", { name: "Account: eve@example.com" }).waitFor();
    await write(first, "From the laptop");
    await until(async () => (await titles("Eve")).includes("From the laptop"));
    const context = await open();
    const page = await comeBack(context, person("Eve"));
    await listed(page, "From the laptop").waitFor();
    report((await users.countDocuments({ "accounts.subject": "google-Eve" })) === 1, "the same Google account finds its notes in a second browser");
    await sessions.deleteMany({ userId: await idOf("Eve") });
    await page.goto(`${base}/trash`);
    await page.waitForURL(/\/signin\?notice=ended&to=%2Ftrash/);
    report(true, "an ended session leads back to sign-in");
    await shoot(page, "signin-ended");
  },

  async "a guest from before sign-in"() {
    const guest = async () => {
      const _id = new ObjectId();
      const token = randomBytes(32).toString("base64url");
      const now = new Date();
      await users.insertOne({ _id, kind: "guest", name: null, email: null, image: null, accounts: [], createdAt: now, lastSeenAt: now });
      for (const { id, createdAt, updatedAt, ...sample } of Object.values(createSeed().notes).slice(0, 3)) {
        await notes.insertOne({ ...sample, _id: new ObjectId(), userId: _id, id, trashedAt: null, trashed: false, syncedAt: now, createdAt: new Date(createdAt), updatedAt: new Date(updatedAt), embedding: { status: "empty", sourceHash: "", attempts: 0, retryAt: now } });
      }
      await sessions.insertOne({ _id: createHash("sha256").update(token).digest("hex"), userId: _id, createdAt: now, expiresAt: new Date(Date.now() + 1e9) });
      const context = await open();
      await context.addCookies([{ name: "echo_session", value: token, url: base }]);
      const page = await context.newPage();
      await page.goto(base);
      report(page.url().includes("notice=guest"), "a guest is asked to sign in, and told the notes stay", page.url());
      // The notes and record such a browser holds.
      await page.evaluate(({ owner, samples }) => new Promise<void>((resolve) => {
        const opening = indexedDB.open("personal-space", 1);
        opening.onupgradeneeded = () => opening.result.createObjectStore("state");
        opening.onsuccess = () => {
          const at = Date.now();
          const note = { id: `old-${owner}`, title: "Written as a guest", icon: "", folderId: null, category: null, tags: [], favorite: false, content: [], text: "", links: [], createdAt: at, updatedAt: at, trashedAt: null };
          const change = opening.result.transaction("state", "readwrite");
          change.objectStore("state").put({ version: 1, state: { notes: { ...samples.notes, [note.id]: note }, folders: samples.folders, threads: {}, study: { groups: [], read: {} } } }, "data");
          change.objectStore("state").put({ name: null, email: null, image: null, guest: true }, "person");
          change.objectStore("state").put({ userId: owner, notes: {}, folders: {}, threads: {} }, "synced");
          change.oncomplete = () => { opening.result.close(); resolve(); };
        };
      }), { owner: _id.toHexString(), samples: createSeed() });
      return { _id, context };
    };
    const one = await guest();
    const page = await comeBack(one.context, person("Gus"));
    await listed(page, "Written as a guest").waitFor();
    report(Boolean((await idOf("Gus"))?.equals(one._id)), "a guest becomes the person, keeping their id and notes");
    report(await until(async () => (await titles("Gus")).length === starter.notes.length + 1), "and the starter notes replace the samples of an older version", String(await titles("Gus")));
    const two = await guest();
    const again = await comeBack(two.context, person("Gus"));
    await listed(again, "Written as a guest").first().waitFor();
    report(await until(async () => (await titles("Gus")).filter((title) => title === "Written as a guest").length === 2), "a second guest's notes join the existing account");
    report((await own("Gus")).length === 2 && (await titles("Gus")).length === starter.notes.length + 2, "without that browser's sample notes", String(await titles("Gus")));
  },

  async "phone and dark"() {
    const page = await (await open({ viewport: { width: 390, height: 780 }, isMobile: true, colorScheme: "dark", reducedMotion: "reduce" })).newPage();
    await page.goto(`${base}/signin?notice=guest`);
    await page.waitForTimeout(500);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    report(over <= 0, "the sign-in screen fits a phone", `${over}px too wide`);
    await shoot(page, "signin-phone-dark");
  },
};

await Promise.all(Object.entries(checks).map(([name, check]) => check().catch((error) => report(false, name, String(error.message).slice(0, 600)))));
await browser.close();
await db.dropDatabase();
finish();
process.exit();
