// The box searches only what the page of each client would show, in a company without Plane.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { searchWaits } from "../test-support/search-waits.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs");
const { ContextStore } = await import("../src/context.mjs");

const [OWNER, READER, GUEST] = [randomUUID(), randomUUID(), randomUUID()];
const READ = ["clientes.leer", "context.leer"], ALL = [...READ, "context.editar", "context.confirmar"];
const NONE = { fuente: "respuestas", estado: "ok", resultados: [] };

async function office(t) {
  const f = await company(t, { names: { [OWNER]: "Luis Pardo", [READER]: "Eva Prado", [GUEST]: "Marta Olmo" }, guests: [GUEST], search: true });
  const here = await f.client("Óptica del Río"), there = await f.client("Academia");
  await f.give(OWNER, [here, there], ...ALL);
  await f.give(READER, here, ...READ);
  async function find(query, person = READER, question = "") {
    f.clock.now += 1000;
    const { status, body, stored } = await f.as(person, "GET", "/api/bff/v1/buscar?fuentes=respuestas&q=" + encodeURIComponent(query) + (question && "&pregunta=" + encodeURIComponent(question)));
    assert.deepEqual([status, stored, body.fuentes?.length], [200, "private, no-store", 1]);
    return body.fuentes[0];
  }
  return { ...f, here, there, find };
}

test("only readable answers affect results, order and the eleventh match, even for an owner", async t => {
  const f = await office(t), id = randomUUID();
  const write = async (client, key = randomUUID()) => {
    const title = client === f.here ? "Envíos" : "Reservado";
    assert.equal((await f.write(OWNER, client, key, 0, { title, text: "La dirección está en el albarán." })).status, 200);
  };
  await write(f.here, id);
  const first = await f.find("direccion");
  assert.deepEqual(first, { ...NONE, resultados: [{ tipo: "respuesta", id, titulo: "Óptica del Río · Envíos", asunto: "Envíos", contexto: "La dirección está en el albarán.", cliente: { id: f.here, nombre: "Óptica del Río" },
    url: `/next/clientes/?cliente=${f.here}&texto=${id}&version=1&desde=3&hasta=12` }] });
  for (let i = 0; i < 10; i++) await write(f.there);
  assert.deepEqual(await f.find("direccion"), first);
  assert.deepEqual(await f.find("reservado"), NONE);
  assert.equal((await f.find("direccion", OWNER)).estado, "parcial");
  assert.equal((await f.find("direccion", OWNER)).resultados.length, 10);
  assert.equal((await f.find("reservado", OWNER)).estado, "ok");
  assert.equal((await f.as(GUEST, "GET", "/api/bff/v1/buscar?q=direccion")).status, 403);

  for (const grants of [["clientes.leer"], ["context.leer"], ["clientes.leer", "context.editar", "context.confirmar"], []]) {
    await f.give(READER, f.here, ...grants);
    assert.deepEqual(await f.find("direccion"), NONE);
  }
  await f.give(READER, f.there, ...READ);
  assert.equal((await f.find("reservado")).resultados.length, 10);
  await f.give(OWNER, f.here, "clientes.leer");
  assert.deepEqual(await f.find("direccion", OWNER), NONE);
  assert.equal((await f.as(OWNER, "PATCH", "/api/admin/client-registry/" + f.there, { version: 1, state: "archived" })).status, 200);
  assert.deepEqual(await f.find("direccion"), NONE);
});

