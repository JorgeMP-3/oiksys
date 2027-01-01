import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { firstTasks } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { rows } from "../test-support/operation-rows.mjs";
import { allow, choices, ok, refused, walk } from "../test-support/walk-operations.mjs";

const start = await companyWithApplications({ after });
const { ANA, OWNER } = await import("../test-support/tools.mjs");
const { AgentSearch } = await import("../src/agent-search.mjs"), { AgentHome } = await import("../src/agent-home.mjs");
const { AgentGuides } = await import("../src/agent-guides.mjs"), { PrivatePages } = await import("../src/private-pages.mjs");
const search = "oiksys.search@1", home = "oiksys-home.read@1", next = "appointments.next@1";
const make = "appointments.make@1", move = "appointments.move@1", pages = "oiksys-pages.draft@1";

async function enter(address, who) {
  const signIn = await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" });
  const cookie = signIn.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
  return async (url, method = "GET", data) => {
    const reply = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(data) });
    return { status: reply.status, body: await reply.json() };
  };
}

test("Every operation · the portal and its applications", async t => {
  const wire = connector(), company = await start({ wire, pageDrafts: true });
  t.after(company.close);
  const { address, db, pieces, visits, calendar } = company;
  const owner = await enter(address, "dueno"), member = await enter(address, "empleado");
  const grant = (user_id, app, action, clients = "*") => ({ kind: "persona", user_id, app, action, clients });
  const [a, b] = await firstTasks(owner, first => [grant(OWNER, "plane-tasks", "leer"), grant(ANA, "plane-tasks", "leer", [first])]);
  const path = "/api/admin/permisos", { version } = ok(await owner(path));
  ok(await owner(path, "PUT", { version, changes: [OWNER, ANA].flatMap(id => [
    grant(id, "mcp", "editar"), grant(id, "appointments", "leer"), grant(id, "appointments", "editar"),
    grant(id, "campaigns", "leer"), grant(id, "campaigns", "aprobar"), grant(id, "context", "leer"), grant(id, "context", "editar"),
  ]) }));
  for (const [id, api, name] of [[OWNER, owner, "marta"], [ANA, member, "luis"]]) {
    ok(await owner("/api/tareas/_key/people/" + id, "PUT", { account: name + "@example.test" }));
    ok(await api("/api/tareas/_key/me", "PUT", { key: "plane_api_" + name }));
  }
  const today = visits.today(), day = n => new Date(Date.parse(today + "T12:00Z") + n * 86400_000).toISOString().slice(0, 10);
  for (const [client, name] of [[a, "Lectura"], [b, "Oculta"]]) {
    visits.make({ id: randomUUID(), client, date: today, time: "09:15", reason: "Visita " + name }, OWNER);
    visits.make({ id: randomUUID(), client, date: day(1), time: "11:00", reason: "Próxima " + name }, OWNER);
    const picture = randomUUID();
    pieces.keep({ id: picture, client, small: { bytes: Buffer.from("s") }, picture: { bytes: Buffer.from("p"), width: 30, height: 40 } }, OWNER);
    pieces.make({ id: randomUUID(), client, name: "Cartel " + name, due: day(1), picture, file: "cartel.jpg" }, OWNER);
    ok(await owner(`/api/bff/v1/clients/${client}/context/${randomUUID()}`, "PUT", { version: 0, title: "Horario " + name, text: "Los martes." }));
  }
  const connect = async (id, api) => {
    const agent = await wire.connect(db, id);
    agent.areas.mcp = "write";
    await allow(api, agent, search, home, "plane-tasks.mine@1", next, make, move, pages);
    return agent;
  };
  const agent = await connect(ANA, member), other = await connect(OWNER, owner);
  const f = { db, wire, agent, api: member, owner };
  await t.test("every installed choice and every offered operation has a row", async () => {
    const { operations, changes, not_allowed } = ok(await wire.ask(agent, "app-reads/v1/list"));
    const lines = await choices(member, agent);
    const ids = [...operations, ...changes, ...(not_allowed ?? [])].map(item => item.id).filter(Boolean);
    assert.deepEqual(ids.sort(), lines.map(line => line.id).filter(id => !id.startsWith("oiksys")).sort());
    for (const { id } of lines) assert.ok(rows.has(id) || [...rows.values()].some(row => row.line === id), id);
  });
  // Only consent and scope are under test. Allow repeated questions without wall-clock sleeps.
  for (const [type, name] of [[AgentHome, "look"], [AgentSearch, "find"], [AgentGuides, "find"]]) {
    const original = type.prototype[name];
    t.mock.method(type.prototype, name, function (given) { this.may = () => true; return original.call(this, given); });
  }
  const ask = (action, data) => who => wire.ask(who, "app-reads/v1/" + action, data);
  const find = words => ask("search", { words }), look = ask("home"), guide = ask("guides", { words: "cliente nuevo" });
  const appointment = client => ask("read", { operation: next, client });
  const visible = body => {
    assert.ok(!JSON.stringify(body).includes(b));
    assert.doesNotMatch(JSON.stringify(body), /Oculta|Plazuela/);
  };
  const shared = (query, marker) => async () => assert.match(JSON.stringify(ok(await query(other))), marker);
  const filtered = (query, marker, colleague = shared(query, marker), restore = "*") => {
    const none = answer => assert.doesNotMatch(JSON.stringify(ok(answer)), marker);
    return { ask: query, restore, hidden: async () => visible(ok(await query(agent))), colleague,
      lost: none, off: answer => { none(answer); assert.ok(answer.body.disabled.length); },
      allowed: body => { visible(body); assert.match(JSON.stringify(body), marker); } };
  };
  const privateTasks = async () => {
    assert.doesNotMatch(JSON.stringify(ok(await look(agent))), /presupuesto de la estantería/);
    assert.match(JSON.stringify(ok(await look(other))), /presupuesto de la estantería/);
  };
  const change = (operation, input) => {
    const prepare = client => who => wire.ask(who, "proposals/v1/prepare", { operation, input: { client, ...input } });
    const onlyMine = async () => assert.deepEqual(ok(await owner("/api/bff/v1/proposals")).proposals, []);
    return { ask: prepare(a), hidden: async () => refused(await prepare(b)(agent)), colleague: onlyMine, allowed: onlyMine };
  };
  const state = () => calendar.prepare("SELECT total_changes() AS n").get().n;
  const before = state();
  await walk(t, "desk", { ...f, outside: state }, {
    how_to_in_oiksys: { ask: guide, colleague: shared(guide, /abrir=alta/),
      allowed: body => { assert.ok(body.guides.length); assert.ok(!body.found.some(item => item.url.includes("abrir=alta"))); } },
    search_oiksys: { ask: find("horario"), hidden: async () => visible(ok(await find("oculta")(agent))),
      colleague: shared(find("oculta"), /Horario Oculta/),
      allowed: body => assert.ok(body.found.some(row => row.title === "Horario Lectura")) },
    my_home: { ask: look, hidden: async () => visible(ok(await look(agent))), colleague: privateTasks,
      allowed: body => assert.ok(body.day.some(slot => slot.client.id === a)) },
    "plane-tasks.search@1": filtered(find("transportista"), /Llamar al transportista/, async () => {
      assert.deepEqual(ok(await find("presupuesto")(agent)).found, []);
      await shared(find("presupuesto"), /Revisar el presupuesto/)();
    }, [a]),
    "plane-tasks.home@1": filtered(look, /Llamar al transportista/, privateTasks, [a]),
    [next]: { ask: appointment(a), hidden: async () => refused(await appointment(b)(agent)),
      colleague: shared(appointment(a), /09:15|11:00/), allowed: body => assert.ok(body.items.some(row => row.client.id === a)) },
    "appointments.search@1": filtered(find("visita"), /Visita Lectura/),
    "appointments.home@1": filtered(look, /09:15/),
    [make]: change(make, { date: day(4), time: "10:00", reason: "Recoger el cartel" }),
    [move]: change(move, { from_date: day(1), from_time: "11:00", date: day(3), time: "10:00" }),
    "campaigns.search@1": filtered(find("cartel"), /Cartel Lectura/),
    "campaigns.home@1": filtered(look, /Cartel Lectura/, async () => {
      assert.doesNotMatch(JSON.stringify(ok(await look(other))), /Cartel Lectura/);
    }),
  });
  assert.equal(state(), before);
  await t.test("the portal shows each person their own change record", async () => {
    const record = "/api/bff/v1/agent-reads";
    const own = ok(await member(record)), theirs = ok(await owner(record));
    assert.deepEqual(own.changes.lines.map(line => line.change).sort(), [make, move]);
    assert.deepEqual(theirs.changes.lines, []);
    assert.ok(own.asked.lines.every(line => line.agent.id === agent.id));
  });

  let duringBuild;
  const original = PrivatePages.prototype.ask;
  t.mock.method(PrivatePages.prototype, "ask", function (given) {
    this.build = async () => {
      if (duringBuild) return duringBuild();
      return { state: "ready", script: "const label=1", style: ".sheet{color:red}" };
    };
    return original.call(this, given);
  });
  const page = (action, input = {}) => ask("pages", { action, input });
  const source = { title: "Etiquetas", purpose: "Imprimir etiquetas", files: { "App.tsx": "export function App(){return null}", "es.ts": "export default {}" } };
  const { id, revision } = ok(await page("write", source)(agent));
  const unknown = async query => {
    const answer = await query(other);
    assert.equal(answer.status, 400);
    assert.equal(answer.body.error.code, "invalid_draft");
    assert.doesNotMatch(JSON.stringify(answer.body), /Etiquetas|App.tsx/);
  };
  const edit = page("write", { id, base: revision, title: "Etiquetas nuevas" });
  await walk(t, "pages", f, {
    list_pages: { ask: page("list"), colleague: async () => assert.deepEqual(ok(await page("list")(other)).drafts, []),
      allowed: body => assert.deepEqual(body.drafts.map(draft => draft.id), [id]) },
    read_page: { ask: page("read", { id }), colleague: () => unknown(page("read", { id })),
      allowed: body => assert.deepEqual(body.files, source.files) },
    write_page: { ask: edit, colleague: () => unknown(edit),
      allowed: body => assert.equal(body.title, "Etiquetas nuevas") },
  });

  await t.test("write_page · a cut during compilation keeps the last working preview", async () => {
    const saved = async () => (await db.query("SELECT revision, displayed, script, style, state FROM oiksys_private_pages WHERE id=$1", [id]))[0];
    const before = await saved(), fresh = await wire.connect(db, agent.person_id);
    assert.equal(before.state, "ready");
    await allow(member, fresh, pages);
    duringBuild = () => {
      Object.assign(fresh, { ended_at: 1_800_000_400, ended_by: "person" });
      return { state: "ready", script: "const label=2", style: ".sheet{color:blue}" };
    };
    refused(await page("write", { id, base: before.revision, title: "Etiquetas del lunes" })(fresh));
    assert.equal(fresh.ended_by, "person");
    const after = await saved();
    // The source is saved for retry before compilation starts. Only the displayed version is published.
    assert.notEqual(after.revision, before.revision);
    assert.equal(after.state, "busy");
    assert.deepEqual([after.displayed, after.script, after.style], [before.displayed, before.script, before.style]);
    await unknown(page("read", { id }));
  });
});
