import ES from "./es.js?v=asset-cache-1411";
// Panel tabs and account management. Keep the blocks owned by panel.js intact and place each in its tab.
// Use DOM nodes and textContent to respect the content security policy.
import { BRAND } from "./marca.js?v=asset-cache-1411";
import { keepRevealed, reveal } from "./tab-reveal.js?v=asset-cache-1411";
import { agree, clientText, invited, phrase } from "./words.js?v=asset-cache-1411";
import { changes, message, parseConfig, putBody } from "./panel-model.js?v=asset-cache-1411";
import { DEACTIVATIONS_URL, PLANE_HOME, blocksDeactivation, deactivationMessage, linkBody, loginConfirmText, loginOutcome, parseDeactivations, parseSubject, unlinkBody } from "./admin-model.js?v=asset-cache-1411";
import { JEV_URL, CAPS_NOTE, jevNotices, jevFooter, jevRows, parseJev, noDataMessage, usd } from "./jev-model.js?v=asset-cache-1411";
import { ACCESS_URL, AGENTS_URL, AUDIT_URL, CLIENTS_URL, CONFIG_URL, CUT_NOW, IDENTITIES_URL, MATRIX_URL, PENDING, ROLES_URL, STATUS, TABS, accountMessage, actor, accountRows, confirmText, orderBody, orderOutcome,
  ACTION_LABEL, ADOPTED_ENROLLMENTS_URL, adoptedRequestId, parseAdoptedEnrollments, PERMISSIONS_URL, cellChoice, cellKey, choiceValue, SOURCE_LABEL, LIST, effectiveScope, listOf, outsideList, ownsList, withinList, parsePermissions, parseRegistryClients, permissionChanges, permissionsLocked, permissionsOutcome, scopeKind, scopeLabel, setScope,
  LEVEL, accessChanges, accessOutcome, configOutcome, describe, FIXED_NOTE, ownRowLocked, parseAccess, parseAgents, parseAudit, parseClients, parseIdentities, parseMatrix, parseMe, parseRoles, pickTab, roleBody, roleMessage, roleOutcome } from "./admin-model.js?v=asset-cache-1411";

const main = document.querySelector("[data-panel]");
const local = main?.hasAttribute("data-local");
let localSession = null;
// The frame's phone form of a table of figures (`phoneRows` of /_frame/v1/dom.js): on a phone each row is a block
// and nothing scrolls sideways. The module does not depend on it: with a frame that has no such helper, or none at
// all, the table stays a table that scrolls in its box.
const phoneRows = (await import("/_frame/v1/dom.js").catch(() => null))?.phoneRows;
// The frame's own way of asking: with it, the end of the session is said once for the whole page. Without it, fetch.
const askSite = (await import("/_frame/v1/session.js").catch(() => null))?.ask ?? ((...request) => fetch(...request));
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };

async function call(url, { method = "GET", body, csrf } = {}) {
  let status = 0, data = null;
  try {
    const response = await askSite(url, { method, credentials: "same-origin",
      headers: body ? { accept: "application/json", "content-type": "application/json", "x-csrf-token": csrf ?? "" } : { accept: "application/json" },
      body: body ? JSON.stringify(body) : undefined });
    status = response.status;
    data = await response.json().catch(() => null);
  } catch {}
  return { status, body: data };
}

// Tabs: a piece of the panel per tab, by its mark. The one of the URL (#altas) opens on loading. The list (.ok-tabs,
// the frame's) is already in the HTML, with moulds that keep its row. When the tabs do not fit the row scrolls,
// and the chosen one is brought into view with some room at the edge.
function tabs() {
  const found = TABS.map(tab => ({ ...tab, node: main.querySelector(tab.selector) })).filter(tab => tab.node);
  const list = main.querySelector("[data-adm-tabs]");
  const buttons = new Map();
  let current = null;
  // The moulds of the HTML kept the row: they are changed for the real tabs without anything moving.
  list.replaceChildren();
  const show = id => {
    const from = current;
    for (const tab of found) {
      const on = tab.id === id, button = buttons.get(tab.id);
      tab.node.hidden = !on; button.setAttribute("aria-selected", String(on)); button.tabIndex = on ? 0 : -1;
    }
    current = buttons.get(id); if (current) reveal(list, current);
    // What was done in another tab is already in the log when it is opened.
    if (from && from !== current) found.find(tab => tab.id === id)?.node.dispatchEvent(new Event("adm:open"));
  };
  const go = id => { show(id); history.replaceState(null, "", "#" + id); };
  // `before`: the tab it goes in front of. Without it, at the end.
  const add = (tab, before) => {
    const button = el("button", "ok-tab", tab.label);
    button.type = "button"; button.id = "tab-" + tab.id; button.setAttribute("role", "tab");
    tab.node.id ||= "panel-" + tab.id; tab.node.setAttribute("role", "tabpanel"); tab.node.setAttribute("aria-labelledby", button.id);
    button.setAttribute("aria-controls", tab.node.id);
    button.addEventListener("click", () => go(tab.id));
    // Arrows, Home and End, as in any list of tabs.
    button.addEventListener("keydown", event => {
      const i = found.indexOf(tab), last = found.length - 1, to = { ArrowRight: (i + 1) % found.length, ArrowLeft: (i + last) % found.length, Home: 0, End: last }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = found[to]; go(next.id); buttons.get(next.id).focus({ preventScroll: true });
    });
    buttons.set(tab.id, button); list.insertBefore(button, buttons.get(before?.id) ?? null);
  };
  for (const tab of found) add(tab);
  show(pickTab(location.hash, found.map(tab => tab.id)));
  // With the font already loaded, the tabs change width by a few pixels: the chosen one stays in view.
  document.fonts?.ready.then(() => { if (current) reveal(list, current); });
  // The frame mounts after this script and gives the strip another width; so does a resize or turning the phone.
  keepRevealed(list, () => current, { also: [main] });
  // A tab that depends on the session arrives when the rest are already there. The one of the address opens all the same.
  return id => {
    const tab = { ...TABS.find(one => one.id === id) }, after = TABS.slice(TABS.findIndex(one => one.id === id) + 1);
    const next = found.find(one => after.some(({ id: other }) => other === one.id));
    tab.node = main.querySelector(tab.selector);
    found.splice(next ? found.indexOf(next) : found.length, 0, tab); add(tab, next);
    const [open] = [...buttons].find(([, button]) => button === current) ?? [];
    show(location.hash === "#" + id ? id : open);
  };
}

// Confirmation with <dialog>: it says what happens and what does not before sending anything.
function ask(text, action) {
  const dialog = el("dialog", "ok-dialog adm-dialog"), go = el("button", "ok-btn is-primary is-sm", action), no = el("button", "ok-btn is-sm", "Cancelar");
  go.type = no.type = "button";
  const foot = el("div", "adm-foot"); foot.append(no, go);
  dialog.append(el("p", "adm-dialog-t", text), foot); document.body.append(dialog);
  return new Promise(resolve => {
    const done = ok => { dialog.close(); dialog.remove(); resolve(ok); };
    go.addEventListener("click", () => done(true)); no.addEventListener("click", () => done(false));
    dialog.addEventListener("cancel", event => { event.preventDefault(); done(false); });
    dialog.showModal(); no.focus();
  });
}

// Ask for the Authentik user UUID (`sub`) and normalize it before confirmation. Return null on cancel.
// Offer a role only if the BFF supports confirming it while linking (/api/admin/mfa).
function askSubject(row, options, withRole) {
  const dialog = el("dialog", "ok-dialog adm-dialog"), form = el("form"), id = "adm-sub-" + row.id;
  const label = el("label", "adm-label", `UUID de ${row.name} en el login de ${BRAND}`), input = el("input", "adm-input adm-sub");
  label.htmlFor = id; input.id = id; input.autocomplete = "off"; input.spellcheck = false; input.required = true;
  input.placeholder = "00000000-0000-0000-0000-000000000000";
  const help = el("p", "adm-help", "Es el UUID de su usuario en Authentik, no su correo."), error = el("p", "adm-perm-lock");
  error.id = id + "-e"; error.setAttribute("role", "alert"); input.setAttribute("aria-describedby", error.id);
  const go = el("button", "ok-btn is-primary is-sm", "Seguir"), no = el("button", "ok-btn is-sm", "Cancelar");
  go.type = "submit"; no.type = "button";
  const foot = el("div", "adm-foot"); foot.append(no, go);
  const roleLabel = el("label", "adm-label adm-field-l", "Rol opcional"), role = el("select");
  role.append(new Option("Conservar el rol actual", ""));
  for (const option of options) role.append(new Option(option.label, option.id));
  roleLabel.append(role);
  form.append(el("p", "adm-dialog-t", `Enlazar el login de ${BRAND} con ${row.name}`), label, input, help, error, ...(withRole ? [roleLabel] : []), foot);
  dialog.append(form); document.body.append(dialog);
  return new Promise(resolve => {
    const done = value => { dialog.close(); dialog.remove(); resolve(value); };
    form.addEventListener("submit", event => {
      event.preventDefault();
      const sub = parseSubject(input.value);
      if (sub) return done({ subject: sub, role: role.value || undefined });
      error.textContent = "Eso no es un UUID: tiene que tener la forma 8-4-4-4-12 en hexadecimal.";
      input.setAttribute("aria-invalid", "true"); input.focus();
    });
    no.addEventListener("click", () => done(null));
    dialog.addEventListener("cancel", event => { event.preventDefault(); done(null); });
    dialog.showModal(); input.focus();
  });
}

// `pending`: it is not known whether the last write finished. Until «Comprobar» is pressed, everything is read-only.
// Each reading has its number: one that ends after a newer one paints nothing.
let generation = 0;
async function panelActor(session) {
  const me = parseMe(session);
  if (!me || me.owner) return me;
  const config = await call(CONFIG_URL);
  if (config.status === 200) try {
    const roles = parseConfig(config.body).settings.find(s => s.key === "administran.roles")?.value;
    if (Array.isArray(roles) && roles.every(id => typeof id === "string") && roles.includes(me.role)) me.adminRoles = roles;
  } catch { /* Leave the protected controls read-only. */ }
  return me;
}

