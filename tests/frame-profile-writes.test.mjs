// Mi perfil in the new frame (/next/perfil/): the one thing the page writes, the person's access to the
// WhatsApp agent. The built profile.js runs here on a small fake page, with no browser: what is sent, what is
// said and what is left after the session ends are checked by executing it, not by reading it.
import assert from "node:assert/strict";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { bff } from "../test-support/herramientas.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const CSRF = "synthetic-csrf", BINDING = "33333333-3333-4333-8333-333333333333";
const binding = (state) => (["verified", "opted_in"].includes(state) ? { state, last_four: "4821", binding_id: BINDING, version: 2 } : { state });

// ── A fake page: only what the scripts under test use ───────────────────────────────────────────────────────
const kebab = (key) => "data-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
class Node {
  constructor(tag) {
    this.tag = tag; this.attrs = new Map(); this.children = []; this.parent = null; this.listeners = [];
    this.dataset = new Proxy({}, { get: (_, key) => this.attrs.get(kebab(key)), set: (_, key, value) => { this.attrs.set(kebab(key), String(value)); return true; } });
  }
  get className() { return this.attrs.get("class") ?? ""; }
  get id() { return this.attrs.get("id") ?? ""; }
  // `hidden` and `disabled` are the attribute, as in a browser: el() sets the attribute, the scripts set the property.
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
  replaceChildren(...kids) { for (const kid of this.children) if (kid instanceof Node) kid.parent = null; this.children = []; this.append(...kids); }
  remove() { if (!this.parent) return; this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get textContent() { return this.children.map((kid) => (kid instanceof Node ? kid.textContent : String(kid))).join(""); }
  set textContent(value) { this.replaceChildren(String(value)); }
  set innerHTML(value) { this.markup = value; }
  get isConnected() { for (let at = this; at; at = at.parent) if (at.tag === "html") return true; return false; }
  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  // Calls the listeners of an event on this element, as a click that reached it would.
  fire(type) { return Promise.all(this.listeners.filter((listener) => listener.type === type).map(({ fn }) => fn({ type, target: this, preventDefault() {} }))); }
  focus() {}
  closest() { return null; }
  // tag, #id, .class, [attr] and [attr="value"], joined by commas.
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
  querySelectorAll(selector) { const any = selector.split(",").map((one) => one.trim()); return [...this.descendants()].filter((node) => any.some((one) => node.matches(one))); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
const make = (tag, attrs = {}, ...kids) => { const node = new Node(tag); for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value); node.append(...kids); return node; };

// Mi perfil as the build renders it, as far as shell.js, page.js and profile.js reach into it.
function profilePage() {
  const host = make("div", { "data-ok-whatsapp": "", hidden: "" });
  const rail = make("aside", { id: "ok-rail" }, make("nav", { "data-ok-menu": "" }), make("div", { "data-ok-menu-foot": "" }),
    make("a", { "data-ok-me": "" }, make("span", { "data-ok-initials": "" }), make("span", { "data-ok-name": "" }), make("span", { "data-ok-role": "" })));
  const body = make("body", { "data-ok-current": "perfil", "data-ok-issues": "0" }, rail, make("button", { class: "ok-scrim" }),
    make("div", { class: "ok-main" }, make("button", { "data-ok-rail-open": "" }), make("main", { id: "ok-main" }, host, make("button", { "data-ok-logout": "" }))));
  return { html: make("html", {}, body), body, host };
}

/**
 * Loads a copy of the built scripts on a new fake page (ES modules are cached by address, and they read
 * `document` when they are imported). `get` and `post` answer /api/whatsapp-binding: [status, body], or a promise of it.
 */
async function openProfile(t, dist, { get, post = () => [500, {}] }) {
  const copy = await tempDir(t, "frame-profile-");
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  for (const file of (await readdir(dist)).filter((name) => name.endsWith(".js") || name === "roles.json")) await cp(join(dist, file), join(copy, file));
  await writeFile(join(copy, "package.json"), '{ "type": "module" }\n');
  const roles = JSON.parse(await readFile(join(copy, "roles.json"), "utf8"));
  const page = profilePage(), requests = [];
  const session = { authenticated: true, workspace: { slug: "demo" }, csrf_token: CSRF, capabilities: {}, user: { id: "00000000-0000-4000-8000-000000000001", role: "studio", display_name: "Persona de Prueba", projects: [] } };
  // The portal's 401 is a session that has ended, and it says so when asked.
  let over = false;
  const answer = (status, body) => { over ||= status === 401; return { ok: status >= 200 && status < 300, status, json: async () => body }; };
  const previous = Object.fromEntries(["document", "localStorage", "fetch", "matchMedia", "addEventListener", "location"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => { for (const [name, descriptor] of Object.entries(previous)) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]; });
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set("document", { documentElement: page.html, body: page.body, addEventListener() {}, createElement: (tag) => new Node(tag), createElementNS: (_, tag) => new Node(tag),
    querySelector: (selector) => page.html.querySelector(selector), querySelectorAll: (selector) => page.html.querySelectorAll(selector) });
  set("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  set("matchMedia", () => ({ matches: true, addEventListener() {} }));
  set("addEventListener", () => {});
  set("location", { pathname: "/next/perfil/", href: "http://portal.invalid/next/perfil/", replace() {}, assign() {} });
  set("fetch", async (url, options = {}) => {
    const { pathname } = new URL(url, "http://portal.invalid"), method = options.method ?? "GET";
    const headers = Object.fromEntries(Object.entries(options.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
    const request = { method, path: pathname, headers, credentials: options.credentials, body: options.body === undefined ? undefined : JSON.parse(options.body) };
    requests.push(request);
    if (pathname === "/auth/session") return answer(over ? 401 : 200, session);
    if (pathname === "/roles.json") return answer(200, roles);
    if (pathname === "/api/whatsapp-binding") return answer(...await (method === "POST" ? post(request.body) : method === "GET" ? get() : [405, {}]));
    return answer(404, { error: { code: "not_found" } });
  });
  await import(pathToFileURL(join(copy, "_frame/v1/profile.js")).href);
  const view = { ...page, requests,
    sent: (method) => requests.filter((request) => request.path === "/api/whatsapp-binding" && request.method === method),
    buttons: () => page.host.querySelectorAll("button"),
    // Once the session ends the whole page is the notice, and the part is no longer in it.
    main: page.html.querySelector("#ok-main"), text: () => (page.host.isConnected ? page.host : view.main).textContent,
    async until(done, what) { for (let i = 0; i < 400 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5)); assert.ok(done(), `it has not arrived: ${what}`); },
    settle: () => new Promise((resolve) => setTimeout(resolve, 60)),
  };
  await view.until(() => view.sent("GET").length > 0, "the read of the link");
  await view.settle();
  return view;
}
// An answer that waits until the test gives it.
function pending() { let release; const promise = new Promise((resolve) => { release = resolve; }); return { wait: () => promise, answer: (status, body) => release([status, body]) }; }

test("Mi perfil in the frame: access to the WhatsApp agent, running the built script", { skip: "the page of before; the one of the proposal is tested in profile-state, profile-rows and frame-entry" }, async (t) => {
  const f = await bff(t, { construir: true });
  // The fake page has the hooks of the real one.
  const built = await readFile(join(f.dist, "next/perfil/index.html"), "utf8");
  for (const hook of ["data-ok-whatsapp hidden", "data-ok-logout", 'data-ok-current="perfil"', 'src="/_frame/v1/profile.js']) assert.ok(built.includes(hook), `the built page no longer brings ${hook}`);

  await t.test("accepting sends a single POST with the link, its version and the CSRF of the session; then it is read again and it is said", async (t) => {
    const write = pending();
    let state = "verified";
    const page = await openProfile(t, f.dist, { get: () => [200, binding(state)], post: write.wait });
    assert.equal(page.host.hidden, false);
    assert.match(page.text(), /Agente de WhatsApp.*Número terminado en 4821\..*Si aceptas, podrás preguntar al agente por WhatsApp/s);
    const [button] = page.buttons();
    assert.deepEqual([page.buttons().length, button.textContent, button.disabled], [1, "Aceptar acceso", false]);
    assert.deepEqual(page.sent("POST"), []);
    button.fire("click");
    await page.until(() => page.sent("POST").length === 1, "the POST");
    // A second click while the first is on its way sends nothing.
    // (Not awaited: a click that did send would wait for the answer this test has not given yet.)
    assert.equal(button.disabled, true);
    button.fire("click");
    await page.settle();
    assert.deepEqual(page.sent("POST"), [{ method: "POST", path: "/api/whatsapp-binding", credentials: "same-origin",
      headers: { "content-type": "application/json", "x-csrf-token": CSRF }, body: { action: "opt_in", binding_id: BINDING, version: 2 } }]);
    state = "opted_in";
    write.answer(200, { ok: true });
    await page.until(() => /Acceso al agente aceptado\./.test(page.text()), "the result");
    assert.equal(page.sent("GET").length, 2, "the state is read again after writing");
    assert.deepEqual(page.buttons().map((b) => [b.textContent, b.disabled]), [["Revocar acceso", false]]);
    assert.doesNotMatch(page.text(), /Si aceptas/);
    assert.equal(page.sent("POST").length, 1);
  });

  await t.test("revoking sends revoke; with no link afterwards, what happened is said and there is no button", async (t) => {
    let state = "opted_in";
    const page = await openProfile(t, f.dist, { get: () => [200, binding(state)], post: () => { state = "none"; return [200, { ok: true }]; } });
    await page.buttons()[0].fire("click");
    await page.until(() => /Acceso al agente revocado\./.test(page.text()), "the result");
    assert.deepEqual(page.sent("POST").map((request) => request.body), [{ action: "revoke", binding_id: BINDING, version: 2 }]);
    assert.deepEqual([page.buttons().length, page.host.hidden], [0, false]);
  });

  await t.test("the POST answers 401: it is said that the session has ended and no action is left to use", async (t) => {
    const page = await openProfile(t, f.dist, { get: () => [200, binding("verified")], post: () => [401, { error: { code: "invalid_token" } }] });
    const [button] = page.buttons();
    button.fire("click");
    await page.until(() => /Tu sesión ha terminado\./.test(page.text()), "the notice of the ended session");
    assert.deepEqual([page.host.isConnected, button.isConnected], [false, false]);
    assert.doesNotMatch(page.text(), /Aceptar acceso|Número terminado|No se pudo actualizar/);
    const again = page.main.querySelectorAll("a");
    assert.deepEqual(again.map((a) => [a.textContent, a.getAttribute("href")]), [["Entrar de nuevo", "/next/perfil/"]]);
    // A click that was already on its way to the old button sends nothing, and nothing is read again.
    button.fire("click");
    await page.settle();
    assert.deepEqual([page.sent("POST").length, page.sent("GET").length], [1, 1]);
  });

  await t.test("the POST fails without being a 401: it is said, the button works again and the session goes on", async (t) => {
    const page = await openProfile(t, f.dist, { get: () => [200, binding("verified")], post: () => [503, { error: { code: "request_failed" } }] });
    const [button] = page.buttons();
    await button.fire("click");
    await page.until(() => /No se pudo actualizar el acceso\./.test(page.host.querySelectorAll("p").filter((p) => !p.hidden).map((p) => p.textContent).join(" ")), "the notice of the failure");
    assert.deepEqual([button.isConnected, button.disabled], [true, false]);
    assert.doesNotMatch(page.text(), /Tu sesión ha terminado/);
    await button.fire("click");
    assert.equal(page.sent("POST").length, 2);
  });

  await t.test("the read answers 401: session ended, no button; with no link or no answer, the part is not painted", async (t) => {
    const ended = await openProfile(t, f.dist, { get: () => [401, { error: { code: "invalid_token" } }] });
    assert.equal(ended.text(), "Tu sesión ha terminado.Entrar de nuevo");
    assert.equal(ended.host.isConnected, false);
    for (const nothing of [[200, binding("none")], [200, binding("pending")], [404, { error: { code: "not_found" } }], [503, {}]]) {
      const page = await openProfile(t, f.dist, { get: () => nothing });
      assert.deepEqual([page.host.hidden, page.host.children.length, page.sent("POST").length], [true, 0, 0], JSON.stringify(nothing));
    }
  });
});
