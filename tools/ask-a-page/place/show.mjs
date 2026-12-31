// ./show <page>: tries a copy of the page away from the address, and only if it works puts it there in one go.
// ./show --back <page>: the version before.
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright-core";
import { ADDRESS, BROWSER, BUILDING, CACHE, KIT, NAME, SOCKET, WORK, folderOf, keepVersion, stateOf } from "./paths.mjs";
import { lock } from "./work.mjs";
import { dress } from "./routes.mjs";
import { frameOf, inside } from "./frame.mjs";
import { SERVER_TESTS, passedOf } from "./server-tests.mjs";
import { cardOf } from "./list.mjs";
import es from "./es.mjs";

const { COMPANY } = await import(pathToFileURL(path.join(KIT, "simulator/company.mjs")).href);
const PEOPLE = COMPANY.people.filter((p) => p.listed && p.member_type === "team");
const began = performance.now();
const seconds = () => ((performance.now() - began) / 1000).toFixed(1).replace(".", ",");
const times = [];
const timed = async (step, work) => { const from = performance.now(); try { return await work; } finally { times.push(`${step} ${((performance.now() - from) / 1000).toFixed(1)}`); } };

const args = process.argv.slice(2);
const back = args[0] === "--back", again = args[0] === "--look"; // --look: only the pictures, of what is seen now
const name = path.basename(args[back || again ? 1 : 0] ?? "");
if (args.length !== (back || again ? 2 : 1) || !NAME.test(name)) { console.error(es.usage); process.exit(2); }

const place = (action, input) => new Promise((resolve, reject) => {
  const call = request({ socketPath: SOCKET, path: `/${action}`, method: "POST" }, (reply) => {
    let text = "";
    reply.on("data", (part) => { text += part; }).on("end", () => { const value = JSON.parse(text); value.error ? reject(new Error(value.error)) : resolve(value); });
  });
  call.on("error", () => { console.error(es.busy); process.exit(1); });
  call.end(JSON.stringify({ name, ...input }));
});
const links = () => {
  for (const p of PEOPLE) console.log(`  ${es.person(p.name, p.from, p.clients.length)}\n    ${ADDRESS}/m/${name}/?persona=${p.alias}`);
};

const PICTURES = path.join(KIT, "pictures", name); // the folder of the agent has them, the last ones only
const folder = path.join(BUILDING, name);
mkdirSync(BUILDING, { recursive: true });
await lock(`${folder}.lock`); // including --back: read the version and folder only after the previous ./show

if (back) {
  const { none, version, title, saved } = await place("back", {}).catch((error) => { console.error(error.message); process.exit(1); });
  if (none) { console.error(es.noBack(name)); process.exit(1); }
  console.log(es.backTo(title, version, name, saved));
  links();
  savePictures(folderOf(name, version));
  process.exit(0);
}

const now = stateOf(name)?.shown.at(-1);
if (again && !now) { console.error(es.missing.title); process.exit(2); }
// The MCP trial supplies a fresh, fixed template and only browser source. Never execute it as a test.
const sourceOnly = process.env.PLACE_SOURCE_ONLY;
const work = again ? folderOf(name, now) : path.join(sourceOnly || WORK, name);
if (!existsSync(path.join(work, "oiksys-modulo.json"))) { console.error(es.noFolder(name)); process.exit(2); }

