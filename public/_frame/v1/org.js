// OikSys frame v1 · «Mi organización»: the open pieces of the team in Estudio, per person, from the read of its page
// (GET /api/sections/studio), under the area's name: other areas would be further parts of the same block. It is the
// view `?vista=equipo` of Piezas. Its lists come a page at a time: up to ORG_READS pages are read, and no further
// page once ORG_BUDGET_MS have gone by (orgNext); when a page is left, the figures say «or more» and a line says they
// are a minimum. Whoever does not see Estudio has no block, and `refused` says what a 403 does; a read that fails says
// so, never zeros. A page after the first that fails keeps what was read, as a minimum.
import { count } from "./inicio-model.js";
import { dayOf, orgBlock, orgFold, orgNext, orgQuery } from "./org-model.js";
import T from "./es.js";
import PAGES from "./pages.js";
import { columnHead, el, fold, phoneRows, read, tableBox } from "./dom.js";
import { planeLinkLine, planeLinkNeeded } from "./plane-link.js";

const ORG_FIRST = 8;
const o = T.inicio.org;
const skeleton = () => el("div", { class: "ok-card is-sunk" }, el("span", { class: "ok-skel is-figure" }), el("br"), el("span", { class: "ok-skel" }));
const notice = (lines) => lines.length ? el("div", { class: "ok-alert is-warn", role: "status" }, el("div", {}, ...lines.map((text) => el("div", { text })))) : null;
const retryLine = (load) => {
  const retry = el("button", { class: "ok-btn is-quiet is-sm", type: "button", text: T.inicio.work.retry });
  retry.addEventListener("click", load);
  return el("p", { class: "ok-meta", role: "status" }, o.down, " ", retry);
};

export function mountOrg({ host, section, sees = async () => () => true, refused = () => { section.hidden = true; } }) {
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
        const query = state ? orgQuery(state) : "", timeout = orgNext(reads, Math.round(performance.now() - started));
        if ((state && !query) || timeout == null) break;
        let folded = null;
        try { folded = orgFold(state, await read("/api/sections/studio" + (query ? "?" + query : ""), { timeout })); } catch (error) { if (!state) throw error; }
        if (!folded) break;
        state = folded;
      }
    } catch (error) {
      if (mine !== run) return;
      if (error.status === 403) return refused();
      need = planeLinkNeeded(error);
    }
    if (mine !== run) return;
    host.setAttribute("aria-busy", "false");
    if (need) return host.replaceChildren(planeLinkLine(need));
    const block = orgBlock(state, { today: dayOf(), page: PAGES.studio });
    if (block.kind === "down") return host.replaceChildren(retryLine(load));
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
