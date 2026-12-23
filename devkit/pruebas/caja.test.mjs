// The transport of leer() inside OikSys (oiksys-caja.v1), without a browser: a fake window with its top page and a real
// MessageChannel. The shell's side is in the portal (public/herramientas/rele.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { enCaja, escucharCaja, pedirACaja, pedirPropia } from "../cliente/fuente/caja.ts";

function ventana() {
  const oyentes = new Set(), arriba = {};
  return {
    w: { parent: arriba, addEventListener: (_, f) => oyentes.add(f), removeEventListener: (_, f) => oyentes.delete(f) },
    arriba,
    llega: (e) => [...oyentes].forEach((f) => f(e)),
    oyentes,
  };
}

test("enCaja: dentro de un marco sí; arriba del todo o fuera del navegador, no", () => {
  const w = {}; w.parent = w;
  assert.equal(enCaja(w), false);
  assert.equal(enCaja({ parent: {} }), true);
  assert.equal(enCaja(undefined), false);
});

test("pide por el puerto que da la página de arriba y no por otro; cancelar avisa al shell", async (t) => {
  const v = ventana(), shell = new MessageChannel(), otro = new MessageChannel(), recibidos = [];
  t.after(() => { shell.port1.close(); otro.port1.close(); });
  shell.port1.onmessage = (e) => {
    recibidos.push(e.data);
    if (e.data.capacidad === "anuncios.totales") shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { gasto: 1 } });
    if (e.data.capacidad === "crm.resultados") shell.port1.postMessage({ v: 1, id: e.data.id, ok: false, status: 403, code: "caja_fuera_del_manifiesto" });
  };
  const lectura = pedirACaja("anuncios.totales", { client_id: "cl_1" }, undefined, v.w);
  // A port that does not come from the top page, or a message with another shape, is not accepted.
  v.llega({ source: {}, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [otro.port2] });
  v.llega({ source: v.arriba, data: { v: 2, tipo: "oiksys-caja.v1/puerto" }, ports: [otro.port2] });
  assert.equal(v.oyentes.size, 1);
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.equal(v.oyentes.size, 0, "un solo puerto: después no escucha más");
  assert.deepEqual(await lectura, { v: 1, id: "l1", ok: true, status: 200, datos: { gasto: 1 } });
  assert.deepEqual(await pedirACaja("crm.resultados", {}, undefined, v.w), { v: 1, id: "l2", ok: false, status: 403, code: "caja_fuera_del_manifiesto" });
  const corte = new AbortController(), lenta = pedirACaja("clientes.listar", {}, corte.signal, v.w);
  await new Promise((r) => setTimeout(r, 20));
  corte.abort();
  await assert.rejects(lenta, { name: "AbortError" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(recibidos, [
    { v: 1, id: "l1", capacidad: "anuncios.totales", params: { client_id: "cl_1" } },
    { v: 1, id: "l2", capacidad: "crm.resultados" },
    { v: 1, id: "l3", capacidad: "clientes.listar" },
    { v: 1, id: "l3", cancelar: true },
  ], "sin método, URL ni cabeceras");
});

test("el puerto que llega antes de la primera lectura no se pierde: se escucha desde que carga", async (t) => {
  const v = ventana(), shell = new MessageChannel();
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { gasto: 2 } });
  escucharCaja(v.w); // what @oiksys/cliente does on load
  assert.equal(v.oyentes.size, 1);
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  await new Promise((r) => setTimeout(r, 20)); // the tool takes a while to ask
  const corte = new AbortController(), plazo = setTimeout(() => corte.abort(), 2000);
  t.after(() => clearTimeout(plazo));
  assert.deepEqual(await pedirACaja("anuncios.totales", {}, corte.signal, v.w), { v: 1, id: "l1", ok: true, status: 200, datos: { gasto: 2 } });
  escucharCaja(v.w);
  assert.equal(v.oyentes.size, 0, "llamarla otra vez no abre otro oyente");
  const fuera = ventana(); fuera.w.parent = fuera.w;
  escucharCaja(fuera.w);
  assert.equal(fuera.oyentes.size, 0, "fuera de un marco no escucha nada");
});

test("cancelar mientras llega el puerto: rechaza en el acto y no pide nada después", async (t) => {
  const v = ventana(), shell = new MessageChannel(), recibidos = [];
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => recibidos.push(e.data);
  const corte = new AbortController(), lectura = pedirACaja("clientes.listar", {}, corte.signal, v.w);
  corte.abort();
  await assert.rejects(lectura, { name: "AbortError" });
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(recibidos, [], "la cancelada no llega al shell");
});