test("one result per text, all words in one visible version, and no trace of replaced or deleted words", async t => {
  const f = await office(t), id = randomUUID();
  const write = async (version, title, text) => assert.equal((await f.write(OWNER, f.here, id, version, { title, text })).status, 200);
  await write(0, "Primer título", "Obsoleto");
  await write(1, "Acceso al wifi", "En el vestíbulo. La clave está en recepción. Cierra a las siete.");
  await f.confirm(OWNER, f.here, id, 2);
  await write(2, "Segundo título", "Fugaz");
  const sentence = "La direccio\u0301n es la de siempre.";
  const text = "🍎 Más datos. ".repeat(120) + sentence + " Entrada por la derecha.";
  await write(3, "Acceso al despacho", text);
  for (const query of ["obsoleto", "primer", "segundo", "fugaz", "clave despacho", "wifi dirección"]) assert.deepEqual(await f.find(query), NONE);
  const page = (await f.page(READER, f.here)).body.texts[0];
  const older = (await f.find("CLAVE   wifi")).resultados;
  assert.equal(older.length, 1);
  assert.deepEqual([older[0].titulo, older[0].contexto, older[0].anterior], ["Óptica del Río · Acceso al wifi", "La clave está en recepción.", true]);
  assert.match(older[0].url, /&version=2&/);
  assert.ok(page.last_confirmed.text.includes(older[0].contexto));
  const now = (await f.find("DIRECCION  acceso")).resultados[0], where = new URL(now.url, f.base).searchParams;
  assert.equal(now.contexto, sentence);
  assert.equal(where.get("version"), String(page.version));
  assert.equal(page.text.slice(where.get("desde"), where.get("hasta")), "direccio\u0301n");
  assert.doesNotMatch(now.url, /direccion/i);
  assert.deepEqual((await f.find("acceso")).resultados.map(item => item.titulo), ["Óptica del Río · Acceso al despacho"]);
  assert.equal((await f.confirm(OWNER, f.here, id, 4)).status, 200);
  assert.deepEqual(await f.find("wifi"), NONE);
  assert.equal((await f.remove(OWNER, f.here, id, 4)).status, 200);
  assert.deepEqual(await f.find("direccion"), NONE);
  assert.deepEqual(await f.records(), [], "a search is not an agent read");
});

test("the database filter keeps accented words and literal punctuation, and the excerpt keeps the match in a long sentence", async t => {
  const f = await office(t), id = randomUUID();
  const text = "Antes ".repeat(120) + "pingüino en el CAÑÓN (.*) " + "después ".repeat(120);
  assert.equal((await f.write(OWNER, f.here, id, 0, { title: "Cómo llegar", text })).status, 200);
  const [found] = (await f.find("canon PINGUINO")).resultados;
  assert.match(found.contexto, /^….+CAÑÓN.+…$/);
  assert.ok(found.contexto.length <= 162);
  assert.equal((await f.find("(.*)")).resultados[0].id, id);
  assert.deepEqual(await f.find("(.+)"), NONE);
  assert.deepEqual(await f.find("\u0301\u0301"), NONE);
  assert.equal((await f.find("llegar como")).resultados[0].url, `/next/clientes/?cliente=${f.here}&texto=${id}&version=1`);
});

test("a whole question finds its text, in the singular or the plural, and of many first the ones that have it as it was written", async t => {
  const f = await office(t), holidays = randomUUID(), light = randomUUID();
  const write = async (id, title, text, client = f.here) => assert.equal((await f.write(OWNER, client, id, 0, { title, text })).status, 200);
  await write(holidays, "Días libres", "Las vacaciones se dicen antes del día 5. En agosto se cierra.");
  await write(light, "Se funde un foco", "La luz de repuesto está en el altillo.");
  const marked = async (query) => {
    const [found] = (await f.find(query)).resultados, where = new URL(found.url, f.base).searchParams;
    return [found.id, "Las vacaciones se dicen antes del día 5. En agosto se cierra.".slice(where.get("desde"), where.get("hasta"))];
  };
  for (const query of ["¿Hasta cuándo son las vacaciones?", "vacaciones de agosto", "vacación"]) assert.deepEqual(await marked(query), [holidays, "vacaciones"], query);
  for (const query of ["dónde están las luces", "luz"]) assert.deepEqual((await f.find(query)).resultados.map(({ id }) => id), [light], query);
  // A verb is not looked for by its root: what has not every word that counts is not found.
  assert.deepEqual(await f.find("pedir vacaciones"), NONE);
  // Only light words: all of them count, as always.
  assert.deepEqual((await f.find("se en la")).resultados.map(({ id }) => id).sort(), [holidays, light].sort());
  // Twelve texts with the singular, of a client that goes before: the one that has the word as it was written is not left out.
  for (let i = 0; i < 12; i++) await write(randomUUID(), "Muestra " + i, "Un tejido", f.there);
  const exact = randomUUID();
  await write(exact, "Dónde guardarlos", "Los tejidos, en el altillo");
  const all = await f.find("tejidos", OWNER);
  assert.deepEqual([all.estado, all.resultados.length, all.resultados[0].id], ["parcial", 10, exact]);
});

