// The agent of a person reads the guides that this person has in Ayuda (oiksys.agent-guides.v1): the same ones, with the same steps, and no other.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { connector } from "../test-support/connected-agents.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs"), { guidesFor } = await import("../src/agent-guides.mjs"), { default: CAMPAIGNS } = await import("../deploy/campaigns/server/es.mjs");
const { helpPage } = await import("../src/render-help.mjs"), { SITE } = await import("../src/installation.mjs"), { tempDir } = await import("../test-support/tmp.mjs");
const { answersOf } = await import("../public/_frame/v1/search-help.js"), { default: T } = await import("../public/_frame/v1/es-work.js"), { default: H } = await import("../public/_frame/v1/es-help.js"), { default: PEOPLE } = await import("../public/_frame/v1/es-admin-people.js");
const [OWNER, READER] = [randomUUID(), randomUUID()], FIND = "/internal/app-reads/v1/guides", HIDDEN = { error: { code: "not_found" } };

async function office(t) {
  // The page of Ayuda, as the build writes it.
  const dist = await tempDir(t, "guides-");
  await mkdir(dist + "/next/guias", { recursive: true });
  await writeFile(dist + "/next/guias/index.html", helpPage({ site: SITE, lockup: "" }));
  const wire = connector(), f = await company(t, { names: { [OWNER]: "Marta Roble", [READER]: "Nora Vidal" }, search: true, wire, dist }), here = await f.client("Obrador Lumbre");
  await f.give(OWNER, [here], "clientes.leer", "context.leer"); await f.give(READER, here, "clientes.leer", "context.leer");
  const agents = async (person, clients) => {
    const { version } = (await f.as(OWNER, "GET", "/api/admin/permisos")).body;
    assert.equal((await f.as(OWNER, "PUT", "/api/admin/permisos", { version, changes: [{ kind: "persona", user_id: person, app: "mcp", action: "leer", clients }] })).status, 200);
  };
  for (const person of [OWNER, READER]) await agents(person, "*");
  const find = async (agent, words, more = {}) => { f.clock.now += 3_000; return f.agent(agent.person_id, undefined, { path: FIND, connection: agent.id, program: agent.program, words, ...more }); };
  return { ...f, wire, dist, agents, find };
}

test("who may add a client is told how, in the words of the screen, and who may not hears of no such button", async t => {
  const f = await office(t), boss = await f.wire.connect(f.db, OWNER), other = await f.wire.connect(f.db, READER);
  // Nobody has allowed anything to either of them.
  const { status, body, stored } = await f.find(boss, "cliente nuevo"), [first] = body.found ?? [];
  assert.deepEqual([status, stored, body?.schema_version], [200, "private, no-store", "oiksys.agent-guides.v1"]);
  assert.deepEqual([first.title, first.opens, first.url], ["Añadir un cliente en Clientes", { name: "Abrir Clientes", url: "/next/clientes/" }, "/next/guias/?abrir=alta"]);
  assert.ok(first.steps[0].includes(`«${T.clients.new}»`) && first.steps[1].includes(`«${T.clients.form.create}»`), first.steps.join(" "));
  const [share] = (await f.find(boss, "quitar cliente")).body.found;
  assert.deepEqual([share.title, share.opens.url], ["Dar o quitar un cliente a alguien", "/equipo/"]);
  for (const name of [PEOPLE.clients.change, PEOPLE.clients.give, PEOPLE.clients.take]) assert.ok(share.steps.join(" ").includes(`«${name}»`), name);
  const hers = (await f.find(other, "cliente nuevo")).body;
  // She is told who does it, as Ayuda tells her.
  assert.deepEqual(hers.found.map(({ title, steps }) => [title, steps[0]]), [["Pedir un cliente nuevo, o uno que no ves", "Díselo a quien administra: cómo se llama y quién lo tiene que ver."]]);
  assert.deepEqual((await f.find(other, "añadir cliente")).body.found, hers.found);
  assert.doesNotMatch(JSON.stringify(hers), /«Nuevo cliente»|Añadir un cliente|Dar o quitar|Administración/);
  // What comes for her is what Ayuda has for her.
  assert.ok(hers.guides.includes("Falta algo que deberías ver") && hers.guides.length < body.guides.length);
  // It is asked with the permissions of this moment: no longer administering, the button is not there either.
  await f.agents(READER, []);
  assert.deepEqual((({ status, body }) => ({ status, body }))(await f.find(other, "instalar iPhone")), { status: 404, body: HIDDEN });
  // And nothing of anybody is written nor given.
  assert.deepEqual(await f.db.query("SELECT operation FROM oiksys_app_reads"), []);
  assert.doesNotMatch(JSON.stringify([body, hers]), /Marta|Nora|Lumbre/);
});

