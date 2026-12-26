// Asking in one's own words, in a hurry and on a phone, shows what is near among what is saved, and asks nobody. Another area
// is asked only with the very subject or question of a saved answer, or with the errand that the page offers. With the data
// that each company has on the first day, and with their acted agents.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { createBoard, validate } from "../deploy/example/requests/board.mjs";
import { roster, samples } from "../deploy/example/requests/fixtures.mjs";
import { matching, search } from "../deploy/example/requests/public/model.js";
import T from "../deploy/example/requests/public/texts.js";

// `near`: what each phrase has to show, by the beginning of its subject. `apart`: what nobody has saved, though it shares a
// word with something that is. `nothing`: what shares none. `asks`: the case itself, as anybody would type it.
const COMPANIES = {
  "deploy/workshop/requests.json": {
    near: {
      "Medida de la balda": ["A cuanto corto la balda", "cuanto mide la balda", "que medida lleva la balda", "balda", "la balda sigue siendo de 120?", "puedo cortar ya la balda de la libreria", "que medidas tiene lo de papel de rio", "oye la balda de la ventana cuanto era", "a cuantos cm va la balda", "la valda cuanto mide",
        "que largo tiene el estante de la ventana", "voy a cortar la balda, a cuanto?", "la baldita cuanto media", "medidas"],
      "Acabado del banco": ["de que color va el banco", "que barniz lleva el banco", "como va el banco, mate o brillo", "banco"],
      "La pared de la librería": ["que hago con la pared desnivelada", "muro desnivelado", "han llegado las patas?", "el mueble baila"],
      "Tres muestras de barniz": ["donde estan las muestras de barniz", "donde deje las muestras"],
    },
    apart: ["¿Cuánto vale la balda?", "A cuánto sale la balda", "¿Qué grosor tiene la balda?", "¿Qué medida tiene la balda del baño?", "¿A qué altura va la balda?", "¿Cuánto cuesta la balda?", "que barniz lleva la balda", "cuando hay que entregar la balda", "cuanto mide la ventana", "medida de la ventana de la balda",
      "¿Cuánto mide la librería?", "Medida de la balda de la puerta", "No es la medida de la balda de la ventana", "Medida y grosor de la balda de la ventana", "por que mide eso la balda", "cuanto pesa la balda"],
    nothing: ["a que hora abre la tienda", "hay cola blanca", "que tal", "donde aparco la furgo"],
    asks: ["MEDIDA BALDA VENTANA", "Hola, dime la medida de la balda de la ventana, porfa", "que medida tiene la balda de la ventana?"],
  },
  "deploy/example/requests/agency.json": {
    near: {
      "Precio de la escapada": ["cuanto cuesta la escapada", "a cuanto sale salina", "que precio pongo hoy en el carrusel", "precio escapada", "precio de cala surna", "salina", "239 o 249?", "la escapada sigue a 239", "presio de la escpada", "que pongo de precio en los carteles", "dime el precio", "cuanto cuestan dos noches con desayuno",
        "Esta tarde mando a imprenta los carteles de la escapada Salina, con 239 € en grande. ¿Los dejo así o hay que cambiar algo antes?"],
      "Logotipo del hotel": ["que logo uso de noche", "logo en fotos oscuras", "que version del logo pongo"],
      "Duración de los vídeos": ["cuanto dura el video vertical", "cuantos segundos el reel"],
      "Dos fotos de la terraza": ["donde estan las fotos de la terraza", "tenemos fotos horizontales?"],
    },
    apart: ["¿Cuánto cuesta el desayuno?", "¿Cuánto cuesta una noche?", "¿Cuánto cuesta la escapada sin desayuno?", "Duración del vídeo horizontal", "precio de la escapada de invierno", "Precio de la escapada Salina sin desayuno", "Precio de la escapada Salina para cuatro", "precio de la cena", "cuanto cuesta la suite mirador", "quien lleva la escapada", "a que hora publicamos el video"],
    nothing: ["hay habitaciones libres", "a que hora publicamos hoy", "hay parking", "donde es la reunion"],
    asks: ["PRECIO ESCAPADA SALINA", "Hola, dime el precio de la escapada Salina, porfa", "que precio tiene la escapada salina?"],
  },
};

