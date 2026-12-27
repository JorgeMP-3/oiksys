// Walks a company that has a word of its own for its clients, as each of its people: it follows the links from Inicio,
// opens every page and every tab, and lists where «cliente» is still said, in sight or to a screen reader. It is a
// process of its own because an installation is read once. `node test-support/word-walk.mjs agency|workshop|new-company`
// prints { pages, said, late, left, odd } (`said`: the texts with the word; `late`: the pages read while something was still
// loading; `odd`: a masculine word beside a feminine noun) and expects the installation, with its `clientNoun`, in OIKSYS_INSTALLATION_DIR.
import { chromium } from "playwright-core";
import { CLIENT_NOUN } from "../src/installation.mjs";
import { tempDir } from "./tmp.mjs";

const PEOPLE = { agency: ["admin", "paid", "client", "sin"], workshop: ["admin", "carpentry", "client", "pendiente"], "new-company": ["admin", "member", "client", "pendiente"] };
// A person of the example has that name; and in «registro del cliente (DCR)» it is what ChatGPT calls itself, not somebody.
const OWN = /Cliente invitado|registro del cliente, elige el automático \(DCR\)/g;
const [company] = process.argv.slice(2), closers = [], t = { after: (fn) => closers.push(fn) };

async function start() {
  if (company === "agency") { const { startExample } = await import("../deploy/example/server.mjs"); return startExample({ port: 0, signIn: true }); }
  const { startWorkshop } = await import("../deploy/workshop/server.mjs"), { build } = await import("../src/build.mjs"), dist = await tempDir(t, "word-walk-");
  await build(dist);
  return startWorkshop({ port: 0, dist, justInstalled: company === "new-company" });
}

/** Everything a page says: its title, its texts, also the ones that wait hidden, and what is only read aloud. */
const texts = () => {
  const found = [document.title], walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    if (node.nodeType === Node.TEXT_NODE) { if (!node.parentElement.closest("script, style, template, noscript")) found.push(node.data); continue; }
    for (const name of ["aria-label", "title", "placeholder", "alt", "aria-description"]) if (node.hasAttribute(name)) found.push(node.getAttribute(name));
  }
  return [...new Set(found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean))];
};
// One client is enough of all, and one of each view of a page.
const kind = (url) => url.pathname + "?" + [...url.searchParams].map(([key, value]) => (key === "ver" ? key + "=" + value : key)).sort().join("&");

async function walk(browser, origin, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" });
  const wait = [new URL(`/next/?rol=${role}`, origin), new URL("/next/perfil/", origin)], known = new Set(["/next/?", "/next/perfil/?"]), said = [], late = new Set();
  /** Until nothing says that it is loading. A source of an example that never answers is not waited for. */
  const settled = async (page, at) => { await page.waitForFunction(() => !document.querySelector(".ok-wait, .ok-block-wait, [aria-busy='true']"), null, { timeout: 3_000 }).catch(() => late.add(`${role} ${at}`)); await page.waitForLoadState("networkidle", { timeout: 1_000 }).catch(() => {}); };
  async function open(page, url) {
    const at = kind(url), read = async (where) => { for (const text of await page.evaluate(texts)) said.push({ role, where, text }); };
    await page.goto(url.href);
    await settled(page, at);
    await read(at);
    for (const tab of await page.locator('[role="tab"]:visible').all()) { await tab.click(); await settled(page, at); await read(at + " " + (await tab.innerText()).trim()); }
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
  return { pages: known.size, said, late: [...late] };
}

const running = await start(), browser = await chromium.launch(), asked = PEOPLE[company];
try {
  const walks = await Promise.all(asked.map((role) => walk(browser, running.address, role)));
  const all = walks.flatMap((one) => one.said), noun = `(?:${CLIENT_NOUN.singular}|${CLIENT_NOUN.plural})\\b`, word = new RegExp("\\b" + noun, "i");
  const masculine = new RegExp(`(?<!\\p{L})(?:el|del|al|los|un|unos|algún|ningún|algunos|este|estos|ese|esos|otro|otros|nuevo|nuevos|primer|muchos|cuántos|varios) ${noun}|\\b${noun} \\p{L}+(?:ad|id|iv|uev)os?(?!\\p{L})`, "iu");
  const list = (wrong) => { const found = new Map(); for (const { role, where, text } of all) if (wrong(text)) found.set(text, [...(found.get(text) ?? []), `${role} ${where}`]); return [...found].map(([text, where]) => ({ text, where: [...new Set(where)].slice(0, 4) })); };
  console.log(JSON.stringify({ pages: Object.fromEntries(asked.map((role, i) => [role, walks[i].pages])), said: [...new Set(all.filter(({ text }) => word.test(text)).map(({ text }) => text))], late: walks.flatMap((one) => one.late),
    left: list((text) => /\bclientes?\b/i.test(text.replace(OWN, ""))), odd: CLIENT_NOUN.gender === "f" ? list((text) => masculine.test(text)) : [] }, null, process.env.PRETTY ? 1 : 0));
} finally { await browser.close(); await running.close(); for (const close of closers) await close(); }
process.exit(0);
