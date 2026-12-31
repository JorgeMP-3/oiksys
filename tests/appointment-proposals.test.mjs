// One appointment, in a company with Citas and no outside program. The portal, its passes, Citas and the person's session are real.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithAppointments, firstDay } from "../test-support/company-with-appointments.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithAppointments({ after }, { own: { name: "Agencia Tejado" } });
const { ANA, OWNER } = await import("../test-support/tools.mjs");
const MOVE = "appointments.move@1", LIST = "/api/bff/v1/proposals", AGENTS = "/api/bff/v1/agents", APP = "/api/citas/v1/";
const TODAY = "2030-01-08", NEXT = "2030-01-15", NAME = "Obrador Lumbre", REASON = "Fotos del obrador";
const slot = { client: NAME, date: NEXT, time: "12:00" }, hidden = { status: 404, body: { error: { code: "not_found" } } };
const grant = (action, clients, app = "appointments") => ({ kind: "persona", user_id: ANA, action, app, clients });

async function open(t) {
  const wire = connector(), company = await start({ wire, day: () => TODAY, now: () => new Date(2030, 0, 8, 8).getTime() });
  t.after(company.close);
  const { address, db, visits } = company;
  const enter = async (who) => {
    const signIn = await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" });
    const cookie = signIn.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
    const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
    return async (url, method = "GET", data, csrf = csrf_token) => {
      const response = await fetch(address + url, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf }, body: JSON.stringify(data) });
      return { status: response.status, body: await response.json() };
    };
  };
  const owner = await enter("dueno"), member = await enter("empleado"), { client, put } = await firstDay(owner);
  const a = (await client(NAME)).id, b = (await client("Cocinas Brizal")).id, id = randomUUID();
  await put([grant("leer", [a], "clientes"), grant("leer", [a]), grant("editar", [a]), grant("editar", "*", "mcp")]);
  visits.make({ id, client: a, date: TODAY, time: "10:00", reason: REASON }, OWNER);
  visits.make({ id: randomUUID(), client: b, date: TODAY, time: "10:00", reason: "Privada" }, OWNER);
  const agent = await wire.connect(db, ANA, { program: "Codex" });
  agent.areas.mcp = "write";
  const { proposals } = (await member(AGENTS)).body.agents[0], choice = proposals.find(one => one.id === MOVE);
  assert.equal(choice.allowed, false);
  const consent = (method) => member(AGENTS + "/" + agent.id + "/proposals/" + choice.stamp, method);
  const prepare = (more = {}) => wire.ask(agent, "proposals/v1/prepare", { operation: MOVE, input: { ...slot, ...more } });
  assert.deepEqual(await prepare(), hidden);
  assert.equal((await consent("PUT")).status, 200);
  const lists = async (as = member) => (await as(LIST)).body.proposals;
  const yes = (one, as = member, csrf) => as(LIST, "POST", { id: one.id, decision: "approve", seen: one.seen }, csrf);
  const ready = async (more) => {
    const result = await prepare(more);
    assert.equal(result.status, 200, JSON.stringify(result.body));
    return (await lists())[0];
  };
  const turn = async enabled => {
    const path = "/api/admin/config", { version } = (await owner(path)).body;
    assert.equal((await owner(path, "PUT", { version, values: { "agent_program.appointments": enabled } })).status, 200);
  };
  const ended = async () => {
    for (const limit = Date.now() + 15_000; ; ) {
      const [one] = await lists();
      if (one.state === "ended" || one.parts[0].reason === "program_off") return one.parts[0];
      if (Date.now() > limit) assert.fail(JSON.stringify(one));
      await new Promise(resolve => setTimeout(resolve, 50));
    }
  };
  return { company, wire, agent, visits, db, id, a, b, owner, member, put, consent, prepare, lists, yes, ready, ended, turn };
}