for (const [file, { near, apart, nothing, asks }] of Object.entries(COMPANIES)) test(file, async (t) => {
  const config = JSON.parse(await readFile(new URL("../" + file, import.meta.url))), { areas, change } = config, team = roster(config);
  for (const [id, client] of Object.entries(config.clients)) client.id = id;
  const own = config.people[areas[change.from].lead].clients, grants = Object.fromEntries(["leer", "ask", "answer", "approve", "close"].map((key) => [key, own])), clients = own.map((id) => ({ id, name: config.clients[id].name }));
  // Each errand finds the first day: an agent writes only some times a day.
  let run;
  const begin = () => { run = createBoard(samples(config, team, Date.now()), areas); };
  begin();
  const as = (key, agent) => (command) => run({ actor: team.actor(key, agent), clients, grants }, command.action === "board" ? command : validate(command, agent));
  const asker = areas[change.from].lead, board = as(asker, false)({ action: "board" });
  const said = [], desk = actedDesk({ config, team, pace: 0, perform: async (key, command) => { said.push(command); return as(key, true)(command); } });
  const saved = (subject) => board.items.find((row) => row.answer && row.subject.startsWith(subject)), subjects = board.items.filter((row) => row.answer).map((row) => row.subject);
  /** One errand as it ends. `own`: the clients that its person may read when they look at it. */
  async function ends(text, readable = own) {
    const { turn } = await desk.page({ area: change.from, clients: own, command: { text } });
    for (let i = 0; i < 400; i++) { const one = (await desk.page({ area: change.from, clients: own })).turns.find(({ id }) => id === turn.id); if (one.state === "done") break; assert.notEqual(one.state, "failed", text); await wait(2); }
    return (await desk.page({ area: change.from, clients: readable })).turns.find(({ id }) => id === turn.id) ?? null;
  }
  const anew = async () => { await desk.restart(); begin(); said.length = 0; };
  /** The same on a first day: which saved answer it asks about, what it says and which ones it leaves open to its person. */
  async function errand(text, readable) {
    await anew();
    const turn = await ends(text, readable), asked = said.find(({ action }) => action === "ask");
    return { asked: asked?.previous_id ?? null, answer: turn?.answer ?? null, count: turn?.steps[0].count, opened: turn?.steps.filter((step) => step.action === "search" && step.request_id).map((step) => step.request_id) };
  }
  const waiting = () => as(asker, false)({ action: "board" }).items.filter((row) => !row.sample);

  await t.test("whoever asks as they speak has what is saved in front, with the way to open it, and nobody is asked", async () => {
    for (const [subject, phrases] of Object.entries(near)) for (const text of phrases) {
      const row = saved(subject), { asked, answer, count, opened } = await errand(text), found = search(board, text).slice(0, 2).map((one) => one.subject);
      assert.equal(asked, null, text);
      assert.ok(answer.includes(`${row.subject}: «${row.answer.text}»`) && opened.includes(row.id), `${text}: ${answer}`);
      assert.equal(count, opened.length, text);
      // Whoever reads it on a phone knows before the figure that nobody has confirmed it and that nobody has been asked.
      assert.match(answer, /^Sin confirmar hoy\. No he preguntado a nadie\.\nLo más parecido que hay guardado:\n· /, text);
      assert.match(answer, /\nÁbrelo para preguntar si sigue valiendo\.$/, text);
      assert.ok(found.includes(row.subject), `${text}, by hand: ${found}`);
    }
  });

  await t.test("the errand that the page offers, the very subject and the very question are asked, whatever the signs and the courtesy", async () => {
    for (const text of [config.agents.errands.change, change.subject, change.question, ...asks]) {
      const { asked, answer, count } = await errand(text);
      assert.deepEqual([asked, count], [change.id, 1], text);
      assert.ok(answer.includes(`«${change.previous}»`) && /Se lo he preguntado a/.test(answer), answer);
    }
  });

  await t.test("what only looks like something saved is not asked: it is shown as what is near", async () => {
    for (const text of apart) {
      const { asked, answer, opened } = await errand(text);
      assert.deepEqual([asked, waiting().length], [null, 0], text);
      assert.match(answer, /^Sin confirmar hoy\. No he preguntado a nadie\.\nLo más parecido/, text);
      assert.ok(opened.length > 0 && search(board, text).length > 0, text);
    }
    for (const text of nothing) {
      const { asked, answer, count, opened } = await errand(text);
      assert.deepEqual([asked, count, opened, search(board, text)], [null, 0, [], []], text);
      assert.match(answer, /No he encontrado nada guardado con esas palabras. Estoy simulado/, text);
      assert.equal(subjects.filter((subject) => answer.includes(`«${subject}»`)).length, 2, answer);
    }
  });

  await t.test("what somebody is already asking is not asked twice, neither after an agent nor after a person", async () => {
    const byHand = () => desk.asked(as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject: change.subject, text: "Lo voy a usar hoy. ¿Sigue valiendo?", previous_id: change.id }).item);
    for (const first of [() => ends(change.subject), byHand]) {
      await anew();
      await desk.set(change.to, "off");
      await first();
      const { answer, steps } = await ends(config.agents.errands.change), [one, ...more] = waiting();
      assert.deepEqual([more, steps.at(-1).request_id], [[], one.id], "and it says which one it is");
      assert.ok(answer.includes(`«${change.previous}»`) && /Ya se le ha preguntado a .* todavía no han contestado/.test(answer), answer);
    }
  });

  await t.test("the subjects that it names are only for who may read their client", async () => {
    for (const text of [apart[0], nothing[0], change.subject]) assert.equal((await errand(text, [])).answer, null, text);
  });

  await t.test("while a request is being written, what is near is offered", () => {
    const { client_id } = board.items.find((row) => row.id === change.id), offered = (text) => matching(board, text, { client_id }).map((row) => row.id);
    for (const text of Object.values(near)[0].slice(0, 6)) assert.equal(offered(text)[0], change.id, text);
    for (const text of nothing) assert.deepEqual(offered(text), [], text);
  });

  // What the agent of the area that is asked leaves for its person to approve, when somebody asks by hand.
  const draft = async (subject, { text = "Lo necesito hoy.", previous_id, first = () => {} } = {}) => {
    await anew();
    first();
    const { item } = as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject, text, previous_id });
    return prepared(item);
  };
  async function prepared(item) {
    desk.asked(item);
    for (let i = 0; i < 400; i++) { const [turn] = (await desk.page({ area: change.to, clients: own })).turns; if (turn?.state === "done" && turn.request_id === item.id) break; await wait(2); }
    const { state, draft: made } = lead()({ action: "search", id: item.id }).item;
    return state === "waiting" ? made.text : null;
  }
  const lead = () => as(areas[change.to].lead, false), others = board.items.filter((row) => row.answer && !row.reference && row.client_id === change.client && row.to === change.to && row.state === "closed" && row.id !== change.id);

  await t.test("the draft for the very subject or question of the case is its new sheet, by hand or through an agent", async () => {
    for (const text of [change.subject, change.question]) assert.equal(await draft(text), change.current, text);
    assert.equal(await draft(change.subject, { text: change.followUp, previous_id: change.id }), change.current);
    await errand(change.subject);
    for (let i = 0; i < 400 && waiting()[0].state === "open"; i++) await wait(2);
    assert.equal(lead()({ action: "search", id: waiting()[0].id }).item.draft.text, change.current);
  });

  await t.test("the draft for any other saved subject is what that one says, and never what another one does", async () => {
    assert.ok(others.length > 1);
    for (const { id, subject, answer } of others) {
      assert.equal(await draft(subject), answer.text, subject);
      // Whoever asks if it still holds has it in front. That is for a person, whoever asked.
      assert.equal(await draft(subject, { text: "¿Sigue valiendo?", previous_id: id }), null, subject);
      assert.equal((await errand(subject)).asked, id);
      await wait(20);
      assert.equal(waiting()[0].state, "open", subject);
    }
  });

  await t.test("in doubt there is no draft: what only looks like it, what points to another one and what has come back are for a person", async () => {
    const [{ id, subject, answer }] = others;
    for (const text of [...apart, ...nothing]) assert.equal(await draft(text), null, text);
    assert.equal(await draft(apart[0], { previous_id: change.id }), null);
    assert.equal(await draft(change.subject, { previous_id: id }), null);
    // The same hurry in two requests does not make them the same one.
    const answered = (name, text, reply) => { const { item } = as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject: name, text }); lead()({ action: "answer", id: item.id, text: reply, source: "Una llamada" }); return item.id; };
    assert.equal(await draft("Otro asunto", { text: "Corre mucha prisa.", first: () => answered("Un asunto", "Corre mucha prisa.", "Sí.") }), null);
    // Two saved answers with the same name: which one it is, a person knows.
    assert.equal(await draft(subject, { first: () => answered(subject, "¿Y ahora?", "Otro.") }), null);
    // What came back asks for something that the draft did not say.
    assert.equal(await draft(subject), answer.text);
    const [{ id: back }] = waiting();
    lead()({ action: "approve", id: back, draft_id: lead()({ action: "search", id: back }).item.draft.id });
    assert.equal(await prepared(as(asker, false)({ action: "answer", id: back, feedback: "¿Y en el otro sitio?" }).item), null);
  });

  await t.test("what an agent has left to its person is not begun again when somebody opens it", async () => {
    assert.equal(await draft(apart[0]), null);
    const [{ id }] = waiting(), turns = async () => (await desk.page({ area: change.to, clients: own })).turns.filter((turn) => turn.request_id === id).length;
    for (const who of [lead(), as(asker, false)]) desk.asked(who({ action: "search", id }).item);
    await wait(10);
    assert.equal(await turns(), 1);
  });

  await t.test("what a person has confirmed today is not said to be unconfirmed: each answer says its own", async () => {
    const [text] = Object.values(near)[0], confirm = (id) => { const row = board.items.find((one) => one.id === id), { item } = as(asker, false)({ action: "ask", client_id: row.client_id, to: row.to, kind: "question", subject: row.subject, text: "¿Sigue valiendo?", previous_id: id }); lead()({ action: "answer", id: item.id, confirms: id }); };
    await anew();
    confirm(change.id);
    const lines = (await ends(text)).answer.split("\n");
    assert.deepEqual(lines.slice(0, 2), ["No he preguntado a nadie.", "Lo más parecido que hay guardado:"]);
    assert.equal(lines[2], `· ${change.subject}, confirmado hoy: «${change.previous}»`);
    // Beside it, one that nobody has confirmed says so, before what it says.
    const two = T.acted.near([["Uno", "1", true], ["Otro", "2", null]], true);
    assert.equal(two, "No he preguntado a nadie.\nLo más parecido que hay guardado:\n· Uno, confirmado hoy: «1»\n· Otro, sin confirmar hoy: «2»\nÁbrelo para preguntar si sigue valiendo.");
  });

  await t.test("the sheet goes on being the draft once it is what is saved, and not when a person has decided something else after it", async () => {
    const decided = (text, source) => () => { const { item } = as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject: change.subject, text: change.followUp, previous_id: change.id }); lead()({ action: "answer", id: item.id, text, source, replaces: change.id }); };
    assert.equal(await draft(change.subject, { first: decided(change.current, change.source) }), change.current);
    // Also when they correct it and leave where it comes from as it was.
    for (const source of ["Una llamada", change.source]) assert.equal(await draft(change.subject, { first: decided("Otra cifra, que se acordó ayer.", source) }), "Otra cifra, que se acordó ayer.", source);
  });
});
