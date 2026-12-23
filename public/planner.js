// Planificador (#180): paints nexo-planificador.v1 with the system «Marca». It only reads: each piece opens in Plane,
// which is where the month is cloned, the offer is changed or the ads are paused.
import { alerts, board, count, currentMonth, decision, legal, merge, money, monthLabel, monthName, nextOf, ORDERS,
  result, shiftMonth, SHOWS, stateLabel, summary, total, validity } from "./planner-model.js";

const PAGES = 20;
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined && text !== null) n.textContent = text; if (cls) n.className = cls; return n; };

export function mountPlanner({ host, request, planeLink }) {
  const $ = (s) => host.querySelector(s);
  const status = $("[data-planner-status]"), boardRoot = $("[data-planner-board]");
  const filters = { type: "all", dealer: "all", show: "all" };
  let month = currentMonth(), value = null, brand = null, model = "all", sequence = 0;

  function segmented(root, options, selected, pick) {
    root.replaceChildren(...options.map(([id, label]) => {
      const b = el("button", label); b.type = "button"; b.setAttribute("aria-pressed", String(id === selected));
      b.addEventListener("click", () => pick(id)); return b;
    }));
  }
  function months() {
    const now = currentMonth();
    segmented($("[data-planner-months]"), [-1, 0, 1].map((d) => [shiftMonth(now, d), monthLabel(shiftMonth(now, d))]), month,
      (id) => { if (id !== month) { month = id; load(); } });
  }
  function chips(root, options, selected, pick) {
    root.replaceChildren(...options.map(([id, label, n, alert]) => {
      const b = el("button", undefined, "ox-chip"); b.type = "button"; b.setAttribute("aria-pressed", String(id === selected));
      b.append(label); if (n !== undefined) b.append(" ", el("span", String(n), "n"));
      if (alert) { const dot = el("span", undefined, "pl-dot"); dot.title = "Con alertas"; b.append(dot); }
      b.addEventListener("click", () => pick(id)); return b;
    }));
  }

  function link(ref, text) {
    const href = ref && planeLink(ref.href);
    if (!href) return el("span", text);
    const a = el("a", text); a.href = href; a.target = "_blank"; a.rel = "noopener"; return a;
  }
  function tone(text, kind) { return el("span", text, `pl-tone is-${kind}`); }
  function figures(rows) {
    const t = total(rows);
    if (!t) return el("span", "Sin inversión con datos", "pl-muted");
    if (t.mixed) return el("span", "Monedas o definiciones distintas: ver cada pieza", "pl-muted");
    const out = el("span", undefined, "ox-num");
    out.append(`${money(t.spend)} · ${count(t.leads)} leads`);
    if (t.cpl != null) out.append(" · CPL ", el("b", money(t.cpl)));
    return out;
  }

  function card(row, list) {
    const next = nextOf(value, list), card = el("article", undefined, "pl-card");
    const warnings = alerts(row);
    if (warnings.length) { card.classList.add("has-alert"); card.append(el("p", warnings.join(" · "), "pl-alert")); }
    const tags = el("div", undefined, "pl-tags");
    if (row.vn_vo) tags.append(el("span", row.vn_vo.toUpperCase(), "pl-tag"));
    if (row.piece_type === "video") tags.append(el("span", "Vídeo", "pl-tag"));
    if (row.order_type) tags.append(el("span", ORDERS[row.order_type] ?? row.order_type, "pl-tag is-soft"));
    const title = el("h4", undefined, "pl-name"); title.append(link(row.work_item, row.work_item.name));
    card.append(tags, title);
    const facts = el("dl", undefined, "pl-facts");
    const fact = (label, ...value) => { facts.append(el("dt", label)); const dd = el("dd"); dd.append(...value); facts.append(dd); };
    fact("Estado", stateLabel(row));
    if (row.vehicle?.trim) fact("Versión", row.vehicle.trim);
    if (row.offer?.state === "available" && (row.offer.monthly_payment || row.offer.down_payment)) {
      fact("Oferta", [row.offer.monthly_payment && `${money(row.offer.monthly_payment)}/mes`, row.offer.down_payment && `entrada ${money(row.offer.down_payment)}`].filter(Boolean).join(" · "));
    }
    const v = validity(row.offer); fact("Validez", tone(v.text, v.tone));
    const l = legal(row.offer); if (l) fact("Legales", tone(l.text, l.tone));
    if (row.offer?.doubt_fields) fact("En duda", `${row.offer.doubt_fields} ${row.offer.doubt_fields === 1 ? "dato" : "datos"} de la ficha`);
    if (row.origin) fact("Viene de", row.origin.state === "unavailable" ? "una pieza que no puedes ver" : link(row.origin, row.origin.key));
    if (row.ads) fact("Anuncios", row.ads.linked ? `${row.ads.active} de ${row.ads.linked} activos` : "Sin anuncios enlazados");
    card.append(facts);
    const r = result(row), period = value.periods?.[list];
    if (r && !r.empty) {
      const kpis = el("div", undefined, "pl-kpis3");
      for (const [label, text] of [["CPL", money(r.cpl)], ["Leads", count(r.leads)], ["Gasto", money(r.spend)]]) {
        const k = el("div"); k.append(el("span", label), el("b", text, "ox-num")); kpis.append(k);
      }
      card.append(el("p", `Resultado en ${monthName(list === "previous" ? value.previous_month : value.month)}${r.more ? ` · +${r.more} lecturas más` : ""}`, "pl-sub"), kpis);
    } else if (row.ads) {
      card.append(el("p", !period ? "El mes aún no ha empezado." : r?.empty ? "Sin anuncios con datos en el mes." : "Sin resultado.", "pl-sub"));
    }
    const d = decision(row, next), foot = el("div", undefined, "pl-decision");
    foot.append(el("span", `¿Y en ${monthName(next)}?`), d.link ? (() => { const chip = tone("", d.tone); chip.append(link(d.link, d.text)); return chip; })() : tone(d.text, d.tone));
    card.append(foot);
    return card;
  }

  function render() {
    if (!value) return;
    const list = board(value, filters), s = summary(value, filters);
    const prev = value.previous_month, cur = value.month;
    $("[data-planner-lede]").textContent = `Campañas de ${monthName(cur)} por marca, modelo y concesionario, con ${monthName(prev)} al lado. Plane es la fuente: cada pieza se abre allí.`;
    // Header: the investment of the month is the main figure; the rest, counts.
    const kpis = $("[data-planner-kpis]"); kpis.replaceChildren();
    const kpi = (label, n, sub, hero) => { const k = el("div", undefined, "ox-kpi"); k.append(el("span", label, "ox-kpi-l"), el("span", n, hero ? "ox-hero-n ox-num" : "ox-kpi-n ox-num")); if (sub) k.append(el("span", sub, "ox-kpi-s")); kpis.append(k); };
    const t = s.total;
    kpi(`Inversión en ${monthName(cur)}`, t && !t.mixed ? money(t.spend) : "—", t && !t.mixed ? `${count(t.leads)} leads${t.cpl != null ? ` · CPL ${money(t.cpl)}` : ""}` : value.periods?.current ? "Solo proyectos con datos" : "El mes no ha empezado", true);
    kpi("Piezas del mes", count(s.pieces), `${count(s.live)} con anuncios activos · ${count(s.pending)} sin terminar`);
    kpi(`Siguen de ${monthName(prev)}`, count(s.continued), `de ${count(s.previous)} · ${count(s.undecided)} sin decidir`);
    kpi("Con alertas", count(s.alerts), "Oferta caducada o sin fecha con anuncios activos");

    const dealers = (value.projects ?? []).map((p) => p.project);
    const select = $("[data-planner-dealer]");
    select.replaceChildren(new Option("Todos", "all"), ...dealers.map((p) => new Option(p.name || p.identifier, p.id)));
    select.value = dealers.some((p) => p.id === filters.dealer) ? filters.dealer : "all";
    const missing = (value.projects ?? []).filter((p) => p.cycles?.current?.state !== "available");
    const note = $("[data-planner-cycles]");
    note.hidden = !missing.length;
    note.textContent = missing.length ? `${missing.length === 1 ? "Un concesionario no tiene" : `${missing.length} concesionarios no tienen`} ciclo de ${monthName(cur)} en Plane: ${missing.map((p) => p.project.name || p.project.identifier).join(", ")}.` : "";

    if (!list.some((b) => b.name === brand)) brand = list[0]?.name ?? null;
    chips($("[data-planner-brands]"), list.map((b) => [b.name, b.name, b.count, b.alerts > 0]), brand, (id) => { brand = id; model = "all"; render(); });
    const models = list.find((b) => b.name === brand)?.models ?? [];
    if (model !== "all" && !models.some((m) => m.name === model)) model = "all";
    chips($("[data-planner-models]"), [["all", "Todos los modelos"], ...models.map((m) => [m.name, m.name, m.count, m.alerts > 0])], model, (id) => { model = id; render(); });

    if (!list.length) {
      const empty = el("div", undefined, "ox-empty"); empty.append(el("b", `No hay campañas en ${monthName(cur)} ni en ${monthName(prev)} con estos filtros.`),
        el("span", "Las piezas salen de los ciclos del mes de cada proyecto en Plane."));
      boardRoot.replaceChildren(empty); return;
    }
    boardRoot.replaceChildren(...models.filter((m) => model === "all" || m.name === model).map((m) => {
      const section = el("section", undefined, "pl-model ox-card"), head = el("header", undefined, "pl-model-h"), name = el("div");
      name.append(el("p", brand, "ox-eyebrow"), el("h3", m.name, "ox-card-t"));
      const sum = el("p", undefined, "pl-sum"); sum.append(`${monthLabel(cur)}: `, figures(m.dealers.flatMap((d) => d.current)));
      head.append(name, sum);
      const grid = el("div", undefined, "pl-grid");
      const cols = el("div", undefined, "pl-row pl-cols"); cols.setAttribute("aria-hidden", "true");
      cols.append(el("span", "Concesionario"), el("span", `${monthLabel(prev)} · anterior`), el("span", monthLabel(cur)));
      grid.append(cols);
      for (const d of m.dealers) {
        const row = el("div", undefined, "pl-row"), who = el("div", undefined, "pl-dealer");
        who.append(el("b", d.project.name || d.project.identifier), figures(d.current));
        const cell = (rows, list, label) => {
          const c = el("div", undefined, `pl-cell${list === "previous" ? " is-prev" : ""}`); c.setAttribute("aria-label", label);
          c.append(...(rows.length ? rows.map((r) => card(r, list)) : [el("p", "Nada este mes.", "pl-none")])); return c;
        };
        row.append(who, cell(d.previous, "previous", monthLabel(prev)), cell(d.current, "current", monthLabel(cur)));
        grid.append(row);
      }
      section.append(head, grid);
      return section;
    }));
  }

  function message(kind, title, text, retry) {
    const box = el("div", undefined, kind === "error" ? "ox-error" : "ox-empty"); box.setAttribute("role", kind === "error" ? "alert" : "status");
    box.append(el("b", title)); if (text) box.append(el("span", text));
    if (retry) { const b = el("button", "Volver a intentar", "ox-btn is-secondary is-sm"); b.type = "button"; b.addEventListener("click", load); box.append(b); }
    boardRoot.replaceChildren(box);
  }

  async function load() {
    const id = ++sequence; months(); value = null;
    // What belongs to the previous month does not stay in view: if this reading fails, nothing looks current.
    for (const key of ["kpis", "brands", "models"]) $(`[data-planner-${key}]`).replaceChildren();
    $("[data-planner-cycles]").hidden = true;
    host.setAttribute("aria-busy", "true"); status.textContent = `Cargando ${monthName(month)}…`;
    boardRoot.replaceChildren(...[0, 1].map(() => el("div", undefined, "pl-skel ox-skel")));
    try {
      const pages = [];
      let cursors = {};
      do {
        const params = new URLSearchParams({ month, ...Object.fromEntries(Object.entries(cursors).filter(([, c]) => c).map(([k, c]) => ["cursor_" + k, c])) });
        const page = await request("/api/sections/planner?" + params);
        if (id !== sequence) return;
        if (page?.schema_version !== "nexo-planificador.v1" || !Array.isArray(page.current) || !Array.isArray(page.previous)) throw new Error("invalid_response");
        pages.push(page); cursors = page.next_cursor ?? {};
        if (pages.length > 1) status.textContent = `Cargando ${monthName(month)}… (${pages.length} páginas)`;
      } while (Object.values(cursors).some(Boolean) && pages.length < PAGES);
      value = merge(pages);
      status.textContent = Object.values(cursors).some(Boolean) ? "Hay más piezas de las que caben: elige un concesionario." : "";
      render();
    } catch (error) {
      if (id !== sequence || error.message === "authentication_required") return;
      status.textContent = "";
      if (error.status === 403) message("error", "Sin acceso al Planificador", "Plane no te deja leer estos proyectos. Pide acceso al responsable.");
      else if (error.status === 404) message("empty", "El Planificador aún no tiene datos", "Llega con la próxima versión de Plane, que trae su lectura.");
      else if (error.message === "read_limit") message("error", "Demasiadas piezas para una lectura", "Elige un concesionario y vuelve a intentarlo.", true);
      else message("error", "No hemos podido cargar el Planificador", "Puede ser un fallo momentáneo de Plane.", true);
    } finally { if (id === sequence) host.removeAttribute("aria-busy"); }
  }

  const types = () => segmented($("[data-planner-type]"), [["all", "VN y VO"], ["vn", "VN"], ["vo", "VO"]], filters.type, (id) => { filters.type = id; types(); render(); });
  types();
  $("[data-planner-dealer]").addEventListener("change", (event) => { filters.dealer = event.target.value; render(); });
  $("[data-planner-refresh]").addEventListener("click", load);
  const shows = () => chips($("[data-planner-shows]"), Object.entries(SHOWS), filters.show, (id) => { filters.show = id; shows(); render(); });
  shows(); months();

  return {
    setActive(active) { if (active && !value && !host.hasAttribute("aria-busy")) load(); },
    clear() { sequence++; value = null; brand = null; model = "all"; boardRoot.replaceChildren(); status.textContent = ""; host.removeAttribute("aria-busy"); },
  };
}
