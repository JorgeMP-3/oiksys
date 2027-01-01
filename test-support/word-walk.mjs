// Walks a company that has a word of its own for its clients, as each of its people: it follows the links from Inicio,
// opens every page, every tab, every menu and every dialog, and lists where «cliente» is still said, in sight or to a screen
// reader. It is a process of its own because an installation is read once. `node test-support/word-walk.mjs
// agency|workshop|new-company` expects the installation, with its `clientNoun`, in OIKSYS_INSTALLATION_DIR, and prints:
// `said`, the texts with the word; `dialogs`, the titles of the ones it opened; `late`, the pages read while something was still
// loading; `odd`, the texts where something beside the word does not agree with it; `alone`, for a feminine word, the ones with a
// masculine that names something else, or should; `narrow`, what does not fit with the longest word, on a computer and on a phone, where
// the pages are opened with the engine of the iPhone too if it is installed (`engines`); and of what the company writes itself,
// «cliente azul» and «cliente.example», `own`, the texts and addresses that have it, and `changed`, where the word got into it.
// With OIKSYS_WALK_BUILT the portal is the one already built there: `other` are the texts that still have the word it was built
// with, when site.json has another now.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { chromium, webkit } from "playwright-core";
import W from "../public/_frame/v1/es-company.js";
import { nounOf } from "../public/_frame/v1/company-model.js";
import { CLIENT_NOUN, builtNoun } from "../src/installation.mjs";
import { disagrees, knownOnPage, standsAlone } from "./agreement.mjs";
import { tempDir } from "./tmp.mjs";
import { apiOf } from "./work-browser.mjs";

const PEOPLE = { agency: ["admin", "paid", "client", "sin"], workshop: ["admin", "carpentry", "client", "pendiente"], "new-company": ["admin", "member", "client", "pendiente"] };
// A person of the example has that name; and in «registro del cliente (DCR)» it is what ChatGPT calls itself, not somebody.
// And what the company writes: its walks call it «El Cliente Azul», at «portal.cliente.example».
const OWN = /Cliente invitado|registro del cliente, elige el automático \(DCR\)|clientes?[ -]azul|[\w.@/:-]*cliente\.example/gi;
// Who makes a tool writes its texts too: the one of `example/` is in the menu of the agency where it has been built (`pnpm start`).
const TOOL = JSON.parse(await readFile(new URL("../example/oiksys-modulo.json", import.meta.url), "utf8")).descripcion.replace(/\.$/, "");
const [company] = process.argv.slice(2), closers = [], t = { after: (fn) => closers.push(fn) }, built = process.env.OIKSYS_WALK_BUILT;

async function start() {
  if (company === "agency") { const { startExample } = await import("../deploy/example/server.mjs"); return startExample({ port: 0, signIn: true, dist: built }); }
  const { startWorkshop } = await import("../deploy/workshop/server.mjs"), { build } = await import("../src/build.mjs"), dist = built ?? await tempDir(t, "word-walk-");
  if (!built) await build(dist);
  if (company !== "new-company") return startWorkshop({ port: 0, dist });
  // This one has Citas too, whose page is another program with texts of its own.
  const { withAppointments } = await import("./company-with-appointments.mjs");
  return (await withAppointments((options) => startWorkshop({ port: 0, dist, ...options, justInstalled: true })))();
}
/** The owner lets everybody of the team open Citas. Nobody is registered yet: that is what its page says. */
async function openAppointments(browser, origin) {
  const context = await browser.newContext(people), page = await context.newPage(), { firstDay } = await import("./company-with-appointments.mjs");
  await page.goto(enter("admin", origin).href);
  await (await firstDay(apiOf(page))).put(["admin", "member"].flatMap((role) => ["clientes", "appointments"].map((app) => ({ kind: "rol", role, app, action: "leer", clients: "*" }))));
  await context.close();
}

const BUSY = ".ok-wait, .ok-block-wait, [aria-busy='true']", WRITTEN = /clientes? azul|cliente\.example/i;