async function accounts(section, me, notice = "", pending = false) {
  const mine = ++generation;
  const status = el("p", "adm-status", pending ? notice + " " + PENDING : notice); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", local ? ES.local.team : "Altas y bajas"),
    el("p", "adm-help", local ? ES.local.help : `El rol decide qué secciones ve cada persona. Una baja corta el acceso a ${BRAND} y pide también la baja en Plane cuando hay vínculo.`), status);
  if (pending) {
    // It is enabled when this reading ends, well or badly: two readings do not overlap from here.
    const check = el("button", "ok-btn is-sm", "Comprobar"); check.type = "button"; check.disabled = true; check.dataset.check = "";
    check.addEventListener("click", () => { check.disabled = true; accounts(section, me, "Comprobado de nuevo."); });
    status.after(check);
  }
  const ready = () => { const check = section.querySelector("[data-check]"); if (check) check.disabled = false; };
  const [roles, ids, matrix, mfa, deactivations, adopted, membership] = await Promise.all([call(ROLES_URL), call(IDENTITIES_URL), call(MATRIX_URL),
    call("/api/admin/mfa"), local ? null : call(DEACTIVATIONS_URL), local ? null : call(ADOPTED_ENROLLMENTS_URL), call("/api/admin/membership")]);
  if (mine !== generation) return;
  let users, options;
  try {
    if (roles.status !== 200) throw Object.assign(new Error(), { status: roles.status });
    users = parseRoles(roles.body); options = parseMatrix(matrix.body);
  } catch (error) { section.dataset.state = "error"; status.textContent = roleMessage(error.status ?? 503, status.textContent); ready(); return; }
  let people = null;
  try { if (ids.status === 200) people = parseIdentities(ids.body); } catch {}
  let pendingDeactivations = local ? new Map() : null, adoptedPeople = null;
  try { if (deactivations?.status === 200) pendingDeactivations = parseDeactivations(deactivations.body); } catch {}
  try { if (adopted?.status === 200) adoptedPeople = parseAdoptedEnrollments(adopted.body); } catch {}
  if (!people && !notice) status.textContent = accountMessage(ids.status === 404 ? 404 : 503);
  section.dataset.state = "ready";
  const rows = accountRows(users, people, actor(me, pending));
  const assignable = options.filter(option => !ownRowLocked(me, option.id));
  const protectedIds = new Set(rows.filter(row => !row.canRole).map(row => row.id));
  if (Array.isArray(membership.body?.people)) for (const person of membership.body.people)
    if (person.owner_only || person.is_owner) protectedIds.add(person.user_id);
  if (me && !me.owner) section.append(el("p", "adm-help", me.adminRoles ? ES.ownerOnly.people : ES.ownerOnly.unavailable));
  const table = el("table", "ok-table is-dense"), body = el("tbody");
  const head = el("tr"); for (const name of ["Persona", `Rol en ${BRAND}`, "Estado", ""]) { const th = el("th", name ? undefined : "adm-acts", name); th.scope = "col"; head.append(th); }
  const thead = el("thead"); thead.append(head); table.append(thead, body);
  // After any answer everything is read again: the table is rebuilt and no button stays with the old row. If the answer
  // is uncertain, the new table comes out with no actions until a check asked for by hand.
  const lock = () => section.querySelectorAll("button, select").forEach(node => { node.disabled = true; });
  const reload = result => { window.dispatchEvent(new Event("equipo:bajas-cambiadas")); return accounts(section, me, result.message, !result.settled); };
  if (!local || localSession?.capabilities?.invitations) {
    // The guest role is available only at invitation time, never as a role assigned to a team member.
    const guest = local && matrix.body.roles.find(role => role?.id === "client" && typeof role.label === "string");
    await invitations(section, me, guest ? [...assignable, guest] : assignable, protectedIds, pending, lock, reload, () => mine === generation);
  }
  if (mine !== generation) return;
  for (const row of rows) {
    const tr = el("tr"); tr.dataset.status = row.status;
    const name = el("th", undefined, row.name); name.scope = "row";
    if (row.owner) name.append(el("span", "adm-tag", "Propietario"));
    const roleCell = el("td"), roleBox = el("div", "adm-role"), select = el("select"), save = el("button", "ok-btn is-sm", "Confirmar");
    select.setAttribute("aria-label", "Rol de " + row.name); save.type = "button";
    if (!row.role) select.append(new Option(row.proposed ? "Sin confirmar (propuesto abajo)" : "Sin confirmar", "", true, true));
    for (const option of assignable) select.append(new Option(option.label + (option.id === row.proposed && option.id !== row.role ? " · propuesto" : ""), option.id, false, option.id === row.role));
    if (!row.role && row.proposed) select.value = row.proposed;
    select.disabled = !row.canRole;
    const dirty = () => { save.disabled = !row.canRole || !select.value || select.value === row.role; };
    select.addEventListener("change", dirty); dirty();
    save.addEventListener("click", async () => {
      const role = select.value;
      lock(); status.textContent = "Confirmando…";
      const result = await call(ROLES_URL, { method: "PUT", body: roleBody(row.id, role), csrf: me.csrf });
      return reload(roleOutcome(result.status, result.body, row.id, role));
    });
    if (!permissionsLocked(me, "persona", row.id, row)) roleBox.append(select, save);
    else roleBox.textContent = options.find(option => option.id === row.role)?.label ?? STATUS.unknown;
    roleCell.append(roleBox);
    const actionCell = el("td", "adm-acts");
    if ((!local || localSession?.capabilities?.invitations) && mfa.status === 200 && Array.isArray(mfa.body?.required_people)) {
      const required = mfa.body.required_people.includes(row.id);
      const label = required ? "Dejar factor según rol" : "Exigir segundo factor";
      const button = el("button", "ok-btn is-sm", label); button.type = "button";
      button.disabled = pending || !me || row.status !== "active";
      button.setAttribute("aria-label", `${label} de ${row.name}`);
      button.addEventListener("click", async () => {
        if (!await ask(`${label} para ${row.name}?`, label)) return;
        lock();
        const result = await call("/api/admin/mfa", { method: "PUT", csrf: me.csrf, body: { user_id: row.id, required: !required } });
        reload({ settled: result.status > 0, message: result.status === 200 ? "Segundo factor actualizado."
          : result.status ? "No se pudo cambiar el segundo factor." : "No se sabe si se guardó el cambio." });
      });
      actionCell.append(button);
    }
    const openDeactivations = pendingDeactivations?.get(row.id) ?? [];
    const blocking = openDeactivations.find(blocksDeactivation);
    if (row.action) {
      const label = row.action === "desactivar" ? "Dar de baja" : "Reactivar", button = el("button", "ok-btn is-sm", label);
      button.type = "button";
      button.disabled = pending || !pendingDeactivations || (row.action === "desactivar" && Boolean(blocking));
      button.addEventListener("click", async () => {
        if (!await ask(local ? ES.local.confirm(row.name, row.action) : confirmText(row, row.action), label)) return;
        lock(); status.textContent = "Enviando…";
        let intention = null;
        if (row.action === "activar" && blocking) {
          const cancelled = await call(`${DEACTIVATIONS_URL}/${blocking.id}/cancelar`, { method: "POST", body: {}, csrf: me.csrf });
          if (cancelled.status !== 200 || !["cancelada", "hecha"].includes(cancelled.body?.baja?.estado))
            return reload({ settled: false, message: "La baja en Plane sigue sin confirmar; compruébala antes de reactivar." });
        }
        if (!local && row.action === "desactivar") {
          const prepared = await call(DEACTIVATIONS_URL, { method: "POST", body: { user_id: row.id }, csrf: me.csrf });
          let parsed;
          try { parsed = parseDeactivations({ schema_version: "oiksys-team.bajas.v1", bajas: [prepared.body?.baja] }).get(row.id)?.[0]; } catch {}
          if (prepared.status !== 200 || prepared.body?.schema_version !== "oiksys-team.baja.v1" || parsed?.estado !== "preparada" || parsed.actor !== me.id)
            return reload({ settled: prepared.status > 0 && prepared.status < 500, message: "No se pudo preparar la baja de Plane. Comprueba la lista antes de continuar." });
          intention = parsed;
        }
        const result = await call(IDENTITIES_URL, { method: "POST", body: orderBody(row.id, row.action), csrf: me.csrf });
        if (intention && result.status === 200 && result.body?.orden === "desactivar" && typeof result.body?.resultado === "boolean") {
          const sent = await call(`${DEACTIVATIONS_URL}/${intention.id}/confirmar`, { method: "POST", body: {}, csrf: me.csrf });
          return reload({ settled: sent.status === 200, message: sent.status === 200 ? deactivationMessage(sent.body?.baja) : `La baja en ${BRAND} está hecha; Plane queda pendiente de comprobación.` });
        }
        return reload(orderOutcome(result.status, result.body, row.action));
      });
      actionCell.append(button);
    }
    for (const open of openDeactivations) {
      actionCell.append(el("p", "adm-state-note", deactivationMessage(open)));
      if (!row.canRole) continue;
      if (open.estado === "reactivada") {
        const link = el("a", "ok-btn is-sm", "Recuperar en Plane");
        link.href = PLANE_HOME; link.target = "_blank"; link.rel = "noopener noreferrer";
        actionCell.append(link);
      }
      const retry = el("button", "ok-btn is-sm", ["verificar_bff", "reactivada"].includes(open.estado) ? "Comprobar" : "Reintentar");
      retry.type = "button";
      retry.disabled = pending || !["preparada", "no_aplicada", "rechazada", "verificar_bff", "reactivada"].includes(open.estado);
      retry.addEventListener("click", async () => {
        if (!await ask(open.estado === "reactivada" ? `Comprobar que la membresía anterior de ${row.name} está activa o no existe en Plane.` : `Comprobar la baja de ${row.name} y continuar en Plane si corresponde.`, retry.textContent)) return;
        lock();
        const operation = open.estado === "reactivada" ? "recuperada" : open.estado === "verificar_bff" ? "comprobar" : open.estado === "preparada" && open.actor === me.id ? "confirmar" : "reintentar";
        const result = await call(`${DEACTIVATIONS_URL}/${open.id}/${operation}`, { method: "POST", body: {}, csrf: me.csrf });
        reload({ settled: result.status === 200, message: result.status === 200 ? deactivationMessage(result.body?.baja) : "No se pudo comprobar la baja; sigue pendiente." });
      });
      actionCell.append(retry);
    }
    if (!pendingDeactivations) actionCell.append(el("p", "adm-state-note", "No se pueden consultar las bajas pendientes."));
    if (!local && row.loginAction) {
      const label = row.loginAction === "enlazar" ? "Enlazar login" : "Retirar login", button = el("button", "ok-btn is-sm", label);
      button.type = "button"; button.setAttribute("aria-label", `${label} de ${row.name}`);
      button.addEventListener("click", async () => {
        const chosen = row.loginAction === "enlazar" ? await askSubject(row, assignable, mfa.status === 200) : { subject: row.link.subject };
        const subject = chosen?.subject;
        const roleNote = chosen?.role ? ` Se confirmará también el rol ${options.find(option => option.id === chosen.role)?.label ?? chosen.role}.` : "";
        if (!subject || !await ask(loginConfirmText(row, row.loginAction, subject) + roleNote, label)) return;
        lock(); status.textContent = "Enviando…";
        const body = row.loginAction === "enlazar" ? linkBody(row, subject, chosen.role) : unlinkBody(row);
        const result = await call(IDENTITIES_URL, { method: "POST", body, csrf: me.csrf });
        return reload(loginOutcome(result.status, result.body, row.loginAction, row));
      });
      actionCell.append(button);
    }
    // The state with its dot of colour (the text always goes): the same as in Invitations.
    const stateCell = el("td"), state = el("span", "adm-state", STATUS[row.status]); state.dataset.state = row.status; stateCell.append(state);
    if (row.status === "active" && !row.login) stateCell.append(el("span", "adm-state-note", ` · sin login de ${BRAND}`));
    tr.append(name, roleCell, stateCell, actionCell);
    body.append(tr);
  }
  if (local) phoneRows?.(table);
  const wrap = el("div", "ok-table-wrap adm-table-wrap"); wrap.append(table); section.append(wrap);
  if (adopted && adopted.status !== 404) {
    const box = el("div", "adm-block");
    box.append(el("h3", undefined, "Altas de cuentas adoptadas"));
    if (!adoptedPeople) box.append(el("p", "adm-state-note", "No se pueden consultar las altas adoptadas."));
    else for (const [id, enrolment] of adoptedPeople) {
      const person = rows.find(row => row.id === id);
      const name = person?.name || `Persona ${id}`;
      const line = el("p", "adm-state-note", `${name} · ${{ ready: "Sin entrada", pending: "Reenvío pendiente", sent: "Alta enviada", rejected: "No se pudo reenviar el alta" }[enrolment.state]} `);
      const button = el("button", "ok-btn is-sm", "Reenviar alta");
      button.type = "button"; button.disabled = pending || !me || enrolment.state === "pending";
      button.setAttribute("aria-label", `Reenviar alta de ${name}`);
      button.addEventListener("click", async () => {
        if (!await ask(`¿Reenviar el alta de ${name}? El enlace anterior dejará de servir.`, "Reenviar")) return;
        let request;
        try { request = adoptedRequestId(sessionStorage, id, () => crypto.randomUUID()); }
        catch { status.textContent = "No se puede guardar la solicitud con seguridad. Comprueba la configuración del navegador."; return; }
        lock();
        const result = await call(`${ADOPTED_ENROLLMENTS_URL}/${encodeURIComponent(id)}/resend`,
          { method: "POST", body: { request_id: request.requestId }, csrf: me.csrf });
        if (result.status > 0 && result.status < 500) { try { sessionStorage.removeItem(request.key); } catch {} }
        return reload({ settled: result.status > 0 && result.status < 500,
          message: result.status === 202 ? "Solicitud de alta guardada. Consulta su estado." :
            result.status > 0 && result.status < 500 ? "No se pudo solicitar el alta." : "No se sabe si se guardó la solicitud." });
      });
      if (me?.owner || !protectedIds.has(id)) line.append(button);
      else line.append(ES.ownerOnly.account);
      box.append(line);
    }
    section.append(box);
  }
  membershipControls(section, me, pending, lock, reload, membership);
  if (!local) await whatsappControls(section, me, pending, lock, reload, () => mine === generation);
  ready();
}

