// bff.my-tools@1 (oiksys-app#749): the caller's usable tools, as a team self-read. Synthetic bundles and people.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANA, BEA, GUEST, manifiesto, publicar, bff } from "../test-support/herramientas.mjs";

const PATH = "/api/bff/v1/my-tools";

test("my tools: flag off is 404, no session 401, guests 403, parameters 400", async t => {
  const off = await bff(t, { herramientas: false, permiso: async () => true });
  assert.equal((await off.pedir(PATH, await off.sesion(ANA))).status, 404);
  const { pedir, sesion } = await bff(t, { permiso: async () => true });
  assert.equal((await pedir(PATH, null)).status, 401);
  assert.equal((await pedir(PATH, await sesion(GUEST))).status, 403);
  assert.equal((await pedir(`${PATH}?persona=${BEA}`, await sesion(ANA))).status, 400);
});

test("my tools: each person sees only the tools they can use, with no person data, and 503 if the permission fails", async t => {
  let falla = false;
  const permitidos = new Set([`${ANA}:resumen`, `${ANA}:grupo-studio`, `${BEA}:otra`]);
  const { raiz, pedir, sesion } = await bff(t, { permiso: async (id, nombre) => { if (falla) throw new Error("sin permisos"); return permitidos.has(`${id}:${nombre}`); } });
  await publicar(raiz, manifiesto("resumen"));
  await publicar(raiz, manifiesto("otra"));
  await publicar(raiz, manifiesto("grupo-studio", { publicacion: { nivel: "grupo", roles: ["studio"] } }));
  await publicar(raiz, manifiesto("solo-mia", { publicacion: { nivel: "personal" } }));
  const [ana, bea] = [await sesion(ANA), await sesion(BEA)];
  const respuesta = await pedir(PATH, ana);
  assert.equal(respuesta.status, 200);
  assert.equal(respuesta.headers.get("cache-control"), "private, no-store");
  const mias = await respuesta.json();
  assert.deepEqual(mias, { schema_version: "oiksys.bff-my-tools.v1", tools: [
    { name: "resumen", title: "Resumen de prueba", description: "Una herramienta sintética.", path: "/m/resumen/" }] }, "neither another role's nor a personal one");
  const deBea = await (await pedir(PATH, bea)).json();
  assert.deepEqual(deBea.tools.map(h => h.name), ["otra"]);
  // The same list as the shell menu, in the new contract's shape.
  const menu = await (await pedir("/api/herramientas/v1", ana)).json();
  assert.deepEqual(menu.herramientas.map(h => [h.nombre, h.ruta]), mias.tools.map(h => [h.name, h.path]));
  for (const body of [mias, deBea]) assert.doesNotMatch(JSON.stringify(body), new RegExp(`${ANA}|${BEA}|@|correo|dueno|"id"`, "i"));
  permitidos.delete(`${ANA}:resumen`);
  assert.deepEqual((await (await pedir(PATH, ana)).json()).tools, [], "revocation shows at once");
  falla = true;
  assert.equal((await pedir(PATH, ana)).status, 503);
});
