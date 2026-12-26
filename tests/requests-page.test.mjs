// What the page of Peticiones makes of what the server says: whose turn it is, the thread and what is found. No browser.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import T from "../deploy/example/requests/public/texts.js";
import { alike, answers, asking, backWords, ballWords, before, doing, events, groups, matching, rowWords, search } from "../deploy/example/requests/public/model.js";
import { together } from "../deploy/example/requests/public/words.js";

const at = (hour) => `2026-12-25T${String(hour).padStart(2, "0")}:00:00.000Z`;
const lucia = { id: "1", person_id: "1", name: "Lucía Prado", area: "video", agent: false }, marta = { id: "2", person_id: "2", name: "Marta Gil", area: "paid", agent: false };
const agent = { id: "ag", person_id: "2", name: "Agente de Paid media", area: "paid", agent: true };
const reply = (text, more = {}) => ({ text, source: "Ficha", author: marta, created_at: at(9), last_confirmed_at: at(9), revision: 1, holds_today: true, sheet: null, ...more });
const row = (id, more) => ({ id, client_id: "sur", to: "paid", kind: "question", subject: "Precio de la escapada Salina", text: "¿Sigue valiendo?", due: null, state: "open", requester: lucia,
  created_at: at(8), draft: null, draft_by: null, answer: null, rounds: [], agent_rounds: 0, reference: null, next_action: null, needs_human: false, closed_by: null, closed_at: null, ...more });
const board = (items, more = {}) => ({ actor: lucia, clients: [{ id: "sur", name: "Hotel" }], items, changes: [], grants: { ask: ["sur"] },
  areas: [{ id: "video", name: "Vídeo", lead: "Lucía Prado", agent: "Agente de Lucía", clients: ["sur"] }, { id: "paid", name: "Paid media", lead: "Marta Gil", agent: "Agente de Paid media", clients: ["sur"] }], ...more });
const desk = (state, request_id = null) => ({ agents: [{ area: "paid", state, request_id }] });

test("each request is in one place, and what is one's own comes first", () => {
  const items = [row("wait"), row("close", { state: "answered", answer: reply("249 €"), next_action: "close" }), row("team", { requester: { ...lucia, id: "7", person_id: "7", name: "Inés Río" } }), row("old", { state: "closed", answer: reply("239 €") }), row("due", { state: "waiting", next_action: "approve", due: "2026-12-25" })];
  const shown = groups(board(items, { changes: [items[1], row("news", { state: "closed", answer: reply("Otra") })] }));
  assert.deepEqual(shown.map(({ id, rows }) => [id, rows.map((one) => one.id)]), [["mine", ["due", "close"]], ["changed", ["news"]], ["waiting", ["wait"]], ["others", ["team"]]]);
});

test("a person knows who has it, also when the agent is off, has nothing left or has already tried twice", () => {
  const now = Date.parse(at(9)), one = row("a"), all = board([one]);
  assert.equal(doing(one, null), null);
  assert.equal(doing(one, desk("off"), now), "off");
  assert.equal(doing(one, desk("spent"), now), "spent");
  assert.equal(doing(one, desk("busy", "a"), now), "preparing");
  assert.equal(doing(one, desk("busy", "another"), now), null);
  // A new one takes an agent some seconds to notice, and the ones of the first day wake nobody up.
  assert.equal(doing(row("b", { created_at: new Date(now - 5000).toISOString() }), desk("ready"), now), "preparing");
  assert.equal(doing(row("b", { created_at: new Date(now - 5000).toISOString(), sample: true }), desk("ready"), now), null);
  assert.equal(doing(row("b", { needs_human: true }), desk("ready"), now), "human");
  // Its agent has looked at it and has no draft: whoever is responsible is not told to wait for it. What comes back begins again.
  const seen = (state, more = {}) => doing(row("b", { created_at: new Date(now - 9000).toISOString(), ...more }), { ...desk("ready"), turns: [{ kind: "open", request_id: "b", state, created_at: new Date(now - 8000).toISOString() }] }, now);
  assert.deepEqual([seen("done"), seen("failed"), seen("done", { updated_at: new Date(now - 1000).toISOString() })], [null, "preparing", "preparing"]);
  assert.equal(ballWords(one, all, desk("off")), "El agente de Paid media está apagado. La petición espera, y Marta puede contestarla a mano.");
  assert.equal(ballWords(one, all, null), "La tiene Marta, de Paid media.");
  assert.equal(ballWords(one, all, desk("busy", "a")), "El agente de Paid media está preparando la respuesta.");
  assert.equal(ballWords(one, all, { ...desk("busy", "a"), acted: true }), "El agente de Paid media (simulado) está preparando la respuesta.");
  assert.equal(rowWords(row("c", { state: "waiting", draft_by: agent }), all, null), "Falta que Marta la apruebe");
  assert.equal(ballWords(row("c", { next_action: "answer" }), { ...all, actor: marta }, desk("spent")), T.ball.you.answerSpent);
});

