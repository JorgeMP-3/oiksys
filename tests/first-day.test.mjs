// Somebody's first days in Inicio, without drawing them (public/_frame/v1/first-day.js): what is said of each client, who works with them there
// and what was last confirmed.
import assert from "node:assert/strict";
import test from "node:test";
import { arrivalOf, calmFor, confirmedOf, factsOf, givenOf, inFront, lastPiece, lineOf, onDay, teamOf, titleOf } from "../public/_frame/v1/first-day.js";
import { COMPANY } from "../public/_frame/v1/es-known-topics.js";

const timeZone = "Europe/Madrid", now = new Date("2026-12-30T11:00:00Z"), day = "2026-12-30", clock = "12:00", picture = { src: "/a", small: "/a", width: 4, height: 5, alt: "x" };
const [bakery, shop, school] = [{ id: "cl_1", name: "Obrador" }, { id: "cl_2", name: "Librería" }, { id: "cl_3", name: "Autoescuela" }];
const who = (id, name, photo = null) => ({ id, name, photo }), [bea, maker, luis, owner, ME] = [who("b", "Bea Soto"), who("n", "Nora Vidal"), who("l", "Luis Pardo"), who("m", "Marta Roble"), "me"];
const work = (own) => ({ name: "Cartel de Reyes", picture, state: "Por aprobar", done: false, due: null, person: maker, since: "2026-12-30T10:40:00Z", ...own });
const date = (client, hour, person = bea, own = {}) => ({ client, title: hour + " · Enseñar los carteles", shows: { hour, person, name: "Enseñar los carteles" }, ...own });

test("the same first morning gives way to pending work on the page and for an agent", () => {
  const me = { id: ME }, lists = { mine: [], withdrawn: [], coming: [date(bakery, "14:00")], past: [] };
  assert.ok(calmFor(lists, me, false));
  assert.ok(!calmFor(lists, me, true));
  assert.ok(!calmFor(lists, me, false, [{}]));
  assert.ok(!calmFor({ ...lists, withdrawn: [{}] }, me, false));
  assert.ok(!calmFor({ ...lists, coming: [date(bakery, "14:00", me)] }, me, false));
  const mine = [{ rows: [{ source: "app:tasks", id: "aviso.connect" }] }];
  assert.ok(calmFor({ ...lists, mine }, me, false));
  mine[0].rows[0].id = "a-task";
  assert.ok(!calmFor({ ...lists, mine }, me, false));
});

test("the title names whoever gave the clients only when it was one person", () => {
  const all = [bakery, shop], given = (...by) => new Map(all.map(({ id }, i) => [id, by[i]]));
  assert.equal(titleOf(all, given(owner, owner)), "Marta te ha dado dos clientes");
  assert.equal(titleOf(all, given(owner, bea)), "Empiezas con dos clientes");
  assert.equal(titleOf(all, given(owner, null)), "Empiezas con dos clientes");
  assert.equal(titleOf(all, new Map()), "Empiezas con dos clientes");
  assert.equal(titleOf([bakery], given(owner)), "Marta te ha dado un cliente");
  assert.equal(titleOf([bakery], new Map()), "Empiezas con un cliente");
  assert.deepEqual(givenOf([{ id: "cl_0", name: COMPANY }, bakery]), [bakery], "the company itself is no client");
  assert.deepEqual(inFront([bakery, shop, school], [date(school, "12:30")]).map((one) => one.id), ["cl_3", "cl_1", "cl_2"]);
});

test("an answer that is not understood is not that somebody is not new", () => {
  assert.equal(arrivalOf({ schema_version: "oiksys.bff-my-arrival.v1", arrival: null }), null);
  const read = before_clients => arrivalOf({ schema_version: "oiksys.bff-my-arrival.v1", arrival: { given: [], before_clients } });
  assert.deepEqual(read({ givers: ["Sol"], sent: false }).before, { givers: ["Sol"], sent: false });
  for (const damaged of [null, {}, { givers: [{}], sent: true }, { givers: [], sent: "no" }]) assert.throws(() => read(damaged));
  for (const body of [null, {}, { schema_version: "oiksys.bff-my-arrival.v2", arrival: null }, { schema_version: "oiksys.bff-my-arrival.v1" }, { schema_version: "oiksys.bff-my-arrival.v1", arrival: {} }]) assert.throws(() => arrivalOf(body));
});

test("under each client goes the first thing that is true", () => {
  const line = (piece, today = [], whole = true) => lineOf({ id: "cl_1", today, piece, whole, now, clock, day, timeZone });
  assert.equal(line(work(), [date(bakery, "17:15"), date(bakery, "12:30"), date(shop, "12:10")]), "Cita hoy, a las 12:30");
  assert.equal(line(work({ due: "2026-12-31" }), [date(bakery, "09:00")]), "Una pieza, para mañana", "that appointment is past");
  assert.equal(line(work({ state: "Aprobada", done: true, due: "2027-01-05", person: owner, since: "2026-12-30T08:30:00Z" })), "Marta aprobó esta hoy");
  assert.equal(line(work({ state: "Aprobada", done: true, person: null, since: "2026-12-29T08:30:00Z" })), "Aprobada ayer", "nobody says who");
  assert.equal(line(work({ due: "2026-12-29" })), "Por aprobar hoy", "whoever begins is not told what is late");
  assert.equal(line(null), "Aún no tiene piezas");
  assert.equal(line(null, [], false), "", "something has not answered: it is not known");
  assert.equal(lastPiece([work({ since: "2026-12-28T10:00:00Z" }), work({ name: "last" }), work({ picture: null, since: "2026-12-30T10:59:00Z" })]).name, "last");
  assert.equal(lastPiece([work({ picture: null })]), null);
});

