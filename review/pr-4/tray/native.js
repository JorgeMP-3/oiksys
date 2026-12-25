import { el } from "/srv/oiksys/public/_frame/v1/dom.js";
import { items, send } from "./api.js";
import { menuButton } from "./menu.js";
const host = document.querySelector("[data-ok-clients-body]");
let rows = items, open = null, undo = null, text = "";
const nodes = new Map();
const input = el("input", { class: "ok-input", id: "f", type: "search" });
const status = el("p", { role: "status" });
const list = el("ul", { class: "ok-list", "aria-label": "Bandeja" });
const panel = el("aside", { class: "ok-card", "aria-label": "Detalle", hidden: true });
const bar = el("div", { class: "ok-alert", role: "status", hidden: true });
const titleOf = (id) => nodes.get(id)?.querySelector("[data-title]");
const shown = () => rows.filter((row) => row.title.toLowerCase().includes(text.toLowerCase()));

function say(message, action) {
  bar.hidden = !message;
  bar.replaceChildren(...[message, action].filter(Boolean));
}
function openPanel(row) {
  open = row.id;
  const close = el("button", { class: "ok-btn is-sm", type: "button", text: "Cerrar" });
  close.addEventListener("click", closePanel);
  panel.replaceChildren(el("h2", { class: "ok-h2", text: row.title }), el("p", { text: `${row.client} · ${row.due}` }), close);
  panel.hidden = false;
  draw();
}
function closePanel() {
  const from = open;
  open = null;
  panel.hidden = true;
  draw();
  titleOf(from)?.focus();
}
function put(row, at) {
  if (!rows.some((other) => other.id === row.id)) rows = rows.toSpliced(at, 0, row);
  draw();
}
async function done(row) {
  const at = rows.findIndex((other) => other.id === row.id), visible = shown(), next = visible[visible.indexOf(row) + 1] ?? visible[visible.indexOf(row) - 1];
  rows = rows.filter((other) => other.id !== row.id);
  if (open === row.id) { open = null; panel.hidden = true; }
  draw();
  titleOf(next?.id)?.focus();
  const button = el("button", { class: "ok-btn is-sm", type: "button", text: "Deshacer" });
  const mine = (undo = { row });
  button.addEventListener("click", () => { undo = null; say(null); put(row, at); titleOf(row.id)?.focus(); });
  say(`«${row.title}», hecha. `, button);
  try { await send(row.id); } catch {
    put(row, at);
    if (undo === mine) { undo = null; say(`No se ha podido guardar «${row.title}».`); }
  }
}
function later(row) {
  rows = [...rows.filter((other) => other.id !== row.id), row];
  draw();
  titleOf(row.id)?.focus();
}
function rowNode(row) {
  const title = el("button", { class: "ok-link", type: "button", "data-title": "", text: row.title });
  title.addEventListener("click", () => openPanel(row));
  const ready = el("button", { class: "ok-btn is-sm", type: "button", "aria-label": `Hecho: ${row.title}`, text: "Hecho" });
  ready.addEventListener("click", () => done(row));
  const more = menuButton(`Más acciones de ${row.title}`, [{ text: "Más tarde", run: () => later(row) }, { text: "Abrir", run: () => openPanel(row) }, { text: "Eliminar", disabled: true }]);
  return el("li", { class: "ok-item" }, title, ready, ...more);
}
function draw() {
  const visible = shown(), focused = document.activeElement;
  for (const row of rows) if (!nodes.has(row.id)) nodes.set(row.id, rowNode(row));
  // Moving a node takes its focus away: only what is out of place is moved.
  visible.forEach((row, i) => { const node = nodes.get(row.id); if (list.children[i] !== node) list.insertBefore(node, list.children[i] ?? null); });
  while (list.children.length > visible.length) list.lastElementChild.remove();
  if (focused !== document.activeElement && list.contains(focused)) focused.focus();
  for (const row of visible) row.id === open ? titleOf(row.id).setAttribute("aria-current", "true") : titleOf(row.id).removeAttribute("aria-current");
  status.textContent = visible.length ? `${visible.length} pendientes` : "Nada que coincida";
}
input.addEventListener("input", () => { text = input.value; draw(); });
list.addEventListener("keydown", (event) => {
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step || !event.target.matches("[data-title]")) return;
  event.preventDefault();
  const titles = [...list.querySelectorAll("[data-title]")];
  titles[titles.indexOf(event.target) + step]?.focus();
});
host.addEventListener("keydown", (event) => { if (event.key === "Escape" && open !== null) closePanel(); });
host.replaceChildren(el("label", { for: "f", text: "Buscar" }), input, status, bar, el("div", { class: "probe-split" }, list, panel));
draw();
