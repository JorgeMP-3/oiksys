// OikSys frame v1 · Mi perfil → Mi vista (oiksys-views.v1, oiksys → contratos/oiksys-views-v1.md; D2 of #946):
// which view applies and why, the person's views and the shared ones, and an editor to create and change them.
// Every write sends the CSRF token, and a change the revision it read; one write at a time. After a write the list
// and the menu (shell.js) show the result without a reload. Names and descriptions are typed by people: text only.
// The defaults per role and installation (PUT /defaults) belong to Administración, not here.
import T from "./es.js";
import { el } from "./dom.js";
import { applyView } from "./shell.js";
import { bodyOf, draftOf, editorRows, move, toggle, writeOutcome } from "./views-model.js";

const API = "/api/views/v1", v = T.views, e = v.editor, i = T.inicio;
// The frame's names of entries and blocks, where they differ from the catalogue's.
const BLOCK_TITLES = { "work.today": i.work.title, "plane.notifications": i.notifications.title, "work.notices": i.notices.title, "quick.access": i.quick.title, "org.work": i.org.title, "ads.clients": i.clients, "reception.inbox": i.inbox.title };
// The Inicio of a written page is one list, without blocks nor shortcuts: those of a view are kept as they are, unsaid.
const written = document.body?.classList?.contains?.("ok-work") === true;
const titled = (items, names) => (items ?? []).map((item) => ({ id: item.id, title: names[item.id] ?? item.title ?? item.id }));
const sr = (text) => el("span", { class: "ok-sr", text });