const team = (own) => teamOf({ clients: [bakery, shop], today: [], works: new Map(), texts: new Map(), ask: null, here: () => true, askable: [], me: ME, now, clock, timeZone, ...own }).map(({ person, line, client }) => [person.name, line, client]);
test("each person comes once, by their appointment of today or by the last thing that they did", () => {
  const works = new Map([["cl_1", [work(), work({ name: "Bolsa", since: "2026-12-02T10:00:00Z" }), work({ name: "Web", state: "Aprobada", done: true, person: bea, since: "2026-12-30T10:59:50Z" })]],
    ["cl_2", [work({ name: "Cuentos", state: "Cambios pedidos", person: luis, since: "2026-12-29T09:00:00Z" }), work({ name: "Mine", person: who(ME, "Nuria") })]]]);
  assert.deepEqual(team({ works }), [["Bea Soto", "Acaba de aprobar «Web»", "cl_1"], ["Nora Vidal", "Hace 20 minutos subió «Cartel de Reyes»", "cl_1"], ["Luis Pardo", "Ayer a las 10:00 pidió un cambio en «Cuentos»", "cl_2"]]);
  assert.deepEqual(team({ works, today: [date(bakery, "09:00"), date(bakery, "12:30"), date(school, "12:10", luis)] })[0], ["Bea Soto", "A las 12:30: Enseñar los carteles", "cl_1"]);
  // Whoever gives access goes last and says that, and with them there are four at most.
  assert.deepEqual(team({ works, ask: { id: "b", name: "Bea Soto" } }).map(([name, line]) => [name, line]).at(-1), ["Bea Soto", "Administra. Si te falta algo, pídeselo"]);
  assert.equal(team({ works, ask: { name: "Marta" }, askable: [bea, maker, luis, owner, who("p", "Pau")] }).length, 4);
  assert.deepEqual(team({ works, here: (one) => one.id !== "n" }).map(([name]) => name), ["Bea Soto", "Luis Pardo"], "of somebody who may have left nothing is said");
  assert.deepEqual(team({ askable: [who(ME, "Nuria"), maker] }), [["Nora Vidal", "Puedes preguntarle por tus clientes", null]]);
  assert.deepEqual(team({ works: new Map([["cl_1", [work({ state: "Publicada", done: true }), work({ since: null }), work({ since: "2027-01-05T10:00:00Z" })]]]) }), [], "what it says cannot be told of a person, or has no moment");
});

test("what is known is what somebody confirmed, one of each client before two of the same", () => {
  const text = (id, title, at, more = {}) => ({ id, version: 2, title, text: "x", written_by: { id: "l", display_name: "Luis Pardo" }, written_at: "2026-12-20T10:00:00Z", confirmed: at && { by: { id: "b", display_name: "Bea Soto" }, at }, last_confirmed: null, ...more });
  const some = confirmedOf({ texts: [text("1", "A", "2026-12-28T10:00:00Z"), text("2", "B", null), text("3", "C now", null, { last_confirmed: { version: 1, title: "C", text: "y", confirmed: { by: null, at: "2026-12-27T10:00:00Z" } } }), text("4", "D", "2026-12-26T10:00:00Z")] });
  assert.deepEqual(some.map((one) => [one.title, one.version, one.by.name]), [["A", 2, "Bea Soto"], ["C", 1, ""], ["D", 2, "Bea Soto"]], "what nobody has confirmed is not known, and of what changed the version before is");
  const facts = factsOf([bakery, shop, school], new Map([["cl_1", some], ["cl_2", confirmedOf({ texts: [text("5", "E", "2026-12-01T10:00:00Z")] })]]));
  assert.deepEqual(facts.map((one) => [one.client.name, one.title]), [["Obrador", "A"], ["Obrador", "C"], ["Librería", "E"]]);
  assert.deepEqual(confirmedOf(null), []);
  // Whoever wrote one is somebody who works there too.
  assert.deepEqual(team({ texts: new Map([["cl_1", some]]) }), [["Bea Soto", "El lunes a las 11:00 confirmó «A»", "cl_1"], ["Luis Pardo", "Apuntó «A»", "cl_1"]]);
});

test("the day of something past, after its verb", () => {
  const at = (iso) => onDay(iso, now, timeZone);
  assert.deepEqual([at("2026-12-30T00:10:00Z"), at("2026-12-29T22:30:00Z"), at("2026-12-28T23:30:00Z"), at("2026-12-22T10:00:00Z"), at("2025-03-04T10:00:00Z")], ["hoy", "ayer", "ayer", "el 22 de diciembre", "el 4 de marzo de 2025"]);
});
