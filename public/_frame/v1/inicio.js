// OikSys frame v1 · the first Inicio (#946): the clients a person follows, read from Anuncios in the browser.
// Same calls and the same sums as today's Inicio (/inicio-anuncios.js, oiksys-ads.v1): the proxy puts the
// identity and Anuncios checks each client. This block fails alone: denied, empty and unavailable are different.
import { noticeStrip } from "./notices-view.js";
import { adsBlock, adsFailure, batchAnswers, batchMissing, money, count, delta } from "./inicio-model.js";
import { noticesBlock } from "./notices-model.js";
import { dayOf, orgBlock, orgFold, orgNext, orgQuery } from "./org-model.js";
import { incomingReader, notificationsBlock } from "./day-model.js";
import { planeLink, workBlock } from "./work-model.js";
import T from "./es.js";
import PAGES from "./pages.js";
import ICONS from "./icons.js";
import { columnHead, el, fold, icon, phoneRows, read, tableBox } from "./dom.js";
import { planeLinkLine, planeLinkNeeded, planeLinkState } from "./plane-link.js";
import { clientPageOf } from "./clients-model.js";

const API = "/api/anuncios/v1", PERIOD = "last_30_days", MAX_CLIENTS = 12;
const t = T.inicio;

const state = ([title, text], action) => el("div", { class: "ok-state" }, el("b", { text: title }), el("p", { text }), action);
const skeleton = () => el("div", { class: "ok-card is-sunk" }, el("span", { class: "ok-skel is-figure" }), el("br"), el("span", { class: "ok-skel" }));
// Good and bad, not up and down: more leads is good, a higher cost per lead is bad. The word says it as
// well as the colour; in the table it is there for screen readers only, where the sign already tells.
function change(value, { lowerIsBetter = false, quiet = false } = {}) {
  const text = delta(value);
  if (!text) return null;
  const good = value === 0 ? null : (value > 0) !== lowerIsBetter;
  return el("span", { class: "ok-delta" + (good == null ? "" : good ? " is-good" : " is-bad") }, text,
    good != null && el("span", { class: quiet ? "ok-sr" : null, text: " " + (good ? t.better : t.worse) }));
}
// Spending more or less is neither good nor bad by itself.
const neutral = (value) => delta(value) && el("span", { class: "ok-delta", text: delta(value) });
// One notice with a line for each thing the figures leave out.
const notice = (lines) => lines.length ? el("div", { class: "ok-alert is-warn", role: "status" }, el("div", {}, ...lines.map((text) => el("div", { text })))) : null;
const figure = (label, value, tag) => el("div", { class: "ok-metric" }, el("dt", { class: "ok-label", text: label }),
  el("dd", { class: "ok-figure" + (value === "—" ? " is-unknown" : ""), text: value }), tag && el("dd", {}, tag));

// `pageOf` gives the page of a row's client in Clientes, or null when it has no OikSys ID yet.
function table(summary, pageOf = () => null) {
  const head = el("tr", {}, ...[[t.cols.client], [t.cols.spend, "is-num"], [t.cols.leads, "is-num"], [t.cols.cpl, "is-num"], [t.cols.change, "is-num", t.cols.changeShort]]
    .map(([text, cls, short]) => columnHead(text, cls, short)));
  const rows = summary.top.map((row) => el("tr", {}, el("th", { scope: "row" }, pageOf(row.id) ? el("a", { class: "ok-link", href: pageOf(row.id), text: row.name }) : row.name),
    el("td", { class: "is-num", text: money(row.spend, summary.currency) }), el("td", { class: "is-num", text: count(row.leads) }),
    el("td", { class: "is-num", text: row.cpl == null ? "—" : money(row.cpl, summary.currency) }), el("td", { class: "is-num" }, change(row.leadsChange, { quiet: true }) ?? "—")));
  // The scrolling box is a group, not a second region with the name of its section; the table carries that name too.
  // Its own name, not the heading's: the heading also holds the period and its links («Abrir Anuncios», «Ver todos»).
  return tableBox({ "aria-label": t.tableName },
    phoneRows(el("table", { class: "ok-table", "aria-label": t.tableName }, el("thead", {}, head), el("tbody", {}, ...rows))));
}

// The totals of every client in one read. An Anuncios image without the batch read (404 or 405) gets one read
// per client, as before, and is not asked again in this page load. Any other failure is the block's failure.
let batch = true;
async function totalsOf(open) {
  if (batch) {
    try { return batchAnswers(open, await read(`${API}/clients/totals?period=${PERIOD}`)); } catch (error) {
      if (!batchMissing(error)) throw error;
      batch = false;
    }
  }
  return { open, settled: await Promise.allSettled(open.map((c) => read(`${API}/clients/${encodeURIComponent(c.id)}/totals?period=${PERIOD}`))) };
}

