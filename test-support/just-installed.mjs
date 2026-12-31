// A company the day it is installed: the roles and the settings the installer writes (deploy/server/oiksys), an owner, one
// more person, a guest and the owner's initial grants. No clients or applications yet. The examples come with those, so
// what only goes wrong on the first day is not seen in them. To look at it: `PORT=4395 node test-support/just-installed.mjs`.
import { randomBytes } from "node:crypto";
import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { tempDir } from "./tmp.mjs";
import { searchWaits } from "./search-waits.mjs";

const ROLES = fileURLToPath(new URL("../deploy/server/roles.json", import.meta.url));
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8"/></svg>';

/**
 * The folder of the installation, as the installer leaves it. The company is invented.
 * @param {{ applications?: string[], outside?: Record<string, string>, signIn?: Record<string, string[]>, packages?: Record<string, string>, own?: object, mcpUrl?: string }} [o]  `applications`, the ones of `deploy/` it also has, or of the folder in `packages`. `outside` and `signIn`, the addresses accepted for each one that goes out. `own`, what this company adds to its `installation`. `mcpUrl`, the address for the agents, if that door is open
 */
export async function writeSite(dir, { applications = [], outside = {}, signIn = {}, packages = {}, own = {}, mcpUrl } = {}) {
  await mkdir(join(dir, "public/brand"), { recursive: true });
  await copyFile(ROLES, join(dir, "roles.json"));
  // As `add-app` does, for the two roles of the team.
  for (const name of applications) {
    await cp(fileURLToPath(new URL(`../${packages[name] ?? "deploy/" + name}/oiksys-modulo.json`, import.meta.url)), join(dir, "modules", name, "oiksys-modulo.json"));
    const { agent_operations = [] } = JSON.parse(await readFile(join(dir, "modules", name, "oiksys-modulo.json"), "utf8"));
    const instances = Object.fromEntries(agent_operations.map(op => [op.id + "@" + op.version, randomBytes(16).toString("hex")]));
    const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
    await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { ...roles.applications, [name]: { roles: ["admin", "member"], ...(agent_operations.length ? { read_instances: instances } : {}), ...(outside[name] ? { outside: outside[name] } : {}), ...(signIn[name] ? { sign_in: signIn[name] } : {}) } } }));
  }
  const site = { title: "{company} {MARCA}", issuesEnabled: false, ...(mcpUrl ? { mcpUrl } : {}), installation: { origin: "https://portal.example", login: "https://login.example",
    name: "Gestoría Alameda", logo: "/brand/logo.svg", theme: "oiksys", secondFactor: false, ...own } };
  for (const [file, text] of Object.entries({ "site.json": JSON.stringify(site), "news.json": '{"items":[]}', "theme.css": "", "public/brand/logo.svg": LOGO, "public/brand/favicon.svg": LOGO }))
    await writeFile(join(dir, file), text);
}

/**
 * Prepares the installation and gives what starts a company in it, as many as are asked for, each with its own database.
 * The portal reads its installation once, so nothing of it can be loaded in this process before.
 * @param {{ after: (fn: () => unknown) => void }} t
 * @param {{ applications?: string[], outside?: Record<string, string>, timeZone?: string, own?: object, mcpUrl?: string }} [o]  as in writeSite(); `timeZone`, the one of the company
 */
export async function justInstalled(t, { applications = [], outside, signIn, packages, timeZone = "Europe/Madrid", own = {}, mcpUrl } = {}) {
  const dir = await tempDir(t, "just-installed-"), dist = join(dir, "portal");
  await writeSite(dir, { applications, outside, signIn, packages, mcpUrl, own: { timeZone, ...own } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  const { startWorkshop } = await import("../deploy/workshop/server.mjs"), { build } = await import("../src/build.mjs");
  await build(dist);
  return (options) => startWorkshop({ port: 0, dist, ...options, config: { searchWaits, ...options?.config }, justInstalled: true });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const closers = [], start = await justInstalled({ after: (fn) => closers.push(fn) });
  const company = await start({ port: Number(process.env.PORT ?? 4395), host: process.env.HOST });
  console.log(`A company just installed: ${company.address}/  (its owner; the other person, /__entrar?quien=empleado. Stop with Ctrl+C)`);
  const stop = async () => { await company.close(); for (const close of closers) await close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
