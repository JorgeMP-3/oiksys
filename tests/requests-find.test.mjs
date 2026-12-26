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
      assert.match(answer, /No le he preguntado a nadie: estoy simulado, comparo palabras/, text);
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
      assert.match(answer, /^Lo más parecido que hay guardado:/, text);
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

  await t.test("an acted agent prepares what is written for the very question asked by hand, and in doubt it leaves it to its person", async () => {
    const draft = async (subject) => {
      await anew();
      const { item } = as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject, text: "Lo necesito hoy." });
      desk.asked(item);
      for (let i = 0; i < 200; i++) { const [turn] = (await desk.page({ area: change.to, clients: own })).turns; if (turn?.state === "done") break; await wait(2); }
      return as(areas[change.to].lead, false)({ action: "search", id: item.id }).item.draft?.source ?? null;
    };
    for (const text of [change.subject, change.question]) assert.equal(await draft(text), change.source, text);
    for (const text of [apart[0], apart[1], nothing[0]]) assert.equal(await draft(text), null, text);
  });
});
