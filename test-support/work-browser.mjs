// The two engines and the two sizes in which the screens people work in are tried, and a page opened in one of them
// that fails if it says any error by itself.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium, webkit } from "playwright-core";
import { closeWhole } from "./close-whole.mjs";

const SIZES = { computer: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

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
 * @param {{ browser: object, context: object, origin: string, path: string, ready: string, old?: boolean }} o `old`: as a browser that does not know `field-sizing`, which boxes to write in ask for (whole-box.js)
 * @param {(tools: { page: object, writes: string[], origin: string, focused: () => Promise<string>, api: (url: string, method?: string, body?: object) => Promise<{ status: number, body: any }> }) => Promise<void>} use
 */
export async function openOn(t, { browser, context, origin, path, ready, old = false }, use) {
  const own = await browser.newContext(context), page = await own.newPage(), said = [], writes = [];
  t.after(() => closeWhole(own));
  // When to give up, and not how long it should take: several of these run at once, on a machine with other work.
  page.setDefaultTimeout(20_000);
  // WebKit calls an error to a read that was cut because the page was left.
  page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || said.push(error.message));
  page.on("request", (request) => request.method() !== "GET" && writes.push(new URL(request.url()).pathname));
  // On a busy machine a source can answer after the list is on screen: its rows wait to be asked for, as in front of a person.
  await page.addLocatorHandler(page.locator(".is-late button"), (button) => button.click());
  if (old) await withoutFieldSizing(page);
  await page.goto(origin + path);
  await page.waitForSelector(ready, { state: "attached" });
  await use({ page, writes, origin,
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
