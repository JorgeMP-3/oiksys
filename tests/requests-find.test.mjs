// Asking in one's own words, in a hurry and on a phone, gets to what is saved, and what is not saved gets no answer about
// something else. With the data that each company has on the first day, and with their acted agents.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";
import { actedDesk } from "../deploy/example/requests/acted.mjs";
import { createBoard, validate } from "../deploy/example/requests/board.mjs";
import { roster, samples } from "../deploy/example/requests/fixtures.mjs";
import { matching, search } from "../deploy/example/requests/public/model.js";

// What each phrase has to find, by the beginning of its subject. `apart`: what nobody has saved, though it shares a word
// with something that is. `nothing`: what shares none.
const COMPANIES = {
  "deploy/workshop/requests.json": {
    finds: {
      "Medida de la balda": ["A cuanto corto la balda", "cuanto mide la balda", "cuanto mide la balda de la ventana", "que medida lleva la balda", "balda", "la balda sigue siendo de 120?", "puedo cortar ya la balda de la libreria", "que medidas tiene lo de papel de rio",
        "Dime la medida buena de la balda", "Hoy cortamos la madera de la balda de la ventana de Librería Papel de Río. Dime a qué medida.", "oye la balda de la ventana cuanto era", "a cuantos cm va la balda", "la valda cuanto mide", "medida balda ventana", "la balda es de 115 o de 120",
        "sigue valiendo lo de la balda", "que largo tiene el estante de la ventana", "y la de la ventana a cuanto la corto", "voy a cortar la balda, a cuanto?", "a cuanto corto la balda que me pidio pepe ayer", "la baldita cuanto media", "medidas", "tengo la sierra lista, a cuanto va la balda", "BALDA VENTANA"],
      "Acabado del banco": ["de que color va el banco", "que barniz lleva el banco", "como es el acabado del banco", "como va el banco, mate o brillo", "que han elegido para el banco", "banco"],
      "La pared de la librería": ["que hago con la pared desnivelada", "la pared esta torcida que hacemos", "muro desnivelado", "han llegado las patas?", "el mueble baila"],
      "Tres muestras de barniz": ["donde estan las muestras de barniz", "donde deje las muestras"],
      "Color de los tiradores": ["de que color son los tiradores"],
    },
    apart: ["que barniz lleva la balda", "cuando hay que entregar la balda", "que color lleva la balda", "cuanto mide el banco", "cuanto mide la ventana", "cuanto mide la puerta", "medida de la encimera", "quien corta la balda", "donde esta la balda", "cuanto cuesta la balda", "cuantos tornillos lleva la balda de la ventana",
      "cuantas baldas son", "con que sierra corto la balda", "hay que lijar la balda de la ventana", "como se monta la balda de la ventana", "cuando corto la balda", "a que hora corto la balda", "por que mide eso la balda", "cuanto tarda en secar el barniz", "que barniz le doy a la puerta", "cuanto pesa la balda"],
    nothing: ["a que hora abre la tienda", "hay cola blanca", "cuantos dias de vacaciones me quedan", "que tal", "donde aparco la furgo"],
  },
  "deploy/example/requests/agency.json": {
    finds: {
      "Precio de la escapada": ["cuanto cuesta la escapada", "a cuanto sale salina", "que precio pongo hoy en el carrusel", "precio escapada", "precio de cala surna", "salina", "239 o 249?", "el carrusel de hoy lleva bien el precio?", "Hoy sale el carrusel de la escapada Salina, que ya está aprobado. Dime qué precio tiene que llevar.",
        "Esta tarde mando a imprenta los carteles de la escapada Salina, con 239 € en grande. ¿Los dejo así o hay que cambiar algo antes?", "cuanto vale la escapada", "la escapada sigue a 239", "cuanto cobramos por la escapada", "presio de la escpada", "que pongo de precio en los carteles", "dime el precio",
        "cuanto cuestan dos noches con desayuno", "a cuanto ponemos la escapada en el anuncio", "cuanto le pongo a la salina en la story", "cuantas noches son"],
      "Logotipo del hotel": ["que logo uso de noche", "logo en fotos oscuras", "que version del logo pongo", "uso el logo azul o el blanco"],
      "Duración de los vídeos": ["cuanto dura el video vertical", "cuantos segundos el reel", "de cuanto hago los videos verticales"],
      "Dos fotos de la terraza": ["donde estan las fotos de la terraza", "imagenes de la terraza", "tenemos fotos horizontales?"],
      "El anuncio de la terraza": ["el anuncio de la terraza ya esta bien?", "la pagina de verano sigue saliendo en el anuncio"],
    },
    apart: ["precio de la cena", "que precio tiene la cena de nochevieja", "cuanto cuesta la suite mirador", "cuanto cuesta el anuncio de la terraza", "cuanto cuesta el logo", "cuanto mide el logo", "cuando es la escapada", "hasta cuando se puede reservar la escapada", "que dia sale la escapada", "quien lleva la escapada",
      "que foto pongo en la escapada", "a que hora publicamos el video", "que musica lleva el video", "telefono del hotel", "cuantas habitaciones tiene el hotel", "donde esta el hotel", "terraza"],
    nothing: ["hay habitaciones libres", "a que hora publicamos hoy", "cuantos seguidores tenemos", "hay parking", "donde es la reunion"],
  },
};

