// The change «said» of the sample «antes y después» (deploy/better) in the clinic, with its server and without a browser:
// what whoever attends a patient still reads in Inicio once they have arrived, and who may take the arrival back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/clinic/", import.meta.url));
const { startClinic } = await import("../deploy/clinic/server.mjs");
const HOME = "/api/citas/v1/inicio", NOTE = "Comparar el hemograma con el último control.";

test("whoever attends reads what the patient has come for and that there is a note, and only who marked the arrival takes it back", { timeout: 60000 }, async (t) => {
  const demo = await startClinic({ port: 0 });
  t.after(demo.close);
  // The door of the sample says in a header what is on (deploy/better/gate.mjs).
  const signed = async (role) => { const cookies = new Map(), ask = async (path, body, on = "said") => { const answer = await fetch(demo.address + path, { method: body ? "POST" : "GET", redirect: "manual", body: body && JSON.stringify(body), headers: { cookie: [...cookies.values()].join("; "), "content-type": "application/json", "x-better": on, ...(csrf && { "x-csrf-token": csrf }) } }); for (const set of answer.headers.getSetCookie()) cookies.set(set.split("=")[0], set.split(";")[0]); return answer; }; let csrf; await ask("/next/?rol=" + role); csrf = (await (await ask("/auth/session")).json()).csrf_token; return ask; };
  const [vet, reception, assistant] = await Promise.all(["vet", "reception", "assistant"].map(signed)), tobi = async (ask, on) => (await (await ask(HOME, undefined, on)).json()).items.find(({ title }) => title.startsWith("Tobi"));

  const comes = await tobi(vet);
  assert.deepEqual([comes.title, comes.context, comes.done, comes.completion], ["Tobi llega a las 10:30: en ayunas", "Analítica de control · hay nota clínica · Lara", undefined, undefined]);
  assert.ok(comes.text.endsWith("Nota clínica: " + NOTE));
  const before = await tobi(reception);
  assert.deepEqual([before.context, before.completion.label], ["Analítica de control · Lara", "Marcar llegada"], "who may not read the note is not told that there is one");
  assert.ok(!before.text.includes("hemograma"));

  assert.deepEqual(await (await reception(HOME, { id: before.id, revision: before.revision, done: true })).json(), { revision: 1, done: true });
  const here = await tobi(vet);
  assert.match(here.title, /^Tobi ha llegado a las \d\d:\d\d: en ayunas$/);
  assert.deepEqual([here.context, here.done, here.completion], [comes.context, true, undefined], "nothing of what they need has gone, and the arrival is not theirs to take back");
  assert.match(here.text, /^Cita a las 10:30\.\n.*Analítica de control.*\nNota clínica: Comparar el hemograma/);
  assert.equal((await vet(HOME, { id: here.id, revision: 1, done: false })).status, 403);
  assert.ok(!JSON.stringify(await tobi(assistant)).includes("hemograma"));

  const marked = await tobi(reception);
  assert.deepEqual([marked.done, marked.completion, marked.revision], [true, { label: "Deshacer", past: "Tobi: llegada deshecha" }, 1]);
  assert.equal((await reception(HOME, { id: marked.id, revision: 1, done: false })).status, 200);
  assert.deepEqual([(await tobi(vet)).title, (await tobi(vet)).done], [comes.title, undefined]);

  const today = await tobi(vet, "");
  assert.deepEqual([today.context, today.text.includes("hemograma")], ["Analítica de control · Lara", false], "with the change off, it is as it is today");
});
