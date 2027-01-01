// A list of changes with one yes, in Inicio: what its row says, what is sent, and what is said when an answer does not come.
import assert from "node:assert/strict";
import test from "node:test";
import T, { kindOf } from "../public/_frame/v1/es-proposals.js";
import { byClient, listsOf } from "../public/_frame/v1/home-model.js";
import { apartIn, callsIn, changeRows, createChanges, dayOf, PROPOSALS, toldOf, whyOf } from "../public/_frame/v1/proposals-model.js";

const person = (name, id = null, photo = null) => ({ name, id, photo });
const item = (title, who = [person("Mateo")]) => ({ title, who, due: null, labels: [] });
const part = (id, name, own = {}) => ({ client: { id, name }, things: 2, items: [item("Cartel"), item("Guion · Cartel", [])], text: null, without: [{ kind: "person", name: "Iria", item: 1 }], ...own });
const waiting = (own = {}) => ({ id: "l1", operation: "plane-tasks.copy@1", purpose: "x", program: "Claude Code", verified: true, at: "2026-12-30T10:00:00Z", state: "prepared", leaves: "Plane", undo: false, subject: "Cartel", seen: "s1", parts: [part("a", "Benimar"), part("b", "Cierzo")], ...own });
const begun = { yes_at: "2026-12-30T10:20:00Z", begins_at: "2026-12-30T10:20:06Z" };
const over = (first, second, state = "ended") => ({ ...waiting({ state }), ...begun, seen: undefined, parts: [part("a", "Benimar", first), part("b", "Cierzo", second)] });
const done = { state: "done", made: 2, outcome: ["done", "done"], reason: null };
const rowsOf = (...lists) => changeRows({ proposals: lists });

test("a list says which agent prepared it, marks a name that nobody has checked and bounds what is drawn", () => {
  const agent = (program, verified) => rowsOf(waiting({ program, verified }))[0].proposal.program;
  assert.equal(agent("Mateo Lino"), "Agente · Nombre sin comprobar · «Mateo Lino»");
  assert.equal(agent("Mateo Lino", true), "Agente · «Mateo Lino»");
  assert.equal(agent("A" + "\u0303".repeat(270) + "\u202e", false), "Agente · Nombre sin comprobar · «A\u0303\u0303»");
  assert.equal(agent("W".repeat(300), false), "Agente · Nombre sin comprobar · «" + "W".repeat(59) + "…»");
});

test("a list waits in «Te toca» while there is something to say or to do, and once it is whole it is a notice", () => {
  const said = (one) => { const { mine, arrived } = listsOf(rowsOf(one)); return [mine.map(({ id }) => id).join() || (arrived.length ? "arrived" : ""), ...[...mine.flatMap(({ rows }) => rows), ...arrived].map(({ label, title, context, actions }) => [label, title, context, actions.join()])]; };
  const title = "Cartel, para dos clientes más";
  assert.deepEqual(said(waiting()), ["today", ["Copia preparada", title, "4 tareas · Benimar y Cierzo", "review"]]);
  assert.deepEqual(said(over(done, { state: "waiting", made: 1, outcome: ["done", "none"], reason: null }, "approved")), ["today", ["En marcha", title, "3 de 4 tareas creadas · Benimar y Cierzo", "see"]]);
  assert.deepEqual(said(over(done, { state: "stopped", made: 0, outcome: ["none", "none"], reason: "changed" })), ["today", ["Sin terminar", title, "2 de 4 tareas creadas · Benimar y Cierzo", "see"]]);
  assert.deepEqual(said(over(done, done)), ["arrived", ["Terminado", title, "4 tareas creadas · Benimar y Cierzo", "see"]]);
  // With other people than the ones that were read, or nobody knows: it is not a notice that can be missed.
  for (const what of ["differs", "unknown"]) assert.equal(said(over(done, { ...done, outcome: ["done", what] }))[0], "today");
  assert.deepEqual(said(waiting({ disabled: true }))[1].slice(0, 2), ["Plane desactivado para agentes", title]);
  // A client that they no longer have, and a change that no word here knows.
  assert.deepEqual(said({ ...over(done, { client: null, items: null, state: "stopped", made: 1, outcome: ["done", "none"], reason: "client" }), subject: null })[1].slice(1, 3), ["Una pieza, para dos clientes más", "3 de 4 tareas creadas · Benimar"]);
  // Many tasks of one client: each one is a part, and the client is said once.
  const each = (operation) => said(waiting({ operation, subject: "Medir el alero", parts: ["Medir el alero", "Pedir la chapa"].map((title) => part("a", "Benimar", { things: 1, items: [item(title)], without: [] })) }))[1].slice(0, 3);
  assert.deepEqual(each("plane-tasks.finish@2"), ["Tareas para terminar", "Terminar dos tareas", "2 tareas · Benimar"]);
  assert.deepEqual(each("plane-tasks.handover@2"), ["Tareas para pasar", "Pasar dos tareas a Mateo", "2 tareas · Benimar"]);
  assert.deepEqual(each("plane-tasks.reschedule@1"), ["Tareas para cambiar de día", "Cambiar de día dos tareas", "2 tareas · Benimar"]);
  assert.deepEqual(said(waiting({ operation: "otra.cosa@1", parts: [part("a", "Benimar")] }))[1].slice(0, 3), ["Cambios preparados", "Cartel, en Benimar", "2 cambios · Benimar"]);
});

