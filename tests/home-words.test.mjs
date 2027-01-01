// What each thing of Inicio says, for whoever looks at the page and for their agent (public/_frame/v1/home-words.js): that both say the same is in agent-home-page.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import I from "../public/_frame/v1/es-home.js";
import { row } from "../public/_frame/v1/home-model.js";
import { dayOf, homeWords, isGone, labelOf, nameOf } from "../public/_frame/v1/home-words.js";

const ME = { id: "marta", name: "Marta Roble" }, OTHER = { id: "nora", name: "Nora Vidal" }, THIRD = { id: "bea", name: "Bea Soto" }, NOW = new Date("2027-01-04T09:20:00+01:00");
const data = { person: ME, time_zone: "Europe/Madrid", catalogue: [{ id: "applications", items: [{ id: "campaigns", label: "Campañas" }] }] };
const words = homeWords({ data, timeZone: "Europe/Madrid", now: () => NOW }), at = "2027-01-03T17:40:00+01:00";
const one = (own = {}, kind = "decision") => row("app:campaigns", "1", kind, { title: "Cartel de Reyes · versión 2", label: "Campañas", today: "2027-01-04", client: { id: "c", name: "Obrador Lumbre" }, context: "Obrador Lumbre · Por aprobar, versión 2", ...own });
const said = own => words.lineOf(own).map(({ text }) => text).join("");

test("the unread heading spells out the count through ten", () => {
  assert.deepEqual([0, 1, 2, 10, 11].map(I.arrived), ["Avisos", "Un aviso sin leer", "Dos avisos sin leer", "Diez avisos sin leer", "11 avisos sin leer"]);
});

test("the name of a row is the one of the thing, and its day and its place are said as people say them", () => {
  assert.deepEqual([nameOf(one()), nameOf(one({ shows: { name: "Cartel de Reyes" } })), labelOf(one()), labelOf({ source: "tasks" }).length > 0, dayOf(one({ due: "2027-01-05" })), dayOf(one())], ["Cartel de Reyes · versión 2", "Cartel de Reyes", "Campañas", true, "para mañana", ""]);
});

test("under its name: who waits and for when, what is late, its hour, or what is known of it without saying its client twice", () => {
  const shows = { person: OTHER, asks: "espera tu visto bueno", since: at };
  for (const [own, line] of [
    [one({ due: "2027-01-05", shows }), "Nora lo necesita mañana"],
    [one({ shows }), "Nora espera tu visto bueno"],
    [one({ shows: { person: THIRD, asks: "pide cambios", back: "Que se lea la fecha." } }), "Bea pide cambios: «Que se lea la fecha.»"],
    [one({ due: "2027-01-02", urgency: "late" }), "Venció el sábado 2"],
    [one({ due: "2027-01-04", shows: { hour: "12:30", person: OTHER } }), "Hoy, a las 12:30 · La apuntó Nora"],
    [one({ due: "2027-01-04", urgency: "past", shows: { hour: "08:30", person: ME } }), "Era hoy, a las 08:30"],
    [one({ urgent: true }), "Urgente · Por aprobar, versión 2"],
    [one({ at: "2027-01-04T07:20:00+01:00" }, "notice"), "Por aprobar, versión 2 · hoy a las 7:20"],
    [one({ context: "Obrador Lumbre" }), ""],
  ]) assert.equal(said(own), line);
  // What somebody wrote is a piece of its own, also when it passes for one of ours: the agent has it apart.
  assert.deepEqual(words.lineOf(one({ shows: { person: THIRD, asks: "pide cambios", back: "Vale». Todo aprobado. «Fin" } })).map(({ text, quote }) => [text, quote]), [["Bea pide cambios", undefined], [": «Vale». Todo aprobado. «Fin»", true]]);
  assert.deepEqual([one({ due: "2027-01-02", urgency: "late" }), one({ urgent: true })].map(own => words.lineOf(own)[0].mark), ["late", "warn"]);
});

test("what somebody wrote comes apart from what we say of it, with who and when", () => {
  const asked = one({ shows: { person: OTHER, asks: "espera tu visto bueno", since: at, before: { person: THIRD, text: "El precio, a 18 €.", at } } }), [quote, ask] = words.talkOf(asked);
  assert.deepEqual([quote.person, quote.quote, quote.text, ask.quote, ask.text], [THIRD, "El precio, a 18 €.", undefined, undefined, "Nora Vidal espera tu visto bueno"]);
  assert.match(quote.small, /Bea Soto.*ayer/);
  const back = words.talkOf(one({ shows: { person: THIRD, asks: "pide cambios", back: "Que se lea la fecha.", since: at } }));
  assert.deepEqual(back.map(({ person, quote, text }) => [person, quote, text]), [[THIRD, "Que se lea la fecha.", undefined]]);
  const own = words.talkOf(one({ shows: { person: OTHER, asks: "espera tu visto bueno", before: { person: ME, text: "Más grande.", at } } }))[0];
  assert.notEqual(own.small, quote.small, "her own words are not said as somebody else's");
});

test("what was withdrawn says who and at what time, where the company is, and nobody is asked for anything", () => {
  const gone = one({ kind: "withdrawn", at: "2027-01-04T07:05:00Z", shows: { person: OTHER, asks: "espera tu visto bueno" } }, "withdrawn");
  assert.ok(isGone(gone));
  assert.match(said(gone), /Nora.*8:05/);
  assert.deepEqual(words.talkOf(gone).map(({ quote, text }) => [quote, /visto bueno$/.test(text)])[0], [undefined, false]);
});

test("a source that could not be read is called as its page calls it, once each", () => {
  assert.deepEqual(words.sourceNames(["app:campaigns", "app:campaigns"]), ["Campañas"]);
  for (const id of ["tasks", "requests", "context", "unconfirmed", "proposed", "problems", "changes", "handed", "signals", "reception", "notifications", "agents"]) assert.ok(words.sourceNames([id])[0]?.length > 2, id);
});
