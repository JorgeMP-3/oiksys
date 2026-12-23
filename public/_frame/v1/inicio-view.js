// OikSys frame v1 · Inicio as the person's view arranges it (oiksys-views.v1, rule 3 of D2): the blocks of the
// view, in its order, and only those. A block that is not in the view leaves the page before anything asks for it.
// The blocks are today's sections of the built page (data-ok-block): they move, they are not drawn again.
import T from "./es.js";
import PAGES from "./pages.js";
import { el } from "./dom.js";

/** @param {string[][]} rows  inicioRows of views-model.js: one block, or a wide one and a narrow one side by side */
export function arrangeInicio(rows) {
  const sections = new Map([...document.querySelectorAll("[data-ok-block]")].map((section) => [section.dataset.okBlock, section]));
  const today = [...document.querySelectorAll("[data-ok-row]")], anchor = document.querySelector("[data-ok-role-notice]");
  const placed = rows.map((row) => (row.length === 2 ? el("div", { class: "ok-cols", "data-ok-row": "" }, sections.get(row[0]), sections.get(row[1])) : sections.get(row[0])));
  // What holds «Te toca hoy» is its row now: without a Plane link, the role notice goes below it (inicio.js).
  placed.find((node) => node === sections.get("work.today") || node.contains?.(sections.get("work.today")))?.setAttribute("data-ok-work-row", "");
  for (const [id, section] of sections) if (!rows.some((row) => row.includes(id))) section.remove();
  for (const row of today) row.remove();
  const v = T.views.empty;
  anchor.after(...(placed.length ? placed : [el("div", { class: "ok-state" }, el("b", { text: v.title }), el("p", { text: v.text }), el("a", { class: "ok-btn", href: `${PAGES.perfil}#mi-vista`, text: v.open }))]));
}
