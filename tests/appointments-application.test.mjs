import assert from "node:assert/strict";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { addDays, book, localDay, Refused } from "../deploy/appointments/server/book.mjs";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { tempDir } from "../test-support/tmp.mjs";
import { execFileSync } from "node:child_process";

const [ana, bea] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"], TODAY = "2026-12-28";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, all = new Set(["cl_a", "cl_b"]), none = new Set();
const can = { edit: all, arrive: all };
const visits = (day = () => TODAY) => book(new DatabaseSync(":memory:"), { retention: 30, day });
const refused = (status) => (error) => error instanceof Refused && error.status === status;

test("an appointment is written once, is seen only with its client and leaves Inicio when somebody says that they have come", () => {
  const app = visits(), one = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: " Primera clase " };
  assert.deepEqual(app.make(one, ana), { id: id(1) });
  assert.deepEqual(app.make(one, ana), { id: id(1) }, "the same press again");
  assert.throws(() => app.make({ ...one, time: "10:00" }, ana), refused(409));
  app.make({ id: id(2), client: "cl_b", date: TODAY, time: "08:00", reason: "Ensayo" }, bea);
  app.make({ id: id(3), client: "cl_a", date: addDays(TODAY, 3), time: "17:00", reason: "Segunda clase" }, ana);
  assert.deepEqual(app.home({ reads: all, can }).items.map(({ title, client }) => [title, client]), [["08:00 · Ensayo", { id: "cl_b" }], ["09:15 · Primera clase", { id: "cl_a" }]]);
  assert.deepEqual(app.home({ reads: new Set(["cl_a"]), can: { ...can, arrive: none } }).items, [{ id: id(1), title: "09:15 · Primera clase", due: TODAY, client: { id: "cl_a" } }]);

  assert.deepEqual(app.arrive({ id: id(1), revision: 0, done: true }, ana), { revision: 1, done: true });
  assert.throws(() => app.arrive({ id: id(1), revision: 0, done: true }, bea), refused(409), "somebody pressed first");
  assert.throws(() => app.arrive({ id: id(1), revision: 1, done: false }, bea), refused(403), "only who said it takes it back");
  assert.throws(() => app.arrive({ id: id(3), revision: 0, done: true }, ana), refused(404), "not before the day");
  assert.deepEqual(app.home({ reads: all, can }).items.map((row) => row.id), [id(2)]);
  assert.deepEqual(app.record("cl_a"), { schema_version: "oiksys-work.v1", client_id: "cl_a", items: [
    { label: "Última cita", text: "28 dic · 09:15 · Primera clase" }, { label: "Próxima cita", text: "31 dic · 17:00 · Segunda clase" }] });
  assert.deepEqual(app.arrive({ id: id(1), revision: 1, done: false }, ana), { revision: 2, done: false });

  const week = app.list({ from: TODAY, reads: new Set(["cl_a"]), can: { edit: none, arrive: all }, person: bea });
  assert.deepEqual(week.items.map((one) => [one.id, one.can]), [[id(1), ["llegada"]], [id(3), []]]);
  app.cancel({ id: id(3), revision: 0 });
  assert.equal(app.find(id(3)), null);
  assert.throws(() => app.cancel({ id: id(3), revision: 0 }), refused(404));
});

test("an appointment that was cancelled does not come back when somebody asks for it again", () => {
  let day = TODAY;
  const app = visits(() => day), one = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" };
  app.make(one, ana);
  app.cancel({ id: id(1), revision: 0 });
  for (const again of [one, { ...one, time: "10:00" }]) assert.throws(() => app.make(again, ana), refused(410));
  assert.equal(app.find(id(1)), null);
  assert.deepEqual(app.make({ ...one, id: id(2) }, ana), { id: id(2) }, "another one at the same time is another one");
  // What is kept of it goes with the rest of its day, and is not counted as an appointment.
  day = addDays(TODAY, 30);
  app.forget();
  assert.throws(() => app.make(one, ana), refused(410));
  day = addDays(TODAY, 31);
  assert.equal(app.forget(), 1);
  assert.deepEqual(app.make(one, ana), { id: id(1) });
});

test("what does not make sense is refused, and what is older than the declared time goes", () => {
  let day = TODAY;
  const app = visits(() => day), good = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" };
  for (const wrong of [{ id: "1" }, { client: "a" }, { date: "2026-02-30" }, { date: "28/12/2026" }, { time: "24:00" }, { reason: " " }, { reason: "x".repeat(121) }, { reason: null }])
    assert.throws(() => app.make({ ...good, ...wrong }, ana), refused(422), JSON.stringify(wrong));
  for (const wrong of [{ from: "ayer" }, { days: 32 }, { days: 1.5 }]) assert.throws(() => app.list({ from: TODAY, reads: all, can, person: ana, ...wrong }), refused(422));
  app.make(good, ana);
  day = addDays(TODAY, 30);
  assert.equal(app.forget(), 0);
  day = addDays(TODAY, 31);
  assert.equal(app.forget(), 1);
  assert.equal(localDay(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
});

test("the portal takes the package as it is, and offers it in Inicio and beside a client", async (t) => {
  const dir = await tempDir(t, "citas-"), site = new URL("../deploy/workshop/", import.meta.url).pathname, app = join(dir, "modules/appointments");
  await cp(site, dir, { recursive: true });
  await mkdir(app, { recursive: true });
  await cp(new URL("../deploy/appointments/oiksys-modulo.json", import.meta.url), join(app, "oiksys-modulo.json"));
  const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { appointments: { roles: roles.roles.map((role) => role.id).filter((one) => one !== "client") } } }));
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import { ROUTES, INSTALLED } from "./src/modules.mjs"; console.log(JSON.stringify([ROUTES, INSTALLED.get("appointments").manifest.interfaz]))`],
    { cwd: new URL("..", import.meta.url), encoding: "utf8", env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(out.trim().split("\n").at(-1)), [[{ id: "appointments", path: "citas", page: true, health: "/api/citas/salud", protected: "/api/citas/v1/lista", timeout: 5 }],
    { menu: true, inicio: "/api/citas/v1/inicio", cliente: "/api/citas/v1/cliente" }]);
});

test("Inicio writes the names that an application does not know, only of the clients this person sees, and asks for them only then", async () => {
  const app = { id: "appointments", href: "/citas/", home: "/api/citas/v1/inicio", label: "Citas", icon: "apps" }, data = { can: [], sources: ["app:appointments"], catalogue: [{ id: "applications", items: [app] }] };
  const rowsOf = async (items, clients) => {
    const asked = [], read = async (url) => {
      asked.push(url);
      if (url === app.home) return { schema_version: "oiksys-work.v1", items };
      if (!clients) throw new Error("down");
      return { clients };
    };
    const rows = await homeReads({ data, read, pages: {} }).sources["app:appointments"]();
    return [rows.map(({ client }) => client?.name ?? null), asked.length, rows.map(({ context }) => context)];
  };
  const item = (id, client) => ({ id, title: id, client }), names = [{ id: "cl_a", name: "Coral del Puerto" }];
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a" }), item("2", { id: "cl_z" }), item("3", null), item("4", { id: "cl_a", name: "Suyo" }), { ...item("5", { id: "cl_a" }), context: "Aula 2" }], names),
    [["Coral del Puerto", "", null, "Suyo", "Coral del Puerto"], 2, ["Coral del Puerto", "", "", "", "Coral del Puerto · Aula 2"]], "and where the row is read");
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a", name: "Suyo" })], names), [["Suyo"], 1, [""]]);
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a" })], null), [[""], 2, [""]], "without the names, the row is there");
});
