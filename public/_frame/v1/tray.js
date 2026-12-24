// OikSys frame v1 · Bandeja (#1237, first cut): what is waiting for the person, in two views of the same reads.
// Each source is asked once, of its owner, with the person's session, and fails alone: the Reception module (or
// the viewer's Plane intake on a first-page 403 or 404), the person's notifications in Plane, the notices of the
// departments and the notices of OikSys's agents. The models are Inicio's (day-model.js, notices-model.js,
// /agent-notices.js); the rules of this read-only page are in tray-model.js.
import { session } from "./page.js";
import { roles } from "./shell.js";
import T from "./es.js";
import PAGES from "./pages.js";
import { el, read } from "./dom.js";
import { planeLinkLine, planeLinkNeeded, planeLinkState } from "./plane-link.js";
import { planeLink } from "./work-model.js";
import { sectionVisible } from "./menu-model.js";
import { incomingReader, notificationsBlock } from "./day-model.js";
import { noticesBlock } from "./notices-model.js";
import { noticeStrip } from "./notices-view.js";
import { readAgentNotices } from "../../agent-notices.js";
import { SECTIONS, SOURCES, agentRows, agentsBlock, mineBlock, piecesRows, receptionRows, receptionWithOlder, rowKey, rowRead, sectionState, sourceFailure, trayAddress, trayNotices, trayView } from "./tray-model.js";

const t = T.tray, i = T.inicio, root = session && document.querySelector("[data-ok-tray]");

