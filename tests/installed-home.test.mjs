// Which installed applications Inicio asks for its rows: the ones this person may read now, whether their permissions are by
// client or not, and without looking at the projects of Plane.
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { tempDir } from "../test-support/tmp.mjs";

test("holidays that belong to no client reach Inicio with their own grant, and leave with it", { timeout: 120000 }, async t => {
  const dir = await tempDir(t, "home-application-"), example = JSON.parse(await readFile("deploy/example/roles.json"));
  await cp("deploy/example", dir, { recursive: true });
  const roles = { ...example, applications: { cita: { roles: ["admin", "paid"] }, vacaciones: { roles: ["admin", "paid"] } } };
  await writeFile(join(dir, "roles.json"), JSON.stringify(roles));
  await put(dir, "cita", manifest);
  await put(dir, "vacaciones", { ...manifest, nombre: "vacaciones", titulo: "Vacaciones", ruta: "/vacaciones/", servidor: { salud: "/api/vacaciones/salud", protegida: "/api/vacaciones/v1/lista", timeout_s: 5 },
    acceso: { por_cliente: false, acciones: { leer: "Ver vacaciones", aprobar: "Aprobar vacaciones" } }, interfaz: { menu: true, inicio: "/api/vacaciones/v1/inicio", busqueda: ["leer"] } });
  process.env.OIKSYS_INSTALLATION_DIR = dir;
  t.after(() => { delete process.env.OIKSYS_INSTALLATION_DIR; });
  const { bff, OWNER, ANA, BEA } = await import("../test-support/tools.mjs"), { PUBLIC_ORIGIN } = await import("../src/oauth-client.mjs");
  const { INSTALLED } = await import("../src/modules.mjs");
  assert.deepEqual([...INSTALLED.keys()], ["cita", "vacaciones"]);
  // Nobody here has a project in Plane.
  const f = await bff(t, { buildPages: true }), owner = await f.signIn(OWNER), ana = await f.signIn(ANA), bea = await f.signIn(BEA), client = "cl_00000000000000000000000000";
  await f.server.db.run("INSERT INTO oiksys_clients VALUES ($1,'Cliente','active',1,1,1)", [client]);
  const csrf = (await (await f.request("/auth/session", owner)).json()).csrf_token;
  const grant = async (app, action, clients) => {
    const { version } = await (await f.request("/api/admin/permisos", owner)).json();
    const answer = await f.request("/api/admin/permisos", owner, { method: "PUT", headers: { origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json" }, body: JSON.stringify({ version, changes: [{ kind: "persona", user_id: ANA, app, action, clients }] }) });
    assert.equal(answer.status, 200);
  };
  const home = async cookie => {
    const { sources, catalogue } = JSON.parse(/id="ok-data">([^<]+)</.exec(await (await f.request("/next/", cookie)).text())[1]);
    return { sources: sources.filter(id => id.startsWith("app:")), menu: catalogue.flatMap(group => group.items).filter(item => INSTALLED.has(item.id)).map(item => [item.id, item.home ?? null, item.search ?? null]) };
  };
  assert.deepEqual(await home(ana), { sources: [], menu: [] });
  // Approving without reading opens the page and gives no rows: the portal asks for whoever may read.
  await grant("vacaciones", "aprobar", "*");
  assert.deepEqual(await home(ana), { sources: [], menu: [["vacaciones", null, null]] });
  await grant("vacaciones", "leer", "*");
  assert.deepEqual(await home(ana), { sources: ["app:vacaciones"], menu: [["vacaciones", "/api/vacaciones/v1/inicio", "/api/vacaciones/v1/buscar"]] });
  await grant("cita", "leer", [client]);
  assert.deepEqual((await home(ana)).sources, ["app:vacaciones"], "without the list «Clientes», an application by client reaches nobody");
  await grant("clientes", "leer", [client]);
  const both = await home(ana);
  assert.deepEqual([both.sources.sort(), both.menu.find(([id]) => id === "cita")], [["app:cita", "app:vacaciones"], ["cita", "/api/citas/v1/inicio", null]], "any other action in busqueda is not asked for");
  assert.deepEqual(await home(bea), { sources: [], menu: [] });
  await grant("vacaciones", "leer", null);
  assert.deepEqual((await home(ana)).sources, ["app:cita"]);
});
