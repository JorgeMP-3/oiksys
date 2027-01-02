// One new appointment that an agent prepares, in a company with Citas and no outside program. What stops both changes, and the pass of each one, is also in appointment-proposals.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { agentOfAppointments, AGENTS, APP, hidden, lineOff, LIST, MAKE, MOVE, NAME, NEXT, OTHER, REASON, TODAY } from "../test-support/appointments-agent.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const DAY = "2030-01-14", WHY = "Cerrar el presupuesto", SAID = "el lunes 14 de enero a las 11:00", CLASH = "Coincidirá con otra cita a las 11:00.", UNSEEN = "Coincidirá con otra cita a las 11:00, que no puedes ver en Citas.";
const slot = { client: NAME, date: DAY, time: "11:00", reason: WHY }, { open, grant, ANA, OWNER } = await agentOfAppointments({ after }, MAKE, slot);
/** What there is of what the agent prepared for that client, whoever sees it. */
const noted = (visits, client) => visits.list({ from: TODAY, days: 7, reads: new Set([client]), can: { edit: new Set(), arrive: new Set() }, person: ANA }).items.filter(({ reason }) => reason === WHY);
/** What Citas has that day, as the person reads it there. */
const agenda = async (member) => (await member(APP + "lista?desde=" + DAY)).body.items;

test("for a visible appointment, explain the account permission before the agent's own consent", async t => {
  const { wire, agent, db, a, b, member, prepare, put, consent, turn } = await open(t);
  const list = async (one = agent) => (await wire.ask(one, "app-reads/v1/list")).body;
  const { reads, proposals } = (await member(AGENTS)).body.agents[0];
  const changes = proposals.filter(one => [MAKE, MOVE].includes(one.id)).map(({ app, purpose }) => ({ app, purpose }));
  const allow = async (id, method = "PUT") => assert.equal((await member(AGENTS + "/" + agent.id + "/reads/" + reads.find(one => one.id === id).stamp, method)).status, 200);
  assert.equal((await consent("DELETE")).status, 200);
  await put([grant("editar", [], "mcp")]);
  assert.equal((await list()).agent_read_only, undefined);
  await allow("appointments.next@1");
  const limited = await list();
  assert.deepEqual(limited.agent_read_only, { changes, search: false });
  assert.deepEqual([limited.changes, limited.missing_permissions, await prepare()], [[], undefined, hidden]);
  const other = await wire.connect(db, ANA);
  other.areas.mcp = "write";
  assert.equal((await list(other)).agent_read_only, undefined);
  // Names only come back on a separate, consented search. The list itself never names anybody.
  const ask = () => wire.ask(agent, "app-reads/v1/search", { words: "quién administra" });
  assert.deepEqual(await ask(), hidden);
  await allow("oiksys.search@1");
  assert.deepEqual((await list()).agent_read_only, { changes, search: true });
  const { administrators } = (await member("/api/bff/v1/administrators")).body;
  assert.ok(administrators.length);
  assert.deepEqual((await ask()).body.found, administrators.map(({ name }) => ({
    kind: "person", title: name, administers: true, url: "/next/guias/?abrir=falta"
  })));
  await allow("oiksys.search@1", "DELETE");
  assert.deepEqual(await ask(), hidden);
  assert.deepEqual((await list()).agent_read_only, { changes, search: false });
  await turn(false);
  assert.equal((await list()).agent_read_only, undefined);
  await turn(true);
  await put([grant("leer", [a, b], "clientes"), grant("editar", [b])]);
  assert.equal((await list()).agent_read_only, undefined, "no common client");
  await put([grant("editar", [])]);
  const both = await list();
  assert.deepEqual(both.agent_read_only, { changes, search: false });
  assert.deepEqual(both.missing_permissions, changes.map(row => ({ ...row, permission: "Apuntar y anular citas" })));
  await put([grant("editar", "*", "mcp"), grant("editar", [a])]);
  const next = await list();
  assert.equal(next.agent_read_only, undefined);
  assert.ok(next.not_allowed.some(one => one.id === MAKE));
  assert.equal((await consent("PUT")).status, 200);
  assert.equal((await prepare()).body.result, "prepared");
});