async function whatsappControls(section, me, pending, lock, reload, current) {
  const result = await call('/api/admin/whatsapp-binding');
  if (!current() || result.status === 404) return;
  const box = el('div', 'adm-block'); box.append(el('h3', undefined, 'Agente de WhatsApp'));
  box.append(el('p', 'adm-help', 'Vincula el número facilitado por la persona. Debe aceptar desde su propia sesión. El alta en WhatsApp se gestiona por separado.'));
  if (result.status !== 200 || !Array.isArray(result.body?.people)) {
    box.append(el('p', 'adm-status', 'No se pudo consultar el estado.')); section.append(box); return;
  }
  for (const person of result.body.people) {
    const row = el('div', 'adm-field-l'), name = person.name || person.person_id;
    row.append(el('strong', undefined, name));
    if (person.state) {
      row.append(el('span', undefined, ` · termina en ${person.last_four} · ${person.state === 'opted_in' ? 'aceptado' : person.state === 'unverified' ? 'pendiente de alta en WhatsApp' : 'pendiente de aceptación'}`));
      if (person.state === 'unverified') {
        const confirm = el('button', 'ok-btn is-sm', 'Confirmar alta en WhatsApp'); confirm.type = 'button'; confirm.disabled = pending || !me;
        confirm.addEventListener('click', async () => {
          if (!await ask(`Confirma que el alta de ${name} en WhatsApp ya se completó.`, 'Confirmar')) return;
          lock(); const r = await call('/api/admin/whatsapp-binding', { method: 'POST', csrf: me.csrf, body: { action: 'confirm', person_id: person.person_id, binding_id: person.binding_id, version: person.version } });
          reload({ settled: r.status > 0 && r.status < 500, message: r.status === 200 ? 'Alta confirmada. La persona debe aceptar.' : 'No se pudo confirmar el alta.' });
        }); row.append(confirm);
      }
      const remove = el('button', 'ok-btn is-sm', 'Revocar'); remove.type = 'button'; remove.disabled = pending || !me;
      remove.addEventListener('click', async () => {
        if (!await ask(`Revocar el acceso de ${name} al agente de WhatsApp?`, 'Revocar')) return;
        lock(); const r = await call('/api/admin/whatsapp-binding', { method: 'POST', csrf: me.csrf, body: { action: 'revoke', person_id: person.person_id } });
        reload({ settled: r.status > 0 && r.status < 500, message: r.status === 200 ? 'Acceso revocado.' : 'No se pudo revocar.' });
      }); row.append(remove);
    } else {
      const label = el('label', undefined, 'Número internacional'), input = el('input', 'adm-input');
      input.type = 'password'; input.autocomplete = 'off'; input.required = true; input.setAttribute('aria-label', `Número internacional de ${name}`);
      const save = el('button', 'ok-btn is-sm', 'Vincular'); save.type = 'button'; save.disabled = pending || !me;
      save.addEventListener('click', async () => {
        const sender = input.value.trim(); input.value = '';
        if (!/^\+[1-9][0-9]{7,14}$/.test(sender)) { input.setCustomValidity('Incluye el signo + y el código internacional.'); input.reportValidity(); input.setCustomValidity(''); return; }
        lock(); const r = await call('/api/admin/whatsapp-binding', { method: 'POST', csrf: me.csrf, body: { action: 'enroll', person_id: person.person_id, sender } });
        reload({ settled: r.status > 0 && r.status < 500, message: r.status === 200 ? 'Vínculo guardado. Confirma el alta en WhatsApp cuando esté terminada.' : 'No se pudo guardar el vínculo.' });
      }); label.append(input); row.append(label, save);
    }
    box.append(row);
  }
  section.append(box);
}

function membershipControls(section, me, pending, lock, reload, result) {
  if (result.status === 404) return;
  const box = el('div', 'adm-block');
  box.append(el('h3', undefined, 'Clasificación de personas'));
  if (result.status !== 200 || !Array.isArray(result.body?.people)) {
    box.append(el('p', 'adm-status', 'No se pudo consultar la clasificación.')); section.append(box); return;
  }
  const table = el('table', 'ok-table is-dense'), tbody = el('tbody');
  for (const person of result.body.people) {
    if (typeof person.user_id !== 'string' || ![null, 'team', 'client'].includes(person.member_type)) continue;
    const name = typeof person.name === 'string' && person.name && !person.name.includes('@') ? person.name : person.user_id;
    const row = el('tr'), heading = el('th', undefined, name), cell = el('td'), select = el('select');
    heading.scope = 'row';
    if (person.is_owner === true && person.member_type === 'team') {
      cell.textContent = ES.classification.owner;
      row.append(heading, cell); tbody.append(row); continue;
    }
    if (!me?.owner && person.owner_only !== false) {
      cell.textContent = ES.ownerOnly.classification[person.member_type ?? "unknown"] + " · " + ES.ownerOnly.account;
      row.append(heading, cell); tbody.append(row); continue;
    }
    select.setAttribute('aria-label', `Clasificación de ${name}`);
    select.append(new Option('Sin clasificar', '', person.member_type === null, person.member_type === null),
      new Option('Equipo', 'team', person.member_type === 'team', person.member_type === 'team'));
    if (person.is_owner === false) select.append(new Option('Invitada', 'client', person.member_type === 'client', person.member_type === 'client'));
    const save = el('button', 'ok-btn is-sm', 'Guardar'); save.type = 'button';
    const update = () => { save.disabled = pending || !me || !select.value || select.value === person.member_type; };
    select.disabled = pending || !me; select.addEventListener('change', update); update();
    save.addEventListener('click', async () => {
      const member_type = select.value; lock();
      const response = await call('/api/admin/membership', { method: 'PUT', csrf: me.csrf, body: { user_id: person.user_id, member_type } });
      reload({ settled: response.status > 0 && response.status < 500, message: response.status === 200 ? 'Clasificación actualizada.' : 'No se pudo confirmar la clasificación.' });
    });
    cell.append(select, save); row.append(heading, cell); tbody.append(row);
  }
  table.append(tbody); box.append(table); section.append(box);
}