const HOURS = "Se cambia dos veces al año. Desde el 7 de enero, de nueve a dos y de cuatro a ocho.";
test("whoever names the client finds what is known of it, never by that name alone, and only of a client that they read", async t => {
  const f = await office(t), hours = randomUUID(), theirs = randomUUID();
  const write = async (id, title, text, client = f.here) => assert.equal((await f.write(OWNER, client, id, 0, { title, text })).status, 200);
  await write(hours, "Horario", HOURS);
  await write(randomUUID(), "Cómo paga", "A 30 días, por transferencia.");
  await write(theirs, "Horario", "Solo por las tardes.", f.there);
  const found = async (...asked) => (await f.find(...asked)).resultados.map(({ id }) => id), marked = ({ url }) => { const where = new URL(url, f.base).searchParams; return HOURS.slice(where.get("desde") ?? 0, where.get("hasta") ?? 0); };
  for (const query of ["horario optica", "¿Cuál es el horario de la Óptica del Río?", "nueve óptica"]) assert.deepEqual(await found(query), [hours], query);
  // What is marked is of the text, and not the name that brought it.
  assert.deepEqual([marked((await f.find("horario optica")).resultados[0]), marked((await f.find("nueve óptica")).resultados[0])], ["", "nueve"]);
  // The name alone is of the client itself, that is found apart, also if a piece of it is inside another word («río», «Horario»). And of one that they do not read there is nothing.
  for (const query of ["óptica", "óptica del río", "óptica teléfono", "academia", "horario academia"]) assert.deepEqual(await f.find(query), NONE, query);
  assert.deepEqual([await found("horario academia", OWNER), await found("horario", OWNER)], [[theirs], [theirs, hours]]);
  // Another text that says that name is found as always.
  const named = randomUUID();
  await write(named, "Cómo se llama", "«La óptica del río», en minúsculas.");
  assert.deepEqual(await found("óptica"), [named]);
});

test("with the whole question, the word that names the client brings what has another word of it, and of many the ones that have more", async t => {
  const f = await office(t), hours = randomUUID(), QUESTION = "¿a qué hora abre la óptica en enero?";
  const write = async (id, title, text, client = f.here) => assert.equal((await f.write(OWNER, client, id, 0, { title, text })).status, 200);
  for (let i = 0; i < 12; i++) await write(randomUUID(), "Pedido " + i, "Se entrega en enero.");
  await write(randomUUID(), "Cómo paga", "A 30 días, por transferencia.");
  await write(hours, "Horario", HOURS);
  await write(randomUUID(), "Horario", "En enero abre por las tardes, a otra hora.", f.there);
  const { estado, resultados } = await f.find("óptica", READER, QUESTION);
  assert.deepEqual([estado, resultados.length, resultados[0].id, resultados[0].contexto], ["parcial", 10, hours, "Desde el 7 de enero, de nueve a dos y de cuatro a ocho."]);
  assert.ok(resultados.every(({ cliente }) => cliente.id === f.here), "nothing of a client that they do not read, nor of another one that was not named");
  assert.deepEqual((await f.find("óptica", READER, "¿la óptica tiene aparcamiento?")), NONE);
  // The older page does not send it.
  assert.deepEqual(await f.find("óptica"), NONE);
});