test("its person reads client, day, hour and what for, and one yes makes it once, noted by them", async t => {
  const { wire, agent, db, a, owner, member, prepare, lists, yes, ended } = await open(t);
  // A line of its own: whoever has allowed one of them has not allowed the other.
  assert.deepEqual((await member(AGENTS)).body.agents[0].proposals.filter(one => one.id.startsWith("appointments.")).map(one => [one.id, one.purpose, one.allowed]),
    [[MOVE, "Preparar un cambio de día u hora de una cita", false], [MAKE, "Preparar una cita nueva con un cliente", true]]);
  const { changes } = (await wire.ask(agent, "app-reads/v1/list")).body;
  assert.deepEqual([changes.map(one => one.id), Object.keys(changes[0].input)], [[MAKE], ["client", "date", "time", "reason", "both_at"]]);
  assert.deepEqual(await wire.ask(agent, "proposals/v1/prepare", { operation: MOVE, input: { client: NAME, date: DAY, time: "11:00" } }), lineOff("Preparar un cambio de día u hora de una cita"));
  for (const more of [{ id: randomUUID() }, { made_by: OWNER }, { from_date: TODAY }, { reason: undefined }, { reason: "  " }, { reason: "Cerrar \u202Eel presupuesto" }, { reason: "x".repeat(121) }, { time: undefined }, { date: "2030-02-29" }])
    assert.equal((await prepare(more)).status, 400, JSON.stringify(more));
  for (const [extra, reason] of [[{ time: "24:00" }, "invalid_slot"], [{ time: "9:00" }, "invalid_slot"], [{ date: TODAY, time: "08:00" }, "past_slot"], [{ date: "2030-01-07" }, "past_slot"]])
    assert.deepEqual([(await prepare(extra)).status, (await prepare(extra)).body.reason], [409, reason]);
  // The year is said when it is not this one.
  const later = await prepare({ date: "2031-01-06" });
  assert.equal(later.body.subject, "el lunes 6 de enero de 2031 a las 11:00");
  await member(LIST, "POST", { id: (await lists())[0].id, decision: "discard" });
  const { status, body } = await prepare();
  assert.deepEqual([status, body.result, body.operation, body.subject, body.clients], [200, "prepared", MAKE, SAID, [{ name: NAME, things: 1, without: false }]]);
  assert.equal((await prepare()).body.error.code, "already_proposed");
  const [one] = await lists();
  assert.deepEqual([one.state, one.leaves, one.subject, one.parts.length, one.parts[0].client, one.parts[0].items], ["prepared", null, SAID, 1, { id: a, name: NAME }, [{ title: WHY, who: [], labels: [], due: null }]]);
  assert.deepEqual([await lists(owner), (await yes(one, owner)).status, (await yes({ ...one, seen: "different" })).status, await agenda(member)], [[], 404, 409, []]);
  assert.deepEqual((await Promise.all([yes(one), yes(one)])).map(r => r.status).sort(), [200, 404]);
  const final = await ended(), made = await agenda(member);
  assert.deepEqual([final.state, final.outcome, final.made], ["done", ["done"], 1]);
  assert.deepEqual(made.map(({ client, date, time, reason, by, moved, arrived }) => ({ client, date, time, reason, by, moved, arrived })), [{ client: a, date: DAY, time: "11:00", reason: WHY, by: ANA, moved: null, arrived: false }]);
  assert.deepEqual(await db.query("SELECT person_id, operation, client_id FROM oiksys_proposal_log WHERE event='done'"), [{ person_id: ANA, operation: MAKE, client_id: a }]);
});

