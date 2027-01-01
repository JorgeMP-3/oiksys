// The command that says whether another version of Plane still answers what Tareas asks (deploy/plane-tasks/check-plane.mjs), with an invented Plane that changes.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkPlane } from "../deploy/plane-tasks/check-plane.mjs";
import { inventedPlane, uuid } from "../test-support/invented-plane.mjs";

const manifest = () => JSON.parse(readFileSync(new URL("../deploy/plane-tasks/oiksys-modulo.json", import.meta.url), "utf8"));
const KEY = "plane_api_olga", people = [{ id: uuid(2, 1), name: "Olga", email: "olga@example.test", key: KEY }];
const plane = (t, more = {}) => inventedPlane(t, { people, projects: {}, perMinute: 200, builds: "1.5.3", ...more });
/** What fails, by its name. */
async function failing(one, more = {}) { const lines = [], { version, failed } = await checkPlane({ address: one.address + "/demo", key: KEY, say: (line) => lines.push(line), ...more }); assert.doesNotMatch(lines.join() + failed.join(), new RegExp(KEY)); return { version, failed, names: failed.map((text) => text.split(":")[0]) }; }

test("a Plane that answers everything passes, and nothing is left in it", async (t) => {
  const one = await plane(t);
  assert.deepEqual(await failing(one), { version: "1.5.3", failed: [], names: [] });
  assert.deepEqual(one.projects, {});
});

test("what another version no longer does is said by its name, and the rest is still looked at and taken away", async (t) => {
  const one = await plane(t), all = "everything that the manifest declares was asked for, and nothing else";
  for (const [fault, names] of [
    [({ path }) => path.endsWith("/project-members-lite/") && 404, ["who may have a task, and the labels", all]],
    [({ path }) => path.endsWith("/states/") && 404, ["finishing a task", "since when a step is finished, and what is open comes first", all]],
    [({ method }) => method === "PATCH" && 405, ["giving a step to somebody", "moving the day of a task", "the list of a person, and the one of an agent", "finishing a task", "since when a step is finished, and what is open comes first", all]],
    [({ path }) => path === "/api/v1/users/me/" && 404, ["whose a key is", "a key that does not work is refused with the words that the manifest has"]]]) {
    one.fault = (request) => fault(request) || null;
    assert.deepEqual((await failing(one)).names, names);
    assert.deepEqual(one.projects, {});
  }
  one.fault = ({ method }) => (method === "DELETE" ? 403 : null);
  assert.match((await failing(one)).failed.join(), /^the project of this check is taken away: status 403\. Take it away by hand/);
});

test("a route or a field that the manifest declares and nobody called is a failure, and so is one that it does not declare", async (t) => {
  const one = await plane(t), more = manifest(), less = manifest();
  more.servidor.salida.rutas.push({ metodo: "GET", ruta: "/api/v1/workspaces/{espacio}/projects/{proyecto}/cycles/", accion: "leer" });
  more.servidor.salida.rutas.find(({ metodo }) => metodo === "PATCH").campos.priority = "terminar";
  assert.match((await failing(one, { manifest: more })).failed.join(), /nobody got an answer from PATCH .*work-items\/\*\/: priority; GET .*cycles\/$/);
  less.servidor.salida.rutas = less.servidor.salida.rutas.filter(({ ruta }) => !ruta.endsWith("/labels/"));
  assert.match((await failing(one, { manifest: less })).failed.join(), /not declared: GET \*\/labels\/$/);
});

test("too many requests are not taken for a change of Plane", async (t) => {
  assert.match((await failing(await plane(t, { perMinute: 20 }))).failed.join(), /admits no more requests for now \(API_KEY_RATE_LIMIT\)/);
});

test("the command takes the key by its input, never shows it, and ends with 1 when something fails", async (t) => {
  const one = await plane(t), run = async (key, address = one.address + "/demo") => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("../deploy/plane-tasks/check-plane.mjs", import.meta.url)), address]);
    let text = "";
    for (const out of [child.stdout, child.stderr]) out.on("data", (chunk) => { text += chunk; });
    child.stdin.end(key);
    return [await new Promise((go) => child.on("close", go)), text];
  };
  const [code, text] = await run(KEY);
  assert.deepEqual([code, text.includes(KEY)], [0, false]);
  assert.match(text, /Plane 1\.5\.3 does everything that Tareas \d+\.\d+\.\d+ needs\.\n$/);
  one.fault = ({ path }) => (path.endsWith("/labels/") ? 500 : null);
  assert.equal((await run(KEY))[0], 1);
  assert.deepEqual([(await run("")), (await run(KEY, "demo"))].map(([one_]) => one_), [2, 2]);
  assert.equal((await run(KEY, "http://127.0.0.1:9/demo"))[0], 1);
});