// The real leer(), with a test catalogue: inside a frame, not even a configured base opens a way to fetch.
test("leer(): dentro de un marco siempre por la caja, aunque se haya configurado una base", async (t) => {
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const fuente = new URL("../cliente/fuente/", import.meta.url), dir = mkdtempSync(path.join(tmpdir(), "devkit-leer-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ["leer.ts", "caja.ts"])
    writeFileSync(path.join(dir, f), readFileSync(new URL(f, fuente), "utf8").replace(/from "\.\/(capacidades|caja)"/g, 'from "./$1.ts"'));
  writeFileSync(path.join(dir, "capacidades.ts"),
    'export const CAPACIDADES = { "clientes.listar": { ruta: "/api/anuncios/v1/clients", query: [] }, "anuncios.probar": { ruta: "/api/anuncios/v1/action", query: [], tipo: "accion" } } as const;\n' +
    "export type IdCapacidad = keyof typeof CAPACIDADES; export type Parametros = Record<IdCapacidad, Record<string, never>>; export type Respuestas = Record<IdCapacidad, unknown>;\n");
  const v = ventana(), shell = new MessageChannel(), pedidas = [];
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { por: "caja" } });
  const antes = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => { globalThis.window = antes.window; globalThis.fetch = antes.fetch; });
  globalThis.window = v.w;
  globalThis.fetch = async (url) => { pedidas.push(String(url)); return Response.json({ por: "fetch" }); };
  const { leer, configurarTransporte } = await import(path.join(dir, "leer.ts"));
  configurarTransporte({ base: "https://oiksys.example", cabeceras: { "x-prueba": "1" } });
  const lectura = leer("clientes.listar");
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.deepEqual(await lectura, { por: "caja" });
  await assert.rejects(leer('anuncios.probar'), error => error.code === 'capacidad_no_es_lectura');
  assert.deepEqual(pedidas, [], "ningún fetch");
});

test("dentro de una caja la herramienta no reserva la columna de la barra; fuera, la deja", async () => {
  const { sinBarraEnCaja } = await import("../cliente/fuente/caja.ts");
  const documento = () => { const quitadas = []; return { quitadas, querySelector: (s) => s === ".ox-app[data-oiksys-shell]" ? { classList: { remove: (c) => quitadas.push(c) } } : null }; };
  const antes = globalThis.window;
  try {
    globalThis.window = { parent: {} };
    const dentro = documento(); sinBarraEnCaja(dentro);
    assert.deepEqual(dentro.quitadas, ["ox-app"]);
    const w = {}; w.parent = w; globalThis.window = w;
    const fuera = documento(); sinBarraEnCaja(fuera);
    assert.deepEqual(fuera.quitadas, [], "en local, con el simulador, la barra sigue");
  } finally { globalThis.window = antes; }
});


test("propia sends the contract message on the shell port", async (t) => {
  const v = ventana(), shell = new MessageChannel(), original = globalThis.window;
  globalThis.window = v.w;
  t.after(() => { globalThis.window = original; shell.port1.close(); });
  const request = { metodo: "POST", ruta: "/notas", consulta: {}, cuerpo: { texto: "nota" } };
  let received;
  shell.port1.onmessage = (e) => { received = e.data; shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 201, datos: { ok: true } }); };
  const pending = pedirPropia(request);
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.equal((await pending).status, 201);
  assert.deepEqual(received, { v: 1, id: "l1", propia: request });
});

test('action uses the box message and receives only the result envelope', async t => {
  const v = ventana(), shell = new MessageChannel(); t.after(() => shell.port1.close());
  let received;
  shell.port1.onmessage = event => {
    received = event.data;
    const error = event.data.ejecutar.cuerpo.error;
    shell.port1.postMessage(error ? { v: 1, id: event.data.id, ok: false, status: 409, code: error }
      : { v: 1, id: event.data.id, ok: true, status: 200, datos: { resumen: 'Hecho' } });
  };
  const pending = pedirACaja('anuncios.probar', { target: 'uno' }, undefined, v.w, { accion: { value: 1 } });
  v.llega({ source: v.arriba, data: { v: 1, tipo: 'oiksys-caja.v1/puerto' }, ports: [shell.port2] });
  assert.deepEqual((await pending).datos, { resumen: 'Hecho' });
  assert.deepEqual(received, { v: 1, id: 'l1', ejecutar: { capacidad: 'anuncios.probar', params: { target: 'uno' }, cuerpo: { value: 1 } } });
  assert.equal((await pedirACaja('anuncios.probar', {}, undefined, v.w, { accion: { error: 'cancelada_por_persona' } })).code, 'cancelada_por_persona');
  assert.equal((await pedirACaja('anuncios.probar', {}, undefined, v.w, { accion: { error: 'vista_previa_desactualizada' } })).code, 'vista_previa_desactualizada');
});

test("contexto: recibe el tamaño del marco y notifica cambios", async t => {
  const v = ventana(), shell = new MessageChannel(), old = globalThis.window;
  t.after(() => { globalThis.window = old; shell.port1.close(); });
  globalThis.window = v.w;
  const { escucharCaja, contexto, alCambiarContexto } = await import(`../cliente/fuente/caja.ts?context-test`);
  escucharCaja(v.w);
  v.llega({ source: v.arriba, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  const changes = [], stop = alCambiarContexto(x => changes.push(x));
  shell.port1.postMessage({ tipo: "contexto", bloque: { id: "ventas", lugar: "cliente", alto: "m" }, cliente: "cl_123" });
  assert.deepEqual(await contexto(), { lugar: "cliente", alto: "m", cliente: "cl_123" });
  shell.port1.postMessage({ tipo: "contexto", bloque: { id: "ventas", lugar: "cliente", alto: "s" }, cliente: "cl_456" });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(changes.length, 2); assert.equal(changes[1].alto, "s");
  stop();
  shell.port1.postMessage({ tipo: "contexto", bloque: null, cliente: null });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(changes.length, 2); assert.deepEqual(await contexto(), { lugar: "pagina", alto: null, cliente: null });
});
