// The whole of it, as whoever opens the address and whoever makes the page live it, on a page of its own that it takes
// away at the end. It needs a browser, so it goes in a turn of the machine (../try.sh).
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { ADDRESS, PAGES, SOCKET, WORK, dataOf } from "./paths.mjs";

const NAME = `ensayo-${process.pid}`, folder = path.join(WORK, NAME), here = import.meta.dirname;
const began = performance.now(), step = (text) => console.log(`${((performance.now() - began) / 1000).toFixed(1).padStart(5)} s  ${text}`);
const edit = (file, from, to) => { const at = path.join(folder, file), text = readFileSync(at, "utf8"); assert.ok(text.includes(from), `${file}: ${from}`); writeFileSync(at, text.replace(from, to)); };
const show = (...args) => new Promise((resolve) => {
  const child = spawn(process.execPath, [path.join(here, "show.mjs"), ...args, NAME]);
  let output = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (part) => { output += part; });
  child.once("close", (code) => resolve({ code, output }));
});
const forget = () => new Promise((resolve) => request({ socketPath: SOCKET, path: "/forget", method: "POST" }, (r) => r.resume().on("end", resolve)).end(JSON.stringify({ name: NAME })));

let refused;
const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${new URL(ADDRESS).hostname} ${process.env.PLACE_WAY ?? "127.0.0.2"}`] });
try {
  const context = await browser.newContext({ locale: "es-ES", viewport: { width: 1280, height: 800 } });
  const open = async (who) => { const page = await context.newPage(); await page.goto(`${ADDRESS}/m/${NAME}/?persona=${who}`); return page; };
  const waiting = await open("luis");
  await waiting.getByText("Esta página todavía no está").waitFor();

  execFileSync("sh", [path.join(here, "devkit.sh"), "crear", NAME, "--titulo", "Ensayo", "--completo", "--alcance", "herramienta"], { encoding: "utf8" });
  step("created");
  let result = await show();
  assert.equal(result.code, 0, result.output);
  assert.match(result.output, /pictures\//);
  step("shown for the first time");
  await waiting.getByRole("heading", { name: "Ensayo" }).waitFor({ timeout: 8000 });
  assert.equal(await waiting.getByText("Llamar a la imprenta").count(), 0);
  step("a tab that was open before there was a page has it now");

  const luis = waiting, designer = await open("nora");
  await luis.getByText("La ves como Luis Pardo, de Clientes").waitFor();
  await designer.getByText("La ves como Nora Vidal, de Diseño").waitFor();
  const add = async (page, text) => { await page.getByLabel("Nueva nota").fill(text); await page.getByRole("button", { name: "Guardar" }).click(); };
  await add(luis, "De Luis");
  await designer.getByText("De Luis").waitFor({ timeout: 6000 });
  await designer.getByRole("checkbox", { name: /De Luis/ }).click();
  await luis.getByRole("checkbox", { name: /De Luis/, checked: true }).waitFor({ timeout: 6000 });
  step("what one writes and changes, the other sees, each tab with its own person");

  await designer.getByLabel("Nueva nota").fill("A medias");
  edit("src/es.ts", 'title: "Ensayo"', 'title: "Ensayo dos"');
  result = await show();
  assert.equal(result.code, 0, result.output);
  const changed = performance.now();
  await luis.getByRole("heading", { name: "Ensayo dos" }).waitFor({ timeout: 8000 });
  step(`a new version is in the open tab ${Math.round(performance.now() - changed)} ms after ./show`);
  await luis.getByText("De Luis").waitFor();
  await designer.getByRole("button", { name: /versión nueva/ }).waitFor({ timeout: 8000 });
  assert.equal(await designer.getByLabel("Nueva nota").inputValue(), "A medias");
  await designer.getByRole("button", { name: /versión nueva/ }).click();
  await designer.getByRole("heading", { name: "Ensayo dos" }).waitFor();
  step("over something half written it does not change by itself: the bar offers it");

  for (const [what, from, to] of [["its types", "useState(\"\");", "useState<number>(\"\");"], ["the screen of whoever opens it", "  const [text, setText]", "  if (typeof window !== \"undefined\" && records) throw new Error(\"broken\");\n  const [text, setText]"]]) {
    const before = readFileSync(path.join(folder, "src/App.tsx"), "utf8");
    edit("src/App.tsx", from, to);
    result = await show();
    assert.equal(result.code, 1, result.output);
    assert.match(result.output, /sigue la versión de antes/);
    writeFileSync(path.join(folder, "src/App.tsx"), before);
    step(`broken in ${what}: ${result.output.split("\n")[0]}`);
  }
  edit("steps.mjs", '{ name: "Guardar" }', '{ name: "Enviar" }');
  result = await show();
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /steps\.mjs, línea \d+: await page\.getByRole\("button", \{ name: "Enviar"[^]*Lo que había en la pantalla:[^]*Ensayo dos[^]*sigue la versión de antes/);
  edit("steps.mjs", '{ name: "Enviar" }', '{ name: "Guardar" }');
  step("a step that does not work: it says which, and what was on the screen");
  writeFileSync(path.join(folder, "migrations/0002_wrong.sql"), "ALTER TABLE nothing ADD COLUMN x text;");
  result = await show();
  assert.equal(result.code, 1, result.output);
  rmSync(path.join(folder, "migrations/0002_wrong.sql"));
  await luis.reload();
  await luis.getByRole("heading", { name: "Ensayo dos" }).waitFor();
  await luis.getByText("De Luis").waitFor();
  step(`broken in its tables: ${result.output.split("\n")[0]}`);

  writeFileSync(path.join(folder, "extra.txt"), "not shown yet");
  result = await show("--back");
  assert.equal(result.code, 0, result.output);
  await luis.getByRole("heading", { name: "Ensayo", exact: true }).waitFor({ timeout: 8000 });
  await luis.getByText("De Luis").waitFor();
  refused = path.join(WORK, result.output.match(/herramientas\/(\.[\w-]+)/)[1]);
  assert.match(readFileSync(path.join(folder, "src/es.ts"), "utf8"), /title: "Ensayo"/);
  assert.equal(existsSync(path.join(folder, "extra.txt")), false);
  assert.match(readFileSync(path.join(refused, "src/es.ts"), "utf8"), /title: "Ensayo dos"/);
  assert.equal(readFileSync(path.join(refused, "extra.txt"), "utf8"), "not shown yet");
  step("back in the tab and the folder, with what was written and a copy of the changes");

  await luis.getByRole("link", { name: "Bea" }).click();
  await luis.getByText("La ves como Bea Soto, de Clientes").waitFor();
  await luis.goto(ADDRESS);
  await luis.getByRole("heading", { name: "Ensayo", exact: true }).waitFor();
  if (process.env.TRY_PICTURES) {
    await luis.goto(`${ADDRESS}/m/mis-clientes-de-diseno/?persona=marta`);
    await luis.getByRole("button", { name: "Imprimir" }).waitFor();
    await luis.pdf({ path: path.join(process.env.TRY_PICTURES, "cover.pdf"), preferCSSPageSize: true });
    await luis.getByText("En el lomo").click();
    await luis.pdf({ path: path.join(process.env.TRY_PICTURES, "spine.pdf"), preferCSSPageSize: true });
    await luis.screenshot({ path: path.join(process.env.TRY_PICTURES, "spine.png"), fullPage: true });
  }
  step("another person with one press, and the list");
} finally {
  await browser.close();
  await forget();
  if (refused) rmSync(refused, { recursive: true, force: true });
  for (const left of [folder, path.join(path.dirname(WORK), "pictures", NAME), `${path.join(path.dirname(WORK), "pictures", NAME)}-steps.png`, path.join(PAGES, NAME), dataOf(NAME), `${dataOf(NAME)}.before`]) if (existsSync(left)) rmSync(left, { recursive: true, force: true });
}
