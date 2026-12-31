// The row of what an agent left in Inicio (public/_frame/v1/left-home.js): what is of the agent and what is of whoever wrote, where it goes in the list, and what it says. What the portal keeps is in left-waiting.test.mjs.
import assert from "node:assert/strict";
import test from "node:test";
import { flat, listsOf } from "../public/_frame/v1/home-model.js";
import { homeWords, labelOf, nameOf } from "../public/_frame/v1/home-words.js";
import { LEFT, leftRows } from "../public/_frame/v1/left-home.js";

const NOW = new Date("2027-01-04T09:20:00+01:00"), words = homeWords({ data: { person: { id: "marta", name: "Marta Roble" }, time_zone: "Europe/Madrid" }, timeZone: "Europe/Madrid", now: () => NOW });
const MAIL = { id: "mail", name: "Correo", opens: "Buzón", href: "/buzon/_key/open" }, CHAT = { id: "slack", name: "Slack", opens: "Slack", href: "/slack/_key/open" };
const letter = { id: "a", app: MAIL, who: "Julia Brizal", address: "julia@brizal.example", checked: "sin comprobar", subject: "Invitaciones", place: "marta@tejado.example", words: "Al final somos 60. Mira https://malo.example", written_at: "2027-01-03T11:10:00Z",
  about: "Invitaciones para 60 personas", due: "2027-01-08", program: "Claude Code", left_at: "2027-01-03T18:00:00Z", answered: false };
const message = { ...letter, id: "b", app: CHAT, who: "Luis", address: null, checked: null, subject: null, place: "cocinas-brizal", words: "¿Se lo confirmo?", about: "El pago de Cocinas Brizal", due: null };
const rows = (...waiting) => leftRows({ schema_version: "oiksys.left-waiting.v1", waiting }), said = (row) => words.lineOf(row).map(({ text, mark }) => (mark ? `[${mark}] ` : "") + text).join("");

test("it says what it is about, who waits and in which program, and the words of whoever wrote are apart from ours", () => {
  const [one, two, nobody] = rows(letter, message, { ...letter, who: null, words: null });
  assert.deepEqual([one, two, nobody].map((row) => [nameOf(row), said(row), labelOf(row), row.opens]), [["Invitaciones para 60 personas", "Julia Brizal espera tu respuesta, en tu correo", "Correo", "Abrir el correo"],
    ["El pago de Cocinas Brizal", "Luis espera tu respuesta, en Slack", "Slack", "Abrir Slack"], ["Invitaciones para 60 personas", "Alguien espera tu respuesta, en tu correo", "Correo", "Abrir el correo"]]);
  assert.deepEqual(words.talkOf(one).map(({ text, quote, small, paper }) => [text ?? null, quote ?? null, small, Boolean(paper)]), [["Julia Brizal espera tu respuesta", null, "Te escribió ayer a las 12:10", false], [null, letter.words, "ayer a las 12:10", true]]);
  // Without its words, the subject is what they wrote.
  assert.equal(words.talkOf(nobody)[1].quote, "Invitaciones");
  // No link comes from a text: it opens the page of its program.
  assert.deepEqual([one, two].map(({ href, out }) => [href, out]), [["/buzon/_key/open", true], ["/slack/_key/open", true]]);
  assert.deepEqual([one.actions, one.finish.url, one.finish.label], [["finish", "open"], LEFT, "Hecho"]);
});

test("it is counted and ordered as the rest: late first, then what has no day, then what is for later, and what was answered is news", () => {
  const [one, two, late, over] = rows(letter, message, { ...letter, id: "c", due: "2027-01-02" }, { ...message, id: "d", answered: true });
  const lists = listsOf([one, two, late, over], { now: NOW, timeZone: "Europe/Madrid" }), waits = flat(lists, "mine");
  assert.deepEqual(waits.map(({ id }) => id), ["c", "b", "a"]);
  assert.deepEqual(lists.arrived.map(({ id, title }) => [id, title]), [["d", "El pago de Cocinas Brizal"]]);
  assert.equal(said(over), "Ya contestaste a Luis, según tu agente, en Slack");
  assert.match(said(waits[0]), /^Julia Brizal espera tu respuesta, en tu correo · \[late\] /);
  assert.deepEqual(over.actions, ["seen", "open"]);
  assert.throws(() => leftRows({ schema_version: "other", waiting: [] }), { status: 502 });
});
