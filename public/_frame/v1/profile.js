// OikSys frame v1 · Mi perfil: the frame (page.js) and, in «Mi agente», the person's access to the WhatsApp
// agent: GET /api/whatsapp-binding says whether there is a number to accept or revoke, POST does it. The part is
// omitted when there is nothing to show. Same rules and texts as today's profile (/profile.js).
// And «Lo que puedes ver y hacer»: the person's own permissions and tools, read only (my-permissions, my-tools).
// And «Tu rol»: the role and department the person proposes (GET and PATCH /api/profile, the document of today's
// profile; GET+PUT of the whole document only when the BFF has no PATCH), with what is confirmed and what is pending.
import { session } from "./page.js";
import { activeView, menuReady, previewMenu } from "./shell.js";
import { DEPARTMENT_OPTIONS, PERMISSION_ACTIONS, ROLE_OPTIONS, patchMissing, permissionsView, profileFailure, proposalPatch, roleState, storedOf, whatsappBlock, whatsappFailure, withProposal } from "./profile-model.js";
import { nameAdministrators } from "./admins-model.js";
import { planeLinkOfSession, planeLinkState, planeProjectCount } from "./plane-link.js";
import T from "./es.js";
import { el, phoneRows, tableBox } from "./dom.js";
import { mountPersonalTokens } from "./personal-tokens.js";

if (session && document.querySelector('[data-ok-personal-tokens]')) mountPersonalTokens(document.querySelector('[data-ok-personal-tokens]'), session);

// ── Plane connection and project access ─────────────────────────────────────────────────────────────────────
// Connection and project visibility come from the session. The Administration grants below are a separate read.
// Who administers is read once for the whole page, by whoever needs it first: the three places that name them
// (this state, the permissions and a proposal that waits) share the answer.
let administrators = null;
const askAdministrators = (url, options) => (administrators ??= fetch(url, options)).then((response) => (typeof response.clone === "function" ? response.clone() : response));
const linkHost = session && document.querySelector("[data-ok-profile-plane]"), linkNeed = linkHost && planeLinkOfSession(session);
if (linkNeed) { linkHost.replaceChildren(planeLinkState(linkNeed, askAdministrators)); linkHost.hidden = false; }
if (linkHost && session.plane_connected === true) {
  const projects = planeProjectCount(session), p = T.planeLink;
  const text = projects === null ? p.projectsUnavailable : projects === 0 ? p.noProjects : p.projects(projects);
  linkHost.replaceChildren(el("h2", { class: "ok-h2", text: p.projectsTitle }),
    el("div", { class: "ok-card ok-block" }, el("p", { text }),
      projects === null && el("a", { class: "ok-btn is-sm", href: location.pathname + location.search, text: T.frame.retry })));
  linkHost.hidden = false;
}

// ── What depends on the role ─────────────────────────────────────────────────────────────────────────────────
// The preferences of the applications whose entry is in the menu and the plugins of the role. Who administers also
// has «Ver como»: the menu of another role, with that role's preferences and plugins, while they stay on the page.
const inMenu = (menu, id) => [menu.top, menu.foot, ...menu.areas.map((area) => area.items)].some((items) => items.some((item) => item.id === id));
function showForRole(menu, role) {
  const links = [...document.querySelectorAll("[data-ok-app-prefs]")];
  for (const link of links) link.hidden = !inMenu(menu, link.dataset.okAppPrefs);
  const section = document.querySelector("[data-ok-app-prefs-section]");
  if (section) section.hidden = links.every((link) => link.hidden);
  for (const card of document.querySelectorAll("[data-ok-plugins]")) card.hidden = card.dataset.okPlugins !== role;
}
if (session) {
  const second = document.querySelector("[data-ok-second-factor]");
  if (second) second.hidden = session.login_propio !== true;
  menuReady.then((menu) => {
    showForRole(menu, session.user.role);
    const part = document.querySelector("[data-ok-view-as-section]");
    if (!part || session.user.can_manage_roles !== true) return;
    const choice = part.querySelector("[data-ok-view-as]"), notice = part.querySelector("[data-ok-view-as-notice]");
    // A browser may give back the choice of the last visit: the page always opens with the person's own menu.
    choice.value = "";
    choice.addEventListener("change", async () => {
      const role = choice.value, shown = await previewMenu(role);
      if (!shown || role !== choice.value) return;
      showForRole(shown, role || session.user.role);
      notice.hidden = !role;
      notice.textContent = role ? T.profile.viewAs.notice(choice.selectedOptions[0].textContent) : "";
    });
    part.hidden = false;
  });
}

