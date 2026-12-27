import { displayDate } from "./display-dates.js";
const VISTA = "https://vista.oiksys.example"/*installation.vista*/; // Written by the build from content/site.json.

const roles = { workspace_admin: "Administrador del workspace de Plane", admin: "Administrador de {MARCA}", management: "Gerencia / CEO", studio: "Estudio", paid: "Paid Media", accounts: "Cuentas", agile: "Agile Coach", administration: "Administración", client: "Cliente (sin invitados)"/*installation.clientNoun "De fuera del equipo (sin invitados)"*/ };
const actions = { read: "Leer", create: "Añadir webs", publish: "Publicar versiones", decide: "Aprobar o descartar" };
const states = { propuesta: "Propuesta", aprobada: "Aprobada", descartada: "Descartada" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The page that mounts Webs may name the classes of its own design system (`ui`: { "<class>": "<its classes>" });
// without it every class is the one written here.
let UI = {};
const node = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls.split(" ").map(name => Object.hasOwn(UI, name) ? UI[name] : name).filter(Boolean).join(" "); return n; };
const row = () => node("div", undefined, "webs-actions");
const hint = text => node("p", text, "shell-small");
const heading = text => node("h2", text);
const date = value => displayDate(value);
export const formatBytes = value => Number.isSafeInteger(value) && value >= 0 ? `${new Intl.NumberFormat("es", { maximumFractionDigits: 2 }).format(value / 1_000_000)} MB` : "Sin dato";

