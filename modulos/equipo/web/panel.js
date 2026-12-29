// Administration panel: a block per owner of settings, read and saved with oiksys.config.v1. If an owner fails,
// only its block says so. Everything with DOM and textContent: nothing inline (CSP).
import { BRAND } from "./marca.js?v=asset-cache-1411";
import ES from "./es.js?v=asset-cache-1411";
import { DEACTIVATIONS_URL, deactivationMessage, MATRIX_URL, parseDeactivations, PLANE_HOME } from "./admin-model.js?v=asset-cache-1411";
import { IDENTITIES_URL, ISSUES, OWNERS, PEOPLE_URLS, PLANE_ROLES, adoptionMessage, adoptionOrders, changes, message, parseAdoption, parseConfig,
  peopleView, putBody, toggleRole } from "./panel-model.js?v=asset-cache-1411";

const root = document.querySelector("[data-panel]"), note = document.querySelector("[data-panel-note]");
const blocks = document.querySelector("[data-panel-blocks]");
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
let csrf = null;
let isOwner = false;
// The frame's own way of asking: with it, the end of the session is said once for the whole page. Without it, fetch, and
// each block says it.
const ask = (await import("/_frame/v1/session.js").catch(() => null))?.ask ?? ((...request) => fetch(...request));

async function session() {
  const response = await ask("/auth/session", { credentials: "same-origin", headers: { accept: "application/json" } });
  if (!response.ok) throw Object.assign(new Error("session"), { status: response.status });
  const body = await response.json();
  csrf = body.csrf_token;
  return body.user;
}

function field(setting, draft, onChange) {
  const box = el("div", "adm-field");
  const id = "ajuste-" + setting.key.replace(/[^a-z0-9]+/gi, "-");
  if (setting.type === "boolean") {
    const label = el("label", "adm-switch"), input = el("input");
    input.type = "checkbox"; input.id = id; input.checked = draft[setting.key] === true;
    input.addEventListener("change", () => { draft[setting.key] = input.checked; onChange(); });
    label.append(input, el("span", "adm-label", setting.label)); box.append(label);
  } else {
    const set = el("fieldset", "adm-roles"); set.append(el("legend", "adm-label", setting.label));
    set.disabled = setting.key === "administran.roles" && !isOwner;
    for (const option of setting.options ?? []) {
      const label = el("label", "adm-check"), input = el("input");
      input.type = "checkbox"; input.checked = draft[setting.key].includes(option.value);
      input.addEventListener("change", () => { draft[setting.key] = toggleRole(draft[setting.key], option.value, input.checked); onChange(); });
      label.append(input, el("span", undefined, option.label)); set.append(label);
    }
    box.append(set);
    if (set.disabled) box.append(el("p", "adm-help", ES.ownerOnly.setting));
  }
  if (setting.help) box.append(el("p", "adm-help", setting.help));
  return box;
}

async function block(owner, card, notice = "") {
  card.replaceChildren(el("h2", "ok-h2", owner.title));
  const status = el("p", "adm-status", notice); status.setAttribute("role", "status");
  let config;
  try {
    const response = await ask(owner.url, { credentials: "same-origin", headers: { accept: "application/json" } });
    if (!response.ok) { card.dataset.state = "error"; status.textContent = message(response.status); card.append(status); return; }
    config = parseConfig(await response.json());
  } catch { card.dataset.state = "error"; status.textContent = message(503); card.append(status); return; }
  card.dataset.state = "ready";
  const draft = Object.fromEntries(config.settings.map(s => [s.key, Array.isArray(s.value) ? [...s.value] : s.value]));
  const save = el("button", "ok-btn is-primary is-sm", "Guardar"); save.type = "button"; save.disabled = true;
  const changed = () => { save.disabled = !config.canEdit || !Object.keys(changes(config.settings, draft)).length; };
  for (const setting of config.settings) card.append(field(setting, draft, changed));
  save.addEventListener("click", async () => {
    save.disabled = true; status.textContent = "Guardando…";
    let code = 503;
    try {
      const response = await ask(owner.url, { method: "PUT", credentials: "same-origin",
        headers: { "content-type": "application/json", "x-csrf-token": csrf ?? "" },
        body: JSON.stringify(putBody(config.version, changes(config.settings, draft))) });
      code = response.status;
    } catch {}
    if (code === 200 || code === 409) return block(owner, card, message(code));
    status.textContent = message(code); changed();
  });
  const foot = el("div", "adm-foot"); foot.append(status, save); card.append(foot);
}

const getJson = async url => {
  const response = await ask(url, { credentials: "same-origin", headers: { accept: "application/json" } });
  let body = null;
  try { body = await response.json(); } catch {}
  return { status: response.status, body };
};

