// OikSys frame v1 · Clientes: /next/clientes/ is the list of the person's clients; with ?cliente=<cl_…> it is
// the page of one. Everything waits for the list (GET /api/bff/v1/my-clients); then each block is asked to its owner
// with the person's session, loads alone and fails alone: a block whose owner denies the person is omitted, one
// whose owner does not answer says so with «Reintentar», and nothing that was not read is shown as zero.
// Read only: this page writes nothing. The rules live in clients-model.js.
import { session } from "./page.js";
import T from "./es.js";
import PAGES from "./pages.js";
import { columnHead, el, phoneRows, read, tableBox } from "./dom.js";
import { connectHref, planeLinkNeeded, planeLinkOfSession, planeLinkState } from "./plane-link.js";
import { nameAdministrators } from "./admins-model.js";
import { planeLink } from "./work-model.js";
import { batchAnswers, batchMissing, count, delta, money } from "./inicio-model.js";
import { ADS_SHOWN, CLIENT_PERIODS, attentionOf, clientPeriodOf, clientsAddress, commonPeriodOf, listFilter, listFilterOf, FILTER_MAX, adsDatesOf, crmCostsOf, clientWebsOf, publishedWebOf, FILTER_FROM, figureColumns, periodOf, adsBlockOf, adsOf, blockFailure, chosenOf, clientOf, crmBlockOf, currentMonth, everyDenied, listFailure, listFigures, matching, membershipNotice, merge, monthName,
  myClientsOf, planBlockOf, studioBlockOf } from "./clients-model.js";

const t = T.clients, ADS = "/api/anuncios/v1", PERIOD = "last_30_days", PLANNER_PAGES = 20;
const root = session && document.querySelector("[data-ok-clients]");

const skeleton = () => el("div", { class: "ok-card is-sunk" }, el("span", { class: "ok-skel is-figure" }), el("br"), el("span", { class: "ok-skel" }));
const state = ([title, text], ...actions) => el("div", { class: "ok-state" }, el("b", { text: title }), text && el("p", { text }), ...actions);
const retryButton = (load, quiet = false) => {
  const button = el("button", { class: "ok-btn is-sm" + (quiet ? " is-quiet" : ""), type: "button", text: t.retry });
  button.addEventListener("click", load);
  return button;
};
// Good and bad, as in Inicio: more leads is good, a higher cost per lead is bad; the word says it as well as the colour.
function change(value, { lowerIsBetter = false, quiet = false } = {}) {
  const text = delta(value);
  if (!text) return null;
  const good = value === 0 ? null : (value > 0) !== lowerIsBetter;
  return el("span", { class: "ok-delta" + (good == null ? "" : good ? " is-good" : " is-bad") }, text,
    good != null && el("span", { class: quiet ? "ok-sr" : null, text: " " + (good ? t.better : t.worse) }));
}
const figure = (label, value, tag) => el("div", { class: "ok-metric" }, el("dt", { class: "ok-label", text: label }),
  el("dd", { class: "ok-figure" + (value === "—" ? " is-unknown" : ""), text: value }), tag && el("dd", {}, tag));