test("Citas prepares only the current slot, the reason is for the person, and two devices move once", async t => {
  const { wire, agent, visits, db, id, a, owner, member, prepare, lists, yes, ended } = await open(t);
  const offered = (await wire.ask(agent, "app-reads/v1/list")).body;
  assert.deepEqual([offered.operations, offered.changes.map(one => [one.id, one.app])], [[], [[MOVE, "Citas"]]]);
  for (const more of [{ id }, { revision: 1 }, { decision: "approve" }, { reason: "Cambia la hora" }, { date: "2030-02-29" }, { client: "Obrador\u200B Lumbre" }])
    assert.equal((await prepare(more)).status, 400);
  for (const [extra, reason] of [[{ time: "24:00" }, "invalid_slot"], [{ time: "1\u200B:00" }, "invalid_slot"], [{ from_date: TODAY }, "invalid_slot"], [{ date: TODAY, time: "10:00" }, "same_slot"],
    [{ date: TODAY, time: "07:59" }, "past_slot"], [{ from_date: TODAY, from_time: "11:00" }, "no_appointment"]])
    assert.equal((await prepare(extra)).body.reason, reason);
  const second = randomUUID();
  visits.make({ id: second, client: a, date: TODAY, time: "10:00", reason: "Otra cita" }, OWNER);
  assert.equal((await prepare()).body.reason, "ambiguous_slot");
  visits.cancel({ id: second, revision: 0 });
  // An internal move never depends on the client's project in another program.
  const link = (version, plane_project_id) => owner("/api/admin/client-registry/" + a, "PATCH", { version, plane_project_id });
  assert.equal((await link(1, randomUUID())).status, 200);
  const result = await prepare();
  assert.equal(result.body.result, "prepared");
  assert.doesNotMatch(JSON.stringify(result), /Fotos|Privada/);
  assert.equal(result.body.subject, "del martes 8 a las 10:00 al martes 15 de enero de 2030 a las 12:00");
  assert.equal((await prepare()).body.error.code, "already_proposed");
  const [one] = await lists();
  assert.deepEqual([one.state, one.leaves, one.subject, one.parts[0].client, one.parts[0].items], ["prepared", null, result.body.subject,
    { id: a, name: NAME }, [{ title: REASON, who: [], labels: [], due: null }]]);
  const [part] = await db.query("SELECT needs FROM oiksys_proposal_parts");
  assert.deepEqual(JSON.parse(part.needs), [{ id: a, does: true, project: null }]);
  assert.deepEqual(await lists(owner), []);
  assert.equal((await yes(one, owner)).status, 404);
  assert.equal((await yes(one, member, "wrong")).status, 403);
  assert.equal((await yes({ ...one, seen: "different" })).status, 409);
  assert.equal(visits.find(id).revision, 0);
  assert.equal((await link(2, null)).status, 200);
  assert.deepEqual((await Promise.all([yes(one), yes(one)])).map(r => r.status).sort(), [200, 404]);
  const final = await ended();
  assert.deepEqual([final.state, final.outcome, final.made], ["done", ["done"], 1]);
  const [visit] = (await member(APP + "lista?desde=" + NEXT)).body.items;
  assert.deepEqual([visit.id, visit.time, visit.revision], [id, "12:00", 1]);
  assert.deepEqual(await db.query("SELECT person_id FROM oiksys_proposal_log WHERE event='done'"), [{ person_id: ANA }]);
  assert.equal(visits.find(id).made_by, OWNER, "the original author stays");
});

test("no other client, no action without current edit access and consent, no agent when the company turns Citas off", async t => {
  const { wire, agent, visits, id, a, b, member, put, consent, prepare, lists, yes, ready, turn } = await open(t);
  for (const client of [b, "Cocinas Brizal", "Nobody"]) assert.deepEqual(await prepare({ client }), hidden);
  const one = await ready();
  await turn(false);
  assert.deepEqual((await wire.ask(agent, "app-reads/v1/list")).body.disabled, ["Citas"]);
  assert.deepEqual(await prepare({ client: b }), hidden);
  assert.equal((await prepare()).body.error.code, "program_off");
  assert.equal((await lists())[0].disabled, true);
  assert.equal((await yes(one)).body.error.code, "program_off");
  await turn(true);
  for (const [action, app] of [["leer", "clientes"], ["leer"], ["editar"]]) {
    await put([grant(action, [b], app)]);
    assert.deepEqual(await prepare(), hidden);
    assert.deepEqual(await lists(), []);
    assert.equal((await yes(one)).status, 404);
    await put([grant(action, [a], app)]);
  }
  assert.equal((await consent("DELETE")).status, 200);
  assert.deepEqual(await lists(), []);
  assert.equal((await consent("PUT")).status, 200);
  assert.equal((await yes(one)).status, 404, "a new grant cannot revive a previous yes");
  const another = await ready({ time: "13:00" });
  assert.equal((await member(AGENTS + "/" + agent.id, "DELETE")).status, 200);
  assert.deepEqual(await lists(), []);
  assert.equal((await yes(another)).status, 404);
  assert.equal(visits.find(id).revision, 0);
});

