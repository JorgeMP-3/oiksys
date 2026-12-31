// What a page of the agent does in its frame, at the real address: a form, a copy and a print work, and a download, a link and
// what it wanted to remember say why not, to whoever is looking and to the agent. On a page of its own, that it takes away.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { inside } from "./frame.mjs";
import { ADDRESS, PAGES, SOCKET, WORK, dataOf } from "./paths.mjs";

const NAME = `ensayo-marco-${process.pid}`, folder = path.join(WORK, NAME), here = import.meta.dirname;
const APP = `import { useState } from "react";
import { useCapability } from "@oiksys/client";
import { Button, Input, Label } from "@oiksys/ui";
import es from "./es";
import { useRecords } from "./records";

export function App() {
  const me = useCapability("bff.my-name", {}), team = useCapability("bff.my-team", {});
  const { records, add } = useRecords<{ text: string }>();
  const [text, setText] = useState(""), [copied, setCopied] = useState(false);
  if (me.status !== "ready" || team.status !== "ready" || !records) return <p>{es.title}</p>;
  return (
    <main>
      <h1>Hola, {me.data.name}</h1>
      <p>{"Equipo: " + team.data.people.map((one) => one.name).join(", ")}</p>
      <form onSubmit={async (e) => { e.preventDefault(); await add({ text }); setText(""); }}><Label>Apunte<Input value={text} onChange={(e) => setText(e.target.value)} /></Label></form>
      <ul>{records.map((one) => <li key={one.id}>{one.text}</li>)}</ul>
      <Button onClick={async () => { await navigator.clipboard.writeText("Cliente\\tHoras\\nObrador Lumbre\\t3"); setCopied(true); }}>{copied ? "Copiado" : "Copiar"}</Button>
      <Button onClick={() => window.print()}>Imprimir</Button>
      <a download="horas.csv" href="data:text/csv,Horas">Descargar</a>
      <a href="https://example.com/">Fuera</a>
      <Button onClick={() => localStorage.setItem("last", "1")}>Recordar</Button>
    </main>
  );
}
`;
const STEPS = `export default async function (page) {
  await page.getByLabel("Apunte").fill("De prueba");
  await page.getByLabel("Apunte").press("Enter");
  await page.getByText("De prueba").waitFor();
  await page.getByRole("button", { name: "Copiar" }).click();
  await page.getByRole("button", { name: "Copiado" }).waitFor();
  await page.getByRole("link", { name: "Descargar" }).click();
}
`;
let browser;
try {
  execFileSync("sh", [path.join(here, "devkit.sh"), "crear", NAME, "--titulo", "Ensayo", "--completo", "--alcance", "herramienta"], { encoding: "utf8" });
  writeFileSync(path.join(folder, "src/App.tsx"), APP);
  writeFileSync(path.join(folder, "steps.mjs"), STEPS);
  const file = path.join(folder, "oiksys-modulo.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), capacidades: ["bff.my-name", "bff.my-team"].map((id) => ({ id, version: "1" })) }));
  const shown = spawnSync(process.execPath, [path.join(here, "show.mjs"), NAME], { encoding: "utf8" }), said = shown.stdout + shown.stderr;
  assert.equal(shown.status, 0, said);
  assert.match(said, /⚠ .*no se pueden descargar ficheros.*separadas por tabuladores/s);
  console.log("✔ ./show tells the agent what its page does that the frame stops, and what to use instead");

  browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${new URL(ADDRESS).hostname} ${process.env.PLACE_WAY ?? "127.0.0.2"}`] });
  const context = await browser.newContext({ locale: "es-ES", viewport: { width: 1280, height: 800 }, permissions: ["clipboard-read"] });
  const open = async (who) => { const page = await context.newPage(); page.setDefaultTimeout(9000); await page.goto(`${ADDRESS}/m/${NAME}/?persona=${who}`); return inside(page); };
  const luis = await open("luis"), other = await open("nora");
  await luis.getByRole("heading", { name: "Hola, Luis Pardo" }).waitFor();
  await other.getByRole("heading", { name: "Hola, Nora Vidal" }).waitFor();
  assert.doesNotMatch(await luis.getByText("Equipo: ").innerText(), /invent|Ana|Bruno/);
  await luis.around.bringToFront();
  await luis.getByLabel("Apunte").fill("De Luis");
  await luis.getByLabel("Apunte").press("Enter");
  await luis.getByText("De Luis").waitFor();
  assert.equal(await luis.getByText("De prueba").count(), 0, "what the steps wrote was in a copy");
  await other.around.bringToFront();
  await other.getByText("De Luis").waitFor();
  console.log("✔ each tab knows who is looking, and a form saves with Enter for everybody");

  await luis.around.bringToFront();
  await luis.getByRole("button", { name: "Copiar" }).click();
  await luis.getByRole("button", { name: "Copiado" }).waitFor();
  assert.equal(await luis.around.evaluate(() => navigator.clipboard.readText()), "Cliente\tHoras\nObrador Lumbre\t3");
  const sheet = luis.around.waitForSelector("iframe.caja-papel", { state: "attached" });
  await luis.getByRole("button", { name: "Imprimir" }).click();
  const paper = await (await sheet).contentFrame();
  await paper.getByText("De Luis").waitFor({ state: "attached" });
  assert.equal(await paper.getByText("La ves como").count(), 0, "the bar does not go on the paper");
  console.log("✔ a copy arrives whole, and what is printed is the page without the bar");

  for (const [press, words] of [["Descargar", "Desde esta página no se pueden descargar ficheros."], ["Fuera", "Esta página no puede abrir otra dirección."], ["Recordar", "Lo que esta página recuerda en este navegador se pierde al cerrarla."]]) {
    await luis.getByText(press, { exact: true }).click();
    const notice = luis.around.locator(".caja-aviso", { hasText: words });
    await notice.waitFor();
    const { y, height } = await notice.boundingBox();
    assert.ok(y >= 0 && y + height <= 800, `${press}: it is seen without scrolling`);
  }
  if (process.env.TRY_PICTURES) await luis.around.screenshot({ path: path.join(process.env.TRY_PICTURES, "frame.png") });
  await luis.getByText("De Luis").waitFor();
  assert.equal(new URL(luis.around.url()).pathname, `/m/${NAME}/`);
  console.log("✔ a download, another address and what it wanted to remember say why not, and the page stays");
} finally {
  await browser?.close();
  await new Promise((resolve) => request({ socketPath: SOCKET, path: "/forget", method: "POST" }, (r) => r.resume().on("end", resolve)).end(JSON.stringify({ name: NAME })));
  for (const left of [folder, path.join(path.dirname(WORK), "pictures", NAME), `${path.join(path.dirname(WORK), "pictures", NAME)}-steps.png`, path.join(PAGES, NAME), dataOf(NAME), `${dataOf(NAME)}.before`]) if (existsSync(left)) rmSync(left, { recursive: true, force: true });
}
