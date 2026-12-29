// Drives the main flows in installed Chrome against a running app.
// Usage: npm run check:ui -- [baseUrl] [screenshotDir]
// Everyone is signed in as a temporary person, removed at the end.
// ONLY="phone" runs just the checks whose name contains it.
// With OFFLINE=1 the app may run without a database, so refused API calls are not a problem.
import { chromium } from "playwright-core";
import { createStarter } from "../src/lib/starter.ts";
import { createSeed, sampleStudy } from "../tests/sample-notes.ts";

const base = process.argv[2] ?? "http://localhost:3000";
const shots = process.argv[3];
const people = process.env.OFFLINE ? null : await import("./guest.mts");
const pretend = [{ name: "echo_session", value: "offline", url: base }, { name: "echo_user", value: "offline", url: base }];
const browser = await chromium.launch({ channel: "chrome" });
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

/** The checks need more than the starter notes, so this puts the test notes in the browser before the app first reads it. */
function fill({ owner, data }) {
  const opening = indexedDB.open("personal-space", 1);
  opening.onupgradeneeded = () => {
    const state = opening.result.createObjectStore("state"); // Only a new browser gets here, so a reload keeps its changes.
    state.put({ version: 1, state: data }, "data");
    state.put({ userId: owner, notes: {}, folders: {}, threads: {} }, "synced");
    state.put({ name: "Test Person", email: null, image: null, guest: false }, "person");
  };
  opening.onsuccess = () => opening.result.close();
}

async function visit(path, { starter = false, ...options } = {}) {
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 }, ...options });
  const cookies = people ? (await people.guest(base, { starter })).cookies : pretend;
  await context.addCookies(cookies);
  const owner = cookies.find(({ name }) => name === "echo_user").value;
  if (!starter) await context.addInitScript(fill, { owner, data: { ...createSeed(), study: sampleStudy() } });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  page.problems = [];
  page.on("pageerror", (error) => page.problems.push(`page error: ${error.message}`));
  page.on("console", (message) => message.type() === "error" && !(process.env.OFFLINE && message.location().url.includes("/api/")) && page.problems.push(`console: ${message.text()}`));
  await page.goto(base + path);
  await page.locator("nav").first().waitFor({ state: "attached" });
  return page;
}
const shoot = (page, name) => shots && page.screenshot({ path: `${shots}/${name}.png` });