for (const [lost, reason, revoke] of [
  ["the consent", "access", async ({ consent }) => assert.equal((await consent("DELETE")).status, 200)],
  ["the company switch", "program_off", ({ turn }) => turn(false)],
  ["the agent's write access", "access", ({ agent }) => { agent.areas.mcp = "read"; }],
  // This is the only client the person has in Citas. Losing it also removes the last effective grant.
  ["edit permission", "access", ({ put, b }) => put([grant("editar", [b])])],
  ["the client", "access", ({ put, b }) => put([grant("leer", [b], "clientes")])],
]) test("losing " + lost + " while the client lists are in flight prevents the approved move", async t => {
  const session = await open(t), { visits, id, ready, yes, ended } = session;
  const one = await ready(), before = visits.find(id), ask = globalThis.fetch;
  let identity, lists = 0, revoked = false;
  // Hold back the last list until any concurrent /me has answered and access has been withdrawn.
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const answer = ask(url, options);
    if (String(url).endsWith("/identity/v1/me")) identity = answer;
    if (String(url).includes("/permisos/v1/clientes?")) {
      await answer;
      if (++lists === 2) {
        await identity;
        await revoke(session);
        revoked = true;
      }
    }
    return answer;
  });
  assert.equal((await yes(one)).status, 200);
  const part = await ended();
  assert.equal(revoked, true);
  assert.deepEqual(visits.find(id), before);
  assert.deepEqual([part.state, part.reason, part.outcome], reason === "program_off"
    ? ["waiting", reason, null] : ["stopped", reason, ["none"]]);
});

test("what only lacks «Permitir» is named as in Mi perfil, never what the person may not do, and a name allows nothing", async t => {
  const { wire, agent, a, member, put, consent, prepare, turn } = await open(t), READ = "appointments.next@1";
  const HOME = "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó", SEARCH = "Buscar en OikSys lo mismo que encuentro yo", SEE = "Ver la fecha y hora de la próxima cita de un cliente", CHANGE = "Preparar un cambio de día u hora de una cita";
  const list = async () => (await wire.ask(agent, "app-reads/v1/list")).body, read = operation => wire.ask(agent, "app-reads/v1/read", { operation, client: NAME });
  /** What the agent hears, which has to be what its person sees with «Permitir». */
  const named = async () => {
    const { reads = [], proposals = [] } = (await member(AGENTS)).body.agents[0], heard = ((await list()).not_allowed ?? []).map(one => one.purpose);
    assert.deepEqual(heard, [...reads, ...proposals].filter(one => !one.allowed && !one.disabled).map(one => one.purpose));
    return heard;
  };
  assert.equal((await consent("DELETE")).status, 200);
  assert.deepEqual(await list(), { operations: [], changes: [], not_allowed: [{ app: "Inicio", purpose: HOME }, { app: "Búsqueda", purpose: SEARCH }, { app: "Citas", purpose: SEE }, { app: "Citas", purpose: CHANGE }] });
  assert.deepEqual(await named(), [HOME, SEARCH, SEE, CHANGE]);
  assert.deepEqual([await prepare(), await read(READ), await read("nobody.has@1")], [hidden, hidden, hidden]);
  // A connection that only reads, a person who may only see, and one who may not even see.
  agent.areas.mcp = "read";
  assert.deepEqual(await named(), [HOME, SEARCH, SEE]);
  agent.areas.mcp = "write";
  await put([grant("editar", [])]);
  assert.deepEqual(await named(), [HOME, SEARCH, SEE]);
  await put([grant("leer", [])]);
  assert.deepEqual(await named(), [HOME, SEARCH]);
  await put([grant("leer", [a]), grant("editar", [a])]);
  // Turned off by the company: only with something of it allowed is it said, and apart.
  await turn(false);
  assert.deepEqual(await named(), [HOME, SEARCH]);
  assert.doesNotMatch(JSON.stringify(await list()), /Citas/);
  await turn(true);
  assert.equal((await consent("PUT")).status, 200);
  assert.deepEqual([await named(), (await list()).changes.map(one => one.id)], [[HOME, SEARCH, SEE], [MOVE]]);
  assert.deepEqual(await read(READ), hidden);
  await turn(false);
  assert.deepEqual([await named(), (await list()).disabled], [[HOME, SEARCH], ["Citas"]]);
});