test("a guide is found by its title, by other words and by a step, and what is not a question is refused", async t => {
  const f = await office(t), agent = await f.wire.connect(f.db, READER), ids = async words => (await f.find(agent, words)).body.found?.map(({ url }) => url.split("=")[1]);
  assert.deepEqual([await ids("¿Instalarlo en un iPhone?"), await ids("teléfono Safari"), await ids("relámpago")], [["iphone"], ["iphone"], []]);
  for (const words of ["", "a", "x".repeat(101), "dos\nlíneas", "iPho\u200bne", 7]) assert.equal((await f.find(agent, words)).status, 400, String(words));
  assert.equal((await f.find(agent, "iPhone", { client: "x" })).status, 400);
  let last; for (let i = 0; i < 12; i++) { last = await f.agent(agent.person_id, undefined, { path: FIND, connection: agent.id, program: agent.program, words: "iPhone" }); }
  assert.equal(last.status, 429);
  Object.assign(agent, { ended_at: 1, ended_by: "person" });
  assert.equal((await f.find(agent, "iPhone")).status, 404);
});

test("with a permission that changes while the guides are read, none is given, and the next call goes by the new one", async t => {
  const f = await office(t), here = await f.client("Pan de Ayer"), agent = await f.wire.connect(f.db, READER), file = f.dist + "/next/guias/index.html", html = await readFile(file, "utf8");
  // The page is a pipe: whoever reads it waits, with the person already looked at, until it is written here.
  await rm(file); execFileSync("mkfifo", [file]);
  const asked = f.find(agent, "iPhone"), pipe = await open(file, "w");
  await f.give(READER, here, "clientes.leer");
  await pipe.writeFile(html); await pipe.close();
  const { status, body } = await asked;
  assert.deepEqual([status, body.found, body.error.code], [503, undefined, "unavailable"]);
  await rm(file); await writeFile(file, html);
  assert.equal((await f.find(agent, "iPhone")).status, 200);
});

test("a piece and the tasks of the team have a guide where they are, for whoever can do it", () => {
  const about = { guides: [], tools: {}, projects: {}, issues: false }, item = (id, own = {}) => ({ id, label: id, href: `/${id}/`, ...own });
  const of = (can, ...items) => answersOf(about, { can, catalogue: [{ id: "applications", items }] }, null), names = (guides, words) => guidesFor(guides, words).map(({ id }) => id);
  const uploads = of(["pieces"], item("campaigns")), looks = of([], item("campaigns"));
  assert.deepEqual([names(uploads, "subir cartel"), names(looks, "subir cartel")], [["pieza"], []]);
  const steps = uploads.find(({ id }) => id === "pieza").steps.join(" ");
  for (const name of [CAMPAIGNS.upload, CAMPAIGNS.form.save, CAMPAIGNS.another(2)]) assert.ok(steps.includes(`«${name}»`), name);
  const [all, own, none] = [of([], item("plane-tasks", { teamProjects: "https://plane.example/projects/" })), of([], item("plane-tasks")), of([])].map(guides => guides.find(({ id }) => id === "tareas")?.steps.join(" "));
  assert.ok(all.includes(`«${T.all.teamTasks}»`) && own.includes("salen solo las que tienes tú") && !own.includes(T.all.teamTasks) && none === undefined);
  assert.deepEqual(names(of([], item("plane-tasks")), "tareas atrasadas equipo"), ["tareas"]);
  assert.equal(new Set(Object.keys(H.answers)).size, Object.keys(H.answers).length);
});