test("the agent says that the hour has another one before preparing, and only of a client that its person sees", async t => {
  const { visits, a, b, member, prepare, lists, yes, ended } = await open(t), seen = randomUUID(), secret = randomUUID();
  const refused = { status: 409, body: { error: { code: "refused" }, reason: "slot_busy" } };
  visits.make({ id: seen, client: a, date: DAY, time: "11:00", reason: REASON }, OWNER);
  // Nothing of the other one, and nothing waits. The hour has to be said again: another one, or any other word, is not a yes.
  for (const both_at of [undefined, "11:01", "sí"]) assert.deepEqual(await prepare({ both_at }), refused);
  assert.deepEqual(await lists(), []);
  assert.equal((await prepare({ time: "11:01" })).status, 200, "the same hour is the same minute");
  await member(LIST, "POST", { id: (await lists())[0].id, decision: "discard" });
  const both = await prepare({ both_at: "11:00" }), [one] = await lists();
  assert.deepEqual([both.status, both.body.subject], [200, SAID]);
  assert.doesNotMatch(JSON.stringify(both), /otra cita|coincid|Fotos/i);
  assert.deepEqual(one.parts[0].items, [{ title: WHY, notes: [CLASH], who: [], labels: [], due: null }]);
  assert.equal((await yes(one)).status, 200);
  assert.deepEqual((await ended()).outcome, ["done"]);
  assert.deepEqual((await agenda(member)).map(({ time, reason }) => [time, reason]).sort(), [["11:00", WHY], ["11:00", REASON]].sort());
  await member(LIST, "POST", { id: one.id, decision: "read" });

  // Of a client that this person does not see, only they read it. The agent has the same answer as if there was none, whatever it says.
  visits.make({ id: secret, client: b, date: DAY, time: "12:00", reason: "Privada" }, OWNER);
  const [taken, free] = [await prepare({ time: "12:00" }), await prepare({ time: "13:00" })];
  assert.deepEqual({ ...taken.body, id: null, until: null, subject: taken.body.subject.replace("12:00", "13:00") }, { ...free.body, id: null, until: null });
  const [warned, clean] = await lists();
  assert.deepEqual([warned.parts[0].items[0].notes, clean.parts[0].items[0].notes], [["Coincidirá con otra cita a las 12:00, que no puedes ver en Citas."], undefined]);
  for (const what of ["Privada", OTHER, b, secret]) assert.equal(JSON.stringify([taken, warned]).includes(what), false);
  await member(LIST, "POST", { id: warned.id, decision: "discard" });
  assert.deepEqual({ ...(await prepare({ time: "12:00", both_at: "12:00" })).body, id: null, until: null }, { ...taken.body, id: null, until: null });
  // With one of each, it says so because of the one that they see.
  visits.make({ id: randomUUID(), client: a, date: DAY, time: "12:00", reason: REASON }, OWNER);
  assert.deepEqual(await prepare({ time: "12:00", reason: "Otra cosa" }), refused);
});

test("two that wait for a time that a hidden client already has make one: the second says that there is another one now", async t => {
  const { visits, a, b, member, prepare, lists, yes } = await open(t);
  visits.make({ id: randomUUID(), client: b, date: DAY, time: "11:00", reason: "Privada" }, OWNER);
  assert.deepEqual([(await prepare()).status, (await prepare({ both_at: "11:00" })).status], [200, 200]);
  const [one, two] = await lists();
  assert.deepEqual([one, two].map(({ parts }) => parts[0].items[0].notes), [[UNSEEN], [UNSEEN]]);
  // Which ones were there is only for Citas.
  assert.doesNotMatch(JSON.stringify([one, two]), /others|seal/);
  const outcomes = [];
  for (const each of [one, two]) {
    assert.equal((await yes(each)).status, 200);
    let part;
    for (const limit = Date.now() + 15_000; !part; await new Promise(done => setTimeout(done, 50))) { assert.ok(Date.now() < limit); part = (await lists()).find(({ id, state }) => id === each.id && state === "ended")?.parts[0]; }
    outcomes.push([part.state, part.reason, part.outcome]);
    await member(LIST, "POST", { id: each.id, decision: "read" });
  }
  assert.deepEqual(outcomes, [["done", null, ["done"]], ["stopped", "slot_taken", ["none"]]]);
  assert.equal(noted(visits, a).length, 1);
  // Asked for again, the agent is told, because this one is of a client that its person sees.
  assert.equal((await prepare()).body.reason, "slot_busy");
});