/** Everything a page says: its title, its texts, also the ones that wait hidden, what is only read aloud and where its links go. */
const texts = () => {
  const found = [document.title], walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let node; (node = walk.nextNode());) {
    if (node.nodeType === Node.TEXT_NODE) {
      const own = node.parentElement, field = own.closest("select");
      // Empresa offers the names as buttons now. Keep the question with each option, just like a select.
      if (own.matches(".co-choices:not([role]) > button")) {
        found.push(`${own.closest("fieldset").querySelector("legend").textContent}: ${node.data}`);
        continue;
      }
      // What can be chosen is read with the name of its field: «Obra: Todas». Inside what is folded, `innerText` is empty.
      if (!own.closest("script, style, template, noscript")) found.push(field ? `${(field.labels?.[0]?.innerText || field.labels?.[0]?.firstElementChild?.textContent || field.getAttribute("aria-label") || "").split("\n")[0]}: ${node.data}` : node.data);
      continue;
    }
    for (const name of ["aria-label", "title", "placeholder", "alt", "aria-description"]) if (node.hasAttribute(name)) found.push(node.getAttribute(name));
    if (node.matches("a[href], form[action]")) found.push("→ " + (node.getAttribute("href") ?? node.getAttribute("action")));
  }
  return [...new Set(found.map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean))];
};
// The longest a company can have, in the plural: 40 letters. The word of this one is changed for it in what the page shows.
const LONG = "establecimientos hosteleros certificados";
/** What goes out of the side with it, and where it is cut without showing that it goes on. The page is left as it was. */
const tight = ([forms, long]) => {
  const root = document.documentElement, walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), word = new RegExp(`(?<!\\p{L})(${forms})(?!\\p{L})`, "giu"), own = [], wrong = [];
  for (let node; (node = walk.nextNode());) if (!node.parentElement.closest("script, style, template") && node.data.search(word) >= 0) own.push([node, node.data]);
  for (const [node, text] of own) node.data = text.replace(word, (found) => (found[0] === found[0].toUpperCase() ? long[0].toUpperCase() + long.slice(1) : long));
  if (root.scrollWidth > root.clientWidth) wrong.push(`${root.scrollWidth - root.clientWidth} px to the side`);
  for (const [{ parentElement: one }] of own) {
    // A table and what is chosen in a row are moved with the finger: they are not cut.
    if (one.closest("table, [role=tablist], .ok-views, .ok-seg, select") || !one.checkVisibility()) continue;
    const { right } = one.getBoundingClientRect();
    for (let box = one; box && box !== document.body; box = box.parentElement) {
      const { overflowX, textOverflow, webkitLineClamp, display, paddingRight } = getComputedStyle(box);
      // What is only read aloud is in a box of one pixel.
      if (["contents", "inline"].includes(display) || overflowX === "visible" || Math.min(box.clientWidth, box.clientHeight) < 2) continue;
      // By itself, or by what is around it. What only goes into its own padding is seen.
      if (box === one ? box.scrollWidth - parseFloat(paddingRight) <= box.clientWidth + 1 : right <= box.getBoundingClientRect().right + 1) continue;
      if (textOverflow !== "ellipsis" || webkitLineClamp !== "none") wrong.push(`${box.className || box.localName} cuts «${one.innerText.slice(0, 60)}»`);
      break;
    }
  }
  for (const [node, text] of own) node.data = text;
  return [...new Set(wrong)];
};
// One client is enough of all, and one of each view of a page.
const kind = (url) => url.pathname + "?" + [...url.searchParams].map(([key, value]) => (key === "ver" ? key + "=" + value : key)).sort().join("&");

