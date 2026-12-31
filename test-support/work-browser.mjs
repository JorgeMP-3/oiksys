// The two engines and the two sizes in which the screens people work in are tried, and a page opened in one of them
// that fails if it says any error by itself.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium, webkit } from "playwright-core";
import { closeWhole } from "./close-whole.mjs";

const SIZES = { computer: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

/** How long a page is waited for before it is a failure. */
export const PATIENCE = 60_000;

/** Each engine on a computer and on a phone; without `launch` where the engine is not installed. */
export const browsers = (sizes = Object.keys(SIZES)) => [chromium, webkit].flatMap((engine) => sizes.map((size) => ({
  name: `${engine.name()}, ${size}`, wide: size === "computer", context: { ...SIZES[size], locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" },
  launch: existsSync(engine.executablePath()) ? () => engine.launch() : null })));

/** What asks the portal as the person of that page does from another tab. */
export const apiOf = (page) => (url, method = "GET", body) => page.evaluate(async ([to, how, what]) => {
  const { csrf_token: token } = await (await fetch("/auth/session")).json(), answer = await fetch(to, { method: how, headers: { "content-type": "application/json", "x-csrf-token": token }, body: what && JSON.stringify(what) });
  return { status: answer.status, body: await answer.json().catch(() => null) };
}, [url, method, body]);

/** From its next page on, this one is as a browser that does not make a box as high as its text. */
export const withoutFieldSizing = (page) => page.addInitScript(() => { const sheet = new CSSStyleSheet(); sheet.replaceSync("textarea { field-sizing: fixed !important }"); document.adoptedStyleSheets = [sheet]; });

/**
 * What says when nothing that a page has asked for is on its way, and it has had a moment to draw it: `networkidle` says it only once for
 * each page that is loaded. Whether an application is up (`/salud`) is not waited for, nor what `but` says. To be made before the page opens.
 * @returns {(but?: RegExp) => Promise<void>}
 */
export function quietOf(page) {
  const going = new Map(), OLD = 20_000;
  let leaves = false;
  page.on("request", (one) => { leaves ||= one.isNavigationRequest() && one.frame() === page.mainFrame(); going.set(one, Date.now()); });
  // Nobody says how what the page of before had asked for ended, and it can ask until the next one is there.
  page.on("framenavigated", (frame) => { if (leaves && frame === page.mainFrame()) { leaves = false; going.clear(); } });
  for (const end of ["requestfinished", "requestfailed"]) page.on(end, (one) => going.delete(one));
  return async (but = /^$/) => {
    // A page gives up on what it asks for after 15 s at most: what is older has ended, and nobody has said it.
    const wait = () => [...going].filter(([, since]) => Date.now() - since < OLD).map(([one]) => new URL(one.url()).pathname).filter((path) => !/\/salud$/.test(path) && !but.test(path)), limit = Date.now() + PATIENCE;
    for (let still = 0; still < 4; still = wait().length ? 0 : still + 1) { if (Date.now() > limit) throw new Error("Still on its way: " + wait().join(", ")); await page.waitForTimeout(100); }
  };
}

/**
 * From its next page on, this one waits six times longer for what it asks for. A page gives up after 2 to 15 s and goes on without it:
 * with the machine full, a test that is not about that would see that. What it does then has tests of its own. Whether an application is
 * up (`/salud`) is not waited for longer: nobody answers it in some companies of the tests, and four that wait leave a browser without connections.
 */
export const patient = (page) => page.addInitScript(() => {
  const limit = AbortSignal.timeout.bind(AbortSignal), ask = globalThis.fetch;
  AbortSignal.timeout = (ms) => limit(ms * 6);
  globalThis.fetch = (what, how) => ask(what, String(what).endsWith("/salud") ? { ...how, signal: limit(5_000) } : how);
});

/**
 * Inicio, once all of its sources have answered and a press on a row is for that row. What says that one could not be read comes with the
 * last answer and moves the list, and a list that has just moved takes no press for 250 ms, because nobody could have seen it yet
 * (`settling`, in work-controls.js). No person is that quick; a test is, on a machine without work.
 */
export const homeReady = async (page) => { await page.locator('.ok-turns[aria-busy="false"]').waitFor(); await page.waitForTimeout(400); };

/**
 * On a busy machine a source can answer after the list is on screen: its rows wait to be asked for, as in front of a person. They are
 * asked for, and then they are seen before anything else is pressed: for a moment a list that has just moved takes no press
 * (`settling`, in work-controls.js), nor does any place take the second of two quick ones (twice.js). Under an open window nobody
 * reaches them, and the search would wait for a press that cannot be made.
 */
export const showsLate = (page) => page.addLocatorHandler(lateOf(page), async (button) => { await button.click(); await page.waitForTimeout(600); });
/** From here on nobody asks to see them: for the tests of that line. */
export const leavesLate = (page) => page.removeLocatorHandler(lateOf(page));
const lateOf = (page) => page.locator("body:not(:has(dialog[open])) .is-late button");

/**
 * @param {{ browser: object, context: object, origin: string, path: string, ready: string, old?: boolean }} o `old`: as a browser that does not know `field-sizing`, which boxes to write in ask for (whole-box.js)
 * @param {(tools: { page: object, writes: string[], origin: string, quiet: (but?: RegExp) => Promise<void>, focused: () => Promise<string>, api: (url: string, method?: string, body?: object) => Promise<{ status: number, body: any }> }) => Promise<void>} use
 */
export async function openOn(t, { browser, context, origin, path, ready, old = false }, use) {
  const own = await browser.newContext(context), page = await own.newPage(), said = [], writes = [];
  t.after(() => closeWhole(own));
  // When to give up, and not how long it should take: several of these run at once, on a machine with other work. There, three tabs that
  // open together have taken 20 s to load, and what works would be a failure.
  own.setDefaultTimeout(PATIENCE);
  // WebKit calls an error to a read that was cut because the page was left.
  page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || said.push(error.message));
  page.on("request", (request) => request.method() !== "GET" && writes.push(new URL(request.url()).pathname));
  await showsLate(page);
  const quiet = quietOf(page);
  if (old) await withoutFieldSizing(page);
  await page.goto(origin + path);
  await page.waitForSelector(ready, { state: "attached" });
  await use({ page, writes, origin, quiet,
    focused: () => page.evaluate(() => document.activeElement?.closest("[data-key]")?.dataset.key ?? document.activeElement?.className ?? ""),
    api: apiOf(page) });
  assert.deepEqual(said, [], "the page has no errors");
}

/** Whether all that a box has written is in sight in it, and whether it is `old` as asked: without `field-sizing`, its height has been measured. */
export const wholeIn = (box) => box.evaluate((one) => ({ whole: one.scrollHeight <= one.clientHeight + 1, measured: one.style.height !== "", lines: Math.round((one.clientHeight - parseFloat(getComputedStyle(one).paddingTop) * 2) / parseFloat(getComputedStyle(one).lineHeight)) }));

/**
 * The keyboard of an iPhone, as far as a page can know of it: it covers the page and does not make it shorter. No engine
 * on Linux has one. `height` is what is left in sight and `top`, how far a finger has taken it down; without them, it closes.
 */
export const keyboard = (page, height = null, top = 0) => page.evaluate(([height, offsetTop]) => {
  for (const [name, value] of Object.entries({ height, offsetTop })) height == null ? delete visualViewport[name] : Object.defineProperty(visualViewport, name, { configurable: true, get: () => value });
  visualViewport.dispatchEvent(new Event("resize"));
}, [height, top]);