test("moving even to the same target, cancelling or recording arrival stops the change and says why", async t => {
  const { visits, id, a, member, ready, yes, ended } = await open(t);
  for (const [n, reason] of ["appointment_moved", "appointment_arrived", "appointment_cancelled"].entries()) {
    const time = String(12 + n) + ":00", one = await ready({ time });
    if (n === 0) visits.move({ id, revision: 0, date: NEXT, time });
    if (n === 1) visits.arrive({ id, revision: 2, done: true }, OWNER);
    if (n === 2) visits.cancel({ id, revision: 4 });
    const before = visits.find(id);
    assert.equal((await yes(one)).status, 200);
    const part = await ended();
    assert.deepEqual([part.state, part.reason, part.outcome], ["stopped", reason, ["none"]]);
    assert.deepEqual(visits.find(id), before);
    await member(LIST, "POST", { id: one.id, decision: "read" });
    if (n === 0) visits.move({ id, revision: 1, date: TODAY, time: "11:00" });
    if (n === 1) visits.arrive({ id, revision: 3, done: false }, OWNER);
  }
  assert.equal(visits.next(a), null);
});

test("a whole morning of changes fits, what is full is said with its number, and deciding one makes room", { timeout: 120_000 }, async t => {
  const { wire, agent, db, member, consent, prepare, lists } = await open(t);
  const at = n => ({ time: String(8 + Math.floor(n / 4)).padStart(2, "0") + ":" + ["00", "15", "30", "45"][n % 4] }), full = more => ({ status: 429, body: { error: { code: "proposal_limit" }, ...more } });
  const discard = async one => assert.equal((await member(LIST, "POST", { id: one.id, decision: "discard" })).status, 200);
  for (let n = 0; n < 10; n++) assert.equal((await prepare(at(n))).status, 200, String(n));
  assert.deepEqual(await prepare(at(10)), full({ reason: "waiting_agent", waiting: 10 }));
  // Another agent of the same person has its own, until there are fifteen of all of them.
  const other = await wire.connect(db, ANA, { program: "Claude Code" });
  other.areas.mcp = "write";
  const { proposals } = (await member(AGENTS)).body.agents.find(({ id }) => id === other.id), more = input => wire.ask(other, "proposals/v1/prepare", { operation: MOVE, input: { ...slot, ...input } });
  assert.equal((await member(`${AGENTS}/${other.id}/proposals/${proposals.find(({ id }) => id === MOVE).stamp}`, "PUT")).status, 200);
  for (let n = 10; n < 15; n++) assert.equal((await more(at(n))).status, 200, String(n));
  assert.deepEqual(await more(at(15)), full({ reason: "waiting", waiting: 15 }));
  const all = await lists();
  assert.equal(all.length, 15);
  await discard(all.at(-1));
  assert.equal((await more(at(15))).status, 200);
  for (const one of (await lists()).filter(({ id }) => all.slice(0, 10).some(old => old.id === id))) await discard(one);
  // Two at the same moment: one of them hears why, and that it is not a limit that lasts.
  const two = await Promise.all([prepare(at(16)), prepare(at(17))]);
  assert.deepEqual(two.map(({ status }) => status).sort(), [200, 429]);
  assert.deepEqual(two.find(({ status }) => status === 429), full({ reason: "one_at_a_time" }));
  // The one of the day does not go away by deciding what waits.
  for (const one of (await lists()).slice(-1)) await discard(one);
  const already = async () => (await db.query("SELECT count(*)::int AS n FROM oiksys_proposals WHERE connection_id=$1", [agent.id]))[0].n;
  assert.equal(await already(), 11);
  await db.query(`INSERT INTO oiksys_proposals (id, person_id, connection_id, generation, program, grant_id, operation, digest, named, made, decided, result)
    SELECT gen_random_uuid(), person_id, connection_id, generation, program, grant_id, operation, digest, named, made, made, 'discarded'
    FROM (SELECT * FROM oiksys_proposals WHERE connection_id=$1 LIMIT 1) one, generate_series(12, 39)`, [agent.id]);
  assert.equal((await prepare(at(20))).status, 200);
  assert.equal(await already(), 40);
  assert.deepEqual(await prepare(at(21)), full({ reason: "day" }));
  assert.equal((await more(at(21))).status, 200, "the other one goes on");
});

