import { ROLES, DEPARTMENTS, THEMES, BACKGROUNDS, APPLICATIONS, INTERESTS, BLOCKS, emptyProfile, profileBlockOrder, profileAllowsBlock, profileBlocks, recommendations } from "./profile-model.js";
import { sectionVisible } from "./chrome.js";

const panel = document.querySelector("[data-nexo-panel]");
if (panel) {
  const demo = new URLSearchParams(location.search).has("demo") && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const base = new URL(".", import.meta.url);
  const editor = panel.querySelector("[data-profile-editor]"), status = panel.querySelector("[data-profile-status]");
  // «Mi perfil» is a dialog (#421): the editor and «Tu vista» live inside and do not push Inicio. Open ⇔ editor
  // visible.
  const dialog = editor?.closest("dialog"), inner = dialog?.querySelector("[data-profile-dialog-status]");
  // With the modal dialog open, what is outside stays behind the veil: the state is said inside (#421).
  const say = text => {
    const [here, there] = dialog?.open && inner ? [inner, status] : [status, inner];
    here.textContent = text; if (there) there.textContent = "";
  };
  const show = () => { editor.hidden = false; if (dialog && !dialog.open) dialog.showModal(); };
  const hide = () => { editor.hidden = true; if (dialog?.open) dialog.close(); };
  dialog?.addEventListener("close", () => { editor.hidden = true; });
  dialog?.querySelector("[data-profile-close]")?.addEventListener("click", () => { hide(); if (!open.hidden) open.focus(); });
  const open = panel.querySelector("[data-profile-open]"), section = panel.querySelector("[data-profile-recommendations]");
  let profile = emptyProfile(), catalog, csrf, matrix, user, ready = false, busy = false, isGuest = false, sessionEnded = false;
  let generation = 0;
  // The last thing the person chose in «Tu vista» while its saving has not finished (#421): it wins over the confirmed
  // profile, so that a slow answer does not undo a later choice.
  let wanted = null, wantedSeq = 0;
  const look = () => ({ theme: wanted?.theme ?? profile.theme, background: wanted?.background ?? profile.background });
  const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const button = (label, action, cls = "ox-btn is-sm is-secondary") => { const n = el("button", label, cls); n.type = "button"; n.addEventListener("click", action); return n; };
  const safeLink = value => {
    const url = new URL(value, location.origin);
    if (url.protocol !== "https:" && !(url.origin === location.origin && url.protocol === "http:")) throw new Error("invalid_link");
    if (url.username || url.password) throw new Error("invalid_link");
    return value.startsWith("/") && !value.startsWith("//") ? new URL(value.slice(1), base).href : url.href;
  };
  async function request(method, value) {
    const started = generation;
    if (sessionEnded) throw new Error("session_ended");
    if (demo) return { profile: method === "DELETE" ? null : value, csrf_token: "demo" };
    const response = await fetch("/api/profile", { method, credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: method === "GET" ? {} : { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      ...(value ? { body: JSON.stringify(value) } : {}) });
    if (!response.ok) throw new Error(response.status === 401 ? "session_expired" : "profile_failed");
    const result = await response.json();
    if (sessionEnded || started !== generation) throw new Error("session_ended");
    return result;
  }
  async function whatsappControls(host) {
    const block = el('section', undefined, 'profile-actions'); host.append(block);
    let response; try { response = await fetch('/api/whatsapp-binding', { credentials: 'same-origin', cache: 'no-store' }); } catch { return; }
    if (!response.ok || !block.isConnected) { block.remove(); return; }
    const binding = await response.json();
    if (!block.isConnected || !['verified', 'opted_in'].includes(binding.state)) { block.remove(); return; }
    block.append(el('h3', 'Agente de WhatsApp'));
    block.append(el('p', `Número terminado en ${binding.last_four}. El agente puede consultar datos de trabajo permitidos por tus permisos, solo en lectura. No accede a textos libres, adjuntos ni datos personales de terceros.`));
    if (binding.state === 'verified') block.append(el('p', 'Si aceptas, podrás preguntar al agente por WhatsApp. Puedes revocar el acceso cuando quieras.'));
    const action = binding.state === 'verified' ? 'opt_in' : 'revoke';
    const control = button(action === 'opt_in' ? 'Aceptar acceso' : 'Revocar acceso', async () => {
      control.disabled = true;
      try {
        const result = await fetch('/api/whatsapp-binding', { method: 'POST', credentials: 'same-origin', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf }, body: JSON.stringify({ action, binding_id: binding.binding_id, version: binding.version }) });
        if (!result.ok) throw new Error();
        block.remove(); say(action === 'opt_in' ? 'Acceso al agente aceptado.' : 'Acceso al agente revocado.');
      } catch { control.disabled = false; say('No se pudo actualizar el acceso.'); }
    });
    block.append(control);
  }
  function adapt() {
    if (!ready) return;
    const { theme, background } = look();
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.background = background;
    try { localStorage.setItem("theme", theme); } catch {}
    for (const [selector, value] of [["[data-shell-theme]", theme], ["[data-shell-background]", background]]) {
      const input = panel.querySelector(selector); if (input) input.value = value;
    }
    const value = panel.nexoPanelValue;
    if (value) {
      const order = profileBlocks(profile, value), rank = new Map(order.map((key, index) => [key, index]));
      const groups = new Map();
      for (const card of panel.querySelectorAll("[data-panel-block]")) {
        const key = card.dataset.panelBlock;
        if (!Object.hasOwn(BLOCKS, key)) continue;
        // The shell keeps the empty and unavailable states. Only the preferences hide cards; the compact panel keeps
        // its selection.
        const permitted = profileAllowsBlock(profile, key);
        card.hidden = panel.hasAttribute("data-nexo-shell") ? !permitted
          : !rank.has(key) && !(permitted && card.dataset.state === "error");
        const parent = card.parentElement;
        if (!groups.has(parent)) groups.set(parent, []);
        groups.get(parent).push(card);
      }
      // Each section keeps its cards, their visibility and the siblings that are not of the profile.
      for (const [parent, cards] of groups) {
        const sorted = [...cards].sort((a, b) => Number(a.hidden) - Number(b.hidden)
          || (rank.get(a.dataset.panelBlock) ?? order.length) - (rank.get(b.dataset.panelBlock) ?? order.length));
        if (cards.some((card, index) => card !== sorted[index])) {
          const slots = cards.map(card => {
            const slot = card.ownerDocument.createComment("profile-block");
            card.replaceWith(slot); return slot;
          });
          slots.forEach((slot, index) => slot.replaceWith(sorted[index]));
        }
        let number = 0;
        for (const node of parent.children) {
          const label = node.querySelector(".work-number");
          if (!node.hidden && label) label.textContent = String(++number).padStart(2, "0");
        }
      }
    }
    renderRecommendations();
  }
  function renderRecommendations() {
    const list = panel.querySelector("[data-recommendation-list]");
    list.replaceChildren();
    // This panel is only seen with a session: «Entrar con Plane» in Nexo is not needed.
    const items = recommendations(profile, catalog.apps, catalog.news, catalog).filter(item => item.id !== "app:nexo");
    section.hidden = items.length === 0;
    for (const item of items) {
      try {
        const article = el("article", undefined, "card recommendation"), title = el("h3", item.title);
        article.append(el("span", item.kind, "chip"), title, el("p", item.text));
        const actions = el("div", undefined, "card-actions");
        for (const [label, href] of [[item.action_label ?? "Probar / abrir", item.href], ["Saber más", item.help]]) {
          if (typeof href !== "string" || !href) continue;
          const link = el("a", label, "more"); link.href = safeLink(href); actions.append(link);
        }
        if (item.availability_note) article.append(el("p", item.availability_note, "work-description"));
        actions.append(button("Descartar", async () => {
          if (busy) return;
          await save({ ...profile, dismissed: [...profile.dismissed, item.id] });
        }));
        article.append(actions); list.append(article);
      } catch { /* An invalid catalogue URL is not shown. */ }
    }
  }
  // Savings go in a queue: «Tu vista» saves at once even if the editor is open, and the editor saves later with the
  // theme and the background of that moment. `next` may be a function: it is evaluated when its turn comes. `keep`
  // leaves the dialog open («Tu vista» uses it).
  let queue = Promise.resolve();
  function save(next, options = {}) {
    const run = queue.then(() => saveNow(typeof next === "function" ? next() : next, options));
    queue = run.catch(() => false); return run;
  }
  // `seq` marks a saving of «Tu vista»: the last one to finish releases `wanted`.
  async function saveNow(next, { remove = false, keep = false, seq = 0 } = {}) {
    if (sessionEnded) return false;
    const started = generation;
    const view = location.hash;
    busy = true;
    if (!keep) editor.querySelectorAll("button").forEach(n => n.disabled = true);
    say("Guardando…");
    try {
      const result = await request(remove ? "DELETE" : "PUT", remove ? undefined : next);
      if (sessionEnded || started !== generation) return false;
      profile = result.profile ?? emptyProfile();
      if (result.csrf_token) csrf = result.csrf_token;
      if (seq && seq === wantedSeq) wanted = null;
      if (!keep) hide();
      say(view !== location.hash ? "" : remove ? "Tus preferencias se han borrado. Puedes configurarlas de nuevo en Mi perfil." : "Preferencias guardadas.");
      adapt(); return true;
    } catch {
      if (sessionEnded || started !== generation) return false;
      // If the last choice fails, what is saved is seen: the selector does not promise what was not saved.
      if (seq && seq === wantedSeq) { wanted = null; adapt(); }
      say("No hemos podido guardar tus preferencias. Vuelve a intentarlo; si tu sesión ha caducado, entra de nuevo."); return false;
    }
    finally { busy = false; editor.querySelectorAll("button").forEach(n => n.disabled = false); }
  }
  function updateAppPreferences() {
    const preferences = editor.querySelector("[data-profile-preferences]");
    if (!preferences || editor.hidden) return;
    const preview = panel.querySelector("[data-view-as]")?.value;
    const role = preview && preview !== "self" ? preview : user?.role;
    const links = [...panel.querySelector("[data-profile-app-preferences]").content.children].filter(link => sectionVisible(matrix, user, role, link.dataset.preferenceSection));
    preferences.replaceChildren();
    if (links.length) preferences.append(el("h3", "Preferencias de las aplicaciones"), ...links.map(link => link.cloneNode(true)));
  }
  function edit() {
    say("");
    const editing = profile.status !== "new";
    let draft = structuredClone(profile), step = 0;
    const draw = () => {
      show(); editor.replaceChildren();
      const title = el("h2", editing ? "Editar tus preferencias" : "Tu {marca}, a tu manera"); title.id = "profile-title"; title.tabIndex = -1;
      editor.append(el("span", `${editing ? "Edición" : "Paso"} ${step + 1} de 3`, "ox-eyebrow"), title, el("p", editing ? "Conservamos tus elecciones. Revisa lo que quieras cambiar y guarda al terminar." : "Elige lo que te sirve. Puedes saltarlo y cambiarlo después en Mi perfil."));
      const preferences = el("section"); preferences.dataset.profilePreferences = ""; editor.append(preferences);
      updateAppPreferences();
      const fields = el("fieldset"), legend = el("legend", ["¿Qué departamento y rol propones?", "¿Qué aplicaciones vas a usar?", "¿Qué te interesa descubrir?"][step]);
      fields.append(legend);
      const options = [ROLES, APPLICATIONS, INTERESTS][step], field = ["proposed_role", "apps", "interests"][step], choices = el("div", undefined, "profile-choices");
      for (const [id, label] of Object.entries(options)) {
        const row = el("label", undefined, "profile-choice"), input = el("input");
        input.type = step === 0 ? "radio" : "checkbox"; input.name = field; input.value = id;
        input.checked = step === 0 ? draft.proposed_role === id : draft[field].includes(id);
        input.addEventListener("change", () => { if (step === 0) draft.proposed_role = id; else draft[field] = [...choices.querySelectorAll("input:checked")].map(n => n.value); });
        row.append(input, el("span", step === 0 && id === "admin" ? "Administrador de {marca}" : label)); choices.append(row);
      }
      if (step === 0) {
        fields.append(el("p", isGuest ? "Tu cuenta es invitada de Plane: tu rol es Cliente, con acceso a los resultados que Plane te permite consultar." : "Administrador o Gerencia / CEO confirmarán tu propuesta. Hasta entonces, verás Inicio y lo que Plane ya te permite."));
        if (!isGuest) {
          fields.append(el("p", "Departamento: el equipo en el que trabajas. Rol: la función que propones para tu vista de {marca}. Administración es un departamento; Administrador de {marca} gestiona roles. Estas elecciones no conceden acceso a proyectos ni cambian tus permisos de Plane."));
          const departmentLabel = el("label", "Departamento propuesto "), department = el("select"); department.name = "proposed_department";
          const blank = el("option", "Sin propuesta"); blank.value = ""; department.append(blank);
          for (const [id, name] of Object.entries(DEPARTMENTS)) { const option = el("option", name); option.value = id; department.append(option); }
          department.value = draft.proposed_department ?? "";
          department.addEventListener("change", () => { draft.proposed_department = department.value || null; });
          departmentLabel.append(department); fields.append(departmentLabel);
        }
      }
      if (step !== 0 || !isGuest) fields.append(choices);
      editor.append(fields);
      if (step === 2) {
        const details = el("details"), summary = el("summary", "Elegir y ordenar los bloques del panel"); details.append(summary);
        details.append(el("p", "Los bloques vacíos te indican que no hay trabajo con esos filtros. Si los desactivas aquí, se ocultarán. Los permisos de Plane siguen mandando."));
        const list = el("div", undefined, "profile-blocks");
        const drawBlocks = () => {
          list.replaceChildren();
          const order = profileBlockOrder(draft);
          for (const key of [...order, ...Object.keys(BLOCKS).filter(k => !order.includes(k))]) {
            const row = el("div", undefined, "profile-block"), label = el("label"), input = el("input"); input.type = "checkbox"; input.checked = order.includes(key);
            input.addEventListener("change", () => { draft.block_order = input.checked ? [...order, key] : order.filter(k => k !== key); drawBlocks(); });
            label.append(input, el("span", BLOCKS[key])); row.append(label);
            const up = button(`Subir ${BLOCKS[key]}`, () => { const next = [...order], i = next.indexOf(key); [next[i - 1], next[i]] = [next[i], next[i - 1]]; draft.block_order = next; drawBlocks(); });
            up.disabled = order.indexOf(key) <= 0; row.append(up); list.append(row);
          }
        };
        drawBlocks(); details.append(list, button("Usar el orden según mi rol", () => { draft.block_order = null; drawBlocks(); })); editor.append(details);
        if (draft.dismissed.length) editor.append(button("Recuperar sugerencias descartadas", () => { draft.dismissed = []; say("Se recuperarán al guardar."); }));
      }
      const actions = el("div", undefined, "profile-actions");
      if (step) actions.append(button("Atrás", () => { step--; draw(); }));
      actions.append(button(step === 2 ? "Guardar mi perfil" : "Continuar", () => { if (step < 2) { step++; draw(); } else save(() => ({ ...draft, status: "complete", ...look() })); }, "ox-btn is-sm is-primary"));
      if (!editing) actions.append(button("Saltar por ahora", () => save(() => ({ ...emptyProfile(), status: "skipped", dismissed: profile.dismissed, ...look() }))));
      actions.append(button("Cerrar", () => { hide(); if (!open.hidden) open.focus(); }));
      editor.append(actions, button("Borrar mis preferencias", () => save(null, { remove: true }), "ox-btn is-sm is-ghost profile-remove"));
      void whatsappControls(editor);
      title.focus();
    };
    draw();
  }
  document.addEventListener("nexo:appearance", event => {
    if (!ready) return;
    // It is compared with the last choice, not with the profile not yet confirmed; the saving carries the latest when
    // its turn comes.
    const current = look();
    if (!Object.entries(event.detail).some(([key, value]) => current[key] !== value)) return;
    wanted = { ...current, ...event.detail };
    save(() => ({ ...profile, ...wanted }), { keep: true, seq: ++wantedSeq });
  });
  window.addEventListener("hashchange", () => { say(""); });
  panel.addEventListener("nexo:session-ended", () => {
    sessionEnded = true; generation++; ready = false; busy = false;
    panel.removeAttribute("data-profile-pending");
    profile = emptyProfile(); csrf = undefined; catalog = undefined; matrix = undefined; user = undefined; isGuest = false; wanted = null;
    hide(); editor.replaceChildren(); open.hidden = true;
    section.hidden = true; panel.querySelector("[data-recommendation-list]").replaceChildren();
    say("");
  });
  open?.addEventListener("click", () => { if (ready && !sessionEnded) edit(); });
  panel.querySelector("[data-view-as]")?.addEventListener("change", updateAppPreferences);
  panel.addEventListener("nexo:panel", adapt);
  async function initialize() {
    const started = generation;
    try {
      const response = await fetch(new URL("profile-catalog.json", base), { credentials: "same-origin" });
      if (!response.ok) throw new Error("catalog_failed");
      const loadedCatalog = await response.json();
      const loadedMatrix = await fetch(new URL("roles.json", base), { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).catch(() => null);
      if (sessionEnded || started !== generation) return;
      catalog = loadedCatalog; matrix = loadedMatrix ?? { roles: [] };
      if (!demo) {
        const response = await fetch("/auth/session", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15000) });
        if (!response.ok) throw new Error("session_failed");
        const session = await response.json();
        if (sessionEnded || started !== generation || !session.authenticated) return;
        user = session.user;
        isGuest = session.user?.is_guest === true || session.user?.role === "guest" || session.role === "client" || session.identity?.is_guest === true;
        csrf = session.csrf_token;
      }
      const data = demo ? { profile: null, csrf_token: "demo" } : await request("GET");
      if (sessionEnded || started !== generation) return;
      profile = data.profile ?? emptyProfile();
      if (!data.profile) profile.theme = document.documentElement.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
      csrf = data.csrf_token ?? csrf; ready = true; open.hidden = false;
      adapt();
      // «Mi perfil» from another page arrives as /#perfil (#420): the editor opens and the anchor returns to Inicio.
      const pedido = location.hash === "#perfil";
      if (pedido) history.replaceState(history.state, "", location.pathname + location.search + "#home");
      if (profile.status === "new" || pedido) edit();
    } catch { if (sessionEnded || started !== generation) return; say("Las preferencias no están disponibles. Puedes seguir usando el panel."); }
    finally {
      panel.removeAttribute("data-profile-pending");
      if (!panel.hasAttribute("data-session-pending")) {
        panel.querySelector(".shell-content")?.setAttribute("aria-busy", "false");
        panel.querySelector("[data-profile-editor]:not([hidden]) h2")?.focus();
      }
    }
  }
  initialize();
}