async function invitations(section, me, options, protectedIds, pending, lock, reload, current) {
  const url = "/api/admin/invitations", response = await call(url);
  if (!current()) return;
  if (response.status === 404) return;
  // A subsection of «Altas y bajas», with its own notice: the state of the block (.adm-status) is only one.
  const block = el("div", "adm-invites"), title = el("h3", "adm-sub-t", "Invitaciones");
  block.append(title);
  if (response.status !== 200 || !Array.isArray(response.body?.invitations)) {
    block.append(el("p", "ok-alert is-bad", response.body?.error?.code === "mfa_required" ? ES.invitationsNeedFactor : "No se pueden cargar las invitaciones ahora."));
    section.append(block); return;
  }
  const form = el("form", "adm-inv-form"), nameInput = el("input", "adm-input"), emailInput = el("input", "adm-input"), roleInput = el("select"), submit = el("button", "ok-btn is-primary is-sm", "Invitar");
  nameInput.name = "nombre"; nameInput.required = true; nameInput.maxLength = 150; nameInput.autocomplete = "name";
  emailInput.name = "correo"; emailInput.type = "email"; emailInput.required = true; emailInput.maxLength = 254; emailInput.autocomplete = "email";
  roleInput.required = true; roleInput.setAttribute("aria-label", "Rol de la invitación"); roleInput.append(new Option("Elige un rol", ""));
  for (const option of options) roleInput.append(new Option(option.label, option.id));
  for (const [text, input] of [["Nombre", nameInput], ["Correo", emailInput], ["Rol", roleInput]]) {
    const label = el("label", "adm-field-l"); label.append(el("span", "adm-label", text), input); form.append(label);
  }
  submit.type = "submit"; submit.disabled = pending || !me; form.append(submit);
  form.addEventListener("submit", async event => {
    event.preventDefault();
    lock();
    const result = await call(url, { method: "POST", csrf: me.csrf,
      body: { nombre: nameInput.value.trim(), correo: emailInput.value.trim().toLowerCase(), role: roleInput.value } });
    reload({ settled: result.status > 0 && result.status < 500, message: result.status === 202 ? "Invitación registrada. Consulta su estado abajo."
      : result.status > 0 && result.status < 500 ? "No se pudo crear la invitación; revisa los datos y si el correo ya existe." : "No se sabe si se creó la invitación." });
  });
  block.append(form);
  const list = el("ul", "adm-inv-list");
  const states = { pending: "Pendiente de envío", sent: "Enviada", completed: ES.invitationCompleted, resend_pending: "Pendiente de reenvío",
    cancel_pending: "Pendiente de anulación", cancelled: "Anulada", rejected: "Necesita atención" };
  for (const row of response.body.invitations) {
    if (!row || typeof row.id !== "string" || typeof row.name !== "string" || typeof row.email !== "string" || !states[row.state]) continue;
    // A row like those of the tables: person and address, state and actions, in columns. The whole sentence («name ·
    // address · state») is still in a single element; the second «·» is not seen, the state goes in its column.
    const item = el("li"), text = el("span", "adm-inv-text"), who = el("span", "adm-inv-who"), state = el("span", "adm-state", states[row.state]);
    who.append(el("span", "adm-inv-name", row.name), el("span", "adm-inv-sep", " · "), el("span", "adm-inv-mail", row.email));
    state.dataset.state = row.state;
    text.append(who, el("span", "adm-visually-hidden", " · "), state);
    const acts = el("span", "adm-acts");
    item.append(text, acts);
    if (me && !me.owner && (protectedIds.has(row.user_id) || ownRowLocked(me, row.role))) {
      acts.className = "adm-inv-locked";
      acts.textContent = ES.ownerOnly.account;
      list.append(item); continue;
    }
    for (const [action, label, allowed] of [["resend", "Reenviar", row.state === "sent"],
      // At the limit of attempts: it tries again what did not go out, with the counter at zero.
      ["retry", "Reintentar", row.state === "rejected" && row.retryable === true],
      ["cancel", "Anular", ["pending", "sent", "resend_pending", "cancel_pending", "rejected"].includes(row.state)]]) {
      if (!allowed) continue;
      const button = el("button", "ok-btn is-sm", label); button.type = "button"; button.disabled = pending || !me;
      button.setAttribute("aria-label", `${label} invitación de ${row.name}`);
      button.addEventListener("click", async () => {
        if (!await ask(`${label} la invitación de ${row.name}?`, label)) return;
        lock();
        const result = await call(`${url}/${encodeURIComponent(row.id)}/${action}`, { method: "POST", body: {}, csrf: me.csrf });
        reload({ settled: result.status > 0 && result.status < 500, message: result.status === 202 ? "Solicitud guardada."
          : result.status > 0 && result.status < 500 ? "No se pudo completar la solicitud." : "No se sabe si se guardó la solicitud." });
      });
      acts.append(button);
    }
    list.append(item);
  }
  block.append(list.children.length ? list : el("p", "ok-state", "Todavía no hay invitaciones."));
  section.append(block);
}

// Clients: the guests apart from the team and their settings, kept by the BFF (oiksys.config.v1,
// group «clientes»). Only what changes is sent, with the version that was read. While it writes it cannot be edited,
// and if it is not known whether the write finished, read-only until «Comprobar».
let clientsGeneration = 0;
async function clients(section, me, notice = "", pending = false) {
  const mine = ++clientsGeneration;
  const status = el("p", "adm-status", pending ? notice + " " + PENDING : notice); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", invited("Clientes", "Personas invitadas")),
    el("p", "adm-help", local ? ES.local.clients : `${invited("Los clientes invitados", "Las personas invitadas")} en Plane, aparte del equipo. Aquí se decide si entran en ${BRAND}; sus proyectos se comparten en Plane.`), status);
  let check = null;
  if (pending) {
    check = el("button", "ok-btn is-sm", "Comprobar"); check.type = "button"; check.disabled = true;
    check.addEventListener("click", () => { check.disabled = true; clients(section, me, "Comprobado de nuevo."); });
    status.after(check);
  }
  const [list, config] = await Promise.all([call(CLIENTS_URL), call(CONFIG_URL)]);
  if (mine !== clientsGeneration) return;
  let parsed = null;
  try { if (config.status === 200) parsed = parseConfig(config.body, "clientes"); } catch {}
  if (parsed?.settings.length) {
    const draft = Object.fromEntries(parsed.settings.map(s => [s.key, s.value]));
    const save = el("button", "ok-btn is-primary is-sm", "Guardar"); save.type = "button";
    const editable = parsed.canEdit && Boolean(me) && !pending, inputs = [];
    const changed = () => { save.disabled = !editable || !Object.keys(changes(parsed.settings, draft)).length; };
    for (const setting of parsed.settings) {
      const box = el("div", "adm-field"), label = el("label", "adm-switch"), input = el("input");
      input.type = "checkbox"; input.checked = draft[setting.key] === true; input.disabled = !editable; inputs.push(input);
      input.addEventListener("change", () => { draft[setting.key] = input.checked; changed(); });
      label.append(input, el("span", "adm-label", setting.label)); box.append(label);
      if (setting.help) box.append(el("p", "adm-help", setting.help));
      section.append(box);
    }
    if (!local) section.append(el("p", "adm-help", CUT_NOW));
    save.addEventListener("click", async () => {
      for (const node of [save, ...inputs]) node.disabled = true;
      status.textContent = "Guardando…";
      const result = await call(CONFIG_URL, { method: "PUT", body: putBody(parsed.version, changes(parsed.settings, draft)), csrf: me.csrf });
      const outcome = configOutcome(result.status, result.body);
      return clients(section, me, outcome.message, !outcome.settled);
    });
    changed();
    const foot = el("div", "adm-foot"); foot.append(save); section.append(foot);
  } else if (!notice) status.textContent = message(config.status === 200 ? 503 : config.status || 503);
  if (check) check.disabled = false;
  let rows;
  try {
    if (list.status !== 200) throw new Error();
    rows = parseClients(list.body);
  } catch { section.append(el("p", "adm-status", list.status === 403 ? message(403) : invited("La lista de clientes no está disponible ahora.", "La lista de personas invitadas no está disponible ahora."))); return; }
  if (!rows.length) { section.append(el("p", "adm-help", invited("Todavía no ha entrado ningún cliente.", "Todavía no ha entrado ninguna persona invitada."))); return; }
  const table = el("table", "ok-table is-dense"), thead = el("thead"), head = el("tr"), body = el("tbody");
  const th = el("th", undefined, invited("Cliente", "Persona")); th.scope = "col"; head.append(th); thead.append(head); table.append(thead, body);
  for (const row of rows) { const tr = el("tr"), name = el("th", undefined, row.name); name.scope = "row"; tr.append(name); body.append(tr); }
  const wrap = el("div", "ok-table-wrap adm-table-wrap"); wrap.append(table); section.append(wrap);
}

// Roles and sections (oiksys.access.v1): a level per role and section; everything is saved together with its version. An
// uncertain write leaves the block read-only until «Comprobar», as in «Altas y bajas» and «Clientes».
let accessGeneration = 0;
async function access(section, me, notice = "", pending = false) {
  const mine = ++accessGeneration;
  const status = el("p", "adm-status", pending ? notice + " " + PENDING : notice); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", "Roles y secciones"),
    el("p", "adm-help", "Qué ve cada rol en las secciones que sirve la aplicación. Vale desde la siguiente petición de cada persona."),
    status);
  let check = null;
  if (pending) {
    check = el("button", "ok-btn is-sm", "Comprobar"); check.type = "button"; check.disabled = true;
    check.addEventListener("click", () => { check.disabled = true; access(section, me, "Comprobado de nuevo."); });
    status.after(check);
  }
  const result = await call(ACCESS_URL);
  if (mine !== accessGeneration) return;
  if (check) check.disabled = false;
  let read;
  try { if (result.status !== 200) throw new Error(); read = parseAccess(result.body); }
  catch { if (!notice) status.textContent = result.status === 403 ? message(403) : "El acceso por rol no está disponible ahora."; return; }
  const draft = structuredClone(read.access), editable = Boolean(me) && !pending, selects = [];
  const save = el("button", "ok-btn is-primary is-sm", "Guardar"); save.type = "button";
  const changed = () => { save.disabled = !editable || !accessChanges(read, draft).length; };
  const table = el("table", "ok-table is-dense"), thead = el("thead"), head = el("tr"), body = el("tbody");
  const corner = el("th", undefined, "Rol"); corner.scope = "col"; head.append(corner);
  // First the sections that are edited here and, after a line, the modules, fixed, with the level and its dot of
  // colour. Only the order of the columns changes: what is read and what is saved is still read.sections.
  const columns = [...read.sections.filter(s => s.editable), ...read.sections.filter(s => !s.editable)];
  for (const s of columns) { const th = el("th", s.editable ? undefined : "adm-fixed", s.label); th.scope = "col"; head.append(th); }
  thead.append(head); table.append(thead, body);
  for (const role of read.roles) {
    const tr = el("tr"), name = el("th", undefined, role.label); name.scope = "row"; tr.append(name);
    const locked = ownRowLocked(me, role.id);
    for (const s of columns) {
      if (!s.editable) { const td = el("td", "adm-fixed"), level = el("span", "adm-level", LEVEL[draft[role.id][s.id]]); level.dataset.level = draft[role.id][s.id]; td.append(level); tr.append(td); continue; }
      const td = el("td"), select = el("select");
      select.setAttribute("aria-label", `${role.label}, ${s.label}`);
      for (const [value, label] of Object.entries(LEVEL)) { const option = el("option", undefined, label); option.value = value; select.append(option); }
      select.value = draft[role.id][s.id]; select.disabled = !editable || locked; selects.push(select);
      select.addEventListener("change", () => { draft[role.id][s.id] = select.value; changed(); });
      td.append(select); tr.append(td);
    }
    body.append(tr);
  }
  const wrap = el("div", "ok-table-wrap adm-table-wrap"); wrap.append(table);
  section.append(el("p", "adm-help", local ? ES.local.fixed : FIXED_NOTE));
  if (me && !me.owner) section.append(el("p", "adm-help", me.adminRoles ? ES.ownerOnly.access : ES.ownerOnly.unavailable));
  section.append(wrap);
  save.addEventListener("click", async () => {
    for (const node of [save, ...selects]) node.disabled = true;
    status.textContent = "Guardando…";
    const put = await call(ACCESS_URL, { method: "PUT", body: { version: read.version, changes: accessChanges(read, draft) }, csrf: me.csrf });
    const outcome = accessOutcome(put.status, put.body);
    return access(section, me, outcome.message, !outcome.settled);
  });
  changed();
  const foot = el("div", "adm-foot"); foot.append(save); section.append(foot);
}

