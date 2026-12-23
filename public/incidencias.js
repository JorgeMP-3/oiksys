// Incidencias inside {MARCA}. It reads and writes with the API of the module `issues` (/api/issues/*), with the session
// of the shell (the proxy passes it the identity; #280) and its permissions: creating does not give reading, and each
// issue is seen only if it was shared with you. The person is their {MARCA} id; what the administrator sees is their
// name. All the text from GitHub and from people is painted with textContent, never as HTML.
const $ = (selector, root = document) => root.querySelector(selector);
const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
// Names of the projects of this installation (site.json, "issueProjects"), written by the build in the page.
const REPOS = JSON.parse($("[data-ix]")?.dataset.projects ?? "{}");
const project = repo => REPOS[repo] ?? String(repo ?? "").split("/")[1] ?? "";
const ref = item => `${project(item.repo)} #${item.number}`;
const STATES = { open: "Abierta", closed: "Cerrada", moved: "Movida", unavailable: "No disponible" };
const when = at => new Intl.DateTimeFormat("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(at));
const ACTIONS = {
  "issue.grant": a => `${who(a.actor)} dio lectura a ${who(a.target)}`, "issue.revoke": a => `${who(a.actor)} quitó la lectura a ${who(a.target)}`,
  "user.permissions": a => `${who(a.actor)} cambió los permisos de ${who(a.target)}`, "pending.dropped": a => `${who(a.actor)} quitó de pendientes a ${a.target}`,
  "issue.create.requested": a => `${who(a.actor)} empezó a enviar una incidencia`, "issue.created": a => `${who(a.actor)} creó una incidencia`,
};
// The foot left by the module: «Creada desde … por <nombre> · <id>.». Those from before the change ended in «por
// <correo>.».
const FOOTER = /\n*---\nCreada desde \S+ por (.+?)(?: · ([0-9a-f]{8}-[0-9a-f-]{27}))?\.\s*$/;

const root = $("[data-ix]"), status = $("[data-ix-status]"), detail = $("[data-ix-detail]"), editor = $("[data-ix-editor]");
let me = null, admin = null, selected = null, csrf = "", team = [], requestId = crypto.randomUUID(), offset = 0, filter = "open", page = null, open = null, loading = false, listFailed = false;

function toast(text, error = false) {
  const box = $(".nx-toasts"), item = el("p", text, "nx-toast" + (error ? " is-error" : ""));
  item.setAttribute("role", error ? "alert" : "status");
  box?.append(item);
  setTimeout(() => item.remove(), 6000);
}
// Issues answers with sentences. A code («unavailable») or an answer with no message comes from the proxy with the
// service down: it is never shown as it is.
const DOWN = "Incidencias no responde ahora. Vuelve a intentarlo en unos minutos.";
async function api(path, data) {
  let response;
  try {
    response = await fetch(`/api/issues/${path}`, { cache: "no-store", credentials: "same-origin",
      ...(data ? { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(data) } : {}) });
  } catch { throw Object.assign(new Error(DOWN), { status: 0 }); }
  let value = {};
  try { value = await response.json(); } catch { /* With no session, the proxy may answer without JSON. */ }
  if (!response.ok) {
    const said = typeof value.error === "string" && /\s/.test(value.error.trim()) ? value.error : null;
    throw Object.assign(new Error(said ?? (response.status >= 500 ? DOWN : "No se pudo completar la operación.")), { status: response.status });
  }
  return value;
}
function state(name, text = "") {
  root.dataset.state = name;
  root.removeAttribute("aria-busy");
  status.textContent = text;
  status.hidden = !text;
  $("[data-ix-connect]").hidden = name !== "connect";
  $("[data-ix-denied]").hidden = name !== "denied";
  $("[data-ix-down]").hidden = name !== "down";
  $("[data-ix-ready]").hidden = name !== "ready";
  $("[data-ix-new]").hidden = !(name === "ready" && me?.createRepos.length && !me.admin);
}
function options(select, repos, labels = {}) {
  const previous = select.value;
  select.replaceChildren(...repos.map(repo => Object.assign(el("option", labels[repo] ?? project(repo)), { value: repo })));
  if (repos.includes(previous)) select.value = previous;
}
function pressed(group, value, attribute) {
  for (const button of group.querySelectorAll("button")) button.setAttribute("aria-pressed", String(button.getAttribute(attribute) === value));
}

// Name of a person by their id (or the address that was left in the record from before the change).
function who(id) { return admin?.users.find(user => user.id === id)?.label ?? team.find(p => p.id === id)?.display_name ?? id; }

// --- Detalle: Markdown sencillo convertido a nodos, sin HTML ---------------------------------------
function blocks(text) {
  const out = [], lines = text.replace(/\r\n?/g, "\n").split("\n");
  for (let i = 0; i < lines.length;) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const code = [];
      for (i++; i < lines.length && !/^```/.test(lines[i]); i++) code.push(lines[i]);
      i++; const pre = el("pre"); pre.append(el("code", code.join("\n"))); out.push(pre); continue;
    }
    if (!line.trim()) { i++; continue; }
    const list = /^\s*([-*]|\d+\.)\s+/.exec(line);
    if (list) {
      const ordered = /\d/.test(list[1]), node = el(ordered ? "ol" : "ul");
      for (; i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i]); i++) node.append(el("li", lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "")));
      out.push(node); continue;
    }
    if (/^#{1,6}\s/.test(line)) { out.push(el("h3", line.replace(/^#+\s*/, ""))); i++; continue; }
    const paragraph = [];
    for (; i < lines.length && lines[i].trim() && !/^(```|#{1,6}\s|\s*([-*]|\d+\.)\s)/.test(lines[i]); i++) paragraph.push(lines[i]);
    out.push(el("p", paragraph.join("\n")));
  }
  return out;
}
async function show(item) {
  open = { repo: item.repo, number: item.number };
  $("[data-ix-detail-ref]").textContent = ref(item);
  $("[data-ix-detail-title]").textContent = "Cargando…";
  $("[data-ix-detail-meta]").textContent = "";
  $("[data-ix-detail-body]").replaceChildren();
  $("[data-ix-detail-actions]").replaceChildren();
  if (!detail.open) detail.showModal();
  try {
    const value = await api(`issue?repo=${encodeURIComponent(item.repo)}&number=${item.number}`);
    if (open?.repo !== item.repo || open?.number !== item.number) return;
    const footer = FOOTER.exec(value.body), author = footer?.[1], authorId = footer?.[2], body = value.body.replace(FOOTER, "").trim();
    $("[data-ix-detail-title]").textContent = value.title;
    const meta = $("[data-ix-detail-meta]");
    meta.replaceChildren(el("span", STATES[value.state], "nx-issue-state" + (value.state === "open" ? " is-open" : "")));
    if (value.updatedAt) meta.append(` Actualizada el ${when(value.updatedAt)}`);
    if (author) meta.append(` · Enviada desde {MARCA} por ${author}`);
    $("[data-ix-detail-body]").replaceChildren(...(body ? blocks(body) : [el("p", "Sin descripción.", "ix-note")]));
    const target = me.admin && author ? admin?.users.find(user => user.id === (authorId ?? author)) ?? admin?.users.find(user => user.label === author) : null;
    if (target && item.share) $("[data-ix-detail-actions]").append(shareButton(item, target.id));
  } catch (error) { close(detail); toast(error.message, true); }
}
function close(dialog) {
  if (dialog === detail) { open = null; $("[data-ix-detail-body]").replaceChildren(); }
  if (dialog.open) dialog.close();
}

// --- Mis incidencias -------------------------------------------------------------------------------
async function renderList() {
  const list = $("[data-ix-list]"), pager = $("[data-ix-pager]");
  $("[data-ix-count]").textContent = "";
  $("[data-ix-filter]").hidden = me.admin || !me.grants.length;
  pager.replaceChildren();
  // The administrator reads any of them from «Administrar»: here they only have the form.
  $(".ix-list").hidden = me.admin;
  if (me.admin) return;
  if (!me.grants.length) {
    list.replaceChildren(el("li", "Todavía no te han compartido ninguna. Las que envíes aparecerán aquí cuando el administrador te las comparta.", "nx-notice-none"));
    return;
  }
  page = await api(`issues?offset=${offset}`);
  const items = page.items.filter(item => filter === "all" || item.state === "open");
  // The counter says what the active filter shows: in «Abiertas», only the open ones.
  $("[data-ix-count]").textContent = String(items.length || "");
  list.replaceChildren(...items.map(item => {
    const li = el("li"), row = el("button", undefined, "nx-issue"), text = el("span", undefined, "nx-issue-text");
    row.type = "button";
    text.append(el("small", ref(item)), el("b", item.title));
    row.append(text, el("span", STATES[item.state] ?? STATES.unavailable, "nx-issue-state" + (item.state === "open" ? " is-open" : "")));
    row.addEventListener("click", () => show(item));
    li.append(row); return li;
  }));
  if (!items.length) list.append(el("li", "No tienes incidencias abiertas en esta página. Mira «Todas».", "nx-notice-none"));
  for (const [label, next] of [["Anteriores", offset > 0 ? Math.max(0, offset - 20) : null], ["Siguientes", page.nextOffset]]) {
    if (next === null) continue;
    const button = el("button", label, "ox-btn is-ghost is-sm"); button.type = "button";
    button.addEventListener("click", async () => { offset = next; await listOrNotice(); });
    pager.append(button);
  }
}
// That GitHub does not return one of your issues does not bring Incidencias down: the notice goes in the list, the rest
// stands and the next refresh tries again.
async function listOrNotice() {
  try { await renderList(); listFailed = false; }
  catch (error) {
    if (error.status === 401 || error.status === 403) throw error;
    listFailed = true;
    $("[data-ix-count]").textContent = "";
    $("[data-ix-pager]").replaceChildren();
    $("[data-ix-list]").replaceChildren(el("li", "No se ha podido cargar la lista ahora. Se vuelve a intentar sola en unos segundos.", "nx-notice-none"));
  }
}

// --- Administrar -----------------------------------------------------------------------------------
function shareButton(item, id) {
  const button = el("button", `Compartir con ${who(id)}`, "ox-btn is-secondary is-sm"); button.type = "button";
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const user = admin.users.find(user => user.id === id);
      if (!user) throw new Error("Esa persona ya no está en Incidencias.");
      await api("admin/grant", { id, revision: user.revision, repo: item.repo, number: item.number, allow: true });
      toast(`${ref(item)} compartida con ${user.label}.`); close(detail); await loadAdmin();
    } catch (error) { toast(error.message, true); button.disabled = false; }
  });
  return button;
}
function renderInbox() {
  const shared = new Set(admin.users.flatMap(user => user.grants.map(g => `${user.id} ${g.repo} ${g.number}`)));
  const seen = new Set(), items = [];
  for (const a of admin.activity) {
    const key = `${a.actor} ${a.repo} ${a.number}`;
    if (a.action !== "issue.created" || seen.has(key) || shared.has(key) || !admin.users.some(user => user.id === a.actor)) continue;
    seen.add(key); items.push(a);
  }
  $("[data-ix-inbox-count]").textContent = items.length ? String(items.length) : "";
  $("[data-ix-inbox]").replaceChildren(...items.map(a => {
    const li = el("li"), row = el("div", undefined, "nx-issue ix-inbox-row"), text = el("span", undefined, "nx-issue-text");
    const item = { repo: a.repo, number: a.number, share: true }, look = el("button", "Revisar", "ox-btn is-ghost is-sm");
    look.type = "button"; look.addEventListener("click", () => show(item));
    text.append(el("small", `${ref(a)} · ${when(a.at)}`), el("b", who(a.actor)));
    row.append(text, look, shareButton(item, a.actor)); li.append(row); return li;
  }));
  if (!items.length) $("[data-ix-inbox]").append(el("li", "Nada pendiente: todo lo enviado ya lo puede leer su autor.", "nx-notice-none"));
}
function renderPeople() {
  const query = $("[data-ix-people-search]").value.trim().toLowerCase();
  $("[data-ix-people]").replaceChildren(...admin.users.filter(user => user.label.toLowerCase().includes(query)).map(user => {
    const li = el("li"), button = el("button", undefined, "ix-person"); button.type = "button";
    const access = !user.active ? "Sin acceso" : user.createRepos.length ? `Crea en ${user.createRepos.map(project).join(", ")}` : "Solo lectura";
    button.append(el("b", user.label), el("small", `${access} · ${user.grants.length} compartida${user.grants.length === 1 ? "" : "s"}`));
    button.addEventListener("click", () => { selected = user.id; renderEditor(); editor.showModal(); });
    li.append(button); return li;
  }));
}
function renderEditor() {
  const user = admin.users.find(user => user.id === selected);
  if (!user) { close(editor); return; }
  const form = $("[data-ix-permissions]");
  $("[data-ix-editor-title]").textContent = user.label;
  form.elements.active.checked = user.active;
  $("[data-ix-repos]").replaceChildren(...admin.repositories.map(repo => {
    const label = el("label", undefined, "ix-check"), box = el("input");
    box.type = "checkbox"; box.value = repo; box.checked = user.createRepos.includes(repo);
    label.append(box, ` ${project(repo)}`); return label;
  }));
  options($("[data-ix-grant]").elements.repo, admin.repositories);
  $("[data-ix-grants]").replaceChildren(...user.grants.map(grant => {
    const li = el("li"), row = el("div", undefined, "nx-issue"), revoke = el("button", "Quitar", "ox-btn is-ghost is-sm");
    revoke.type = "button"; revoke.setAttribute("aria-label", `Quitar la lectura de ${ref(grant)}`);
    revoke.addEventListener("click", async () => {
      revoke.disabled = true;
      try { await api("admin/grant", { id: user.id, revision: user.revision, ...grant, allow: false }); await loadAdmin(); toast("Lectura retirada."); }
      catch (error) { toast(error.message, true); revoke.disabled = false; }
    });
    row.append(el("span", ref(grant), "nx-issue-text"), revoke); li.append(row); return li;
  }));
  if (!user.grants.length) $("[data-ix-grants]").append(el("li", "Ninguna todavía.", "nx-notice-none"));
  $("[data-ix-preview-text]").textContent = "";
}
// The team, from the BFF's directory (oiksys.people.v1): whoever administers Incidencias is whoever administers roles.
async function loadTeam() {
  try {
    const response = await fetch("/api/admin/people", { cache: "no-store", credentials: "same-origin" });
    team = response.ok ? (await response.json()).users.filter(p => !p.is_guest) : [];
  } catch { team = []; }
}
function renderTeamPicker() {
  const select = $("[data-ix-new-user]").elements.person, known = new Set(admin.users.map(user => user.id));
  select.replaceChildren(Object.assign(el("option", team.length ? "Elige del equipo" : "No se ha podido cargar el equipo"), { value: "" }),
    ...team.filter(p => !known.has(p.id)).map(p => Object.assign(el("option", p.display_name || p.id), { value: p.id })));
}
// Why somebody from the earlier version did not pass by themselves to their OikSys person (move from schema 1).
const MOTIVOS = {
  "sin-entrada-plane": "Nunca entró con Plane",
  "sin-vinculo-oiksys": "Su cuenta de Plane no está vinculada a nadie de {marca}",
  colision: "Su vínculo choca con el de otra persona",
};
function renderPending() {
  $("[data-ix-pending-people]").hidden = !admin.pending.length;
  $("[data-ix-pending-list]").replaceChildren(...admin.pending.map(p => {
    const li = el("li"), row = el("div", undefined, "nx-issue"), drop = el("button", "Quitar de la lista", "ox-btn is-ghost is-sm");
    const access = !p.active ? "Sin acceso" : p.createRepos.length ? `Creaba en ${p.createRepos.map(project).join(", ")}` : "Solo lectura";
    const text = el("span", undefined, "nx-issue-text");
    const why = MOTIVOS[p.motivo] ?? "Sin vincular";
    text.append(el("b", p.email), el("small", `${why} · ${access} · leía ${p.grants.map(ref).join(", ") || "nada"}`));
    drop.type = "button";
    drop.addEventListener("click", async () => {
      drop.disabled = true;
      try { await api("admin/pending", { email: p.email }); await loadAdmin(); }
      catch (error) { toast(error.message, true); drop.disabled = false; }
    });
    row.append(text, drop); li.append(row); return li;
  }));
}
async function loadAdmin() {
  admin = await api("admin");
  if (!team.length) await loadTeam();
  renderInbox(); renderPeople(); renderTeamPicker(); renderPending();
  if (editor.open) renderEditor();
  $("[data-ix-pending]").replaceChildren(...admin.requests.map(r => el("li",
    `${r.status === "pending" ? "En curso" : "Sin confirmar"}: ${who(r.person)} en ${project(r.repo)}, ${when(r.created)}. Si no está confirmada, búscala en GitHub antes de repetirla.`)));
  $("[data-ix-activity]").replaceChildren(...admin.activity.map(a => el("li",
    `${when(a.at)} · ${(ACTIONS[a.action] ?? (x => `${x.actor}: ${x.action}`))(a)}${a.repo ? ` · ${a.number ? ref(a) : project(a.repo)}` : ""}`)));
}
function tab(name) {
  pressed($("[data-ix-tabs]"), name, "data-ix-tab");
  for (const view of document.querySelectorAll("[data-ix-view]")) view.hidden = view.dataset.ixView !== name;
}

