// OikSys frame v1 · the page of a department (Paid Media): its lists, read from GET /api/sections/<section> with
// the person's filters. Same request, lists and rules as today's page. Estudio › Piezas has its own script
// (/_frame/v1/pieces.js): the flow of a piece.
import { session } from "./page.js";
import T from "./es.js";
import { el, fold, read } from "./dom.js";
import { planeLinkNeeded, planeLinkState } from "./plane-link.js";
import { planeLink } from "./work-model.js";
import { BLOCKS, blockOf, filtersChosen, rowOf, sectionFailure } from "./dept-model.js";

// A list shows this many rows and keeps the rest of its page behind «Ver N más»: Plane gives a list two dozen rows a
// page, and a block is one of several on the page. With the usual lists (five at most) no button appears.
const FIRST = 5;
const t = T.dept, host = session && document.querySelector("[data-ok-dept]");

if (host) {
  const section = host.dataset.okDept, lists = BLOCKS[section], form = document.querySelector("[data-ok-dept-filters]");
  // Without a Plane link there is nothing to filter and no list to show: the page keeps only what is missing.
  const unlinked = [form, document.querySelector("[data-ok-dept-scope]"), host].filter(Boolean);
  const where = { plane: host.dataset.okPlane, workspace: session.workspace?.slug };
  const link = (href) => planeLink(href, where);
  const content = (key) => host.querySelector(`[data-ok-block="${key}"] [data-ok-block-content]`);
  const nexts = [...host.querySelectorAll("[data-ok-next]")];
  let run = 0, last = { query: "", value: null };
  // The lists whose rows are held behind «Ver N más»: their «Siguiente página» waits until the rest is in view.
  const holding = new Set();
  const nextOf = (key) => nexts.find((button) => button.dataset.okNext === key);

  const anchor = (name, href) => (href ? el("a", { class: "ok-link", href, target: "_blank", rel: "noopener", text: name }) : el("span", { text: name }));
  function row(key, item) {
    const r = rowOf(key, item, link, t.labels), body = el("div");
    body.append(...[
      r.href ? el("a", { class: "ok-item-title", href: r.href, target: "_blank", rel: "noopener", text: r.name }) : el("span", { class: "ok-item-title", text: r.name }),
      (r.facts.length > 0 || r.date) && el("p", {}, ...[r.date && el("time", { datetime: r.date.iso, text: r.date.text }), ...r.facts].filter(Boolean).flatMap((part, i) => (i ? [" · ", part] : [part]))),
      r.verdict && el("p", {}, el("span", { class: "ok-badge" + (r.verdict.tone ? ` is-${r.verdict.tone}` : ""), text: r.verdict.text })),
      ...r.metrics.map((m) => el("div", {}, (m.period || m.currency) && el("p", { class: "ok-meta", text: [m.period, m.currency].filter(Boolean).join(" · ") }),
        el("dl", { class: "ok-piece-kpis" }, ...m.values.map(([label, text]) => el("div", {}, el("dt", { class: "ok-label", text: label }), el("dd", { class: "ok-num", text })))))),
      r.offer && el("p", {}, el("span", { class: "ok-badge is-bad", text: r.offer.state }), " ", r.offer.until && el("time", { datetime: r.offer.until.iso, text: r.offer.until.text }), r.offer.until && " · ", r.offer.ads),
      r.offer?.links.length > 0 && el("p", {}, ...r.offer.links.flatMap((ad, i) => (i ? [" · ", anchor(ad.name, ad.href)] : [anchor(ad.name, ad.href)]))),
      r.delivery && el("p", { "data-ok-row-action": "" }, anchor(t.delivery, r.delivery))].filter(Boolean));
    return el("li", { class: "ok-item" }, body);
  }

  // A session that ended in the middle is said as such, and the lists leave with it.
  function ended() {
    for (const key of Object.keys(lists)) content(key).replaceChildren();
    document.querySelector("[data-ok-dept-error]")?.remove();
    host.before(el("div", { class: "ok-alert is-warn", role: "alert", "data-ok-dept-error": "" }, el("div", {}, el("b", { text: T.frame.noSession })), el("a", { class: "ok-btn is-sm is-primary", href: location.pathname, text: T.frame.again })));
  }

  function fill(key, value, mine, query) {
    const target = content(key), block = blockOf(value);
    target.setAttribute("aria-busy", "false");
    if (block.kind === "down") return target.replaceChildren(el("p", { class: "ok-meta", role: "status", text: t.blockDown }));
    if (!block.items.length) return target.replaceChildren(el("p", { class: "ok-meta", text: filtersChosen(query) ? t.blockEmpty : t.blockNone }));
    const rows = block.items.map((item) => row(key, item));
    // «Siguiente página» replaces the list with the next one: it is offered once this page is all in view.
    const rest = fold(rows, FIRST, T.frame.rest, () => {
      holding.delete(key);
      const next = nextOf(key);
      if (next && mine === run && last.value?.next_cursor?.[lists[key]]) next.hidden = false;
    });
    if (rest) holding.add(key);
    target.replaceChildren(...[el("ul", { class: "ok-list" }, ...rows), rest].filter(Boolean));
  }

  async function load(query = "") {
    const mine = ++run;
    for (const key of Object.keys(lists)) { const target = content(key); target.setAttribute("aria-busy", "true"); target.replaceChildren(el("p", { class: "ok-meta", text: t.loading })); }
    for (const button of nexts) { button.hidden = true; button.disabled = true; }
    document.querySelector("[data-ok-dept-error]")?.remove();
    let value, failure = null, need = null;
    try {
      value = await read(`/api/sections/${section}${query ? "?" + query : ""}`, { timeout: 65_000 });
    } catch (error) { need = planeLinkNeeded(error); failure = sectionFailure(error); }
    if (mine !== run) return;
    if (failure) {
      for (const key of Object.keys(lists)) { const target = content(key); target.setAttribute("aria-busy", "false"); target.replaceChildren(el("p", { class: "ok-meta", text: need ? T.planeLink.line : failure === "denied" ? t.blockDenied : t.blockFailed })); }
      // No Plane link: what is missing and how to fix it, above the lists; nothing to retry.
      if (need) {
        const box = planeLinkState(need);
        box.setAttribute("data-ok-dept-error", "");
        host.before(box);
        for (const part of unlinked) part.hidden = true;
        return;
      }
      const retry = failure === "down" ? el("button", { class: "ok-btn is-sm", type: "button", text: T.frame.retry }) : null;
      retry?.addEventListener("click", () => load(query));
      if (failure === "ended") return ended();
      const [title, text] = t.failed[failure];
      // Above the lists, not inside their grid.
      return host.before(el("div", { class: "ok-alert is-warn", role: "alert", "data-ok-dept-error": "" }, el("div", {}, el("b", { text: title }), el("div", { text })), retry));
    }
    last = { query, value };
    holding.clear();
    for (const [key, field] of Object.entries(lists)) fill(key, value[field], mine, query);
    for (const button of nexts) { button.hidden = !value.next_cursor?.[lists[button.dataset.okNext]] || holding.has(button.dataset.okNext); button.disabled = false; }
  }

  for (const project of Array.isArray(session.user?.projects) ? session.user.projects : []) form.elements.project_id.append(el("option", { value: project.id, text: project.name || project.identifier }));
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    load(new URLSearchParams([...new FormData(form)].filter(([, value]) => value !== "")).toString());
  });
  // The next page of one list keeps the filters and moves only that list.
  for (const button of nexts) button.addEventListener("click", () => {
    const field = lists[button.dataset.okNext], cursor = last.value?.next_cursor?.[field];
    if (!cursor) return;
    const params = new URLSearchParams(last.query);
    params.set("cursor_" + field, cursor);
    load(params.toString());
  });
  load();
}