test("another day is read with the one before, also when there was none, and an answer without it is not believed to have said so", () => {
  const moves = (was, due) => { const [{ list }] = rowsOf(waiting({ operation: "plane-tasks.reschedule@1", subject: "Cartel", parts: [part("a", "Benimar", { things: 1, items: [{ ...item("Cartel", []), due, was }], without: [] })] })), [one] = list.parts[0].items; return T.moves(one.was && dayOf(one.was), dayOf(one.due)); };
  assert.equal(moves("2030-01-04", "2030-01-07"), "Del viernes 4 de enero de 2030 al lunes 7 de enero de 2030");
  assert.equal(moves(null, "2030-01-07"), "Sin fecha. Pasa al lunes 7 de enero de 2030");
  assert.equal(T.moves("hoy, viernes 1 de enero", "mañana, sábado 2 de enero"), "De hoy, viernes 1 de enero, a mañana, sábado 2 de enero");
  assert.throws(() => moves(7, "2030-01-07"), { status: 502 });
  assert.equal("was" in rowsOf(waiting())[0].list.parts[0].items[0], false);
  // Which one was left, and why, in words of its own.
  for (const reason of ["not_theirs", "is_over", "other_day"]) assert.notEqual(whyOf("plane-tasks.reschedule@1", reason), whyOf("plane-tasks.reschedule@1", "anything"), reason);
});

test("«Inicio» and the client name the appointment change while the date still lies ahead", () => {
  const name = "Librería Papel de Río";
  for (const [operation, label, subject, prefix] of [
    ["appointments.make@1", "Cita apuntada", "el lunes 4 de enero de 2027 a las 10:00", "Cita "],
    ["appointments.move@1", "Cita movida", "del lunes 4 a las 10:00 al martes 5 de enero de 2027 a las 11:00", "Mover la cita "],
  ]) {
    const title = prefix + subject;
    const visit = part("a", name, { things: 1, items: [item("Escaparate de rebajas", [])], without: [] });
    const ended = (result) => waiting({ operation, subject, leaves: null, ...begun, state: "ended", parts: [{ ...visit, ...result }] });
    const lists = listsOf(rowsOf(ended({ ...done, made: 1, outcome: ["done"] })));
    const [home] = lists.arrived, [client] = byClient(lists, [{ id: "a", name }]).get("a");
    assert.deepEqual([home.title, home.label, client.title, client.label], [title, label, title, label]);
    assert.equal(rowsOf(ended({ state: "stopped", made: 0, outcome: ["unknown"], reason: null }))[0].label, "Sin terminar");
  }
});

test("nothing is believed of an answer that is not one, and a character that is not seen does not reach the page", () => {
  for (const wrong of [null, {}, { proposals: [null] }, { proposals: [waiting({ seen: undefined })] }, { proposals: [waiting({ parts: [] })] }, { proposals: [waiting({ parts: [part("a", "B", { items: [item("one")] })] })] },
    { proposals: [waiting({ parts: [part("a", "B", { client: null })] })] }, { proposals: [over(done, { ...done, outcome: ["yes", "done"] })] },
    { proposals: [waiting({ parts: [part("a", "B", { items: [item("one", ["Mateo"]), item("two")] })] })] }, { proposals: [{ ...over(done, done), yes_at: undefined }] }, { proposals: [{ ...over(done, done), begins_at: "soon" }] }]) assert.throws(() => changeRows(wrong), { message: "proposals_invalid" });
  const [row] = rowsOf(waiting({ subject: "Car\u202Etel\nx", parts: [part("a", "Benimar", { text: "uno\ndos\u200B\u0007", items: [item("a\u2066b", [person("Ma\u200Dteo", "p1", { src: "/photo", version: 2 })]), item("c")] })] }));
  assert.equal(row.title, "Cartel x, para Benimar");
  assert.deepEqual([row.list.parts[0].text, row.list.parts[0].items[0].title, row.list.parts[0].items[0].who], ["uno\ndos", "ab", [{ name: "Ma teo", id: "p1", photo: { src: "/photo", version: 2 } }]]);
});

