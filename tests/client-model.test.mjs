// The page of a client, from what each application says of it and what waits for whoever looks: what leads, what is seen and in which words.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ago, callsOf, clientPage, dayOf, folderOf, leadOf, lineOf, marked, onDay, says, wordsOf } from "../public/_frame/v1/client-model.js";

test("the folder comes from the newest confirmed note of that exact name, even under a later edit", () => {
  const title = "Su carpeta", url = "https://archivos.example/enero";
  const first = { title, text: url, confirmed: { by: { id: "marta" }, at: "2026-12-10T09:00:00Z" } };
  const last = { ...first, text: "https://fotos.example/logo\nLa carpeta de este año.", confirmed: { by: { id: "bea" }, at: "2026-12-11T09:00:00Z" } };
  assert.equal(folderOf([first, last]), "https://fotos.example/logo");
  assert.equal(folderOf([{ ...first, confirmed: null, last_confirmed: last }, first]), "https://fotos.example/logo");
  assert.equal(folderOf([first, { ...last, confirmed: null }]), url);
  for (const name of ["Carpeta", "su carpeta", "Su carpeta de enero"]) assert.equal(folderOf([{ ...last, title: name }]), null);
  for (const text of ["", "http://archivos.example", "https://bea@fotos.example", "Aquí https://fotos.example", "https:// https://fotos.example", "https://bea@fotos.example https://archivos.example"]) {
    assert.equal(folderOf([first, { ...last, text }]), null, text);
  }
  assert.equal(folderOf([]), null);
});

const TODAY = "2026-12-30", ZONE = "Europe/Madrid", picture = { src: "/api/campanas/v1/imagen?v=1", small: "/api/campanas/v1/miniatura?v=1", width: 1080, height: 1350, alt: "Cartel" };
const piece = (id, own = {}) => ({ id, name: "Pieza " + id, hour: "", picture, person: { id: "p", name: "Nora" }, state: "Aprobada", done: true, due: null, since: "2026-12-22T10:00:00Z", href: "/campanas/?item=" + id, ...own });
const row = (id, own = {}) => ({ key: "app:campaigns:" + id, place: "mine", title: "Pieza " + id, label: "Campañas", due: "2026-12-31", late: false, urgent: false, href: null, row: { source: "app:campaigns", label: "Campañas", shows: { name: "Pieza " + id, picture, person: { id: "p", name: "Nora" }, asks: "espera tu visto bueno", since: "2026-12-30T08:00:00Z" } }, ...own });
const page = (rows, work = [], more = 0) => clientPage({ rows, today: TODAY, timeZone: ZONE, blocks: [{ id: "app:campaigns", label: "Campañas", href: "/campanas/", answer: { kind: "ready", work, more } }] });

test("what waits and has a picture leads, is not said twice, and the others that wait go first in the wall", () => {
  const words = row("w", { row: { source: "requests", context: "Pregunta Luis" }, key: "requests:w" });
  const now = page([words, row("a"), row("b")], [piece("z"), piece("a", { done: false, state: "Por aprobar" }), piece("b", { done: false, state: "Por aprobar" })]);
  assert.equal(now.lead.key, "app:campaigns:a");
  assert.deepEqual(now.pieces.map(({ id }) => id), ["b", "z"]);
  assert.deepEqual(now.others.map(({ key }) => key), ["requests:w"], "what is in the wall is not a line too");
  assert.equal(page([words]).lead.key, "requests:w", "without a picture, the first thing that waits leads in words");
  assert.equal(page([]).lead, null);
  // A question that their agent has prepared, and nobody has seen, is only one more thing that waits.
  const unsent = row("u", { row: { source: "requests", prepared: true }, key: "requests:u" }), keys = ({ lead, others }) => [lead?.key ?? null, others.map(({ key }) => key)];
  assert.deepEqual([[unsent], [unsent, words], [unsent, row("a")]].map((rows) => keys(page(rows))), [[null, ["requests:u"]], ["requests:w", ["requests:u"]], ["app:campaigns:a", ["requests:u"]]]);
});