// `toAds` is the link to Anuncios beside the title. With no client to follow, Anuncios says only what the block says
// («Sin clientes»): the link leaves, and so does the lede, which would say it a second time above everything else.
export function mountInicio({ host, lede, fresh, toAds }) {
  let run = 0;
  async function load() {
    const mine = ++run;
    host.setAttribute("aria-busy", "true");
    host.replaceChildren(skeleton());
    lede.textContent = t.lede.loading;
    try {
      const { clients = [] } = await read(API + "/clients");
      const listed = clients.filter((c) => c.wall_enabled).slice(0, MAX_CLIENTS);
      if (mine !== run) return;
      if (toAds) toAds.hidden = !listed.length;
      if (!listed.length) { lede.textContent = ""; return host.replaceChildren(state(t.states.empty)); }
      const { open, settled } = await totalsOf(listed);
      if (mine !== run) return;
      const block = adsBlock(open, settled);
      if (block.kind === "denied" || block.kind === "down") throw Object.assign(new Error("ads_" + block.kind), { status: block.kind === "denied" ? 403 : 503 });
      const failed = block.failed.length ? [t.failed(block.failed)] : [];
      if (block.kind === "empty") { lede.textContent = t.lede.clients(open.length); return host.replaceChildren(...[notice(failed), state(t.states.noSpend)].filter(Boolean)); }
      const { summary } = block;
      // The figures cover the clients of the main group that answered: say how many when it is not all of them.
      lede.textContent = summary.clients < open.length ? t.lede.some(summary.clients, open.length) : t.lede.clients(open.length);
      host.replaceChildren(...[
        notice([...failed, ...(block.otherGroups ? [t.otherGroups(block.otherGroups)] : [])]),
        el("dl", { class: "ok-metrics" }, figure(t.totals.leads, count(summary.leads), change(summary.change.leads)),
          figure(t.totals.spend, money(summary.spend, summary.currency), neutral(summary.change.spend)),
          figure(t.totals.cpl, summary.cpl == null ? "—" : money(summary.cpl, summary.currency), change(summary.change.cpl, { lowerIsBetter: true }))),
        // Anuncios names a client by its Plane project (`id`) and gives its OikSys ID apart (`oiksys_id`).
        el("br"), table(summary, (id) => { const client = open.find((c) => c.id === id); return clientPageOf(client?.oiksys_id ?? client?.id, PAGES.clients); }),
        summary.clients > summary.top.length && el("p", { class: "ok-meta", text: t.more(summary.top.length, summary.clients) }),
        summary.synthetic && el("p", { class: "ok-meta", text: t.synthetic })].filter(Boolean));
      const time = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(new Date());
      fresh.lastElementChild.textContent = block.partial ? t.incomplete(time) : t.updated(time);
      fresh.classList.toggle("is-stale", block.partial);
      fresh.hidden = false;
    } catch (error) {
      if (mine !== run) return;
      fresh.hidden = true;
      lede.textContent = "";
      if (adsFailure(error).kind === "denied") return host.replaceChildren(state(t.states.denied));
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: t.states.retry });
      retry.addEventListener("click", load);
      host.replaceChildren(state(t.states.down, retry));
    } finally {
      if (mine === run) host.setAttribute("aria-busy", "false");
    }
  }
  return { load };
}