// Reserve five rows for the people table while loading. Show empty and error states in the same space.
function loadState(cell, state) {
  cell.dataset.state = state;
}
function plain(kind, title, text, action) {
  const box = el("div", `ok-state is-center adm-${kind}`);
  if (title) box.append(el("b", undefined, title));
  box.append(el("span", undefined, text));
  if (action) box.append(action);
  return box;
}
function button(text, onClick) {
  const node = el("button", "ok-btn is-sm", text); node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

// People: read-only. If Plane is down, those of OikSys are seen without marking mismatches, with an error line
// (.ok-alert.is-bad) and «Reintentar», which asks again without removing what is already seen.
let peopleGeneration = 0;
async function people() {
  const mine = ++peopleGeneration;
  const note = document.querySelector("[data-people-note]"), table = document.querySelector("[data-people-table]");
  const tbody = document.querySelector("[data-people-rows]"), cell = document.querySelector("[data-people-load]");
  const failed = { status: 503, body: null };
  const [oiksys, plane, deactivations, matrix] = await Promise.all([PEOPLE_URLS.oiksys, PEOPLE_URLS.plane, DEACTIVATIONS_URL, MATRIX_URL].map(url => getJson(url).catch(() => failed)));
  if (mine !== peopleGeneration) return;
  const { rows, note: notice, planeDown } = peopleView(oiksys, plane);
  // The name of each role, as the rest of the page says it. Without the matrix, its identifier.
  const roleNames = new Map((Array.isArray(matrix.body?.roles) ? matrix.body.roles : []).map(role => [role.id, role.label]));
  let pending = null;
  try { if (deactivations.status === 200) pending = parseDeactivations(deactivations.body); } catch {}
  cell.querySelector("[data-plane-down]")?.remove();
  tbody.replaceChildren();
  note.hidden = false;
  note.textContent = notice + (pending === null ? " No se pueden consultar las bajas pendientes." : "");
  if (!rows || !rows.length) {
    // No permission or nobody is not a failure: it is said without «Reintentar». The rest, with it and without losing
    // the place.
    const status = oiksys.status === 200 ? plane.status : oiksys.status;
    const retry = () => button("Reintentar", () => { box.remove(); note.hidden = false; loadState(cell, "loading"); people(); });
    // Nobody in OikSys and Plane not consulted is not «nobody»: there may be people only in Plane.
    const box = planeDown ? plain("error", "No se ha podido consultar Plane", notice, retry())
      : !rows ? (status === 403 ? plain("empty", null, notice)
      : status === 401 ? plain("error", "Tu sesión ha terminado", "Vuelve a entrar para ver el directorio.", button("Volver a entrar", () => location.reload()))
      : plain("error", "No se ha podido cargar", notice, retry()))
      : plain("empty", "Nadie en el directorio", "Las personas aparecen aquí al entrar por primera vez o cuando las das de alta.",
        button("Ir a Altas y bajas", () => document.getElementById("tab-altas")?.click()));
    note.hidden = true; note.after(box);
    loadState(cell, !planeDown && (rows || status === 403) ? "empty" : "error");
    return;
  }
  for (const row of rows) {
    names.set(row.id, row.name);
    const tr = el("tr"); if (row.issue) tr.dataset.issue = row.issue;
    tr.append(el("th", undefined, row.name)); tr.lastChild.scope = "row";
    // What is missing («—», «No disponible»), muted: what is there is read first.
    tr.append(el("td", row.oiksys ? undefined : "adm-none", row.oiksys ? (row.oiksys.role ? roleNames.get(row.oiksys.role) ?? row.oiksys.role : "Sin confirmar") : "—"));
    tr.append(el("td", row.plane ? undefined : "adm-none", row.plane === undefined ? "No disponible" : row.plane
      ? PLANE_ROLES[row.plane.role] + (row.plane.active ? "" : " · desactivada") : "—"));
    const cell = el("td"); if (row.issue) cell.append(el("span", "adm-issue", ISSUES[row.issue]));
    for (const open of pending?.get(row.id) ?? []) {
      cell.append(el("span", "adm-issue", deactivationMessage(open)));
      if (open.estado === "reactivada") {
        const link = el("a", "ok-btn is-sm", "Recuperar en Plane");
        link.href = PLANE_HOME; link.target = "_blank"; link.rel = "noopener noreferrer";
        cell.append(link);
      }
      const retry = el("button", "ok-btn is-sm", open.estado === "reactivada" ? "Comprobar recuperación" : "Reintentar"); retry.type = "button";
      retry.addEventListener("click", () => document.getElementById("tab-altas")?.click());
      cell.append(retry);
    }
    tr.append(cell);
    tbody.append(tr);
  }
  if (planeDown) {
    const line = el("p", "ok-alert is-bad"); line.dataset.planeDown = ""; line.setAttribute("role", "status");
    const retry = el("button", "ok-btn is-sm", "Reintentar"); retry.type = "button";
    retry.addEventListener("click", () => { retry.disabled = true; line.setAttribute("aria-busy", "true"); people(); });
    line.append(el("span", undefined, notice), retry);
    note.hidden = true; note.after(line);
  }
  table.hidden = false;
  loadState(cell, "ready");
}

if (!root?.hasAttribute("data-local")) window.addEventListener("equipo:bajas-cambiadas", () => { people(); });

// Adoption: the orders go to the BFF with the session of whoever administers, one by one and after confirming.
const names = new Map();
function adoption() {
  const box = document.querySelector("[data-adoption]"), area = box.querySelector("[data-adoption-plan]");
  const note = box.querySelector("[data-adoption-note]"), list = box.querySelector("[data-adoption-list]");
  const runs = [...box.querySelectorAll("[data-adoption-run]")];
  let links = null;
  const set = ready => runs.forEach(b => { b.disabled = !ready; });
  area.addEventListener("input", () => { links = null; set(false); list.replaceChildren(); note.textContent = ""; });
  box.querySelector("[data-adoption-check]").addEventListener("click", () => {
    try { links = parseAdoption(area.value); } catch { links = null; set(false); note.textContent = "El plan no es válido: no se hará nada."; return; }
    list.replaceChildren(...links.map(l => el("li", undefined, names.get(l.plane_user_id) ?? l.plane_user_id)));
    note.textContent = `${links.length} ${links.length === 1 ? "persona" : "personas"} en el plan.`; set(true);
  });
  for (const button of runs) button.addEventListener("click", async () => {
    const mode = button.dataset.adoptionRun;
    const what = mode === "enlazar" ? "Enlazar el login de" : `Retirar el login y desactivar en ${BRAND} a`;
    if (!links || !window.confirm(`${what} ${links.length} ${links.length === 1 ? "persona" : "personas"}. ¿Seguro?`)) return;
    set(false); note.textContent = "Enviando…";
    const items = [...list.children], orders = adoptionOrders(links, mode);
    let done = 0;
    // One order per person and in order. At the first answer that is not 200, or if there is no answer, it stops: what
    // is left is not sent.
    for (const [i, order] of orders.entries()) {
      let status = 0, body = null;
      try {
        const response = await ask(IDENTITIES_URL, { method: "POST", credentials: "same-origin",
          headers: { "content-type": "application/json", "x-csrf-token": csrf ?? "" }, body: JSON.stringify(order) });
        status = response.status; body = await response.json().catch(() => null);
      } catch {}
      const link = links[i], item = items[i], result = body?.resultado;
      const ok = status === 200 && (mode === "enlazar" ? typeof result?.adopted === "boolean" : result === true);
      item.dataset.state = ok ? "ok" : "error";
      item.textContent = `${names.get(link.plane_user_id) ?? link.plane_user_id} · ${adoptionMessage(status, body?.error?.code, result)}`;
      if (!ok) break;
      done++;
    }
    note.textContent = done === orders.length ? `Hecho: ${done} de ${orders.length}.`
      : `${done} de ${orders.length} hechas; me he parado en la primera que no salió. Revisa la lista antes de repetir.`;
  });
}

async function start() {
  try { isOwner = (await session())?.is_owner === true; }
  catch (error) {
    // With no session nothing else is asked for: People says so in its place (the note above is only for the screen
    // reader).
    const status = error.status ?? 503, cell = document.querySelector("[data-people-load]");
    note.textContent = message(status);
    const people = document.querySelector("[data-people-note]");
    people.hidden = true;
    people.after(status === 401 ? plain("error", "Tu sesión ha terminado", "Vuelve a entrar para usar el panel.", button("Volver a entrar", () => location.reload()))
      : plain("error", "No se ha podido abrir el panel", message(status), button("Reintentar", () => location.reload())));
    loadState(cell, "error");
    root.removeAttribute("aria-busy"); return;
  }
  note.textContent = "";
  adoption();
  await Promise.all([people(), ...OWNERS.map(owner => { const card = el("section", "ok-card adm-block"); card.dataset.owner = owner.id; blocks.append(card); return block(owner, card); })]);
  root.removeAttribute("aria-busy");
}
export function startLocalSettings(current) {
  csrf = current?.csrf_token;
  isOwner = current?.user?.is_owner === true;
  if (csrf && current.user?.can_manage_roles === true) return block(OWNERS[0], blocks);
}

if (!root?.hasAttribute("data-local")) start();