const talk = (text, own = {}, more = {}) => waiting({ operation: "canales.say@1", leaves: "Canales", subject: "Obrador Lumbre", parts: [{ client: null, things: 1, text, message: { program: "Canales", account: "marta", place: "Canal", where: "Obrador Lumbre", everybody: ["@canal", "@todos"], ...own }, items: [item("Obrador Lumbre", [])], without: [], ...more }] });

test("a message for a program of outside says where it goes, and what others wrote there is only a name", () => {
  const [row] = rowsOf(talk("Hola"));
  assert.deepEqual([row.title, row.context, row.label, row.client], ["Mensaje para «Obrador Lumbre»", "«Hola» · Canales", "Mensaje preparado", null]);
  const [strange] = rowsOf(talk("Hola", { account: null, where: "Lum\u202ebre» · Enviado «", program: "Otro" }, {}));
  assert.deepEqual([strange.title, strange.context, strange.list.parts[0].message.account], ["Mensaje para «Lum bre' · Enviado '»", "«Hola» · Otro", null]);
  // Many for the same place are told apart by their words, and one that did not leave says it before them.
  const ends = (state, outcome) => rowsOf({ ...talk("El cartel de Reyes está mañana a las diez,\nen la puerta de la tienda", {}, { state, made: 0, outcome, reason: null }), ...begun, state: "ended", seen: undefined })[0].context, words = "«El cartel de Reyes está mañana a las diez, en…» · Canales";
  assert.deepEqual([ends("done", ["done"]), ends("stopped", ["none"]), ends("stopped", ["unknown"]), ends("stopped", null)], ["Enviado · " + words, "No enviado · " + words, "No se sabe si salió · " + words, "No se sabe si salió · " + words]);
  for (const wrong of [talk("Hola", { where: "" }), talk("Hola", { account: undefined }), talk("Hola", { everybody: undefined }), talk("Hola", { everybody: [""] }), talk("Hola", { somebody: "<@" }), talk("Hola", { somebody: [""] }), talk("Hola", { adds: "" }), talk(null), talk("Hola", {}, { client: { id: "a", name: "Benimar" } }),
    talk("Hola", {}, { things: 2, items: [item("a"), item("b")] })]) assert.throws(() => changeRows({ proposals: [wrong] }), { message: "proposals_invalid" });
  // What that program adds by itself is said only if its card says it.
  const ADDS = "Slack añade debajo una línea.";
  assert.deepEqual([rowsOf(talk("Hola", { adds: ADDS }))[0].list.parts[0].message.adds, "adds" in row.list.parts[0].message], [ADDS, false]);
  const { message } = row.list.parts[0];
  assert.deepEqual(["Hola", "Hola @Canal", "＠TODOS y @canal", "@cana"].map((text) => callsIn(message, text)), [[], ["@canal"], ["@canal", "@todos"], []]);
});

/** Inicio with one list, whose state is what the server says each time it is read. */
function page(answer, after, first = waiting()) {
  let rows = rowsOf(first), fresh = 0;
  const sent = [], left = [], waits = [];
  const home = { find: (key) => rows.find((row) => row.key === key) ?? null, rename: (key, words) => { rows = rows.map((row) => (row.key === key ? { ...row, ...words } : row)); }, load: async () => { rows = after ? rowsOf(after) : rows; }, finished: (key, what) => { left.push([key, what]); rows = []; }, fresh: () => { fresh++; }, state: () => ({ sources: { changes: { rows } } }) };
  const changes = createChanges({ home, send: async (url, body) => { sent.push([url, body]); if (!answer) throw new Error("down"); return answer; }, wait: (run, ms) => { waits.push([run, ms]); return waits.length; }, now: () => 5 });
  return { changes, sent, left, waits, row: () => rows[0], turn: (next) => { after = next; }, fresh: () => fresh };
}

