// Mi vista (oiksys-views.v1): the built scripts of the frame on a small fake page, with a fake BFF of
// views behind. Mi perfil → Mi vista writes (what is sent, once, with its CSRF and revision; what is said; what is
// kept), the menu follows the view without a reload, and Inicio mounts only the blocks of the view, in its order.
import assert from "node:assert/strict";
import { cp, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";
import { framePage } from "../src/render-frame.mjs";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const CSRF = "synthetic-csrf", ME = "00000000-0000-4000-8000-000000000001";
const SHARED_ID = "22222222-2222-4222-8222-222222222222";

// ── A fake page: only what the scripts under test use ───────────────────────────────────────────────────────
const kebab = (key) => "data-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
class Node {
  constructor(tag) {
    this.tag = tag; this.attrs = new Map(); this.children = []; this.parent = null; this.listeners = [];
    this.dataset = new Proxy({}, { get: (_, key) => this.attrs.get(kebab(key)), set: (_, key, value) => { this.attrs.set(kebab(key), String(value)); return true; } });
  }
  get className() { return this.attrs.get("class") ?? ""; }
  get id() { return this.attrs.get("id") ?? ""; }
  get hidden() { return this.attrs.has("hidden"); }
  set hidden(on) { this.toggleAttribute("hidden", on); }
  get disabled() { return this.attrs.has("disabled"); }
  set disabled(on) { this.toggleAttribute("disabled", on); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
  toggleAttribute(name, on) { on ? this.attrs.set(name, "") : this.attrs.delete(name); }
  #adopt(kids) { return kids.filter((kid) => kid != null).map((kid) => { if (kid instanceof Node) { kid.remove(); kid.parent = this; } return kid; }); }
  append(...kids) { this.children.push(...this.#adopt(kids)); }
  prepend(...kids) { this.children.unshift(...this.#adopt(kids)); }
  after(...kids) { const parent = this.parent, adopted = parent.#adopt(kids); parent.children.splice(parent.children.indexOf(this) + 1, 0, ...adopted); }
  replaceChildren(...kids) { for (const kid of this.children) if (kid instanceof Node) kid.parent = null; this.children = []; this.append(...kids); }
  remove() { if (!this.parent) return; this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get lastElementChild() { return this.children.filter((kid) => kid instanceof Node).at(-1) ?? null; }
  get textContent() { return this.children.map((kid) => (kid instanceof Node ? kid.textContent : String(kid))).join(""); }
  set textContent(value) { this.replaceChildren(String(value)); }
  set innerHTML(value) { this.markup = value; }
  get isConnected() { for (let at = this; at; at = at.parent) if (at.tag === "html") return true; return false; }
  get classList() { const names = () => new Set(this.className.split(" ").filter(Boolean)); return { toggle: (name, on) => { const set = names(); on ? set.add(name) : set.delete(name); this.setAttribute("class", [...set].join(" ")); }, contains: (name) => names().has(name) }; }
  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  fire(type) { return Promise.all(this.listeners.filter((listener) => listener.type === type).map(({ fn }) => fn({ type, target: this, preventDefault() {} }))); }
  focus() { page.focused = this; }
  closest() { return null; }
  contains(other) { for (let at = other; at; at = at.parent) if (at === this) return true; return false; }
  matches(compound) {
    const parts = compound.match(/^([a-z0-9]*)((?:#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\])*)$/i);
    assert.ok(parts, `selector not supported by the fake page: ${compound}`);
    if (parts[1] && parts[1] !== this.tag) return false;
    for (const [piece] of parts[2].matchAll(/#[\w-]+|\.[\w-]+|\[[\w-]+(?:="[^"]*")?\]/g)) {
      if (piece[0] === "#" && this.id !== piece.slice(1)) return false;
      if (piece[0] === "." && !this.className.split(" ").includes(piece.slice(1))) return false;
      if (piece[0] === "[") { const [, name, , value] = piece.match(/^\[([\w-]+)(="([^"]*)")?\]$/); if (!this.attrs.has(name) || (value !== undefined && this.attrs.get(name) !== value)) return false; }
    }
    return true;
  }
  *descendants() { for (const kid of this.children) if (kid instanceof Node) { yield kid; yield* kid.descendants(); } }
  querySelectorAll(selector) {
    // A descendant selector («#a .b»): the last part, inside what the first parts find.
    const [head, ...rest] = selector.trim().split(/\s+(?![^[]*\])/);
    if (rest.length && !selector.includes(",")) return [...new Set(this.querySelectorAll(head).flatMap((node) => node.querySelectorAll(rest.join(" "))))];
    const any = selector.split(",").map((one) => one.trim()); return [...this.descendants()].filter((node) => any.some((one) => node.matches(one))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
let page = {};
const make = (tag, attrs = {}, ...kids) => { const node = new Node(tag); for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value); node.append(...kids); return node; };
const rail = () => make("aside", { id: "ok-rail" }, make("nav", { "data-ok-menu": "" }), make("div", { "data-ok-menu-foot": "" }),
  make("a", { "data-ok-me": "" }, make("span", { "data-ok-initials": "" }), make("span", { "data-ok-name": "" }), make("span", { "data-ok-role": "" })));
const frame = (current, ...main) => make("body", { "data-ok-current": current, "data-ok-issues": "0" }, rail(), make("button", { class: "ok-scrim" }),
  make("div", { class: "ok-main" }, make("button", { "data-ok-rail-open": "" }), make("main", { id: "ok-main" }, ...main)));
// Mi perfil and Inicio as the build renders them, as far as the scripts reach into them.
const profileBody = () => frame("perfil", make("section", { id: "mi-vista", "data-ok-views-section": "", hidden: "" }, make("div", { "data-ok-views": "" })), make("button", { "data-ok-logout": "" }));
const block = (id, ...kids) => make("section", { "data-ok-block": id, [`data-ok-${{ "quick.access": "quick", "plane.notifications": "notifications", "org.work": "org", "reception.inbox": "inbox" }[id] ?? "x"}-section`]: "" }, ...kids);
const homeBody = () => frame("home", make("header", {}, make("h1", { "data-ok-date": "" }), make("p", { "data-ok-lede": "" }), make("p", { "data-ok-fresh": "", hidden: "" }, make("span"), make("span"))),
  make("div", { "data-ok-role-notice": "", hidden: "" }),
  block("work.notices", make("div", { "data-ok-notices": "" })), block("quick.access", make("nav", { "data-ok-quick": "" })),
  make("div", { class: "ok-cols", "data-ok-row": "", "data-ok-work-row": "" }, block("work.today", make("div", { "data-ok-work": "" })),
    block("plane.notifications", make("span", { "data-ok-notifications-count": "" }), make("a", { "data-ok-notifications-all": "", hidden: "" }), make("div", { "data-ok-notifications": "" }))),
  block("org.work", make("div", { "data-ok-org": "" })),
  make("div", { class: "ok-cols", "data-ok-row": "" }, block("ads.clients", make("a", { class: "ok-link", href: "/anuncios/", "data-ok-clients-ads": "" }), make("a", { "data-ok-clients-all": "", href: "/next/clientes/", hidden: "" }), make("div", { "data-ok-clients": "" })),
    block("reception.inbox", make("span", { "data-ok-inbox-count": "" }), make("div", { "data-ok-inbox": "" }))));

// ── A fake BFF of views (oiksys-views.v1, «The API»), enough for the editor ─────────────────────────────────────────
const CATALOGUE = { entries: [{ id: "home", title: "Inicio", kind: "section" }, { id: "plan", title: "Planificador", kind: "section" }, { id: "studio", title: "Estudio", kind: "section" },
  { id: "results", title: "Resultados", kind: "section" }, { id: "crm", title: "CRM", kind: "module" }],
blocks: [{ id: "work.today", title: "Te toca hoy" }, { id: "plane.notifications", title: "Notificaciones" }, { id: "ads.clients", title: "Tus clientes" }] };
function viewsServer({ views = [], chosen = null } = {}) {
  const state = { views: views.map((view) => ({ ...view })), chosen, n: 0 };
  const view = (id) => state.views.find((one) => one.id === id);
  const active = () => {
    const mine = view(state.chosen);
    return mine ? { schema: "oiksys-views.v1", source: "chosen", view: mine, more: [] }
      : { schema: "oiksys-views.v1", source: "builtin", view: { id: null, name: "", menu: CATALOGUE.entries.map((e) => e.id), inicio: CATALOGUE.blocks.map((b) => b.id), revision: 0 }, more: [] };
  };
  state.answer = (method, route, body) => {
    if (route === "/active") { if (method === "PUT") state.chosen = body.view_id; return [200, active()]; }
    if (route === "/catalogue") return [200, { schema: "oiksys-views.v1", ...CATALOGUE }];
    if (route === "") {
      if (method === "GET") return [200, { schema: "oiksys-views.v1", own: state.views.filter((v) => v.author?.id === ME), shared: state.views.filter((v) => v.shared && v.author?.id !== ME), active: { source: state.chosen ? "chosen" : "builtin", view_id: state.chosen } }];
      const made = { id: `00000000-0000-4000-8000-00000000010${++state.n}`, author: { id: ME, name: "Persona" }, revision: 1, ...body };
      state.views.push(made);
      return [201, { schema: "oiksys-views.v1", view: made }];
    }
    const [, id, copy] = route.match(/^\/([^/]+)(\/copy)?$/) ?? [];
    const found = view(id);
    if (!found) return [404, { error: { code: "not_found" } }];
    if (copy) return state.answer("POST", "", { ...found, id: undefined, name: `${found.name} (copia)`, shared: false, author: undefined, revision: undefined });
    if (method === "DELETE") { state.views = state.views.filter((one) => one !== found); return [200, { deleted: true }]; }
    if (body.revision !== found.revision) return [409, { error: { code: "revision_conflict" }, view: found }];
    Object.assign(found, body, { revision: found.revision + 1 });
    return [200, { schema: "oiksys-views.v1", view: found }];
  };
  return state;
}
const mine = (id, name, extra = {}) => ({ id, name, description: "", author: { id: ME, name: "Persona" }, shared: false, menu: ["home", "crm"], inicio: ["work.today"], revision: 3, ...extra });

/**
 * Loads a copy of the built scripts on a new fake page. `views`: the fake BFF of views, or null for Views off (404).
 * `answer(method, path, body)` may answer first, with [status, body] or a promise of it.
 */
async function open(t, dist, { body, script, views = viewsServer(), answer = () => undefined, on = true, who = {} }) {
  const copy = await tempDir(t, "frame-views-");
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  for (const file of (await readdir(dist)).filter((name) => name.endsWith(".js") || name === "roles.json")) await cp(join(dist, file), join(copy, file));
  await writeFile(join(copy, "package.json"), '{ "type": "module" }\n');
  const roles = JSON.parse(await readFile(join(copy, "roles.json"), "utf8"));
  const html = make("html", {}, body), requests = [];
  page = { html, body, requests, focused: null };
  const session = { authenticated: true, workspace: { slug: "demo" }, csrf_token: CSRF, capabilities: {}, ...(on ? { views: true } : {}), user: { id: ME, role: "admin", display_name: "Persona de Prueba", projects: [], ...who } };
  // The portal's 401 is a session that has ended, and it says so when asked.
  let over = false;
  const reply = (status, json) => { over ||= status === 401; return { ok: status >= 200 && status < 300, status, json: async () => json }; };
  const previous = Object.fromEntries(["document", "localStorage", "fetch", "matchMedia", "addEventListener", "location"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => { for (const [name, descriptor] of Object.entries(previous)) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]; });
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set("document", { documentElement: html, body, addEventListener() {}, createElement: (tag) => new Node(tag), createElementNS: (_, tag) => new Node(tag),
    querySelector: (selector) => html.querySelector(selector), querySelectorAll: (selector) => html.querySelectorAll(selector) });
  set("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  set("matchMedia", () => ({ matches: true, addEventListener() {} }));
  set("addEventListener", () => {});
  set("location", { pathname: "/next/perfil/", hash: "", href: "http://portal.invalid/next/perfil/", replace() {}, assign() {} });
  set("fetch", async (url, options = {}) => {
    const { pathname } = new URL(url, "http://portal.invalid"), method = options.method ?? "GET";
    const headers = Object.fromEntries(Object.entries(options.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
    const request = { method, path: pathname, headers, body: options.body === undefined ? undefined : JSON.parse(options.body) };
    requests.push(request);
    if (pathname === "/auth/session") return reply(over ? 401 : 200, session);
    if (pathname === "/roles.json") return reply(200, roles);
    const first = await answer(method, pathname, request.body);
    if (first) return reply(...first);
    if (pathname.startsWith("/api/views/v1") && views) return reply(...views.answer(method, pathname.slice("/api/views/v1".length), request.body));
    return reply(404, { error: { code: "not_found" } });
  });
  await import(pathToFileURL(join(copy, "_frame/v1", script)).href);
  const host = html.querySelector("[data-ok-views]");
  const view = { ...page, host, views, get focused() { return page.focused; },
    writes: () => requests.filter((r) => r.path.startsWith("/api/views/v1") && r.method !== "GET"),
    asked: (path) => requests.filter((r) => r.path === path).length,
    // Once the session ends the whole page is the notice, and Mi vista is no longer in it.
    main: html.querySelector("#ok-main"), text: () => (host?.isConnected ? host : view.main)?.textContent ?? "",
    menu: () => html.querySelector("[data-ok-menu]").querySelectorAll("ul")[0]?.querySelectorAll("a").map((a) => a.textContent) ?? [],
    button: (text, inside = host) => inside.querySelectorAll("button").find((b) => b.textContent === text || b.textContent.startsWith(text + ":")),
    control: (key) => host.querySelectorAll("[data-ok-view-control]").find((node) => node.dataset.okViewControl === key),
    form: () => host.querySelector("form"),
    async until(done, what) { for (let i = 0; i < 400 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5)); assert.ok(done(), `it has not arrived: ${what}`); },
    settle: () => new Promise((resolve) => setTimeout(resolve, 60)),
  };
  return view;
}
function pending() { let release; const promise = new Promise((resolve) => { release = resolve; }); return { wait: () => promise, answer: (status, body) => release([status, body]) }; }
const profile = (t, dist, options) => open(t, dist, { ...options, body: profileBody(), script: "profile.js" });
async function ready(page) { await page.until(() => /Tus vistas/.test(page.text()), "the list of views"); await page.settle(); return page; }

test("Mi vista and the Inicio of the view, running the built scripts", { skip: "the page of before; the one of the proposal is tested in profile-state, profile-rows and frame-entry" }, async (t) => {
  const dist = await tempDir(t, "frame-views-dist-");
  await build(dist);
  // The fake pages have the hooks of the real ones.
  // The Inicio that a view arranges is the previous one: it is kept, unused, until the proposed one is chosen.
  const built = await readFile(join(dist, "next/perfil/index.html"), "utf8"), home = framePage({ site: { installation: {} }, lockup: "" });
  for (const hook of ['id="mi-vista"', "data-ok-views-section hidden", "data-ok-views "]) assert.ok(built.includes(hook), `Mi perfil no longer brings ${hook}`);
  for (const id of ["work.notices", "work.today", "plane.notifications", "org.work", "ads.clients", "reception.inbox"]) assert.ok(home.includes(`data-ok-block="${id}"`), id);
  assert.equal(home.split("data-ok-row").length - 1, 2);

  await t.test("with views off the session does not say views and nothing is asked; with views and a 404, Mi vista is not shown", async (t) => {
    for (const [on, asked] of [[false, []], [true, ["/api/views/v1/active"]]]) {
      const page = await open(t, dist, { body: profileBody(), script: "profile.js", views: null, on });
      await page.until(() => page.menu().length > 0, "the menu");
      await page.settle();
      assert.equal(page.html.querySelector("[data-ok-views-section]").hidden, true);
      assert.deepEqual(page.requests.filter((r) => r.path.startsWith("/api/views/v1")).map((r) => r.path), asked, `views: ${on}`);
    }
    // With a view chosen but without the signal of the session, nothing is asked and the menu is the usual one.
    const page = await open(t, dist, { body: profileBody(), script: "profile.js", views: viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía", { menu: ["home", "crm"] })], chosen: "00000000-0000-4000-8000-0000000000aa" }), on: false });
    await page.until(() => page.menu().length > 0, "the menu");
    await page.settle();
    assert.equal(page.requests.filter((r) => r.path.startsWith("/api/views/v1")).length, 0);
    assert.deepEqual(page.menu(), ["Inicio", "Bandeja", "Plan", "Clientes"]);
  });

  await t.test("creating: a single POST with what was typed and the CSRF; a double click does not send two; then the list says it", async (t) => {
    const write = pending();
    const page = await ready(await profile(t, dist, { answer: (method, path) => (method === "POST" && path === "/api/views/v1" ? write.wait() : undefined) }));
    assert.equal(page.html.querySelector("[data-ok-views-section]").hidden, false);
    assert.match(page.text(), /Se aplica: Vista por defecto\. Es la vista de siempre de OikSys\./);
    page.button("Nueva vista").fire("click");
    const name = page.host.querySelector("#ok-view-name");
    assert.equal(page.focused, name, "focus goes to the name");
    name.value = "Paid <b>mañana</b>"; await name.fire("input");
    const description = page.host.querySelector("#ok-view-description");
    description.value = "Lo de cada día"; await description.fire("input");
    const shared = page.host.querySelector("#ok-view-shared");
    shared.checked = true; await shared.fire("change");
    for (const key of ["menu:crm:check", "menu:results:check"]) { const box = page.control(key); box.checked = true; await box.fire("change"); }
    await page.control("menu:results:up").fire("click");
    assert.equal(page.focused, page.control("menu:results:up"), "after a move focus stays on the button just used");
    const notifications = page.control("inicio:plane.notifications:check");
    notifications.checked = false; await notifications.fire("change");
    page.form().fire("submit");
    await page.until(() => page.writes().length === 1, "the POST");
    page.form().fire("submit");
    await page.settle();
    assert.deepEqual(page.writes(), [{ method: "POST", path: "/api/views/v1", headers: { "content-type": "application/json", "x-csrf-token": CSRF },
      body: { name: "Paid <b>mañana</b>", description: "Lo de cada día", shared: true, menu: ["home", "results", "crm"], inicio: ["work.today", "ads.clients"] } }]);
    write.answer(...page.views.answer("POST", "", page.writes()[0].body));
    await page.until(() => /Vista creada\./.test(page.text()), "the result");
    assert.equal(page.form(), null);
    // A name typed by a person is text: it is in the list as written, never as markup.
    const item = page.host.querySelector("[data-ok-view]");
    assert.equal(item.querySelector(".ok-item-title").textContent, "Paid <b>mañana</b>");
    assert.equal(item.querySelectorAll("b").length, 0);
  });

  await t.test("using: PUT /active with the view; the menu follows it without a reload; going back to the default one sends null", async (t) => {
    const page = await ready(await profile(t, dist, { views: viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía", { menu: ["home", "results", "crm"] })] }) }));
    assert.deepEqual(page.menu(), ["Inicio", "Bandeja", "Plan", "Clientes"]);
    // A double click: the second arrives while the first is on its way and sends nothing.
    const use = page.button("Usar");
    const first = use.fire("click");
    await use.fire("click");
    await first;
    await page.until(() => /Ahora usas esta vista\./.test(page.text()), "the result");
    assert.deepEqual(page.writes().map((r) => [r.method, r.path, r.body, r.headers["x-csrf-token"]]), [["PUT", "/api/views/v1/active", { view_id: "00000000-0000-4000-8000-0000000000aa" }, CSRF]]);
    // Bandeja is the frame's own entry: it stays right after Inicio, before the entries the view brought up.
    await page.until(() => page.menu()[2] === "Resultados", "the menu of the view");
    assert.deepEqual(page.menu(), ["Inicio", "Bandeja", "Resultados", "CRM", "Plan", "Clientes"]);
    assert.match(page.text(), /Se aplica: Mía\. La has elegido tú\./);
    assert.equal(page.button("Usar"), undefined, "the view in use offers no «Usar»");
    await page.button("Volver a la vista por defecto").fire("click");
    await page.until(() => /Has vuelto a la vista por defecto\./.test(page.text()), "the way back");
    assert.deepEqual(page.writes().at(-1).body, { view_id: null });
    await page.until(() => page.menu().length === 4, "the usual menu");
  });

  await t.test("copying sends POST /<id>/copy with no body; deleting asks first and sends one DELETE", async (t) => {
    const page = await ready(await profile(t, dist, { views: viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía"),
      { ...mine(SHARED_ID, "De Ana", { shared: true }), author: { id: "x", name: "Ana" } }] }) }));
    assert.match(page.text(), /Compartidas.*De Ana.*De Ana/s);
    const shared = page.host.querySelectorAll("[data-ok-view]").find((li) => li.dataset.okView === SHARED_ID);
    assert.equal(page.button("Editar", shared), undefined, "only the author edits");
    await page.button("Copiar", shared).fire("click");
    await page.until(() => /Copia creada/.test(page.text()), "the copy");
    assert.deepEqual(page.writes().map((r) => [r.method, r.path, r.body, r.headers["x-csrf-token"]]), [["POST", `/api/views/v1/${SHARED_ID}/copy`, undefined, CSRF]]);
    const own = page.host.querySelectorAll("[data-ok-view]").find((li) => li.dataset.okView.endsWith("aa"));
    await page.button("Borrar", own).fire("click");
    assert.equal(page.writes().length, 1, "asking sends nothing");
    assert.match(page.text(), /¿Borrar «Mía»\?/);
    await page.button("Sí, borrar").fire("click");
    await page.until(() => /Vista borrada\./.test(page.text()), "the deletion");
    assert.deepEqual(page.writes().at(-1), { method: "DELETE", path: "/api/views/v1/00000000-0000-4000-8000-0000000000aa", headers: { "content-type": "application/json", "x-csrf-token": CSRF }, body: undefined });
    assert.doesNotMatch(page.text(), /Mía\b(?! \(copia)/);
  });

  await t.test("editing sends the revision that was read; a 409 shows the current one, keeps what was typed and lets it be saved on top", async (t) => {
    const id = "00000000-0000-4000-8000-0000000000aa", views = viewsServer({ views: [mine(id, "Mía")] });
    const page = await ready(await profile(t, dist, { views }));
    await page.button("Editar").fire("click");
    // Someone else saves first.
    views.answer("PUT", `/${id}`, { ...mine(id, "Cambiada por otra"), revision: 3 });
    const name = page.host.querySelector("#ok-view-name");
    name.value = "Mi nombre"; await name.fire("input");
    await page.form().fire("submit");
    await page.until(() => /Otra persona ha cambiado esta vista/.test(page.text()), "the conflict");
    assert.deepEqual(page.writes()[0].body, { name: "Mi nombre", description: "", shared: false, menu: ["home", "crm"], inicio: ["work.today"], revision: 3 });
    assert.match(page.form().textContent, /Cambiada por otra/);
    assert.equal(page.host.querySelector("#ok-view-name").value, "Mi nombre", "what was typed is kept");
    await page.button("Guardar mis cambios encima").fire("click");
    await page.until(() => /Cambios guardados\./.test(page.text()), "what was saved");
    assert.deepEqual(page.writes().map((r) => [r.method, r.path, r.body.revision, r.headers["x-csrf-token"]]), [["PUT", `/api/views/v1/${id}`, 3, CSRF], ["PUT", `/api/views/v1/${id}`, 4, CSRF]]);
    assert.equal(views.views[0].name, "Mi nombre");
  });

  // A checkbox changed while A's save is on its way must not redraw enabled buttons: B's editor would open, and A's
  // answer would close it, losing what was typed in B. While a write is on its way nothing is usable, and its answer
  // belongs to the form that sent it.
  await t.test("while A is being saved everything is locked, also after a redraw; nothing opens B and A's answer loses nothing", async (t) => {
    const a = "00000000-0000-4000-8000-0000000000aa", b = "00000000-0000-4000-8000-0000000000bb";
    const views = viewsServer({ views: [mine(a, "A"), mine(b, "B")] }), write = pending();
    const page = await ready(await profile(t, dist, { views, answer: (method, path) => (method === "PUT" && path === `/api/views/v1/${a}` ? write.wait() : undefined) }));
    await page.button("Editar: A").fire("click");
    const name = page.host.querySelector("#ok-view-name");
    name.value = "A nueva"; await name.fire("input");
    page.form().fire("submit");
    await page.until(() => page.writes().length === 1, "the PUT of A");
    const usable = () => page.host.querySelectorAll("button, input, textarea").filter((node) => !node.disabled);
    assert.deepEqual(usable(), [], "every control is locked while the write is on its way");
    const box = page.control("menu:results:check");
    box.checked = true; await box.fire("change");
    assert.deepEqual(usable(), [], "a redraw does not unlock anything");
    await page.button("Editar: B").fire("click");
    await page.button("Cancelar")?.fire("click");
    assert.equal(page.host.querySelector("#ok-view-name").value, "A nueva", "the form is still A's");
    write.answer(...views.answer("PUT", `/${a}`, page.writes()[0].body));
    await page.until(() => /Cambios guardados\./.test(page.text()), "what was saved");
    assert.deepEqual([page.writes().length, page.form(), views.views.map((view) => view.name)], [1, null, ["A nueva", "B"]]);
    assert.deepEqual(page.writes()[0].body.menu, ["home", "crm"], "a change made while locked is not sent");
    assert.ok(usable().length > 0, "after the answer the list is usable again");
  });

  await t.test("400, 403, 404 and a failure: what happened is said, the form keeps what was typed and the button works again", async (t) => {
    for (const [status, code, said] of [[400, "invalid_view", /revisa el nombre/], [403, "forbidden", /No puedes cambiar esta vista/], [404, "not_found", /ya no existe/], [503, null, /No se ha podido guardar/], [409, "name_exists", /Ya tienes una vista con ese nombre/]]) {
      const page = await ready(await profile(t, dist, { answer: (method) => (method === "POST" ? [status, { error: { code } }] : undefined) }));
      await page.button("Nueva vista").fire("click");
      const name = page.host.querySelector("#ok-view-name");
      name.value = "Escrita"; await name.fire("input");
      await page.form().fire("submit");
      await page.until(() => said.test(page.form()?.textContent ?? ""), `${status}`);
      assert.equal(page.host.querySelector("#ok-view-name").value, "Escrita", `${status}: what was typed stays`);
      assert.doesNotMatch(page.text(), /Tu sesión ha terminado/);
      await page.form().fire("submit");
      assert.equal(page.writes().length, 2, `${status}: it can be tried again`);
    }
    // An empty name is not sent.
    const page = await ready(await profile(t, dist, {}));
    await page.button("Nueva vista").fire("click");
    await page.form().fire("submit");
    assert.match(page.form().textContent, /Ponle un nombre a la vista\./);
    assert.equal(page.writes().length, 0);
  });

  await t.test("a write answers 401: the session is over and there is nothing left to use", async (t) => {
    const page = await ready(await profile(t, dist, { views: viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía")] }), answer: (method) => (method === "PUT" ? [401, { error: { code: "invalid_token" } }] : undefined) }));
    const use = page.button("Usar");
    use.fire("click");
    await page.until(() => /Tu sesión ha terminado\./.test(page.text()), "the notice");
    assert.deepEqual([page.host.isConnected, page.main.querySelectorAll("button").length], [false, 0]);
    assert.deepEqual(page.main.querySelectorAll("a").map((a) => [a.textContent, a.getAttribute("href")]), [["Entrar de nuevo", "/next/perfil/"]]);
    use.fire("click");
    await page.settle();
    assert.equal(page.writes().length, 1, "a click on the old button sends nothing");
  });

  await t.test("with the keyboard: each action redraws the list and the focus stays where the person was, not at the start of the page", async (t) => {
    const id = "00000000-0000-4000-8000-0000000000aa";
    const page = await ready(await profile(t, dist, { views: viewsServer({ views: [mine(id, "Mía")] }) }));
    const row = () => page.host.querySelectorAll("[data-ok-view]").find((li) => li.dataset.okView === id);
    // Borrar asks: focus goes to the yes; «Cancelar» brings it back to «Borrar».
    await page.button("Borrar", row()).fire("click");
    assert.equal(page.focused, page.button("Sí, borrar", row()), "after «Borrar» the focus is on the yes");
    await page.button("Cancelar", row()).fire("click");
    assert.equal(page.focused, page.button("Borrar", row()), "after «Cancelar» the focus is back on «Borrar»");
    // Usar: the list is drawn again and the focus is on what happened, which can take it.
    await page.button("Usar", row()).fire("click");
    await page.until(() => /Ahora usas esta vista\./.test(page.text()), "the result");
    const said = page.host.querySelector("[data-ok-views-said]");
    assert.equal(page.focused, said, "after «Usar» the focus is on the message");
    assert.equal(said.getAttribute("tabindex"), "-1");
    // The editor closed with «Cancelar» gives the focus back to the button that opened it.
    await page.button("Editar", row()).fire("click");
    await page.button("Cancelar", page.form()).fire("click");
    assert.equal(page.focused, page.button("Editar", row()), "after closing the editor the focus is on «Editar»");
    await page.button("Nueva vista").fire("click");
    await page.button("Cancelar", page.form()).fire("click");
    assert.equal(page.focused, page.button("Nueva vista"), "after closing a new one the focus is on «Nueva vista»");
    // Saved: the focus is on what was said.
    await page.button("Editar", row()).fire("click");
    await page.form().fire("submit");
    await page.until(() => /Cambios guardados\./.test(page.text()), "what was saved");
    assert.equal(page.focused, page.host.querySelector("[data-ok-views-said]"), "after saving the focus is on the message");
  });

  await t.test("with the keyboard: if saving fails, the focus goes to what happened; if the session ends, to «Entrar de nuevo»", async (t) => {
    const page = await ready(await profile(t, dist, { answer: (method) => (method === "POST" ? [503, { error: {} }] : undefined) }));
    await page.button("Nueva vista").fire("click");
    const name = page.host.querySelector("#ok-view-name");
    name.value = "Escrita"; await name.fire("input");
    await page.form().fire("submit");
    await page.until(() => /No se ha podido guardar/.test(page.form()?.textContent ?? ""), "the failure");
    assert.equal(page.focused, page.host.querySelector("[data-ok-view-problem]"));
    const ended = await ready(await profile(t, dist, { views: viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía")] }), answer: (method) => (method === "PUT" ? [401, { error: { code: "invalid_token" } }] : undefined) }));
    ended.button("Usar").fire("click");
    await ended.until(() => /Tu sesión ha terminado\./.test(ended.text()), "the notice");
    assert.equal(ended.focused, ended.main.querySelector("a"));
  });

  // ── «Inicio» ──────────────────────────────────────────────────────────────────────────────────────────────
  const openHome = (t, views, who) => open(t, dist, { body: homeBody(), script: "frame.js", views, who });
  const order = (page) => page.html.querySelector("main").children.filter((node) => node instanceof Node && (node.hasAttribute("data-ok-block") || node.hasAttribute("data-ok-row")))
    .map((node) => (node.hasAttribute("data-ok-row") ? node.children.map((kid) => kid.dataset.okBlock) : [node.dataset.okBlock]));
  const SECTIONS = { "work.today": "/api/sections/plan", "plane.notifications": "/api/sections/notifications", "work.notices": "/api/sections/notices", "org.work": "/api/sections/studio", "ads.clients": "/api/anuncios/v1/clients", "reception.inbox": "/api/sections/inbox" };
  const asked = (page) => Object.entries(SECTIONS).filter(([, path]) => page.asked(path) > 0).map(([id]) => id);
  const chosen = (blocks) => viewsServer({ views: [mine("00000000-0000-4000-8000-0000000000aa", "Mía", { inicio: blocks })], chosen: "00000000-0000-4000-8000-0000000000aa" });

  await t.test("Inicio with no view (404) or with the default one: the usual panel, intact, and every block is asked for", async (t) => {
    for (const views of [null, viewsServer()]) {
      const page = await openHome(t, views);
      await page.until(() => asked(page).length === 6, "the six blocks");
      assert.deepEqual(order(page), [["work.notices"], ["quick.access"], ["work.today", "plane.notifications"], ["org.work"], ["ads.clients", "reception.inbox"]]);
    }
  });

  await t.test("«Accesos rápidos»: the first entries of the view's menu with icon and name; with no view, those of the frame; without the block, nothing", async (t) => {
    const quick = (page) => page.html.querySelector("[data-ok-quick-section]");
    const links = (page) => quick(page).querySelectorAll("[data-ok-quick] a");
    const menuLinks = (page) => page.html.querySelectorAll("[data-ok-menu] a").filter((a) => !a.closest?.("details"));
    // The person's view: its entries after Inicio, in its order.
    const page = await openHome(t, chosen(["quick.access"]));
    await page.until(() => links(page).length > 0, "the shortcuts of the view");
    assert.equal(quick(page).hidden, false);
    assert.deepEqual(links(page).map((a) => a.textContent), ["CRM"]);
    assert.equal(links(page)[0].getAttribute("href"), menuLinks(page).find((a) => a.textContent === "CRM").getAttribute("href"));
    assert.equal(links(page)[0].querySelectorAll("svg").length, 1, "each shortcut has its icon");
    // Without a view that arranges: the first of the frame's own menu, never Inicio, at most six.
    for (const views of [null, viewsServer()]) {
      const own = await openHome(t, views);
      await own.until(() => links(own).length > 0, "the shortcuts of the frame");
      const names = links(own).map((a) => a.textContent.replace("↗", ""));
      assert.ok(names.length > 1 && names.length <= 6 && !names.includes("Inicio"), names.join(","));
      assert.deepEqual(names, menuLinks(own).map((a) => a.textContent).filter((name) => !["Inicio", "Bandeja", "Clientes"].includes(name)).slice(0, names.length));
    }
    // A view that does not name the block has no shortcuts: the section left the page.
    const without = await openHome(t, chosen(["work.today"]));
    await without.until(() => asked(without).length === 1, "the block of the view");
    await without.settle();
    assert.equal(quick(without), null);
  });

  await t.test("Inicio with a view: only its blocks, in its order, wide and narrow together; what is not in it is not asked for", async (t) => {
    const page = await openHome(t, chosen(["reception.inbox", "work.today", "plane.notifications", "nope"]));
    await page.until(() => asked(page).length === 3, "the blocks of the view");
    await page.settle();
    assert.deepEqual(order(page), [["reception.inbox"], ["work.today", "plane.notifications"]]);
    assert.deepEqual(asked(page).sort(), ["plane.notifications", "reception.inbox", "work.today"]);
    assert.equal(page.html.querySelectorAll("[data-ok-block]").length, 3, "the others left the page");
    // «Te toca hoy» keeps a row the role notice can go below (inicio.js, without a Plane link).
    assert.deepEqual(page.html.querySelectorAll("[data-ok-work-row]").map((row) => row.querySelectorAll("[data-ok-block]").map((b) => b.dataset.okBlock)), [["work.today", "plane.notifications"]]);
  });

  await t.test("«Tus clientes» leads to Clientes with «Ver todos» when the menu has that entry, with or without a view; until then, hidden", async (t) => {
    const all = (page) => page.html.querySelector("[data-ok-clients-all]");
    for (const views of [null, chosen(["ads.clients"])]) {
      const page = await openHome(t, views);
      await page.until(() => !all(page).hidden, "«Ver todos»");
      assert.equal(all(page).getAttribute("href"), "/next/clientes/");
      assert.equal(page.html.querySelector("[data-ok-block=\"ads.clients\"] a").getAttribute("href"), "/anuncios/", "«Abrir Anuncios» stays first");
    }
    // A guest never reaches the frame (shell.js sends them to /), so the link waits hidden in the markup until the menu,
    // which is where the entry is decided (menuFor), says the person has it.
    const built = home;
    assert.match(built, /<a class="ok-link" href="\/next\/clientes\/" data-ok-clients-all hidden>Ver todos<\/a><\/div>/);
    // The links sit beside the heading, in its row; «Abrir Anuncios» is found by its own mark (it hides with no client).
    assert.match(built, /<div class="ok-h2"><h2 class="ok-h2" id="ok-s-clients">[^<]*<span class="ok-meta">[^<]*<\/span><\/h2><a class="ok-link" href="\/anuncios\/" data-ok-clients-ads>/);
    assert.ok((await readFile(join(dist, "_frame/v1/frame.js"), "utf8")).includes('toAds: $("[data-ok-clients-ads]")'));
  });

  await t.test("Inicio with a view that has no blocks: the header and a state that leads to Mi vista; nothing is asked for", async (t) => {
    const page = await openHome(t, chosen([]));
    await page.until(() => /Tu vista no tiene bloques/.test(page.html.querySelector("main").textContent), "the state");
    await page.settle();
    assert.deepEqual([order(page), asked(page)], [[], []]);
    const link = page.html.querySelector("main").querySelectorAll("a").find((a) => a.textContent === "Ir a Mi vista");
    assert.equal(link.getAttribute("href"), "/next/perfil/#mi-vista");
    assert.ok(page.html.querySelector("[data-ok-date]").textContent.length > 0, "the header stays");
  });
});