test("an agent does not go through the agenda by asking hour by hour", async t => {
  const { visits, a, prepare } = await open(t), said = [];
  for (let hour = 10; hour < 21; hour++) visits.make({ id: randomUUID(), client: a, date: DAY, time: hour + ":00", reason: REASON }, OWNER);
  for (let hour = 10; hour < 21; hour++) { const { body } = await prepare({ time: hour + ":00" }); said.push(body.error.code === "refused" ? body.reason : `${body.error.code}, ${body.reason}`); }
  assert.deepEqual(said, [...Array(10).fill("slot_busy"), "proposal_limit, day"]);
});

test("a time that somebody takes, or that passes, between what is read and the yes makes nothing", async t => {
  let now = new Date(2030, 0, 8, 8).getTime();
  const { visits, a, b, member, prepare, ready, yes, ended } = await open(t, { now: () => now });
  for (const [reason, date, happens] of [["slot_taken", DAY, () => visits.make({ id: randomUUID(), client: b, date: DAY, time: "11:00", reason: "Privada" }, OWNER)],
    ["past_slot", TODAY, () => { now = new Date(2030, 0, 8, 11).getTime(); }]]) {
    const one = await ready({ date });
    happens();
    assert.equal((await yes(one)).status, 200);
    const part = await ended();
    assert.deepEqual([part.state, part.reason, part.outcome], ["stopped", reason, ["none"]]);
    assert.deepEqual(noted(visits, a), []);
    await member(LIST, "POST", { id: one.id, decision: "read" });
  }
  // Asked for again, the person reads what there is now.
  now = new Date(2030, 0, 8, 8).getTime();
  assert.equal((await prepare()).status, 200);
});

for (const [lost, reason, revoke] of [
  ["the consent", "access", async ({ consent }) => assert.equal((await consent("DELETE")).status, 200)],
  ["the company switch", "program_off", ({ turn }) => turn(false)],
  ["edit permission", "access", ({ put, b }) => put([grant("editar", [b])])],
  ["the client", "access", ({ put, b }) => put([grant("leer", [b], "clientes")])],
]) test("without " + lost + " nothing is made, neither with the yes given nor on its way", async t => {
  const session = await open(t), { member, prepare, lists, ready, yes, ended } = session, one = await ready(), ask = globalThis.fetch;
  let identity, asked = 0, revoked = false;
  // Citas asks first for the clients and last who it is: it is withdrawn between both.
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const answer = ask(url, options);
    if (String(url).endsWith("/identity/v1/me")) identity = answer;
    if (String(url).includes("/permisos/v1/clientes?")) { await answer; if (++asked === 2) { await identity; await revoke(session); revoked = true; } }
    return answer;
  });
  assert.equal((await yes(one)).status, 200);
  const part = await ended();
  assert.deepEqual([revoked, part.state, part.reason], reason === "program_off" ? [true, "waiting", reason] : [true, "stopped", reason]);
  assert.equal((await member(APP + "lista?desde=" + DAY)).body.items?.length ?? 0, 0);
  if (reason === "program_off") return;
  assert.equal((await prepare({ time: "12:00" })).status, 404);
  assert.equal((await lists()).filter(({ state }) => state === "prepared").length, 0);
});

test("the pass of one change is no good for the other, nor for anything that was not read", async t => {
  const { wire, visits, id, b, member, ready, yes, ended } = await open(t), denied = [];
  wire.gateway = async (url, options) => {
    const body = JSON.parse(options.body), ask = async (path, data) => { denied.push((await fetch(new URL(APP + path, url), { ...options, body: JSON.stringify(data) })).status); };
    if (body.input) {
      await ask("propuesta", { input: { ...body.input, client: b } });
      for (const path of ["aprobada", "lista", "mover", "anular"]) await ask(path, { id: randomUUID(), revision: 0, ...slot });
    } else {
      await ask("aprobada", { ...body, id: randomUUID() });
      for (const extra of [{ time: "11:01" }, { date: NEXT }, { reason: "Otra cosa" }, { client: b }, { id }]) await ask("aprobada", { ...body, do: { ...body.do, ...extra } });
      await ask("lista", { id: randomUUID(), ...slot });
    }
    return fetch(url, options);
  };
  assert.equal((await yes(await ready())).status, 200);
  assert.deepEqual((await ended()).outcome, ["done"]);
  assert.deepEqual(denied, Array(12).fill(403));
  assert.deepEqual([(await agenda(member)).length, visits.find(id).revision], [1, 0]);
});