test("signs do not send every text to the portal and a common match stops after one batch", async t => {
  const f = await office(t);
  const line = "¿Cuándo llega el envío? — Mañana, según la dirección. Cuesta 5 € y «no» se devuelve. “Avisar”.";
  await f.db.run(`WITH texts AS (INSERT INTO oiksys_context SELECT gen_random_uuid(), $1, $2, n FROM generate_series(1, 70) n RETURNING id)
    INSERT INTO oiksys_context_versions SELECT id, 1, 'Nota', $3, $2, 1 FROM texts`, [f.here, OWNER, line]);
  // Count what actually crossed the database boundary, independently of the ten results in the box.
  const store = f.server.permisosStore, snapshot = store.snapshot.bind(store), batches = [];
  store.snapshot = fn => snapshot(tx => fn({ ...tx, query: async (...args) => {
    const rows = await tx.query(...args);
    if (rows[0]?.body) batches.push(rows.length);
    return rows;
  } }));
  for (const q of ["envio inexistente", "optica", "??", "中文", "(.*)"]) assert.deepEqual(await f.find(q), NONE);
  assert.deepEqual(batches, []);
  assert.equal((await f.find("envio")).estado, "parcial");
  assert.ok(batches.length === 1 && batches[0] < 70);
  for (const q of ["5€", "??", "中文", "(.*)", "👋"]) {
    const id = randomUUID();
    assert.equal((await f.write(OWNER, f.here, id, 0, { title: "Otro", text: q })).status, 200);
    assert.deepEqual((await f.find(q)).resultados.map(item => item.id), [id]);
  }
});

test("an expired answer search never starts reading and a timeout is local to the search", async t => {
  const f = await office(t), permissions = f.server.permisosStore;
  const context = new ContextStore(f.db, permissions), catalogue = permissions.checkCatalogue.bind(permissions);
  let checked = false;
  permissions.checkCatalogue = async (id, tx) => {
    checked = true;
    const [row] = await tx.query("SELECT setting::int AS ms FROM pg_settings WHERE name='statement_timeout'");
    assert.ok(row.ms > 0 && row.ms <= searchWaits.source, "what is left of the time of the search");
    return catalogue(id, tx);
  };
  await assert.rejects(context.searchable(READER, { all: [], some: [], first: [] }, performance.now() - 1, () => false), /timeout/);
  assert.equal(checked, false);
  const before = await f.db.query("SHOW statement_timeout");
  assert.deepEqual(await f.find("nothing"), NONE);
  assert.equal(checked, true);
  assert.deepEqual(await f.db.query("SHOW statement_timeout"), before);
});

test("an unreadable permission fails only the answers, and a box opened before the update still works", async t => {
  const f = await office(t);
  // As it is stored: one of another application changes nothing, and the one of the answers is said, not «there is none».
  const answers = async () => (await f.as(READER, "GET", "/api/bff/v1/buscar?q=rio")).body.fuentes.find(source => source.fuente === "respuestas").estado;
  for (const [app, state] of [["crm", "ok"], ["context", "error"]]) {
    const [had] = await f.db.query("SELECT clients FROM permisos_persona WHERE user_id=$1 AND app=$2 AND action='leer'", [READER, app]);
    const put = clients => f.db.run("INSERT INTO permisos_persona VALUES ($1,$2,'leer',$4,$3,0) ON CONFLICT (user_id,app,action) DO UPDATE SET clients=excluded.clients", [READER, app, OWNER, clients]);
    await put('["not-a-client"]');
    assert.equal(await answers(), state, app);
    await put(had?.clients ?? "[]");
  }
  await f.write(OWNER, f.here, randomUUID(), 0, { title: "Río", text: "Reservado" });
  const store = f.server.permisosStore, original = store.clients.bind(store);
  store.clients = async (id, app, ...rest) => {
    if (app === "context") throw Error("private");
    return original(id, app, ...rest);
  };
  const path = "/api/bff/v1/buscar?q=rio%20optica";
  const old = (await f.as(READER, "GET", path + "&fuentes=clientes,herramientas")).body.fuentes;
  assert.deepEqual(old.map(source => [source.estado, source.resultados.length]), [["ok", 1], ["ok", 0]]);
  assert.deepEqual((await f.as(READER, "GET", path)).body.fuentes, [old[0], { ...NONE, fuente: "contactos" }, old[1], { ...NONE, estado: "error" }, { ...NONE, fuente: "personas" }]);
});