// «Te toca hoy»: the person's next actions, from the daily plan the BFF already builds (/api/sections/plan).
// It fails alone, like the clients block: down, nothing pending and nothing from the sources that answered differ.
// `roleNotice` (the role notice) and `row` (the row of «Te toca hoy»): without a Plane link the notice moves below that
// row, so what blocks everything is read before what only changes the view.
export function mountWork({ host, session, seesPaid, roleNotice, row }) {
  const w = t.work, plane = host.dataset.okPlane, workspace = session.workspace?.slug;
  const openPlane = () => (plane && workspace ? el("a", { class: "ok-btn is-sm", href: `${plane}/${encodeURIComponent(workspace)}/`, text: w.openPlane }) : null);
  const item = (row, late = false) => {
    const title = row.title ?? w.untitled;
    const meta = [w.sources[row.source] ?? w.plane, row.shared ? w.shared : w.mine, row.date?.text].filter(Boolean).join(" · ");
    // The row is its link: the title's link covers the whole row (.is-link), so there is one way in, not two.
    // Under «Con retraso» the heading and the red mark already say it cannot wait: «Urgente» is said where it adds
    // something, so that it still stands out there.
    const badge = row.urgent && !late;
    return el("li", { class: "ok-item" + (row.urgent ? " is-now" : "") + (late ? " is-late" : "") + (row.href ? " is-link" : "") },
      el("div", {}, row.href ? el("a", { class: "ok-item-title", href: row.href, text: title }) : el("span", { class: "ok-item-title", text: title }),
        el("p", {}, badge && el("span", { class: "ok-badge is-bad", text: w.urgent }), badge && " ", row.reason ?? w.noReason, " ", el("span", { class: "ok-meta", text: meta }))),
      row.href && el("span", { class: "ok-item-go", "aria-hidden": "true" }));
  };
  let run = 0;
  async function load() {
    const mine = ++run;
    host.setAttribute("aria-busy", "true");
    host.replaceChildren(skeleton());
    let block, need = null;
    try { block = workBlock(await read("/api/sections/plan"), { seesPaid: await seesPaid(), plane, workspace }); } catch (error) { need = planeLinkNeeded(error); block = { kind: "down" }; }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    // No Plane link: not something to retry. The main block of Inicio says what is missing and how to fix it.
    if (need) {
      if (roleNotice && row) row.after(roleNotice);
      return host.replaceChildren(planeLinkState(need));
    }
    if (block.kind === "down") {
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: w.retry });
      retry.addEventListener("click", load);
      return host.replaceChildren(state(w.down, retry));
    }
    const lines = block.missing.length ? [w.missing(block.missing.map((source) => w.sources[source] ?? source))] : block.partial ? [w.partial] : [];
    if (!block.rows.length) return host.replaceChildren(...[notice(lines), state(lines.length ? w.nothing : w.done, openPlane())].filter(Boolean));
    // By urgency: what is late first. One group needs no title only when it is the only one and it is today's.
    const titled = block.groups.length > 1 || block.groups[0].key !== "today";
    host.replaceChildren(...[notice(lines), ...block.groups.flatMap((group) => [titled && el("h3", { class: "ok-label" + (group.key === "late" ? " is-late" : ""), text: w.groups[group.key] }), el("ol", { class: "ok-list" }, ...group.rows.map((row) => item(row, group.key === "late")))]),
      block.more && el("p", { class: "ok-meta", text: w.more }), block.more && openPlane()].filter(Boolean));
  }
  return { load };
}

// «Avisos»: one strip at the top of Inicio with what waits in the departments the person sees, the most important
// first, each notice with its link (nexo-avisos.v1). Nothing is shown at zero; with nothing waiting the block says
// so in one line, and a read that fails says that, never «nothing».
export function mountNotices({ host, sees }) {
  const n = t.notices;
  let run = 0;
  async function load() {
    const mine = ++run;
    host.setAttribute("aria-busy", "true");
    let block, need = null;
    try { block = noticesBlock(await read("/api/sections/notices"), await sees(), PAGES); } catch (error) { need = planeLinkNeeded(error); block = { kind: "down" }; }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    if (need) return host.replaceChildren(planeLinkLine(need));
    if (block.kind === "down") return host.replaceChildren(retryLine(n.down, load));
    host.replaceChildren(block.tiles.length ? noticeStrip(block.tiles, n) : el("p", { class: "ok-meta", text: n.none }));
  }
  return { load };
}

// «Accesos rápidos» (block `quick.access`): a row of shortcuts with icon and name, the first entries of the person's
// view (quickAccess in views-model.js; `items` gives them once the menu and the view are known). The entries are
// the menu's own, so one that leaves the portal opens in a new tab and carries the menu's icon for it. It reads nothing; with no entry the block stays
// hidden.
export function mountQuick({ host, section, items }) {
  const app = (item) => el("a", { class: "ok-btn is-sm", href: item.href, ...(item.out ? { target: "_blank", rel: "noopener" } : {}) }, icon(ICONS[item.icon]), el("span", { text: item.label }));
  async function load() {
    const list = await items();
    section.hidden = !list.length;
    host.replaceChildren(...list.map(app));
  }
  return { load };
}