if (root) {
  const $ = (name) => document.querySelector(`[data-ok-clients-${name}]`);
  const local = session.installed?.plane === false;
  const title = $("title"), lede = $("lede"), crumb = $("crumb"), status = $("status"), body = $("body");
  const where = { plane: root.dataset.okPlane, workspace: session.workspace?.slug };
  // Said once per change, in the one status line of the page.
  const say = (text) => { status.textContent = text; };
  const ended = () => { body.setAttribute("aria-busy", "false"); body.replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: T.frame.noSession }), el("a", { class: "ok-btn is-primary", href: location.pathname + location.search, text: T.frame.again }))); };

  // Back and Forward inside this page: the page of a client hears them (its period); anything else is read whole.
  let onReturn = () => location.reload();
  globalThis.addEventListener?.("popstate", () => onReturn());

  // Every read here can be asked again while it is pending («Reintentar» twice, another period, Back and Forward):
  // each one takes a number, and an answer that is not of the last one asked is dropped before it touches the page.
  let starts = 0;
  async function start() {
    const mine = ++starts, chosen = chosenOf(location.search);
    body.setAttribute("aria-busy", "true");
    body.replaceChildren(skeleton());
    say(t.loading);
    let clients, missing;
    try { const answer = await read("/api/bff/v1/my-clients"); if (mine !== starts) return; clients = myClientsOf(answer); missing = membershipNotice(answer, session); } catch (error) {
      if (mine !== starts) return;
      body.setAttribute("aria-busy", "false");
      const failure = listFailure(error);
      say("");
      if (failure === "ended") return ended();
      if (failure !== "denied") return body.replaceChildren(state(t.states.down, retryButton(start)));
      // Today's sentence first; it names who administers once the names arrive, as every other denial.
      const sentence = el("p", { text: t.states.denied[1] });
      body.replaceChildren(el("div", { class: "ok-state" }, el("b", { text: t.states.denied[0] }), sentence));
      return nameAdministrators(sentence, t.states.deniedNamed, T.admins);
    }
    body.setAttribute("aria-busy", "false");
    if (chosen.kind === "list") return showList(clients, missing);
    const client = clientOf(clients, chosen);
    // Not on the person's list, malformed or repeated: one answer, and the address is never written into the page.
    if (!client) { title.textContent = t.title; say(t.states.unknown[0]); return body.replaceChildren(state(t.states.unknown, el("a", { class: "ok-btn", href: PAGES.clients, text: t.list }))); }
    showClient(client);
  }

  // ── The list ─────────────────────────────────────────────────────────────────────────────────────────────────────
  // The totals of every client in one read; an Anuncios image without it (404 or 405) gets one read per client, and
  // is not asked again in this page load. Same reads as Inicio.
  let batch = true;
  async function adsFigures(clients) {
    const matched = adsOf(clients, (await read(ADS + "/clients"))?.clients);
    if (!matched.length) return new Map();
    const open = matched.map((entry) => entry.client);
    if (batch) {
      try {
        const answer = batchAnswers(open, await read(`${ADS}/clients/totals?period=${PERIOD}`));
        return listFigures(matched.filter((entry) => answer.open.includes(entry.client)), answer.settled);
      } catch (error) {
        // Every client omitted from the batch (403 ads_denied): Anuncios reads none of them for this person. That is
        // a denial, said as such by load(), never «no client has ads».
        if (!batchMissing(error)) throw error;
        batch = false;
      }
    }
    const settled = await Promise.allSettled(open.map((client) => read(`${ADS}/clients/${encodeURIComponent(client.id)}/totals?period=${PERIOD}`)));
    if (everyDenied(settled)) throw Object.assign(new Error("ads_denied"), { status: 403 });
    return listFigures(matched, settled);
  }

  function showList(clients, missing) {
    title.textContent = t.title;
    lede.textContent = t.lede;
    // Plane membership unknown: some client seen only through Plane may be missing. One line; the page's status says the rest.
    // Without a Plane link this line is the only place of the page that says it, so it carries the way to connect.
    const connect = planeLinkOfSession(session)?.connect;
    const partial = missing === "link" ? el("p", { class: "ok-meta" }, t.planeMissing, connect && " ", connect && el("a", { class: "ok-link", href: connectHref(connect), text: T.planeLink.connect }))
      : missing === "down" ? el("p", { class: "ok-meta", text: t.planeDown }) : null;
    if (!clients.length) {
      // No client, so no figures of Anuncios: the lede does not promise them.
      lede.textContent = local ? T.local.clientsHelp : t.ledeNoAds;
      say(t.states.empty[0]);
      // Whom to ask for a client: the general sentence, then the names of who administers when they arrive.
      const sentence = el("p", { text: local ? T.local.noClients : t.states.empty[1] });
      body.replaceChildren(...[partial, el("div", { class: "ok-state" }, el("b", { text: t.states.empty[0] }), sentence)].filter(Boolean));
      return nameAdministrators(sentence, local ? T.local.noClientsNamed : t.states.emptyNamed, T.admins);
    }
    const appClients = clients.filter(client => !client.directoryOnly);
    let ads = { kind: "loading" }, shown = clients;
    const notice = el("div", { "data-ok-clients-notice": "" }), tableName = el("h2", { class: "ok-sr", id: "ok-c-table", text: t.tableName }), tableHost = el("div", { class: "ok-card" }), period = el("p", { class: "ok-meta", text: t.period }), field = clients.length > FILTER_FROM && el("input", { class: "ok-input", id: "ok-c-filter", type: "search", autocomplete: "off", spellcheck: "false", maxlength: String(FILTER_MAX) });
    const cells = (client) => {
      if (!figureColumns(ads)) return [];
      const own = ads.kind === "ready" ? ads.figures.get(client.id) : null;
      if (ads.kind === "loading") return [el("td", { class: "is-num", colspan: "4" }, el("span", { class: "ok-skel" }))];
      // Anuncios down as a whole: the alert above says it once; the rows say nothing more.
      if (ads.kind === "down") return [el("td", { colspan: "4" })];
      if (own?.kind !== "ready") return [el("td", { colspan: "4" }, el("span", { class: "ok-meta", text: own?.kind === "failed" ? t.noAnswer : t.noAds }))];
      const { figures: f } = own;
      return [el("td", { class: "is-num", text: money(f.spend, f.currency) }), el("td", { class: "is-num", text: count(f.leads) }),
        el("td", { class: "is-num", text: f.cpl == null ? "—" : money(f.cpl, f.currency) }), el("td", { class: "is-num" }, change(f.change.leads, { quiet: true }) ?? "—")];
    };
    function table() {
      if (!shown.length) return tableHost.replaceChildren(el("p", { class: "ok-meta", text: t.noMatch }));
      const columns = [[t.cols.client], ...(!figureColumns(ads) ? [] : [[t.cols.spend, "is-num"], [t.cols.leads, "is-num"], [t.cols.cpl, "is-num"], [t.cols.change, "is-num", t.cols.changeShort]])];
      const head = el("tr", {}, ...columns.map(([text, cls, short]) => columnHead(text, cls, short)));
      // Without figure columns each row is only its client: a cell, not a row header with no data to head.
      const name = (client) => el(figureColumns(ads) ? "th" : "td", figureColumns(ads) ? { scope: "row" } : {}, el("a", { class: "ok-link", href: `${PAGES.clients}?cliente=${encodeURIComponent(client.id)}`, text: client.name }));
      const rows = shown.map((client) => el("tr", {}, name(client), ...cells(client)));
      const list = el("table", { class: "ok-table", "aria-labelledby": "ok-c-table", "aria-busy": String(ads.kind === "loading") }, el("thead", {}, head), el("tbody", {}, ...rows));
      // One column fits a phone as it is: the phone form would only put «Cliente» before every name.
      tableHost.replaceChildren(tableBox({ "aria-labelledby": "ok-c-table" }, figureColumns(ads) ? phoneRows(list) : list));
    }
    let loads = 0;
    async function load() {
      const mine = ++loads;
      ads = { kind: "loading" };
      notice.replaceChildren();
      table();
      let answer;
      try { answer = { kind: "ready", figures: await adsFigures(appClients) }; } catch (error) { answer = { kind: error?.status === 403 ? "denied" : "down" }; }
      if (mine !== loads) return;
      ads = answer;
      // Denied: the lede and the table's name stop promising figures; one line says why and whom to ask.
      lede.textContent = ads.kind === "denied" ? t.ledeNoAds : t.lede;
      tableName.textContent = figureColumns(ads) ? t.tableName : t.tableNameNoAds;
      table();
      // Without the figures of Anuncios there is no period to speak of.
      period.hidden = !figureColumns(ads);
      const denied = ads.kind === "denied" && el("div", { text: t.adsDenied });
      const failed = ads.kind === "ready" ? clients.filter((client) => ads.figures.get(client.id)?.kind === "failed").map((client) => client.name) : [];
      const ready = ads.kind === "ready" ? [...ads.figures.values()].filter((own) => own.kind === "ready") : [];
      const lines = [...(failed.length ? [t.failed(failed)] : []), ...(ready.some((own) => own.figures.otherGroups) ? [t.otherGroups] : [])];
      notice.replaceChildren(...[
        ads.kind === "down" && el("div", { class: "ok-alert is-warn" }, el("div", { text: t.adsDown }), retryButton(load)),
        denied && el("div", { class: "ok-alert" }, denied),
        // Anuncios answered and no client of the list has figures: no columns, and one line that says why.
        ads.kind === "ready" && !figureColumns(ads) && el("p", { class: "ok-meta", text: t.noneWithAds }),
        lines.length > 0 && el("div", { class: "ok-alert is-warn" }, el("div", {}, ...lines.map((text) => el("div", { text })))),
        ready.length > 0 && ready.every((own) => own.figures.synthetic) && el("p", { class: "ok-meta", text: t.synthetic })].filter(Boolean));
      // Today's sentence first; it names who administers once the names arrive, as every other denial.
      if (denied) nameAdministrators(denied, t.adsDeniedNamed, T.admins);
    }
    // The filter lives in the address (?buscar=), so a filtered list can be shared. Typing replaces the entry of
    // the history instead of adding one per letter: Back leaves the list, as before.
    // One text for the three: what the list is filtered by is what the address carries and what a shared address
    // gives back (listFilter). The field takes no more than that.
    const filter = (typed, write) => {
      const text = listFilter(typed);
      shown = matching(clients, text);
      if (write) globalThis.history?.replaceState(null, "", location.pathname + clientsAddress(location.search, { buscar: text }));
      table();
      say(shown.length === clients.length ? t.count(clients.length) : t.shown(shown.length, clients.length));
    };
    if (field) field.addEventListener("input", () => filter(field.value, true));
    const asked = field ? listFilterOf(location.search) : "";
    if (asked) { field.value = asked; shown = matching(clients, asked); }
    body.replaceChildren(...[partial,
      field && el("div", { class: "ok-filters" }, el("div", { class: "ok-field is-inline" }, el("label", { for: "ok-c-filter", text: t.filter }), field)),
      tableName,
      notice, tableHost, period].filter(Boolean));
    say(shown.length === clients.length ? t.count(clients.length) : t.shown(shown.length, clients.length));
    if (local || !appClients.length) {
      ads = { kind: "absent" };
      lede.textContent = T.local.clientsHelp;
      tableName.textContent = t.tableNameNoAds;
      period.hidden = true;
      table();
    } else load();
  }

  // ── The page of one client ───────────────────────────────────────────────────────────────────────────────────────
  function showClient(client) {
    title.textContent = client.name;
    lede.textContent = t.ledeOne;
    crumb.hidden = false;
    document.title = t.clientTitle(client.name);
    if (local || client.directoryOnly) {
      say("");
      lede.textContent = T.local.activeClient;
      body.replaceChildren(el("div", { class: "ok-card" }, el("h2", { class: "ok-h2", text: T.local.reference }),
        el("p", { class: "ok-meta", text: client.id })));
      return;
    }
    const linkSlot = el("div"), grid = el("div", { class: "ok-grid is-pairs" }), month = currentMonth();
    let linked = false, gone = false;
    let adsAnswer = null, crmAnswer = null, redrawCRM = () => {};
    let period = clientPeriodOf(location.search);
    const selector = el("select", { id: "ok-c-period" }, ...CLIENT_PERIODS.map((key) => el("option", { value: key, text: t.periods[key] })));
    selector.value = period.key;
    // The period lives in the address. Choosing one adds an entry to the history and reads again only the blocks
    // that depend on it (the two of Anuncios and the CRM); the rest of the page stays as it is.
    const periodic = [];
    // What each block last answered, and how many reads are pending: the status line says the page is complete, or
    // that some block did not answer, once nothing is pending, whoever asked last (the page, a period, «Reintentar»).
    const outcomes = new Map();
    let pending = 0;
    const settle = () => {
      if (pending || gone) return;
      const results = [...outcomes.values()];
      if (results.every((result) => result === "omitted")) { say(t.states.nothing[0]); return body.replaceChildren(state(t.states.nothing, el("a", { class: "ok-btn", href: PAGES.clients, text: t.list }))); }
      say(results.includes("down") ? t.partly(client.name) : t.done(client.name));
    };
    const repeat = () => {
      period = clientPeriodOf(location.search);
      selector.value = period.key;
      if (gone) return;
      say(t.loading);
      for (const load of periodic) load();
    };
    selector.addEventListener("change", () => {
      const address = location.pathname + clientsAddress(location.search, { periodo: selector.value });
      if (address === location.pathname + location.search) return;
      globalThis.history?.pushState(null, "", address);
      repeat();
    });
    onReturn = () => (chosenOf(location.search).id === client.id ? repeat() : location.reload());
    const controls = el("div", { class: "ok-filters", "data-ok-client-period": "" }, el("div", { class: "ok-field" }, el("label", { for: "ok-c-period", text: t.choosePeriod }), el("span", { class: "ok-select" }, selector)));
    const periodText = (from, to, source) => t.readPeriod(t.periods[period.key], periodOf(from, to) ?? t.datesUnknown, source);
    const blocks = [];
    // One block: its card, its own read and its own failure. `ask` reads; `show` turns the answer into what is shown.
    function block({ key, heading, source, href, open, ask, show, bff = false, changed = () => {}, rangeOf = null }) {
      const content = el("div", { "aria-busy": "true" }, skeleton());
      const metadata = el("p", { class: "ok-meta", text: source });
      const section = el("section", { class: "ok-card ok-block", "aria-labelledby": `ok-c-${key}` },
        el("h2", { class: "ok-h2", id: `ok-c-${key}`, text: heading }), metadata, content,
        el("p", { "data-ok-client-open": "" }, el("a", { class: "ok-link", href, text: open })));
      section.dataset.okClientBlock = key;
      grid.append(section);
      let run = 0;
      async function load() {
        const mine = ++run;
        pending++;
        const result = await once(mine);
        pending--;
        // A read that another one overtook leaves no outcome, but it may be the last one out: the one that overtook
        // it found reads pending and said nothing. So the status is decided again after every read, whatever it was.
        if (result !== "stale") outcomes.set(key, result);
        settle();
        return result;
      }
      async function once(mine) {
        if (rangeOf) metadata.textContent = periodText(null, null, source);
        if (key === "ads") { adsAnswer = null; redrawCRM(); }
        content.setAttribute("aria-busy", "true");
        content.replaceChildren(skeleton());
        let shown, failure = null, need = null;
        try {
          if (key === "crm") { crmAnswer = null; redrawCRM = () => {}; }
          const value = await ask();
          // Another period was asked meanwhile: this answer is of the one before. Nothing of it is kept or shown.
          if (mine !== run) return "stale";
          shown = show(value);
          if (shown && rangeOf) { const dates = rangeOf(value); metadata.textContent = periodText(dates?.from, dates?.to, source); }
          if (shown === false) failure = "omit";
          else if (!shown) failure = "down";
        } catch (error) { if (mine !== run) return "stale"; failure = blockFailure(error, { bff }); need = planeLinkNeeded(error); }
        changed(failure);
        if (gone) return "gone";
        content.setAttribute("aria-busy", "false");
        if (!failure) { content.replaceChildren(...shown);
          if (key === "crm") redrawCRM = () => { if (!gone && crmAnswer) content.replaceChildren(...show(crmAnswer)); };
          return "shown"; }
        if (failure === "ended") { gone = true; ended(); return "gone"; }
        if (failure === "omit") { section.hidden = true; return "omitted"; }
        // No Plane link: what is missing and how to fix it, once on the page, above the blocks; nothing to retry.
        if (failure === "link") { section.hidden = true; if (!linked) { linked = true; linkSlot.replaceChildren(planeLinkState(need)); } return "linked"; }
        const text = failure === "big" ? t.plan.big : { ads: t.ads.down, attention: t.ads.down, crm: t.crm.down, plan: t.plan.down, studio: t.studio.down, webs: t.webs.down }[key];
        content.replaceChildren(el("p", { class: "ok-meta" }, text, " ", failure === "down" && retryButton(load, true)));
        return "down";
      }
      blocks.push(load);
      if (rangeOf) periodic.push(load);
    }

    const id = encodeURIComponent(client.id), ads = `/anuncios/?cliente=${id}`;
    block({ key: "ads", heading: t.ads.title, source: t.ads.source, rangeOf: adsDatesOf, changed: (failure) => { if (failure) adsAnswer = null; redrawCRM(); }, href: ads, open: t.ads.open,
      ask: () => read(`${ADS}/clients/${id}/totals?${period.query}`),
      show: (value) => {
        const shown = adsBlockOf(value);
        adsAnswer = shown.kind === "ready" ? value : null;
        if (shown.kind === "down") return null;
        if (shown.kind === "empty") return [el("p", { class: "ok-meta", text: t.ads.empty })];
        return shown.groups.flatMap(({ figures: f, missing }) => [
          shown.groups.length > 1 && el("h3", { class: "ok-item-title", text: t.ads.group(f.currency) }),
          el("dl", { class: "ok-metrics" }, figure(t.ads.leads, count(f.leads), change(f.change.leads)),
          figure(t.ads.spend, money(f.spend, f.currency), delta(f.change.spend) && el("span", { class: "ok-delta", text: delta(f.change.spend) })),
          figure(t.ads.cpl, f.cpl == null ? "—" : money(f.cpl, f.currency), change(f.change.cpl, { lowerIsBetter: true }))),
          missing && el("p", { class: "ok-meta", "data-ok-coverage": "", text: t.ads.coverage(missing.days, missing.of) }),
          f.synthetic && el("p", { class: "ok-meta", text: t.synthetic })]).filter(Boolean);
      } });
    block({ key: "attention", heading: t.attention.title, source: t.attention.source, rangeOf: commonPeriodOf, href: ads, open: t.attention.open,
      ask: () => read(`${ADS}/clients/${id}/ads?${period.query}&order=attention&limit=${ADS_SHOWN}`),
      show: (value) => {
        const shown = attentionOf(value), a = t.attention;
        if (shown.kind === "down") return null;
        if (shown.kind === "empty") return [el("p", { class: "ok-meta", text: a.empty })];
        const tone = { bad: "is-bad", warn: "is-warn" };
        const said = (one) => one.figures.map((f) => a.figures(f.spend === null ? "—" : money(f.spend, f.currency), f.cpl === null ? "—" : money(f.cpl, f.currency))).join(" · ");
        return [shown.verdicts.length > 0 && el("dl", { class: "ok-metrics is-strip" }, ...shown.verdicts.map(({ id: verdict, count: many }) => figure(a.verdicts[verdict], count(many)))),
          shown.ads.length ? el("ul", { class: "ok-list" }, ...shown.ads.map((one) => el("li", { class: "ok-item" + (one.verdict === "bad" ? " is-late" : "") },
            el("div", {}, el("b", { class: "ok-item-title", text: one.name ?? a.unnamed }),
              el("p", {}, el("span", { class: `ok-badge ${tone[one.verdict]}`, text: a.verdicts[one.verdict] + (one.doubt ? ` · ${a.doubt}` : "") }), one.figures.length > 0 && ` ${said(one)}`))))) : el("p", { class: "ok-meta", text: a.none }),
          shown.extra > 0 && el("p", { class: "ok-meta", text: a.more(shown.extra) })].filter(Boolean);
      } });
    block({ key: "crm", heading: t.crm.title, source: t.crm.source, rangeOf: (value) => ({ from: value?.from, to: value?.to }), href: ads, open: t.crm.open,
      ask: () => read(`${ADS}/clients/${id}/crm?${period.query}`),
      show: (value) => {
        crmAnswer = value;
        const shown = crmBlockOf(value);
        if (shown.kind === "down") return null;
        if (shown.kind === "why") return [el("p", { class: "ok-meta", text: t.crm.why[shown.status] })];
        if (shown.kind === "empty") return [el("p", { class: "ok-meta", text: t.crm.empty })];
        const cell = (value) => (value == null ? el("td", { class: "is-num" }, el("span", { "aria-hidden": "true", text: "—" }), el("span", { class: "ok-sr", text: t.crm.noValue })) : el("td", { class: "is-num", text: count(value) }));
        const costs = crmCostsOf(value, adsAnswer);
        const head = el("tr", {}, ...[[t.crm.cols.source], [t.crm.cols.leads, "is-num"], [t.crm.cols.appointments, "is-num"], [t.crm.cols.sales, "is-num"], ...(costs ? [[t.crm.cols.cpl, "is-num"], [t.crm.cols.cpa, "is-num"], [t.crm.cols.cps, "is-num"]] : [])].map(([text, cls]) => el("th", { scope: "col", class: cls, text })));
        const rows = shown.sources.map((source, i) => el("tr", {}, el("th", { scope: "row" }, source.name ?? t.crm.unnamed, !source.complete && el("span", { class: "ok-meta", text: ` · ${t.crm.incomplete}` })),
          cell(source.leads), cell(source.appointments), cell(source.sales), ...(costs ? costs.rows[i].map((value) => value === null ? cell(null) : el("td", { class: "is-num", text: money(value, costs.currency) })) : [])));
        return [tableBox({ "aria-label": t.crm.tableName },
          phoneRows(el("table", { class: "ok-table", "aria-label": t.crm.tableName }, el("thead", {}, head), el("tbody", {}, ...rows)))),
          shown.sources.length > 1 && el("p", { class: "ok-meta", text: t.crm.apart })].filter(Boolean);
      } });
    if (client.plane) block({ key: "webs", heading: t.webs.title, source: t.webs.source, href: PAGES.webs, open: t.webs.open, bff: true,
      ask: async () => {
        const webs = clientWebsOf(await read("/api/webs"), client);
        const published = await Promise.all(webs.map(async (web) => {
          try { return publishedWebOf(await read(`/api/webs/${encodeURIComponent(web.slug)}/versions`)) ? web : null; }
          catch (error) { if ([403, 404].includes(error.status)) return null; throw error; }
        }));
        return published.filter(Boolean);
      },
      show: (webs) => webs.length ? [el("ul", { class: "ok-list is-plain" }, ...webs.map((web) => el("li", {}, el("a", { class: "ok-link", href: `${PAGES.webs}?web=${encodeURIComponent(web.slug)}`, text: web.name }))))] : false });
    // The two blocks of Plane only for a client whose project the person is in: the list says which.
    if (client.plane) {
      block({ key: "plan", heading: t.plan.title, source: t.plan.source(monthName(month)), href: PAGES.plan, open: t.plan.open, bff: true,
        ask: async () => {
          const pages = [];
          let cursors = {};
          do {
            const params = new URLSearchParams({ month, project_id: client.plane, ...Object.fromEntries(Object.entries(cursors).filter(([, cursor]) => cursor).map(([key, cursor]) => ["cursor_" + key, cursor])) });
            const page = await read("/api/sections/planner?" + params, { timeout: 65_000 });
            if (page?.schema_version !== "nexo-planificador.v1" || !Array.isArray(page.current)) return null;
            pages.push(page); cursors = page.next_cursor ?? {};
          } while (Object.values(cursors).some(Boolean) && pages.length < PLANNER_PAGES);
          // Past the pages this block reads, the count would be short: it sends to Plan del mes instead.
          if (Object.values(cursors).some(Boolean)) throw Object.assign(new Error("read_limit"), { status: 409, code: "read_limit" });
          return merge(pages);
        },
        show: (value) => {
          const shown = planBlockOf(value);
          if (shown.kind === "down") return null;
          if (shown.kind === "empty") return [el("p", { class: "ok-meta", text: t.plan.empty(monthName(shown.month ?? month)) })];
          return [el("dl", { class: "ok-metrics" }, figure(t.plan.pieces, count(shown.pieces)), figure(t.plan.published, count(shown.published)), figure(t.plan.alerts, count(shown.alerts)))];
        } });
      block({ key: "studio", heading: t.studio.title, source: t.studio.source, href: PAGES.studio, open: t.studio.open, bff: true,
        ask: () => read("/api/sections/studio?" + new URLSearchParams({ project_id: client.plane }), { timeout: 65_000 }),
        show: (value) => {
          const shown = studioBlockOf(value, (href) => planeLink(href, where), t.studio.untitled);
          if (shown.kind === "down") return null;
          if (shown.kind === "empty") return [el("p", { class: "ok-meta", text: t.studio.empty })];
          const list = (label, part) => part && [el("h3", { class: "ok-label", text: label }),
            part.items.length ? el("ul", { class: "ok-list is-plain" }, ...part.items.map((item) => el("li", {}, item.href
              ? el("a", { class: "ok-link", href: item.href, target: "_blank", rel: "noopener" }, item.name, el("span", { class: "ok-sr", text: " " + t.studio.newTab }))
              : el("span", { text: item.name })))) : el("p", { class: "ok-meta", text: t.studio.none }),
            part.extra > 0 ? el("p", { class: "ok-meta", text: t.studio.more(part.extra) }) : part.more && el("p", { class: "ok-meta", text: t.studio.moreUnknown })].filter(Boolean);
          return [...(list(t.studio.pending, shown.pending) || []), ...(list(t.studio.review, shown.review) || [])];
        } });
    }
    body.replaceChildren(...[controls, linkSlot, !client.plane && el("p", { class: "ok-meta", text: t.noPlane }), grid].filter(Boolean));
    say(t.loaded(client.name));
    // No block waits for another; once all have answered, a page with every block omitted says so.
    // Then the status line says the page is complete, or that some block did not answer (settle).
    for (const load of blocks) load();
  }

  start();
}