export function previewUrl(web, version, path = "") {
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(web?.slug ?? "") || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(version?.label ?? "")) return null;
  const base = `${VISTA}/${web.slug}/${version.label}/`;
  if (version.preview_url !== base || typeof path !== "string" || /[%\\?#]/.test(path)) return null;
  try {
    const url = new URL(path.replace(/^\/+/, ""), base);
    return url.origin === new URL(VISTA).origin && url.href.startsWith(base) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

// `guide`: the address of the written guide, for a page that has it somewhere else (the new frame).
export function mountWebs({ host, request, csrfHeaders, getSession, ui = {}, guide = "/guias/webs/" }) {
  UI = ui;
  let active = false, epoch = 0, caps = {}, refresh = list;
  const observers = [];
  const button = (text, action, primary = false) => {
    // A single size of button in Webs (the small one) and a single yellow one per screen.
    const b = node("button", text, `ox-btn is-sm ${primary ? "is-primary" : "is-secondary"}`); b.type = "button";
    b.addEventListener("click", action); return b;
  };
  const link = (text, href) => { const a = node("a", text, "ox-btn is-ghost is-sm"); a.href = href; return a; };
  function clean() {
    for (const observer of observers.splice(0)) observer.disconnect();
    for (const input of host.querySelectorAll("[data-webs-secret]")) input.value = "";
    host.replaceChildren(); host.removeAttribute("aria-busy");
  }
  function begin(title, back) {
    epoch++; clean();
    const top = row(); if (back) top.append(button("← Volver", back)); top.append(heading(title)); host.append(top);
    const status = node("p", "", "webs-status"); status.setAttribute("role", "status"); status.dataset.websStatus = ""; host.append(status);
    return epoch;
  }
  const current = ticket => active && ticket === epoch && Boolean(getSession()?.user);
  function message(text, alert = false) {
    const status = host.querySelector("[data-webs-status]"); if (!status) return;
    status.textContent = text; status.setAttribute("role", alert ? "alert" : "status");
  }
  // On reading, a 5xx or the network down means that Webs does not answer; on writing it is not known whether it was
  // applied.
  function fail(error, ticket, reading = false) {
    if (!current(ticket)) return;
    if (reading && !(error.status < 500)) { message("Webs no está disponible ahora. El resto de {marca} sigue funcionando; suele volver en unos minutos.", true); host.querySelector("[data-webs-status]")?.append(" ", button("Reintentar", refresh)); return; }
    const known = { slug_exists: "Ese identificador ya pertenece a otra web. Elige otro.", version_exists: "La etiqueta ya existe. Elige otra: las versiones publicadas no se sobrescriben.", ingest_busy: "Ya se está publicando una versión. Espera y vuelve a intentarlo." };
    message(known[error.code] ?? (error.status === 403 ? "No tienes permiso para esta acción. Actualiza para comprobar tus accesos." : error.status === 404 ? "Esta web o versión no está disponible." : error.status === 413 ? "El archivo supera el límite permitido." : error.status === 409 ? "La etiqueta o el estado ya han cambiado. Actualiza antes de continuar." : error.status === 400 || error.status === 415 ? "Revisa los datos y el formato del archivo. La operación no se ha confirmado." : "No se ha podido confirmar la operación. Actualiza el estado antes de repetirla."), true);
    const retry = button("Actualizar", refresh); host.querySelector("[data-webs-status]")?.append(" ", retry);
  }
  async function load(path, render, { title, back, again } = {}) {
    refresh = again; const ticket = begin(title, back); host.setAttribute("aria-busy", "true"); message("Cargando…");
    try { const value = await request(path); if (!current(ticket)) return; caps = value.capabilities ?? caps; message(""); render(value, ticket); }
    catch (error) { fail(error, ticket, true); }
    finally { if (current(ticket)) host.removeAttribute("aria-busy"); }
  }
  async function submit(form, task, done, onConflict) {
    if (!form.reportValidity()) return;
    const ticket = epoch, buttons = [...form.querySelectorAll("button")]; buttons.forEach(b => b.disabled = true); message("Guardando…");
    try { const value = await task(); if (current(ticket)) await done(value); }
    catch (error) { if (current(ticket) && error.status === 409 && onConflict) await onConflict(); else fail(error, ticket); }
    finally { if (current(ticket)) buttons.forEach(b => b.disabled = false); }
  }
  const api = slug => `/api/webs/${encodeURIComponent(slug)}`;
  const json = (method, body) => ({ method, headers: csrfHeaders(), body: JSON.stringify(body) });
  function field(form, text, name, { tag = "input", type = "text", value = "", required = false, maxLength, options } = {}) {
    const label = node("label", text), input = node(tag); input.name = name; input.required = required; input.setAttribute("aria-label", text);
    if (tag === "input") input.type = type;
    if (maxLength) input.maxLength = maxLength;
    if (tag === "textarea") input.rows = 3;
    if (options) for (const [v, text] of options) input.append(new Option(text, v));
    input.value = tag === "select" && !options.some(([v]) => v === value) ? options[0]?.[0] ?? "" : value; label.append(input); form.append(label); return input;
  }
  function submitButton(form, text) { const b = node("button", text, "ox-btn is-sm is-primary"); b.type = "submit"; form.append(b); return b; }
  function badge(state) { return node("span", states[state] ?? "Estado no disponible", `chip webs-state${state === "aprobada" ? " is-good" : ""}`); }
  function source(source) { return ({ commit: "Commit", branch: "Rama", upload: "Subida", github: "GitHub" }[source?.type] ?? "Origen") + (source?.ref ? ` · ${source.ref}` : ""); }
  function storage(value) {
    if (!value) return;
    const text = `Versiones conservadas: ${formatBytes(value.used_bytes)}. Aviso: ${formatBytes(value.warning_bytes)}. Se guardan todas las versiones.`;
    const p = node("p", value.warning ? `Se ha superado el aviso de almacenamiento. ${text}` : text, value.warning ? "shell-view-notice" : "shell-small");
    if (value.warning) p.setAttribute("role", "alert"); host.append(p);
  }

  async function list() {
    return load("/api/webs", (value, ticket) => {
      const toolbar = row();
      if (caps.can_add) toolbar.append(button("Añadir web", add, true));
      if (caps.can_admin) toolbar.append(button("Administrar Webs", admin));
      toolbar.append(link("Guía de Webs", guide)); host.append(toolbar);
      if (!value.webs.length) host.append(node("div", "Todavía no hay webs disponibles para tu cuenta.", "ox-empty"));
      const grid = node("div", undefined, "webs-grid");
      for (const web of value.webs) {
        const card = node("article", undefined, "ox-card webs-card"); card.append(heading(web.name), hint(web.source.type === "github" ? `GitHub · ${web.source.repository}` : "Subidas de la web construida"));
        if (web.project_id) card.append(hint(`Proyecto: ${getSession().user.projects?.find(p => p.id === web.project_id)?.name ?? web.project_id}`));
        card.append(button("Ver versiones", () => versions(web.slug))); grid.append(card);
      }
      host.append(grid);
      if (caps.can_admin) request("/api/webs/admin").then(value => { if (current(ticket)) storage(value.storage); }).catch(error => { if (current(ticket)) message("No se pudo consultar el espacio ocupado. Compruébalo en Administrar Webs."); });
    }, { title: "Tus webs", again: list });
  }
  function add() {
    if (!caps.can_add) return; const ticket = begin("Añadir web", list); refresh = list;
    const form = node("form", undefined, "ox-card webs-form");
    const name = field(form, "Nombre", "name", { required: true, maxLength: 120 });
    const slug = field(form, "Identificador del enlace", "slug", { required: true, maxLength: 63 }); slug.pattern = "[a-z0-9][a-z0-9-]{0,62}";
    const project = field(form, "Proyecto de Plane (opcional)", "project", { tag: "select", options: [["", "Sin proyecto"], ...(getSession().user.projects ?? []).map(p => [p.id, p.name ?? p.id])] });
    const type = field(form, "Origen", "source", { tag: "select", value: "github", options: [["github", "Repositorio construido de GitHub"], ["upload", "Subidas estáticas"]] });
    const repo = field(form, "Repositorio construido (https://github.com/owner/repo)", "repository", { required: true, type: "url" });
    type.addEventListener("change", () => { repo.parentElement.hidden = repo.disabled = type.value !== "github"; repo.required = type.value === "github"; });
    form.append(hint("El repositorio identifica el origen. Las versiones se publican por comando o subiendo tar.gz; no se sincroniza automáticamente."), node("p", "Las vistas previas son públicas. El proyecto limita el catálogo y los comentarios, no el acceso a los archivos.", "shell-view-notice"));
    submitButton(form, "Crear web");
    form.addEventListener("submit", event => {
      event.preventDefault(); if (!current(ticket)) return;
      submit(form, () => request("/api/webs", json("POST", { slug: slug.value, name: name.value.trim(), project_id: project.value || null, source: type.value === "github" ? { type: "github", repository: repo.value.trim() } : { type: "upload" } })), value => value.publish_token ? secret(value.web, value.publish_token) : versions(value.web.slug));
    }); host.append(form); name.focus();
  }
  function secret(web, token) {
    begin("Guarda la clave de publicación", () => versions(web.slug)); refresh = () => versions(web.slug);
    const card = node("section", undefined, "ox-card webs-form"); card.append(heading(web.name), hint("Solo se muestra una vez. Guárdala fuera de Git; sirve para publicar únicamente en esta web."));
    const input = field(card, "Clave de publicación", "publish_token", { type: "password" }); input.readOnly = true; input.dataset.websSecret = ""; input.autocomplete = "off"; input.value = token;
    const controls = row(); controls.append(button("Mostrar / ocultar clave", () => input.type = input.type === "password" ? "text" : "password"));
    controls.append(button("Copiar clave", async () => { try { await navigator.clipboard.writeText(input.value); if (active && input.isConnected) message("Clave copiada. Guárdala en un lugar privado."); } catch { if (active && input.isConnected) message("No se pudo copiar. Muéstrala y cópiala desde el campo."); } }));
    controls.append(button("Ya la he guardado", () => versions(web.slug), true)); card.append(controls); host.append(card);
  }
  async function versions(slug) {
    return load(api(slug), ({ web, versions: entries }) => {
      const toolbar = row(); if (caps.can_upload) toolbar.append(button("Publicar versión", () => upload(web), true));
      const selected = new Set(), compare = button("Comparar dos versiones", () => comparison(web, entries.filter(v => selected.has(v.label)))); compare.disabled = true; toolbar.append(compare);
      if (caps.can_publish) {
        toolbar.append(button("Gestionar clave de publicación", () => tokenSettings(web)));
      }
      host.append(heading(web.name), hint(web.source.type === "github" ? web.source.repository : "Subidas estáticas"), toolbar);
      if (!entries.length) host.append(node("div", "Aún no hay versiones. Publica la primera web construida.", "ox-empty"));
      const rows = node("div", undefined, "ox-card webs-versions");
      for (const version of entries) {
        const article = node("article", undefined, "webs-version"), label = node("label", undefined, "webs-select"), check = node("input"); check.type = "checkbox"; check.setAttribute("aria-label", `Comparar ${version.label}`);
        check.addEventListener("change", () => {
          if (check.checked && selected.size === 2) { check.checked = false; message("Selecciona un máximo de dos versiones."); return; }
          if (check.checked) selected.add(version.label); else selected.delete(version.label); compare.disabled = selected.size !== 2; message(`${selected.size} de 2 versiones seleccionadas.`);
        }); label.append(check);
        const detail = node("div"); detail.append(badge(version.state), node("h3", version.label), hint(`${date(version.created_at)} · ${source(version.source)} · ${formatBytes(version.size_bytes)}`));
        const controls = row(); controls.append(button("Abrir versión", () => versionView(web, version.label)));
        article.append(label, detail, controls); rows.append(article);
      }
      host.append(rows, hint("Las versiones son inmutables. Aprobar solo marca, descartar no borra y se conservan todas las versiones."));
    }, { title: "Versiones", back: list, again: () => versions(slug) });
  }
  function tokenSettings(web) {
    if (!caps.can_publish) return; const ticket = begin("Clave de publicación", () => versions(web.slug)); refresh = () => versions(web.slug);
    const form = node("form", undefined, "ox-card webs-form"); form.append(heading(web.name), hint("Generar una clave invalida la anterior. Revocarla impide nuevas publicaciones con ella y conserva todas las versiones."));
    submitButton(form, "Generar clave e invalidar la anterior");
    form.addEventListener("submit", event => { event.preventDefault(); submit(form, () => request(api(web.slug) + "/publish-token", json("POST", {})), value => secret(web, value.publish_token)); });
    form.append(button("Revocar clave actual", () => submit(form, () => request(api(web.slug) + "/publish-token", { method: "DELETE", headers: csrfHeaders() }), () => { if (current(ticket)) message("Clave revocada. Las versiones se conservan."); })));
    host.append(form);
  }
  function viewer(web, version, device, path) {
    const card = node("section", undefined, "ox-card webs-viewer"), toolbar = row(), viewport = node("div", undefined, "webs-viewport");
    toolbar.append(node("strong", version.label), badge(version.state));
    const href = previewUrl(web, version, path);
    if (!href) { card.append(node("p", "El enlace de esta versión no es válido. No se ha cargado el prototipo.", "ox-error")); return card; }
    const open = link("Abrir aparte ↗", href); open.target = "_blank"; open.rel = "noopener noreferrer"; toolbar.append(open);
    // Safari on an iPhone cannot show a part of a page in full screen: there the button would do nothing.
    if (card.requestFullscreen) toolbar.append(button("Pantalla completa", () => {
      const operation = document.fullscreenElement === card ? document.exitFullscreen() : card.requestFullscreen();
      operation.catch(() => message("No se pudo abrir a pantalla completa. Usa «Abrir aparte»."));
    }));
    const frame = node("iframe"); frame.title = `${web.name} · ${version.label} · ${device === "mobile" ? "móvil" : "escritorio"}`; frame.referrerPolicy = "no-referrer"; frame.src = href;
    const width = device === "mobile" ? 375 : 1440, height = device === "mobile" ? 812 : 900;
    frame.width = width; frame.height = height; viewport.append(frame); card.append(toolbar, viewport);
    const observer = new ResizeObserver(entries => {
      const scale = Math.min(1, entries[0].contentRect.width / width, document.fullscreenElement === card ? (innerHeight - toolbar.offsetHeight - 24) / height : 1);
      frame.style.transform = `scale(${scale})`; viewport.style.height = `${height * scale}px`;
    }); observer.observe(viewport); observers.push(observer); return card;
  }
  function viewportControls(form, run) {
    const device = field(form, "Vista", "device", { tag: "select", value: "desktop", options: [["desktop", "Escritorio · 1440 × 900"], ["mobile", "Móvil · 375 × 812"]] });
    const path = field(form, "Página dentro de esta versión", "path"); path.placeholder = "contacto o /";
    submitButton(form, "Ver página"); form.addEventListener("submit", event => { event.preventDefault(); run(device.value, path.value.trim()); }); return { device, path };
  }
  async function versionView(web, label, notice = "", draft = "") {
    return load(`${api(web.slug)}/versions/${encodeURIComponent(label)}`, value => {
      const { version, decisions } = value; host.append(heading(web.name), hint(`${date(version.created_at)} · ${source(version.source)} · ${formatBytes(version.size_bytes)}`));
      if (notice) message(notice, notice.startsWith("Otra persona"));
      const form = node("form", undefined, "ox-card webs-toolbar"), frames = node("div");
      const render = (device, path) => { for (const o of observers.splice(0)) o.disconnect(); frames.replaceChildren(viewer(web, version, device, path)); };
      viewportControls(form, render); host.append(form, frames); render("desktop", "");
      host.append(hint("El prototipo se abre en un origen separado. Si no carga, usa «Abrir aparte»."));
      if (caps.can_decide) decisionForm(web, version, draft); else host.append(hint("Puedes revisar esta versión. Tu cuenta no tiene permiso para decidir."));
      const history = node("section", undefined, "ox-card webs-history"); history.append(heading("Historial de decisiones"));
      if (!decisions.length) history.append(hint("Todavía no hay decisiones."));
      for (const decision of [...decisions].reverse()) {
        const item = node("article"); item.append(badge(decision.to_state), hint(`${date(decision.created_at)} · ${decision.actor_id}`), node("p", decision.comment)); history.append(item);
      }
      host.append(history);
    }, { title: "Revisa la propuesta", back: () => versions(web.slug), again: () => versionView(web, label) });
  }
  function decisionForm(web, version, draft) {
    const form = node("form", undefined, "ox-card webs-form"); form.append(heading("Aprobar o descartar"), hint(`Estado actual: ${states[version.state]}. Aprobar solo marca; descartar no borra archivos.`));
    const state = field(form, "Decisión", "state", { tag: "select", options: Object.entries(states).filter(([key]) => key !== "propuesta" && key !== version.state) });
    const comment = field(form, "Comentario obligatorio", "comment", { tag: "textarea", required: true, maxLength: 1000, value: draft });
    submitButton(form, "Confirmar decisión");
    form.addEventListener("submit", event => {
      event.preventDefault(); comment.setCustomValidity(comment.value.trim() ? "" : "Escribe un comentario.");
      submit(form, () => request(`${api(web.slug)}/versions/${encodeURIComponent(version.label)}/decisions`, json("POST", { state: state.value, comment: comment.value.trim(), expected_state: version.state })), () => versionView(web, version.label, "Decisión registrada."), () => versionView(web, version.label, "Otra persona cambió el estado. Revisa su decisión y confirma de nuevo si corresponde.", comment.value));
    }); comment.addEventListener("input", () => comment.setCustomValidity("")); host.append(form);
  }
  function comparison(web, entries) {
    if (entries.length !== 2 || entries[0].label === entries[1].label) return;
    begin("Compara dos versiones", () => versions(web.slug)); refresh = () => versions(web.slug);
    host.append(heading(web.name), hint("Desplazamiento independiente: recorre cada panel por separado. En móvil se apilan."));
    const form = node("form", undefined, "ox-card webs-toolbar"), grid = node("div", undefined, "webs-compare");
    viewportControls(form, (device, path) => { for (const o of observers.splice(0)) o.disconnect(); grid.replaceChildren(...entries.map(version => viewer(web, version, device, path))); });
    grid.append(...entries.map(version => viewer(web, version, "desktop", ""))); host.append(form, grid);
    const controls = row(); for (const v of entries) controls.append(button(`Ver y decidir ${v.label}`, () => versionView(web, v.label))); host.append(controls);
  }
  function upload(web) {
    if (!caps.can_upload) return; begin("Publicar versión", () => versions(web.slug)); refresh = () => versions(web.slug);
    const form = node("form", undefined, "ox-card webs-form"); form.append(heading(web.name), hint(`Construye con base /${web.slug}/<etiqueta>/. Carga tar.gz ustar con index.html raíz: máximo 25 MiB comprimidos, 100 MiB de tar expandido y 10.000 entradas. Sin ZIP.`));
    const label = field(form, "Etiqueta inmutable", "label", { required: true, maxLength: 80 }); label.pattern = "[a-z0-9][a-z0-9-]{0,79}";
    const type = field(form, "Origen de esta versión", "source_type", { tag: "select", value: "upload", options: [["upload", "Subida"], ["commit", "Commit"], ["branch", "Rama"]] });
    const ref = field(form, "Referencia (SHA completo si es commit)", "source_ref", { maxLength: 200 });
    type.addEventListener("change", () => { ref.required = type.value !== "upload"; ref.pattern = type.value === "commit" ? "(?:[a-fA-F0-9]{40}|[a-fA-F0-9]{64})" : ".*"; });
    const file = field(form, "Archivo tar.gz", "archive", { type: "file", required: true }); file.accept = ".tar.gz,.tgz";
    file.addEventListener("change", () => file.setCustomValidity(""));
    form.append(node("p", "La vista será pública. No subas código fuente, secretos ni datos que no puedas compartir.", "shell-view-notice")); submitButton(form, "Publicar versión");
    form.addEventListener("submit", event => {
      event.preventDefault(); const archive = file.files[0];
      file.setCustomValidity(archive?.size > 25 * 1024 * 1024 ? "El archivo supera 25 MiB." : "");
      const query = new URLSearchParams({ label: label.value, source_type: type.value }); if (ref.value.trim()) query.set("source_ref", type.value === "commit" ? ref.value.trim().toLowerCase() : ref.value.trim());
      submit(form, () => request(`${api(web.slug)}/ingest?${query}`, { method: "POST", headers: { "content-type": "application/gzip", "x-csrf-token": csrfHeaders()["x-csrf-token"] }, body: archive }), () => versions(web.slug));
    }); host.append(form);
  }
  async function admin() {
    if (!caps.can_admin) return;
    return load("/api/webs/admin", (value, ticket) => {
      storage(value.storage); host.append(link("Guía: Administrar Webs", guide));
      const form = node("form", undefined, "ox-card webs-form webs-admin"), fields = {};
      form.append(hint("Solo el propietario modifica estas reglas. Cada acción es independiente. Cambiar publicación revoca todas las claves existentes; las versiones se conservan."));
      for (const [action, title] of Object.entries(actions)) {
        const group = node("fieldset"), rule = value.permissions[action]; group.append(node("legend", title));
        const all = field(group, "Todas las personas internas", action + "-all", { type: "checkbox" }); all.checked = rule.all_internal;
        const checks = [];
        for (const [role, label] of Object.entries(roles)) { const check = field(group, label, `${action}-${role}`, { type: "checkbox" }); check.checked = rule.roles.includes(role); checks.push([role, check]); }
        const ids = field(group, "Personas concretas (un identificador por línea)", action + "-ids", { tag: "textarea", value: rule.user_ids.join("\n") }); ids.addEventListener("input", () => ids.setCustomValidity(""));
        fields[action] = { all, checks, ids, originalRoles: rule.roles }; form.append(group);
      }
      const threshold = field(form, "Avisar al superar (GB, 1 GB = 1.000.000.000 bytes)", "storage_warning", { type: "number", required: true, value: String(value.storage_warning_bytes / 1_000_000_000) }); threshold.min = "0.000000001"; threshold.step = "any";
      threshold.addEventListener("input", () => threshold.setCustomValidity(""));
      const comment = field(form, "Comentario obligatorio del cambio", "comment", { tag: "textarea", required: true, maxLength: 1000 }); comment.addEventListener("input", () => comment.setCustomValidity(""));
      submitButton(form, "Guardar permisos y aviso");
      form.addEventListener("submit", event => {
        event.preventDefault(); if (!current(ticket)) return;
        const permissions = {};
        for (const [action, { all, checks, ids, originalRoles }] of Object.entries(fields)) {
          const users = [...new Set(ids.value.split(/[\s,;]+/).filter(Boolean))]; ids.setCustomValidity(users.every(id => UUID.test(id)) ? "" : "Revisa los identificadores: alguno no es válido.");
          const selected = checks.filter(([, check]) => check.checked).map(([role]) => role);
          permissions[action] = { all_internal: all.checked, roles: [...originalRoles.filter(role => selected.includes(role)), ...selected.filter(role => !originalRoles.includes(role))], user_ids: users };
        }
        const bytes = Math.round(Number(threshold.value) * 1_000_000_000); threshold.setCustomValidity(Number.isSafeInteger(bytes) && bytes > 0 ? "" : "Introduce un umbral positivo válido."); comment.setCustomValidity(comment.value.trim() ? "" : "Escribe un comentario.");
        submit(form, () => request("/api/webs/admin", json("PUT", { expected_revision: value.revision, permissions, storage_warning_bytes: bytes, comment: comment.value.trim() })), async () => { await admin(); message("Permisos y aviso guardados. Si cambió publicación, las claves anteriores están revocadas."); }, async () => { await admin(); message("Otra persona cambió la configuración. Revisa los valores actuales antes de volver a guardar.", true); });
      }); host.append(form);
      const history = node("section", undefined, "ox-card webs-history"); history.append(heading("Auditoría de administración"));
      if (!value.audit.length) history.append(hint("Todavía no hay cambios registrados."));
      for (const event of value.audit) {
        const item = node("article"); item.append(node("strong", ({ settings_changed: "Permisos y aviso actualizados", web_created: "Web añadida", publish_token_rotated: "Clave generada", publish_token_revoked: "Clave revocada" })[event.action] ?? "Cambio registrado"), hint(`${date(event.created_at)} · ${event.actor_id}`), node("p", event.comment));
        const details = node("details"); details.append(node("summary", "Antes y después"), node("pre", JSON.stringify({ antes: event.before_value, despues: event.after_value }, null, 2))); item.append(details); history.append(item);
      } host.append(history);
    }, { title: "Administrar Webs", back: list, again: admin });
  }
  return {
    async show({ slug } = {}) {
      if (active) return; active = true;
      await list();
      if (active && caps.can_read && /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug ?? "")) return versions(slug);
      if (active && caps.can_read && new URLSearchParams(location.search).get("webs") === "admin") {
        if (caps.can_admin) await admin(); else message("Solo el propietario de {MARCA} puede administrar Webs.", true);
      }
    },
    hide() { if (!active) return; active = false; epoch++; clean(); caps = {}; },
  };
}