class Failed extends Error { constructor(step, output) { super(step); this.output = output; } }
const env = { ...process.env, OIKSYS_DEVKIT: KIT, CI: "1", NO_COLOR: "1", FORCE_COLOR: "0" };
const running = new Set();
function run(step, cwd, command, rest, more = {}) {
  return timed(step, new Promise((resolve, reject) => {
    const child = spawn(command, rest, { cwd, env: { ...env, ...more }, stdio: ["ignore", "pipe", "pipe"], timeout: 90000 });
    running.add(child);
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { output += part; });
    child.once("error", (error) => reject(new Failed(step, String(error))));
    child.once("close", (code) => { running.delete(child); code === 0 ? resolve(output) : reject(new Failed(step, output.replace(/\x1b\[[0-9;]*m/g, "").trim())); });
  }));
}
/** Every test of the page in one process each, all at once. The build is the one that is seen: it reads the company. */
function tryAndBuild(folder, full) {
  const passed = full && passedOf(folder);
  const bin = (tool) => path.join(folder, "node_modules/.bin", tool);
  return [
    run("types", folder, bin("tsc"), ["-p", ".", "--incremental", "--tsBuildInfoFile", path.join(CACHE, `${name}.tsbuildinfo`)]),
    // The light page's tests now start a database in beforeAll when storage has been added.
    ...(!sourceOnly ? [run("tests", folder, bin("vitest"), ["run", "--reporter=dot", ...(full ? ["--hookTimeout=30000"] : [])])] : []),
    ...(!sourceOnly && full && !existsSync(passed) ? [run("server", folder, "sh", ["-c", SERVER_TESTS]).then(() => writeFileSync(passed, ""))] : []),
    run("build", folder, process.execPath, [path.join(import.meta.dirname, "build.mjs"), folder]),
  ];
}

/** The browser of the place, that is always open. If it has just fallen, there is another one in a moment. */
async function browserOf() {
  for (const end = Date.now() + 20000; ; await wait(200)) {
    try { return await chromium.connect(readFileSync(BROWSER, "utf8"), { timeout: 5000 }); } catch (error) { if (Date.now() > end) throw new Failed("look", `${es.noBrowser}\n${error.message}`); }
  }
}
const texts = (page) => inside(page).evaluate(() => (document.querySelector("#root") ?? document.body).innerText.replace(/\n{2,}/g, "\n").trim().slice(0, 1500)).catch(() => "");