for (const [file, { finds, apart, nothing }] of Object.entries(COMPANIES)) test(file, async (t) => {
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
  /** One errand, and what its agent did: which saved answer it has taken, and what it says. */
  async function errand(text, readable = own) {
    await desk.restart();
    begin();
    said.length = 0;
    const { turn } = await desk.page({ area: change.from, clients: own, command: { text } });
    for (let i = 0; i < 400; i++) { const one = (await desk.page({ area: change.from, clients: own })).turns.find(({ id }) => id === turn.id); if (one.state === "done") break; assert.notEqual(one.state, "failed", text); await wait(2); }
    const [now] = (await desk.page({ area: change.from, clients: readable })).turns, asked = said.find(({ action }) => action === "ask");
    return { asked: asked?.previous_id ?? null, answer: now?.answer ?? null, count: now?.steps.find(({ action }) => action === "search").count };
  }
  const subjects = board.items.filter((row) => row.answer).map((row) => row.subject), quoted = (answer) => subjects.filter((subject) => answer.includes(`«${subject}»`));

  await t.test("whoever asks as they speak gets to what is saved, from their agent and by hand", async () => {
    for (const [subject, phrases] of Object.entries(finds)) {
      const row = board.items.find((one) => one.answer && one.subject.startsWith(subject));
      // What it says when it is not sure has to work: the subject itself, and the question that was asked then.
      for (const text of [...phrases, row.subject]) {
        const { asked, answer, count } = await errand(text);
        assert.ok(answer.includes(`«${row.answer.text}»`), `${text}: ${answer}`);
        assert.equal(count, 1, text);
        if (row.to !== change.from) assert.equal(asked, row.id, text);
        if (row.state === "closed") assert.ok(search(board, text).some((one) => one.id === row.id), `${text}, by hand: ${search(board, text).map((one) => one.subject)}`);
      }
    }
  });

  await t.test("what nobody has saved gets no answer about something else, but why and what is near", async () => {
    for (const text of apart) {
      const { asked, answer } = await errand(text);
      assert.equal(asked, null, text);
      assert.ok(!board.items.some((row) => row.answer && answer.includes(row.answer.text)), `${text}: ${answer}`);
      assert.match(answer, /Estoy simulado: comparo palabras|Hay más de una respuesta guardada/, text);
      assert.ok(quoted(answer).length > 0, `${text}: it says what it would find: ${answer}`);
      assert.ok(search(board, text).length > 0, `${text}: a list shows what is near`);
    }
    for (const text of nothing) {
      const { asked, answer, count } = await errand(text);
      assert.deepEqual([asked, count, search(board, text).length], [null, 0, 0], text);
      assert.match(answer, /No he encontrado nada guardado con esas palabras. Estoy simulado/, text);
      assert.equal(quoted(answer).length, 2, answer);
    }
  });

  await t.test("the same thing asked again in other words, while the first question waits, is not asked twice", async () => {
    const [first, second] = Object.values(finds)[0];
    await errand(first);
    await desk.set(change.to, "off");
    said.length = 0;
    const { turn } = await desk.page({ area: change.from, clients: own, command: { text: second } });
    let now;
    for (let i = 0; i < 400; i++) { now = (await desk.page({ area: change.from, clients: own })).turns.find(({ id }) => id === turn.id); if (now.state === "done") break; await wait(2); }
    assert.equal(said.filter(({ action }) => action === "ask").length, 0);
    assert.ok(now.answer.includes(`«${change.previous}»`) && /Ya le he preguntado a .* todavía no han contestado/.test(now.answer), now.answer);
    const waiting = as(asker, false)({ action: "board" }).items.filter((row) => !row.sample);
    assert.deepEqual([waiting.length, now.steps.at(-1).request_id], [1, waiting[0].id], "and it says which one it is");
  });

  await t.test("the subjects that it names are only for who may read their client", async () => {
    for (const text of [apart[0], nothing[0], Object.values(finds)[0][0]]) assert.equal((await errand(text, [])).answer, null, text);
  });

  await t.test("while a request is being written, what is already answered is offered, and only that", () => {
    const { client_id } = board.items.find((row) => row.id === change.id), offered = (text) => matching(board, text, { client_id }).map((row) => row.id);
    for (const text of Object.values(finds)[0].slice(0, 6)) assert.equal(offered(text)[0] ?? null, change.id, text);
    for (const text of nothing) assert.deepEqual(offered(text), [], text);
  });

  await t.test("an acted agent prepares what is written for what is asked by hand in other words, and nothing for the rest", async () => {
    const ask = (subject) => as(asker, false)({ action: "ask", client_id: change.client, to: change.to, kind: "question", subject, text: "Lo necesito hoy." }).item;
    const draft = async (subject) => { await desk.restart(); begin(); const item = ask(subject); desk.asked(item); for (let i = 0; i < 200; i++) { const [turn] = (await desk.page({ area: change.to, clients: own })).turns; if (turn?.state === "done") break; await wait(2); } return as(areas[change.to].lead, false)({ action: "search", id: item.id }).item.draft?.source ?? null; };
    assert.equal(await draft(Object.values(finds)[0][0]), change.source);
    for (const text of [apart[0], apart[1], nothing[0]]) assert.equal(await draft(text), null, text);
  });
});
