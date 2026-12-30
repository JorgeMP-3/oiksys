// ./show <page>: tries a copy of the page away from the address, and only if it works puts it there in one go.
// ./show --back <page>: the version before.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { ADDRESS, BUILDING, CACHE, KIT, NAME, SOCKET, TICKETS, WORK, folderOf, keepVersion, stateOf } from "./paths.mjs";
import { dress } from "./routes.mjs";
import { cardOf } from "./list.mjs";
import es from "./es.mjs";

const { COMPANY } = await import(pathToFileURL(path.join(KIT, "simulator/company.mjs")).href);
const PEOPLE = COMPANY.people.filter((p) => p.listed && p.member_type === "team");
const began = performance.now();
const seconds = () => ((performance.now() - began) / 1000).toFixed(1).replace(".", ",");
const times = [];
const timed = async (step, work) => { const from = performance.now(); try { return await work; } finally { times.push(`${step} ${((performance.now() - from) / 1000).toFixed(1)}`); } };

const args = process.argv.slice(2);
const at = args.indexOf("--ticket"), ticket = at < 0 ? null : path.join(TICKETS, args.splice(at, 2)[1]);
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

if (back) {
  const { none, version, title } = await place("back", {});
  if (none) { console.error(es.noBack(name)); process.exit(1); }
  console.log(es.backTo(title, version));
  links();
  process.exit(0);
}

const now = stateOf(name)?.shown.at(-1);
if (again && !now) { console.error(es.missing.title); process.exit(2); }
const work = again ? folderOf(name, now) : path.join(WORK, name);
const PICTURES = path.join(KIT, "pictures", name); // the folder of the agent has them, the last ones only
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
function serverOf(folder) {
  const files = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
  const hash = createHash("sha256");
  for (const file of [...["server", "migrations", "oiksys/server"].flatMap((dir) => files(path.join(folder, dir))), ...files(path.join(KIT, "simulator")), path.join(KIT, "company.json"), path.join(KIT, "check/isolation-module.mjs"), path.join(folder, "pnpm-lock.yaml")])
    hash.update(path.basename(file)).update(readFileSync(file, "utf8").replaceAll(name, "<page>"));
  const { datos_propios, capacidades } = JSON.parse(readFileSync(path.join(folder, "oiksys-modulo.json"), "utf8"));
  return hash.update(JSON.stringify([datos_propios.alcance, datos_propios.clientes_de, datos_propios.retencion_dias, capacidades])).digest("hex").slice(0, 16);
}
/** Every test of the page in one process each, all at once. The build is the one that is seen: it reads the company. */
function tryAndBuild(folder, full) {
  // The tests of its server take the longest, and what they look at hardly ever changes: with the same server, tables, scope
  // and simulator as a time that they passed, they are not run again.
  const passed = full && path.join(CACHE, `server-${serverOf(folder)}`);
  const bin = (tool) => path.join(folder, "node_modules/.bin", tool);
  return [
    run("types", folder, bin("tsc"), ["-p", ".", "--incremental", "--tsBuildInfoFile", path.join(CACHE, `${name}.tsbuildinfo`)]),
    run("tests", folder, bin("vitest"), ["run", "--reporter=dot"]),
    ...(full && !existsSync(passed) ? [run("server", folder, "sh", ["-c", "node --test --test-reporter=dot server/*.test.mjs"]).then(() => writeFileSync(passed, ""))] : []),
    run("build", folder, process.execPath, [path.join(import.meta.dirname, "build.mjs"), folder]),
  ];
}