test("two answers to the same letter are told apart in the list by how they begin", () => {
  const reply = { from: "marta@tejado.test", to: "ines@lumbre.test", received_at: "2026-12-30T12:20:00.000Z", check: "unknown", ready: true };
  const letter = (text) => waiting({ operation: "mail.reply@1", subject: "Re: El cartel de Reyes", parts: [{ client: null, things: 1, text, reply, without: [], items: [item("Re: El cartel de Reyes")] }] });
  const rows = changeRows({ proposals: [letter("Hola, Inés:\n\nEl roscón lo cambiamos hoy."), letter("El horario queda como dices, de nueve a dos, y los domingos hasta la una."), letter("Uno » de » dos"), letter("Hola, Inés:")] }, "Europe/Madrid", new Date("2027-01-01T10:00:00Z"));
  assert.deepEqual(rows.map(({ title }) => title), Array(4).fill("Re: El cartel de Reyes"));
  const rest = " · 30 dic, 13:20 · ines@lumbre.test";
  assert.deepEqual(rows.map(({ context }) => context), ["«El roscón lo cambiamos hoy.»", "«El horario queda como dices…»", "«Uno ' de ' dos»", "«Hola, Inés:»"].map((words) => words + rest));
  // The day is the one of the company, also for whoever reads it somewhere else: 23:30 of the 31st there is 00:30 of the 1st.
  const arrived = (received_at, now) => changeRows({ proposals: [waiting({ operation: "mail.reply@1", subject: "Re: El cartel de Reyes", parts: [{ client: null, things: 1, text: "Hecho", reply: { ...reply, received_at }, without: [], items: [item("Re: El cartel de Reyes")] }] })] }, "Europe/Madrid", new Date(now))[0].context.split(" · ")[1];
  assert.deepEqual([arrived("2026-12-31T22:05:00Z", "2026-12-31T22:50:00Z"), arrived("2026-12-31T22:05:00Z", "2026-12-31T23:30:00Z"), arrived("2026-12-31T23:30:00Z", "2026-12-31T23:50:00Z")], ["hoy, 23:05", "ayer, 23:05", "hoy, 0:30"]);
  // Its agent has the subject apart, because somebody else wrote it, and never the address. What its person corrected, neither.
  const wrote = [{ text: "Re: El cartel de Reyes", when: "Asunto del correo al que contesta, que llegó el 30 de diciembre de 2026 a las 13:20" }];
  const checked = "Remitente sin comprobar";
  assert.deepEqual([toldOf(rows[0], true), toldOf(rows[0], false)], [{ says: "«El roscón lo cambiamos hoy.»", wrote, checked }, { says: "", wrote, checked }]);
});

test("a question of the provider of a mailbox is whole unless the server says that it is cut", () => {
  const reply = { from: "marta@tejado.test", to: "ines@lumbre.test", received_at: "2026-12-30T12:20:00.000Z", check: "unknown", ready: true }, asked = { id: "q1", from: "Google", title: "¿Permitir?", text: "Una\nDos", choices: [{ id: "ALLOW_ONCE", label: "Permitir una vez", denies: false }] };
  const cutOf = (more) => rowsOf(waiting({ operation: "mail.reply@1", subject: "Re: El cartel", parts: [{ client: null, things: 1, text: "Hola", reply, without: [], items: [item("Re: El cartel")], question: { ...asked, ...more } }] }))[0].list.parts[0].question.cut;
  assert.deepEqual([cutOf({}), cutOf({ cut: true }), cutOf({ cut: "no" })], [false, true, false]);
});

test("the agent of whoever has a message is told the title and the line of its row, and of one that its person corrected only how it ended", () => {
  const cut = { ...begun, seen: undefined, state: "ended" }, ended = (outcome) => { const { parts: [part], ...one } = talk("El cartel está listo"); return { ...one, ...cut, parts: [{ ...part, state: "stopped", made: 0, outcome, reason: null }] }; };
  for (const [list, line, left] of [[talk("El cartel está listo"), "«El cartel está listo» · Canales", "Canales"], [ended(["unknown"]), "No se sabe si salió · «El cartel está listo» · Canales", "No se sabe si salió · Canales"], [ended(["none"]), "No enviado · «El cartel está listo» · Canales", "No enviado · Canales"]]) {
    const [row] = rowsOf(list), title = "Mensaje para «Obrador Lumbre»";
    assert.deepEqual([row.title, row.context, toldOf(row, true), toldOf(row, false)], [title, line, { title, says: line }, { title, says: left }]);
  }
});

const BAKERY = { id: "c1", name: "Obrador Lumbre" };
const first = (letter = {}, own = {}, more = {}) => waiting({ operation: "mail.write@1", subject: "Fotos del obrador", parts: [{ client: null, things: 1, text: "Hola, Inés:\n\nLas fotos son el viernes 8 a las diez.", items: [item("ines@lumbre.test", [])], without: [],
  letter: { from: "marta@tejado.test", to: "ines@lumbre.test", contact: { name: "Inés Lumbre", role: "Encargada", client: BAKERY }, wrote: null, ready: true, why: null, ...letter }, ...own }], ...more });