test("a lost answer makes one, and one that somebody cancels meanwhile does not come back", async t => {
  const { wire, visits, a, member, ready, yes, ended } = await open(t);
  let times = 0;
  wire.gateway = async (url, options) => {
    const answer = await fetch(url, options);
    if (!url.endsWith("/aprobada") || ++times > 1) return answer;
    await answer.arrayBuffer();
    const [{ id }] = await agenda(member);
    visits.cancel({ id, revision: 0 }, OWNER);
    throw new TypeError("lost reply");
  };
  assert.equal((await yes(await ready())).status, 200);
  const part = await ended();
  assert.deepEqual([times, part.state, part.outcome], [2, "done", ["done"]]);
  const { items, cancelled } = (await member(APP + "lista?desde=" + DAY)).body;
  assert.deepEqual([items, cancelled.map(({ client, reason }) => [client, reason])], [[], [[a, WHY]]]);
});

for (const { name, launch, context } of browsers(["computer"]).filter(one => one.name.startsWith("chromium"))) test(name + " · it is read whole in Inicio, and it is in Citas after one yes",
  { skip: launch ? false : "the engine is not installed", timeout: 90_000 }, async t => {
    const { company, visits, a, b, ready } = await open(t), shots = process.env.OIKSYS_SHOTS;
    visits.make({ id: randomUUID(), client: b, date: DAY, time: "11:00", reason: "Privada" }, OWNER);
    await ready();
    const browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
      const row = page.locator('[data-key^="changes:"] .ok-row-main'), panel = page.locator(".ok-panel.is-changes"), press = async target => { await target.focus(); await page.keyboard.press("Enter"); };
      const shot = async state => { if (shots) for (const colorScheme of ["light", "dark"]) { await page.emulateMedia({ colorScheme }); await page.screenshot({ path: `${shots}/${state}-${colorScheme}.png` }); } };
      await press(row);
      const text = await panel.innerText();
      // Two that wait are told apart in the list: the hour is not cut.
      assert.deepEqual(await row.locator("b").first().evaluate((one) => [one.textContent.trim(), one.scrollHeight <= one.clientHeight + 1]), ["Cita " + SAID, true]);
      for (const what of [NAME, WHY, SAID, UNSEEN, "a tu nombre"]) assert.ok(text.includes(what), text);
      assert.doesNotMatch(text, /Sin nadie|Sin fecha|Plane|Privada|Brizal|undefined|null/);
      await shot("read");
      await press(panel.getByRole("button", { name: "Apuntar la cita", exact: true }));
      await panel.getByRole("heading", { name: "Cita apuntada", exact: true }).waitFor();
      assert.equal(writes.filter(path => path === LIST).length, 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot("made");
      await press(panel.getByRole("button", { name: "Entendido" }));
      await panel.waitFor({ state: "detached" });
      const [made] = noted(visits, a);
      await page.goto(company.address + "/citas/?item=" + made.id);
      await page.locator(".cit-day li[aria-current]").getByText(WHY).waitFor();
      assert.deepEqual([made.client, made.date, made.time, made.by], [a, DAY, "11:00", ANA]);
      await shot("citas");
      await ready({ time: "15:00" });
      await page.goto(company.address + "/");
      await press(row);
      visits.make({ id: randomUUID(), client: b, date: DAY, time: "15:00", reason: "Privada" }, OWNER);
      await press(panel.getByRole("button", { name: "Apuntar la cita", exact: true }));
      await panel.getByText("Alguien ha apuntado otra cita a esa hora. Pide a tu agente que lo prepare de nuevo si quieres que coincidan.").waitFor();
      await shot("taken");
    });
  });