/** Opens the copy as each person, with the data that there is now. Whatever is wrong is known here, and not by them. */
async function look(folder, full) {
  const temp = path.join(BUILDING, `${name}.look`);
  rmSync(temp, { recursive: true, force: true });
  mkdirSync(temp, { recursive: true });
  const { start } = await import(pathToFileURL(path.join(KIT, "simulator/server.mjs")).href);
  const sim = await start({ port: 0, silent: true, isolateServers: true, bar: true });
  dress(sim);
  let browser;
  try {
    const copy = path.join(temp, "data"), dataDir = full && !(await place("copy", { to: copy })).none ? copy : undefined;
    try { await timed("start", sim.mount(folder, { dataDir })); } catch (error) { throw new Failed("start", String(error.cause ?? error.message)); }
    if (!ticket || !await ready()) return false;
    const { chromium } = await import("playwright-core");
    browser = await chromium.connect(readFileSync(`${ticket}.ready`, "utf8"));
    const pictures = path.join(folder, "pictures"), problems = [], heard = new Set();
    mkdirSync(pictures, { recursive: true });
    const open = async (person, size, file, only) => {
      const context = await browser.newContext({ viewport: size, locale: "es-ES", timezoneId: "Europe/Madrid", colorScheme: "light", reducedMotion: "reduce" });
      try {
        const page = await context.newPage(), wrong = [];
        page.on("console", (m) => { if (m.type() === "error") heard.add(m.text().slice(0, 400)); });
        page.on("pageerror", (error) => heard.add(String(error).slice(0, 400)));
        page.on("response", (r) => { if (r.status() >= 500) wrong.push(`${r.request().method()} ${new URL(r.url()).pathname} → ${r.status()}`); });
        await page.goto(`${sim.url}/m/${name}/?persona=${person.alias}`, { waitUntil: "load", timeout: 15000 });
        // Drawn and still: what it asked for has arrived.
        await page.waitForLoadState("networkidle", { timeout: 4000 }).catch(() => {});
        const state = await page.evaluate(() => ({ text: document.querySelector(".ox-main, main, #root")?.innerText.trim() ?? "", more: document.querySelectorAll("#root :is(img, svg, canvas, input)").length,
          failed: [...document.querySelectorAll('[data-slot="empty-state"][role="alert"]')].map((e) => e.innerText).join(" ") }));
        if (!state.text && !state.more) problems.push(es.blank(person.name));
        else if (/No se ha podido mostrar/.test(state.failed)) problems.push(es.broken(person.name));
        if (wrong.length) problems.push(es.answers(person.name, wrong.join(", ")));
        if (only) await page.locator(".sim-bar").evaluate((bar) => bar.remove());
        await page.screenshot({ path: path.join(pictures, file), fullPage: !only });
      } finally { await context.close(); }
    };
    const first = PEOPLE.find((p) => p.name === cardOf(manifest).owner) ?? PEOPLE.find((p) => p.alias === COMPANY.default);
    const wide = { width: 1280, height: 800 };
    const queue = [...PEOPLE.map((p) => [p, wide, `${p.alias}.png`]), [first, { width: 390, height: 780 }, "phone.png"], [first, wide, "list.png", true]];
    await timed("look", Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await open(...queue.shift()); })));
    if (problems.length) throw new Failed("look", [...problems, ...(heard.size ? [es.console, ...heard] : [])].join("\n"));
    return true;
  } finally {
    await browser?.close().catch(() => {});
    await sim.close();
    rmSync(temp, { recursive: true, force: true });
  }
}
/** The browser came while the page was being built, or it does not come: then there is no picture, and no wait. */
async function ready() {
  for (let i = 0; i < (again ? 200 : 15) && !existsSync(`${ticket}.ready`); i++) await wait(100);
  return existsSync(`${ticket}.ready`);
}