/** Does in the copy what the page says that somebody does with it (steps.mjs). */
async function follow(folder, context, address, person) {
  const file = path.join(folder, "steps.mjs"), opened = [];
  const as = async (alias) => {
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    opened.push(page);
    await page.goto(address(alias), { timeout: 15000 });
    return inside(page);
  };
  let timer;
  try {
    const { default: steps } = await import(pathToFileURL(file).href);
    const page = await as(person.alias);
    await Promise.race([steps(page, as), new Promise((_, no) => { timer = setTimeout(() => no(new Error(es.slowSteps)), 40000); })]);
  } catch (error) {
    const line = String(error.stack).match(/steps\.mjs:(\d+)/)?.[1];
    const said = String(error.message ?? error).replace(/\x1b\[[0-9;]*m/g, "").split("\n").slice(0, 6).join("\n");
    const page = opened.at(-1), at = path.join(KIT, "pictures", `${name}-steps.png`);
    await page?.screenshot({ path: at }).catch(() => {});
    throw new Failed("steps", [...(line ? [es.step(line, readFileSync(file, "utf8").split("\n")[line - 1].trim())] : []), said, ...(page ? [es.onScreen, await texts(page), es.stepsPicture(path.basename(at))] : [])].join("\n"));
  } finally { clearTimeout(timer); }
}

/** The page scrolls inside its frame: to see it whole in a picture, the window grows to what it has. */
async function whole(page, frame) {
  const { width, height } = page.viewportSize(), more = await frame.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  if (more > 0) { await page.setViewportSize({ width, height: Math.min(height + more, 9000) }); await wait(150); }
}

const DESK = { viewport: { width: 1280, height: 800 }, colorScheme: "light" };
// As each one has it: Jorge, a very wide screen in dark.
const SCREENS = { jorge: { viewport: { width: 3440, height: 1409 }, colorScheme: "dark" } };

/** Opens the copy as each person, with the data that there is now. Whatever is wrong is known here, and not by them. */
async function look(folder, full, again) {
  const temp = path.join(BUILDING, `${name}.look`);
  rmSync(temp, { recursive: true, force: true });
  mkdirSync(temp, { recursive: true });
  const { start } = await import(pathToFileURL(path.join(KIT, "simulator/server.mjs")).href);
  const sim = await start({ port: 0, silent: true, isolateServers: true, bar: true });
  dress(sim);
  let browser, free;
  try {
    const copy = path.join(temp, "data"), dataDir = full && !(await place("copy", { to: copy })).none ? copy : undefined;
    try { await timed("start", sim.mount(folder, { dataDir })); } catch (error) { throw new Failed("start", String(error.cause ?? error.message)); }
    free = await timed("queue", lock(path.join(BUILDING, "browser.lock"))); // one ./show at a time
    browser = await browserOf();
    const pictures = path.join(folder, "pictures"), problems = [], heard = new Set();
    mkdirSync(pictures, { recursive: true });
    const address = (alias) => `${sim.url}/m/${name}/?persona=${alias}`;
    const contextOf = async (screen) => {
      const context = await browser.newContext({ ...screen, locale: "es-ES", timezoneId: "Europe/Madrid", reducedMotion: "reduce", permissions: ["clipboard-read", "clipboard-write"] }); // without them, a button that copies fails here and not in his browser
      context.on("page", (page) => {
        page.on("console", (m) => { if (m.type() === "error") heard.add(m.text().slice(0, 400)); });
        page.on("pageerror", (error) => heard.add(String(error).slice(0, 400)));
      });
      return context;
    };
    const open = async (person, screen, file, only) => {
      const context = await contextOf(screen);
      try {
        const page = await context.newPage(), wrong = [];
        page.on("response", (r) => { if (r.status() >= 500) wrong.push(`${r.request().method()} ${new URL(r.url()).pathname} → ${r.status()}`); });
        await page.goto(address(person.alias), { waitUntil: "load", timeout: 15000 });
        // Drawn and still: what it asked for has arrived, and what was loading is not any more.
        await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
        const frame = await frameOf(page);
        const loading = await frame.waitForFunction(() => !document.querySelector('#root [data-slot="skeleton"]'), null, { timeout: 6000 }).then(() => false, () => true);
        const state = await frame.evaluate(() => ({ text: document.querySelector(".ox-main, main, #root")?.innerText.trim() ?? "", more: document.querySelectorAll("#root :is(img, svg, canvas, input)").length,
          failed: [...document.querySelectorAll('[data-slot="empty-state"][role="alert"]')].map((e) => e.innerText).join(" ") }));
        if (loading) problems.push(es.loading(person.name));
        else if (!state.text && !state.more) problems.push(es.blank(person.name));
        else if (/No se ha podido mostrar/.test(state.failed)) problems.push(es.broken(person.name));
        if (wrong.length) problems.push(es.answers(person.name, wrong.join(", ")));
        if (only) await page.locator(".sim-bar").evaluate((bar) => bar.remove());
        else await whole(page, frame);
        await page.screenshot({ path: path.join(pictures, file) });
      } finally { await context.close(); }
    };
    const owner = PEOPLE.find((p) => p.name === cardOf(manifest).owner) ?? PEOPLE.find((p) => p.alias === COMPANY.default);
    if (!sourceOnly && existsSync(path.join(folder, "steps.mjs"))) {
      const context = await contextOf(DESK);
      try { await timed("steps", follow(folder, context, address, owner)); }
      catch (error) { if (heard.size && error instanceof Failed) error.output += `\n${es.console}\n${[...heard].join("\n")}`; throw error; }
      finally { await context.close(); }
    }
    const queue = [...PEOPLE.map((p) => [p, SCREENS[p.alias] ?? DESK, `${p.alias}.png`]), [owner, { ...DESK, viewport: { width: 390, height: 780 } }, "phone.png"], [owner, DESK, "list.png", true]];
    await timed("look", Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await open(...queue.shift()); })));
    if (sourceOnly && heard.size) problems.push(es.console);
    if (problems.length) throw new Failed("look", [...problems, ...(heard.size ? [es.console, ...heard] : [])].join("\n"));
  } catch (error) {
    // The browser fell in the middle: once more, with the new one.
    if (browser && !again) await wait(300); // it is known a moment after the page stops answering
    if (browser && !again && !browser.isConnected()) again = "now"; else throw error;
  } finally {
    await browser?.close().catch(() => {});
    free?.();
    await sim.close();
    rmSync(temp, { recursive: true, force: true });
  }
  if (again === "now") await look(folder, full, true);
}