const API = "/api/whatsapp-binding", t = T.agent.whatsapp, host = session && document.querySelector("[data-ok-whatsapp]");

if (host) {
  const title = () => el("h3", { class: "ok-label", text: t.title });
  const ended = () => { host.hidden = false; host.replaceChildren(title(), el("p", { class: "ok-alert is-warn", role: "alert" }, el("span", { text: T.frame.noSession }), el("a", { class: "ok-btn is-sm", href: location.pathname, text: T.frame.again }))); };
  const status = (text, kind) => el("p", { class: `ok-alert ${kind}`, role: "status", text });
  let run = 0;
  // `said` is what the last write did: it stays on screen after the state is read again, also when nothing else is left.
  async function load(said) {
    const mine = ++run;
    let block = null;
    try {
      const response = await fetch(API, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
      // A read that is no longer the last one paints nothing, not even the end of the session.
      if (mine !== run) return;
      if (response.status === 401) return ended();
      if (response.ok) block = whatsappBlock(await response.json());
    } catch { /* not answering is nothing to show */ }
    if (mine !== run) return;
    if (!block && !said) { host.hidden = true; return host.replaceChildren(); }
    const parts = [title(), said && status(said, "is-good")];
    if (block) {
      const control = el("button", { class: "ok-btn" + (block.action === "opt_in" ? " is-primary" : ""), type: "button", text: block.action === "opt_in" ? t.accept : t.revoke });
      const problem = el("p", { class: "ok-alert is-bad", role: "alert", text: t.failed, hidden: true });
      control.addEventListener("click", async () => {
        // One write at a time: while it is on its way, and after the session ended, the button does nothing.
        if (control.disabled) return;
        control.disabled = true;
        problem.hidden = true;
        let code = 0;
        try {
          const response = await fetch(API, { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000),
            headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf_token }, body: JSON.stringify(block.request) });
          if (response.ok) return load(block.action === "opt_in" ? t.accepted : t.revoked);
          code = response.status;
        } catch { /* no answer: a failure to try again */ }
        if (whatsappFailure(code) === "ended") return ended();
        control.disabled = false;
        problem.hidden = false;
      });
      parts.push(el("p", { text: t.number(block.lastFour) }), block.invite && el("p", { class: "ok-hint", text: t.invite }), problem, el("p", {}, control));
    }
    host.replaceChildren(...parts.filter(Boolean));
    host.hidden = false;
  }
  load();
}

