// Makes the pages that are in the place from the beginning (pages/): each one from the template of the kit, with its own
// files on top, and what somebody already wrote in it, with its days counted from today.
import { spawnSync, spawn } from "node:child_process";
import { cpSync, existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { WORK } from "./paths.mjs";

const SEEDS = path.join(import.meta.dirname, "pages"), HERE = `http://127.0.0.1:${process.env.PORT ?? 4393}`;
const run = (command, args) => new Promise((resolve, reject) => {
  const child = spawn(command, args, { stdio: ["ignore", "ignore", "inherit"] });
  child.once("close", (code) => (code === 0 ? resolve() : reject(new Error(`${command} ${args.join(" ")}: ${code}`))));
});
for (let i = 0; i < 60 && spawnSync("curl", ["-sf", `${HERE}/salud`]).status !== 0; i++) await wait(250);

await Promise.all(readdirSync(SEEDS).map(async (name) => {
  const from = path.join(SEEDS, name), manifest = JSON.parse(readFileSync(path.join(from, "oiksys-modulo.json"), "utf8"));
  if (!existsSync(path.join(WORK, name))) {
    const scope = manifest.datos_propios?.alcance;
    await run("sh", [path.join(import.meta.dirname, "devkit.sh"), "crear", name, "--titulo", manifest.titulo, ...(scope ? ["--completo", "--alcance", scope] : [])]);
  }
  cpSync(from, path.join(WORK, name), { recursive: true, filter: (file) => path.basename(file) !== "rows.json" });
  await run(process.execPath, [path.join(import.meta.dirname, "show.mjs"), name]);
  if (!existsSync(path.join(from, "rows.json"))) return;
  const api = `${HERE}/api/m/${name}/notes`, headers = { "x-oiksys-sim-persona": "bea", "content-type": "application/json" };
  if ((await (await fetch(api, { headers })).json()).notes.length) return; // they are there: people have been using it
  const day = (n) => (n === null ? null : new Date(Date.now() + n * 86400000).toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" }));
  for (const row of JSON.parse(readFileSync(path.join(from, "rows.json"), "utf8"))) {
    const text = JSON.stringify({ ...row, from: day(row.from), until: day(row.until), back: day(row.back) });
    const answer = await fetch(api, { method: "POST", headers, body: JSON.stringify({ text }) });
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
  }
  await run(process.execPath, [path.join(import.meta.dirname, "show.mjs"), "--look", name]); // its pictures, with the rows
}));