const stranger = { contact: null, to: "luis@sol.test", wrote: { name: "Inés Lumbre", check: "unknown", received_at: "2026-12-30T12:20:00.000Z", known: null } };

test("a new letter says who it is for by the card, a stranger is only their address, and two for the same person are told apart", () => {
  const rows = rowsOf(first(), first({}, { text: "Hola, Inés:\n\nY el cartel está listo." }, { subject: "El cartel" }), first(stranger));
  assert.deepEqual(rows.map(({ label, title, context, client }) => [label, title, context, client]), [
    ["Correo preparado", "Correo para Inés Lumbre, de Obrador Lumbre", "Fotos del obrador · «Las fotos son el viernes 8 a…»", null],
    ["Correo preparado", "Correo para Inés Lumbre, de Obrador Lumbre", "El cartel · «Y el cartel está listo.»", null],
    ["Correo preparado", "Correo para luis@sol.test", "Fotos del obrador · «Las fotos son el viernes 8 a…»", null]]);
  const lost = { to: null, contact: null, wrote: null, ready: false, why: "client" }, gone = rowsOf(first(lost, { text: null, items: null }, { subject: null }))[0];
  assert.deepEqual([gone.title, gone.context, gone.list.parts[0].letter.why, gone.actions], ["Correo para alguien que ya no ves", "", "client", ["review"]]);
  const ends = (outcome, reason = null) => rowsOf({ ...first({}, { state: outcome === "done" ? "done" : "stopped", made: 0, outcome: [outcome], reason }), ...begun, state: "ended", seen: undefined })[0].context;
  assert.deepEqual(["done", "none", "unknown"].map((what) => ends(what).split(" · ")[0]), ["Enviado", "No enviado", "No se sabe si salió"]);
  for (const wrong of [first({ to: null }), first({ contact: null }), first({ contact: { name: "Inés" } }), first({ ready: "yes" }), first({ why: "other" }), first({ wrote: stranger.wrote }), first({ ...stranger, wrote: { ...stranger.wrote, check: "fine" } }), first({ ...lost, to: "ines@lumbre.test" }),
    first({}, { text: null }), first({}, {}, { subject: null }), first({}, { things: 2, items: [item("a"), item("b")] }), first({}, { letter: undefined })]) assert.throws(() => rowsOf(wrong), { message: "proposals_invalid" });
});

test("the subject and the words of a new letter go with the yes as they were corrected, and are not lost if it is refused", async () => {
  const one = page({ status: 400, body: {} }, null, first()), { changes, row, sent } = one, { list } = row();
  assert.deepEqual([changes.subject(list), changes.draft(list)], [list.subject, list.parts[0].text]);
  changes.retitle(list, "Fotos: viernes 8\u200b"); changes.edit(list, "A las diez.");
  await changes.decide(row(), "approve");
  assert.deepEqual(sent, [[PROPOSALS, { id: "l1", decision: "approve", seen: "s1", text: "A las diez.", subject: "Fotos: viernes 8" }]]);
  assert.deepEqual([changes.problem(row().key), changes.draft(list), changes.subject(list)], ["letter", "A las diez.", "Fotos: viernes 8\u200b"]);
});

const given = (own = {}, more = {}) => waiting({ operation: "plane-tasks.give@1", subject: "Enviar el presupuesto", words: { title: 255, text: 500 }, parts: [part("a", "Cocinas Brizal", { things: 1, without: [], items: [{ ...item("Enviar el presupuesto", [person("Luis")]), due: "2027-01-08" }], ...own })], ...more });

test("a task for somebody says for whom, what and by when, and how it ended without its words being taken for ours", () => {
  const { words, ...sealed } = given(), ends = (outcome, reason = null) => rowsOf({ ...sealed, ...begun, state: "ended", seen: undefined, parts: [{ ...given().parts[0], state: outcome === "done" ? "done" : "stopped", made: outcome === "done" ? 1 : 0, outcome: [outcome], reason }] })[0];
  const [row] = rowsOf(given()), [none] = rowsOf(given({ items: [item("Enviar el presupuesto", [person("Luis")])] }));
  assert.deepEqual([row.label, row.title, row.context, none.context, row.actions, row.list.words], ["Tarea para otra persona", "Una tarea para Luis: «Enviar el presupuesto»", (new Date().getFullYear() === 2027 ? "Para el viernes 8 de enero · " : "Para el viernes 8 de enero de 2027 · ") + "Cocinas Brizal", "Sin fecha · Cocinas Brizal", ["review"], { title: 255, text: 500 }]);
  assert.deepEqual([ends("done").kind, ends("done").context.split(" · ")[0], ends("none", "same_title").kind, ends("unknown").context.split(" · ")[0]], ["notice", "Tarea puesta", "decision", "Tarea nueva"]);
  // Its words are only of one thing that has them, and only while it waits.
  for (const wrong of [given({}, { words: null }), given({}, { words: { title: 255 } }), given({}, { words: { title: 255, text: 0 } }), given({}, { subject: null }), given({ things: 2, items: [item("a"), item("b")] }), { ...ends("done").list, words }]) assert.throws(() => rowsOf(wrong), { message: "proposals_invalid" });
});