test("an agent whose account is full is not a broken one: it says when it is back, only if that is known", () => {
  const now = Date.parse("2026-12-25T22:45:00Z"), full = (back_at) => ({ agents: [{ area: "paid", state: "account_limit", request_id: null, back_at }] }), one = row("a"), all = board([one]);
  assert.equal(doing(one, full(null), now), "account_limit");
  assert.equal(backWords("2026-12-25T22:59:00Z", now), "Vuelve a las 23:59.");
  assert.equal(backWords("2026-12-26T01:50:00Z", now), "Vuelve mañana a las 02:50.");
  for (const at of [null, undefined, "", "pronto", "2026-12-25T22:40:00Z", "2026-12-29T01:50:00Z"]) assert.equal(backWords(at, now), "Vuelve por sí solo cuando pueda.", String(at));
  assert.equal(ballWords(one, all, full(null)), "El agente de Paid media no puede trabajar ahora: su cuenta ha llegado al límite de uso. Vuelve por sí solo cuando pueda. Mientras tanto, Marta puede contestarla a mano.");
  assert.match(ballWords(row("c", { next_action: "answer" }), { ...all, actor: marta }, full(null)), /^Tu agente no puede trabajar ahora: .* Contéstala tú, o espera\.$/);
  assert.ok(T.agent.states.account_limit && T.agent.failed.account_limit);
});

test("the thread says who did each thing, and never what this person may not read", () => {
  const draft = { text: "249 €", source: "Ficha 2", author: agent, created_at: at(9), id: "d" };
  const what = (one) => events(one).map((event) => event.what);
  assert.deepEqual(what(row("a", { state: "waiting", draft_by: agent })), ["asked", "prepared"]);
  assert.equal(events(row("a", { state: "waiting", draft_by: agent }))[1].hidden, true);
  assert.deepEqual(what(row("a", { state: "answered", draft, draft_by: agent, answer: reply("249 €") })), ["asked", "prepared", "approved"]);
  assert.deepEqual(what(row("a", { state: "answered", draft, draft_by: agent, answer: reply("250 €") })), ["asked", "prepared", "corrected"]);
  assert.deepEqual(what(row("a", { state: "closed", answer: reply("249 €"), closed_by: lucia, closed_at: at(10) })), ["asked", "answered", "closed"]);
  assert.deepEqual(what(row("a", { state: "answered", draft, draft_by: agent, answer: reply("239 €"), confirms: "old" })), ["asked", "prepared", "confirms"]);
  // Given back, and answered again by a person.
  const back = { draft, draft_by: agent, answer: reply("249 €"), feedback: { text: "¿Hasta cuándo?", author: lucia, created_at: at(10) } };
  assert.deepEqual(what(row("a", { rounds: [back], answer: back.answer })), ["asked", "prepared", "approved", "back"]);
  assert.deepEqual(what(row("a", { rounds: [back], state: "answered", answer: reply("Hasta enero", { revision: 2 }) })), ["asked", "prepared", "approved", "back", "answered"]);
  assert.equal(before(row("a", { rounds: [back] })).text, "249 €");
  assert.equal(before(row("a", { replaces: { id: "old", answer: reply("239 €") }, rounds: [back] })).text, "239 €");
});