// ── Lo que {marca} guarda de tu perfil ───────────────────────────────────────────────────────────────────────
// The same document as «Tu rol», read once for the two: whoever reads or writes it says here what is stored now.
// Deleting asks first, on the page, and then «Tu rol» starts again without a proposal.
const storedHost = session && document.querySelector("[data-ok-stored]");
function drawStored(profile, { said = "", removed, ended } = {}) {
  if (!storedHost) return;
  const s = T.stored, rows = storedOf(profile), message = said && el("p", { class: "ok-alert is-good", role: "status", tabindex: "-1", text: said });
  storedHost.removeAttribute("aria-busy");
  if (!rows) storedHost.replaceChildren(...[message, el("p", { class: "ok-meta", text: s.nothing })].filter(Boolean));
  else {
    const facts = rows.flatMap(({ id, values }) => [el("dt", { text: s.rows[id] }), el("dd", { text: values.join(", ") || (id === "blocks" ? s.ownOrder : s.none) })]);
    const problem = el("p", { class: "ok-alert is-bad", role: "alert", text: s.failed, hidden: true });
    const remove = el("button", { class: "ok-btn is-sm", type: "button", text: s.remove }), yes = el("button", { class: "ok-btn is-sm is-primary", type: "button", text: s.confirm }), no = el("button", { class: "ok-btn is-sm is-quiet", type: "button", text: s.cancel });
    const asked = el("div", { class: "ok-form", hidden: true }, el("p", { text: s.ask }), el("p", {}, yes, " ", no)), first = el("p", {}, remove);
    const ask = (open) => { asked.hidden = !open; first.hidden = open; problem.hidden = true; (open ? yes : remove).focus(); };
    remove.addEventListener("click", () => ask(true));
    no.addEventListener("click", () => ask(false));
    yes.addEventListener("click", async () => {
      // One write at a time, as everywhere in this page.
      if (yes.disabled) return;
      yes.disabled = true;
      problem.hidden = true;
      let code = 0;
      try {
        const response = await fetch("/api/profile", { method: "DELETE", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "X-CSRF-Token": session.csrf_token } });
        if (response.ok) return removed();
        code = response.status;
      } catch { /* no answer: a failure to try again */ }
      if (profileFailure(code) === "ended") return ended();
      yes.disabled = false;
      problem.hidden = false;
    });
    storedHost.replaceChildren(...[message, el("dl", { class: "ok-facts" }, ...facts), problem, first, asked].filter(Boolean));
  }
  if (message) message.focus();
}

// ── Tu rol ───────────────────────────────────────────────────────────────────────────────────────────────────
const roleHost = session && document.querySelector("[data-ok-role-form]");