// Permissions (oiksys.permisos.v1): the template of each role and the exceptions of each person, by app, action and
// clients. Several changes (of several roles or people) can be prepared and are saved together with their version. An
// uncertain write leaves the block read-only until «Comprobar», like the others.
const KIND_LABEL = { none: "Nada", all: clientText("Todos los clientes"), some: clientText("Algunos clientes") };
const APP_NOTE = { mcp: ES.connectorPermission, [LIST]: local ? ES.local.directoryPermission : ES.directoryPermission };
let permissionsGeneration = 0, refreshPeople;
const permissionsView = { mode: "rol", role: null, person: null, agent: null };
async function permissions(section, me, session, notice = "", pending = false) {
  const mine = ++permissionsGeneration, peopleAtRead = generation;
  if (refreshPeople) section.removeEventListener("adm:open", refreshPeople);
  const status = el("p", "adm-status", pending ? notice + " " + PENDING : notice); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", "Permisos"),
    el("p", "adm-help", local ? ES.local.permissions : clientText("Qué puede hacer cada persona en cada aplicación y con qué clientes. El rol es la plantilla; a una persona se le puede dar o quitar algo aparte. Lo que no se da, no se puede.")),
    status);
  let check = null;
  if (pending) {
    check = el("button", "ok-btn is-sm", "Comprobar"); check.type = "button"; check.disabled = true;
    check.addEventListener("click", () => { check.disabled = true; permissions(section, me, session, "Comprobado de nuevo."); });
    status.after(check);
  }
  const [result, roles, registry] = await Promise.all([call(PERMISSIONS_URL), call(ROLES_URL), call("/api/admin/client-registry")]);
  if (mine !== permissionsGeneration) return;
  if (check) check.disabled = false;
  let read, people = null;
  try { if (result.status !== 200) throw new Error(); read = parsePermissions(result.body); }
  catch { if (!notice) status.textContent = result.status === 403 ? message(403) : "Los permisos no están disponibles ahora."; return; }
  try { if (roles.status === 200) people = parseRoles(roles.body).filter(u => !u.guest).sort((a, b) => a.name.localeCompare(b.name, "es")); } catch {}
  const peopleKnown = people !== null; people ??= [];
  let projects;
  try { if (registry.status !== 200) throw new Error(); projects = parseRegistryClients(registry.body); }
  catch { status.textContent = clientText("El registro de clientes no está disponible ahora. Vuelve a cargar para editar permisos."); return; }
  if (local) {
    // Built-in entries come from the page. The live catalogue also includes applications without a menu or grants.
    const installed = new Set([...main.dataset.apps.split(" "), ...Object.keys(result.body.action_labels ?? {})]);
    // Keep an existing exception or template editable, even when its module has since been removed.
    const configured = id => [read.templates, read.exceptions, read.agent_grants].some(tree =>
      Object.values(tree).some(row => Object.hasOwn(row, id)));
    // The permission of the agents does not count as configured, because every role starts with it: it shows only where
    // their door is open. Hidden, saving the others leaves it as it is.
    read.apps = read.apps.filter(app => app.id !== "plane" && (installed.has(app.id) || (app.id !== "mcp" && configured(app.id))));
  }
  // The list that is the limit of the others goes before them.
  read.apps.sort((a, b) => (b.id === LIST) - (a.id === LIST));
  const listLabel = read.apps[0]?.id === LIST ? read.apps[0].label : null;
  const names = new Map(projects.map(p => [p.id, p.name])), owners = new Map(projects.flatMap(p => p.projects.map(project => [project, p.id])));
  const roleName = new Map(read.roles.map(r => [r.id, r.label]));
  const draft = structuredClone({ team_default: read.team_default, templates: read.templates, exceptions: read.exceptions, agent_grants: read.agent_grants, herramientas_roles: read.herramientas_roles, herramientas_personas: read.herramientas_personas }), editable = Boolean(me) && !pending;
  // Cells in «Algunos clientes», even if none is ticked yet: like this they do not return to «Nada» on painting again.
  const openSome = new Set(), openNames = new Set();
  permissionsView.role = read.roles.some(r => r.id === permissionsView.role) ? permissionsView.role : read.roles[0]?.id ?? null;
  permissionsView.agent = read.agents.some(a => a.agent_id === permissionsView.agent) ? permissionsView.agent : read.agents[0]?.agent_id ?? null;
  permissionsView.person = people.some(u => u.id === permissionsView.person) ? permissionsView.person : people[0]?.id ?? null;

  const save = el("button", "ok-btn is-primary is-sm", "Guardar"), discard = el("button", "ok-btn is-sm", "Descartar");
  save.type = discard.type = "button";
  const pendingNote = el("p", "adm-help adm-perm-pending"); pendingNote.setAttribute("aria-live", "polite");
  const addClient = local ? el("button", "ok-btn is-sm", ES.local.addClient) : null;
  // An invitation or promotion in the accounts tab changes who can be edited. Keep any unsaved grants.
  refreshPeople = () => {
    if (!pending && peopleAtRead !== generation && !permissionChanges(read, draft).length) permissions(section, me, session);
  };
  section.addEventListener("adm:open", refreshPeople);
  const changed = () => {
    const n = permissionChanges(read, draft).length;
    if (addClient) addClient.disabled = !editable || n !== 0;
    save.disabled = discard.disabled = !editable || !n;
    save.textContent = n ? `Guardar ${n} ${n === 1 ? "cambio" : "cambios"}` : "Guardar";
    pendingNote.textContent = n ? "Hay cambios sin guardar. Se guardan todos juntos, también los de otros roles o personas." : "";
  };

  // Bar: by role or by person, and whom.
  const bar = el("div", "adm-perm-bar"), modes = el("div", "ok-seg"), pick = el("select", "adm-perm-pick");
  modes.setAttribute("role", "group"); modes.setAttribute("aria-label", "Ver permisos");
  const modeButtons = Object.entries({ rol: "Por rol", persona: "Por persona", ...(!local || read.agents.length ? { agente: ES.agentPermissions.mode } : {}) }).map(([id, label]) => {
    const b = el("button", undefined, label); b.type = "button"; b.dataset.mode = id; modes.append(b);
    b.addEventListener("click", () => { permissionsView.mode = id; paint(); });
    return b;
  });
  pick.addEventListener("change", () => { permissionsView[permissionsView.mode === "rol" ? "role" : permissionsView.mode === "agente" ? "agent" : "person"] = pick.value; paint(); });
  bar.append(modes, pick);
  const summary = el("p", "adm-perm-who"), grid = el("div", "adm-perm-grid"), outside = el("div");
  section.append(outside, bar, summary, grid, pendingNote);
  if (!projects.length) section.append(el("p", "adm-help", clientText(agree("No hay clientes activos en el registro para elegir uno a uno.", "No hay clientes activos en el registro para elegir una a una."))));

  // A sentence with how many they are, and each one leads to what they have. More than five open apart: nobody reads twenty.
  function told(id, text, rows) {
    const box = el("div", "adm-perm-warn adm-perm-told"), list = el("ul");
    box.append(el("p", undefined, text));
    for (const { kind, key, name, detail } of rows) {
      const row = el("li"), open = el("button", "ok-link", name); open.type = "button";
      open.addEventListener("click", () => {
        permissionsView.mode = kind; permissionsView[kind === "rol" ? "role" : "person"] = key; paint();
        const first = document.getElementById(`perm-${kind}-${LIST}-leer`);
        (!first || first.disabled ? pick : first).focus();
      });
      row.append(open); if (detail) row.append(el("span", undefined, detail)); list.append(row);
    }
    if (rows.length > 5) {
      const more = el("details", "ok-more"); more.open = openNames.has(id);
      more.addEventListener("toggle", () => { more.open ? openNames.add(id) : openNames.delete(id); });
      more.append(el("summary", undefined, ES.limit.see(rows.length)), list); box.append(more);
    } else if (rows.length) box.append(list);
    return box;
  }
  const clientName = id => id === "*" ? clientText("todos los clientes") : names.get(owners.get(id) ?? id) ?? phrase`cliente ${id.slice(0, 8)}`;

  // A cell: selector of scope and, with «Algunos clientes», the list to tick.
  function cell(kind, key, app, action, locked) {
    const box = el("div", "adm-perm-cell"), id = `perm-${kind}-${app.id}-${action}`;
    const label = el("label", "adm-perm-action", app.labels?.[action] ?? ACTION_LABEL[action]); label.htmlFor = id;
    const select = el("select"); select.id = id;
    const tree = kind === "rol" ? draft.templates : kind === "agente" ? draft.agent_grants : draft.exceptions, current = tree[key]?.[app.id]?.[action];
    const role = people.find(u => u.id === key)?.role, effective = kind === "persona" ? effectiveScope(draft, role, key, app.id, action) : null;
    const given = effective ? effective.value : current ?? [];
    // An agent of the company has no list: what it is given is its own.
    const list = listLabel && app.por_cliente && app.id !== LIST && kind !== "agente" ? listOf(draft, kind, key, role) : "*", limited = withinList(given, list, owners);
    if (kind === "persona") select.append(new Option("Como su rol", "inherit"));
    for (const k of app.por_cliente ? ["none", "all", "some"] : ["none", "all"]) select.append(new Option(app.por_cliente ? KIND_LABEL[k] : k === "all" ? "Sí" : "No", k));
    const open = `${kind}:${cellKey(key, app.id, action)}`;
    select.value = cellChoice(kind, current, openSome.has(open));
    const someOption = [...select.options].find(o => o.value === "some");
    if (someOption && !projects.length && select.value !== "some") someOption.disabled = true;
    select.disabled = !editable || locked;
    box.append(label, select);
    if (effective) {
      const line = el("p", "adm-perm-eff"), chip = el("span", "adm-chip is-" + effective.source, SOURCE_LABEL[effective.source]);
      line.append(chip, " " + (app.por_cliente ? scopeLabel(limited.value, names) : effective.value === "*" ? "sí" : "no"));
      box.append(line);
    }
    if (kind === "persona" && read.invalid.has(cellKey(key, app.id, action)) && !draft.touched?.has(cellKey(key, app.id, action)))
      box.append(el("p", "adm-perm-warn", "Esta excepción no se entiende y ahora deniega. Elige un valor y guarda para repararla."));
    if (list !== "*" && (given === "*" || limited.outside.length))
      box.append(el("p", "adm-perm-warn", !list.length ? ES.limit.empty(listLabel) : given === "*" ? ES.limit.all(listLabel, list.length)
        : ES.limit.outside(listLabel, limited.outside.map(clientName))));
    if (app.id === LIST && select.value === "some") box.append(el("p", "adm-help", ES.limit.later));
    if (select.value === "some") {
      const list = el("fieldset", "adm-perm-clients"), legend = el("legend", "adm-visually-hidden", phrase`Clientes para ${app.label}, ${app.labels?.[action] ?? ACTION_LABEL[action]}`);
      list.append(legend);
      const chosen = new Set(Array.isArray(current) ? current : []);
      const options = [...projects, ...[...chosen].filter(id => !names.has(id)).map(id => ({ id, name: phrase`cliente ${id.slice(0, 8)}` }))];
      for (const project of options) {
        const row = el("label", "adm-perm-client"), input = el("input"); input.type = "checkbox"; input.checked = chosen.has(project.id);
        input.id = `${id}-${project.id}`;
        input.disabled = select.disabled;
        input.addEventListener("change", () => {
          input.checked ? chosen.add(project.id) : chosen.delete(project.id);
          openSome.add(open);
          setScope(draft, kind, key, app.id, action, [...chosen]); changed(); paint(true);
        });
        row.append(input, el("span", undefined, project.name)); list.append(row);
      }
      box.append(list);
    }
    select.addEventListener("change", () => {
      select.value === "some" ? openSome.add(open) : openSome.delete(open);
      // Taking one client away from somebody who has forty is one tick: the list starts with what they have now.
      const value = choiceValue(kind, select.value, current, app.id === LIST ? given === "*" ? projects.map(p => p.id) : given : []);
      setScope(draft, kind, key, app.id, action, value);
      changed(); paint(true);
    });
    return box;
  }

  function paint(keepFocus = false) {
    const focused = keepFocus ? document.activeElement?.id : null;
    const mode = permissionsView.mode;
    for (const b of modeButtons) b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    pick.replaceChildren(...(mode === "rol" ? read.roles.map(r => new Option(r.label, r.id))
      : mode === "agente" ? read.agents.map(a => new Option(a.name + (a.state === "paused" ? ES.agentPermissions.paused : ""), a.agent_id)) : people.map(u => new Option(u.name + (u.owner ? " · propietario" : ""), u.id))));
    const key = mode === "rol" ? permissionsView.role : mode === "agente" ? permissionsView.agent : permissionsView.person;
    pick.value = key ?? ""; pick.setAttribute("aria-label", mode === "rol" ? "Rol" : mode === "agente" ? ES.agentPermissions.agent : "Persona");
    grid.replaceChildren(); outside.replaceChildren();
    const missing = outsideList(draft, read.apps, people, owners), roles = missing.filter(one => one.kind === "rol").length;
    if (missing.length) outside.append(told("given", ES.limit.given(listLabel, roles, missing.length - roles), missing.map(({ kind, key, clients, apps }) => ({ kind, key,
      name: kind === "rol" ? ES.limit.role(roleName.get(key) ?? key) : people.find(u => u.id === key).name, detail: ES.limit.where(clients.map(clientName), apps) }))));
    if (!key) { summary.textContent = mode === "rol" ? "No hay roles que editar." : mode === "agente" ? ES.agentPermissions.none : "No hay personas del equipo."; return; }
    const person = people.find(u => u.id === key), locked = permissionsLocked(me, mode, key, person);
    summary.textContent = mode === "rol"
      ? `Plantilla de ${roleName.get(key)}: lo que tiene cada persona con este rol, salvo sus excepciones.`
      : mode === "agente" ? ES.agentPermissions.summary : `${person.name} · ${person.role ? "rol " + (roleName.get(person.role) ?? person.role) : "sin rol confirmado"}. «Como su rol» quita la excepción.`;
    if (locked && me) summary.append(el("span", "adm-perm-lock", " " + (!me.adminRoles ? ES.ownerOnly.unavailable :
      mode === "rol" ? ES.ownerOnly.role : key === me.id ? ES.ownerOnly.self : ES.ownerOnly.person)));
    for (const app of read.apps.filter(app => mode !== "agente" || app.agent)) {
      const row = el("div", "adm-perm-app"), head = el("div", "adm-perm-name"); row.dataset.app = app.id;
      head.append(el("h3", "adm-perm-t", app.label));
      if (APP_NOTE[app.id]) head.append(el("p", "adm-help", APP_NOTE[app.id]));
      if (app.id === "mcp" && read.apps.some(other => !["mcp", "context"].includes(other.id) && ES.agents.apps[other.id])) head.append(el("p", "adm-help", ES.connectorOpensMore));
      row.append(head);
      for (const action of mode === "agente" ? ["leer"] : (app.actions ?? read.actions)) row.append(cell(mode, key, app, action, locked));
      // The list of a role is about to change: whoever has one of their own keeps it, and is named before saving.
      if (mode === "rol" && app.id === LIST && JSON.stringify(read.templates[key]?.[LIST]) !== JSON.stringify(draft.templates[key]?.[LIST])) {
        const own = people.filter(u => u.role === key && ownsList(draft, u.id));
        if (!peopleKnown || own.length) row.append(told("own", peopleKnown ? ES.limit.own(own.length) : ES.limit.ownUnknown, own.map(u => ({ kind: "persona", key: u.id, name: u.name }))));
      }
      grid.append(row);
    }
    if (mode === "agente") return;
    if (read.herramientas.length) grid.append(el("h3", "adm-perm-t", "Herramientas"));
    for (const tool of read.herramientas) {
      const row = el("div", "adm-perm-app"), head = el("div", "adm-perm-name"), box = el("div", "adm-perm-cell");
      head.append(el("h3", "adm-perm-t", tool.titulo), el("p", "adm-help", `${tool.nombre} · ${{ published: "Publicada", unpublished: "Sin publicar", retired: "Retirada", orphan: "Sin vincular" }[tool.state]}`)); row.append(head);
      const label = el("label", "adm-perm-action", "Usar"), select = el("select");
      select.id = `perm-${mode}-herramienta-${tool.id}`; label.htmlFor = select.id;
      const field = mode === "rol" ? "herramientas_roles" : "herramientas_personas", tree = draft[field];
      const current = tree[key]?.[tool.id];
      if (mode === "persona") select.append(new Option("Como su rol", "inherit"));
      select.append(new Option("No", "no"), new Option("Sí", "yes"));
      if (tool.state !== "published") select.append(new Option("Retirar concesión", "clear"));
      select.value = current === undefined ? mode === "persona" ? "inherit" : "no" : current ? "yes" : "no";
      select.disabled = !editable || locked;
      if (tool.state !== "published") {
        select.querySelector('option[value="yes"]').disabled = true;
        if (mode === "persona") select.querySelector('option[value="no"]').disabled = true;
      }
      select.addEventListener("change", () => {
        if (select.value === "inherit" || select.value === "clear" || (mode === "rol" && select.value === "no")) delete tree[key]?.[tool.id];
        else (tree[key] ??= {})[tool.id] = select.value === "yes";
        changed(); paint(true);
      });
      box.append(label, select);
      if (mode === "persona") {
        const inherited = person?.role ? draft.herramientas_roles[person.role]?.[tool.id] : undefined;
        const source = current !== undefined ? "persona" : inherited !== undefined ? "rol" : "ninguna";
        const line = el("p", "adm-perm-eff"), chip = el("span", "adm-chip is-" + source, SOURCE_LABEL[source]);
        line.append(chip, " " + ((current ?? inherited) === true ? "sí" : "no")); box.append(line);
      }
      row.append(box); grid.append(row);
    }
    if (focused) document.getElementById(focused)?.focus();
  }

  discard.addEventListener("click", () => { draft.templates = structuredClone(read.templates); draft.exceptions = structuredClone(read.exceptions); draft.agent_grants = structuredClone(read.agent_grants); draft.herramientas_roles = structuredClone(read.herramientas_roles); draft.herramientas_personas = structuredClone(read.herramientas_personas); draft.touched = new Set(); openSome.clear(); changed(); paint(); });
  save.addEventListener("click", async () => {
    section.querySelectorAll("button, select, input").forEach(node => { node.disabled = true; });
    status.textContent = "Guardando…";
    const put = await call(PERMISSIONS_URL, { method: "PUT", body: { version: read.version, changes: permissionChanges(read, draft) }, csrf: me.csrf });
    const outcome = permissionsOutcome(put.status, put.body);
    return permissions(section, me, session, outcome.message, !outcome.settled);
  });
  const foot = el("div", "adm-foot"); foot.append(discard, save); section.append(foot);
  if (addClient) {
    const t = ES.local, details = el("details", "ok-more"), form = el("form", "ok-app-actions");
    const list = el("ul"), label = el("label", "adm-label", t.clientName), input = el("input", "adm-input");
    for (const project of projects) list.append(el("li", undefined, project.name));
    input.maxLength = 200; input.required = true; input.disabled = !editable;
    label.append(input); form.append(label, addClient);
    details.append(el("summary", undefined, t.registry), list, el("p", "adm-help", t.registryHelp), form);
    section.append(details);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (addClient.disabled || !editable) return;
      const name = input.value.trim();
      if (!name || name.includes("@")) { status.textContent = t.clientInvalid; return; }
      section.querySelectorAll("button, select, input").forEach(node => { node.disabled = true; });
      const result = await call("/api/admin/client-registry", { method: "POST", csrf: me.csrf, body: { name } });
      const message = result.status === 201 ? t.clientAdded(name) : result.status === 400 ? t.clientInvalid : t.clientFailed;
      await permissions(section, me, session, message, result.status === 0 || result.status >= 500);
    });
  }
  paint(); changed();
}