if (root) {
  const $ = (selector) => root.querySelector(selector);
  const status = $("[data-ok-tray-status]"), mineHost = $("[data-ok-tray-mine]"), allHost = $("[data-ok-tray-all]");
  const VIEWS = ["mine", "all"], viewLinks = VIEWS.map((name) => $(`[data-ok-tray-view="${name}"]`));
  const labels = { ...t.labels, decide: i.inbox.decide, take: i.inbox.take };
  // «Nothing here» is said with Inicio's words for each source.
  const none = { reception: i.inbox.none, pieces: i.notifications.none, agents: T.agentNotices.empty, notices: i.notices.none };
  const names = (ids) => new Intl.ListFormat("es", { type: "conjunction" }).format(ids.map((id) => `«${t.sections[id].title}»`));
  const link = (href) => planeLink(href, { plane: root.dataset.okPlane, workspace: session.workspace?.slug });
  // The departments' notices follow the same role matrix as the menu; without it, none is shown.
  const sees = () => roles().then((matrix) => (section) => sectionVisible(matrix, session.user, session.user.role, section), () => () => false);
  const incoming = incomingReader({ read, link, labels: i.inbox.labels });
  const readers = {
    reception: () => incoming(),
    pieces: async () => notificationsBlock(await read("/api/sections/notifications"), { link, labels: i.notifications.labels }),
    agents: async () => agentsBlock(await readAgentNotices()),
    notices: async () => trayNotices(noticesBlock(await read("/api/sections/notices"), await sees(), PAGES)),
  };

  const sources = Object.fromEntries(SOURCES.map((id) => [id, { kind: "loading" }])), asked = {};
  let view = trayView(location.search), older = "";   // older: "" | "busy" | "down", the next page of «Ha entrado»

  // A late answer never replaces a newer one: each source keeps the number of its last question.
  async function ask(id) {
    const mine = asked[id] = (asked[id] ?? 0) + 1;
    sources[id] = { kind: "loading" };
    if (id === "reception") older = "";
    draw();
    let result;
    try { result = await readers[id](); } catch (error) { result = sourceFailure(error, planeLinkNeeded(error), { absent: id === "agents" }); }
    if (asked[id] !== mine) return;
    sources[id] = result;
    draw();
  }
  const retryDown = () => { for (const id of SOURCES) if (sources[id].kind === "down") ask(id); };

  async function askOlder() {
    const mine = asked.reception, block = sources.reception;
    older = "busy";
    draw();
    let next;
    try { next = await incoming(block.next); } catch (error) { next = sourceFailure(error, planeLinkNeeded(error)); }
    if (asked.reception !== mine) return;
    older = next.kind === "down" ? "down" : "";
    if (next.kind !== "down") sources.reception = next.kind === "ready" ? receptionWithOlder(block, next) : next;
    draw();
  }

  const button = (text, action, quiet = false) => {
    const node = el("button", { class: "ok-btn is-sm" + (quiet ? " is-quiet" : ""), type: "button", text });
    node.addEventListener("click", () => action(node));
    return node;
  };
  const retryLine = (text, action) => el("p", { class: "ok-meta" }, text, " ", button(t.retry, action, true));
  const state = ([title, text]) => el("div", { class: "ok-state" }, el("b", { text: title }), text && el("p", { text }));
  const skeleton = () => el("div", { class: "ok-card is-sunk" }, el("span", { class: "ok-skel is-figure" }), el("br"), el("span", { class: "ok-skel" }));

  // One row, the same in both views, in four parts: the mark of its source in words, what it is (and under it what
  // it says and where), when, and its way on. Wide, the four are one line; narrow, they stack (frame.css).
  const rowOf = (row) => el("li", { class: "ok-item" + (rowRead(row) ? " is-read" : ""), "data-ok-row": rowKey(row) }, el("div", { class: "ok-tray-row" },
    el("p", { class: "ok-meta ok-tray-mark" }, row.mark, row.unread && " · ", row.unread && t.unread),
    el("div", { class: "ok-tray-what" }, el("span", { class: "ok-item-title", text: row.title }),
      (row.text || row.meta || row.place) && el("p", { class: "ok-meta ok-tray-line" }, row.text && el("span", { text: row.text }),
        (row.meta || row.place) && el("span", {}, row.meta, row.meta && row.place && " · ", row.place))),
    row.when ? el("time", { class: "ok-meta ok-tray-when", datetime: row.when.iso, title: row.when.full ?? null, text: row.when.text }) : el("span", { class: "ok-tray-when" }),
    row.href && el("p", { class: "ok-tray-actions", "data-ok-row-action": "" },
      el("a", { class: "ok-link", "data-ok-control": "open", href: row.href, target: row.out ? "_blank" : null, rel: row.out ? "noopener" : null }, row.action, el("span", { class: "ok-sr", text: `: ${row.title}` })))));
  const list = (rows, name) => el("ul", { class: "ok-list is-plain", "aria-label": name }, ...rows.map(rowOf));

  function drawMine() {
    const block = mineBlock(sources, labels), nodes = [];
    if (block.link) nodes.push(planeLinkState(block.link));
    if (block.down.length) nodes.push(el("div", { class: "ok-alert is-warn" }, el("div", { text: t.downSome(names(block.down)) }), button(t.retry, retryDown)));
    // What waits beyond the list: its number and the way to its section of «Todo».
    const beyond = (text, anchor, name) => {
      const all = el("a", { class: "ok-link", href: trayAddress("all") + "#" + anchor, text: name });
      all.addEventListener("click", (event) => step(event, "all", anchor));
      nodes.push(el("p", { class: "ok-meta" }, text, " ", all));
    };
    // The departments' notices, as Inicio's strip: at most three, and the rest a number with the way to all of them.
    if (block.tiles.length) nodes.push(noticeStrip(block.tiles, i.notices));
    if (block.notices) beyond(t.mine.notices(block.notices), "avisos", t.mine.noticesLink);
    if (block.rows.length) nodes.push(el("div", { class: "ok-card" }, list(block.rows, t.mine.listName)));
    if (block.more) beyond(t.mine.more(block.more), "ha-entrado", t.mine.moreLink);
    // While something is still being read the page does not say «nothing»; once all is read, nothing is said only
    // of what could be read, and what could not is named above.
    if (block.busy) nodes.push(block.rows.length || block.tiles.length ? el("p", { class: "ok-meta", text: t.loading }) : skeleton());
    else if (!block.rows.length && !block.tiles.length) nodes.push(state(block.down.length || block.link ? t.states.noneOfRead : t.states.none));
    mineHost.replaceChildren(...nodes);
    mineHost.setAttribute("aria-busy", String(block.busy));
    return block;
  }

  // The part of a section that one source fills: its rows, or why there are none.
  function partOf(id, name) {
    const source = sources[id];
    if (source.kind === "loading") return [el("p", { class: "ok-meta", text: t.loading })];
    if (source.kind === "denied") return [el("p", { class: "ok-meta", role: "status", text: i.inbox.denied })];
    // The whole state, with its button, where the link matters most; a line in the others, as in Inicio.
    if (source.kind === "link") return [id === "pieces" ? planeLinkState(source.need) : planeLinkLine(source.need, false)];
    if (source.kind === "down") return [retryLine(t.down[id], () => ask(id))];
    if (id === "notices") return [source.tiles.length ? noticeStrip(source.tiles, i.notices) : el("p", { class: "ok-meta", text: none[id] })];
    const rows = { reception: receptionRows, pieces: piecesRows, agents: agentRows }[id](source, labels);
    if (!rows.length) return [el("p", { class: "ok-meta", text: none[id] })];
    const nodes = [list(rows, name)];
    if (id === "reception" && older === "down") nodes.push(retryLine(i.inbox.olderDown, askOlder));
    else if (id === "reception" && older === "busy") nodes.push(el("p", { class: "ok-meta", text: t.loading }));
    else if (id === "reception" && source.next) nodes.push(button(i.inbox.older, askOlder));
    return nodes;
  }

  function drawAll() {
    for (const section of SECTIONS) {
      const host = $(`[data-ok-tray-section="${section.id}"]`), now = sectionState(section, sources);
      // Inicio links to Ha entrado even when neither owner allows the person to read it.
      const parts = section.sources.filter((id) => id === "reception" || sources[id].kind !== "denied");
      host.hidden = parts.length === 0;
      if (!parts.length) continue;
      const body = host.querySelector("[data-ok-tray-body]");
      host.querySelector("[data-ok-tray-count]").textContent = now.count == null ? "" : t.waiting(now.count);
      // A section with two sources names each part; with one, the section's heading is enough.
      body.replaceChildren(...parts.flatMap((id) => [parts.length > 1 && el("h3", { class: "ok-label", text: t.parts[id] }), ...partOf(id, t.parts[id] ?? t.sections[section.id].title)]).filter(Boolean));
      body.setAttribute("aria-busy", String(now.busy));
    }
    const plane = $("[data-ok-tray-plane]"), href = sources.pieces.kind === "ready" ? sources.pieces.href : null;
    if (href) plane.href = href;
    plane.hidden = !href;
  }

  // A redraw replaces every row, and an answer of a slow source may come while the person is on a row of another:
  // the focus returns to the same control of the same row, or to its list when the row is no longer there.
  const page = document;
  function focusHeld() {
    const active = page.activeElement, item = active?.closest?.("[data-ok-row]");
    const host = item && [mineHost, allHost].find((node) => node.contains(item));
    if (!host) return null;
    const key = item.getAttribute("data-ok-row"), name = active.getAttribute("data-ok-control");
    // In «Todo» the row belongs to the list of its part; in «Para mí» there is one list.
    const listName = item.closest("ul")?.getAttribute("aria-label");
    return () => {
      if (host.hidden || host.contains(page.activeElement)) return;
      const row = [...host.querySelectorAll("[data-ok-row]")].find((node) => node.getAttribute("data-ok-row") === key);
      const target = row?.querySelector(`[data-ok-control="${name}"]`) ?? row?.querySelector("[data-ok-control]")
        ?? [...host.querySelectorAll("ul")].find((node) => node.getAttribute("aria-label") === listName) ?? host;
      if (!target.hasAttribute("data-ok-control")) target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    };
  }

  let said = "";
  function draw() {
    viewLinks.forEach((a, n) => { if (VIEWS[n] === view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
    mineHost.hidden = view !== "mine";
    allHost.hidden = view !== "all";
    const held = focusHeld();
    const block = drawMine();
    drawAll();
    held?.();
    // One status line for the page: what is waiting once everything asked has answered, and what could not be read.
    const text = block.busy ? t.loading : [t.mine.count(block.waiting.count, block.waiting.atLeast), block.down.length ? t.downSome(names(block.down)) : ""].filter(Boolean).join(" ");
    if (text !== said) status.textContent = said = text;
  }

  // The view lives in the address: choosing one is a step of the history, without reading anything again, and Back
  // returns to the one before. A link to a section of «Todo» (Inicio's «Ver todo en Bandeja») lands on it.
  const land = (anchor) => {
    const target = anchor && SECTIONS.some((section) => section.anchor === anchor) ? $("#" + anchor) : null;
    if (!target || target.hidden) return;
    target.setAttribute("tabindex", "-1");
    target.focus({ preventScroll: true });
    target.scrollIntoView?.();
  };
  // A plain click is a step inside the page; with a modifier key or another button the browser opens the address.
  function step(event, to, anchor = "") {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const address = trayAddress(to) + (anchor ? `#${anchor}` : "");
    if (address !== location.search + location.hash) globalThis.history?.pushState(null, "", location.pathname + address);
    view = to;
    draw();
    land(anchor);
  }
  viewLinks.forEach((a, n) => a.addEventListener("click", (event) => step(event, VIEWS[n])));
  globalThis.addEventListener?.("popstate", () => { view = trayView(location.search); draw(); land(location.hash.slice(1)); });

  draw();
  if (view === "all") land(location.hash.slice(1));
  for (const id of SOURCES) ask(id);
}
