// The transport of readCapability() inside OikSys (oiksys-caja.v1), without a browser: a fake window with its top page and a real
// MessageChannel. The shell's side is in the portal (public/herramientas/rele.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { askBox, askOwn, dropBarInBox, inBox, listenForBox } from "../client/source/box.ts";

function fakeWindow() {
  const listeners = new Set(), top = {};
  return {
    w: { parent: top, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) },
    top,
    arrive: (e) => [...listeners].forEach((f) => f(e)),
    listeners,
  };
}

test("inBox: yes inside a frame; no at the top or outside the browser", () => {
  const w = {}; w.parent = w;
  assert.equal(inBox(w), false);
  assert.equal(inBox({ parent: {} }), true);
  assert.equal(inBox(undefined), false);
});

test("it asks through the port of the top page and no other; cancelling tells the shell", async (t) => {
  const v = fakeWindow(), shell = new MessageChannel(), other = new MessageChannel(), received = [];
  t.after(() => { shell.port1.close(); other.port1.close(); });
  shell.port1.onmessage = (e) => {
    received.push(e.data);
    if (e.data.capacidad === "anuncios.totales") shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { gasto: 1 } });
    if (e.data.capacidad === "crm.resultados") shell.port1.postMessage({ v: 1, id: e.data.id, ok: false, status: 403, code: "caja_fuera_del_manifiesto" });
  };
  const read = askBox("anuncios.totales", { client_id: "cl_1" }, undefined, v.w);
  // A port that does not come from the top page, or a message with another shape, is not accepted.
  v.arrive({ source: {}, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [other.port2] });
  v.arrive({ source: v.top, data: { v: 2, tipo: "oiksys-caja.v1/puerto" }, ports: [other.port2] });
  assert.equal(v.listeners.size, 1);
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.equal(v.listeners.size, 0, "a single port: it stops listening");
  assert.deepEqual(await read, { v: 1, id: "l1", ok: true, status: 200, datos: { gasto: 1 } });
  assert.deepEqual(await askBox("crm.resultados", {}, undefined, v.w), { v: 1, id: "l2", ok: false, status: 403, code: "caja_fuera_del_manifiesto" });
  const cut = new AbortController(), slow = askBox("clientes.listar", {}, cut.signal, v.w);
  await new Promise((r) => setTimeout(r, 20));
  cut.abort();
  await assert.rejects(slow, { name: "AbortError" });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(received, [
    { v: 1, id: "l1", capacidad: "anuncios.totales", params: { client_id: "cl_1" } },
    { v: 1, id: "l2", capacidad: "crm.resultados" },
    { v: 1, id: "l3", capacidad: "clientes.listar" },
    { v: 1, id: "l3", cancelar: true },
  ], "no method, URL or headers");
});

test("a port that arrives before the first read is not lost: it listens from the load", async (t) => {
  const v = fakeWindow(), shell = new MessageChannel();
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { gasto: 2 } });
  listenForBox(v.w); // what @oiksys/client does on load
  assert.equal(v.listeners.size, 1);
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  await new Promise((r) => setTimeout(r, 20)); // the tool takes a while to ask
  const cut = new AbortController(), deadline = setTimeout(() => cut.abort(), 2000);
  t.after(() => clearTimeout(deadline));
  assert.deepEqual(await askBox("anuncios.totales", {}, cut.signal, v.w), { v: 1, id: "l1", ok: true, status: 200, datos: { gasto: 2 } });
  listenForBox(v.w);
  assert.equal(v.listeners.size, 0, "calling it again opens no other listener");
  const outside = fakeWindow(); outside.w.parent = outside.w;
  listenForBox(outside.w);
  assert.equal(outside.listeners.size, 0, "outside a frame it listens to nothing");
});

test("cancelling before the port arrives rejects at once and asks for nothing later", async (t) => {
  const v = fakeWindow(), shell = new MessageChannel(), received = [];
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => received.push(e.data);
  const cut = new AbortController(), read = askBox("clientes.listar", {}, cut.signal, v.w);
  cut.abort();
  await assert.rejects(read, { name: "AbortError" });
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(received, [], "the cancelled one does not reach the shell");
});

