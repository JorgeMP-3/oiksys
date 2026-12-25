// bff.my-tools@1: the caller's usable tools, as a team self-read. Synthetic bundles and people.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ANA, BEA, GUEST, toolManifest, publishTool, bff } from "../test-support/tools.mjs";

const PATH = "/api/bff/v1/my-tools";

test("my tools: flag off is 404, no session 401, guests 403, parameters 400", async t => {
  const off = await bff(t, { tools: false, permission: async () => true });
  assert.equal((await off.request(PATH, await off.signIn(ANA))).status, 404);
  const { request, signIn } = await bff(t, { permission: async () => true });
  assert.equal((await request(PATH, null)).status, 401);
  assert.equal((await request(PATH, await signIn(GUEST))).status, 403);
  assert.equal((await request(`${PATH}?persona=${BEA}`, await signIn(ANA))).status, 400);
});

test("my tools: each person sees only the tools they can use, with no person data, and 503 if the permission fails", async t => {
  let failing = false;
  const allowed = new Set([`${ANA}:resumen`, `${ANA}:grupo-studio`, `${BEA}:otra`]);
  const { toolsRoot, request, signIn } = await bff(t, { permission: async (id, tool) => { if (failing) throw new Error("no permissions"); return allowed.has(`${id}:${tool}`); } });
  await publishTool(toolsRoot, toolManifest("resumen"));
  await publishTool(toolsRoot, toolManifest("otra"));
  await publishTool(toolsRoot, toolManifest("grupo-studio", { publicacion: { nivel: "grupo", roles: ["studio"] } }));
  await publishTool(toolsRoot, toolManifest("solo-mia", { publicacion: { nivel: "personal" } }));
  const [ana, bea] = [await signIn(ANA), await signIn(BEA)];
  const response = await request(PATH, ana);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const mine = await response.json();
  assert.deepEqual(mine, { schema_version: "oiksys.bff-my-tools.v1", tools: [
    { name: "resumen", title: "Resumen de prueba", description: "Una herramienta sintética.", path: "/m/resumen/" }] }, "neither another role's nor a personal one");
  const ofBea = await (await request(PATH, bea)).json();
  assert.deepEqual(ofBea.tools.map(h => h.name), ["otra"]);
  // The same list as the shell menu, in the new contract's shape.
  const menu = await (await request("/api/herramientas/v1", ana)).json();
  assert.deepEqual(menu.herramientas.map(h => [h.nombre, h.ruta]), mine.tools.map(h => [h.name, h.path]));
  for (const body of [mine, ofBea]) assert.doesNotMatch(JSON.stringify(body), new RegExp(`${ANA}|${BEA}|@|correo|dueno|"id"`, "i"));
  allowed.delete(`${ANA}:resumen`);
  assert.deepEqual((await (await request(PATH, ana)).json()).tools, [], "revocation shows at once");
  failing = true;
  assert.equal((await request(PATH, ana)).status, 503);
});