test("a visit has its hour today and its day after, a task its own list, and what nobody has confirmed is in its own column", () => {
  const visit = (id, due, hour, own = {}) => piece(id, { picture: null, hour, due, done: false, state: "Próxima cita", name: "Fotos", ...own });
  const now = page([row("t", { key: "tasks:t", row: { source: "app:plane-tasks" } }), row("k", { key: "context:k", href: "/clientes/?texto=k", row: { source: "unconfirmed" } })],
    [visit("later", "2027-01-08", "07:00"), visit("soon", TODAY, "12:30"), visit("was", "2026-12-20", "10:00", { done: true, state: "Última cita" })]);
  assert.deepEqual(now.next.map(({ when, said }) => [when, said]), [["12:30", "Fotos"], ["8 ene", "Fotos, a las 7:00"]], "a day of the next weeks goes without its year");
  assert.equal(now.last.length, 1);
  // One that somebody cancelled and was still to come is said with who did it, and is not the last one that there was.
  const ended = { did: "La anuló", person: { id: "p", name: "Luis" }, at: "2026-12-29T09:05:00Z" }, off = { done: true, state: "Anulada", last: ended };
  const after = page([], [visit("off", "2027-01-08", "07:00", off), visit("old", "2026-12-28", "07:00", off), visit("was", "2026-12-20", "10:00", { done: true, state: "Última cita" })]);
  assert.deepEqual([after.next.length, after.off.map(({ id, when, said, last }) => [id, when, said, last.person.name]), after.last.map(({ id }) => id)], [0, [["off", "8 ene", "Fotos, a las 7:00", "Luis"]], ["old", "was"]]);
  assert.deepEqual([now.tasks.length, now.others.length, now.lead, now.pieces.length], [1, 0, null, 0]);
});

test("a piece says how it is and the day that matters: for when it is while it waits, and since when once it is done", () => {
  const say = (own) => lineOf(piece("a", own), TODAY, ZONE);
  assert.equal(say({ since: "2026-12-29T09:00:00Z" }), "Aprobada ayer");
  assert.equal(say({}), "Aprobada el 22 dic");
  assert.equal(say({ done: false, state: "Por aprobar", due: "2026-12-31" }), "Por aprobar, para mañana");
  assert.match(say({ done: false, state: "Cambios pedidos", due: "2026-12-29" }), /ayer/);
  assert.equal(say({ since: null }), "Aprobada", "without a day nothing is made up");
  assert.equal(onDay("2027-01-02", TODAY).startsWith("el "), true);
  assert.equal(dayOf("no", ZONE), "");
});

test("the lead is its name with its day, and who asks for it only when their name is known", () => {
  const { title, asks } = leadOf(row("a", { title: "Cartel", row: { ...row("a").row, shows: { ...row("a").row.shows, name: "Cartel de Reyes" } } }), TODAY);
  assert.equal(title, "Cartel de Reyes, para mañana");
  assert.equal(asks, "Nora espera tu visto bueno");
  assert.doesNotMatch(leadOf(row("a", { row: { ...row("a").row, shows: { ...row("a").row.shows, person: null } } }), TODAY).asks, /null|undefined/);
  // What Inicio puts together says there the names of several clients: in the page of one of them, only what it is.
  const plain = (source, context) => leadOf({ row: { source, context, label: "Anuncios", client: { name: "Hotel Uno" } }, title: "Un anuncio necesita que lo mires" }, TODAY).asks;
  assert.deepEqual([plain("ads", "Hotel Uno · Hotel Dos"), plain("ready", "Hotel Dos"), plain("offers", "Hotel Uno · 2 anuncios en marcha"), plain("clients", "Hotel Uno"), plain("requests", "Hotel Uno · Hay una respuesta sin aprobar")], ["Anuncios", "Anuncios", "2 anuncios en marcha", "Anuncios", "Hay una respuesta sin aprobar"]);
  const at = Date.parse("2026-12-30T12:00:00Z"), since = (minutes) => ago(new Date(at - minutes * 60_000).toISOString(), () => "ayer a las 9:00", at);
  assert.deepEqual([since(0), since(20), since(300), ago(null, () => "", at)], ["Ahora mismo", "Hace 20 minutos", "Ayer a las 9:00", ""]);
});

test("people are called by their first name, and whole where two of them share it", () => {
  const call = callsOf(["Marta Roble", "Marta Gil", "Nora Vidal", "Nora Vidal", "", null]);
  assert.deepEqual(["Marta Roble", "Marta Gil", "Nora Vidal", "Otra Persona", ""].map(call), ["Marta Roble", "Marta Gil", "Nora", "Otra Persona", ""]);
});

test("what is known is found without accents or capitals, by all its words, and only those letters are marked", () => {
  const text = { title: "Encargos de roscón", text: "Se cierran el 4 de enero." };
  assert.equal(says(text, wordsOf("ROSCON enero")), true);
  assert.equal(says(text, wordsOf("roscón febrero")), false);
  assert.deepEqual(marked("Roscón de Reyes", wordsOf("roscon")), [["Roscón", true], [" de Reyes", false]]);
  assert.equal(marked("<b>Día</b> 𝒜", wordsOf("dia")).map(([part]) => part).join(""), "<b>Día</b> 𝒜", "nothing is lost or changed");
});
