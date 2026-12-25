// Estudio › Piezas in the new frame (/next/estudio/; the flow of a piece): its columns, its second
// view and the one thing the page writes, approving formats in review.
// The built scripts (pieces.js, with /format-approvals.js) run here on a small fake page, with no browser: what is
// painted, what is asked, what is sent and what is left after the session ends are checked by executing them.
import assert from "node:assert/strict";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { bff } from "../test-support/tools.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const approval = (n) => ({ project_id: uuid(1), work_item_id: uuid(n + 100), execution_id: uuid(n), expected_review_version: 0, expected_issue_revision: "2026-10-21T00:00:00Z", artifact_sha256: "a".repeat(64) });
// The answer of GET /api/sections/studio: three formats that can be approved, a proposal and a format with no
// candidature (neither gets a checkbox), and a next page of «En revisión».
const studio = () => ({ schema_version: "nexo-estudio.v1", pending: [], performance: [], next_cursor: { to_review: "c2" }, to_review: [
  ...[1, 2, 3].map((n) => ({ what: "format", work_item: { name: `Formato ${n}` }, approval: approval(n) })),
  { what: "proposal", work_item: { name: "Propuesta" }, approval: approval(50) },
  { what: "format", work_item: { name: "Sin candidatura" } }] });
const CSRF = "synthetic-csrf";