if (ticket) { mkdirSync(TICKETS, { recursive: true }); writeFileSync(ticket, ""); }
const manifest = JSON.parse(readFileSync(path.join(work, "oiksys-modulo.json"), "utf8"));
const full = manifest.tipo === "modulo-completo";
const folder = path.join(BUILDING, name); // always the same one: the types that were already looked at are not looked at again
let code = 0;
function savePictures(from) {
  rmSync(PICTURES, { recursive: true, force: true });
  cpSync(path.join(from, "pictures"), PICTURES, { recursive: true, filter: (file) => path.basename(file) !== "list.png" });
  console.log(`${es.pictures}\n  pictures/${name}/{${[...PEOPLE.map((p) => p.alias), "phone"].join(",")}}.png`);
}
mkdirSync(BUILDING, { recursive: true });
mkdirSync(CACHE, { recursive: true });
/** Two at once for the same page would step on each other: the second one waits. */
async function alone() {
  const lock = `${folder}.lock`;
  for (;;) {
    try { writeFileSync(lock, String(process.pid), { flag: "wx" }); break; } catch (error) { if (error.code !== "EEXIST") throw error; }
    try { process.kill(Number(readFileSync(lock, "utf8")), 0); await wait(200); } catch { rmSync(lock, { force: true }); } // whoever had it is gone
  }
  process.once("exit", () => rmSync(lock, { force: true }));
}

async function show() {
  const installed = path.join(work, "node_modules/.modules.yaml"), lock = path.join(work, "pnpm-lock.yaml");
  if (!existsSync(installed) || statSync(lock).mtimeMs > statSync(installed).mtimeMs) await run("install", work, "pnpm", ["install", "--frozen-lockfile", "--prefer-offline"]);
  rmSync(folder, { recursive: true, force: true });
  // A copy of this moment: what the agent goes on writing does not get in.
  cpSync(work, folder, { recursive: true, filter: (from) => !["node_modules", "dist", ".git", "pictures"].includes(path.relative(work, from)) });
  symlinkSync(path.join(work, "node_modules"), path.join(folder, "node_modules"));
  const steps = tryAndBuild(folder, full), all = Promise.all(steps);
  all.catch(() => {});
  await steps.at(-1).catch(() => all); // the copy is opened as soon as it is built, while the tests end
  const [looked] = await Promise.all([look(folder, full), all]);
  rmSync(path.join(folder, "node_modules"));
  // Its server runs with the packages of the place, unless the page brought others.
  const own = JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")).dependencies;
  const usual = JSON.parse(readFileSync(path.join(KIT, "templates/full-module/package.json"), "utf8")).dependencies;
  if (full && Object.entries(own).some(([id, v]) => usual[id] !== v)) cpSync(path.join(work, "node_modules"), path.join(folder, "node_modules"), { recursive: true, verbatimSymlinks: true });
  const version = keepVersion(name, folder);
  try { await timed("show", place("show", { version })); } catch (error) { rmSync(folderOf(name, version), { recursive: true, force: true }); throw new Failed("start", error.message); }
  console.log(es.shown(manifest.titulo, version, seconds()));
  links();
  if (looked) savePictures(folderOf(name, version));
  else { rmSync(PICTURES, { recursive: true, force: true }); console.log(es.noPictures(name)); } // the ones of before would deceive
  const card = cardOf(manifest), lacks = [...(card.purpose ? [] : [es.cardPurpose]), ...(card.owner ? [] : [es.cardOwner])];
  if (lacks.length) console.log(es.card(lacks.join(" y ")));
}

try {
  await alone();
  if (!again) await show();
  else if (await look(work, full)) savePictures(work);
  else throw new Failed("look", es.noPictures(name));
} catch (error) {
  for (const child of running) child.kill();
  rmSync(folder, { recursive: true, force: true });
  if (!(error instanceof Failed)) console.error(error);
  const output = (error.output ?? "").replaceAll(folder, work).split("\n");
  console.error(es.failed(es.steps[error.message] ?? error.message, seconds()));
  console.error((output.length > 70 ? [...output.slice(0, 20), "…", ...output.slice(-48)] : output).join("\n"));
  console.error(es.stays(stateOf(name)?.shown.at(-1)));
  code = 1;
} finally { if (ticket) for (const file of [ticket, `${ticket}.ready`]) rmSync(file, { force: true }); }
if (process.env.PLACE_TIMES) console.log(times.join(" · "));
process.exit(code);