test("a task for oneself says so before the yes and after it, and never names them as somebody else", () => {
  const own = { for_you: true }, { words, ...sealed } = given({}, own), ends = (outcome) => rowsOf({ ...sealed, ...begun, state: "ended", seen: undefined, parts: [{ ...given().parts[0], state: outcome === "done" ? "done" : "stopped", made: outcome === "done" ? 1 : 0, outcome: [outcome], reason: null }] })[0];
  const [row] = rowsOf(given({}, own)), [other] = rowsOf(given());
  assert.deepEqual([row.label, row.title, row.context, row.list.for_you, row.list.words], ["Tarea para ti", "Una tarea para ti: «Enviar el presupuesto»", other.context, true, words]);
  assert.deepEqual([ends("done").title, ends("done").context.split(" · ")[0], ends("unknown").kind], ["Una tarea para ti: «Enviar el presupuesto»", "Tarea apuntada", "decision"]);
  // Without the words of a client that they do not see any more, it is still theirs.
  assert.equal(rowsOf({ ...sealed, ...begun, state: "approved", seen: undefined, subject: null, parts: [{ ...given().parts[0], client: null, items: null, text: null, without: null, state: "waiting", made: 0, outcome: null, reason: null }] })[0].title, "Una tarea para ti");
  // A change that has no words of its own for that is called as always.
  assert.deepEqual([kindOf("plane-tasks.copy@1", true), kindOf("other.thing@1", true)], [kindOf("plane-tasks.copy@1"), kindOf("other.thing@1")]);
});

test("emojis joined in one stay one in a title, nobody has corrected it for that, and what turns the line round goes out", async () => {
  const FAMILY = "👨\u200d👩\u200d👧 y el perro", of = (title) => given({ items: [item(title, [person("Luis")])] }, { subject: title }), one = page({ status: 400, body: {} }, null, of(FAMILY)), { changes, row, sent } = one, { list, title } = row();
  assert.deepEqual([changes.subject(list), list.parts[0].items[0].title, title], [FAMILY, FAMILY, `Una tarea para Luis: «${FAMILY}»`]);
  await changes.decide(row(), "approve");
  assert.equal(sent[0][1].subject, FAMILY);
  // What draws nothing is not read, nor does it part a word: it is what the program will draw.
  assert.equal(rowsOf(of("Cer\u200brar el pre\u00adsupuesto"))[0].list.subject, "Cerrar el presupuesto");
  assert.deepEqual(["a\u200db", "👨\u200d y", "a\u202eb", "a\u200bb\n"].map((title) => rowsOf(of(title))[0].list.subject), ["ab", "👨 y", "ab", "ab"]);
});

test("whoever is out of the project is told so, by the name of its program or without it", () => {
  assert.equal(whyOf("plane-tasks.give@1", "outside", { leaves: "Plane" }), "Ya no estás en ese proyecto de Plane, o ahí solo puedes mirar, así que no se ha seguido. Pide a quien lo administra que te añada.");
  assert.match(whyOf("plane-tasks.copy@1", "outside", {}), /^Ya no estás en ese proyecto, o ahí solo puedes mirar/);
});

test("the title and the text of a task go with the yes as its person left them, without a text too, and stay if they are refused", async () => {
  const one = page({ status: 400, body: {} }, null, given()), { changes, row, sent } = one, { list } = row();
  assert.deepEqual([changes.subject(list), changes.draft(list)], ["Enviar el presupuesto", ""]);
  changes.retitle(list, "Enviar el presupuesto\u200b y las medidas");
  await changes.decide(row(), "approve");
  changes.edit(list, "Con el IVA aparte.\nY a su correo.");
  await changes.decide(row(), "approve");
  await changes.decide(row(), "discard");
  assert.deepEqual(sent, [["", {}], ["Con el IVA aparte.\nY a su correo.", {}]].map(([text]) => [PROPOSALS, { id: "l1", decision: "approve", seen: "s1", text, subject: "Enviar el presupuesto y las medidas" }]).concat([[PROPOSALS, { id: "l1", decision: "discard", at: list.at }]]));
  assert.equal(changes.draft(list), "Con el IVA aparte.\nY a su correo.");
});