if (roleHost) {
  const r = T.role, PROFILE = "/api/profile";
  // Whether the BFF has PATCH /api/profile; a 405 says it has not, and it is not asked again in this page load.
  let patch = true;
  const labelOf = (options, id) => options.find(([key]) => key === id)?.[1] ?? id;
  const ask = (options = {}) => fetch(PROFILE, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000), ...options });
  const ended = () => {
    roleHost.replaceChildren(el("p", { class: "ok-alert is-warn", role: "alert" }, el("span", { text: T.frame.noSession }), el("a", { class: "ok-btn is-sm", href: location.pathname, text: T.frame.again })));
    const stored = document.querySelector("[data-ok-stored-section]");
    if (stored) stored.hidden = true;
  };
  const select = (id, label, options, chosen) => {
    const control = el("select", { id }, el("option", { value: "", text: r.none }), ...options.map(([value, text]) => el("option", { value, text, selected: value === chosen })));
    return { control, field: el("div", { class: "ok-field" }, el("label", { for: id, text: label }), el("span", { class: "ok-select" }, control)) };
  };

  // What is confirmed, what is proposed, and the form to propose. `said` is what the last save did, and `gone`, what
  // the deletion of the stored profile says in its own place.
  function draw(profile, said, gone) {
    drawStored(profile, { said: gone, ended, removed: () => draw(null, "", T.stored.removed) });
    const state = roleState(session.user, profile);
    const standing = state.confirmed
      ? el("p", {}, el("span", { class: "ok-badge is-good", text: r.confirmed }), el("b", { text: " " + labelOf(ROLE_OPTIONS, state.confirmed) }))
      : el("p", {}, el("span", { class: "ok-badge is-warn", text: r.unconfirmed }));
    const proposed = state.pending ? `${r.proposed} ${labelOf(ROLE_OPTIONS, state.role)}. ${state.confirmed ? r.change : r.waits}` : state.confirmed ? null : r.nothing;
    const role = select("ok-role-role", r.role, ROLE_OPTIONS, state.role), department = select("ok-role-department", r.department, DEPARTMENT_OPTIONS, state.department);
    const save = el("button", { class: "ok-btn is-primary", type: "submit", text: r.save });
    const problem = el("p", { class: "ok-alert is-bad", role: "alert", text: r.failed, hidden: true });
    const form = el("form", { class: "ok-form" }, el("div", { class: "ok-form-row" }, role.field, department.field), el("p", { class: "ok-hint", text: session.installed?.plane === false ? T.local.proposal : r.hint }), problem, el("p", {}, save));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      // One save at a time: while it is on its way the button does nothing.
      if (save.disabled) return;
      save.disabled = true;
      problem.hidden = true;
      let code = 0;
      try {
        const chosen = () => ({ role: role.control.value, department: department.control.value }), write = { "Content-Type": "application/json", "X-CSRF-Token": session.csrf_token };
        // PATCH writes the two keys of the proposal and nothing else: what another tab changed in the rest stays.
        if (patch) {
          const patched = await ask({ method: "PATCH", headers: write, body: JSON.stringify(proposalPatch(chosen())) });
          if (patched.ok) return draw((await patched.json()).profile, r.saved);
          code = patched.status;
          // A BFF image without PATCH: the whole document, as before, for the rest of this page load.
          if (patchMissing(code)) patch = false;
        }
        if (!patch) {
          // The document is read again just before it is written: PUT replaces all of it, so the rest goes back as
          // it is now. If it cannot be read, nothing is written (never a save with the rest at its defaults).
          const fresh = await ask();
          code = fresh.status;
          if (fresh.ok) {
            const { profile: current } = await fresh.json();
            const written = await ask({ method: "PUT", headers: write, body: JSON.stringify(withProposal(current ?? null, chosen())) });
            if (written.ok) return draw((await written.json()).profile, r.saved);
            code = written.status;
          }
        }
      } catch { /* no answer: a failure to try again */ }
      if (profileFailure(code) === "ended") return ended();
      save.disabled = false;
      problem.hidden = false;
    });
    const waiting = proposed && el("p", { text: proposed });
    roleHost.replaceChildren(...[said && el("p", { class: "ok-alert is-good", role: "status", text: said }), standing, waiting, form].filter(Boolean));
    roleHost.removeAttribute("aria-busy");
    // A proposal waits for who administers: once it is on the screen, the sentence names them if the BFF knows who.
    if (state.pending) nameAdministrators(waiting, `${r.proposed} ${labelOf(ROLE_OPTIONS, state.role)}. ${state.confirmed ? r.changeNamed : r.waitsNamed}`, T.admins, askAdministrators);
  }
  async function loadRole() {
    let code = 0;
    try {
      const response = await ask();
      if (response.ok) return draw((await response.json()).profile ?? null);
      code = response.status;
    } catch { /* no answer */ }
    if (profileFailure(code) === "ended") return ended();
    // The proposal could not be read: say so, with a way to try again; the form is not shown over an unknown state.
    const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry });
    retry.addEventListener("click", loadRole);
    roleHost.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", { text: r.unread }), retry));
    roleHost.removeAttribute("aria-busy");
    // The same read: what is stored is not known either, and the retry above asks for the two.
    storedHost?.replaceChildren(el("p", { class: "ok-meta", text: T.stored.unread }));
    storedHost?.removeAttribute("aria-busy");
  }
  loadRole();
}

// ── Lo que puedes ver y hacer ────────────────────────────────────────────────────────────────────────────────
// Three reads of the BFF, nothing written. What cannot be read says so, with a way to try again: never «No».
const permissionsHost = session && document.querySelector("[data-ok-permissions]");

