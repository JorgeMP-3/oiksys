// OikSys frame v1 · Incidencias: the frame (page.js) and the page itself, built here with the frame's components.
// It reads and writes with the API of the module `issues` (/api/issues/*) exactly as today's page does
// (/incidencias.js): the same calls, fields and answers, with the session of the shell and its CSRF token. Creating
// gives no reading: a person sees an incidence only when it was shared with them; who administers decides who may
// create and who may read. Every text of GitHub and of people goes in as text, never as HTML.
import { session } from "./page.js";
import T from "./es.js";
import { el } from "./dom.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { accessOf, authorIn, blocks, canRead, inbox, nameOf, pagerSteps, project, ref, said, shown, splitBody } from "./issues-model.js";

const host = session && document.querySelector("[data-ok-ix]");

if (host) {
  const t = T.issues, c = t.create, a = t.admin, e = a.editor;
  // Names of the projects of this installation (site.json, "issueProjects"), written by the build in the page.
  const projects = JSON.parse(host.dataset.okProjects ?? "{}");
  const name = (repo) => project(repo, projects), label = (item) => ref(item, projects);
  const when = (at) => new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
  const who = (id) => nameOf(id, admin, team);
  let me = null, admin = null, team = [], selected = null, open = null, painted = "loading", paints = 0, retried = false;
  let requestId = crypto.randomUUID(), offset = 0, filter = "open", listRun = 0, loading = false, listFailed = false, sending = false, over = false;

  async function api(path, data) {
    let response;
    try {
      response = await fetch(`/api/issues/${path}`, { cache: "no-store", credentials: "same-origin",
        ...(data ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf_token }, body: JSON.stringify(data) } : {}) });
    } catch { throw Object.assign(new Error(t.notAnswering), { status: 0 }); }
    let value = {};
    try { value = await response.json(); } catch { /* without a session the proxy may answer without JSON */ }
    if (!response.ok) throw Object.assign(new Error(said(response.status, value, { down: t.notAnswering, failed: t.refused })), { status: response.status });
    return value;
  }

  // ── The parts of the page, made once; what changes is their content ────────────────────────────────────────
  const btn = (text, variant = "") => el("button", { class: `ok-btn is-sm${variant}`, type: "button", text });
  const field = (control, text, select = false) => el("div", { class: "ok-field" }, el("label", { for: control.getAttribute("id"), text }), select ? el("span", { class: "ok-select" }, control) : control);
  const section = (id, title, extra, ...parts) => el("section", { class: "ok-section", "aria-labelledby": id }, el("h2", { class: "ok-h2", id, text: title }, ...(extra ? [el("span", { text: " " }), extra] : [])), ...parts);
  const seg = (labelText, texts, pressed) => {
    const buttons = Object.fromEntries(Object.entries(texts).map(([id, text]) => [id, el("button", { type: "button", "aria-pressed": String(id === pressed), text })]));
    return { buttons, group: el("div", { class: "ok-seg", role: "group", "aria-label": labelText }, ...Object.values(buttons)) };
  };
  const press = (buttons, chosen) => { for (const [id, button] of Object.entries(buttons)) button.setAttribute("aria-pressed", String(id === chosen)); };
  const badge = (state) => el("span", { class: "ok-badge" + (state === "open" ? " is-good" : ""), text: Object.hasOwn(t.states, state) ? t.states[state] : t.states.unavailable });
  const text = (item) => el("div", {}, ...item);

  // What the last action did. Inside an open dialog it is said there, where the person is looking.
  const pageSaid = el("div", { "aria-live": "polite" }), detailSaid = el("div", { "aria-live": "polite" }), editorSaid = el("div", { "aria-live": "polite" });
  const say = (message, bad = false) => (editor.open ? editorSaid : detail.open ? detailSaid : pageSaid)
    .replaceChildren(el("p", { class: `ok-alert ${bad ? "is-bad" : "is-good"}`, role: bad ? "alert" : "status", text: message }));

  // Mis incidencias: what was shared with the person, and the form to send one.
  const tabs = seg(t.sections, t.tabs, "work"), tabBar = el("div", { class: "ok-filters is-bar", hidden: true }, tabs.group);
  const count = el("span", { class: "ok-meta" }), filters = seg(t.filter, t.filters, "open"), filterBar = el("div", { class: "ok-filters", hidden: true }, filters.group);
  const list = el("ul", { class: "ok-list" }), listNote = el("div"), pager = el("div", { class: "ok-filters" });
  const sharedSection = section("ok-ix-shared", t.shared, count, filterBar, list, listNote, pager);
  const repo = el("select", { id: "ok-ix-repo", name: "repo", required: true });
  const title = el("input", { class: "ok-input", id: "ok-ix-title", name: "title", maxlength: "200", required: true, placeholder: c.namePlaceholder });
  const body = el("textarea", { class: "ok-input", id: "ok-ix-body", name: "body", rows: "7", maxlength: "20000", placeholder: c.bodyPlaceholder });
  const send = el("button", { class: "ok-btn is-primary", type: "submit", text: c.send }), result = el("div", { "aria-live": "polite" });
  const form = el("form", { class: "ok-card ok-form" }, el("div", { class: "ok-form-row" }, field(repo, c.project, true)), field(title, c.name), field(body, c.body), result, el("p", {}, send), el("p", { class: "ok-hint", text: c.hint }));
  const createOff = el("p", { class: "ok-hint", text: c.off, hidden: true });
  const workView = el("div", {}, sharedSection, el("section", { class: "ok-section", id: "crear", "aria-labelledby": "ok-ix-create" }, el("h2", { class: "ok-h2", id: "ok-ix-create", text: c.title }), form, createOff));

  // The detail of one incidence.
  const dRef = el("p", { class: "ok-label" }), dTitle = el("h2", { class: "ok-h2", id: "ok-ix-detail-title" }), dMeta = el("p", { class: "ok-meta" }), dBody = el("div", { class: "ok-prose" });
  const dActions = el("div", { class: "ok-dialog-f", hidden: true }), dClose = btn(t.detail.close, " is-quiet");
  const detail = el("dialog", { class: "ok-dialog", "aria-labelledby": "ok-ix-detail-title" }, el("div", { class: "ok-dialog-h" }, text([dRef, dTitle]), dClose), el("div", { class: "ok-dialog-b" }, dMeta, dBody, detailSaid), dActions);

  // Administrar: what waits to be shared, the people and what each may do, and the activity.
  const inboxCount = el("span", { class: "ok-meta" }), inboxList = el("ul", { class: "ok-list is-plain" }), inboxNone = el("p", { class: "ok-meta", text: a.inboxNone });
  const search = el("input", { class: "ok-input", id: "ok-ix-search", type: "search", autocomplete: "off", placeholder: a.searchPlaceholder }), people = el("ul", { class: "ok-list" });
  const person = el("select", { id: "ok-ix-person", name: "person", required: true }), add = el("button", { class: "ok-btn", type: "submit", text: a.addButton });
  const addForm = el("form", { class: "ok-form-row" }, field(person, a.add, true), add);
  const pendingList = el("ul", { class: "ok-list" }), pendingBox = el("div", { hidden: true }, el("h3", { class: "ok-label", text: a.pendingTitle }), el("p", { class: "ok-hint", text: a.pendingHint }), pendingList);
  const requests = el("ul", { class: "ok-prose" }), activity = el("ol", { class: "ok-prose" });
  const adminView = el("div", { hidden: true },
    section("ok-ix-inbox", a.inbox, inboxCount, el("p", { class: "ok-hint", text: a.inboxHint }), inboxList, inboxNone),
    section("ok-ix-people", a.people, null, el("div", { class: "ok-form" }, field(search, a.search), people, addForm, pendingBox)),
    el("details", { class: "ok-more" }, el("summary", { text: a.activity }), requests, activity));

  // What one person may do.
  const eTitle = el("h2", { class: "ok-h2", id: "ok-ix-editor-title" }), eClose = btn(t.detail.close, " is-quiet");
  const eActive = el("input", { type: "checkbox", name: "active" }), eRepos = el("fieldset", { class: "ok-fieldset" }), eSave = el("button", { class: "ok-btn is-primary is-sm", type: "submit", text: e.save });
  const permissions = el("form", { class: "ok-form" }, el("label", { class: "ok-check" }, eActive, el("span", { text: e.active })), eRepos, el("p", {}, eSave));
  const grants = el("ul", { class: "ok-list" }), gRepo = el("select", { id: "ok-ix-grant-repo", name: "repo", required: true });
  const gNumber = el("input", { class: "ok-input", id: "ok-ix-grant-number", name: "number", type: "number", min: "1", step: "1", required: true, inputmode: "numeric" });
  const gPreview = btn(e.preview), gText = el("p", { class: "ok-hint", role: "status" }), gSend = el("button", { class: "ok-btn is-sm", type: "submit", text: e.grant });
  const grantForm = el("form", { class: "ok-form" }, el("div", { class: "ok-form-row" }, field(gRepo, e.project, true), field(gNumber, e.number), gPreview, gSend), gText);
  let boxes = [];
  const editor = el("dialog", { class: "ok-dialog", "aria-labelledby": "ok-ix-editor-title" },
    el("div", { class: "ok-dialog-h" }, text([el("p", { class: "ok-label", text: e.kicker }), eTitle]), eClose),
    el("div", { class: "ok-dialog-b" }, editorSaid, permissions, el("h3", { class: "ok-label", text: e.reads }), grants, grantForm));

  const whoLine = el("p", { class: "ok-hint" });
  const ready = el("div", {}, pageSaid, tabBar, workView, adminView, whoLine, detail, editor);

  // ── The states of the whole page ───────────────────────────────────────────────────────────────────────────
  function close(dialog) {
    if (dialog === detail) { open = null; dBody.replaceChildren(); }
    if (dialog.open) dialog.close();
  }
  // The session ended: it is said, and nothing of the page is left to use (nor is anything asked again).
  function ended() {
    over = true;
    close(detail); close(editor);
    host.replaceChildren(el("div", { class: "ok-alert is-warn", role: "alert" }, el("span", { text: T.frame.noSession }), el("a", { class: "ok-btn is-sm", href: location.pathname, text: T.frame.again })));
    host.removeAttribute("aria-busy");
  }
  // A state already on the screen stays as it is: the refresh every 30 s neither says it again nor takes the focus
  // from «Reintentar». Only a «Reintentar» that fails again answers, once, and the focus stays on its button.
  function paint(kind, message) {
    paints++;
    host.removeAttribute("aria-busy");
    const again = retried;
    retried = false;
    if (kind === painted && !again) return;
    if (kind === "ready") host.replaceChildren(ready);
    else if (kind === "denied") host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: t.denied[0] }), el("p", { text: message || t.denied[1] })));
    else {
      const retry = el("button", { class: "ok-btn is-primary", type: "button", text: T.frame.retry });
      retry.addEventListener("click", () => { retried = true; host.setAttribute("aria-busy", "true"); refresh(); });
      host.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: t.down[0] }), el("p", { text: t.down[1] }), retry));
      if (again) retry.focus();
    }
    painted = kind;
  }
  // No access: the alert says who to ask by name when the BFF knows who administers (they are the ones who give
  // access to Incidencias), and today's sentence otherwise. The names are read before painting, so it is said once.
  async function deny(message) {
    if (painted === "denied") return paint("denied");
    const run = paints, names = await readAdministrators();
    // Something else was painted meanwhile, or the session ended: that stands.
    if (over || run !== paints) return;
    paint("denied", namedSentence(t.deniedNamed, names, T.admins) ?? message);
  }
  // A read that did not work: the session ended, the person has no access, or Incidencias is not answering. The
  // parts stay as they are (also what was typed) and come back when it answers again.
  function fail(error) {
    if (over) return;
    if (error.status === 401) return ended();
    close(detail); close(editor);
    if (error.status === 403) return deny(error.message);
    // Without an HTTP status it is a failure of this page, not of the service: it stays in the console.
    if (error.status === undefined) console.error(error);
    paint("down");
  }
  // One write at a time for each control: while it is on its way the control does nothing. A failure is said and
  // the control serves again; a 401 ends the page.
  async function act(control, work) {
    if (over || control.disabled) return;
    control.disabled = true;
    try { await work(); } catch (error) {
      if (error.status === 401) return ended();
      say(error.message, true);
    }
    control.disabled = false;
  }

  // ── Mis incidencias ────────────────────────────────────────────────────────────────────────────────────────
  function options(select, repos, labels = {}) {
    const previous = select.value;
    select.replaceChildren(...repos.map((value) => el("option", { value, text: labels[value] ?? name(value) })));
    select.value = repos.includes(previous) ? previous : repos[0] ?? "";
  }
  function row(item) {
    const see = btn(t.see);
    see.setAttribute("aria-label", `${t.see}: ${item.title}`);
    see.addEventListener("click", () => show(item));
    return el("li", { class: "ok-item" + (item.state === "open" ? " is-now" : "") }, text([el("p", { class: "ok-meta" }, el("span", { text: label(item) + " " }), badge(item.state)), el("b", { class: "ok-item-title", text: item.title })]), see);
  }
  async function renderList() {
    count.textContent = "";
    filterBar.hidden = me.admin || !me.grants.length;
    pager.replaceChildren();
    // Who administers reads any incidence from «Administrar»: here only the form is left.
    sharedSection.hidden = me.admin;
    if (me.admin) return;
    if (!me.grants.length) {
      list.replaceChildren();
      return listNote.replaceChildren(el("div", { class: "ok-state" }, el("b", { text: t.none[0] }), el("p", { text: t.none[1] })));
    }
    const mine = ++listRun, page = await api(`issues?offset=${offset}`);
    // A list that is no longer the last one asked paints nothing.
    if (mine !== listRun) return;
    const items = shown(page.items, filter);
    // The count says what the active filter shows: in «Abiertas», only the open ones.
    count.textContent = items.length ? String(items.length) : "";
    list.replaceChildren(...items.map(row));
    listNote.replaceChildren(...(items.length ? [] : [el("p", { class: "ok-meta", text: t.noneOpen })]));
    pager.replaceChildren(...pagerSteps(offset, page.nextOffset).map(([which, next]) => {
      const step = btn(t.pager[which], " is-quiet");
      step.addEventListener("click", () => { offset = next; listOrNotice().catch(fail); });
      return step;
    }));
  }
  // GitHub not giving one of the incidences does not bring Incidencias down: the notice goes in the list, the
  // rest stands and the next refresh tries again.
  async function listOrNotice() {
    try { await renderList(); listFailed = false; } catch (error) {
      if (error.status === 401 || error.status === 403) throw error;
      listFailed = true;
      count.textContent = "";
      pager.replaceChildren();
      list.replaceChildren();
      listNote.replaceChildren(el("p", { class: "ok-alert is-warn", role: "status", text: t.listFailed }));
    }
  }
  const block = (one) => (one.type === "code" ? el("pre", {}, el("code", { text: one.text })) : one.items ? el(one.type, {}, ...one.items.map((item) => el("li", { text: item }))) : el(one.type === "h" ? "h4" : "p", { text: one.text }));
  async function show(item) {
    if (over) return;
    open = { repo: item.repo, number: item.number };
    dRef.textContent = label(item);
    dTitle.textContent = t.detail.loading;
    for (const part of [dMeta, dBody, dActions, detailSaid]) part.replaceChildren();
    dActions.hidden = true;
    if (!detail.open) detail.showModal();
    try {
      const value = await api(`issue?repo=${encodeURIComponent(item.repo)}&number=${item.number}`);
      if (open?.repo !== item.repo || open?.number !== item.number) return;
      const parts = splitBody(value.body);
      dTitle.textContent = value.title;
      dMeta.replaceChildren(badge(value.state), ...(value.updatedAt ? [el("span", { text: " " + t.detail.updated(when(value.updatedAt)) })] : []), ...(parts.author ? [el("span", { text: " · " + t.detail.sentBy(parts.author) })] : []));
      dBody.replaceChildren(...(parts.text ? blocks(parts.text).map(block) : [el("p", { text: t.detail.empty })]));
      const target = me.admin ? authorIn(admin, parts) : null;
      if (target && item.share) { dActions.replaceChildren(shareButton(item, target.id)); dActions.hidden = false; }
    } catch (error) {
      if (error.status === 401) return ended();
      close(detail);
      say(error.message, true);
    }
  }

  // Sending: one at a time, with the same request id until it works, so a retry never creates a second incidence.
  // A failure leaves what was typed where it is, with a button to send it again.
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (over || sending) return;
    sending = true;
    send.disabled = true;
    send.textContent = c.sending;
    form.setAttribute("aria-busy", "true");
    result.replaceChildren();
    try {
      const receipt = await api("create", { repo: repo.value, title: title.value, body: body.value, requestId });
      requestId = crypto.randomUUID();
      title.value = "";
      body.value = "";
      result.replaceChildren(el("p", { class: "ok-alert is-good", role: "status", text: c.sent(label(receipt)) }));
      if (me.admin) loadAdmin().catch(fail);
    } catch (error) {
      if (error.status === 401) return ended();
      result.replaceChildren(el("div", { class: "ok-alert is-bad", role: "alert" }, text([el("b", { text: error.message }), el("span", { text: c.kept })]), el("button", { class: "ok-btn is-sm", type: "submit", text: T.frame.retry })));
    } finally {
      sending = false;
      send.disabled = false;
      send.textContent = c.send;
      form.removeAttribute("aria-busy");
    }
  });
  for (const [id, button] of Object.entries(filters.buttons)) button.addEventListener("click", () => { filter = id; press(filters.buttons, id); listOrNotice().catch(fail); });

  // ── Administrar ────────────────────────────────────────────────────────────────────────────────────────────
  const access = (user, past = false) => (accessOf(user) === "create" ? a.access[past ? "created" : "create"](user.createRepos.map(name).join(", ")) : a.access[accessOf(user)]);
  function shareButton(item, id) {
    const button = btn(a.share(who(id)));
    button.addEventListener("click", () => act(button, async () => {
      const user = admin.users.find((one) => one.id === id);
      if (!user) throw new Error(a.gone);
      await api("admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow: true });
      close(detail);
      say(a.shared(label(item), user.label));
      await loadAdmin();
    }));
    return button;
  }
  function renderInbox() {
    const items = inbox(admin);
    inboxCount.textContent = items.length ? String(items.length) : "";
    inboxNone.hidden = items.length > 0;
    inboxList.replaceChildren(...items.map((entry) => {
      const item = { repo: entry.repo, number: entry.number, share: true }, look = btn(a.review, " is-quiet");
      look.addEventListener("click", () => show(item));
      return el("li", { class: "ok-item" }, text([el("b", { class: "ok-item-title", text: who(entry.actor) }), el("p", { text: `${label(entry)} · ${when(entry.at)}` }), el("div", { class: "ok-filters" }, look, shareButton(item, entry.actor))]));
    }));
  }
  function renderPeople() {
    const query = search.value.trim().toLowerCase();
    people.replaceChildren(...admin.users.filter((user) => user.label.toLowerCase().includes(query)).map((user) => {
      const edit = btn(a.permissions);
      edit.setAttribute("aria-label", `${a.permissions}: ${user.label}`);
      edit.addEventListener("click", () => { selected = user.id; editorSaid.replaceChildren(); renderEditor(); if (!editor.open) editor.showModal(); });
      return el("li", { class: "ok-item" }, text([el("b", { class: "ok-item-title", text: user.label }), el("p", { text: `${access(user)} · ${a.sharedCount(user.grants.length)}` })]), edit);
    }));
  }
  function renderEditor() {
    const user = admin.users.find((one) => one.id === selected);
    if (!user) return close(editor);
    eTitle.textContent = user.label;
    eActive.checked = user.active;
    boxes = admin.repositories.map((value) => [value, Object.assign(el("input", { type: "checkbox", value }), { checked: user.createRepos.includes(value) })]);
    eRepos.replaceChildren(el("legend", { text: e.repos }), ...boxes.map(([value, box]) => el("label", { class: "ok-check" }, box, el("span", { text: name(value) }))));
    options(gRepo, admin.repositories);
    grants.replaceChildren(...user.grants.map((grant) => {
      const revoke = btn(e.revoke, " is-quiet");
      revoke.setAttribute("aria-label", e.revokeLabel(label(grant)));
      revoke.addEventListener("click", () => act(revoke, async () => {
        await api("admin/grant", { id: user.id, revision: user.revision, ...grant, allow: false });
        await loadAdmin();
        say(e.revoked);
      }));
      return el("li", { class: "ok-item" }, text([el("b", { class: "ok-item-title", text: label(grant) })]), revoke);
    }), ...(user.grants.length ? [] : [el("li", { class: "ok-item" }, el("p", { text: e.noReads }))]));
    gText.textContent = "";
  }
  // The team, from the directory of the BFF (oiksys.people.v1): who administers Incidencias administers roles.
  async function loadTeam() {
    try {
      const response = await fetch("/api/admin/people", { cache: "no-store", credentials: "same-origin" });
      team = response.ok ? (await response.json()).users.filter((one) => !one.is_guest) : [];
    } catch { team = []; }
  }
  function renderTeamPicker() {
    const known = new Set(admin.users.map((user) => user.id)), chosen = person.value;
    person.replaceChildren(el("option", { value: "", text: team.length ? a.choose : a.teamDown }), ...team.filter((one) => !known.has(one.id)).map((one) => el("option", { value: one.id, text: one.display_name || one.id })));
    person.value = team.some((one) => one.id === chosen && !known.has(one.id)) ? chosen : "";
  }
  function renderPending() {
    pendingBox.hidden = !admin.pending.length;
    pendingList.replaceChildren(...admin.pending.map((one) => {
      const drop = btn(a.drop, " is-quiet");
      drop.addEventListener("click", () => act(drop, async () => { await api("admin/pending", { email: one.email }); await loadAdmin(); }));
      const why = Object.hasOwn(a.reasons, one.motivo) ? a.reasons[one.motivo] : a.unlinked;
      return el("li", { class: "ok-item" }, text([el("b", { class: "ok-item-title", text: one.email }), el("p", { text: `${why} · ${access(one, true)} · ${a.read(one.grants.map(label).join(", "))}` })]), drop);
    }));
  }
  async function loadAdmin() {
    admin = await api("admin");
    if (!team.length) await loadTeam();
    renderInbox(); renderPeople(); renderTeamPicker(); renderPending();
    if (editor.open) renderEditor();
    requests.replaceChildren(...admin.requests.map((one) => el("li", { text: a.request(one.status === "pending", who(one.person), name(one.repo), when(one.created)) })));
    activity.replaceChildren(...admin.activity.map((one) => {
      const did = Object.hasOwn(a.actions, one.action) ? a.actions[one.action](who(one.actor), one.action === "pending.dropped" ? one.target : who(one.target)) : `${one.actor}: ${one.action}`;
      return el("li", { text: `${when(one.at)} · ${did}${one.repo ? ` · ${one.number ? label(one) : name(one.repo)}` : ""}` });
    }));
  }
  function tab(which) {
    press(tabs.buttons, which);
    workView.hidden = which !== "work";
    adminView.hidden = which !== "admin";
  }
  for (const [id, button] of Object.entries(tabs.buttons)) button.addEventListener("click", () => tab(id));
  search.addEventListener("input", renderPeople);
  addForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const id = person.value, found = team.find((one) => one.id === id);
    if (found) act(add, async () => {
      await api("admin/user", { id, label: found.display_name || id, active: false, createRepos: [], revision: 0 });
      person.value = "";
      await loadAdmin();
      selected = id;
      renderEditor();
      if (!editor.open) editor.showModal();
      say(a.added);
    });
  });
  permissions.addEventListener("submit", (event) => {
    event.preventDefault();
    act(eSave, async () => {
      const user = admin.users.find((one) => one.id === selected);
      await api("admin/user", { id: user.id, label: user.label, revision: user.revision, active: eActive.checked, createRepos: boxes.filter(([, box]) => box.checked).map(([value]) => value) });
      await loadAdmin();
      say(e.saved);
    });
  });
  grantForm.addEventListener("submit", (event) => {
    event.preventDefault();
    act(gSend, async () => {
      const user = admin.users.find((one) => one.id === selected);
      await api("admin/grant", { id: user.id, revision: user.revision, repo: gRepo.value, number: Number(gNumber.value), allow: true });
      gNumber.value = "";
      await loadAdmin();
      say(e.granted);
    });
  });
  gPreview.addEventListener("click", async () => {
    if (over) return;
    try {
      const issue = await api(`issue?repo=${encodeURIComponent(gRepo.value)}&number=${Number(gNumber.value)}`);
      gText.textContent = `#${issue.number} · ${issue.title}`;
    } catch (error) {
      if (error.status === 401) return ended();
      gText.textContent = error.message;
    }
  });
  for (const control of [gRepo, gNumber]) control.addEventListener("input", () => { gText.textContent = ""; });
  dClose.addEventListener("click", () => close(detail));
  eClose.addEventListener("click", () => close(editor));
  detail.addEventListener("close", () => { open = null; });

  // ── Reading and refreshing ─────────────────────────────────────────────────────────────────────────────────
  async function refresh(full = true) {
    if (loading || over) return;
    loading = true;
    try {
      const before = JSON.stringify(me?.grants);
      me = await api("me");
      options(repo, me.createRepos, projects);
      form.hidden = !me.createRepos.length;
      createOff.hidden = Boolean(me.createRepos.length);
      tabBar.hidden = !me.admin;
      whoLine.textContent = me.admin ? t.who.admin : t.who.person(me.label ?? t.who.account);
      if (full || listFailed || before !== JSON.stringify(me.grants)) { offset = 0; await listOrNotice(); }
      if (me.admin && full) await loadAdmin();
      // A reading taken away while the person looks at it closes.
      if (open && !canRead(me, open)) close(detail);
      paint("ready");
    } catch (error) { await fail(error); } finally { loading = false; }
  }
  // Links from other pages: #ver=<owner>/<repo>/<number> opens one, #admin and #crear go to their part.
  function follow() {
    if (painted !== "ready") return;
    const link = /^#ver=([\w.-]+\/[\w.-]+)\/([1-9][0-9]*)$/.exec(location.hash);
    if (link) show({ repo: link[1], number: Number(link[2]) });
    if (location.hash === "#admin" && me.admin) tab("admin");
    if (location.hash === "#crear" && !form.hidden) { tab("work"); title.focus(); }
    if (link || ["#admin", "#crear"].includes(location.hash)) history.replaceState(null, "", location.pathname);
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(false); });
  setInterval(() => { if (!document.hidden) refresh(false); }, 30_000);
  addEventListener("hashchange", follow);
  refresh().then(follow);
}