// ── A fake page: only what the scripts under test use ───────────────────────────────────────────────────────
let focused = null;
const kebab = (key) => "data-" + key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
class Node {
  constructor(tag) {
    this.tag = tag; this.attrs = new Map(); this.children = []; this.parent = null; this.listeners = [];
    this.hidden = false; this.disabled = false; this.checked = false; this.open = false;
    this.dataset = new Proxy({}, { get: (_, key) => this.attrs.get(kebab(key)), set: (_, key, value) => { this.attrs.set(kebab(key), String(value)); return true; }, has: (_, key) => this.attrs.has(kebab(key)) });
    this.classList = { add: (name) => { this.className = [...new Set([...this.className.split(" ").filter(Boolean), name])].join(" "); }, remove: () => {} };
  }
  get className() { return this.attrs.get("class") ?? ""; }
  set className(value) { this.attrs.set("class", value); }
  get id() { return this.attrs.get("id") ?? ""; }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
  toggleAttribute(name, on) { on ? this.attrs.set(name, "") : this.attrs.delete(name); }
  #adopt(kids) { return kids.filter((kid) => kid != null).map((kid) => { if (kid instanceof Node) { kid.remove(); kid.parent = this; } return kid; }); }
  append(...kids) { this.children.push(...this.#adopt(kids)); }
  prepend(...kids) { this.children.unshift(...this.#adopt(kids)); }
  replaceChildren(...kids) { for (const kid of this.children) if (kid instanceof Node) kid.parent = null; this.children = []; this.append(...kids); }
  before(...kids) { const list = this.parent.children, adopted = this.parent.#adopt(kids); list.splice(list.indexOf(this), 0, ...adopted); }
  remove() { if (!this.parent) return; this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  get textContent() { return this.children.map((kid) => (kid instanceof Node ? kid.textContent : String(kid))).join(""); }
  set textContent(value) { this.replaceChildren(String(value)); }
  set innerHTML(value) { this.markup = value; }
  get isConnected() { for (let at = this; at; at = at.parent) if (at.tag === "html") return true; return false; }
  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  // Fires an event as the browser would for a click or a change on this element: its own listeners, in order.
  async fire(type) { for (const { type: name, fn } of [...this.listeners]) if (name === type) await fn({ type, target: this, preventDefault() {} }); }
  focus() { focused = this; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  closest() { return null; }
  // tag, #id, .class, [attr] and [attr="value"], joined by spaces (descendant) and commas.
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
    const found = new Set();
    for (const one of selector.split(",")) {
      const chain = one.trim().split(/\s+/);
      for (const node of this.descendants()) {
        if (!node.matches(chain.at(-1))) continue;
        let at = node.parent, left = chain.length - 2;
        for (; left >= 0 && at && at !== this.parent; at = at.parent) if (at.matches(chain[left])) left--;
        if (left < 0) found.add(node);
      }
    }
    return [...this.descendants()].filter((node) => found.has(node));
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
}
const make = (tag, attrs = {}, ...kids) => { const node = new Node(tag); for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value); node.append(...kids); return node; };

// The page of Estudio as the build renders it, as far as shell.js, page.js and pieces.js reach into it.
const KEYS = ["todo", "doing", "review", "approved", "performance"];
function studioPage() {
  const block = (key) => Object.assign(make("section", { "data-ok-block": key }, make("h2", {}, make("span", { "data-ok-count": "" })), make("div", { "data-ok-block-content": "", "aria-busy": "true" }),
    Object.assign(make("button", { "data-ok-next": key }), { hidden: true })), { hidden: ["approved", "performance"].includes(key) });
  const form = make("form", { "data-ok-dept-filters": "" });
  form.elements = { project_id: Object.assign(make("select"), { value: "" }), mine: Object.assign(make("select"), { value: "0" }), kind: Object.assign(make("select"), { value: "all" }),
    from: Object.assign(make("input"), { value: "" }), to: Object.assign(make("input"), { value: "" }) };
  const scope = make("p", { "data-ok-dept-scope": "" }, "Por hacer y En curso salen siempre.");
  const views = make("nav", { "data-ok-pieces-views": "" }, make("a", { "data-ok-view": "performance" }), make("a", { "data-ok-view": "team" }), Object.assign(make("a", { "data-ok-view": "flow" }), { hidden: true }));
  const host = make("div", { "data-ok-dept": "studio", "data-ok-plane": "https://plane.example.invalid" }, ...KEYS.map(block));
  const org = Object.assign(make("section", { "data-ok-org-section": "" }, make("div", { "data-ok-org": "", "aria-busy": "true" })), { hidden: true });
  const sheet = make("main", { id: "ok-main" }, views, form, scope, host, org);
  const rail = make("aside", { id: "ok-rail" }, make("nav", { "data-ok-menu": "", "data-ok-plane": "https://plane.example.invalid" }), make("div", { "data-ok-menu-foot": "" }),
    make("a", { "data-ok-me": "" }, make("span", { "data-ok-initials": "" }), make("span", { "data-ok-name": "" }), make("span", { "data-ok-role": "" })));
  const body = make("body", { "data-ok-current": "studio", "data-ok-issues": "0" }, rail, make("button", { class: "ok-scrim" }),
    make("div", { class: "ok-main" }, make("button", { "data-ok-rail-open": "" }), sheet));
  const html = make("html", {}, body);
  return { html, body, host, form, scope, views, org };
}

/**
 * Loads a copy of the built scripts on a new fake page (ES modules are cached by address, and they read
 * `document` when they are imported) and waits for the first lists.
 * @param {{ approvals: boolean, post?: (body: object) => Promise<[number, object]> | [number, object], lists?: (search: string) => object, rows?: number,
 *   paid?: (search: string) => [number, object], role?: string, search?: string, wait?: string, gate?: Promise<void> }} o
 *   `lists` is what a list read answers (by its query string) and `rows` how many rows `wait` («En revisión») has when
 *   it is painted; `paid` is what Paid Media's read answers, `role` the person's role and `search` the page's query string.
 *   With `gate`, /roles.json waits for it and the page is returned at once, still starting (`view.started`).
 */
const EMPTY_PAID = () => [200, { schema_version: "nexo-paid.v1", ready_to_publish: [], stats: [], alerts: [], offer_alerts: [], next_cursor: {} }];
async function openStudio(t, dist, { approvals, post = () => [500, {}], lists = studio, status = 200, rows = 5, paid = EMPTY_PAID, role = "studio", search: opened = "", wait = "review", gate = null }) {
  const copy = await tempDir(t, "frame-studio-");
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  // What the frame's scripts import from the portal's root (/format-approvals.js, /display-dates.js …), whatever those import.
  for (const file of (await readdir(dist)).filter((name) => name.endsWith(".js") || name === "roles.json")) await cp(join(dist, file), join(copy, file));
  await writeFile(join(copy, "package.json"), '{ "type": "module" }\n');
  const roles = JSON.parse(await readFile(join(copy, "roles.json"), "utf8"));
  const page = studioPage(), requests = [], reads = [], paidReads = [];
  const session = { authenticated: true, workspace: { slug: "demo" }, csrf_token: CSRF, capabilities: { format_approvals: approvals }, user: { id: uuid(1), role, display_name: "Revisora de Prueba", projects: [] } };
  // The portal's 401 is a session that has ended, and it says so when asked.
  let over = false;
  const answer = (status, body) => { over ||= status === 401; return { ok: status >= 200 && status < 300, status, json: async () => body }; };
  const previous = Object.fromEntries(["document", "localStorage", "fetch", "matchMedia", "addEventListener", "location", "history"].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => { for (const [name, descriptor] of Object.entries(previous)) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name]; });
  const set = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  set("document", { documentElement: page.html, body: page.body, addEventListener() {}, createElement: (tag) => new Node(tag), createElementNS: (_, tag) => new Node(tag),
    querySelector: (selector) => page.html.querySelector(selector), querySelectorAll: (selector) => page.html.querySelectorAll(selector) });
  set("localStorage", { getItem: () => null, setItem() {}, removeItem() {} });
  set("matchMedia", () => ({ matches: true, addEventListener() {} }));
  // The window's listeners (popstate) and the history: an address pushed becomes the page's, as in a browser.
  const windowListeners = [], pushed = [], reloads = [];
  set("addEventListener", (type, fn) => windowListeners.push({ type, fn }));
  const place = { pathname: "/next/estudio/", search: opened, href: "http://portal.invalid/next/estudio/" + opened, replace() {}, assign() {}, reload() { reloads.push(place.search); } };
  const go = (search) => { place.search = search; place.href = "http://portal.invalid/next/estudio/" + search; };
  set("location", place);
  set("history", { pushState(state, title, url) { const { search } = new URL(url, "http://portal.invalid"); pushed.push(search); go(search); } });
  // Every request the page makes is recorded. `page.hold()` makes the next list read wait until it is released.
  let held = null;
  set("fetch", async (url, options = {}) => {
    const { pathname, search } = new URL(url, "http://portal.invalid"), method = options.method ?? "GET";
    const headers = Object.fromEntries(Object.entries(options.headers ?? {}).map(([name, value]) => [name.toLowerCase(), value]));
    requests.push({ method, path: pathname, query: search, headers, credentials: options.credentials, body: options.body === undefined ? undefined : JSON.parse(options.body) });
    if (pathname === "/auth/session") return answer(over ? 401 : 200, session);
    if (pathname === "/roles.json") { await gate; return answer(200, roles); }
    if (pathname === "/api/sections/studio" && method === "GET") {
      reads.push(search);
      if (held) { const wait = held; held = null; return answer(...await wait.promise); }
      return answer(status, lists(search));
    }
    if (pathname === "/api/sections/paid" && method === "GET") { paidReads.push(search); return answer(...paid(search)); }
    if (pathname === "/api/sections/studio/format-approvals" && method === "POST") return answer(...await post(requests.at(-1).body));
    return answer(404, { error: { code: "not_found" } });
  });
  const started = import(pathToFileURL(join(copy, "_frame/v1/pieces.js")).href);
  if (gate) await new Promise((resolve) => setTimeout(resolve, 60)); else await started;
  const all = (selector) => page.html.querySelectorAll(selector), named = (tag, text) => all(tag).filter((node) => node.textContent === text);
  focused = null;
  const view = { ...page, requests, reads, paidReads, pushed, reloads, started, focused: () => focused,
    // Back or Forward to an address of this page: the address changes and the window hears `popstate`.
    async travel(search) { go(search); for (const { type, fn } of windowListeners) if (type === "popstate") await fn({ type }); },
    block: (key) => page.host.querySelector(`[data-ok-block="${key}"]`),
    count: (key) => page.host.querySelector(`[data-ok-block="${key}"] [data-ok-count]`).textContent,
    next: (key) => page.host.querySelector(`[data-ok-next="${key}"]`),
    posts: () => requests.filter((request) => request.method === "POST"),
    choices: () => all("input").filter((input) => input.dataset.formatChoice !== undefined),
    approveButtons: () => named("button", "Aprobar formatos"),
    dialogs: () => all("dialog"),
    content: (key) => page.host.querySelector(`[data-ok-block="${key}"] [data-ok-block-content]`),
    alerts: () => all("[data-ok-dept-error]"),
    // What the frame says of the whole page: here, that the session ended.
    notices: () => page.html.querySelector("#ok-main").children.filter((node) => node.getAttribute?.("role") === "alert"),
    hold() { let release; const promise = new Promise((resolve) => { release = resolve; }); held = { promise }; return (status, body) => release([status, body]); },
    async until(done, what) { for (let i = 0; i < 400 && !done(); i++) await new Promise((resolve) => setTimeout(resolve, 5)); assert.ok(done(), `it has not arrived: ${what}`); },
    settle: () => new Promise((resolve) => setTimeout(resolve, 60)),
    async choose(...numbers) { for (const n of numbers) { const input = view.choices()[n - 1]; input.checked = true; await input.fire("change"); } },
  };
  if (!gate && wait) await view.until(() => view.content(wait)?.querySelectorAll("li").length === rows, `the ${rows} rows of ${wait}`);
  return view;
}
// A POST that waits until the test answers it.
function pending() { let release; const promise = new Promise((resolve) => { release = resolve; }); return { post: () => promise, answer: (status, body) => release([status, body]) }; }
const results = (body) => [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map((item) => ({ execution_id: item.execution_id, status: "approved", review_version: 1 })) }];

test("Estudio in the frame: approving formats, running the built scripts", async (t) => {
  const f = await bff(t, { buildPages: true });
  // The fake page has the hooks of the real one: if the built page loses one, this test must be looked at again.
  const built = await readFile(join(f.dist, "next/estudio/index.html"), "utf8");
  for (const hook of ['data-ok-dept="studio"', "data-ok-dept-filters", "data-ok-dept-scope", ...KEYS.flatMap((key) => [`data-ok-block="${key}"`, `data-ok-next="${key}"`]), "data-ok-block-content", "data-ok-count",
    'data-ok-view="performance"', 'data-ok-view="team"', "data-ok-org-section hidden", 'data-ok-org aria-busy="true"', 'data-ok-view="flow"', 'name="mine"', 'name="project_id"', 'name="kind"', 'name="from"', 'name="to"', 'src="/_frame/v1/pieces.js'])
    assert.ok(built.includes(hook), `the built page no longer brings ${hook}`);

  await t.test("without the capability to approve: the list is painted, with no checkboxes or button, and nothing can be sent", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: false });
    assert.match(page.content("review").textContent, /Formato 1.*Formato 2.*Formato 3.*Propuesta.*Sin candidatura/s);
    assert.deepEqual([page.choices().length, page.approveButtons().length, page.dialogs().length], [0, 0, 0]);
    await page.settle();
    assert.deepEqual(page.posts(), []);
    assert.deepEqual(page.alerts(), []);
  });

  await t.test("with the capability: one checkbox per format with a candidature, and confirming sends a single POST with what was chosen", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: true, post: results });
    // Not for the proposal, not for the format without a candidature.
    assert.deepEqual(page.choices().map((input) => input.getAttribute("aria-label")), ["Seleccionar Formato 1", "Seleccionar Formato 2", "Seleccionar Formato 3"]);
    const [button] = page.approveButtons(), [dialog] = page.dialogs();
    assert.equal(page.approveButtons().length, 1);
    assert.equal(button.disabled, true, "with nothing chosen, the button cannot be pressed");
    await button.fire("click");
    assert.equal(dialog.open, false);
    await page.choose(1, 2);
    assert.equal(button.disabled, false);
    // Cancelling the dialog sends nothing.
    await button.fire("click");
    assert.equal(dialog.open, true);
    assert.match(dialog.textContent, /Formato 1.*Formato 2/s);
    assert.doesNotMatch(dialog.textContent, /Formato 3/);
    const [cancel, confirm] = dialog.querySelectorAll("button");
    assert.deepEqual([cancel.textContent, confirm.textContent], ["Cancelar", "Confirmar aprobación"]);
    await cancel.fire("click");
    assert.equal(dialog.open, false);
    await confirm.fire("click");
    await page.settle();
    assert.deepEqual(page.posts(), [], "cancelling sends nothing, and neither does confirming with the dialog closed");
    // Confirming sends one POST, with the session's CSRF token and exactly the two chosen formats.
    await button.fire("click");
    await confirm.fire("click");
    await page.until(() => /Aprobado · revisión 1/.test(page.content("review").textContent), "the result of the approval");
    await page.settle();
    assert.equal(page.posts().length, 1);
    const [sent] = page.posts();
    assert.equal(sent.path, "/api/sections/studio/format-approvals");
    assert.equal(sent.headers["x-csrf-token"], CSRF);
    assert.equal(sent.headers["content-type"], "application/json");
    assert.equal(sent.credentials, "same-origin");
    assert.deepEqual(Object.keys(sent.body).sort(), ["items", "request_id"]);
    assert.match(sent.body.request_id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.deepEqual(sent.body.items, [approval(1), approval(2)]);
    assert.deepEqual(page.alerts(), []);
  });