test("a client is read by the part of its name that a person says, whole in the answer, and one that is not theirs is the same as none", async t => {
  const { wire, agent, member, owner, put, a, b } = await open(t), READ = "appointments.next@1", read = client => wire.ask(agent, "app-reads/v1/read", { operation: READ, client });
  const none = { status: 404, body: { error: { code: "not_found" }, reason: "no_client" } }, { client } = await firstDay(owner);
  // Without consent nothing is said of a name.
  assert.deepEqual([await read("Lumbre"), await read("Nadie")], [hidden, hidden]);
  const { reads } = (await member(AGENTS)).body.agents[0];
  assert.equal((await member(`${AGENTS}/${agent.id}/reads/${reads.find(({ id }) => id === READ).stamp}`, "PUT")).status, 200);
  for (const said of [NAME, "lumbre", "el obrador LUMBRE".slice(3), a]) {
    const { status, body } = await read(said);
    assert.deepEqual([status, body.client, body.items.map(one => one.client)], [200, NAME, [{ id: a, name: NAME }]], said);
  }
  for (const said of ["Cocinas Brizal", "Brizal", b, "Nadie", "umbre", "Lu"]) assert.deepEqual(await read(said), none, said);
  // With nothing written, whose it is is said too. And a part that is of two is of nobody.
  const cafe = (await client("Café de la Plazuela")).id;
  await put([grant("leer", [a, cafe], "clientes"), grant("leer", [a, cafe])]);
  assert.deepEqual([(await read("la Plazuela")).body.client, (await read("la plazuela")).body.items], ["Café de la Plazuela", []]);
  const second = (await client("Flores de la Plazuela")).id;
  await put([grant("leer", [a, cafe, second], "clientes"), grant("leer", [a, cafe, second])]);
  assert.deepEqual(await read("la Plazuela"), none);
  assert.equal((await read("Café de la Plazuela")).body.client, "Café de la Plazuela");
});

test("a newly occupied time stops the move, and only the person sees the clash on a new proposal", async t => {
  const { visits, id, b, member, prepare, lists, ready, yes, ended } = await open(t);
  const one = await ready(), other = randomUUID();
  visits.make({ id: other, client: b, date: NEXT, time: "12:00", reason: "Privada" }, OWNER);
  assert.equal((await yes(one)).status, 200);
  const part = await ended();
  assert.deepEqual([part.state, part.reason, part.outcome], ["stopped", "slot_taken", ["none"]]);
  assert.equal(visits.find(id).revision, 0);
  assert.equal((await member(LIST, "POST", { id: one.id, decision: "read" })).status, 200);

  const result = await prepare(), [another] = await lists();
  assert.equal(result.body.subject, one.subject);
  assert.doesNotMatch(JSON.stringify(result), /otra cita|Privada|Brizal/);
  assert.match(another.parts[0].items[0].title, /otra cita a las 12:00/);
  assert.doesNotMatch(JSON.stringify(another), /Privada|Brizal/);
  for (const hidden of [other, b]) assert.equal(JSON.stringify(another).includes(hidden), false);
  assert.equal((await yes(another)).status, 200);
  assert.deepEqual((await ended()).outcome, ["done"]);
  assert.deepEqual([visits.find(id).revision, visits.find(other).revision], [1, 0]);
});

test("an agent pass cannot write and a live approval binds both the original and new appointment", async t => {
  const { wire, visits, id, a, b, member, ready, yes, ended } = await open(t);
  for (const path of ["propuesta", "aprobada", "hecha"]) assert.equal((await member(APP + path, "POST", {})).status, 404);
  let denied = [];
  wire.gateway = async (url, options) => {
    const body = JSON.parse(options.body), ask = async (path, data) => {
      const response = await fetch(new URL(APP + path, url), { ...options, body: JSON.stringify(data) });
      denied.push(response.status);
    };
    if (body.input) {
      await ask("propuesta", { input: { ...body.input, client: b } });
      for (const path of ["aprobada", "lista", "mover", "inicio", "anular"]) await ask(path, { id, revision: 0, ...slot });
    } else {
      await ask("aprobada", { ...body, id: randomUUID() });
      for (const extra of [{ time: "12:01" }, { revision: 1 }, { id: randomUUID() }, { client: b }])
        await ask("aprobada", { ...body, do: { ...body.do, ...extra } });
      await ask("mover", body.do);
    }
    return fetch(url, options);
  };
  const request = await ready({ from_date: TODAY, from_time: "10:00" });
  assert.equal(request.parts[0].client.id, a);
  assert.equal((await yes(request)).status, 200);
  assert.deepEqual((await ended()).outcome, ["done"]);
  assert.deepEqual(denied, Array(12).fill(403));
  assert.equal(visits.find(id).revision, 1);
});

