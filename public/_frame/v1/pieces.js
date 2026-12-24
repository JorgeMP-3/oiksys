// OikSys frame v1 · Estudio › Piezas as the flow of a piece (#1236): to do, in progress, in review and approved
// waiting to be published, in that order. It reads GET /api/sections/studio (`pending`, `to_review`) and, for who
// may read Paid Media, `ready_to_publish` of GET /api/sections/paid, with the person's filters. A link can open it
// already filtered (?mias=1, ?persona=<id>). Creative performance is the second view of the page
// (?vista=rendimiento): the same read, its own list. Every piece opens in Plane. The one thing the page writes is
// what it wrote before: approving formats in review, with today's steps and checks (/format-approvals.js).
import { session } from "./page.js";
import { roles } from "./shell.js";
import T from "./es.js";
import { el, fold, read } from "./dom.js";
import { planeLinkNeeded, planeLinkState, planeProjectCount } from "./plane-link.js";
import { planeLink } from "./work-model.js";
import { sectionVisible } from "./menu-model.js";
import { blockOf, rowOf, sectionFailure } from "./dept-model.js";
import { COLUMNS, SECTION, SOURCE, addPage, emptyList, filtersOf, flowOf, opening, pieceAddress, queries } from "./pieces-model.js";
import { mountFormatApprovals } from "../../format-approvals.js";

// A column shows this many cards and keeps the rest of what it has behind «Ver N más»; «Ver más» then asks Plane
// for the next page of its list and adds it.
const FIRST = 5;
const t = T.dept, own = t.studio, host = session && document.querySelector('[data-ok-dept="studio"]');