// Jev analysis: the switches are settings of the BFF (oiksys.config.v1, group «jev»), which the producer of
// the host reads at the start of each pass; the spending and the limits, the last state it left
// (oiksys.jev-lectura.v1). After more than 26 h no figures are shown. Saving follows the same way as Clients: the
// version that was read, and «Comprobar» if it is not known.
let jevGeneration = 0;
async function jevSection(section, me, notice = "", pending = false) {
  const mine = ++jevGeneration;
  const status = el("p", "adm-status", pending ? notice + " " + PENDING : notice); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", "Análisis de anuncios"),
    el("p", "adm-help", "El análisis automático de los anuncios, por la mañana y por la tarde: qué mira y cuánto lleva gastado. Los cambios valen desde la pasada siguiente."), status);
  let check = null;
  if (pending) {
    check = el("button", "ok-btn is-sm", "Comprobar"); check.type = "button"; check.disabled = true;
    check.addEventListener("click", () => { check.disabled = true; jevSection(section, me, "Comprobado de nuevo."); });
    status.after(check);
  }
  const [config, read] = await Promise.all([call(CONFIG_URL), call(JEV_URL)]);
  if (mine !== jevGeneration) return;
  if (config.status === 403 || read.status === 403) { status.textContent = message(403); return; }
  let parsed = null;
  try { if (config.status === 200) parsed = parseConfig(config.body, "jev"); } catch {}
  const jev = read.status === 200 ? parseJev(read.body) : null;
  const currentSettings = parsed && Object.fromEntries(parsed.settings.map(s => [s.key.replace("jev.", ""), s.value]));
  const notices = el("ul", "jev-avisos");
  for (const item of jevNotices(jev?.state, currentSettings)) { const li = el("li", "jev-aviso", item.text); li.dataset.nivel = item.level; notices.append(li); }
  if (notices.children.length) section.append(notices);
  if (parsed?.settings.length) {
    const draft = Object.fromEntries(parsed.settings.map(s => [s.key, s.value]));
    const save = el("button", "ok-btn is-primary is-sm", "Guardar"); save.type = "button";
    const editable = parsed.canEdit && Boolean(me) && !pending, inputs = [];
    const sync = () => {
      // The video frames depend on the images: with no images, the box is switched off and cannot be ticked.
      const frames = inputs.find(i => i.name === "jev.fotogramas");
      if (frames) { frames.disabled = !editable || draft["jev.imagenes"] !== true; if (frames.disabled && draft["jev.imagenes"] !== true) { frames.checked = false; draft["jev.fotogramas"] = false; } }
      save.disabled = !editable || !Object.keys(changes(parsed.settings, draft)).length;
    };
    const box = el("div", "jev-switches");
    for (const setting of parsed.settings) {
      const field = el("div", "adm-field"), label = el("label", "adm-switch"), input = el("input");
      input.type = "checkbox"; input.name = setting.key; input.checked = draft[setting.key] === true; input.disabled = !editable; inputs.push(input);
      input.addEventListener("change", () => { draft[setting.key] = input.checked; sync(); });
      label.append(input, el("span", "adm-label", setting.label)); field.append(label);
      if (setting.help) field.append(el("p", "adm-help", setting.help));
      box.append(field);
    }
    const foot = el("div", "adm-foot"); foot.append(save);
    section.append(box, foot);
    save.addEventListener("click", async () => {
      for (const node of [save, ...inputs]) node.disabled = true;
      status.textContent = "Guardando…";
      const result = await call(CONFIG_URL, { method: "PUT", body: putBody(parsed.version, changes(parsed.settings, draft)), csrf: me.csrf });
      const outcome = configOutcome(result.status, result.body);
      return jevSection(section, me, result.status === 200 ? "Guardado. Vale desde la pasada siguiente." : outcome.message, !outcome.settled);
    });
    sync();
  } else if (!notice) status.textContent = message(config.status === 200 ? 503 : config.status || 503);
  if (check) check.disabled = false;
  const spending = el("div", "jev-gasto");
  section.append(spending);
  if (!jev) { spending.append(el("p", "adm-status", "El estado del productor no está disponible ahora.")); return; }
  if (!jev.state) {
    const empty = el("div", "ok-state"); empty.append(el("b", undefined, "Sin datos recientes del productor"), el("span", undefined, noDataMessage(jev)));
    spending.append(empty, el("p", "adm-help", CAPS_NOTE)); return;
  }
  const { budgets, experiments } = jevRows(jev.state);
  const renderTable = (title, rows, limitLabel) => {
    const wrap = el("div", "ok-table-wrap adm-table-wrap"), table = el("table", "ok-table is-dense jev-table"), thead = el("thead"), head = el("tr"), body = el("tbody");
    // The title goes outside the box, as a subtitle; the caption stays for the screen reader.
    table.append(el("caption", "adm-visually-hidden", title));
    for (const [text, cls] of [[title === "Presupuestos" ? "Presupuesto" : "Experimento"], ["Gastado", "ok-num"], [limitLabel, "ok-num"], ["Queda", "ok-num"], ["Uso", "jev-uso-h"]]) {
      const th = el("th", cls, text); th.scope = "col"; head.append(th);
    }
    thead.append(head); table.append(thead, body);
    for (const row of rows) {
      const tr = el("tr"), name = el("th", undefined, row.label); name.scope = "row"; tr.dataset.nivel = row.level;
      if (row.cap !== null && row.cap !== undefined && row.period !== "total") name.append(el("span", "jev-techo", "Techo del código: " + usd(row.cap)));
      if (row.period === "total") name.append(el("span", "jev-techo", "Techo del código, en total"));
      const bar = el("span", "jev-bar"), fill = el("span", "jev-fill"); bar.setAttribute("aria-hidden", "true");
      fill.style.setProperty("--jev-p", String(row.ratio)); bar.append(fill);
      const usage = el("td", "jev-uso"); usage.append(bar, el("span", "jev-pct ok-num", row.level === "cero" ? "sin presupuesto" : Math.round(row.ratio * 100) + " %"));
      tr.append(name, el("td", "ok-num", usd(row.spent)), el("td", "ok-num", usd(row.limit)), el("td", "ok-num", usd(row.remaining)), usage);
      body.append(tr);
    }
    phoneRows?.(table);
    wrap.append(table);
    const block = el("div", "jev-bloque"); block.append(el("h3", "adm-sub-t", title), wrap); return block;
  };
  if (budgets.length) spending.append(renderTable("Presupuestos", budgets, "Límite"));
  if (experiments.length) spending.append(renderTable("Techos por experimento", experiments, "Techo"));
  spending.append(el("p", "adm-help", jevFooter(jev.state)), el("p", "adm-help", CAPS_NOTE));
}

