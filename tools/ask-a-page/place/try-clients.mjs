// A page whose rows belong to a client, as two people who do not see the same ones, and with one client that cannot be
// read. On a page of its own, that it takes away at the end. It uses the browser of the place.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import path from "node:path";
import { chromium } from "playwright-core";
import { BROWSER, PAGES, SOCKET, WORK, dataOf } from "./paths.mjs";

const NAME = `ensayo-clientes-${process.pid}`, folder = path.join(WORK, NAME), here = import.meta.dirname, HERE = `http://127.0.0.1:${process.env.PORT ?? 4393}`;
const APP = `import { useCapability } from "@oiksys/client";
import { Button } from "@oiksys/ui";
import es from "./es";
import { useClientRecords } from "./records";

export function App() {
  const clients = useCapability("bff.clientes", {});
  const { records, missing, error, add, change, remove } = useClientRecords<{ n: number; note: string }>(clients.status === "ready" ? clients.data.clients : null);
  if (error) return <p>{es.down.title}</p>;
  if (!records || clients.status !== "ready") return <p>{es.title}</p>;
  return (
    <main>
      {clients.data.clients.map((client) => <Button key={client.id} onClick={() => add(client, { n: 1, note: "keep" })}>{client.name}</Button>)}
      <ul>{records.map((one) => <li key={one.id}>{one.client.name} = {one.n} {one.note}<Button aria-label={"+" + one.client.name} onClick={() => change(one.id, { n: one.n + 1 })}>+</Button><Button aria-label={"-" + one.client.name} onClick={() => remove(one.id)}>-</Button></li>)}</ul>
      <p>{missing.length > 0 && "Falta: " + missing.map((client) => client.name).join(", ")}</p>
    </main>
  );
}
`;
const STEPS = `export default async function (page, as) {
  await page.getByRole("button", { name: "Autoescuela Timón" }).click();
  await page.getByText("Autoescuela Timón = 1 keep").waitFor();
  const luis = await as("luis");
  await luis.getByRole("button", { name: "Obrador Lumbre" }).waitFor();
  if (await luis.getByText("Autoescuela Timón").count()) throw new Error("Luis does not have it");
}
`;
const browser = await chromium.connect(readFileSync(BROWSER, "utf8"));
try {
  execFileSync("sh", [path.join(here, "devkit.sh"), "crear", NAME, "--titulo", "Ensayo", "--completo", "--alcance", "cliente"], { encoding: "utf8" });
  writeFileSync(path.join(folder, "src/App.tsx"), APP);
  writeFileSync(path.join(folder, "steps.mjs"), STEPS);
  const file = path.join(folder, "oiksys-modulo.json");
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), capacidades: [{ id: "bff.clientes", version: "1" }], permisos: ["anuncios:leer"] }));
  console.log(execFileSync(process.execPath, [path.join(here, "show.mjs"), NAME], { encoding: "utf8" }).split("\n")[0]);

  const context = await browser.newContext(), open = async (who) => { const page = await context.newPage(); page.setDefaultTimeout(8000); await page.goto(`${HERE}/m/${NAME}/?persona=${who}`); return page; };
  const luis = await open("luis"), bea = await open("bea");
  await bea.getByRole("button", { name: "Obrador Lumbre" }).click();
  await bea.getByText("Obrador Lumbre = 1 keep").waitFor();
  await bea.getByRole("button", { name: "Autoescuela Timón" }).click();
  await bea.getByText("Autoescuela Timón = 1 keep").waitFor();
  await luis.getByText("Obrador Lumbre = 1 keep").waitFor();
  await luis.getByRole("button", { name: "+Obrador Lumbre" }).click();
  await bea.getByText("Obrador Lumbre = 2 keep").waitFor();
  assert.equal(await luis.getByText("Timón").count(), 0);
  console.log("✔ what one writes of a client reaches whoever has that client, and nobody else");

  const { clients } = await (await fetch(`${HERE}/api/bff/v1/clientes`, { headers: { "x-oiksys-sim-persona": "bea" } })).json();
  const { id } = clients.find((client) => client.name === "Autoescuela Timón");
  await bea.route((url) => url.searchParams.get("cliente") === id, (route) => route.fulfill({ status: 503, contentType: "application/json", body: "{}" }));
  await bea.getByText("Falta: Autoescuela Timón").waitFor();
  await bea.reload();
  await bea.getByText("Falta: Autoescuela Timón").waitFor();
  await bea.getByText("Obrador Lumbre = 2 keep").waitFor();
  assert.equal(await bea.getByText("Autoescuela Timón = ").count(), 0);
  await bea.unrouteAll();
  await bea.getByText("Autoescuela Timón = 1 keep").waitFor();
  assert.equal(await bea.getByText("Falta").count(), 0);
  await bea.getByRole("button", { name: "-Autoescuela Timón" }).click();
  await bea.getByText("Autoescuela Timón = ").waitFor({ state: "detached" });
  await bea.getByText("Obrador Lumbre = 2 keep").waitFor();
  console.log("✔ a client that cannot be read is named, the others are there, and it comes back by itself");
} finally {
  await browser.close();
  await new Promise((resolve) => request({ socketPath: SOCKET, path: "/forget", method: "POST" }, (r) => r.resume().on("end", resolve)).end(JSON.stringify({ name: NAME })));
  for (const left of [folder, path.join(path.dirname(WORK), "pictures", NAME), path.join(PAGES, NAME), dataOf(NAME), `${dataOf(NAME)}.before`]) if (existsSync(left)) rmSync(left, { recursive: true, force: true });
}