if (permissionsHost) {
  const p = T.permissions, section = document.querySelector("[data-ok-permissions-section]");
  // Who gives the permissions, by name when the BFF says who administers; else today's sentence stays.
  nameAdministrators(document.querySelector("[data-ok-permissions-lede]"), p.ledeNamed, T.admins, askAdministrators);
  const get = async (url) => {
    try {
      const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
      return { status: response.status, body: response.ok ? await response.json() : null };
    } catch { return { status: 0, body: null }; }
  };
  const retryButton = () => { const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry }); retry.addEventListener("click", load); return retry; };
  const said = (cell) => (cell.scope === "some" ? p.some(cell.count) : p.scopes[cell.scope]);
  const badge = (cell) => el("span", { class: "ok-badge" + (cell.scope === "all" || cell.scope === "yes" ? " is-good" : cell.scope === "some" ? " is-info" : ""), text: said(cell) });
  const table = (rows) => tableBox({ "aria-labelledby": "ok-permissions-caption" }, phoneRows(el("table", { class: "ok-table", "aria-labelledby": "ok-permissions-caption" },
    el("caption", { id: "ok-permissions-caption", text: p.tableTitle }),
    el("thead", {}, el("tr", {}, el("th", { scope: "col", text: p.app }), ...PERMISSION_ACTIONS.map((action) => el("th", { scope: "col", text: p.actions[action] })))),
    el("tbody", {}, ...rows.map((row) => el("tr", {}, el("th", { scope: "row", text: p.apps[row.id] }), ...row.cells.map((cell) => el("td", {}, badge(cell)))))))));
  // The names behind «N clientes», on demand: one line per action, and how many have no name here.
  const names = (row) => {
    const some = row.cells.filter((cell) => cell.scope === "some" && cell.names);
    if (!some.length) return null;
    return el("details", { class: "ok-more" }, el("summary", { text: p.clientsOf(row.label ?? p.apps[row.id]) }),
      ...some.map((cell) => el("p", {}, el("b", { text: (cell.label ?? p.actions[cell.action]) + ": " }), [...cell.names, ...(cell.unnamed ? [p.unnamed(cell.unnamed)] : [])].join(", "))));
  };
  const toolsPart = (tools) => {
    if (!tools) return [];
    const title = el("h3", { class: "ok-label", text: p.tools.title });
    if (tools.kind === "down") return [title, el("p", { class: "ok-meta", role: "status" }, p.tools.down, " ", retryButton())];
    if (!tools.items.length) return [title, el("p", { class: "ok-meta", text: p.tools.none })];
    return [title, el("ul", { class: "ok-list is-plain" }, ...tools.items.map((tool) => el("li", { class: "ok-item" },
      el("div", {}, el("a", { class: "ok-item-title", href: tool.path, text: tool.title }), tool.description && el("p", { text: tool.description })))))];
  };
  let run = 0;
  async function load() {
    const mine = ++run;
    permissionsHost.setAttribute("aria-busy", "true");
    permissionsHost.replaceChildren(el("span", { class: "ok-skel" }), el("br"), el("span", { class: "ok-skel" }));
    const [permissions, tools, clients] = await Promise.all(["/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/clientes"].map(get));
    if (mine !== run) return;
    const view = permissionsView({ permissions, tools, clients });
    permissionsHost.removeAttribute("aria-busy");
    if (view.kind === "hidden") { section.hidden = true; return permissionsHost.replaceChildren(); }
    if (view.kind === "ended") return permissionsHost.replaceChildren(el("p", { class: "ok-alert is-warn", role: "alert" }, el("span", { text: T.frame.noSession }), el("a", { class: "ok-btn is-sm", href: location.pathname, text: T.frame.again })));
    if (view.kind === "down") return permissionsHost.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("p", { text: p.down }), retryButton()));
    const custom = view.rows.filter(row => row.label).map(row => el("div", {},
      el("h3", { class: "ok-label", text: row.label }),
      ...row.cells.map(cell => el("p", {}, el("b", { text: cell.label + " " }), badge(cell)))));
    permissionsHost.replaceChildren(...[table(view.rows.filter(row => !row.label)), ...custom, view.namesUnread && el("p", { class: "ok-meta", role: "status", text: p.namesUnread }),
      ...view.rows.map(names), ...toolsPart(view.tools)].filter(Boolean));
  }
  load();
}

// ── Mi vista ─────────────────────────────────────────────────────────────────────────────────────────────────
// Only when Views are on: the first GET /api/views/v1/active answered. The editor is asked only then.
const viewsSection = session && document.querySelector("[data-ok-views-section]");
if (viewsSection) activeView().then(({ on, active }) => on && import("./views.js").then((module) => module.mountViews({ section: viewsSection, session, active }))).catch(() => { /* Mi perfil works without it */ });
