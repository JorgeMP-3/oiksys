// Walks a company that has a word of its own for its clients, as each of its people: it follows the links from Inicio,
// opens every page, every tab, every menu and every dialog, and lists where «cliente» is still said, in sight or to a screen
// reader. It is a process of its own because an installation is read once. `node test-support/word-walk.mjs
// agency|workshop|new-company` expects the installation, with its `clientNoun`, in OIKSYS_INSTALLATION_DIR, and prints:
// `said`, the texts with the word; `dialogs`, the titles of the ones it opened; `late`, the pages read while something was still
// loading; `odd`, the texts where something beside the word does not agree with it; and of what the company writes itself,
// «cliente azul» and «cliente.example», `own`, the texts and addresses that have it, and `changed`, where the word got into it.
// With OIKSYS_WALK_BUILT the portal is the one already built there: `other` are the texts with the word that site.json has
// now, when the portal was built with another.
import { chromium } from "playwright-core";
import { CLIENT_NOUN, builtNoun } from "../src/installation.mjs";
import { disagrees } from "./agreement.mjs";
import { tempDir } from "./tmp.mjs";

const PEOPLE = { agency: ["admin", "paid", "client", "sin"], workshop: ["admin", "carpentry", "client", "pendiente"], "new-company": ["admin", "member", "client", "pendiente"] };
// A person of the example has that name; and in «registro del cliente (DCR)» it is what ChatGPT calls itself, not somebody.
// And what the company writes: its walks call it «El Cliente Azul», at «portal.cliente.example».
const OWN = /Cliente invitado|registro del cliente, elige el automático \(DCR\)|clientes? azul|[\w.@/:-]*cliente\.example/gi;
const [company] = process.argv.slice(2), closers = [], t = { after: (fn) => closers.push(fn) }, built = process.env.OIKSYS_WALK_BUILT;

async function start() {
  if (company === "agency") { const { startExample } = await import("../deploy/example/server.mjs"); return startExample({ port: 0, signIn: true, dist: built }); }
  const { startWorkshop } = await import("../deploy/workshop/server.mjs"), { build } = await import("../src/build.mjs"), dist = built ?? await tempDir(t, "word-walk-");
  if (!built) await build(dist);
  return startWorkshop({ port: 0, dist, justInstalled: company === "new-company" });
}

const WRITTEN = /clientes? azul|cliente\.example/i;

/** Everything a page says: its title, its texts, also the ones that wait hidden, what is only read aloud and where its links go. */
const texts = () => {
  const found = [document.title], walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    if (node.nodeType === Node.TEXT_NODE) { if (!node.parentElement.closest("script, style, template, noscript")) found.push(node.data); continue; }
    for (const name of ["aria-label", "title", "placeholder", "alt", "aria-description"]) if (node.hasAttribute(name)) found.push(node.getAttribute(name));
    if (node.matches("a[href], form[action]")) found.push("→ " + (node.getAttribute("href") ?? node.getAttribute("action")));
  }
  return [...new Set(found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean))];
};
// One client is enough of all, and one of each view of a page.
const kind = (url) => url.pathname + "?" + [...url.searchParams].map(([key, value]) => (key === "ver" ? key + "=" + value : key)).sort().join("&");

