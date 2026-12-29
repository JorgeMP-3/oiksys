// The box searches only what the page of each client would show, in a company without Plane.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs");

const [OWNER, READER, GUEST] = [randomUUID(), randomUUID(), randomUUID()];
const READ = ["clientes.leer", "context.leer"], ALL = [...READ, "context.editar", "context.confirmar"];
const NONE = { fuente: "respuestas", estado: "ok", resultados: [] };

async function office(t) {
  const f = await company(t, { names: { [OWNER]: "Luis Pardo", [READER]: "Eva Prado", [GUEST]: "Marta Olmo" }, guests: [GUEST], search: true });
  const here = await f.client("Óptica del Río"), there = await f.client("Academia");
  await f.give(OWNER, [here, there], ...ALL);
  await f.give(READER, here, ...READ);
  async function find(query, person = READER) {
    f.clock.now += 1000;
    const { status, body, stored } = await f.as(person, "GET", "/api/bff/v1/buscar?fuentes=respuestas&q=" + encodeURIComponent(query));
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
  assert.deepEqual(first, { ...NONE, resultados: [{ tipo: "respuesta", id, titulo: "Óptica del Río · Envíos", contexto: "La dirección está en el albarán.",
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

test("an unreadable permission fails only the answers, and a box opened before the update still works", async t => {
  const f = await office(t);
  await f.write(OWNER, f.here, randomUUID(), 0, { title: "Río", text: "Reservado" });
  const store = f.server.permisosStore, original = store.clients.bind(store);
  store.clients = async (id, app, ...rest) => {
    if (app === "context") throw Error("private");
    return original(id, app, ...rest);
  };
  const path = "/api/bff/v1/buscar?q=rio%20optica";
  const old = (await f.as(READER, "GET", path + "&fuentes=clientes,herramientas")).body.fuentes;
  assert.deepEqual(old.map(source => [source.estado, source.resultados.length]), [["ok", 1], ["ok", 0]]);
  assert.deepEqual((await f.as(READER, "GET", path)).body.fuentes, [...old, { ...NONE, estado: "error" }]);
});