const manifest = JSON.parse(readFileSync(path.join(work, "oiksys-modulo.json"), "utf8"));
const full = manifest.tipo === "modulo-completo";
let code = 0;
function savePictures(from) {
  for (const old of [PICTURES, `${PICTURES}-steps.png`]) rmSync(old, { recursive: true, force: true });
  cpSync(path.join(from, "pictures"), PICTURES, { recursive: true, filter: (file) => path.basename(file) !== "list.png" });
  console.log(`${es.pictures}\n  pictures/${name}/{${[...PEOPLE.map((p) => p.alias), "phone"].join(",")}}.png`);
}
mkdirSync(CACHE, { recursive: true });

async function show() {
  const installed = path.join(work, "node_modules/.modules.yaml"), wanted = path.join(work, "pnpm-lock.yaml");
  if (!sourceOnly && (!existsSync(installed) || statSync(wanted).mtimeMs > statSync(installed).mtimeMs)) await run("install", work, "pnpm", ["install", "--frozen-lockfile", "--prefer-offline"]);
  rmSync(folder, { recursive: true, force: true });
  // A copy of this moment: what the agent goes on writing does not get in.
  cpSync(work, folder, { recursive: true, filter: (from) => !["node_modules", "dist", ".git", "pictures"].includes(path.relative(work, from)) });
  symlinkSync(path.join(work, "node_modules"), path.join(folder, "node_modules"));
  const steps = tryAndBuild(folder, full), all = Promise.all(steps);
  all.catch(() => {});
  await steps.at(-1).catch(() => all); // the copy is opened as soon as it is built, while the tests end
  await Promise.all([look(folder, full), all]);
  rmSync(path.join(folder, "node_modules"));
  // Its server runs with the packages of the place, unless the page brought others.
  const own = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")).dependencies;
  const usual = JSON.parse(readFileSync(path.join(KIT, "templates/full-module/package.json"), "utf8")).dependencies;
  if (full && Object.entries(own).some(([id, v]) => usual[id] !== v)) cpSync(path.join(work, "node_modules"), path.join(folder, "node_modules"), { recursive: true, verbatimSymlinks: true });
  const version = keepVersion(name, folder);
  try { await timed("show", place("show", { version })); } catch (error) { rmSync(folderOf(name, version), { recursive: true, force: true }); throw new Failed("start", error.message); }
  console.log(es.shown(manifest.titulo, version, seconds()));
  links();
  savePictures(folderOf(name, version));
  const card = cardOf(manifest), lacks = [...(card.purpose ? [] : [es.cardPurpose]), ...(card.owner ? [] : [es.cardOwner])];
  if (lacks.length) console.log(es.card(lacks.join(" y ")));
}

try {
  if (!again) await show();
  else { await look(work, full); savePictures(work); }
} catch (error) {
  for (const child of running) child.kill();
  rmSync(folder, { recursive: true, force: true });
  if (!(error instanceof Failed)) console.error(error);
  const output = (error.output ?? "").replaceAll(folder, work).split("\n");
  console.error(es.failed(es.steps[error.message] ?? error.message, seconds()));
  console.error((output.length > 70 ? [...output.slice(0, 20), "…", ...output.slice(-48)] : output).join("\n"));
  console.error(es.stays(stateOf(name)?.shown.at(-1)));
  code = 1;
}
if (process.env.PLACE_TIMES) console.log(times.join(" · "));
process.exit(code);
