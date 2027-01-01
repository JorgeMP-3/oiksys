// The answers of Ayuda in the search of any page (search-help.js): the ones of this person, by the words people use, and never the
// ones that send them to do what they cannot.
import assert from "node:assert/strict";
import test from "node:test";
import { answersFor, answersOf, createHelp } from "../public/_frame/v1/search-help.js";
import ES from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { noteOf, together } from "../public/_frame/v1/search-model.js";

const about = { guides: [], tools: {}, projects: {}, issues: false, tokens: false, connections: false, whole: {}, team: "Agencia Tejado", kit: null };
const item = (id, label = id) => ({ id, label, href: `/${id}/` });
const everybody = [item("home", "Inicio"), item("clients", "Clientes"), item("guias", "Ayuda")];
const data = (more = [], can = []) => ({ can, catalogue: [{ id: "pages", items: [...everybody, ...more] }] });
const session = (invitations) => ({ views: true, capabilities: { invitations } });
const ids = (answers, text) => answersFor(answers, text).map(({ id }) => id);
const settled = async () => { for (let i = 0; i < 8; i++) await new Promise((done) => setImmediate(done)); };

test("«invitar», «permisos» and «contraseña» lead to an answer, each person to the one for them", () => {
  const boss = answersOf(about, data([item("administration", "Administración")], ["clients"]), session(true)), other = answersOf(about, data(), session(true)), closed = answersOf(about, data([item("administration")]), session(false));
  assert.deepEqual([ids(boss, "invitar"), ids(other, "invitar"), ids(closed, "invitar")], [["persona"], [], []]);
  // The guide to one's own permissions comes first. The answers about missing access and administering others still fit.
  assert.deepEqual([ids(boss, "permisos"), ids(other, "PERMISO"), ids(closed, "permisos")], [["menu", "falta", "persona"], ["menu", "falta"], ["menu", "falta", "rol"]]);
  assert.deepEqual(answersFor(other, "PERMISO")[0].open, ["Abrir Mi perfil", "perfil"]);
  for (const own of [null, { ...session(true), views: false }]) assert.deepEqual(ids(answersOf(about, data(), own), "permisos"), ["falta"]);
  for (const answers of [boss, other]) assert.deepEqual([ids(answers, "contraseña"), ids(answers, "contrasena"), ids(answers, "perdido móvil")], [["entrar"], ["entrar"], ["entrar"]]);
  // Where Plane has the accounts, its own guides say it.
  const guide = { id: "acceso", group: "plane", title: "Entrar en Plane", about: "Con tu cuenta", steps: [], also: "" };
  assert.deepEqual(ids(answersOf({ ...about, guides: [guide], tools: { plane: "Plane" } }, data(), session(true)), "contraseña"), []);
  // The session could not be read: what depends on it is not offered.
  assert.deepEqual(ids(answersOf(about, data([item("administration")]), null), "invitar"), []);
  // How to connect an agent, only to whoever may: the same rule as in Ayuda.
  const joins = (agents) => ids(answersOf(about, data(), { capabilities: { agents } }), "conectar claude");
  assert.deepEqual([joins(true), joins(false), joins(undefined)], [["agente"], [], []]);
  // The one called so goes first, a word of a step is not enough, and there are never more than a few.
  assert.equal(ids(boss, "clientes")[0], boss.find(({ title }) => title.includes("Clientes")).id);
  assert.deepEqual(ids(boss, "relámpago"), []);
  assert.ok(ids(boss, "a").length <= 3);
});

test("the former menu editor's search terms lead to the current profile guide", () => {
  const answers = answersOf(about, data(), session(true));
  for (const { title, about, steps, also } of answers) assert.doesNotMatch([title, about, ...steps, also].join(" "), /tu menú/i);
  const [guide] = answersFor(answers, "ordenar tu menú");
  assert.equal(guide.title, "Consultar tus permisos");
  assert.deepEqual(guide.open, ["Abrir Mi perfil", "perfil"]);
});

test("the bar can be found by either kind of portrait and the guide names the one in use", () => {
  for (const [photo, mark] of [[null, "tus iniciales"], [{ src: "/photo" }, "tu foto"]]) {
    const answers = answersOf(about, { ...data(), person: { photo } }, session(true));
    for (const words of ["campana", "cuadrado", "tu foto", "tus iniciales", "Inicio Clientes Aplicaciones"]) assert.ok(ids(answers, words).includes("sitios"), words);
    assert.equal(answers.find(({ id }) => id === "aspecto").steps[0], `Pulsa ${mark}, arriba a la derecha.`);
    for (const words of ["instalar ordenador", "Edge", "Mac", "Dock"]) assert.ok(ids(answers, words).includes("ordenador"), words);
  }
});

test("Ayuda is read once, says that it is still looking, and one that cannot be read is not one that has nothing", async () => {
  const page = (dataset) => () => ({ querySelector: () => dataset && { dataset } });
  const run = (answer, parse = page({ okHelp: JSON.stringify(about) })) => {
    let told = 0, asked = 0;
    const help = createHelp({ data: data(), session: async () => session(true), page: PAGES.guias, changed: () => { told++; }, parse, get: async () => { asked++; const said = await answer; if (said instanceof Error) throw said; return said; } });
    return { help, told: () => told, asked: () => asked };
  };
  let arrive;
  const { help, told, asked } = run(new Promise((done) => { arrive = done; }));
  assert.deepEqual(help.find("contraseña"), { found: [], pending: true, failed: false });
  arrive({ ok: true, text: async () => "<html>" });
  await settled();
  for (const text of ["contraseña", "contras", "contraseñas"]) assert.equal(help.find(text).found[0]?.id, "entrar");
  assert.deepEqual([told(), asked(), help.find("contraseña").pending], [1, 1, false]);
  for (const [answer, parse] of [[{ ok: false, status: 503 }], [new Error("network")], [{ ok: true, text: async () => "" }, page(null)]]) {
    const down = run(answer, parse);
    await settled();
    assert.deepEqual([down.help.find("contraseña"), down.told()], [{ found: [], pending: false, failed: true }, 1]);
  }
  // The line under what was found says where it could not look, and an answer says where it is from.
  const nothing = { groups: [], failed: [], more: [], total: 0, down: false }, own = { groups: [], failed: [], partial: [], more: [], pending: [] }, t = ES.search;
  assert.deepEqual(noteOf(together(nothing, own, { found: [], pending: false, failed: true }, { page: PAGES.guias, t }), t).text, `${t.failedIn} Ayuda. ${t.rest}.`);
  assert.deepEqual(noteOf(together(nothing, own, { found: [], pending: true, failed: false }, { page: PAGES.guias, t }), t).text, `${t.still} Ayuda`);
  assert.deepEqual(together(nothing, own, help.find("contraseña"), { page: PAGES.guias, t }).groups[0].items[0], { title: "Si alguien no puede entrar", context: "Ayuda. Ha perdido la contraseña, el móvil o la llave", url: "/next/guias/?abrir=entrar", look: { icon: "help" } });
});