// «Mi organización»: the open pieces of the team in Estudio, per person, from the read of its page
// (GET /api/sections/studio), under the area's name: other areas would be further parts of the same block. Its
// lists come a page at a time: Inicio reads up to ORG_READS pages, and no further page once ORG_BUDGET_MS have gone
// by (orgNext); when a page is left, the figures say «or more» and a line says they are a minimum. Who does not see Estudio, or gets 403, has no
// block; a read that fails says so, never zeros. A page after the first that fails keeps what was read, as a minimum.
const ORG_FIRST = 8;
export function mountOrg({ host, section, sees }) {
  const o = t.org;
  const total = (label, value, more) => el("div", { class: "ok-metric" }, el("dt", { class: "ok-label", text: label }),
    el("dd", { class: "ok-figure" + (value == null ? " is-unknown" : "") }, value == null ? "—" : count(value), value != null && more && el("span", { "aria-hidden": "true", text: "+" }), value != null && more && el("span", { class: "ok-sr", text: " " + o.orMore })));
  const cell = (value) => el("td", { class: "is-num", text: value == null ? "—" : count(value) });
  const person = (row) => { const name = row.name ?? o.nameless; return el("tr", {}, el("th", { scope: "row" }, row.href ? el("a", { class: "ok-link", href: row.href, text: name }) : name), cell(row.open), cell(row.late), cell(row.review)); };
  let run = 0;
  async function load() {
    const mine = ++run;
    if (!(await sees())("studio")) { if (mine === run) section.hidden = true; return; }
    host.setAttribute("aria-busy", "true");
    host.replaceChildren(skeleton());
    let state = null, need = null;
    try {
      const started = performance.now();
      for (let reads = 0; ; reads++) {
        const query = state ? orgQuery(state) : "", timeout = orgNext(reads, performance.now() - started);
        if ((state && !query) || timeout == null) break;
        let folded = null;
        try { folded = orgFold(state, await read("/api/sections/studio" + (query ? "?" + query : ""), { timeout })); } catch (error) { if (!state) throw error; }
        if (!folded) break;
        state = folded;
      }
    } catch (error) {
      if (mine !== run) return;
      if (error.status === 403) { section.hidden = true; return; }
      need = planeLinkNeeded(error);
    }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    if (need) return host.replaceChildren(planeLinkLine(need));
    const block = orgBlock(state, { today: dayOf(), page: PAGES.studio });
    if (block.kind === "down") return host.replaceChildren(retryLine(o.down, load));
    if (block.kind === "empty") return host.replaceChildren(el("p", { class: "ok-meta", text: o.none }));
    const { totals, partial, missing } = block;
    const lines = [missing.open && o.missing.open, missing.review && o.missing.review, partial.open && o.partial.open, partial.review && o.partial.review].filter(Boolean);
    const rows = [...block.people.map(person), block.unassigned && el("tr", {}, el("th", { scope: "row", text: o.unassigned }), cell(block.unassigned.open), cell(block.unassigned.late), cell(null))].filter(Boolean);
    const rest = fold(rows, ORG_FIRST, T.frame.rest);
    const head = el("tr", {}, ...[[o.cols.person], [o.cols.open, "is-num"], [o.cols.late, "is-num"], [o.cols.review, "is-num"]].map(([text, cls]) => columnHead(text, cls)));
    host.replaceChildren(...[el("h3", { class: "ok-label", text: T.frame.groups.studio }), notice(lines),
      el("dl", { class: "ok-metrics" }, total(o.totals.open, totals.open, partial.open), total(o.totals.late, totals.late, partial.open), total(o.totals.review, totals.review, partial.review)),
      rows.length > 0 && tableBox({ "aria-label": o.tableName }, phoneRows(el("table", { class: "ok-table", "aria-label": o.tableName }, el("thead", {}, head), el("tbody", {}, ...rows)))),
      rest].filter(Boolean));
  }
  return { load };
}

// The two feeds beside the day read independently: activity in the person's pieces and what waits to be classified.
const where = (host, session) => ({ plane: host.dataset.okPlane, workspace: session.workspace?.slug });
const retryLine = (text, load, said = true) => {
  const retry = el("button", { class: "ok-btn is-quiet is-sm", type: "button", text: t.work.retry });
  retry.addEventListener("click", load);
  return el("p", { class: "ok-meta", role: said ? "status" : null }, text, " ", retry);
};