async function walk(browser, origin, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
  const wait = [new URL(`/next/?rol=${role}`, origin), new URL("/next/perfil/", origin)], known = new Set(["/next/?", "/next/perfil/?"]), said = [], late = new Set(), opened = new Set();
  /** Until nothing says that it is loading. A source of an example that never answers is not waited for. */
  const settled = async (page, at) => { await page.waitForFunction(() => !document.querySelector(".ok-wait, .ok-block-wait, [aria-busy='true']"), null, { timeout: 3_000 }).catch(() => late.add(`${role} ${at}`)); await page.waitForLoadState("networkidle", { timeout: 1_000 }).catch(() => {}); };
  /** What waits behind a button: its menu, each dialog of it, and the one of the page. Nothing of what is asked there is sent. */
  async function behind(page, at, read) {
    const dialog = page.locator("dialog[open]"), items = page.locator("[role=menu]:visible [role=menuitem]");
    const openers = page.locator(":is([aria-haspopup=menu], [aria-haspopup=dialog], [data-ok-action]):visible"), deny = (route) => (route.request().method() === "GET" ? route.fallback() : route.abort());
    const look = async (name) => { const title = (await dialog.last().locator("h2").first().innerText({ timeout: 2_000 })).trim(); opened.add(title); await read(`${at} ${name}: ${title}`); };
    const shut = async () => { for (let left = 5; left && await dialog.count(); left--) await page.keyboard.press("Escape"); };
    await page.route("**/*", deny);
    for (let i = 0; i < await openers.count(); i++) {
      const own = openers.nth(i), name = ((await own.getAttribute("aria-label")) ?? await own.innerText()).trim().split(":")[0];
      // One of each: every row of a list has the same ones.
      if (known.has(name + " " + at)) continue;
      known.add(name + " " + at);
      await own.click();
      await page.locator("dialog[open], [role=menu]:visible").first().waitFor({ timeout: 2_000 }).catch(() => {});
      if (await dialog.count()) { await look(name); await shut(); continue; }
      await read(`${at} ${name}`);
      for (let k = 0, all = await items.count(); k < all; k++) {
        if (!await items.count()) await own.click();
        const item = items.nth(k), label = (await item.innerText()).trim();
        if (await item.evaluate((one) => one instanceof HTMLAnchorElement)) continue;
        await item.click();
        if (await dialog.waitFor({ timeout: 1_000 }).then(() => true, () => false)) { await look(label); await shut(); }
        if (!await own.isVisible()) break;
      }
      await page.keyboard.press("Escape");
    }
    await page.unroute("**/*", deny);
  }
  async function open(page, url) {
    const at = kind(url), read = async (where) => { for (const text of await page.evaluate(texts)) said.push({ role, where, text }); };
    await page.goto(url.href);
    await settled(page, at);
    await read(at);
    for (const tab of await page.locator('[role="tab"]:visible').all()) { await tab.click(); await settled(page, at); await read(at + " " + (await tab.innerText()).trim()); }
    // Two pages with the same view differ only in what they are of: their menus and dialogs are looked at once.
    await behind(page, at, read);
    // A link drawn inside a picture gives its address in another way, and is also in the list beside it.
    for (const href of await page.locator("a[href]").evaluateAll((all) => all.filter((one) => one instanceof HTMLAnchorElement && URL.canParse(one.href)).map((one) => one.href))) {
      const next = new URL(href);
      next.hash = "";
      if (next.origin !== origin || /^\/(auth|api|m|__)|\.\w+$/.test(next.pathname) || known.has(kind(next))) continue;
      known.add(kind(next));
      wait.push(next);
    }
  }
  // The first one alone: it signs the person in. Then three at a time, each with its own tab.
  const pages = [await context.newPage(), await context.newPage(), await context.newPage()];
  await open(pages[0], wait.shift());
  while (wait.length) await Promise.all(pages.map((page) => { const url = wait.shift(); return url && open(page, url); }));
  await context.close();
  return { pages: known.size, said, late: [...late], opened };
}

const running = await start(), browser = await chromium.launch(), asked = PEOPLE[company];
try {
  const walks = await Promise.all(asked.map((role) => walk(browser, running.address, role)));
  const all = walks.flatMap((one) => one.said), noun = built ? builtNoun(built) : CLIENT_NOUN, forms = ({ singular, plural }) => `(?:${singular}|${plural})`;
  const link = (text) => text.startsWith("→ "), word = new RegExp(`(?<!\\p{L})${forms(noun)}(?!\\p{L})`, "iu"), wrong = disagrees(noun);
  // An address is never told in our words, so the noun has no place in one.
  const changed = new RegExp(`${forms(noun)} azul|${forms(noun)}\\.example|^→ .*${forms(noun)}`, "iu"), now = new RegExp(forms(CLIENT_NOUN), "iu");
  const unique = (which) => [...new Set(all.filter(({ text }) => which(text)).map(({ text }) => text))];
  const list = (which) => { const found = new Map(); for (const { role, where, text } of all) if (which(text)) found.set(text, [...(found.get(text) ?? []), `${role} ${where}`]); return [...found].map(([text, where]) => ({ text, where: [...new Set(where)].slice(0, 4) })); };
  console.log(JSON.stringify({ pages: Object.fromEntries(asked.map((role, i) => [role, walks[i].pages])), dialogs: [...new Set(walks.flatMap((one) => [...one.opened]))],
    said: unique((text) => word.test(text) && !link(text)), own: unique((text) => WRITTEN.test(text)), late: walks.flatMap((one) => one.late),
    left: list((text) => !link(text) && /\bclientes?\b/i.test(text.replace(OWN, ""))), odd: list((text) => !link(text) && wrong(text)), changed: list((text) => changed.test(text)),
    other: CLIENT_NOUN.singular === noun.singular ? [] : list((text) => now.test(text)) }, null, process.env.PRETTY ? 1 : 0));
} finally { await browser.close(); await running.close(); for (const close of closers) await close(); }
process.exit(0);