// Audit log (oiksys.audit.v1): read-only, the most recent first, by pages with «Ver más».
// The agents of everybody. After an order the list is read again and it is the list that says how it ended: also when the
// answer was lost. Ending twice is ending once, so whoever does not know can press again.
function agents(section, me, notice = "") {
  const t = ES.agents, status = el("p", "adm-status", t.loading), box = el("div");
  status.setAttribute("role", "status"); status.tabIndex = -1;
  section.replaceChildren(el("h2", "ok-h2", t.tab), el("p", "adm-help", t.help), el("p", "adm-help", t.again), status, box);
  const when = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" }), at = (date, none) => date ? when.format(date) : none;
  const table = (names, rows) => {
    const node = el("table", "ok-table is-dense"), head = el("tr"), thead = el("thead"), body = el("tbody"), wrap = el("div", "ok-table-wrap adm-table-wrap");
    for (const name of names) {
      // The one of the buttons says its name only to a screen reader: beside each button, on a phone, it would be one word too many.
      const th = el("th", undefined, name === t.columns.action ? "" : name); th.scope = "col"; head.append(th);
      if (!th.textContent) th.setAttribute("aria-label", name);
    }
    thead.append(head); body.append(...rows); node.append(thead, body); wrap.append(phoneRows?.(node) ?? node);
    return wrap;
  };
  const row = (one, ...cells) => {
    const tr = el("tr"), name = el("th", undefined, one.program); name.scope = "row"; name.append(el("span", "adm-agent-from", one.origin));
    tr.append(name, el("td", undefined, one.person + (one.personId === me?.id ? t.you : "")), ...cells.map(cell => cell instanceof Node ? cell : el("td", undefined, cell)));
    return tr;
  };
  let run = 0;
  // `asked`: the agent that has just been told to end, and what the portal answered.
  const load = async (asked = null) => {
    const mine = ++run, answer = await call(AGENTS_URL);
    if (mine !== run) return;
    let all;
    try { if (answer.status !== 200) throw new Error(); all = parseAgents(answer.body); }
    catch {
      const again = el("button", "ok-btn is-sm", t.retry); again.type = "button";
      again.addEventListener("click", () => { again.disabled = true; load(asked); });
      status.textContent = asked ? (asked.done ? t.done : t.unknown)(asked.program, asked.person) : answer.status === 403 ? message(403) : t.unavailable;
      return box.replaceChildren(...(asked?.done ? [el("p", "adm-status", t.unavailable)] : []), again);
    }
    const open = all.filter(one => one.connected), past = all.filter(one => !one.connected);
    const count = open.length ? t.count(open.length, new Set(open.map(one => one.personId)).size) : t.none;
    const still = asked && open.some(one => one.id === asked.id);
    status.textContent = [asked && (still ? asked.status === 403 ? message(403) : t.still(asked.program, asked.person) : t.done(asked.program, asked.person)), count, notice].filter(Boolean).join(" ");
    box.replaceChildren();
    if (open.length) box.append(table([t.columns.program, t.columns.person, t.columns.since, t.columns.last, t.columns.may, ...(me ? [t.columns.action] : [])], open.map(one => {
      const act = el("td", "adm-acts"), end = el("button", "ok-btn is-sm", t.end); end.type = "button"; end.setAttribute("aria-label", t.endOf(one.program, one.person)); act.append(end);
      end.addEventListener("click", async () => {
        if (!await ask(t.confirm(one.program, one.person), t.end)) return end.focus();
        for (const button of box.querySelectorAll("button")) button.disabled = true;
        run += 1; status.textContent = t.ending; status.focus();
        const result = await call(`${AGENTS_URL}/${one.id}`, { method: "DELETE", body: {}, csrf: me.csrf });
        await load({ ...one, status: result.status, done: result.status === 200 && result.body?.agent?.connected === false });
      });
      return row(one, at(one.since, t.noDate), at(one.last, t.never), one.may, ...(me ? [act] : []));
    })));
    if (past.length) {
      const more = el("details", "adm-agents-past"); more.append(el("summary", undefined, t.past(past.length)),
        table([t.columns.program, t.columns.person, t.columns.ended, t.columns.why], past.map(one => row(one, at(one.ended, t.noDate), one.why))));
      box.append(more);
    }
  };
  section.addEventListener("adm:open", () => load());
  return load();
}