// The real readCapability(), with a test catalogue: inside a frame, not even a configured base opens a way to fetch.
test("readCapability(): inside a frame always through the box, also with a base set", async (t) => {
  const { mkdtempSync, readFileSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  const source = new URL("../client/source/", import.meta.url), dir = mkdtempSync(path.join(tmpdir(), "devkit-read-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const f of ["read.ts", "box.ts", "es.ts"])
    writeFileSync(path.join(dir, f), readFileSync(new URL(f, source), "utf8").replace(/from "\.\/(capabilities|box|es)"/g, 'from "./$1.ts"'));
  writeFileSync(path.join(dir, "capabilities.ts"),
    'export const CAPABILITIES = { "clientes.listar": { path: "/api/anuncios/v1/clients", query: [] }, "anuncios.probar": { path: "/api/anuncios/v1/action", query: [], kind: "action" } } as const;\n' +
    "export type CapabilityId = keyof typeof CAPABILITIES; export type CapabilityParams = Record<CapabilityId, Record<string, never>>; export type CapabilityAnswers = Record<CapabilityId, unknown>;\n");
  const v = fakeWindow(), shell = new MessageChannel(), requested = [];
  t.after(() => shell.port1.close());
  shell.port1.onmessage = (e) => shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 200, datos: { by: "box" } });
  const before = { window: globalThis.window, fetch: globalThis.fetch };
  t.after(() => { globalThis.window = before.window; globalThis.fetch = before.fetch; });
  globalThis.window = v.w;
  globalThis.fetch = async (url) => { requested.push(String(url)); return Response.json({ by: "fetch" }); };
  const { readCapability, configureTransport } = await import(path.join(dir, "read.ts"));
  configureTransport({ base: "https://oiksys.example", headers: { "x-test": "1" } });
  const read = readCapability("clientes.listar");
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.deepEqual(await read, { by: "box" });
  await assert.rejects(readCapability('anuncios.probar'), error => error.code === 'capacidad_no_es_lectura');
  assert.deepEqual(requested, [], "no fetch");
});

test("inside a box the tool does not keep the column of the bar; outside it does", async () => {
  const fakeDocument = () => { const removed = []; return { removed, querySelector: (s) => s === ".ox-app[data-oiksys-shell]" ? { classList: { remove: (c) => removed.push(c) } } : null }; };
  const before = globalThis.window;
  try {
    globalThis.window = { parent: {} };
    const inside = fakeDocument(); dropBarInBox(inside);
    assert.deepEqual(inside.removed, ["ox-app"]);
    const w = {}; w.parent = w; globalThis.window = w;
    const outside = fakeDocument(); dropBarInBox(outside);
    assert.deepEqual(outside.removed, [], "on your computer, with the simulator, the bar stays");
  } finally { globalThis.window = before; }
});

test("own API: sends the contract message on the shell port", async (t) => {
  const v = fakeWindow(), shell = new MessageChannel(), original = globalThis.window;
  globalThis.window = v.w;
  t.after(() => { globalThis.window = original; shell.port1.close(); });
  const request = { metodo: "POST", ruta: "/notes", consulta: {}, cuerpo: { text: "note" } };
  let received;
  shell.port1.onmessage = (e) => { received = e.data; shell.port1.postMessage({ v: 1, id: e.data.id, ok: true, status: 201, datos: { ok: true } }); };
  const pending = askOwn(request);
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  assert.equal((await pending).status, 201);
  assert.deepEqual(received, { v: 1, id: "l1", propia: request });
});

test('action uses the box message and receives only the result envelope', async t => {
  const v = fakeWindow(), shell = new MessageChannel(); t.after(() => shell.port1.close());
  let received;
  shell.port1.onmessage = event => {
    received = event.data;
    const error = event.data.ejecutar.cuerpo.error;
    shell.port1.postMessage(error ? { v: 1, id: event.data.id, ok: false, status: 409, code: error }
      : { v: 1, id: event.data.id, ok: true, status: 200, datos: { resumen: 'Done' } });
  };
  const pending = askBox('anuncios.probar', { target: 'one' }, undefined, v.w, { action: { value: 1 } });
  v.arrive({ source: v.top, data: { v: 1, tipo: 'oiksys-caja.v1/puerto' }, ports: [shell.port2] });
  assert.deepEqual((await pending).datos, { resumen: 'Done' });
  assert.deepEqual(received, { v: 1, id: 'l1', ejecutar: { capacidad: 'anuncios.probar', params: { target: 'one' }, cuerpo: { value: 1 } } });
  assert.equal((await askBox('anuncios.probar', {}, undefined, v.w, { action: { error: 'cancelada_por_persona' } })).code, 'cancelada_por_persona');
  assert.equal((await askBox('anuncios.probar', {}, undefined, v.w, { action: { error: 'vista_previa_desactualizada' } })).code, 'vista_previa_desactualizada');
});

test("toolContext: receives the size of the frame and tells the changes", async t => {
  const v = fakeWindow(), shell = new MessageChannel(), old = globalThis.window;
  t.after(() => { globalThis.window = old; shell.port1.close(); });
  globalThis.window = v.w;
  const { listenForBox, toolContext, onContextChange } = await import(`../client/source/box.ts?context-test`);
  listenForBox(v.w);
  v.arrive({ source: v.top, data: { v: 1, tipo: "oiksys-caja.v1/puerto" }, ports: [shell.port2] });
  const changes = [], stop = onContextChange(x => changes.push(x));
  shell.port1.postMessage({ tipo: "contexto", bloque: { id: "sales", lugar: "cliente", alto: "m" }, cliente: "cl_123" });
  assert.deepEqual(await toolContext(), { place: "client", size: "m", client: "cl_123" });
  shell.port1.postMessage({ tipo: "contexto", bloque: { id: "sales", lugar: "cliente", alto: "s" }, cliente: "cl_456" });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(changes.length, 2); assert.equal(changes[1].size, "s");
  stop();
  shell.port1.postMessage({ tipo: "contexto", bloque: null, cliente: null });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(changes.length, 2); assert.deepEqual(await toolContext(), { place: "page", size: null, client: null });
});