const people = { locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" }, enter = (role, origin) => new URL(`/next/?rol=${role}`, origin);
/** Until nothing says that it is loading. A source of an example that never answers is not waited for: `late` is told. */
async function settle(page, late) {
  const quiet = () => page.waitForLoadState("networkidle", { timeout: 8_000 }).catch(late);
  await quiet();
  if (await page.locator(BUSY).count() === 0) return;
  await page.waitForFunction((busy) => !document.querySelector(busy), BUSY, { timeout: 3_000 }).catch(late);
  await quiet();
}
const tabs = (page) => page.locator('[role="tab"]:visible').all();
// The first one alone: it signs the person in. Then three at a time, each with its own tab.
async function three(context, wait, open) {
  const pages = [await context.newPage(), await context.newPage(), await context.newPage()];
  await open(pages[0], wait.shift());
  while (wait.length) await Promise.all(pages.map((page) => { const url = wait.shift(); return url && open(page, url); }));
  await context.close();
}

async function walk(browser, origin, role) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...people });
  // `worded`: the pages that say the word themselves, and not only in the menu.
  const wait = [enter(role, origin), new URL("/next/perfil/", origin)], known = new Set(["/next/?", "/next/perfil/?"]), said = [], narrow = [], late = new Set(), opened = new Set(), worded = new Set();
  const settled = (page, at) => settle(page, () => late.add(`${role} ${at}`));
  /** With the longest word, on a computer and on a phone. */
  const fits = async (page, where) => {
    for (const [width, height] of [[390, 844], [1440, 900]]) {
      await page.setViewportSize({ width, height });
      if (width === 1440 || await page.waitForFunction(() => innerWidth === 390, null, { timeout: 20_000 })) for (const what of await page.evaluate(tight, [`${noun.plural}|${noun.singular}`, LONG])) narrow.push({ role, where: `${where} at ${width}`, text: what });
    }
  };
  /** What waits behind a button: its menu, each dialog of it, and the one of the page. Nothing of what is asked there is sent. */
  async function behind(page, at, read) {
    const dialog = page.locator("dialog[open]"), items = page.locator("[role=menu]:visible [role=menuitem]");
    const openers = page.locator(":is([aria-haspopup=menu], [aria-haspopup=dialog], [data-ok-action]):visible"), deny = (route) => (route.request().method() === "GET" ? route.fallback() : route.abort());
    const look = async (name) => { const title = (await dialog.last().locator("h2").first().innerText({ timeout: 2_000 }).catch(() => dialog.last().getAttribute("aria-label"))).trim(); opened.add(title); await read(`${at} ${name}: ${title}`); await fits(page, `${at} ${title}`); };
    const shut = async () => { for (let left = 5; left && await dialog.count(); left--) await page.keyboard.press("Escape"); };
    await page.route("**/*", deny);
    // Creating now opens its own form in the directory. Read it and return before following the links in the list.
    const create = page.locator(".ok-directory-search button"), form = page.locator(".ok-directory-new");
    if (await create.isVisible()) {
      await create.click();
      const title = await form.locator("h2").innerText();
      opened.add(title);
      await read(at + " " + title);
      await fits(page, at + " " + title);
      await page.keyboard.press("Escape");
      await form.waitFor({ state: "detached" });
    }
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
        if (!await items.count()) { await own.click(); await items.first().waitFor(); }
        // «Más tarde» takes away the task that leads, and the menu of the next one may offer less. What the first one says was read above.
        if (k >= await items.count()) break;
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
    const at = kind(url), read = async (where) => {
      for (const text of await page.evaluate(texts)) said.push({ role, where, text });
      if (await page.evaluate((word) => [...document.querySelectorAll("main")].some((main) => new RegExp(word, "iu").test(main.textContent)), noun.plural)) worded.add(url.href);
    };
    await page.goto(url.href);
    await settled(page, at);
    await read(at);
    await fits(page, at);
    for (const tab of await tabs(page)) { await tab.click(); await settled(page, at); const name = `${at} ${(await tab.innerText()).trim()}`; await read(name); await fits(page, name); }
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
  await three(context, wait, open);
  return { role, pages: known.size, said, narrow, late: [...late], opened, worded: [...worded] };
}
/** The pages that say the word, with the longest one, in the engine of the iPhone: what does not fit in a field may move a page that stays still in the other one. */
async function onPhone(browser, origin, { role, worded, narrow }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, ...people });
  const look = async (page, where) => { for (const text of await page.evaluate(tight, [`${noun.plural}|${noun.singular}`, LONG])) narrow.push({ role, where: `${where} on an iPhone`, text }); };
  await three(context, [enter(role, origin), ...worded.map((href) => new URL(href))], async (page, url) => {
    await page.goto(url.href);
    await settle(page, () => {});
    await look(page, kind(url));
    for (const tab of await tabs(page)) { await tab.click(); await settle(page, () => {}); await look(page, `${kind(url)} ${(await tab.innerText()).trim()}`); }
  });
}

