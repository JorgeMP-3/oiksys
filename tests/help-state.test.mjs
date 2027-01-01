// Ayuda without a screen: telling a problem, asking for a tool, and the words of each company.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHelp } from "../public/_frame/v1/help-state.js";
import { guidesFor, hasOf, matching, meantBy, placeOf } from "../public/_frame/v1/help-model.js";
import T from "../public/_frame/v1/es-help.js";
import { clientText } from "../public/_frame/v1/client-words.js";

function page({ write, issues = [], kept = new Map(), from = "id", admin = false } = {}) {
  const sent = [], place = { search: "" };
  let made = 0;
  const help = createHelp({ offered: ["guides", "problems"], uuid: () => `${from}-${++made}`,
    read: async (url) => (url.endsWith("/me") ? { grants: issues, createRepos: ["a/b"], admin } : { items: issues, nextOffset: null, users: [] }),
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
  assert.deepEqual([help.state().form.problem, help.state().form.title, kept.size], ["unknown", "No guarda", 1], "of a failure nobody knows whether it arrived");
  answer = { status: 201, body: { repo: "a/b", number: 3 } };
  await help.submit("");
  // The same id goes with each try, so that trying again never makes a second one.
  assert.deepEqual([help.state().form, kept.size, new Set(sent.map(([, body]) => body.requestId)).size], [null, 0, 1]);
});

test("the answer of one that was closed does not touch the one that is being written", async () => {
  const waits = [], { help, sent, kept } = page({ write: () => new Promise((answer) => waits.push(answer)) }), arrives = { status: 201, body: { repo: "a/b", number: 3 } };
  await help.load();
  const tell = (title) => { help.tell(); if (title) help.write({ title }); return help.submit(""); };
  // Another one, written after closing the first: the yes of the first leaves it as it is, and it is told apart.
  let first = tell("El primero");
  help.closeForm();
  help.tell();
  assert.equal(help.state().form.title, "El primero", "until it is known whether it arrived, it is still there");
  help.write({ title: "El segundo" });
  waits.shift()(arrives);
  await first;
  assert.deepEqual([help.state().form.title, help.state().done.title.includes("El primero"), JSON.parse(kept.get("problem")).title], ["El segundo", true, "El segundo"]);
  let second = help.submit("");
  assert.notEqual(sent[0][1].requestId, sent[1][1].requestId);
  // Opened again without changing it, it is the same one: its yes closes it.
  help.closeForm();
  help.tell();
  waits.shift()(arrives);
  await second;
  assert.deepEqual([help.state().form, kept.size], [null, 0]);
  // The no of one that was closed brings no form back, and what was written is there for the next time.
  first = tell("El tercero");
  help.closeForm();
  waits.shift()({ status: 502, body: null });
  await first;
  assert.equal(help.state().form, null);
  help.tell();
  assert.deepEqual([help.state().form.title, help.state().form.problem], ["El tercero", null]);
  // While it is being sent, what is on screen is what is sent.
  second = help.submit("");
  help.write({ title: "Otra cosa" });
  assert.equal(help.state().form.title, "El tercero");
  waits.shift()({ status: 502, body: null });
  await second;
  assert.deepEqual([help.state().form.title, help.state().form.problem], ["El tercero", "unknown"]);
});

/** The module: one problem of each id. The same again says which one it made; with another text, that the id is taken. */
function requests() {
  const made = [], known = new Map();
  let now = "made";
  const take = (body) => {
    const text = JSON.stringify([body.repo, body.title, body.body]), before = known.get(body.requestId);
    if (before && before.text !== text) return { status: 409, body: { error: "Ese identificador pertenece a otra solicitud." } };
    if (before) return before.number ? { status: 200, body: { repo: body.repo, number: before.number } } : { status: 409, body: { error: "Envío pendiente o incierto. Consulta al administrador antes de repetirlo." } };
    if (now === "unsure") return known.set(body.requestId, { text }), { status: 502, body: { error: "No se pudo confirmar la creación. Consulta al administrador antes de repetirla." } };
    made.push(body.title);
    known.set(body.requestId, { text, number: made.length });
    return { status: 201, body: { repo: body.repo, number: made.length } };
  };
  // «lost» arrives and its answer does not; «away», nothing arrives; «moved», it is made and their permissions change on the way.
  const answer = (body) => { if (now === "away") throw new Error("offline"); const own = take(body), how = now; if (how === "lost") throw new Error("lost"); if (how === "moved") { now = "made"; return { status: 409, body: { error: "Tus permisos han cambiado. Recarga la página." } }; } return own; };
  return { made, answer, is: (what) => { now = what; } };
}
function withModule(kept = new Map(), module = requests(), from = "id") {
  const one = page({ write: () => module.answer(one.sent.at(-1)[1]), kept, from });
  return { ...one, module };
}

test("one that arrived without an answer is said to have arrived, and what was changed after it goes only if they send it too", async () => {
  for (const reload of [false, true]) {
    let { help, module, kept, sent } = withModule();
    await help.load();
    help.tell();
    help.write({ title: "Primero" });
    module.is("lost");
    await help.submit("");
    assert.equal(help.state().form.problem, "unknown");
    if (reload) { ({ help, sent } = withModule(kept, module, "later")); help.resume(); await help.load(); }
    module.is("made");
    help.write({ title: "Primero, corregido" });
    await help.submit("");
    const { form, done } = help.state();
    assert.deepEqual([form.problem, form.before, form.title, done.title, module.made], ["arrived", { repo: "a/b", number: 1, name: "b #1 · Primero" }, "Primero, corregido", "b #1 · Primero", ["Primero"]]);
    assert.equal(JSON.parse(kept.get("problem")).title, "Primero, corregido", "and it is kept");
    // It has been said: now it is another one, with its own id.
    await help.submit("");
    assert.deepEqual([help.state().form, module.made, kept.size, new Set(sent.map(([, body]) => body.requestId)).size], [null, ["Primero", "Primero, corregido"], 0, 2]);
  }
});

test("sent again it is one, with the text as it is now when the first never arrived", async () => {
  for (const [first, title, made] of [["lost", "Primero", ["Primero"]], ["away", "Primero", ["Primero"]], ["away", "Corregido", ["Corregido"]], ["moved", "Primero", ["Primero"]]]) {
    const { help, module } = withModule();
    await help.load();
    help.tell();
    help.write({ title: "Primero" });
    module.is(first);
    await help.submit("");
    if (first !== "moved") {
      module.is("made");
      help.write({ title });
      await help.submit("");
    }
    assert.deepEqual([help.state().form, module.made, help.state().done.title], [null, made, `b #1 · ${title}`], `${first} ${title}`);
  }
});

test("when not even the module knows whether it arrived, it says so, and only who writes sends another", async () => {
  const { help, module, kept } = withModule();
  await help.load();
  help.tell();
  help.write({ title: "Primero" });
  module.is("unsure");
  for (const title of ["Primero", "Primero", "Corregido"]) {
    help.write({ title });
    await help.submit("");
    assert.deepEqual([help.state().form.problem, help.state().form.title, module.made], ["unsure", title, []]);
    module.is("made");
  }
  await help.submit("", undefined, true);
  assert.deepEqual([help.state().form, module.made, kept.size], [null, ["Corregido"], 0]);
});

test("a refusal does say that it has not been sent", async () => {
  let answer = { status: 429, body: { error: "Has alcanzado el límite de creación por hora." } };
  const { help } = page({ write: () => answer });
  await help.load();
  help.tell();
  help.write({ title: "Algo" });
  await help.submit("");
  assert.deepEqual([help.state().form.problem, help.state().form.said], ["failed", answer.body.error]);
});

test("what was left half written comes back whatever they were looking for", async () => {
  const { help, kept } = page({ write: () => ({ status: 503, body: null }) });
  await help.load();
  help.tell();
  help.write({ title: "No guarda", body: "Al cerrar" });
  help.closeForm();
  help.tell({ title: "exportar" });
  assert.deepEqual([help.state().form.title, help.state().form.body], ["No guarda", "Al cerrar"]);
  // Asking for a tool meanwhile closes it, and takes nothing of it.
  help.tell({ kind: "tool" });
  help.write({ title: "Avisarme" });
  assert.deepEqual([JSON.parse(kept.get("problem")).open, JSON.parse(kept.get("problem")).title, JSON.parse(kept.get("tool")).open], [false, "No guarda", true]);
  help.closeForm();
  help.tell();
  help.write({ title: "", body: "" });
  help.closeForm();
  help.tell({ title: "exportar" });
  assert.equal(help.state().form.title, "exportar", "with nothing half written, the words of the search begin it");
});

test("the form that was open with something written is there when the page is loaded again, and no other is", async () => {
  const kept = new Map(), refuse = () => ({ status: 503, body: null }), again = (from) => { const { help, sent } = page({ write: refuse, kept, from }); help.resume("Clientes"); return { help, sent }; };
  const { help } = page({ write: refuse, kept });
  help.tell({ page: "Clientes" });
  assert.equal(again("empty").help.state().form, null, "with nothing written there is nothing to go on with");
  help.write({ title: "No guarda" });
  help.write({ withPage: false });
  // Before anything is read: it is what they were writing, whether the module answers or not.
  const next = again("next"), { title, page: name, withPage, id, sending } = next.help.state().form;
  assert.deepEqual([title, name, withPage, id, sending], ["No guarda", "Clientes", false, "id-1", false]);
  await next.help.submit("");
  assert.equal(next.sent[0][1].requestId, "id-1", "sent again, it is the same one");
  // Closed, it waits to be asked for.
  next.help.closeForm();
  const closed = again("closed").help;
  assert.equal(closed.state().form, null);
  closed.tell();
  assert.equal(closed.state().form.title, "No guarda");
  assert.equal(again("opened").help.state().form.title, "No guarda", "opened again without writing in it");
  closed.moved();
  assert.equal(again("moved").help.state().form, null, "the way back closes it");
  closed.tell({ kind: "tool" });
  closed.write({ title: "Avisarme" });
  assert.deepEqual([again("tool").help.state().form.kind, again("tool").help.state().form.title], ["tool", "Avisarme"]);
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

test("a company without the module of the problems is offered none: no answer sends there", () => {
  const ids = (issues) => { const about = { guides: [], tools: {}, issues }; return guidesFor(about, hasOf({ catalogue: [], can: ["tools"] }, about)).flatMap((group) => group.items.map((one) => one.id)); };
  assert.deepEqual(ids(true).filter((id) => !ids(false).includes(id)), ["problema", "pedir"]);
  assert.equal(placeOf("?ver=problemas", ["guides"]).view, "guides");
});

test("the answers use the words of each company, and nobody reads about what they do not have", () => {
  const names = { who: "Ana", clients: "Pacientes", all: "Menú", me: "tu nombre", mine: "Te toca", arrived: "Avisos" };
  const said = (has) => guidesFor({ guides: [], tools: {} }, new Set(has), names).flatMap((group) => group.items.flatMap((one) => [one.title, one.about, ...one.steps, one.open?.[0]])).join(" ");
  // The build puts the word of the company where a text says «cliente».
  const clinic = clientText(said(["problems", "search", "clients", "can:clients", "blocks", "administration", "tools", "tool"]), { singular: "paciente", plural: "pacientes", gender: "m" });
  assert.match(clinic, /Pacientes.*Abre Pacientes y pulsa «Nuevo paciente»/);
  assert.doesNotMatch(clinic, /\{[a-z]+\}|\b(?:clientes?|piezas?|proyectos?|plane|leads?|gasto|concesionarios?)\b/i);
  assert.match(said(["keys", "connect_plane"]), /Plane/);
  assert.doesNotMatch(said(["approve"]), /Aprobar una pieza/);
});

test("each one is told how they get a permission, and nobody is sent to ask themselves", () => {
  const about = { guides: [{ id: "x", group: "first", title: "", about: "", steps: [] }], tools: {}, issues: true };
  const has = hasOf({ can: ["own_permissions", "clients", "connect_plane"], blocks: ["plane"], catalogue: [{ items: [{ id: "administration" }] }] }, about);
  const last = (names, id) => guidesFor(about, has, { clients: "Clientes", all: "Menú completo", ...names }).flatMap((group) => group.items).find((one) => one.id === id).steps.at(-1), all = (names) => guidesFor(about, has, names).flatMap((group) => group.items.flatMap((one) => one.steps)).join(" ");
  // An owner gives it to themselves, alone or not. Alone, no step sends them to anybody.
  for (const who of [null, "Mateo Lino"]) assert.match(last({ own: true, who }, "falta"), /Dátelo en Administración\.$/);
  assert.doesNotMatch(all({ own: true, who: null }), /\{who\}|\{give\}|null|[Pp]ídeselo|díselo/);
  assert.match(all({ own: true, who: "Mateo Lino" }), /díselo a Mateo Lino\./);
  // Whoever administers without being an owner, and everybody else, ask somebody.
  for (const who of ["otra persona que administra", "quien administra"]) assert.match(last({ own: false, who }, "falta"), new RegExp(`Pídeselo a ${who}\\.$`));
  // That nobody has given it to them is not known: the company may not have it.
  assert.match(last({ own: true, who: null }, "falta"), /puede que no tengas permiso/);
  assert.match(last({ own: true, who: null }, "alta"), /Para que lo vea alguien más, dáselo en Administración/);
});

test("that each part of a client says which application it comes from is told where there is one", () => {
  const said = (data) => { const about = { guides: [], tools: {} }; return guidesFor(about, hasOf(data, about)).flatMap((group) => group.items).find((one) => one.id === "sitios").steps.join(" "); };
  // What is known of a client is written in OikSys itself, and every company has it. The answer says it where the places are told.
  assert.deepEqual([{}, { blocks: [] }, { blocks: [{ id: "context" }] }, { blocks: [{ id: "context" }, { id: "plane" }] }].map((data) => /venga de la aplicación/.test(said(data))), [false, false, false, true]);
});

test("the first day is told with the menu of today, in every company", () => {
  const names = { who: "Ana", clients: "Clientes", all: "Menú completo", mine: "Te toca", arrived: "Avisos" };
  const ids = (guides) => guidesFor({ guides, tools: {} }, hasOf({}, { guides }), names).flatMap((group) => group.items.map((one) => one.id));
  // Also where the company has recorded no guide of its own: whoever arrives begins there.
  assert.ok(["primer-dia"].every((id) => ids([{ id: "x", group: "first", title: "", about: "", steps: [] }])[0] === id && ids([])[0] === id));
  assert.equal(Object.keys(T.answers)[0], "primer-dia", "who arrives finds it first");
  assert.deepEqual(guidesFor({ guides: [], tools: {} }, hasOf({}, { guides: [] }), names)[0].items.filter((one) => one.href), [], "and without a whole guide, no link to one");
  // The few lines of the answer lead to the whole guide, where the company has it.
  const whole = { "primer-dia": "/next/guias/primer-dia/" }, given = guidesFor({ guides: [{ id: "x", group: "first", title: "", about: "", steps: [] }], tools: {}, whole }, new Set(["guides"]), names)[0].items;
  assert.deepEqual(given.filter((one) => one.href).map((one) => [one.id, one.href]), [["primer-dia", whole["primer-dia"]]]);
  assert.doesNotMatch(T.answers["primer-dia"].flat(2).join(" "), /Bandeja|Estudio|Paid Media|Incidencias|\brol\b/);
});

test("the first guides name only the tools and controls the person can see", () => {
  for (const wide of [true, false]) for (const tool of [true, false]) {
    const about = { guides: [], tools: {}, wide }, data = { catalogue: [{ items: [{ id: tool ? "tool:x" : "home" }] }] };
    const first = guidesFor(about, hasOf(data, about), { arrived: "Avisos" })[0].items;
    const steps = id => first.find(one => one.id === id).steps.join(" ");
    for (const id of ["primer-dia", "sitios", "falta"]) assert.equal(steps(id).includes("herramienta"), tool, id);
    assert.equal(steps("sitios").includes("campana"), wide);
    assert.equal(steps("sitios").includes("«Avisos», en Inicio"), !wide);
    assert.match(steps("buscar"), wide ? /Pulsa «Buscar», arriba/ : /Pulsa «Buscar», abajo/);
    assert.deepEqual(first.slice(-3).map(one => one.id), ["iphone", "android", "ordenador"]);
  }
});

test("the addresses of before open what they opened, and #pedir asks for a tool", () => {
  assert.deepEqual([meantBy("#crear").form, meantBy("#pedir").kind, meantBy("#v-nexo")?.ver ?? null], [true, "tool", null]);
});

test("the kind of the guides of Incidencias opens the answer that took their place, and it is found by that word", () => {
  const about = { guides: [], tools: {}, issues: true }, groups = guidesFor(about, hasOf({}, about));
  assert.deepEqual(meantBy("", "?tipo=incidencias"), { ver: null, abrir: "problema", tipo: null });
  // In the news it is an application, and what is already open stays.
  for (const search of ["?tipo=incidencias&ver=novedades", "?tipo=incidencias&abrir=nexo", "?tipo=paid", ""]) assert.equal(meantBy("", search), null);
  assert.deepEqual(matching(groups, "Incidéncias", null).flatMap((group) => group.items.map((one) => one.id)), ["problema"]);
});

test("the words anybody looks for lead to the answer there is", () => {
  const found = (issues, text) => { const about = { guides: [], tools: {}, issues, invitations: true }; return matching(guidesFor(about, hasOf({ catalogue: [{ items: [{ id: "administration" }] }] }, about), { clients: "Clientes", all: "«Menú»" }), text, null).flatMap((group) => group.items.map((one) => one.id)); };
  for (const [text, first] of [["invitar", "persona"], ["no veo un cliente", "falta"], ["modo oscuro", "aspecto"], ["menú completo", "sitios"], ["movil", "iphone"], ["teléfono", "iphone"], ["salir", "sitios"], ["cerrar sesión", "sitios"]]) assert.equal(found(false, text)[0], first, text);
  for (const text of ["error", "fallo"]) assert.deepEqual([found(true, text), found(false, text)], [["problema"], []], text);
});

test("nobody is sent to put their menu in order, or to add a client, where they cannot", () => {
  const page = { items: [{ id: "clients" }] }, ids = (data, about = {}) => { const all = { guides: [], tools: {}, ...about }; return guidesFor(all, hasOf({ catalogue: [page], ...data }, all)).flatMap((group) => group.items.map((one) => one.id)); };
  assert.deepEqual(["menu", "alta"].map((id) => ids({}).includes(id)), [false, false]);
  assert.deepEqual(["menu", "alta"].map((id) => ids({ can: ["clients"] }, { views: true }).includes(id)), [true, true]);
});

test("connecting an agent, saying yes to what it prepares and taking somebody out are told only to whoever can do it", () => {
  const of = (data = {}, about = {}) => { const all = { guides: [], tools: {}, ...about }; return guidesFor(all, hasOf(data, all), { who: "Ana", mine: "Te toca" }).flatMap((group) => group.items); };
  const ids = (data, about) => of(data, about).map((one) => one.id).filter((id) => ["agente", "aprobar", "baja"].includes(id)), admin = { catalogue: [{ items: [{ id: "administration" }] }] };
  assert.deepEqual([ids(), ids({}, { agents: true }), ids({ sources: ["changes"] }), ids(admin)], [[], ["agente"], ["aprobar"], ["baja"]]);
  // Where the agents are stopped for everybody is said to whoever can do it, and the guides of an installation to whoever has them.
  const last = (id, data, about) => of(data, about).find((one) => one.id === id).steps.join(" ");
  assert.match(last("baja", admin), /Quien haya recibido sus clientes conserva el acceso\./);
  assert.deepEqual([/Administración, en «Agentes»/.test(last("aprobar", { sources: ["changes"] })), /Administración, en «Agentes»/.test(last("aprobar", { ...admin, sources: ["changes"] }))], [false, true]);
  // The profile opens in both companies. Only one has the browser instructions for ChatGPT.
  const connect = (guides) => of({}, { agents: true, guides }).find((one) => one.id === "agente");
  const without = connect([]), withGuide = connect([{ id: "x", group: "first", title: "", about: "", steps: [] }]);
  for (const answer of [without, withGuide]) assert.deepEqual(answer.open, ["Abrir Tu agente", "/next/perfil/?ver=agente"]);
  assert.doesNotMatch(without.steps.join(" "), /ChatGPT|«Ver los pasos»/);
  assert.ok(withGuide.steps.some((step) => /ChatGPT.*«Ver los pasos»/.test(step)));
  // Until a permission is given an agent reads nothing of the applications: it is said where there is one to give. And where a task ends, only where there are tasks.
  assert.deepEqual([/«Permitir»/.test(last("agente", { sources: ["changes"] }, { agents: true })), /«Permitir»/.test(last("agente", {}, { agents: true }))], [true, false]);
  // One press gives a whole list, except the mail, that only whoever has it here reads about.
  assert.deepEqual([{}, { catalogue: [{ items: [{ id: "mail" }] }] }].map((data) => { const said = last("agente", { ...data, sources: ["changes"] }, { agents: true }); return [/junto a «Leer» o a «Preparar cambios»/.test(said), /correo se permite aparte/.test(said)]; }), [[true, false], [true, true]]);
  assert.deepEqual([/en Plane/.test(last("aprobar", { sources: ["changes"], catalogue: [{ items: [{ id: "plane-tasks" }] }] })), /en Plane/.test(last("aprobar", { sources: ["changes"] }))], [true, false]);
  // None of the three is longer than ten lines.
  for (const one of of({ ...admin, sources: ["changes"] }, { agents: true, guides: [{ id: "x", group: "first", title: "", about: "", steps: [] }] }).filter((one) => ["agente", "aprobar", "baja"].includes(one.id))) assert.ok(one.steps.length <= 9, one.id);
});

test("the address of an answer that is gone opens the one that took its place, and only among the guides", () => {
  assert.deepEqual(["interfaz", "cliente", "nexo", "menu", "constructor"].map((id) => placeOf(`?abrir=${id}`).open), ["sitios", "sitios", "sitios", "menu", "constructor"]);
  assert.deepEqual([placeOf("?ver=problemas&abrir=cliente").open, placeOf("?ver=novedades&abrir=interfaz").open, placeOf("").open], ["cliente", "interfaz", null]);
});

test("the applications and «Cómo se conecta» open here at the addresses of their pages, and inside the map a fragment is a place of it", () => {
  assert.deepEqual([meantBy("#app-crm"), meantBy("#app-issues"), meantBy("#conexiones")].map((meant) => meant?.abrir), ["app-crm", "problema", "conexiones"]);
  assert.equal(meantBy("#app-crm", "?abrir=conexiones"), null);
  assert.equal(meantBy("#que-vive-donde", "?abrir=conexiones"), null);
  // An address cut in the middle of a letter opens the page all the same.
  for (const hash of ["#%", "#v-%E0%A4%A", "#ver=a/b/1%"]) assert.equal(meantBy(hash), null);
});

test("a step is said only to whoever has what it names", () => {
  const steps = (id, about = {}, data = {}) => { const all = { guides: [{ id: "x", group: "first", title: "", about: "", steps: [] }], tools: {}, ...about }; return guidesFor(all, hasOf({ catalogue: [{ items: [{ id: "administration" }] }], ...data }, all), { who: "Ana", clients: "Clientes", all: "Menú completo", me: "tu nombre", mine: "Te toca", arrived: "Avisos" }).flatMap((group) => group.items).find((one) => one.id === id)?.steps.join(" "); };
  // Without applications there is nothing of them in a client, and only agents leave «Visto».
  for (const [id, data, words] of [["sitios", { blocks: ["crm"] }, /venga de la aplicación/], ["inicio", { sources: ["agents"] }, /«Visto»/], ["inicio", { sources: ["requests"] }, /hasta que lo envías tú/]]) assert.deepEqual([words.test(steps(id, {}, data)), words.test(steps(id))], [true, false], id);
  // To try a tool with real data the session has to say so, and not only that Mi perfil has a place for it.
  assert.deepEqual([steps("clave", { tokens: true }), steps("clave")], [undefined, undefined]);
  assert.match(steps("clave", { tokens: true, keys: true }), /«Volver a entrar»/);
  // Nobody is told to invite where Administración does not; and until it is known, neither thing is said.
  assert.match(steps("persona", { invitations: true }), /«Invitar»/);
  assert.deepEqual([steps("rol", { invitations: true }), steps("persona", { noInvitations: true }), steps("persona"), steps("rol")], Array(4).fill(undefined));
  assert.doesNotMatch(steps("rol", { noInvitations: true }), /inv[ií]ta/i);
  assert.deepEqual([/Ctrl K/.test(steps("buscar", { wide: true })), /Ctrl K/.test(steps("buscar"))], [true, false]);
});

test("who makes tools has the kit at hand where the installation says where it is, and no button to nowhere", () => {
  const make = (kit, can = ["tools"]) => guidesFor({ guides: [], tools: {}, kit }, hasOf({ can }, { kit })).flatMap((group) => group.items).find((one) => one.id === "crear");
  assert.deepEqual(make("https://kit.example/")?.open, ["Abrir el kit", "https://kit.example/", true]);
  assert.equal(make(null).open, null);
  assert.match(make(null).steps[0], /en la carpeta «devkit»/, "and it says where the kit is");
  assert.match(make(null).steps.join(" "), /nadie ve más de lo que ya podía ver/);
  assert.equal(make("https://kit.example/", []), undefined, "and whoever cannot make them is not told");
});

test("what could not be shared or taken away says so beside the one that was pressed", async () => {
  let answer = { status: 503, body: null };
  const { help } = page({ admin: true, write: () => { if (!answer) throw new Error("offline"); return answer; } });
  await help.load();
  assert.equal(await help.drop("one@example.com"), false);
  assert.deepEqual([help.state().problem.action, help.state().problem.of.email, help.state().busy], ["drop", "one@example.com", null]);
  answer = null;
  await help.drop("two@example.com");
  assert.deepEqual([help.state().problem.kind, help.state().problem.of.email], ["unknown", "two@example.com"], "the one before is no longer said");
  help.go({ abrir: "actividad" });
  assert.equal(help.state().problem, null, "and it leaves with the page it was said in");
});