test("only the answer in force is found, with the words of whoever searches or with others", () => {
  const saved = row("now", { state: "closed", answer: reply("La escapada cuesta 249 € para dos."), replaces: { id: "old", answer: reply("239 €", { holds_today: false }) } });
  const all = board([saved, row("again", { reference: { id: "now", answer: saved.answer } }), row("same", { state: "answered", answer: saved.answer, reference: { id: "now", answer: saved.answer } }), row("other", { subject: "Logotipo sobre fotos oscuras", text: "¿Cuál?", state: "closed", answer: reply("La blanca.") })]);
  const ids = (rows) => rows.map((one) => one.id);
  assert.deepEqual(ids(answers(all)), ["now", "other"]);
  assert.deepEqual(ids(search(all, "ESCAPADA")), ["now"]);
  // Whoever remembers the old figure gets to the one that took its place.
  assert.deepEqual(ids(search(all, "239")), ["now"]);
  assert.deepEqual(ids(search(all, "cuánto vale la escapada Salina")), ["now"]);
  assert.deepEqual(ids(search(all, "bicicletas")), []);
  assert.deepEqual(ids(matching(all, "precio de la escapada", { client_id: "sur", to: "paid" })), ["now"]);
  assert.deepEqual(ids(matching(all, "precio de la escapada", { client_id: "north" })), []);
  assert.equal(asking(all, "now").id, "again");
  // What a new answer may take the place of: with two words in common it is not the same thing yet, and an order is another thing.
  const asks = (subject, more = {}) => alike(all, row("new", { subject, text: "", ...more }))?.id ?? null;
  assert.equal(asks("Precio de la escapada"), "now");
  for (const kind of ["assignment", "problem"]) assert.equal(asks("Precio de la escapada", { kind }), null);
  assert.equal(asks("Precio de la escapada", { cites: { id: "now", answer: saved.answer } }), null);
  assert.equal(asks("Precio de la escapada", { reference: { id: "now", answer: saved.answer } }), null);
  const long = board([row("page", { subject: "El anuncio de la terraza abría la página de verano", state: "closed", answer: reply("Corregido.") })]);
  assert.equal(alike(long, row("new", { subject: "Texto del botón en el anuncio de la terraza", text: "" })), null);
});

test("a number is drawn with its sign or its measure, and nothing else of the text changes", () => {
  const drawn = (text) => together(text).replaceAll("\u00a0", "~");
  assert.equal(drawn("No: hoy, 26 de diciembre, cuesta 249 € en total."), "No: hoy, 26 de diciembre, cuesta 249~€ en total.");
  assert.equal(drawn("Un 4 % más, de 115 cm a 1,20 m; 12 m² y 22 mm."), "Un 4~% más, de 115~cm a 1,20~m; 12~m² y 22~mm.");
  assert.equal(drawn("$ 20 y 3 mesas, 2 hombres y 5 minutos"), "$~20 y 3 mesas, 2 hombres y 5 minutos");
  assert.equal(drawn("Quedan 5\n€ y nada más"), "Quedan 5\n€ y nada más", "a line that somebody ended stays ended");
  assert.deepEqual([together(null), together(undefined), together("")], [null, undefined, ""]);
  // Whoever copies it from the page finds it as well.
  const saved = row("now", { state: "closed", subject: "Tarifa", answer: reply("Cuesta 249 € para dos.") });
  assert.deepEqual(search(board([saved, row("other", { state: "closed", subject: "Otra", answer: reply("Son 249 noches.") })]), together("249 €")).map((one) => one.id), ["now"]);
});

test("what is read on screen is in its file, and nothing there is of one company", async () => {
  const folder = new URL("../deploy/example/requests/public/", import.meta.url);
  for (const name of ["page.js", "store.js", "model.js", "view.js", "forms.js", "my-agent.js", "guide.js"]) {
    const code = (await readFile(new URL(name, folder), "utf8")).replace(/^\s*(\/\/|\*|\/\*\*).*$/gm, "");
    assert.doesNotMatch(code, /[áéíóúñ¿¡]/i, name);
  }
  const said = JSON.stringify(T, (_, value) => (typeof value === "function" ? String(value) : value));
  assert.doesNotMatch(said, /Lucía|Marta|Hugo|Inés|Paid|Salina|Ejemplo/);
});