export function mountNotifications({ host, section, count, all, session }) {
  const n = t.notifications, link = (href) => planeLink(href, where(host, session));
  const entry = (item) => {
    const text = el("span", {}, item.who && el("b", { text: item.who }), item.who && " ", item.verb, " ", el("b", { text: item.piece }), item.to,
      el("small", { class: "ok-meta" }, `${item.where} · ${item.type}`, item.when && " · ", item.when && el("time", { datetime: item.when.iso, title: item.when.full, text: item.when.text })));
    return el("li", { class: item.unread ? "is-unread" : null }, el("span", { class: "ok-avatar", "aria-hidden": "true", text: item.initial }),
      item.href ? el("a", { class: "ok-feed-link", href: item.href }, text) : text, item.unread && el("span", { class: "ok-dot" }, el("span", { class: "ok-sr", text: n.unreadOne })));
  };
  let run = 0;
  async function load() {
    const mine = ++run;
    host.setAttribute("aria-busy", "true");
    let block, need = null;
    try { block = notificationsBlock(await read("/api/sections/notifications"), { link, labels: n.labels }); } catch (error) {
      if (mine !== run) return;
      if (error.status === 403) { section.hidden = true; return; }
      need = planeLinkNeeded(error);
      block = { kind: "down" };
    }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    count.textContent = "";
    if (need) return host.replaceChildren(planeLinkLine(need));
    if (block.kind === "down") return host.replaceChildren(retryLine(n.down, load));
    count.textContent = block.unread ? n.unread(block.unread) : n.upToDate;
    if (block.href) { all.href = block.href; all.hidden = false; }
    if (!block.groups.length) return host.replaceChildren(el("p", { class: "ok-meta", text: n.none }));
    host.replaceChildren(...block.groups.flatMap((group) => [el("h3", { class: "ok-label", text: group.title }), el("ul", { class: "ok-feed is-people" }, ...group.items.map(entry))]));
  }
  return { load };
}

// «Por clasificar» shows this many conversations of its first page, and the rest behind one button: Plane returns up
// to fifty a page, and Inicio is where the day starts, not Reception's tray.
const INBOX_FIRST = 6;
export function mountInbox({ host, count, session }) {
  const b = t.inbox, link = (href) => planeLink(href, where(host, session));
  const entry = (item) => el("li", { class: "ok-item" }, el("div", {},
    el("p", { class: "ok-meta" }, el("span", { class: "ok-badge", text: item.channel }), item.when && " ", item.when && el("time", { datetime: item.when.iso, title: item.when.full ?? null, text: item.when.text })),
    el("span", { class: "ok-item-title", text: item.title }), item.summary && el("p", { text: item.summary }),
    el("p", { class: "ok-meta" }, item.from, item.from && " · ", item.unassigned ? el("span", { class: "ok-badge is-warn", text: item.place }) : item.place),
    item.href && el("p", { "data-ok-row-action": "" }, item.local ? el("a", { class: "ok-link", href: item.href, text: b.decide })
      : el("a", { class: "ok-link", href: item.href, target: "_blank", rel: "noopener", text: b.take }))));
  const page = incomingReader({ read, link, labels: b.labels });
  let run = 0;
  // «Más antiguos» keeps the list in view while the next page arrives; a page that fails does not remove it.
  async function load(cursor) {
    const mine = ++run, paging = Boolean(cursor) && Boolean(host.querySelector(".ok-list"));
    host.setAttribute("aria-busy", "true");
    host.querySelector("[data-ok-inbox-more]")?.remove();
    if (!paging) host.replaceChildren(el("p", { class: "ok-meta", text: b.loading }));
    let block, need = null;
    try { block = await page(cursor); } catch (error) {
      if (mine !== run) return;
      if (error.status === 403) {
        host.setAttribute("aria-busy", "false");
        count.textContent = "";
        return host.replaceChildren(el("p", { class: "ok-meta", role: "status", text: b.denied }));
      }
      need = planeLinkNeeded(error);
      block = { kind: "down" };
    }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    if (need) return host.replaceChildren(planeLinkLine(need));
    if (block.kind === "down") {
      const line = retryLine(paging ? b.olderDown : b.down, () => load(cursor));
      line.dataset.okInboxMore = "";
      return paging ? host.append(line) : host.replaceChildren(line);
    }
    count.textContent = block.total == null ? "" : String(block.total);
    if (!block.items.length) return host.replaceChildren(el("p", { class: "ok-meta", text: b.none }));
    const more = block.next && el("button", { class: "ok-btn is-sm", type: "button", "data-ok-inbox-more": "", text: b.older });
    if (more) more.addEventListener("click", () => load(block.next));
    // A page the person asked for with «Más antiguos» is shown whole; one row is never left alone behind the button.
    const rows = block.items.map(entry), held = paging || rows.length <= INBOX_FIRST + 1 ? [] : rows.slice(INBOX_FIRST);
    const rest = held.length ? el("button", { class: "ok-btn is-sm", type: "button", "data-ok-inbox-rest": "", text: b.rest(held.length) }) : null;
    for (const row of held) row.hidden = true;
    rest?.addEventListener("click", () => {
      for (const row of held) row.hidden = false;
      rest.remove();
      if (more) host.append(more);
      held[0].setAttribute("tabindex", "-1");
      held[0].focus();
    });
    host.replaceChildren(...[el("ul", { class: "ok-list is-plain" }, ...rows), rest ?? more].filter(Boolean));
  }
  return { load };
}