const noun = CLIENT_NOUN, before = built && builtNoun(built);
// In Administración, «Empresa», the word is chosen: its question says «los clientes», its answers are other words, «Uno» and
// «Varios» are how many, and beside the right gender is the wrong one, «los aulas». Only there, and only those texts.
const { label, common, other: another, one: single, many, m, f } = W.words, upper = (text) => text[0].toUpperCase() + text.slice(1);
const CHOICE = new Set([label, single, many, ...[...common.map((one) => upper(nounOf(one).plural)), another].map((one) => `${label}: ${one}`), (noun.gender === "f" ? m : f)(noun.plural)]);
// Puestos abbreviates the name “Cliente invitado” to its first word. The agent record shows the exact operation ID.
const literal = ({ where, text }) => (where.startsWith("/equipo/?ver=empresa") && CHOICE.has(text))
  || (where.startsWith("/equipo/?abre&ver=puestos") && text === "Cliente. Sin puesto, cada uno ve solo lo suyo")
  || (where.startsWith("/equipo/?abre&ver=agentes") && text === "clientes.listar@1");
const running = await start(), browser = await chromium.launch(), phone = existsSync(webkit.executablePath()) ? await webkit.launch() : null, asked = PEOPLE[company];
try {
  if (company === "new-company") await openAppointments(browser, running.address);
  const walks = await Promise.all(asked.map((role) => walk(browser, running.address, role)));
  if (phone) await Promise.all(walks.map((one) => onPhone(phone, running.address, one)));
  const all = walks.flatMap((one) => one.said).filter((one) => !literal(one)), forms = ({ singular, plural }) => `(?:${singular}|${plural})`;
  const link = (text) => text.startsWith("→ "), word = new RegExp(`(?<!\\p{L})${forms(noun)}(?!\\p{L})`, "iu"), wrong = disagrees(noun);
  // An address is never told in our words, so the noun has no place in one.
  const changed = new RegExp(`${forms(noun)} azul|${forms(noun)}\\.example|^→ .*${forms(noun)}`, "iu"), old = before && new RegExp(forms(before), "iu");
  const unique = (which) => [...new Set(all.filter(({ text }) => which(text)).map(({ text }) => text))];
  const list = (which, from = all) => { const found = new Map(); for (const { role, where, text } of from) if (which(text, where)) found.set(text, [...(found.get(text) ?? []), `${role} ${where}`]); return [...found].map(([text, where]) => ({ text, where: [...new Set(where)].slice(0, 4) })); };
  console.log(JSON.stringify({ engines: phone ? 2 : 1, onPhone: walks.map((one) => one.worded.length), pages: Object.fromEntries(asked.map((role, i) => [role, walks[i].pages])), dialogs: [...new Set(walks.flatMap((one) => [...one.opened]))],
    said: unique((text) => word.test(text) && !link(text)), own: unique((text) => WRITTEN.test(text)), late: walks.flatMap((one) => one.late),
    left: list((text) => !link(text) && /\bclientes?\b/i.test(text.replace(OWN, "").replace(TOOL, ""))), odd: list((text) => !link(text) && wrong(text)), changed: list((text) => changed.test(text)),
    narrow: list(() => true, walks.flatMap((one) => one.narrow)), alone: noun.gender === "f" ? list((text, where) => !link(text) && standsAlone(text) && !knownOnPage(where, text)) : [],
    other: old ? list((text) => old.test(text)) : [] }, null, process.env.PRETTY ? 1 : 0));
} finally { await browser.close(); await phone?.close(); await running.close(); for (const close of closers) await close(); }
process.exit(0);