if (host) {
  const form = document.querySelector("[data-ok-dept-filters]"), scope = document.querySelector("[data-ok-dept-scope]");
  const { view } = opening(location.search);
  const flow = view === "flow";
  // The columns of this view. What is not for it, or not for this person, leaves the document: paper prints every
  // card of the page, hidden or not.
  let shown = flow ? [...COLUMNS] : ["performance"];
  const drop = (key) => { host.querySelector(`[data-ok-block="${key}"]`)?.remove(); shown = shown.filter((one) => one !== key); };
  const where = { plane: host.dataset.okPlane, workspace: session.workspace?.slug };
  const link = (href) => planeLink(href, where);
  const labels = { ...t.labels, ...own.labels };
  const section = (key) => host.querySelector(`[data-ok-block="${key}"]`);
  const content = (key) => host.querySelector(`[data-ok-block="${key}"] [data-ok-block-content]`);
  const nextOf = (key) => host.querySelector(`[data-ok-next="${key}"]`);
  // Without a Plane link there is nothing to filter and no column to show: the page keeps only what is missing.
  const unlinked = [form, scope, host].filter(Boolean);
  // The person's day, as their clock says it: «late» is said against it.
  const today = () => { const now = new Date(); return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, "0"), String(now.getDate()).padStart(2, "0")].join("-"); };

  // The list of the page's state each column reads.
  const LIST = { todo: "pending", doing: "pending", review: "review", approved: "approved" };
  let run = 0, query = queries(), lists = null, performance = { query: "", value: null };
  // The columns the person opened («Ver N más» or «Ver más»): they stay whole when more pieces arrive.
  const opened = new Set(), holding = new Set();

  // The view: its link, its columns. The second view keeps today's note on what the filters reach.
  const viewLinks = [...document.querySelectorAll("[data-ok-view]")];
  for (const a of viewLinks) a.hidden = a.dataset.okView === view;
  for (const key of [...COLUMNS, "performance"]) if (!shown.includes(key)) drop(key);
  if (!flow) section("performance").hidden = false;
  const filterScope = flow ? own.scope : t.scope;
  const noProjects = planeProjectCount(session) === 0;
  const showScope = (empty = false) => {
    if (scope) scope.textContent = empty && noProjects ? T.planeLink.noProjects : filterScope;
  };
  showScope();

  const title = (card) => (card.href ? el("a", { class: "ok-item-title", href: card.href, target: "_blank", rel: "noopener", text: card.name }) : el("span", { class: "ok-item-title", text: card.name }));
  const line = (parts) => { const kept = parts.filter(Boolean); return kept.length > 0 && el("p", {}, ...kept.flatMap((part, i) => (i ? [" · ", part] : [part]))); };
  // A card: name, client and kind, where it is, who has it and its date. «Late» is words, and a badge besides.
  function cardNode(card, candidates) {
    const body = el("div");
    candidates?.push({ item: card.item, row: body, name: card.name });
    body.append(...[title(card), line([card.client, card.kind, card.step, card.formats]), line([card.who, card.reviewers]),
      line([card.due && (card.due.late ? el("span", { class: "ok-badge is-bad" }, el("time", { datetime: card.due.iso, text: card.due.text }))
        : card.due.iso ? el("time", { datetime: card.due.iso, text: card.due.text }) : card.due.text),
      card.since && el("time", { datetime: card.since.iso, text: card.since.text })])].filter(Boolean));
    return el("li", { class: "ok-item", "data-ok-piece": card.key ?? "" }, body);
  }

  // Approving formats (the review column): the BFF checks every format in Plane. A session that ended in the
  // middle is said as such, and the columns leave with it.
  const UI = { choice: "ok-check", result: "ok-meta", actions: "ok-approval-actions", button: "ok-btn is-primary is-sm", count: "ok-meta", dialog: "ok-dialog ok-approval", cancel: "ok-btn", confirm: "ok-btn is-primary" };
  async function approve(body) {
    const response = await fetch("/api/sections/studio/format-approvals", { method: "POST", credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(65_000),
      headers: { "content-type": "application/json", "x-csrf-token": session.csrf_token }, body: JSON.stringify(body) });
    if (response.status === 401) ended();
    if (!response.ok) throw Object.assign(new Error("http_" + response.status), { status: response.status });
    return response.json();
  }
  const alertBox = (...children) => el("div", { class: "ok-alert is-warn", role: "alert", "data-ok-dept-error": "" }, ...children);
  const clearAlert = () => document.querySelector("[data-ok-dept-error]")?.remove();
  function ended() {
    run++;
    for (const key of shown) { content(key).replaceChildren(); nextOf(key).hidden = true; }
    for (const count of host.querySelectorAll("[data-ok-count]")) count.textContent = "";
    clearAlert();
    host.before(alertBox(el("div", {}, el("b", { text: T.frame.noSession })), el("a", { class: "ok-btn is-sm is-primary", href: location.pathname, text: T.frame.again })));
  }
  function busy() {
    for (const key of shown) { const target = content(key); target.setAttribute("aria-busy", "true"); target.replaceChildren(el("p", { class: "ok-meta", text: t.loading })); const next = nextOf(key); next.hidden = true; next.disabled = true; }
    for (const count of host.querySelectorAll("[data-ok-count]")) count.textContent = "";
    clearAlert();
    showScope();
  }
  // The whole read failed: each column says so, and above them what happened and, if it can help, «Reintentar».
  function failed(error, again) {
    const need = planeLinkNeeded(error), failure = sectionFailure(error);
    if (failure === "ended") return ended();
    for (const key of shown) { const target = content(key); target.setAttribute("aria-busy", "false"); target.replaceChildren(el("p", { class: "ok-meta", text: need ? T.planeLink.line : failure === "denied" ? t.blockDenied : t.blockFailed })); }
    if (need) {
      const box = planeLinkState(need);
      box.setAttribute("data-ok-dept-error", "");
      host.before(box);
      for (const part of unlinked) part.hidden = true;
      return;
    }
    const retry = failure === "down" ? el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry }) : null;
    retry?.addEventListener("click", again);
    const [head, text] = t.failed[failure];
    host.before(alertBox(el("div", {}, el("b", { text: head }), el("div", { text })), retry));
  }
  const studioRead = async (search) => {
    const value = await read("/api/sections/studio" + (search ? "?" + search : ""), { timeout: 65_000 });
    if (!["nexo-estudio.v1", "nexo-estudio.v2"].includes(value?.schema_version)) throw new Error("invalid_response");
    return value;
  };

  // ── The flow ───────────────────────────────────────────────────────────────────────────────────────────────
  // `focus` is the column whose «Ver más» brought the pieces: the focus goes to the first card that arrived there.
  function paint(mine, focus) {
    showScope(Object.values(lists).every((list) => !list || (!list.down && !list.rows.length && !list.cursor)));
    const before = focus ? new Set([...content(focus).querySelectorAll("[data-ok-piece]")].map((node) => node.dataset.okPiece)) : null;
    holding.clear();
    for (const column of flowOf(lists, { today: today(), link, labels, projects: session.user?.projects ?? [] })) {
      const { key } = column, target = content(key), next = nextOf(key), count = section(key).querySelector("[data-ok-count]");
      section(key).hidden = false;
      target.setAttribute("aria-busy", "false");
      next.disabled = false;
      if (column.state === "down") { count.textContent = ""; next.hidden = true; target.replaceChildren(el("p", { class: "ok-meta", role: "status", text: own.down })); continue; }
      count.textContent = own.count[column.count.bound](column.count.n);
      const notes = [column.count.bound === "inView" && own.inViewNote, key === "approved" && query.kind && own.kindNote].filter(Boolean).map((text) => el("p", { class: "ok-meta", text }));
      if (!column.cards.length) {
        next.hidden = !column.more;
        target.replaceChildren(el("p", { class: "ok-meta", text: column.more ? own.noneYet : query.chosen ? own.empty : own.none }), ...notes);
        continue;
      }
      const candidates = key === "review" ? [] : null;
      const rows = column.cards.map((card) => cardNode(card, candidates));
      // «Ver más» asks Plane for more: it is offered once what the column already has is all in view.
      const rest = opened.has(key) ? null : fold(rows, FIRST, T.frame.rest, () => {
        opened.add(key);
        holding.delete(key);
        if (mine === run && lists[LIST[key]]?.cursor) next.hidden = false;
      });
      if (rest) holding.add(key);
      next.hidden = !column.more || holding.has(key);
      target.replaceChildren(...[el("ul", { class: "ok-list" }, ...rows), rest, ...notes].filter(Boolean));
      if (candidates) mountFormatApprovals({ content: target, candidates, session, send: approve, isCurrent: () => mine === run, ui: UI });
      if (key === focus) {
        const first = rows.find((row) => !before.has(row.getAttribute("data-ok-piece")));
        if (first) { first.setAttribute("tabindex", "-1"); first.focus(); }
      }
    }
  }

  async function loadFlow() {
    // The last column is asked while it is on the page: a person without it, or refused once, is not asked again.
    const mine = ++run, asked = query, seesPaid = shown.includes("approved");
    lists = null;
    opened.clear();
    busy();
    const [studio, paid] = await Promise.allSettled([studioRead(asked.studio), seesPaid ? read("/api/sections/paid" + (asked.paid ? "?" + asked.paid : ""), { timeout: 65_000 }) : null]);
    if (mine !== run) return;
    if (studio.status === "rejected") return failed(studio.reason, loadFlow);
    // Paid Media's read is only for the last column: without access the column is not shown, and a failure of
    // its own is said in the column, not as a failure of the page.
    const denied = paid.status === "rejected" && sectionFailure(paid.reason) === "denied";
    if (paid.status === "rejected" && sectionFailure(paid.reason) === "ended") return ended();
    if (denied) drop("approved");
    lists = {
      pending: addPage(emptyList(), studio.value.pending, studio.value.next_cursor?.pending),
      review: addPage(emptyList(), studio.value.to_review, studio.value.next_cursor?.to_review),
      approved: !seesPaid || denied ? null : paid.status === "rejected" ? addPage(emptyList(), null) : addPage(emptyList(), paid.value?.ready_to_publish, paid.value?.next_cursor?.ready_to_publish),
    };
    named();
    paint(mine);
  }
  // «Ver más» of a column: the next page of its list, added to what the page holds. The filters stay.
  async function more(key) {
    const name = LIST[key], source = SOURCE[key], cursor = lists?.[name]?.cursor, mine = run;
    if (!cursor) return;
    const params = new URLSearchParams(query[SECTION[source]]);
    params.set("cursor_" + source, cursor);
    for (const column of shown) nextOf(column).disabled = true;
    clearAlert();
    let value;
    try { value = SECTION[source] === "paid" ? await read("/api/sections/paid?" + params, { timeout: 65_000 }) : await studioRead(params.toString()); } catch (error) {
      if (mine !== run) return;
      // No session or no Plane link any more: the page says so, as on its first read. Anything else keeps what
      // is already in view and offers to ask again.
      if (sectionFailure(error) === "ended" || planeLinkNeeded(error)) return failed(error);
      for (const column of shown) nextOf(column).disabled = false;
      const [head, text] = own.moreFailed, retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry });
      retry.addEventListener("click", () => more(key));
      return host.before(alertBox(el("div", {}, el("b", { text: head }), el("div", { text })), retry));
    }
    if (mine !== run) return;
    lists = { ...lists, [name]: addPage(lists[name], value[source], value.next_cursor?.[source]) };
    opened.add(key);
    named();
    paint(mine, key);
  }
  // A link opened the page on one person: their name is said once a piece of theirs carries it.
  function named() {
    const option = form.elements.mine.querySelector("[data-ok-person]");
    if (!option) return;
    const person = lists.pending.rows.flatMap((item) => item.assignees ?? []).find((one) => String(one?.id).toLowerCase() === option.getAttribute("value"));
    if (person?.display_name) option.textContent = own.person(person.display_name);
  }

  // ── Creative performance: the second view ──────────────────────────────────────────────────────────────────
  function performanceRow(item) {
    const r = rowOf("performance", item, link, t.labels);
    return el("li", { class: "ok-item" }, el("div", {}, ...[
      r.href ? el("a", { class: "ok-item-title", href: r.href, target: "_blank", rel: "noopener", text: r.name }) : el("span", { class: "ok-item-title", text: r.name }),
      line([r.date && el("time", { datetime: r.date.iso, text: r.date.text }), ...r.facts]),
      r.verdict && el("p", {}, el("span", { class: "ok-badge" + (r.verdict.tone ? ` is-${r.verdict.tone}` : ""), text: r.verdict.text })),
      ...r.metrics.map((m) => el("div", {}, (m.period || m.currency) && el("p", { class: "ok-meta", text: [m.period, m.currency].filter(Boolean).join(" · ") }),
        el("dl", { class: "ok-piece-kpis" }, ...m.values.map(([label, text]) => el("div", {}, el("dt", { class: "ok-label", text: label }), el("dd", { class: "ok-num", text })))))),
    ].filter(Boolean)));
  }
  // As before: five rows, the rest behind «Ver N más», and «Siguiente página» replaces the list with the next one.
  async function loadPerformance(search) {
    const mine = ++run, target = content("performance"), next = nextOf("performance");
    busy();
    let value;
    try { value = await studioRead(search); } catch (error) { if (mine === run) failed(error, () => loadPerformance(search)); return; }
    if (mine !== run) return;
    performance = { query: search, value };
    const block = blockOf(value.performance), cursor = value.next_cursor?.performance;
    target.setAttribute("aria-busy", "false");
    next.disabled = false;
    if (block.kind === "down") return target.replaceChildren(el("p", { class: "ok-meta", role: "status", text: t.blockDown }));
    showScope(!block.items.length && !cursor);
    if (!block.items.length) return target.replaceChildren(el("p", { class: "ok-meta", text: query.chosen ? t.blockEmpty : t.blockNone }));
    const rows = block.items.map(performanceRow);
    const rest = fold(rows, FIRST, T.frame.rest, () => { if (mine === run && cursor) next.hidden = false; });
    next.hidden = !cursor || Boolean(rest);
    target.replaceChildren(...[el("ul", { class: "ok-list" }, ...rows), rest].filter(Boolean));
  }

  // ── The filters ────────────────────────────────────────────────────────────────────────────────────────────
  for (const project of Array.isArray(session.user?.projects) ? session.user.projects : []) form.elements.project_id.append(el("option", { value: project.id, text: project.name || project.identifier }));
  // The filters live in the address (filtersOf, pieceAddress): a filtered view can be shared, and Back returns to
  // the one before without reading the page again. The form shows what the address says.
  const control = (name) => form.elements[name];
  function show(filters) {
    const { who } = filters, mine = control("mine");
    if (who !== "0" && who !== "1" && !mine.querySelector("[data-ok-person]")) mine.append(el("option", { value: who, text: own.person(""), "data-ok-person": "" }));
    for (const [name, value] of [["mine", who], ["project_id", filters.project_id], ["kind", filters.kind], ["from", filters.from], ["to", filters.to]]) if (control(name)) control(name).value = value;
    // The other view keeps the filters: its link carries them.
    for (const a of viewLinks) a.setAttribute("href", location.pathname + pieceAddress(a.dataset.okView, filters));
  }
  let filters = filtersOf(location.search);
  show(filters);
  // The form and the history are heard from the start, before the page knows its columns (`ready`): a filter applied
  // or a step Back meanwhile sets the address and what will be asked, and the first read, below, asks for it. Left
  // for later, the form would be sent by the browser, with names the address does not read.
  let ready = false;
  const load = () => { if (ready) return flow ? loadFlow() : loadPerformance(query.studio); };
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const chosen = (name) => control(name)?.value ?? "";
    // What the address can carry is what is asked: a value it would not read back is left as the page opens.
    const address = pieceAddress(view, { who: chosen("mine") || "0", project_id: chosen("project_id"), kind: chosen("kind") || "all", from: chosen("from"), to: chosen("to") });
    filters = filtersOf(address);
    if (address !== location.search) globalThis.history?.pushState(null, "", location.pathname + address);
    show(filters);
    query = queries(filters);
    load();
  });
  // Back and Forward between filtered views of this page. The other view is another document: it is read whole.
  globalThis.addEventListener?.("popstate", () => {
    if (opening(location.search).view !== view) return location.reload();
    filters = filtersOf(location.search);
    show(filters);
    query = queries(filters);
    load();
  });
  for (const key of flow ? shown : []) nextOf(key).addEventListener("click", () => more(key));
  if (!flow) nextOf("performance").addEventListener("click", () => {
    const cursor = performance.value?.next_cursor?.performance;
    if (!cursor) return;
    const params = new URLSearchParams(performance.query);
    params.set("cursor_performance", cursor);
    loadPerformance(params.toString());
  });
  // Whether the last column is for this person: the same role matrix as the menu. The BFF checks again.
  const seesPaid = flow ? await roles().then((matrix) => sectionVisible(matrix, session.user, session.user.role, "paid"), () => false) : false;
  if (flow && !seesPaid) drop("approved");
  ready = true;
  query = queries(filters);
  load();
}
