// Ayuda without a screen: telling a problem, asking for a tool, and the words of each company.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHelp } from "../public/_frame/v1/help-state.js";
import { guidesFor, hasOf, meantBy } from "../public/_frame/v1/help-model.js";
import T from "../public/_frame/v1/es-help.js";

function page({ write, installed = true, issues = [] } = {}) {
  const sent = [], kept = new Map(), place = { search: "" };
  const help = createHelp({ offered: ["guides", "problems"], installed, uuid: () => "one",
    read: async (url) => (url.endsWith("/me") ? { grants: issues, createRepos: ["a/b"], admin: false } : { items: issues, nextOffset: null }),
    send: async (url, body) => { sent.push([url, body]); return write(); },
    address: { search: () => place.search, push: (query) => { place.search = query; }, replace: (query) => { place.search = query; } },
    drafts: { get: (key) => kept.get(key) ?? null, set: (key, value) => { value ? kept.set(key, value) : kept.delete(key); } } });
  return { help, sent, kept, place };
}

test("one line is enough, and what was written stays when it does not arrive", async () => {
  let answer = { status: 503, body: null };
  const { help, sent, kept } = page({ write: () => answer });
  await help.load();
  help.tell();
  await help.submit("");
  assert.deepEqual([help.state().form.problem, sent.length], ["missing", 0]);
  help.write({ title: "No guarda" });
  await help.submit("");
  assert.deepEqual([help.state().form.problem, help.state().form.title, kept.size], ["failed", "No guarda", 1]);
  answer = { status: 201, body: { repo: "a/b", number: 3 } };
  await help.submit("");
  // The same id goes with each try, so that trying again never makes a second one.
  assert.deepEqual([help.state().form, kept.size, new Set(sent.map(([, body]) => body.requestId)).size], [null, 0, 1]);
});

test("asking for a tool keeps its own draft and says what it is", async () => {
  const { help, sent } = page({ write: () => ({ status: 201, body: { repo: "a/b", number: 4 } }) });
  await help.load();
  help.tell();
  help.write({ title: "Un problema" });
  help.tell({ kind: "tool" });
  assert.equal(help.state().form.title, "");
  help.write({ title: "Avisarme" });
  await help.submit("", T.toolForm.said);
  assert.equal(sent[0][1].title, "Herramienta: Avisarme");
  help.tell();
  assert.equal(help.state().form.title, "Un problema");
});

test("a company without the module of the problems is told what is missing, without naming it", async () => {
  const { help } = page({ installed: false, write: () => ({ status: 201, body: { repo: "a/b", number: 5 } }) });
  await help.load();
  help.tell();
  help.write({ title: "Algo" });
  await help.submit("");
  assert.equal(help.state().done.needs, "problems");
  assert.doesNotMatch(T.needs.problems, /Incidencias|GitHub/);
});

test("the answers use the words of each company, and nobody reads about what they do not have", () => {
  const names = { who: "Ana", clients: "Pacientes", all: "Menú", mine: "Te toca", arrived: "Avisos" };
  const said = (has) => guidesFor({ guides: [], tools: {} }, new Set(has), names).flatMap((group) => group.items.flatMap((one) => [one.title, one.about, ...one.steps, one.open?.[0]])).join(" ");
  const clinic = said(["problems", "search", "clients", "administration", "tools", "tool"]);
  assert.match(clinic, /Pacientes/);
  assert.doesNotMatch(clinic, /\{[a-z]+\}|\b(?:clientes?|piezas?|proyectos?|plane|leads?|gasto|concesionarios?)\b/i);
  assert.match(said(["approve", "keys", "connect_plane"]), /Aprobar una pieza.*Plane/);
});

test("only whoever registers clients reads how it is done, and only a company with problems reads how to tell one", () => {
  const names = { who: "Ana", clients: "Clientes", all: "Menú", mine: "Te toca", arrived: "Avisos" }, page = { items: [{ id: "clients", label: "Clientes" }] };
  const ids = (can, problems) => guidesFor({ guides: [], tools: {} }, hasOf({ catalogue: [page], can }, { problems }), names).flatMap((group) => group.items.map((one) => one.id));
  assert.deepEqual([ids([], false).includes("alta"), ids(["clients"], false).includes("alta")], [false, true]);
  assert.deepEqual([ids([], false).includes("problema"), ids([], true).includes("problema")], [false, true]);
});

test("the first day and where each thing is now are told with the menu of today, where there was one before", () => {
  const names = { who: "Ana", clients: "Clientes", all: "Menú completo", mine: "Te toca", arrived: "Avisos" };
  const ids = (guides) => guidesFor({ guides, tools: {} }, hasOf({}, { guides }), names).flatMap((group) => group.items.map((one) => one.id));
  assert.ok(["primer-dia", "interfaz"].every((id) => ids([{ id: "x", group: "first", title: "", about: "", steps: [] }]).includes(id) && !ids([]).includes(id)));
  assert.equal(Object.keys(T.answers)[0], "primer-dia", "who arrives finds it first");
  assert.doesNotMatch(T.answers["primer-dia"].flat(2).join(" "), /Bandeja|Estudio|Paid Media|Incidencias|\brol\b/);
});

test("the addresses of before open what they opened, and #pedir asks for a tool", () => {
  assert.deepEqual([meantBy("#crear").form, meantBy("#pedir").kind, meantBy("#v-nexo")?.ver ?? null], [true, "tool", null]);
});

test("what could not be shared or taken away says so beside the one that was pressed", async () => {
  let answer = { status: 503, body: null };
  const { help } = page({ write: () => { if (!answer) throw new Error("offline"); return answer; } });
  await help.load();
  assert.equal(await help.drop("one@example.com"), false);
  assert.deepEqual([help.state().problem.action, help.state().problem.of.email, help.state().busy], ["drop", "one@example.com", null]);
  answer = null;
  await help.drop("two@example.com");
  assert.deepEqual([help.state().problem.kind, help.state().problem.of.email], ["unknown", "two@example.com"], "the one before is no longer said");
  help.go({ abrir: "actividad" });
  assert.equal(help.state().problem, null, "and it leaves with the page it was said in");
});