const checks = {
  async "a new account has the starter notes"() {
    if (!people) return visit("/"); // They come from the database.
    const page = await visit("/", { starter: true });
    const asked = [];
    page.on("request", (request) => request.url().endsWith("/api/relations") && asked.push(request.url()));
    await page.getByRole("heading", { name: "Connections you haven’t made yet" }).waitFor();
    for (const name of ["Daily Routine", "Project Echo"]) await page.locator("aside").getByRole("link", { name }).waitFor();
    await page.waitForTimeout(400);
    await shoot(page, "starter-home");
    for (const { id, title } of createStarter().notes) {
      await page.goto(`${base}/note/${id}`);
      await page.locator(".note-editor [contenteditable=true]").first().waitFor();
      assert((await page.getByRole("textbox", { name: "Title" }).inputValue()) === title, `${id} has the wrong title`);
      await shoot(page, id);
    }
    await page.goto(`${base}/relations`);
    await page.getByRole("button", { name: /^Group: Small and steady lasts/ }).waitFor();
    await page.waitForTimeout(700);
    await shoot(page, "starter-relations");
    assert(asked.length === 0, "the starter connections should not need Gemini");
    await page.goto(base);
    await page.getByRole("button", { name: "Remove sample notes" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
    await page.getByText("No notes yet. Capture a thought above to begin.").waitFor();
    const held = async () => (await (await page.request.get(`${base}/api/notes`)).json()).notes.length;
    for (let tries = 0; tries < 30 && (await held()); tries++) await page.waitForTimeout(500);
    assert((await held()) === 0, "removed notes are still in the account");
    await page.evaluate(() => new Promise((resolve) => { // As a new browser would start.
      const opening = indexedDB.open("personal-space");
      opening.onsuccess = () => {
        const change = opening.result.transaction("state", "readwrite");
        change.objectStore("state").clear();
        change.oncomplete = () => { opening.result.close(); resolve(); };
      };
    }));
    await page.reload();
    await page.getByText("No notes yet. Capture a thought above to begin.").waitFor(); // Removed means removed.
    return page;
  },
  async "write, reload, keep"() {
    const page = await visit("/");
    await page.getByRole("button", { name: "New note" }).first().click();
    await page.waitForURL(/\/note\//);
    await page.getByRole("textbox", { name: "Title" }).fill("Tides and patience");
    const editor = page.locator(".note-editor [contenteditable=true]").first();
    await editor.click();
    await page.keyboard.type("Patience is a skill, like running slow.");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await page.locator("[role=option]").first().waitFor();
    await shoot(page, "slash");
    await page.keyboard.type("callout");
    await page.getByRole("option", { name: /Callout/ }).first().click();
    await page.keyboard.type("Remember this");
    await page.keyboard.press("Enter");
    await page.keyboard.type("@running");
    await page.getByRole("option", { name: /What running/ }).first().click();
    await page.getByLabel("Tags", { exact: true }).fill("patience");
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: /^Folder:/ }).click();
    await page.getByRole("menuitemradio", { name: "Ideas", exact: true }).click();
    await page.waitForTimeout(900);
    await shoot(page, "note-new");
    await page.reload();
    await page.getByText("Patience is a skill, like running slow.").first().waitFor();
    await page.getByText("Remember this").first().waitFor();
    await page.getByText("Linked by you").first().waitFor();
    assert(await page.getByRole("button", { name: "Folder: Ideas" }).isVisible(), "folder lost");
    await page.locator("[data-note-link]").first().click();
    await page.waitForFunction(() => document.querySelector("textarea[aria-label=Title]")?.value.startsWith("What running"));
    return page;
  },
  async "bookmark and embed"() {
    const page = await visit("/note/s-tools");
    const editor = page.locator(".note-editor [contenteditable=true]").first();
    const add = async (command, name, url) => {
      await editor.click();
      await page.keyboard.press("Control+End");
      await page.keyboard.press("Enter");
      await page.keyboard.type(command);
      await page.getByRole("option", { name }).first().click();
      const input = page.locator(".note-editor input[type=url]");
      await input.fill("javascript:alert(1)");
      await input.press("Enter");
      await page.getByText("Enter a full web address").waitFor();
      await input.fill(url);
      await input.press("Enter");
    };
    await add("/bookmark", /Bookmark/, "example.com/page");
    await page.locator('a[href="https://example.com/page"]').first().waitFor();
    return page;
  },
  async "embed frame"() {
    const page = await visit("/note/s-friend");
    await page.locator(".note-editor [contenteditable=true]").first().click();
    await page.keyboard.press("Control+End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/embed");
    const first = page.locator("[role=option]").first();
    assert((await first.textContent()).startsWith("Embed"), "typing /embed should offer Embed first");
    await first.click();
    const input = page.locator(".note-editor input[type=url]");
    await input.fill("https://youtu.be/dQw4w9WgXcQ");
    await input.press("Enter");
    await page.locator('iframe[src^="https://www.youtube-nocookie.com/embed/"]').waitFor();
    page.problems = []; // The framed site's own console is not ours.
    return page;
  },
  async "search and combine"() {
    const page = await visit("/");
    await page.keyboard.press("Control+k");
    await page.getByRole("combobox", { name: "Search notes" }).fill("attention");
    await page.getByText("Matches", { exact: true }).waitFor();
    await page.keyboard.press("Shift+Enter");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Shift+Enter");
    await shoot(page, "search");
    await page.getByRole("button", { name: "Combine into one note" }).click();
    await page.getByText("Echo is writing a new note").waitFor();
    await page.waitForURL(/\/note\//, { timeout: 60_000 });
    const title = await page.getByLabel("Title").inputValue();
    assert(title && !title.includes(" + "), "a combined note needs a title of its own");
    await page.locator(".note-editor").getByText("Made from:").waitFor();
    await page.locator("[data-note-link]").nth(1).waitFor();
    await page.waitForTimeout(500);
    await shoot(page, "combined");
    return page;
  },
  async "discussion"() {
    const page = await visit("/");
    await page.getByRole("heading", { name: /^Good (morning|afternoon|evening)$/ }).waitFor();
    await page.getByRole("link", { name: "Talk to Echo" }).click();
    await page.waitForURL(/\/discussion$/);
    await page.getByRole("img", { name: /reading/ }).waitFor();
    await page.waitForTimeout(400);
    await shoot(page, "discussion-start");
    await page.getByRole("button", { name: "Start discussion" }).click();
    await page.waitForURL(/thread=/);
    await page.goto(`${base}/discussion`);
    await page.getByLabel("Message Echo").fill("Should I leave my safe job?");
    await page.keyboard.press("Enter");
    await page.getByRole("img", { name: /thinking/ }).waitFor();
    await page.waitForTimeout(400);
    await shoot(page, "discussion-thinking");
    await page.getByRole("img", { name: /thinking/ }).waitFor({ state: "detached", timeout: 60_000 });
    assert((await page.locator("main ol[aria-live] > li").count()) === 2, "there should be one question and one answer");
    assert((await page.locator('main a[href^="/note/"]').count()) > 0, "answer has no sources");
    await page.waitForTimeout(300);
    await shoot(page, "discussion");
    await page.getByLabel("Message Echo").fill("zzxqv");
    await page.keyboard.press("Enter");
    await page.getByRole("img", { name: /thinking/ }).waitFor();
    await page.getByRole("img", { name: /thinking/ }).waitFor({ state: "detached", timeout: 60_000 });
    assert((await page.locator("main ol[aria-live] > li").count()) === 4, "an unanswerable message should still get a reply");
    await page.getByRole("button", { name: "Save as note" }).click();
    await page.waitForURL(/\/note\//);
    await page.locator(".note-editor").getByText("Should I leave my safe job?").waitFor();
    return page;
  },
  async "no Gemini key"() {
    const page = await visit("/discussion");
    // Both ways to an answer, so it also works without a database.
    const refuse = (route) => route.fulfill({ status: 424, json: { error: "Echo needs a Gemini API key." } });
    await page.route("**/api/threads/*/reply", refuse);
    await page.route("**/api/echo", refuse);
    await page.getByLabel("Message Echo").fill("What do I believe about focus?");
    await page.keyboard.press("Enter");
    await page.getByText("Add a Gemini API key to use Echo").waitFor();
    await page.getByText("I need a Gemini API key to keep talking with you").waitFor();
    await page.getByRole("button", { name: "Get Echo’s answer" }).waitFor();
    await page.waitForTimeout(300);
    await shoot(page, "no-gemini-key");
    page.problems = page.problems.filter((problem) => !problem.includes("424")); // The refusal itself.
    return page;
  },
  async "relations"() {
    const page = await visit("/relations");
    await page.locator("svg g[role=button]").first().waitFor();
    await shoot(page, "relations");
    await page.getByRole("button", { name: /^Group: Showing up on bad days/ }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Combine these 2 notes" }).waitFor();
    await page.getByText("“A habit survives when it is small enough to do on a bad day”").waitFor();
    await shoot(page, "relations-group");
    const node = page.getByRole("button", { name: /^Small habits, honest ones, / });
    await node.locator("circle").last().click();
    await page.getByRole("link", { name: "Open note" }).waitFor();
    await shoot(page, "relations-selected");
    const link = page.getByRole("button", { name: "Link these notes" });
    const before = await link.count();
    assert(before > 0, "nothing found for the habits note");
    await link.first().click();
    await page.waitForFunction((n) => [...document.querySelectorAll("button")].filter((b) => b.textContent.includes("Link these notes")).length < n, before);
    return page;
  },
  async "folders, trash, samples"() {
    const page = await visit("/");
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    await page.getByLabel("Folder name").fill("Travel");
    await page.keyboard.press("Enter");
    await page.getByRole("link", { name: "Travel" }).click();
    await page.locator("main").getByRole("button", { name: "New note" }).click();
    await page.getByLabel("Title").fill("Kyoto in autumn");
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: "Move to trash" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.locator("main").getByText("Kyoto in autumn").first().waitFor();
    await page.locator("aside").getByRole("link", { name: "Journal", exact: true }).hover();
    await page.getByRole("button", { name: "Options for Journal" }).click();
    await page.getByRole("menuitem", { name: "Move to trash" }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.locator("aside").getByRole("link", { name: "Journal", exact: true }).waitFor();
    await page.goto(`${base}/note/s-walks`); // Opening a sample must not turn it into the person's own.
    await page.locator(".note-editor [contenteditable=true]").first().waitFor();
    await page.waitForTimeout(700);
    await page.goto(base);
    await page.getByRole("button", { name: "Remove sample notes" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove", exact: true }).click();
    await page.locator("aside").getByRole("link", { name: "Journal", exact: true }).waitFor({ state: "detached" });
    await page.locator("aside").getByRole("link", { name: "Travel" }).waitFor();
    assert((await page.locator("main ul li").count()) === 1, "only the person's note should remain");
    return page;
  },
  async "light and dark home"() {
    const page = await visit("/");
    await page.waitForTimeout(800);
    await shoot(page, "home");
    await page.getByRole("button", { name: "Use dark theme" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Use light theme" }).waitFor();
    await page.waitForTimeout(500);
    await shoot(page, "home-dark");
    await page.goto(`${base}/relations`);
    await page.locator("svg g[role=button]").first().waitFor();
    await shoot(page, "relations-dark");
    await page.goto(`${base}/note/s-connections`);
    await page.locator(".note-editor [contenteditable=true]").first().waitFor();
    await shoot(page, "note-dark");
    return page;
  },
  async "resize sidebar"() {
    const page = await visit("/");
    const handle = page.getByRole("separator", { name: "Resize sidebar" });
    const width = async () => (await page.locator("aside").boundingBox()).width;
    const settle = (w) => page.waitForFunction((w) => Math.abs(document.querySelector("aside").offsetWidth - w) <= 1, w);
    const drag = async (by, expected) => {
      const box = await handle.boundingBox();
      const x = box.x + box.width / 2;
      await page.mouse.move(x, 400);
      await page.mouse.down();
      await page.waitForTimeout(100);
      await page.mouse.move(x + by, 400, { steps: 8 });
      await page.waitForTimeout(50); // Well short of the 200ms ease: the edge must keep up with the pointer.
      assert(Math.abs((await width()) - expected) <= 1, `mid-drag the sidebar is ${await width()}, not ${expected}`);
      await page.mouse.up();
    };
    const usual = await width();
    await drag(110, usual + 110);
    await settle(usual + 110);
    await shoot(page, "sidebar-wide");
    await page.reload();
    await handle.waitFor();
    assert(Math.abs((await width()) - usual - 110) <= 1, "width lost on reload");
    await drag(-300, 200);
    await settle(200);
    await shoot(page, "sidebar-narrow");
    await handle.dblclick();
    await page.waitForFunction((w) => document.querySelector("aside").offsetWidth === w, usual);
    await handle.focus();
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction((w) => document.querySelector("aside").offsetWidth > w, usual);
    await page.keyboard.press("Control+\\");
    await handle.waitFor({ state: "detached" });
    await page.waitForFunction(() => document.querySelector("aside").offsetWidth === 0);
    return page;
  },
  async "phone"() {
    const page = await visit("/", { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true });
    for (const [path, name] of [["/", "home"], ["/note/s-connections", "note"], ["/discussion", "discussion"], ["/relations", "relations"]]) {
      await page.goto(base + path);
      await page.locator("main > *").first().waitFor();
      await page.waitForTimeout(700);
      await shoot(page, `phone-${name}`);
      const over = await page.evaluate(() => {
        const boxes = [...document.querySelectorAll("main, main .overflow-y-auto")];
        return Math.max(...boxes.map((box) => box.scrollWidth - box.clientWidth), document.documentElement.scrollWidth - innerWidth);
      });
      assert(over <= 0, `${path} scrolls sideways by ${over}px`);
    }
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.waitForTimeout(300);
    await shoot(page, "phone-menu");
    return page;
  },
};

// Three at a time: quick, without starving the machine or making timings unreliable.
const queue = Object.entries(checks).filter(([name]) => name.includes(process.env.ONLY ?? ""));
let failed = 0;
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, check] = next;
      try {
        const page = await check();
        assert(page.problems.length === 0, page.problems.join("\n"));
        await page.context().close();
        console.log(`pass  ${name}`);
      } catch (error) {
        failed++;
        console.log(`FAIL  ${name}\n      ${error.message.split("\n").slice(0, 8).join("\n      ")}`);
      }
    }
  }),
);
await browser.close();
await people?.removeGuests();
process.exit(failed ? 1 : 0);
