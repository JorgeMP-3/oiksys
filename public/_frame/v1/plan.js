// Plan: the campaign chain and area queues, from the existing month read. No writes.
import { areas, chain, chainMarks, planAddress, planState, remainingCursors } from "./plan-model.js";
import { dinero } from "../../dinero.js";
import { session } from "./page.js";
import T from "./es.js";
import FRAME_PAGES from "./pages.js";
import { myClientsOf, planClientPageOf } from "./clients-model.js";
import { el, fold, read } from "./dom.js";
import { planeLinkNeeded, planeLinkState } from "./plane-link.js";
import { planeLink } from "./work-model.js";
import { alerts, board, count, currentMonth, decision, legal, merge, money, monthLabel, monthName, nextOf, NO_BRAND, NO_MODEL, ORDERS,
  result, shiftMonth, SHOWS, stateLabel, summary, total, validity } from "../../planner-model.js";

// A cell of the board (one dealer in one month) shows this many pieces and keeps the rest behind «Ver N más»: a
// piece is a tall card, and a dealer can have a dozen of one model in a month. The usual month has no button.
const PAGES = 20, FIRST = 3, t = T.plan;
const host = session && document.querySelector("[data-ok-plan]");

if (host) {
  const $ = (selector) => host.querySelector(selector);
  const status = $("[data-ok-plan-status]"), boardRoot = $("[data-ok-plan-board]");
  const where = { plane: host.dataset.okPlane, workspace: session.workspace?.slug };
  const initial = planState(location.href), filters = initial.filters;
  const asTheyStart = () => filters.type === "all" && filters.dealer === "all" && filters.show === "all";
  const nav = $("[data-ok-plan-nav]"), bar = $("[data-ok-plan-filters]");
  let { month, brand, model } = initial;
  const view = initial.view, targeted = new URL(location.href).hash.slice(1);
  let value = null, sequence = 0, partial = false;
  const address = (options) => planAddress(location.href, { month, brand, model, filters, view }, options);
  // The address says what is shown. What the person chooses (a month, a filter, a brand, a model) adds an entry to
  // the history, so Back returns to what they saw before; what the page settles on its own (the first brand of a
  // month) replaces the entry it is on. `chosen` is on only while a choice of the person is being applied.
  // A choice made while a month is being read has no board to draw yet, but it is still the person's step: the
  // address takes it then, and the answer that arrives later only settles on it (it replaces, never adds).
  let chosen = false;
  const choose = (apply) => { chosen = true; try { apply(); if (!value) saveAddress(); } finally { chosen = false; } };
  const saveAddress = () => {
    const next = address({ campaign: targeted.startsWith("campaign-") ? targeted.slice(9) : null }), now = new URL(location.href);
    if (next !== now.pathname + now.search + now.hash) globalThis.history?.[chosen ? "pushState" : "replaceState"](null, "", next);
    $("[data-ok-plan-views]").replaceChildren(...Object.entries(t.views).map(([id, text]) =>
      el("a", { href: address({ view: id }), "aria-current": id === view ? "page" : null, text })));
  };
  const numbered = (n) => partial ? t.partialCount(count(n)) : count(n);
  $("[data-ok-plan-people]").hidden = new URL(location.href).searchParams.get("vista") !== "personas";
  let clients = [];
  read("/api/bff/v1/my-clients").then((body) => { clients = myClientsOf(body); render(); }).catch(() => {});
  const clientName = (project) => {
    const href = planClientPageOf(project, clients, FRAME_PAGES.clients), text = project.name || project.identifier;
    return href ? el("a", { class: "ok-link", href, text }) : el("b", { text });
  };
  // The cells whose rest the person has shown stay open through filters, brands and models until the month is read
  // again: a filter that only redraws the board does not fold them back.
  const opened = new Set();

  const pressed = (root, cls, options, selected, pick) => root.replaceChildren(...options.map(([id, label, n, alert]) => {
    const button = el("button", { type: "button", class: cls, "aria-pressed": String(id === selected) }, label,
      n !== undefined && el("span", { class: "ok-chip-n ok-num", text: numbered(n) }), alert && el("span", { class: "ok-dot is-bad" }), alert && el("span", { class: "ok-sr", text: t.withAlerts }));
    button.addEventListener("click", () => choose(() => pick(id)));
    return button;
  }));
  const months = () => {
    const now = currentMonth();
    pressed($("[data-ok-plan-months]"), null, [-1, 0, 1].map((delta) => [shiftMonth(now, delta), monthLabel(shiftMonth(now, delta))]), month, (id) => { if (id !== month) { month = id; saveAddress(); load(); } });
  };
  // A piece opens in the installation's Plane, in a new tab; what is not a link of that Plane stays as text.
  const link = (ref, text) => {
    const href = ref && planeLink(ref.href, where);
    return href ? el("a", { class: "ok-link", href, target: "_blank", rel: "noopener", text }) : el("span", { text });
  };
  const tone = (text, kind, child) => el("span", { class: "ok-badge" + (["good", "warn", "bad"].includes(kind) ? ` is-${kind}` : "") }, child ?? text);
  function figures(rows) {
    const sum = total(rows);
    if (partial || !sum) return el("span", { class: "ok-meta", text: t.noSpend });
    if (sum.mixed) return el("span", { class: "ok-meta", text: t.mixed });
    return el("span", { class: "ok-num" }, `${money(sum.spend)} · ${count(sum.leads)} leads`, sum.cpl != null && " · CPL ", sum.cpl != null && el("b", { text: money(sum.cpl) }));
  }

  function campaignChain(row) {
    const state = chain(row), labels = t.chain;
    const steps = {
      offer: labels.offer[state.offer],
      pieces: labels.piecePhase[row.phase] ?? labels.pieceState[state.pieces.state],
      ads: state.ads === "running" ? labels.active(row.ads.active) : labels.ads[state.ads],
      results: state.results.state === "available" ? labels.leads(count(state.results.leads)) : labels.results[state.results.state],
    };
    return el("ol", { class: "ok-plan-chain", "aria-label": labels.label }, ...Object.entries(steps).map(([id, text]) =>
      el("li", {}, el("b", { class: "ok-label", text: labels.steps[id] }), el("span", { text }),
        state.stopped === id && el("strong", { class: "ok-badge is-warn", text: labels.stopped }))));
  }
  // The same chain, drawn: one path of four stretches over the words (chainMarks: the stop, what the read
  // establishes as done, and the rest). The words under it say the same, so the drawing is hidden from a screen reader.
  const chainTrack = (row) => el("span", { class: "ok-track", "aria-hidden": "true" }, ...chainMarks(row).map((mark) => el("span", { class: mark ? `is-${mark}` : null })));

  function piece(row, list) {
    const next = nextOf(value, list), warnings = alerts(row), facts = [];
    const fact = (label, ...content) => facts.push(el("dt", { text: label }), el("dd", {}, ...content));
    fact(t.facts.state, stateLabel(row));
    if (row.vehicle?.trim) fact(t.facts.trim, row.vehicle.trim);
    if (row.offer?.state === "available" && (row.offer.monthly_payment || row.offer.down_payment)) {
      fact(t.facts.offer, [row.offer.monthly_payment && t.monthly(money(row.offer.monthly_payment)), row.offer.down_payment && t.down(money(row.offer.down_payment))].filter(Boolean).join(" · "));
    }
    const valid = validity(row.offer), legals = legal(row.offer);
    fact(t.facts.validity, tone(valid.text, valid.tone));
    if (legals) fact(t.facts.legal, tone(legals.text, legals.tone));
    if (row.offer?.doubt_fields) fact(t.facts.doubt, t.doubts(row.offer.doubt_fields));
    if (row.origin) fact(t.facts.origin, row.origin.state === "unavailable" ? t.hiddenOrigin : link(row.origin, row.origin.key));
    if (row.ads) fact(t.facts.ads, row.ads.linked ? t.ads(row.ads.active, row.ads.linked) : t.noAds);
    const outcome = result(row), period = value.periods?.[list], choice = decision(row, next);
    return el("article", { id: `campaign-${list === "previous" ? "previous-" : ""}${row.work_item.id}`, tabindex: "-1", class: "ok-piece" + (warnings.length ? " has-alert" : "") },
      warnings.length > 0 && el("p", { class: "ok-piece-alert", text: warnings.join(" · ") }),
      el("div", { class: "ok-piece-tags" }, row.vn_vo && el("span", { class: "ok-badge is-accent", text: row.vn_vo.toUpperCase() }),
        row.piece_type === "video" && el("span", { class: "ok-badge", text: t.video }), row.order_type && el("span", { class: "ok-badge", text: ORDERS[row.order_type] ?? row.order_type })),
      el("h3", { class: "ok-item-title" }, link(row.work_item, row.work_item.name)),
      chainTrack(row), campaignChain(row),
      el("dl", { class: "ok-facts" }, ...facts),
      outcome && !outcome.empty
        ? el("div", {}, ...row.results.map((group, index) => el("div", {},
          row.results.length > 1 && el("p", { class: "ok-meta", text: t.resultGroup(group.currency, index + 1) }),
          el("dl", { class: "ok-piece-kpis", "aria-label": t.resultIn(monthName(list === "previous" ? value.previous_month : value.month)) },
            ...[[t.cpl, dinero(group.cpl, group.currency)], [t.leads, count(group.leads)], [t.spend, dinero(group.spend, group.currency)]].map(([label, text]) =>
              el("div", {}, el("dt", { class: "ok-label", text: label }), el("dd", { class: "ok-num", text })))))))
        : row.ads && el("p", { class: "ok-meta", text: !period ? t.notStarted : outcome?.empty ? t.noData : t.noResult }),
      el("p", { class: "ok-piece-foot" }, el("span", { text: t.andIn(monthName(next)) }), choice.link ? tone("", choice.tone, link(choice.link, choice.text)) : tone(choice.text, choice.tone)));
  }

  function render() {
    if (!value) return;
    const list = board(value, filters), sum = summary(value, filters), previous = value.previous_month, current = value.month;
    $("[data-ok-plan-lede]").textContent = t.ledeOf(monthName(current), monthName(previous));
    const all = !partial && sum.total, figure = (label, text, note) => el("div", { class: "ok-metric" }, el("dt", { class: "ok-label", text: label }),
      el("dd", { class: "ok-figure" + (text === "—" ? " is-unknown" : ""), text }), note && el("dd", { class: "ok-meta", text: note }));
    $("[data-ok-plan-kpis]").replaceChildren(
      figure(t.kpi.spend(monthName(current)), all && !all.mixed ? money(all.spend) : "—", all && !all.mixed ? t.kpi.leads(count(all.leads), all.cpl != null ? money(all.cpl) : null) : partial ? t.tooMany : value.periods?.current ? t.kpi.onlyAnalysis : t.kpi.notStarted),
      figure(t.kpi.pieces, numbered(sum.pieces), t.kpi.piecesNote(numbered(sum.live), numbered(sum.pending))),
      figure(t.kpi.continued(monthName(previous)), numbered(sum.continued), t.kpi.continuedNote(numbered(sum.previous), numbered(sum.undecided))),
      figure(t.kpi.alerts, numbered(sum.alerts), t.kpi.alertsNote));
    $("[data-ok-plan-kpis]").hidden = false;

    const dealers = (value.projects ?? []).map((entry) => entry.project), select = $("[data-ok-plan-dealer]");
    select.replaceChildren(el("option", { value: "all", text: t.allDealers }), ...dealers.map((project) => el("option", { value: project.id, text: project.name || project.identifier })));
    select.value = dealers.some((project) => project.id === filters.dealer) ? filters.dealer : "all";
    const missing = (value.projects ?? []).filter((entry) => entry.cycles?.current?.state !== "available"), note = $("[data-ok-plan-cycles]");
    note.hidden = !missing.length;
    note.textContent = missing.length ? t.noCycle(missing.map((entry) => entry.project.name || entry.project.identifier), monthName(current)) : "";

    if (view === "mes" && !list.some((entry) => entry.name === brand) || brand && !list.some((entry) => entry.name === brand)) brand = view === "areas" ? null : list[0]?.name ?? null;
    pressed($("[data-ok-plan-brands]"), "ok-chip", [...(view === "areas" ? [[null, t.allBrands]] : []), ...list.map((entry) => [entry.name, entry.name, entry.count, entry.alerts > 0])], brand, (id) => { brand = id; model = "all"; render(); });
    const models = brand ? list.find((entry) => entry.name === brand)?.models ?? [] : [];
    if (model !== "all" && !models.some((entry) => entry.name === model)) model = "all";
    pressed($("[data-ok-plan-models]"), "ok-chip", models.length ? [["all", t.allModels], ...models.map((entry) => [entry.name, entry.name, entry.count, entry.alerts > 0])] : [], model, (id) => { model = id; render(); });

    saveAddress();

    // Nothing in either month with every filter as it starts: no filter can show anything, and four zeros say
    // nothing the sentence does not.
    const none = !list.length && asTheyStart();
    $("[data-ok-plan-kpis]").hidden = none; bar.hidden = none;
    if (!list.length && view === "mes") return boardRoot.replaceChildren(el("div", { class: "ok-state", role: "status" }, el("b", { text: partial ? t.partialEmpty : (none ? t.emptyAll : t.empty)(monthName(current), monthName(previous)) }), el("p", { text: partial ? t.tooMany : t.emptyNote })));
    if (view === "areas") {
      const queues = areas(value, filters, brand, model);
      boardRoot.replaceChildren(...queues.map(({ id, items }) => el("section", { class: "ok-card ok-board" },
        el("header", { class: "ok-board-h" }, el("h2", { class: "ok-h2", text: t.areas[id] }), el("p", { class: "ok-meta", text: t.areaCount(items.length, partial) })),
        items.length ? el("ul", { class: "ok-plan-area" }, ...items.map(({ row, project, reasons }) => el("li", {},
          el("h3", { class: "ok-item-title" }, el("a", { class: "ok-link", href: planAddress(location.href, { month, brand: row.vehicle?.brand?.trim() || NO_BRAND, model: row.vehicle?.brand ? row.vehicle?.model?.trim() || NO_MODEL : NO_BRAND, filters, view }, { view: "mes", campaign: row.work_item.id }), text: row.work_item.name })),
          el("p", { class: "ok-meta", text: project?.name || project?.identifier || row.project_id }),
          el("p", { text: reasons.map((reason) => t.reasons[reason]).join(" · ") })))) : el("p", { text: partial ? t.tooMany : t.areaEmpty }))));
      return;
    }
    boardRoot.replaceChildren(...models.filter((entry) => model === "all" || entry.name === model).map((entry) => {
      // The pieces are those the filters leave, so «Ver N más» counts what this cell holds after them.
      const cell = (rows, which, label, dealer) => {
        const key = JSON.stringify([brand, entry.name, dealer.project.id, which]), pieces = rows.map((row) => piece(row, which));
        const rest = !opened.has(key) && !rows.some((row) => `campaign-${row.work_item.id}` === targeted) && fold(pieces, FIRST, T.frame.rest, () => opened.add(key));
        return el("div", { class: "ok-board-cell" + (which === "previous" ? " is-prev" : ""), role: "group", "aria-label": label },
          el("p", { class: "ok-label ok-board-when", text: label }), ...(pieces.length ? pieces : [el("p", { class: "ok-meta", text: t.nothing })]), rest);
      };
      return el("section", { class: "ok-card ok-board" },
        el("header", { class: "ok-board-h" }, el("div", {}, el("p", { class: "ok-label", text: brand }), el("h2", { class: "ok-h2", text: entry.name })),
          el("p", { class: "ok-meta" }, `${monthLabel(current)}: `, figures(entry.dealers.flatMap((dealer) => dealer.current)))),
        el("div", { class: "ok-board-row ok-board-cols", "aria-hidden": "true" }, el("span", { class: "ok-label", text: t.dealer }), el("span", { class: "ok-label", text: t.previousCol(monthLabel(previous)) }), el("span", { class: "ok-label", text: monthLabel(current) })),
        ...entry.dealers.map((dealer) => el("div", { class: "ok-board-row" },
          el("div", { class: "ok-board-who" }, clientName(dealer.project), figures(dealer.current)),
          cell(dealer.previous, "previous", monthLabel(previous), dealer), cell(dealer.current, "current", monthLabel(current), dealer))));
    }));
  }

  function message(kind, [title, text], retry) {
    const again = retry ? el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry }) : null;
    again?.addEventListener("click", load);
    boardRoot.replaceChildren(el("div", { class: "ok-state", role: kind === "error" ? "alert" : "status" }, el("b", { text: title }), text && el("p", { text }), again));
  }

  async function load() {
    const id = ++sequence;
    months(); value = null; partial = false; opened.clear();
    // Nothing of the month before stays in view: if this reading fails, nothing looks current.
    for (const key of ["kpis", "brands", "models"]) $(`[data-ok-plan-${key}]`).replaceChildren();
    $("[data-ok-plan-kpis]").hidden = true; $("[data-ok-plan-cycles]").hidden = true;
    host.setAttribute("aria-busy", "true"); status.textContent = t.loading(monthName(month));
    nav.hidden = false;
    boardRoot.replaceChildren(el("div", { class: "ok-card is-sunk" }, el("span", { class: "ok-skel is-figure" }), el("br"), el("span", { class: "ok-skel" })));
    try {
      const pages = [];
      let cursors = null;
      do {
        const params = new URLSearchParams({ month, ...Object.fromEntries(Object.entries(cursors ?? {}).filter(([, cursor]) => cursor).map(([key, cursor]) => ["cursor_" + key, cursor])) });
        const page = await read("/api/sections/planner?" + params, { timeout: 65_000 });
        if (id !== sequence) return;
        if (page?.schema_version !== "nexo-planificador.v1" || !Array.isArray(page.current) || !Array.isArray(page.previous)) throw new Error("invalid_response");
        pages.push(page); cursors = remainingCursors(cursors, page.next_cursor);
        if (pages.length > 1) status.textContent = t.loadingPages(monthName(month), pages.length);
      } while (Object.values(cursors).some(Boolean) && pages.length < PAGES);
      partial = Object.values(cursors).some(Boolean);
      value = merge(pages);
      status.textContent = Object.values(cursors).some(Boolean) ? t.tooMany : "";
      render();
      if (targeted.startsWith("campaign-")) {
        const target = document.getElementById?.(targeted);
        if (target) {
          target.focus();
        }
      }
    } catch (error) {
      if (id !== sequence) return;
      status.textContent = "";
      if (error.status === 401) boardRoot.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: T.frame.noSession }), el("a", { class: "ok-btn is-primary", href: location.pathname, text: T.frame.again })));
      else if (error.status === 403) message("error", t.failed.denied);
      else if (error.status === 404) message("empty", t.failed.missing);
      // Without a Plane link no month and no «Actualizar» can bring anything: only what is missing stays.
      else if (planeLinkNeeded(error)) { boardRoot.replaceChildren(planeLinkState(planeLinkNeeded(error))); nav.hidden = true; bar.hidden = true; }
      else if (error.status === 409 && error.code === "read_limit") message("error", t.failed.tooBig, true);
      else message("error", t.failed.down, true);
    } finally { if (id === sequence) host.removeAttribute("aria-busy"); }
  }

  const types = () => pressed($("[data-ok-plan-type]"), null, Object.entries(t.types), filters.type, (id) => { filters.type = id; types(); render(); });
  const shows = () => pressed($("[data-ok-plan-shows]"), "ok-chip", Object.entries(SHOWS), filters.show, (id) => { filters.show = id; shows(); render(); });
  $("[data-ok-plan-dealer]").addEventListener("change", (event) => choose(() => { filters.dealer = event.target.value; render(); }));
  // Back and Forward: the address of before is shown again. Another month is read; the other view is another
  // document, read whole.
  globalThis.addEventListener?.("popstate", () => {
    const back = planState(location.href);
    if (back.view !== view) return location.reload();
    const read = back.month !== month;
    ({ month, brand, model } = back);
    Object.assign(filters, back.filters);
    months(); types(); shows();
    if (read) load(); else render();
  });
  $("[data-ok-plan-refresh]").addEventListener("click", load);
  saveAddress(); types(); shows(); load();
}
