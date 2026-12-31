// What is around the one that leads in Inicio (public/_frame/v1/home-around.js): the hours of today, which clients come first and the
// line under each. Without a page.
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstClients, lineOfClient, rulerOf } from "../public/_frame/v1/home-around.js";

const TODAY = "2026-12-30", visit = (hour, more = {}) => ({ key: hour, today: TODAY, due: TODAY, urgency: "today", kind: "decision", shows: { hour, picture: null }, ...more });
const piece = (more = {}) => ({ key: "p", pending: true, today: TODAY, due: "2026-12-31", urgency: "tomorrow", kind: "decision", shows: { hour: "", picture: { src: "/p" } }, ...more });
const task = (more = {}) => ({ key: "t", pending: true, today: TODAY, due: null, urgency: "undated", kind: "work", ...more });

test("each hour of today is in its place, and two that are close go in two lines", () => {
  const { hours, events, lanes, now } = rulerOf([visit("17:15"), visit("12:00"), visit("12:30")], 10 + 20 / 60);
  assert.deepEqual([hours[0], hours.at(-1), hours.length], [{ hour: 9, at: 0 }, { hour: 20, at: 100 }, 12]);
  assert.deepEqual(events.map(({ row, at, left, lane }) => [row.key, at, left, lane]), [["12:00", 27.3, 27.3, 0], ["12:30", 31.8, 31.8, 1], ["17:15", 75, 75, 0]]);
  assert.deepEqual([lanes, now], [2, 12.1]);
});
test("a visit at seven makes the day begin at seven, and at midnight nobody is on the line", () => {
  assert.deepEqual([rulerOf([visit("07:00")], 9).hours[0].hour, rulerOf([visit("21:30")], 9).hours.at(-1).hour, rulerOf([visit("10:00")], 3).now], [7, 22, null]);
});
test("the last visit of the day stays inside", () => assert.equal(rulerOf([visit("19:45")], 9).events[0].left, 76));

test("first whoever has something now, in the order of Inicio, and five in all", () => {
  const clients = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, name: id })), of = (id) => ({ client: id && { id } });
  assert.deepEqual(firstClients(clients, [of("d"), of("b"), of("d"), of(null), of("gone")]).map(({ id }) => id), ["d", "b", "a", "c", "e"]);
});

test("under a client, the first that is true, and nothing when nothing is known", () => {
  const say = (rows, works = null) => lineOfClient({ rows, today: TODAY, works }), late = task({ due: "2026-12-29", urgency: "late" });
  assert.equal(say([visit("12:30")]), "Cita hoy, a las 12:30");
  assert.equal(say([late, piece(), visit("12:30")]), "Dos cosas te esperan");
  assert.equal(say([late]), "Una tarea venció ayer");
  assert.equal(say([piece(), task()]), "Dos cosas te esperan");
  assert.equal(say([piece(), visit("12:30")]), "Una pieza te espera");
  assert.equal(say([piece(), piece({ key: "q" })]), "Dos piezas te esperan");
  assert.equal(say([task()]), "Una cosa te espera");
  assert.equal(say([visit("10:00", { due: "2026-12-31" })]), "Cita mañana, a las 10:00");
  assert.deepEqual([say([], "none"), say([], null), say([], { src: "/p" })], ["Aún no tiene piezas", "", ""]);
});