  await t.test("at most 20 at once, and each format says what happened to it", async (t) => {
    const many = () => ({ ...studio(), to_review: Array.from({ length: 21 }, (_, i) => ({ what: "format", work_item: { name: `Formato ${i + 1}` }, approval: approval(i + 1) })) });
    const mixed = (body) => [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map((item, i) => i
      ? { execution_id: item.execution_id, status: "failed", error: { code: "author_cannot_approve", status: 403 } } : { execution_id: item.execution_id, status: "approved", review_version: 1 }) }];
    const page = await openStudio(t, f.dist, { approvals: true, lists: many, rows: 21, post: mixed });
    const [button] = page.approveButtons(), [, confirm] = page.dialogs()[0].querySelectorAll("button"), choices = page.choices();
    await page.choose(...Array.from({ length: 20 }, (_, i) => i + 1));
    assert.equal(choices[20].disabled, true, "with 20 chosen, one more cannot be");
    choices[0].checked = false;
    await choices[0].fire("change");
    assert.equal(choices[20].disabled, false);
    await page.choose(21);
    await button.fire("click");
    await confirm.fire("click");
    await page.until(() => /Aprobado · revisión 1/.test(page.content("review").textContent), "the results");
    assert.equal(page.posts()[0].body.items.length, 20);
    assert.match(page.content("review").textContent, /No puedes aprobar un formato de tu autoría\./);
    assert.deepEqual([choices[0].disabled, choices[1].disabled, choices[1].checked], [false, true, false], "only what was not sent can be chosen again");
  });

  await t.test("an answer that does not say what happened is unknown: said so, and never sent again", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: true, post: () => [503, { error: { code: "approval_unavailable" } }] });
    const [button] = page.approveButtons(), [, confirm] = page.dialogs()[0].querySelectorAll("button");
    await page.choose(1, 2);
    await button.fire("click");
    await confirm.fire("click");
    await page.until(() => /Resultado desconocido/.test(page.content("review").textContent), "the unknown result");
    await page.settle();
    assert.equal(page.posts().length, 1);
    assert.deepEqual(page.choices().map((input) => input.disabled), [true, true, false]);
  });

  await t.test("the POST answers 401: the lists are emptied, the notice of the ended session comes out once and nothing else is sent", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: true, post: () => [401, { error: { code: "invalid_token" } }] });
    const [button] = page.approveButtons(), [dialog] = page.dialogs(), [, confirm] = dialog.querySelectorAll("button"), held = page.choices();
    await page.choose(1);
    await button.fire("click");
    // Nothing is waited for: a request the end of the session cuts never answers.
    confirm.fire("click");
    await page.until(() => page.notices().length > 0, "the notice of the ended session");
    await page.settle();
    assert.equal(page.notices().length, 1);
    assert.match(page.notices()[0].textContent, /Tu sesión ha terminado\./);
    assert.equal(page.notices()[0].querySelector("a").getAttribute("href"), "/next/estudio/");
    assert.equal(page.html.querySelectorAll("[data-ok-block]").length, 0, "the columns are gone from the page");
    assert.deepEqual([page.choices().length, page.approveButtons().length, page.dialogs().length], [0, 0, 0]);
    // What was on screen is gone from the page, and pressing it again (a click already on its way) sends nothing.
    assert.deepEqual([button.isConnected, dialog.isConnected, held.some((input) => input.isConnected)], [false, false, false]);
    for (const input of held) { input.checked = true; await input.fire("change"); }
    dialog.open = true;
    button.fire("click");
    confirm.fire("click");
    await page.settle();
    assert.equal(page.posts().length, 1);
    assert.equal(page.notices().length, 1);
  });

  await t.test("a read that arrives late, after the 401, does not paint the checkboxes again", async (t) => {
    const write = pending(), page = await openStudio(t, f.dist, { approvals: true, post: write.post });
    const [button] = page.approveButtons(), [, confirm] = page.dialogs()[0].querySelectorAll("button");
    await page.choose(1);
    await button.fire("click");
    confirm.fire("click");
    await page.until(() => page.posts().length === 1, "the POST of the approval");
    // While the approval is on its way, the person asks for the next page of «En revisión»: a second list read, left waiting.
    const late = page.hold(), next = page.host.querySelector('[data-ok-next="review"]');
    assert.equal(next.hidden, false);
    next.fire("click");
    await page.until(() => page.reads.length === 2, "the second read of the lists");
    assert.equal(page.reads[1], "?cursor_to_review=c2");
    // The 401 arrives first; then the late read answers with formats.
    write.answer(401, { error: { code: "invalid_token" } });
    await page.until(() => page.notices().length > 0, "the notice of the ended session");
    late(200, studio());
    await page.settle();
    assert.equal(page.notices().length, 1);
    assert.deepEqual([page.choices().length, page.approveButtons().length, page.dialogs().length], [0, 0, 0]);
    assert.equal(page.html.querySelectorAll("[data-ok-block]").length, 0, "the columns are not back");
    assert.equal(page.posts().length, 1);
  });

  // No Plane link (oiksys-frame.v1, «What the server says»): the lists read Plane with the person's account.
  await t.test("the read answers 409 plane_link_required: what is missing and how it is fixed, without «Reintentar»; a 503 is still an outage", async (t) => {
    const title = "Falta conectar tu cuenta de Plane", buttons = (page) => page.alerts().flatMap((box) => box.querySelectorAll("button")).length;
    async function answered(status, body) {
      const page = await openStudio(t, f.dist, { approvals: false }), late = page.hold();
      page.host.querySelector('[data-ok-next="review"]').fire("click");
      await page.until(() => page.reads.length === 2, "the second read of the lists");
      late(status, body);
      await page.until(() => page.alerts().length > 0, "the state of the read");
      return page;
    }
    const self = await answered(409, { error: { code: "plane_link_required", connect: "/auth/plane/connect" } });
    assert.equal(self.alerts().length, 1);
    assert.ok(self.alerts()[0].textContent.startsWith(title));
    assert.deepEqual(self.alerts()[0].querySelectorAll("a").map((link) => [link.getAttribute("href"), link.textContent]), [["/auth/plane/connect?next=%2Fnext%2Festudio%2F", "Conectar con Plane"]]);
    assert.equal(buttons(self), 0);
    for (const key of ["todo", "doing", "review", "approved"]) assert.deepEqual([self.content(key).textContent, self.content(key).getAttribute("aria-busy")], ["Necesita tu cuenta de Plane.", "false"], key);
    assert.deepEqual([self.form.hidden, self.scope.hidden, self.host.hidden], [true, true, true]);
    const other = await answered(409, { error: { code: "plane_link_required", connect: "https://evil.example/" } });
    assert.ok(other.alerts()[0].textContent.startsWith(title));
    assert.deepEqual([other.alerts()[0].querySelectorAll("a"), buttons(other)], [[], 0]);
    // «Ver más» that fails keeps what the columns already show, and offers to ask again.
    const down = await answered(503, { error: { code: "request_failed" } });
    assert.deepEqual([down.alerts().length, down.alerts()[0].textContent.includes(title), buttons(down)], [1, false, 1]);
    assert.match(down.alerts()[0].textContent, /^No hemos podido cargar más piezas/);
    assert.equal(down.content("review").querySelectorAll("li").length, 5);
    await down.alerts()[0].querySelector("button").fire("click");
    await down.until(() => down.reads.length === 3, "the retry of «Ver más»");
    assert.equal(down.reads[2], "?cursor_to_review=c2");
  });
  // «Ver N más» and «Ver más» (oiksys-frame.v1): Plane gives a list up to fifty rows a page. A column shows five and
  // keeps the rest of what it has behind one button; the page asks for nothing to show them, and paper prints them
  // all (frame.css). «Ver más» then asks Plane for the next page of the column's list and adds it.
  const piece = (n, extra = {}) => ({ work_item: { id: uuid(n), key: `SUR-${n}`, name: `Pieza ${n}`, href: `/demo/browse/SUR-${n}/` }, ...extra });
  const many = (from, count, extra) => Array.from({ length: count }, (_, i) => piece(from + i, extra?.(from + i)));
  const heldOf = (node) => node.getAttribute("data-ok-held") !== null;
  const rowsOf = (page, key) => page.content(key).querySelectorAll("li");
  const shown = (page, key) => rowsOf(page, key).filter((row) => !heldOf(row)).map((row) => row.querySelector("a").textContent);
  const rests = (page, key) => page.content(key).querySelectorAll("[data-ok-rest]");
  const longLists = (search) => {
    const second = search.includes("cursor_to_review");
    return { schema_version: "nexo-estudio.v1", pending: many(100, 6, () => ({ phase: "briefing" })), performance: many(200, 7), to_review: many(second ? 400 : 300, 24), next_cursor: { to_review: second ? null : "c2" } };
  };

  await t.test("a long column: five in view, «Ver N más» with what is left, and «Ver más» adds the next page", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: false, lists: longLists, rows: 24 });
    const next = page.next("review");
    // The whole page is in the column: the button shows it, it does not ask again.
    assert.equal(rowsOf(page, "review").length, 24);
    assert.deepEqual(shown(page, "review"), [300, 301, 302, 303, 304].map((n) => `Pieza ${n}`));
    assert.deepEqual(rests(page, "review").map((button) => [button.tag, button.getAttribute("type"), button.textContent]), [["button", "button", "Ver 19 más"]]);
    assert.equal(next.hidden, true, "«Ver más» waits while rows are held");
    // The count is of the whole column, held rows included, and a floor while Plane has more pages.
    assert.equal(page.count("review"), "al menos 24");
    // Six rows are shown whole: one row is never left alone behind the button.
    assert.deepEqual([shown(page, "todo").length, rests(page, "todo").length, page.count("todo")], [6, 0, "6"]);
    // The button comes right after the list.
    assert.deepEqual(page.content("review").children.map((node) => node.tag), ["ul", "button"]);
    const [rest] = rests(page, "review");
    await rest.fire("click");
    assert.equal(shown(page, "review").length, 24);
    assert.deepEqual([rests(page, "review").length, rest.isConnected], [0, false]);
    assert.equal(page.reads.length, 1, "showing the rest asks for nothing");
    const sixth = rowsOf(page, "review")[5];
    assert.deepEqual([page.focused(), sixth.getAttribute("tabindex")], [sixth, "-1"], "the focus goes to the first row that appeared");
    assert.equal(next.hidden, false, "with the whole column in view, the next page is offered");
    // The next page is added to the column: nothing is folded again, the focus goes to the first piece that
    // arrived, and with no page left the count is whole and the button leaves.
    await next.fire("click");
    await page.until(() => page.reads.length === 2 && rowsOf(page, "review").length === 48, "the next page of «En revisión»");
    assert.equal(page.reads[1], "?cursor_to_review=c2");
    assert.deepEqual([shown(page, "review").length, rests(page, "review").length, next.hidden, page.count("review")], [48, 0, true, "48"]);
    const arrived = rowsOf(page, "review")[24];
    assert.deepEqual([arrived.querySelector("a").textContent, page.focused(), arrived.getAttribute("tabindex")], ["Pieza 400", arrived, "-1"]);
    // While «En revisión» had more pages, «En curso» could not say a whole number: only what is in view, and why.
    // With the review whole, it is a number again.
    assert.deepEqual([page.count("doing"), page.content("doing").textContent], ["0", "Nada aquí por ahora."]);
    const before = await openStudio(t, f.dist, { approvals: false, lists: longLists, rows: 24 });
    assert.deepEqual([before.count("doing"), before.content("doing").textContent], ["0 a la vista", "Nada aquí por ahora.Hay más en revisión sin cargar: alguna de estas piezas puede estar ya en revisión."]);
    // The other columns did not move, and Paid Media was asked once.
    assert.deepEqual([rowsOf(page, "todo").length, page.paidReads], [6, [""]]);
  });

  // The flow: each piece in its column, in order, with counts that are true and what a card says.
  const flowLists = (search) => {
    const more = search.includes("cursor_pending");
    return { schema_version: "nexo-estudio.v2", performance: [], next_cursor: { pending: more ? null : "p2", to_review: null },
      pending: more ? [piece(5, { phase: "ready_for_design", kind: "design", assignees: [], due_date: null }), piece(6, { phase: "producing", kind: "design", assignees: [], due_date: null })]
        : [piece(1, { phase: "briefing", kind: "video", project: { id: uuid(900), identifier: "SUR" }, assignees: [{ id: uuid(50), display_name: "Ana" }], due_date: "2020-01-15" }),
          piece(2, { phase: "needs_attention", kind: "design", assignees: [], due_date: "2999-01-15" }), piece(3, { phase: "producing", kind: "design", assignees: [], due_date: null })],
      to_review: [piece(3, { what: "proposal", since: "2026-11-10T09:00:00+00:00", reviewers: [{ id: uuid(70), display_name: "Carlos" }] })] };
  };
  const paidWith = (rows, cursor = null) => () => [200, { schema_version: "nexo-paid.v1", ready_to_publish: rows, stats: [], alerts: [], offer_alerts: [], next_cursor: { ready_to_publish: cursor } }];
  const text = (page, key) => rowsOf(page, key).map((row) => row.textContent);

  await t.test("the flow: each piece in its column, with true counts and the delay said in words", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: false, lists: flowLists, rows: 1, paid: paidWith([piece(9, { approved_at: "2026-11-12T10:00:00+00:00", formats: ["1080x1080"] })]) });
    // The columns follow the flow in the document: that is the order of the keyboard and of a narrow screen.
    assert.deepEqual(page.host.children.map((node) => node.getAttribute("data-ok-block")), ["todo", "doing", "review", "approved"]);
    assert.deepEqual([page.reads, page.paidReads], [[""], [""]]);
    assert.deepEqual(text(page, "todo"), ["Pieza 1SUR · Vídeo · BriefingLa lleva: AnaCon retraso: vencía el 15 ene 2020"]);
    assert.deepEqual(text(page, "doing"), ["Pieza 2SUR · Diseño · Necesita atenciónSin asignarEntrega: 15 ene 2999"]);
    // Piece 3 waits for review: it is there once, with what `pending` said of it, and not in progress.
    assert.deepEqual(text(page, "review"), ["Pieza 3SUR · Diseño · PropuestaSin asignar · Revisan: CarlosSin fecha de entrega · En revisión desde el 10 nov 2026"]);
    assert.deepEqual(text(page, "approved"), ["Pieza 9SUR · 1080x1080Aprobada el 12 nov 2026"]);
    // «Late» is words inside a badge, not only a colour; a date that is not late has no badge.
    const badges = (key) => page.content(key).querySelectorAll("span").filter((node) => node.className === "ok-badge is-bad").map((node) => node.textContent);
    assert.deepEqual([badges("todo"), badges("doing")], [["Con retraso: vencía el 15 ene 2020"], []]);
    // Each piece opens in the installation's Plane, in a new tab.
    assert.deepEqual(["href", "target", "rel"].map((name) => page.content("todo").querySelector("a").getAttribute(name)), ["https://plane.example.invalid/demo/browse/SUR-1/", "_blank", "noopener"]);
    // `pending` has more pages: its two columns say «al menos» and both offer «Ver más»; the others are whole.
    assert.deepEqual(["todo", "doing", "review", "approved"].map((key) => [page.count(key), page.next(key).hidden]), [["al menos 1", false], ["al menos 1", false], ["1", true], ["1", true]]);
    assert.equal(page.block("approved").hidden, false);
    // «Ver más» of one of them brings the page of both: the pieces are added, each to its column, and the counts are whole.
    await page.next("doing").fire("click");
    await page.until(() => page.reads.length === 2 && rowsOf(page, "doing").length === 2, "the next page of the pending ones");
    assert.equal(page.reads[1], "?cursor_pending=p2");
    assert.deepEqual([text(page, "todo").length, text(page, "doing").length, text(page, "review").length], [2, 2, 1]);
    assert.deepEqual(["todo", "doing"].map((key) => [page.count(key), page.next(key).hidden]), [["2", true], ["2", true]]);
    assert.deepEqual(page.paidReads, [""], "«Ver más» of Estudio does not ask Paid Media again");
  });

  await t.test("the column of approved ones: only for whoever can read Paid Media; if it fails, the column says so and not the page", async (t) => {
    // The role's row says no: the column leaves the document and Paid Media is not asked.
    const none = await openStudio(t, f.dist, { approvals: false, role: "sin-paid" });
    assert.deepEqual([none.block("approved"), none.paidReads, none.alerts()], [null, [], []]);
    // The matrix says yes but the BFF refuses: the column leaves, the rest stays, and it is not asked again.
    const denied = await openStudio(t, f.dist, { approvals: false, paid: () => [403, { error: { code: "section_forbidden" } }] });
    assert.deepEqual([denied.block("approved"), denied.paidReads.length, denied.alerts(), rowsOf(denied, "review").length], [null, 1, [], 5]);
    await denied.form.fire("submit");
    await denied.until(() => denied.reads.length === 2 && rowsOf(denied, "review").length === 5, "the second read");
    assert.equal(denied.paidReads.length, 1);
    // Paid Media is down: only its column says so.
    const down = await openStudio(t, f.dist, { approvals: false, paid: () => [503, { error: { code: "section_unavailable" } }] });
    assert.deepEqual([down.content("approved").textContent, down.count("approved"), down.alerts(), rowsOf(down, "review").length], ["Esta columna no está disponible ahora.", "", [], 5]);
    // The filters reach both reads; Paid Media's has no kind, and its column says so.
    const filtered = await openStudio(t, f.dist, { approvals: false, paid: paidWith([piece(10)]) });
    assert.equal(filtered.content("approved").textContent.includes("El tipo no filtra esta columna."), false);
    filtered.form.elements.mine.value = "1";
    Object.assign(filtered.form.elements, { kind: { value: "video" }, project_id: { value: uuid(900) } });
    await filtered.form.fire("submit");
    await filtered.until(() => filtered.reads.length === 2 && rowsOf(filtered, "approved").length === 1, "the read with filters");
    assert.deepEqual([filtered.reads[1], filtered.paidReads[1]], [`?project_id=${uuid(900)}&mine=1&kind=video`, `?project_id=${uuid(900)}&mine=1`]);
    assert.match(filtered.content("approved").textContent, /El tipo no filtra esta columna\.$/);
    // Its own «Ver más» asks Paid Media, with its own cursor.
    const paged = await openStudio(t, f.dist, { approvals: false, paid: (search) => paidWith(search ? many(11, 7) : [piece(10)], search ? null : "r2")() });
    assert.deepEqual([paged.count("approved"), paged.next("approved").hidden], ["al menos 1", false]);
    await paged.next("approved").fire("click");
    await paged.until(() => rowsOf(paged, "approved").length === 8, "the next page of the approved ones");
    assert.deepEqual([paged.paidReads, paged.reads.length, paged.count("approved")], [["", "?cursor_ready_to_publish=r2"], 1, "8"]);
    // What the person asked for is in view: the pieces that arrived are not folded behind «Ver N más».
    assert.deepEqual([shown(paged, "approved").length, rests(paged, "approved").length], [8, 0]);
  });

  await t.test("an answer that is not that of Estudio is not painted: the page says it could not load", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: false, lists: () => ({ ...studio(), schema_version: "otra-cosa.v9" }), rows: 0 });
    await page.until(() => page.alerts().length === 1, "the notice of the read");
    assert.match(page.alerts()[0].textContent, /^No hemos podido cargar esta sección/);
    assert.deepEqual(["todo", "doing", "review"].map((key) => [rowsOf(page, key).length, page.content(key).textContent]), Array(3).fill([0, "No hemos podido cargar este bloque."]));
  });

  await t.test("a link opens the page already filtered: ?mias=1 and ?persona=<id>", async (t) => {
    const mine = await openStudio(t, f.dist, { approvals: false, search: "?mias=1" });
    assert.deepEqual([mine.reads, mine.paidReads, mine.form.elements.mine.value], [["?mine=1"], ["?mine=1"], "1"]);
    const lists = () => ({ ...studio(), pending: [piece(1, { phase: "briefing", assignees: [{ id: uuid(50), display_name: "Ana" }] })] });
    const person = await openStudio(t, f.dist, { approvals: false, search: `?persona=${uuid(50)}`, lists });
    assert.deepEqual([person.reads, person.paidReads, person.form.elements.mine.value], [[`?assignee_ids=${uuid(50)}`], [`?assignee_ids=${uuid(50)}`], uuid(50)]);
    // The third choice of «Piezas» names the person once a piece of theirs says who they are.
    assert.deepEqual(person.form.elements.mine.children.map((option) => [option.getAttribute("value"), option.textContent]), [[uuid(50), "Las de Ana"]]);
    // Something that is not an identifier never reaches the read.
    const loose = await openStudio(t, f.dist, { approvals: false, search: "?persona=1%20OR%201" });
    assert.deepEqual([loose.reads, loose.form.elements.mine.children.length], [[""], 0]);
  });

  await t.test("the filters live in the address: applying changes it without a reload, Back returns to the one before and the other view keeps them", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: false, search: `?proyecto=${uuid(900)}&tipo=video&desde=2026-10-01&hasta=2026-10-31` });
    // A shared link opens filtered: the form shows it and the reads carry it (Paid Media has no kind).
    const e = page.form.elements;
    assert.deepEqual([e.project_id.value, e.kind.value, e.from.value, e.to.value, e.mine.value], [uuid(900), "video", "2026-10-01", "2026-10-31", "0"]);
    assert.deepEqual([page.reads, page.paidReads], [[`?project_id=${uuid(900)}&from=2026-10-01&to=2026-10-31&kind=video`], [`?project_id=${uuid(900)}&from=2026-10-01&to=2026-10-31`]]);
    const link = (name) => page.views.querySelector(`[data-ok-view="${name}"]`).getAttribute("href");
    assert.equal(link("performance"), `/next/estudio/?vista=rendimiento&proyecto=${uuid(900)}&tipo=video&desde=2026-10-01&hasta=2026-10-31`);
    // Applying another filter: one more entry in the history, the new reads, no reload.
    Object.assign(e.mine, { value: "1" }); Object.assign(e.kind, { value: "all" }); Object.assign(e.from, { value: "" }); Object.assign(e.to, { value: "" });
    await page.form.fire("submit");
    await page.until(() => page.reads.length === 2, "the read with the new filter");
    assert.deepEqual([page.pushed, page.reads[1], page.reloads], [[`?mias=1&proyecto=${uuid(900)}`], `?project_id=${uuid(900)}&mine=1`, []]);
    assert.equal(link("performance"), `/next/estudio/?vista=rendimiento&mias=1&proyecto=${uuid(900)}`);
    // The same filter again adds nothing to the history.
    await page.form.fire("submit");
    await page.until(() => page.reads.length === 3, "the repeated read");
    assert.equal(page.pushed.length, 1);
    // Back: the address of before, the form as it was and its read; nothing is pushed.
    await page.travel(`?proyecto=${uuid(900)}&tipo=video&desde=2026-10-01&hasta=2026-10-31`);
    await page.until(() => page.reads.length === 4, "the read on going back");
    assert.deepEqual([e.mine.value, e.kind.value, e.from.value, page.reads[3], page.pushed.length], ["0", "video", "2026-10-01", `?project_id=${uuid(900)}&from=2026-10-01&to=2026-10-31&kind=video`, 1]);
    // Back to the other view is another document: the page is read whole.
    await page.travel("?vista=rendimiento");
    assert.deepEqual([page.reloads, page.reads.length], [["?vista=rendimiento"], 4]);
    // What an address cannot carry never reaches a read.
    const loose = await openStudio(t, f.dist, { approvals: false, search: "?proyecto=1%20OR%201&tipo=todo&desde=ayer&hasta=2026-02-31" });
    assert.deepEqual([loose.reads, loose.form.elements.kind.value], [[""], "all"]);
  });

  // The form and Back were heard
  // only once the role matrix had answered, so a filter applied before that was sent by the browser itself.
  await t.test("a filter applied before the page knows its columns stays in it, and an answer that arrives late does not overwrite the last one", async (t) => {
    let open;
    const page = await openStudio(t, f.dist, { approvals: false, gate: new Promise((resolve) => { open = resolve; }) }), e = page.form.elements;
    assert.deepEqual(page.reads, []);
    Object.assign(e.mine, { value: "1" });
    await page.form.fire("submit");
    // The address has it at once; nothing is read until the columns are known, and then only what was last asked.
    assert.deepEqual([page.pushed, page.reads], [["?mias=1"], []]);
    open(); await page.started;
    await page.until(() => page.content("review")?.querySelectorAll("li").length === 5, "the first read");
    assert.deepEqual([page.reads, page.paidReads], [["?mine=1"], ["?mine=1"]]);
    // Two filters in a row, the first one answered last: its answer (no pieces) is dropped.
    const late = page.hold();
    Object.assign(e.project_id, { value: uuid(900) }); await page.form.fire("submit");
    Object.assign(e.project_id, { value: "" }); await page.form.fire("submit");
    await page.until(() => page.reads.length === 3 && page.content("review").querySelectorAll("li").length === 5, "the read of the last filter");
    const shown = page.content("review").textContent;
    late(200, { ...studio(), pending: [], to_review: [] }); await page.settle();
    assert.deepEqual([page.content("review").textContent, page.pushed.at(-1), page.reads.at(-1)], [shown, "?mias=1", "?mine=1"]);
  });

  await t.test("Rendimiento creativo: the second view, with the same read and its own list", async (t) => {
    const page = await openStudio(t, f.dist, { approvals: true, lists: (search) => ({ ...longLists(search), next_cursor: { performance: search.includes("cursor_performance") ? null : "f2" } }), search: "?vista=rendimiento", wait: "performance", rows: 7 });
    // Only its list is on the page: the columns left the document, and so they are not printed either.
    assert.deepEqual(page.host.children.map((node) => [node.getAttribute("data-ok-block"), node.hidden]), [["performance", false]]);
    assert.deepEqual([page.reads, page.paidReads], [[""], []]);
    // The link of the page now leads back to the pieces.
    assert.deepEqual(page.views.children.map((link) => [link.getAttribute("data-ok-view"), link.hidden]), [["performance", true], ["team", false], ["flow", false]]);
    assert.deepEqual([page.choices().length, page.approveButtons().length], [0, 0]);
    // Five rows, «Ver 2 más», and «Siguiente página» replaces the list once they are in view.
    const next = page.next("performance");
    assert.deepEqual([shown(page, "performance").length, rests(page, "performance").map((button) => button.textContent), next.hidden], [5, ["Ver 2 más"], true]);
    await rests(page, "performance")[0].fire("click");
    assert.equal(next.hidden, false);
    await next.fire("click");
    await page.until(() => page.reads.length === 2 && next.hidden, "the next page of the performance");
    assert.equal(page.reads[1], "?cursor_performance=f2");
  });

  await t.test("Mi organización: the third view, with the open pieces of each person of the whole team, whatever the filters say", async (t) => {
    const who = (n, display_name) => ({ id: uuid(n), display_name }), late = { due_date: "2020-01-01" };
    const lists = (search) => (search.includes("cursor_pending") ? { schema_version: "nexo-estudio.v1", pending: [{ work_item: { id: "p4" }, phase: "producing", assignees: [who(50, "Marta")] }], to_review: [], next_cursor: {} }
      : { schema_version: "nexo-estudio.v1", next_cursor: { pending: "p2" }, pending: [{ work_item: { id: "p1" }, phase: "producing", assignees: [who(50, "Marta")], ...late }, { work_item: { id: "p2" }, phase: "briefing", assignees: [who(51, "Luis")] }, { work_item: { id: "p3" }, phase: "briefing", assignees: [], ...late }],
        to_review: [{ what: "format", work_item: { id: "r1" }, reviewers: [who(51, "Luis")] }] });
    const page = await openStudio(t, f.dist, { approvals: true, lists, search: "?vista=equipo&mias=1", wait: null }), rows = () => page.org.querySelectorAll("tr").map((row) => row.children.map((cell) => cell.textContent));
    await page.until(() => rows().length > 1, "the table of the team");
    assert.deepEqual(rows().slice(1), [["Marta", "2", "1", "0"], ["Luis", "1", "0", "1"], ["Sin asignar", "1", "1", "—"]]);
    assert.deepEqual([page.org.hidden, page.form.hidden, page.scope.hidden, page.host.children.length], [false, true, true, 0]);
    // It reads the whole team, page after page, and nothing of Paid Media. A name leads to the pieces of that person.
    assert.deepEqual([page.reads, page.paidReads], [["", "?cursor_pending=p2"], []]);
    assert.deepEqual(page.org.querySelectorAll("a").map((link) => link.getAttribute("href")), [`/next/estudio/?persona=${uuid(50)}`, `/next/estudio/?persona=${uuid(51)}`]);
    assert.deepEqual(page.views.children.map((link) => [link.getAttribute("data-ok-view"), link.hidden]), [["performance", false], ["team", true], ["flow", false]]);
    // The other views do not have the block; without the permission, the page says it and shows no figure.
    assert.equal((await openStudio(t, f.dist, { approvals: true })).org.isConnected, false);
    const denied = await openStudio(t, f.dist, { approvals: true, status: 403, search: "?vista=equipo", wait: null });
    await denied.until(() => denied.alerts().length === 1, "the refusal");
    assert.equal(denied.org.hidden, true);
  });

  await t.test("En revisión folded: approving only takes what the person sees and has marked", async (t) => {
    const formats = () => ({ schema_version: "nexo-estudio.v1", pending: [], performance: [], next_cursor: {},
      to_review: Array.from({ length: 8 }, (_, i) => ({ what: "format", work_item: { name: `Formato ${i + 1}` }, approval: approval(i + 1) })) });
    const page = await openStudio(t, f.dist, { approvals: true, post: results, lists: formats, rows: 8 });
    // The button sits between the list and «Aprobar formatos».
    assert.deepEqual(page.content("review").children.map((node) => node.tag), ["ul", "button", "div", "dialog"]);
    const inView = () => page.choices().filter((input) => { for (let at = input; at; at = at.parent) if (heldOf(at)) return false; return true; });
    assert.deepEqual([page.choices().length, inView().length], [8, 5]);
    // The person checks every box in view and approves: only those five are sent.
    for (const input of inView()) { input.checked = true; await input.fire("change"); }
    const [button] = page.approveButtons(), [dialog] = page.dialogs(), [, confirm] = dialog.querySelectorAll("button");
    await button.fire("click");
    assert.doesNotMatch(dialog.textContent, /Formato [678]/);
    await confirm.fire("click");
    await page.until(() => page.posts().length === 1, "the POST of the approval");
    await page.settle();
    assert.deepEqual(page.posts()[0].body.items, [1, 2, 3, 4, 5].map(approval));
    // Shown, one of the rest can be chosen and approved on its own.
    await rests(page, "review")[0].fire("click");
    assert.equal(inView().length, 8);
    const sixth = page.choices()[5];
    sixth.checked = true; await sixth.fire("change");
    await button.fire("click");
    await confirm.fire("click");
    await page.until(() => page.posts().length === 2, "the second POST");
    assert.deepEqual(page.posts()[1].body.items, [approval(6)]);
  });
});
