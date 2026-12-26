// The two engines and the two sizes in which the screens people work in are tried, and a page opened in one of them
// that fails if it says any error by itself.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium, webkit } from "playwright-core";

const SIZES = { computer: { viewport: { width: 1440, height: 900 } }, phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } };

/** Each engine on a computer and on a phone; without `launch` where the engine is not installed. */
export const browsers = (sizes = Object.keys(SIZES)) => [chromium, webkit].flatMap((engine) => sizes.map((size) => ({
  name: `${engine.name()}, ${size}`, wide: size === "computer", context: { ...SIZES[size], locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce" },
  launch: existsSync(engine.executablePath()) ? () => engine.launch() : null })));

/**
 * @param {{ browser: object, context: object, origin: string, path: string, ready: string }} o
 * @param {(tools: { page: object, writes: string[], origin: string, focused: () => Promise<string>, api: (url: string, method?: string, body?: object) => Promise<{ status: number, body: any }> }) => Promise<void>} use
 */
export async function openOn(t, { browser, context, origin, path, ready }, use) {
  const own = await browser.newContext(context), page = await own.newPage(), said = [], writes = [];
  // An answer that a test changes may still be on its way when it ends: left alone, it brings down the whole file.
  t.after(async () => { await page.unrouteAll({ behavior: "ignoreErrors" }).catch(() => {}); await own.close(); });
  page.setDefaultTimeout(8000);
  // WebKit calls an error to a read that was cut because the page was left.
  page.on("pageerror", (error) => / due to access control checks\.$/.test(error.message) || said.push(error.message));
  page.on("request", (request) => request.method() !== "GET" && writes.push(new URL(request.url()).pathname));
  // On a busy machine a source can answer after the list is on screen: its rows wait to be asked for, as in front of a person.
  await page.addLocatorHandler(page.locator(".is-late button"), (button) => button.click());
  await page.goto(origin + path);
  await page.waitForSelector(ready, { state: "attached" });
  await use({ page, writes, origin,
    focused: () => page.evaluate(() => document.activeElement?.closest("[data-key]")?.dataset.key ?? document.activeElement?.className ?? ""),
    // Another tab of the same person.
    api: (url, method = "GET", body) => page.evaluate(async ([to, how, what]) => {
      const { csrf_token: token } = await (await fetch("/auth/session")).json(), answer = await fetch(to, { method: how, headers: { "content-type": "application/json", "x-csrf-token": token }, body: what && JSON.stringify(what) });
      return { status: answer.status, body: await answer.json().catch(() => null) };
    }, [url, method, body]) });
  assert.deepEqual(said, [], "the page has no errors");
}

/** The person looks at another tab for `ms` and comes back. It says what is seen at that very moment. */
export const away = (page, ms) => page.evaluate((long) => {
  const now = Date.now, set = (hidden) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden }); document.dispatchEvent(new Event("visibilitychange")); };
  set(true); Date.now = () => now() + long; set(false); Date.now = now;
  return { stage: getComputedStyle(document.querySelector(".ok-stage")).visibility, band: getComputedStyle(document.querySelector(".ok-band-title")).visibility, untitled: document.title === "OikSys" };
}, ms);

/**
 * The keyboard of an iPhone, as far as a page can know of it: it covers the page and does not make it shorter. No engine
 * on Linux has one. `height` is what is left in sight and `top`, how far a finger has taken it down; without them, it closes.
 */
export const keyboard = (page, height = null, top = 0) => page.evaluate(([height, offsetTop]) => {
  for (const [name, value] of Object.entries({ height, offsetTop })) height == null ? delete visualViewport[name] : Object.defineProperty(visualViewport, name, { configurable: true, get: () => value });
  visualViewport.dispatchEvent(new Event("resize"));
}, [height, top]);