// --- Carga y refresco ------------------------------------------------------------------------------
async function refresh(full = true) {
  if (loading) return;
  loading = true;
  try {
    const before = JSON.stringify(me?.grants);
    // The CSRF token is that of the shell's session: the BFF checks it in the forward_auth of each write.
    const session = await fetch("/auth/session", { cache: "no-store", credentials: "same-origin" });
    if (session.status === 401) throw Object.assign(new Error("authentication_required"), { status: 401 });
    if (session.ok) csrf = (await session.json()).csrf_token ?? "";
    me = await api("me");
    const form = $("[data-ix-create]");
    options(form.elements.repo, me.createRepos, REPOS);
    form.hidden = !me.createRepos.length; $("[data-ix-create-off]").hidden = Boolean(me.createRepos.length);
    $("[data-ix-tabs]").hidden = !me.admin;
    $("[data-ix-who]").textContent = me.admin ? "Administras Incidencias" : `Incidencias de ${me.label ?? "tu cuenta"}`;
    if (full || listFailed || before !== JSON.stringify(me.grants)) { offset = 0; await listOrNotice(); }
    if (me.admin && full) await loadAdmin();
    // If the reading is withdrawn while you are looking at it, it is closed.
    if (open && !me.admin && !me.grants.some(g => g.repo === open.repo && g.number === open.number)) close(detail);
    state("ready");
  } catch (error) {
    close(detail); close(editor);
    if (error.status === 401) state("connect");
    else if (error.status === 403) { $("[data-ix-denied-text]").textContent = error.message; state("denied"); }
    else {
      // With no HTTP code it is a failure of this page, not of the service: leave it in the console.
      if (error.status === undefined) console.error(error);
      state("down");
    }
  } finally { loading = false; }
}
function follow() {
  const link = /^#ver=([\w.-]+\/[\w.-]+)\/([1-9][0-9]*)$/.exec(location.hash);
  if (root.dataset.state !== "ready") return;
  if (link) show({ repo: link[1], number: Number(link[2]) });
  if (location.hash === "#admin" && me.admin) tab("admin");
  if (location.hash === "#crear" && !$("[data-ix-create]").hidden) { tab("work"); $("[data-ix-create]").elements.title.focus(); }
  if (link || ["#admin", "#crear"].includes(location.hash)) history.replaceState(null, "", location.pathname);
}