/** @param {{ section: Element, session: object, active: object }} o  active: the first answer of GET /active */
export function mountViews({ section, session, active }) {
  const host = section.querySelector("[data-ok-views]");
  section.hidden = false;
  const state = { active, list: null, entries: [], blocks: [] };
  // `said`: what the last action did (or why it failed); `asking`: the view whose deletion waits for a yes;
  // `editor`: the form open, with what the person typed, a problem to say and the current view after a 409.
  let said = null, asking = null, editor = null, busy = false, over = false;
  // Every action redraws the list, which drops the focus: `then` says where it goes when the list is drawn again,
  // so a person on the keyboard goes on from where they were instead of from the top of the page.
  let then = null;
  const land = () => { const node = then?.(); then = null; node?.focus(); };
  // The button `name` (data-ok-view-act) of the view `id` in the list as drawn now.
  const act$ = (id, name) => [...host.querySelectorAll("[data-ok-view]")].find((li) => li.dataset.okView === id)?.querySelector(`[data-ok-view-act="${name}"]`);

  const get = (path) => fetch(API + path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) })
    .then(async (response) => ({ status: response.status, body: await response.json().catch(() => null) }), () => ({ status: 0, body: null }));
  const send = (method, path, body) => fetch(API + path, { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf_token }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
    .then(async (response) => ({ status: response.status, body: await response.json().catch(() => null) }), () => ({ status: 0, body: null }));

  // Only a 401 ends the session: the frame's notice, and nothing left to use.
  // `focus`: it ended on something the person did, so the way back in takes the focus.
  function ended(focus = false) {
    over = true;
    host.replaceChildren(el("p", { class: "ok-alert is-warn", role: "alert" }, el("span", { text: T.frame.noSession }), el("a", { class: "ok-btn is-sm", href: location.pathname, text: T.frame.again })));
    then = null;
    if (focus) host.querySelector("a")?.focus();
  }

  async function load() {
    host.setAttribute("aria-busy", "true");
    const [list, catalogue, now] = await Promise.all([get(""), state.list ? null : get("/catalogue"), get("/active")]);
    host.setAttribute("aria-busy", "false");
    if ([list, catalogue, now].some((answer) => answer?.status === 401)) return ended(then !== null);
    if (list.status !== 200 || (catalogue && catalogue.status !== 200)) {
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry });
      retry.addEventListener("click", () => { then = () => host.querySelector('[data-ok-view-act="create"]'); load(); });
      host.replaceChildren(el("div", { class: "ok-state" }, el("p", { text: v.down }), retry));
      if (then) { then = null; retry.focus(); }
      return;
    }
    state.list = list.body;
    if (catalogue) Object.assign(state, { entries: catalogue.body.entries ?? [], blocks: titled(catalogue.body.blocks, BLOCK_TITLES) });
    if (now.status === 200) { state.active = now.body; applyView(now.body); }
    draw();
  }

  // While a write is on its way every control is locked, also those a redraw creates (draw() locks again), and
  // nothing opens, closes or changes the editor: its answer belongs to the form that sent it.
  const lock = () => { for (const node of host.querySelectorAll("button, input, textarea, select")) node.disabled = true; };
  // Every write: one at a time; a click while one is on its way sends nothing.
  async function write(method, path, body) {
    if (busy || over) return null;
    busy = true;
    lock();
    const answer = await send(method, path, body);
    busy = false;
    const outcome = writeOutcome(answer.status, answer.body?.error?.code);
    if (outcome === "ended") { ended(true); return null; }
    return { outcome, body: answer.body };
  }
  // What a write of the list did: said above the list, which is read again (and the menu with it).
  async function act(method, path, body, done) {
    const result = await write(method, path, body);
    if (!result) return;
    said = result.outcome === "ok" ? { text: done, good: true } : { text: v.errors[result.outcome] };
    asking = null;
    then = () => host.querySelector("[data-ok-views-said]");
    if (result.outcome === "ok" && method === "DELETE" && editor?.draft.id === path.slice(1)) editor = null;
    await load();
  }

  const button = (text, name, onClick, { primary = false, attrs = {} } = {}) => {
    const b = el("button", { class: `ok-btn is-sm${primary ? " is-primary" : ""}`, type: "button", ...attrs }, text, name && sr(`: ${name}`));
    b.addEventListener("click", onClick);
    return b;
  };
  function item(view, own) {
    const using = state.list.active?.view_id === view.id;
    const actions = asking === view.id
      ? [el("p", { role: "status", text: v.removeAsk(view.name) }), button(v.confirmRemove, view.name, () => act("DELETE", `/${view.id}`, undefined, v.said.removed), { primary: true, attrs: { "data-ok-view-act": "confirm" } }),
        button(v.cancel, view.name, () => { if (busy) return; asking = null; then = () => act$(view.id, "remove"); draw(); })]
      : [!using && button(v.use, view.name, () => act("PUT", "/active", { view_id: view.id }, v.said.used)),
        button(v.copy, view.name, () => act("POST", `/${view.id}/copy`, undefined, v.said.copied)),
        own && button(v.edit, view.name, () => open(view), { attrs: { "data-ok-view-act": "edit" } }),
        own && button(v.remove, view.name, () => { if (busy) return; asking = view.id; said = null; then = () => act$(view.id, "confirm"); draw(); }, { attrs: { "data-ok-view-act": "remove" } })];
    const badges = [using && el("span", { class: "ok-badge is-good", text: v.inUse }), view.shared && el("span", { class: "ok-badge", text: v.isShared })].filter(Boolean);
    return el("li", { class: "ok-item", "data-ok-view": view.id }, el("div", {}, el("span", { class: "ok-item-title", text: view.name }),
      badges.length > 0 && el("p", {}, ...badges.flatMap((badge, n) => (n ? [" ", badge] : [badge]))),
      view.description && el("p", { text: view.description }),
      !own && el("p", { class: "ok-meta", text: view.author ? v.by(view.author.name) : v.noAuthor })),
    el("div", { class: "ok-app-actions" }, ...actions.filter(Boolean)));
  }

  function draw() {
    if (over) return;
    const { own = [], shared = [] } = state.list, source = state.active?.source ?? "builtin";
    const name = source === "builtin" ? v.builtinName : state.active?.view?.name || v.builtinName;
    const applies = el("p", {}, `${v.applies}: `, el("b", { text: name }), `. ${v.sources[source] ?? ""}`);
    const reset = source === "chosen" && el("p", {}, button(v.reset, null, () => act("PUT", "/active", { view_id: null }, v.said.reset)));
    const group = (title, id, views, mine, none) => [el("h3", { class: "ok-label", id, text: title }),
      views.length ? el("ul", { class: "ok-list", "aria-labelledby": id }, ...views.map((view) => item(view, mine))) : el("p", { class: "ok-meta", text: none })];
    const create = !editor && el("p", {}, button(v.create, null, () => open(null), { primary: true, attrs: { "data-ok-view-act": "create" } }));
    host.replaceChildren(...[said && el("p", { class: `ok-alert ${said.good ? "is-good" : "is-bad"}`, role: said.good ? "status" : "alert", tabindex: "-1", "data-ok-views-said": "", text: said.text }),
      el("div", { class: "ok-card ok-block" }, applies, reset), ...group(v.own, "ok-views-own", own, true, v.noneOwn), ...group(v.shared, "ok-views-shared", shared, false, v.noneShared),
      create, editor && form()].filter(Boolean));
    if (busy) lock();
    land();
  }

  // ── The editor ─────────────────────────────────────────────────────────────────────────────────────────
  function open(view) {
    if (busy || over) return;
    editor = { draft: draftOf(view, state), problem: null, conflict: null };
    said = null;
    draw();
    host.querySelector("#ok-view-name")?.focus();
  }
  // After a move or a check the form is drawn again from the draft: focus goes back to the control just used.
  function redraw(focus) {
    draw();
    [...host.querySelectorAll("[data-ok-view-control]")].find((node) => node.dataset.okViewControl === focus)?.focus();
  }
  function choices(key, items, title, hint) {
    const d = editor.draft, id = `ok-view-${key}`;
    const rows = editorRows(d[key], items).map((row, n) => {
      const box = el("input", { type: "checkbox", id: `${id}-${n}`, checked: row.on, disabled: row.fixed, "data-ok-view-control": `${key}:${row.id}:check` });
      box.checked = row.on;
      box.addEventListener("change", () => { if (busy) return; d[key] = toggle(d[key], row.id, box.checked); redraw(`${key}:${row.id}:check`); });
      const step = (text, dir, can) => {
        const b = el("button", { class: "ok-btn is-sm is-quiet", type: "button", "aria-disabled": can ? null : "true", "data-ok-view-control": `${key}:${row.id}:${dir}` }, text, sr(`: ${row.title}`));
        b.addEventListener("click", () => { if (!can || busy) return; d[key] = move(d[key], row.id, dir === "up" ? -1 : 1); redraw(`${key}:${row.id}:${dir}`); });
        return b;
      };
      return el("li", { class: "ok-form-row" }, // The first entries of the menu are the shortcuts of Inicio, while the view shows that block: said under the
        // name, inside its label, so the row keeps its width on a phone.
        el("label", { class: "ok-check", for: box.id }, box, el("span", {}, row.title, !written && key === "menu" && row.quick && d.inicio.includes("quick.access") && el("span", { class: "ok-hint", text: e.quick }))),
        row.fixed && el("span", { class: "ok-hint", text: e.fixed }),
        row.on && !row.fixed && step(e.up, "up", row.up), row.on && !row.fixed && step(e.down, "down", row.down));
    });
    return el("div", { class: "ok-field", role: "group", "aria-labelledby": id }, el("p", { class: "ok-field-label", id, text: title }), el("p", { class: "ok-hint", text: hint }), el("ol", { class: "ok-list" }, ...rows));
  }
  function form() {
    const d = editor.draft;
    const name = el("input", { class: "ok-input", id: "ok-view-name", maxlength: "60", autocomplete: "off", required: true, "aria-invalid": editor.problem === v.errors.noName ? "true" : null });
    name.value = d.name;
    name.addEventListener("input", () => { d.name = name.value; });
    const description = el("textarea", { class: "ok-input", id: "ok-view-description", maxlength: "280", rows: "2" });
    description.value = d.description;
    description.addEventListener("input", () => { d.description = description.value; });
    const shared = el("input", { type: "checkbox", id: "ok-view-shared", checked: d.shared });
    shared.checked = d.shared;
    shared.addEventListener("change", () => { d.shared = shared.checked; });
    const current = editor.conflict;
    const conflict = current && el("div", { class: "ok-alert is-warn", role: "alert", tabindex: "-1" }, el("div", {}, el("b", { text: v.conflict.title }), el("p", { text: v.conflict.text }),
      el("p", {}, el("b", { text: current.name }), current.description ? ` · ${current.description}` : ""),
      el("p", { class: "ok-meta", text: v.conflict.menu(current.menu.map((id) => state.entries.find((entry) => entry.id === id)?.title ?? id)) }),
      written ? null : el("p", { class: "ok-meta", text: v.conflict.inicio(current.inicio.map((id) => state.blocks.find((block) => block.id === id)?.title ?? id)) }),
      el("p", {}, button(v.conflict.reapply, null, () => { d.revision = current.revision; editor.conflict = null; save(); }, { primary: true }))));
    const cancel = button(e.cancel, null, () => {
      if (busy) return;
      const id = editor.draft.id;
      editor = null;
      then = () => (id && act$(id, "edit")) || host.querySelector('[data-ok-view-act="create"]');
      draw();
    });
    const node = el("form", { class: "ok-card ok-form", "aria-labelledby": "ok-view-editor", novalidate: true },
      el("h3", { class: "ok-h2", id: "ok-view-editor", text: d.id ? e.edit : e.new }),
      el("div", { class: "ok-field" }, el("label", { for: name.id, text: e.name }), name),
      el("div", { class: "ok-field" }, el("label", { for: description.id, text: e.description }), description),
      el("label", { class: "ok-check", for: shared.id }, shared, el("span", { text: e.shared })),
      choices("menu", state.entries, e.menu, e.menuHint),
      written ? null : choices("inicio", state.blocks, e.inicio, e.inicioHint),
      editor.problem && el("p", { class: "ok-alert is-bad", role: "alert", tabindex: "-1", "data-ok-view-problem": "", text: editor.problem }), conflict,
      el("div", { class: "ok-app-actions" }, el("button", { class: "ok-btn is-primary", type: "submit", text: e.save }), cancel));
    node.addEventListener("submit", (event) => { event.preventDefault(); save(); });
    return node;
  }
  async function save() {
    if (busy || over || !editor) return;
    const mine = editor, d = mine.draft;
    if (!d.name.trim()) { editor.problem = v.errors.noName; draw(); return host.querySelector("#ok-view-name")?.focus(); }
    const result = await write(d.id ? "PUT" : "POST", d.id ? `/${d.id}` : "", bodyOf(d));
    if (!result || editor !== mine) return;
    if (result.outcome === "ok") { said = { text: d.id ? v.said.saved : v.said.created, good: true }; editor = null; then = () => host.querySelector("[data-ok-views-said]"); return load(); }
    // Nothing typed is lost: the form comes back with the draft and says what happened.
    Object.assign(editor, result.outcome === "conflict" && result.body?.view ? { conflict: result.body.view, problem: null } : { conflict: null, problem: v.errors[result.outcome] });
    // The focus goes to what happened: the problem, or the view as it is now with the way to keep one's own.
    then = () => host.querySelector("[data-ok-view-problem]") ?? host.querySelector("form")?.querySelector(".ok-alert");
    draw();
  }

  return load();
}