test("the yes is for what was on the screen, and whatever is answered, what is shown is what the server says", async () => {
  const key = "changes:l1", yes = async (...o) => { const one = page(...o); await one.changes.decide(one.row(), "approve"); return one; };
  const good = await yes({ status: 200, body: { result: "approved" } }, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved"));
  assert.deepEqual(good.sent, [[PROPOSALS, { id: "l1", decision: "approve", seen: "s1" }]]);
  assert.deepEqual([good.row().list.state, good.changes.problem(key), good.left], ["approved", null, []]);
  // Somebody changed something: what there is now is shown, with its own `seen`, and nothing is sent again by itself.
  const changed = await yes({ status: 409, body: {} }, waiting({ seen: "s2" }));
  assert.deepEqual([changed.changes.problem(key), changed.row().list.seen, changed.sent.length], ["changed", "s2", 1]);
  // The answer was lost: it had arrived, or it had not.
  assert.equal((await yes(null, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved"))).changes.problem(key), null);
  assert.equal((await yes(null)).changes.problem(key), "unsent");
  for (const [answer, decision, what] of [[200, "discard", "proposalDiscarded"], [404, "discard", "proposalGone"], [200, "read", "seen"], [404, "read", "seen"]]) {
    const one = page({ status: answer, body: {} });
    await one.changes.decide(one.row(), decision);
    assert.deepEqual([one.left, "seen" in one.sent[0][1]], [[[key, what]], false]);
  }
  // A no is for the one that was on the screen: of another, what there is now is shown, and nothing leaves.
  const another = page({ status: 409, body: {} }, waiting({ seen: "s2", changed: true }));
  await another.changes.decide(another.row(), "discard");
  assert.deepEqual([another.left, another.changes.problem(key), another.row().list.seen, another.sent[0][1].at], [[], "changed", "s2", waiting().at]);
  const down = page({ status: 503, body: {} });
  await down.changes.decide(down.row(), "discard");
  assert.deepEqual([down.left, down.changes.problem(key)], [[], "unsent"]);
});

test("a change can finish before the first read after the yes and still refresh today's appointments", async () => {
  const one = page({ status: 200 }, over(done, done));
  one.changes.follow();
  await one.changes.decide(one.row(), "approve");
  one.changes.follow(); one.changes.follow();
  assert.deepEqual([one.fresh(), one.waits.length], [1, 0]);
});

test("two presses send one, and what is being done is read again until it ends", async () => {
  const one = page({ status: 200, body: {} }, over(done, { state: "waiting", made: 0, outcome: null, reason: null }, "approved")), row = one.row();
  await Promise.all([one.changes.decide(row, "approve"), one.changes.decide(row, "approve")]);
  assert.equal(one.sent.length, 1);
  one.changes.follow(); one.changes.follow();
  assert.deepEqual(one.waits.map(([, ms]) => ms), [1500], "one reading at a time");
  await one.waits[0][0]();
  assert.deepEqual([one.waits.length, one.fresh()], [2, 0]);
  one.turn(over(done, done));
  await one.waits[1][0]();
  assert.deepEqual([one.waits.length, one.fresh()], [2, 1], "there may be new tasks of theirs");
});

test("for some seconds the yes can be taken back, and a page that is late is told that it has begun", async () => {
  const running = over({ state: "waiting", made: 0, outcome: null, reason: null }, { state: "waiting", made: 0, outcome: null, reason: null }, "approved"), key = "changes:l1";
  const one = page({ status: 200, body: { result: "undone" } }, running);
  assert.equal(one.changes.holds(one.row()), false, "nothing to take back yet");
  await one.changes.decide(one.row(), "approve");
  const [{ list }] = [one.row()];
  assert.deepEqual([list.yes, list.begins, one.changes.holds(one.row()), one.changes.holds({ list: { ...list, begins: new Date(5).toISOString() } })], [begun.yes_at, begun.begins_at, true, false]);
  one.turn(waiting({ seen: "s2" }));
  await one.changes.decide(one.row(), "undo");
  assert.deepEqual([one.sent[1][1], one.row().list.state, one.row().list.seen, one.changes.problem(key)], [{ id: "l1", decision: "undo" }, "prepared", "s2", null]);
  for (const [answer, what] of [[{ status: 409, body: {} }, "begun"], [null, "unsent"]]) {
    const late = page(answer, running);
    await late.changes.decide(late.row(), "approve");
    await late.changes.decide(late.row(), "undo");
    assert.deepEqual([late.changes.problem(key), late.row().list.state], [what, "approved"]);
  }
});

test("what is not the same for the other clients is marked, a price whole and nothing else", () => {
  const said = (text, ...others) => apartIn(text, others).map((one) => (one.apart ? `[${one.text}]` : one.text)).join("");
  assert.equal(said("Diseño · Desayunos a 3,50 €", "Diseño · Desayunos a 4 €"), "Diseño · Desayunos a [3,50 €]");
  assert.equal(said("Un taller desde 39 €. Se reserva.", "Un taller desde 45 €. Se reserva.", "Un taller desde 39 €. Se reserva."), "Un taller desde [39 €]. Se reserva.");
  assert.equal(said("Fotos de Benimar y el logo nuevo", "Fotos de Cierzo y el logo nuevo de siempre"), "Fotos de [Benimar] y el logo nuevo");
  assert.equal(said("Ven el sábado por la tarde", "Ven el viernes por la mañana"), "Ven el [sábado] por la [tarde]");
  assert.equal(said("Dos palabras juntas aquí", "Otra cosa aquí"), "[Dos palabras juntas] aquí");
  assert.deepEqual([said("igual", "igual"), said("solo"), said("", "algo"), said("algo", "")], ["igual", "solo", "", "[algo]"]);
  const long = (word) => `${word} `.repeat(20_000), began = performance.now();
  assert.equal(apartIn(long("uno"), [long("dos")]).filter(({ apart }) => apart).length, 1, "two long texts that share nothing");
  assert.ok(performance.now() - began < 1000);
});

test("the yes to a message carries its words, and that they call everybody only when they do", async () => {
  const good = { status: 200, body: {} }, first = page(good, talk("Hola"), talk("Hola")), sent = async (own, write) => { const row = own.row(); if (write !== undefined) own.changes.edit(row.list, write); await own.changes.decide(row, "approve"); return own.sent.at(-1)[1]; };
  assert.deepEqual(await sent(first), { id: "l1", decision: "approve", seen: "s1", text: "Hola" });
  assert.deepEqual(await sent(page(good, talk("Hola"), talk("Hola")), "Hola, @Todos"), { id: "l1", decision: "approve", seen: "s1", text: "Hola, @Todos", everybody: true });
  // A code that calls one person or a group: nobody reads whom, so it is said too.
  const codes = { somebody: ["<@", "<!subteam"] };
  assert.deepEqual(await sent(page(good, talk("Hola", codes), talk("Hola", codes)), "Mira, <@U02NORA002>"), { id: "l1", decision: "approve", seen: "s1", text: "Mira, <@U02NORA002>", everybody: true });
  await first.changes.decide(first.row(), "undo");
  assert.deepEqual(first.sent.at(-1)[1], { id: "l1", decision: "undo" });
  // Why nothing was sent, and the words that were written stay.
  for (const [status, code, problem] of [[409, "calls_everybody", "everybody"], [409, "changed", "changed"], [400, "invalid", "message"], [503, "unavailable", "unsent"]]) {
    const own = page({ status, body: { error: { code } } }, talk("Hola"), talk("Hola"));
    await sent(own, "Hola a las 10");
    assert.deepEqual([own.changes.problem(own.row().key), own.changes.draft(own.row().list)], [problem, "Hola a las 10"], code);
  }
});

test("what its person is writing stays when something else changes meanwhile, it is said, and that is what the yes sends", async () => {
  const at = (seen) => ({ ...talk("Hola"), seen }), one = page({ status: 409, body: { error: { code: "changed" } } }, at("s2"), at("s1")), now = () => { const { list } = one.row(); return [list.seen, one.changes.draft(list), one.changes.moved(list)]; };
  const write = (text) => one.changes.edit(one.row().list, text), yes = async () => { await one.changes.decide(one.row(), "approve"); const { seen, text } = one.sent.at(-1)[1]; return [seen, text]; };
  write("Hola a las 10");
  assert.deepEqual(now(), ["s1", "Hola a las 10", false]);
  assert.deepEqual(await yes(), ["s1", "Hola a las 10"]);
  assert.deepEqual([one.changes.problem("changes:l1"), ...now()], ["changed", "s2", "Hola a las 10", true]);
  // What they write next does not hide it, nor does another change bring back the words of the agent.
  write("Hola a las 11");
  one.turn(at("s3"));
  assert.deepEqual([await yes(), now()], [["s2", "Hola a las 11"], ["s3", "Hola a las 11", true]]);
  // With the words of the agent there is nothing of theirs to look after.
  write("Hola");
  assert.deepEqual(now(), ["s3", "Hola", false]);
});