$("[data-ix-create]").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector("button[type=submit]");
  button.disabled = true;
  try {
    const receipt = await api("create", { repo: form.elements.repo.value, title: form.elements.title.value, body: form.elements.body.value, requestId });
    requestId = crypto.randomUUID(); form.elements.title.value = ""; form.elements.body.value = "";
    toast(`Enviada: ${ref(receipt)}. El administrador te la compartirá para que la sigas aquí.`);
    if (me.admin) await loadAdmin();
  } catch (error) { toast(error.message, true); }
  finally { button.disabled = false; }
});
$("[data-ix-filter]").addEventListener("click", event => {
  const value = event.target.closest("[data-state-filter]")?.dataset.stateFilter;
  if (!value) return;
  filter = value; pressed($("[data-ix-filter]"), value, "data-state-filter"); renderList().catch(error => toast(error.message, true));
});
$("[data-ix-tabs]").addEventListener("click", event => {
  const value = event.target.closest("[data-ix-tab]")?.dataset.ixTab;
  if (value) tab(value);
});
$("[data-ix-people-search]").addEventListener("input", renderPeople);
$("[data-ix-new-user]").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget, id = form.elements.person.value, person = team.find(p => p.id === id);
  if (!person) return;
  try {
    await api("admin/user", { id, label: person.display_name || id, active: false, createRepos: [], revision: 0 });
    form.reset(); await loadAdmin(); selected = id; renderEditor(); editor.showModal();
    toast("Persona añadida sin permisos. Elige qué puede hacer.");
  } catch (error) { toast(error.message, true); }
});
$("[data-ix-permissions]").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget, user = admin.users.find(user => user.id === selected);
  try {
    await api("admin/user", { id: user.id, label: user.label, revision: user.revision, active: form.elements.active.checked,
      createRepos: [...$("[data-ix-repos]").querySelectorAll("input:checked")].map(input => input.value) });
    await loadAdmin(); toast("Permisos guardados.");
  } catch (error) { toast(error.message, true); }
});
$("[data-ix-grant]").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget, user = admin.users.find(user => user.id === selected);
  try {
    await api("admin/grant", { id: user.id, revision: user.revision, repo: form.elements.repo.value, number: Number(form.elements.number.value), allow: true });
    form.elements.number.value = ""; await loadAdmin(); toast("Lectura concedida.");
  } catch (error) { toast(error.message, true); }
});
$("[data-ix-preview]").addEventListener("click", async () => {
  const form = $("[data-ix-grant]"), text = $("[data-ix-preview-text]");
  try {
    const issue = await api(`issue?repo=${encodeURIComponent(form.elements.repo.value)}&number=${Number(form.elements.number.value)}`);
    text.textContent = `#${issue.number} · ${issue.title}`;
  } catch (error) { text.textContent = error.message; }
});
for (const name of ["repo", "number"]) $("[data-ix-grant]").elements[name].addEventListener("input", () => { $("[data-ix-preview-text]").textContent = ""; });
for (const dialog of [detail, editor]) {
  $("[data-ix-close]", dialog).addEventListener("click", () => close(dialog));
  dialog.addEventListener("close", () => { if (dialog === detail) open = null; });
}
$("[data-ix-retry]").addEventListener("click", () => { root.setAttribute("aria-busy", "true"); refresh(); });
document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(false); });
setInterval(() => { if (!document.hidden) refresh(false); }, 30_000);
window.addEventListener("hashchange", follow);
await refresh();
follow();