async function audit(section) {
  const status = el("p", "adm-status", "Cargando…"); status.setAttribute("role", "status");
  section.replaceChildren(el("h2", "ok-h2", "Registro"),
    el("p", "adm-help", clientText("Quién hizo qué en el panel: altas y bajas, vínculos de login, roles, permisos, clientes, ajustes y agentes desconectados. No se puede cambiar ni borrar.")), status);
  const labels = { roles: new Map(), settings: new Map(), apps: new Map(), clients: new Map(), sections: new Map() };
  const read = () => Promise.all([call(AUDIT_URL), call(MATRIX_URL), call(CONFIG_URL), call(PERMISSIONS_URL), call("/api/admin/client-registry")]);
  const name = ([, matrix, config, perms, registry]) => {
    try { for (const client of parseRegistryClients(registry.body)) labels.clients.set(client.id, client.name); } catch {}
    for (const app of Array.isArray(perms.body?.apps) ? perms.body.apps : []) if (typeof app?.id === "string" && typeof app.label === "string") labels.apps.set(app.id, app.label);
    try { for (const role of parseMatrix(matrix.body)) labels.roles.set(role.id, role.label); } catch {}
    for (const s of Array.isArray(matrix.body?.sections) ? matrix.body.sections : [])
      if (typeof s?.id === "string" && typeof s.label === "string") labels.sections.set(s.id, s.label);
    for (const s of Array.isArray(config.body?.settings) ? config.body.settings : [])
      if (typeof s?.key === "string" && typeof s.label === "string") labels.settings.set(s.key, s.label);
  };
  const when = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short" });
  const table = el("table", "ok-table is-dense"), thead = el("thead"), head = el("tr"), body = el("tbody");
  // The order is the server's, the most recent first: the header says so (aria-sort), without reordering here.
  for (const text of ["Cuándo", "Qué"]) { const th = el("th", undefined, text); th.scope = "col"; head.append(th); }
  head.firstChild.setAttribute("aria-sort", "descending");
  thead.append(head); table.append(thead, body);
  const wrap = el("div", "ok-table-wrap adm-table-wrap"); wrap.append(table);
  const more = el("button", "ok-btn is-sm", "Ver más"); more.type = "button";
  const show = result => {
    let page;
    try { if (result.status !== 200) throw new Error(); page = parseAudit(result.body); }
    catch { status.textContent = result.status === 403 ? message(403) : "El registro no está disponible ahora."; more.hidden = true; return null; }
    for (const entry of page.entries) {
      const tr = el("tr"), at = el("td", "adm-when", when.format(entry.at));
      tr.append(at, el("td", "adm-what", describe(entry, labels))); body.append(tr);
    }
    more.hidden = !page.next;
    status.textContent = body.children.length ? "" : "Todavía no hay nada en el registro.";
    return page.next;
  };
  let next = null, run = 0;
  // The rows stay until the new ones are here. If they cannot be read, the old ones do not pass for the last word.
  const load = async () => {
    const mine = ++run, answers = await read();
    if (mine !== run) return;
    name(answers); body.replaceChildren(); next = show(answers[0]);
    wrap.hidden = !body.children.length;
  };
  wrap.hidden = more.hidden = true;
  section.append(wrap, more);
  section.addEventListener("adm:open", load);
  more.addEventListener("click", async () => {
    const mine = run; more.disabled = true;
    const page = await call(AUDIT_URL + "?before=" + encodeURIComponent(next));
    if (mine === run) next = show(page);
    more.disabled = false;
  });
  await load();
}

// Indicate horizontal overflow for every panel table, including the one in the original HTML.
// Give each scrollable group a keyboard focus target and the name of its section.
const edged = new WeakSet();
let named = 0;
function edges() {
  for (const wrap of main.querySelectorAll(".adm-table-wrap")) {
    if (edged.has(wrap)) continue;
    edged.add(wrap);
    if (!wrap.closest("[aria-hidden]")) {
      const heading = wrap.closest("section")?.querySelector("h2, h3");
      if (heading) { heading.id ||= "adm-t-" + (++named); wrap.setAttribute("aria-labelledby", heading.id); }
      wrap.setAttribute("role", "group"); wrap.tabIndex = 0;
    }
    const mark = () => wrap.toggleAttribute("data-more-end", wrap.scrollLeft + wrap.clientWidth < wrap.scrollWidth - 1);
    wrap.addEventListener("scroll", mark, { passive: true });
    const sizes = new ResizeObserver(mark); sizes.observe(wrap);
    if (wrap.firstElementChild) sizes.observe(wrap.firstElementChild);
  }
}

async function start() {
  edges(); new MutationObserver(edges).observe(main, { childList: true, subtree: true });
  // Only where people can connect one: with that door closed, no page speaks of agents.
  const agentSection = el("section", "ok-card adm-block adm-agents"); agentSection.dataset.agents = "";
  if (local) {
    const me = await panelActor(localSession), some = localSession.capabilities?.agents === true;
    if (some) main.querySelector("[data-audit]").before(agentSection);
    tabs();
    await Promise.all([accounts(main.querySelector("[data-accounts]"), me), clients(main.querySelector("[data-clients]"), me),
      access(main.querySelector("[data-access]"), me), permissions(main.querySelector("[data-permisos]"), me, localSession),
      ...(some ? [agents(agentSection, me)] : []), audit(main.querySelector("[data-audit]"))]);
    return;
  }
  const section = el("section", "ok-card adm-block adm-accounts"); section.dataset.accounts = "";
  const clientSection = el("section", "ok-card adm-block adm-clients"); clientSection.dataset.clients = "";
  const auditSection = el("section", "ok-card adm-block adm-audit"); auditSection.dataset.audit = "";
  const accessSection = el("section", "ok-card adm-block adm-access"); accessSection.dataset.access = "";
  const permissionsSection = el("section", "ok-card adm-block adm-perm"); permissionsSection.dataset.permisos = "";
  const jevBlock = el("section", "ok-card adm-block adm-jev"); jevBlock.dataset.jev = "";
  main.querySelector("[data-people]").after(section, clientSection);
  (main.querySelector("[data-panel-blocks]") ?? clientSection).after(jevBlock, accessSection, permissionsSection, auditSection);
  const addTab = tabs();
  const session = await call("/auth/session");
  if (session.status !== 200) {
    for (const [node, title] of [[section, "Altas y bajas"], [clientSection, invited("Clientes", "Personas invitadas")], [jevBlock, "Análisis de anuncios"], [accessSection, "Roles y secciones"], [permissionsSection, "Permisos"], [auditSection, "Registro"]]) node.replaceChildren(el("h2", "ok-h2", title), el("p", "adm-status", roleMessage(session.status || 503)));
    return;
  }
  const some = session.body?.capabilities?.agents === true;
  if (some) { auditSection.before(agentSection); addTab("agentes"); }
  // With no complete session (id, is_owner, role and CSRF), the list is seen but nothing can be touched.
  const me = await panelActor(session.body), readOnly = me ? "" : "No he podido comprobar quién eres: la lista es de solo lectura. Recarga la página.";
  await Promise.all([accounts(section, me, readOnly), clients(clientSection, me, readOnly),
    jevSection(jevBlock, me, readOnly), access(accessSection, me, readOnly), permissions(permissionsSection, me, session.body, readOnly),
    ...(some ? [agents(agentSection, me, readOnly)] : []), audit(auditSection)]);
  if (session.body?.capabilities?.personal_tokens === true) await personalTokens(auditSection, me);
}

async function personalTokens(parent, me) {
  const api = '/api/admin/personal-tokens', host = el('div', 'adm-block');
  parent.append(host);
  async function load(message = '') {
    host.replaceChildren(el('h3', 'adm-h3', 'Tokens personales'), el('p', 'adm-status', 'Cargando…'));
    const [result, roles] = await Promise.all([call(api), call(ROLES_URL)]);
    if (result.status === 404) { host.remove(); return; }
    host.replaceChildren(el('h3', 'adm-h3', 'Tokens personales'));
    if (result.status !== 200) { host.append(el('p', 'adm-status', result.status === 403 ? 'No tienes acceso.' : 'No se pueden cargar los tokens ahora.')); return; }
    let names = new Map();
    try { if (roles.status === 200) names = new Map(parseRoles(roles.body).map(person => [person.id, person.name])); } catch {}
    const status = el('p', 'adm-status', message || (result.body.tokens.length ? 'Accesos creados por el equipo.' : 'No hay tokens.'));
    host.append(status);
    const list = el('div'); host.append(list);
    function addToken(token) {
      const row = el('p', 'adm-row', `${token.prefix}… · ${names.get(token.person_id) || token.person_id} · ${token.revoked_at ? 'Revocado' : token.expires_at <= Date.now() ? 'Caducado' : 'Caduca ' + new Date(token.expires_at).toLocaleString('es-ES')}`);
      if (!token.revoked_at && token.expires_at > Date.now() && me) {
        const revoke = el('button', 'ok-btn is-sm', 'Revocar'); revoke.type = 'button';
        revoke.addEventListener('click', async () => { revoke.disabled = true; const r = await call(`${api}/${token.id}`, { method: 'DELETE', body: {}, csrf: me.csrf }); await load(r.status === 200 ? 'Token revocado.' : 'No se pudo revocar el token.'); });
        row.append(revoke);
      }
      list.append(row);
    }
    for (const token of result.body.tokens) addToken(token);
    const history = el('details'); history.append(el('summary', '', 'Actividad de tokens'));
    if (!result.body.audit.length) history.append(el('p', 'adm-status', 'Todavía no hay actividad.'));
    const events = el('div'); history.append(events);
    const addEvent = entry => events.append(el('p', 'adm-status', `${new Date(entry.at).toLocaleString('es-ES')} · ${names.get(entry.person_id) || entry.person_id} · ${entry.prefix}… · ${entry.action === 'create' ? 'Creado' : entry.action === 'revoke' ? 'Revocado' : 'Lectura'}${entry.capability ? ` · ${entry.capability}` : ''} · ${entry.status}`));
    for (const entry of result.body.audit) addEvent(entry);
    function more(part, next, append, container) {
      if (!next) return null;
      const control = el('button', 'ok-btn is-sm', 'Cargar más'); control.type = 'button';
      control.addEventListener('click', async () => {
        control.disabled = true;
        const page = await call(`${api}?${new URLSearchParams({ part, cursor: next })}`);
        if (page.status !== 200) { control.disabled = false; status.textContent = 'No se pudo cargar más. Vuelve a intentarlo.'; return; }
        container.replaceChildren();
        for (const item of page.body[part]) append(item);
        status.textContent = part === 'tokens' ? 'Mostrando los siguientes tokens.' : 'Mostrando los siguientes eventos.';
        next = page.body[`${part}_next`];
        if (!next) control.remove(); else control.disabled = false;
      });
      return control;
    }
    const moreTokens = more('tokens', result.body.tokens_next, addToken, list);
    if (moreTokens) host.append(moreTokens);
    const moreAudit = more('audit', result.body.audit_next, addEvent, events);
    if (moreAudit) history.append(moreAudit);
    host.append(history);
  }
  await load();
}
export function startLocalAdministration(session) {
  if (!local || !session?.user?.can_manage_roles) return;
  localSession = session;
  return start();
}

if (!local) start();