test("a lost answer followed by another move never writes again, even if the person loses access", async t => {
  const { wire, visits, id, b, put, ready, yes, ended } = await open(t);
  let times = 0;
  wire.gateway = async (url, options) => {
    const response = await fetch(url, options);
    if (url.endsWith("/aprobada") && ++times === 1) {
      await response.arrayBuffer();
      visits.move({ id, revision: 1, date: NEXT, time: "17:15" });
      await put([grant("leer", [b])]);
      throw new TypeError("lost reply");
    }
    return response;
  };
  assert.equal((await yes(await ready())).status, 200);
  const part = await ended();
  assert.deepEqual([times, part.state, part.reason, part.outcome, part.items, part.client], [1, "stopped", "access", ["done"], null, null]);
  assert.deepEqual([visits.find(id).time, visits.find(id).revision], ["17:15", 2]);
});

for (const { name, launch, context, wide } of browsers()) test(name + " · the appointment as its person sees it in Inicio and in Citas",
  { skip: launch ? false : "the engine is not installed", timeout: 90_000 }, async t => {
    const { company, visits, id, b, ready } = await open(t), shots = process.env.OIKSYS_SHOTS;
    visits.make({ id: randomUUID(), client: b, date: NEXT, time: "12:00", reason: "Privada" }, OWNER);
    await ready();
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
      const row = page.locator('[data-key^="changes:"] .ok-row-main'), panel = page.locator(".ok-panel.is-changes");
      const press = async target => { await target.focus(); await page.keyboard.press("Enter"); };
      const shot = async state => {
        if (!shots) return;
        for (const [width, height] of wide ? [[3440, 1409], [1280, 720], [1440, 900]] : [[390, 844]]) {
          await page.setViewportSize({ width, height });
          for (const mode of ["dark", "light"]) {
            await page.evaluate(value => { document.documentElement.dataset.theme = value; document.documentElement.dataset.okMode = value; }, mode);
            await page.emulateMedia({ colorScheme: mode });
            await page.screenshot({ path: `${shots}/${state}-${width}-${mode}.png` });
          }
        }
      };
      await press(row);
      const text = await panel.innerText();
      for (const what of [NAME, REASON, "10:00", "12:00", "a tu nombre"]) assert.ok(text.includes(what), text);
      assert.match(text, /otra cita a las 12:00/);
      assert.doesNotMatch(text, /Sin nadie|Sin fecha|Plane|Privada|Brizal/);
      assert.equal(visits.find(id).revision, 0);
      await shot("review");
      await press(panel.getByRole("button", { name: "Mover la cita", exact: true }));
      await panel.getByRole("heading", { name: "Cita movida", exact: true }).waitFor();
      await page.locator('[data-key^="app:appointments:"]').filter({ hasText: REASON }).waitFor({ state: "detached" });
      assert.equal(writes.filter(path => path === LIST).length, 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot("moved");
      await press(panel.getByRole("button", { name: "Entendido" }));
      await panel.waitFor({ state: "detached" });
      await page.goto(company.address + "/citas/?item=" + id);
      await page.locator(".cit-day li[aria-current]").getByText("12:00").waitFor();
      assert.equal(visits.find(id).revision, 1);
      await ready({ time: "15:00" });
      await page.goto(company.address + "/");
      await press(row);
      visits.make({ id: randomUUID(), client: b, date: NEXT, time: "15:00", reason: "Privada" }, OWNER);
      await press(panel.getByRole("button", { name: "Mover la cita", exact: true }));
      await panel.getByText(/Alguien ha apuntado otra cita a esa hora/).waitFor();
      assert.doesNotMatch(await panel.innerText(), /Privada|Brizal/);
      assert.equal(visits.find(id).revision, 1);
      await shot("taken");
      await press(panel.getByRole("button", { name: "Entendido" }));
      await panel.waitFor({ state: "detached" });
      await ready({ time: "16:00" });
      await page.goto(company.address + "/");
      await press(row);
      visits.cancel({ id, revision: 1 });
      await press(panel.getByRole("button", { name: "Mover la cita", exact: true }));
      await panel.getByText("Alguien ha anulado la cita.").waitFor();
      assert.equal(visits.find(id), null);
    });
  });
