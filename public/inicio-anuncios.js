// Inicio: el resumen de Paid Media leído de Anuncios (oiksys-ads.v1) desde el navegador, por el mismo
// origen: el proxy pone la identidad y el BFF no interviene. Si Anuncios no responde, solo este bloque
// dice «no disponible»; el resto de Inicio sigue. Las propuestas de Jev llegan con A7.
// Usa su propio fetch y no el get() del shell: un 401 de Anuncios no cierra la sesión de {marca}.
import { contarCifras } from "./movimiento.js";
import { dinero } from "./dinero.js";

const API = "/api/anuncios/v1";
const PERIOD = "last_30_days";
const MAX_CLIENTS = 12, MAX_ROWS = 5;

const number = new Intl.NumberFormat("es-ES");
const percent = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
export const money = (value, currency) => dinero(value, currency);
export const count = (value) => value == null ? "—" : number.format(value);
export function delta(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return `${value > 0 ? "+" : value < 0 ? "−" : "±"}${percent.format(Math.abs(value))} %`;
}
const pct = (now, before) => before > 0 ? (now - before) / before * 100 : null;

// Junta los totales de cada cliente sin mezclar lo que el contrato separa: solo se suman grupos con la
// misma moneda, la misma forma de contar los leads y el mismo origen de datos. Manda el grupo con más
// gasto; los demás se cuentan para avisar de que existen.
export function resumenPaid(clients, totals) {
  const groups = new Map();
  for (const client of clients) {
    for (const g of totals.get(client.id)?.groups ?? []) {
      const key = `${g.currency}|${g.definition_id}|${g.data_origin}`;
      if (!groups.has(key)) groups.set(key, { currency: g.currency, definition_id: g.definition_id, data_origin: g.data_origin, rows: [] });
      const spend = Number(g.current?.spend ?? 0), leads = g.current?.leads ?? 0;
      const prevSpend = g.previous ? Number(g.previous.spend ?? 0) : null, prevLeads = g.previous ? g.previous.leads ?? 0 : null;
      groups.get(key).rows.push({ id: client.id, name: client.name, spend, leads, prevSpend, prevLeads,
        cpl: leads > 0 ? spend / leads : null, leadsChange: g.change?.leads_percent == null ? null : Number(g.change.leads_percent) });
    }
  }
  if (!groups.size) return null;
  const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
  const [main, ...others] = [...groups.values()].sort((a, b) => sum(b.rows, "spend") - sum(a.rows, "spend"));
  const rows = main.rows, spend = sum(rows, "spend"), leads = sum(rows, "leads");
  // El periodo anterior solo cuenta si lo tienen todos: si no, el cambio sería engañoso.
  const comparable = rows.every((r) => r.prevSpend != null);
  const prevSpend = comparable ? sum(rows, "prevSpend") : null, prevLeads = comparable ? sum(rows, "prevLeads") : null;
  const cpl = leads > 0 ? spend / leads : null, prevCpl = prevLeads > 0 ? prevSpend / prevLeads : null;
  return {
    currency: main.currency, synthetic: main.data_origin === "synthetic", otherGroups: others.length,
    spend, leads, cpl, clients: rows.length,
    change: { spend: comparable ? pct(spend, prevSpend) : null, leads: comparable ? pct(leads, prevLeads) : null, cpl: cpl != null && prevCpl != null ? pct(cpl, prevCpl) : null },
    top: [...rows].sort((a, b) => b.spend - a.spend).slice(0, MAX_ROWS),
  };
}

async function read(path) {
  const response = await fetch(API + path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) { const error = new Error("ads_unavailable"); error.status = response.status; throw error; }
  return response.json();
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value == null) continue;
    if (key === "class") node.className = value; else if (key === "text") node.textContent = value; else node.setAttribute(key, value);
  }
  node.append(...children.filter((c) => c != null));
  return node;
}
// Leads y gasto: subir es bueno o neutro; en el CPL, bajar es lo bueno. Con su flecha, como el Delta del muro
// (#494): la dirección no depende solo del color.
const ARROW = { up: "M7 17 17 7M7 7h10v10", down: "m7 7 10 10M17 7v10H7", flat: "M5 12h14" };
function arrow(value) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("width", "12"); svg.setAttribute("height", "12"); svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ARROW[value > 0 ? "up" : value < 0 ? "down" : "flat"]);
  svg.append(path);
  return svg;
}
const deltaTag = (value, good) => {
  const text = delta(value);
  if (!text) return null;
  const tone = value === 0 || good === null ? "is-neutral" : (value > 0) === good ? "is-good" : "is-bad";
  return el("span", { class: `ox-delta ${tone}` }, arrow(value), document.createTextNode(text));
};
// Cada cifra: nombre, valor y, si hay periodo anterior, el cambio con la referencia al lado.
const change = (tag) => tag && el("span", { class: "ox-kpi-d" }, tag, el("span", { class: "ox-kpi-s", text: "frente a los 30 días anteriores" }));
const kpi = (label, value, tag) => el("div", { class: "ox-kpi" }, el("span", { class: "ox-kpi-l", text: label }), el("span", { class: "ox-kpi-n", text: value }), change(tag));

function render(body, r) {
  const clientLink = (row) => el("a", { href: `/anuncios/?cliente=${encodeURIComponent(row.id)}`, text: row.name });
  const table = el("table", { class: "ox-table is-dense" },
    el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "Cliente" }), el("th", { class: "num", scope: "col", text: "Gasto" }),
      el("th", { class: "num", scope: "col", text: "Leads" }), el("th", { class: "num", scope: "col", text: "CPL" }), el("th", { class: "num", scope: "col", text: "Leads vs. anterior" }))),
    // data-l: en el móvil cada fila es una ficha y cada cifra lleva el nombre de su columna (#442).
    el("tbody", {}, ...r.top.map((row) => el("tr", {}, el("th", { scope: "row" }, clientLink(row)), el("td", { class: "num", "data-l": "Gasto", text: money(row.spend, r.currency) }),
      el("td", { class: "num", "data-l": "Leads", text: count(row.leads) }), el("td", { class: "num", "data-l": "CPL", text: money(row.cpl, r.currency) }),
      el("td", { class: "num", "data-l": "Leads vs. anterior" }, deltaTag(row.leadsChange, true) ?? el("span", { text: "—" }))))));
  const notes = [
    r.clients > r.top.length ? `${r.clients} clientes; aquí, los ${r.top.length} con más gasto.` : null,
    r.otherGroups ? `Hay ${r.otherGroups === 1 ? "otro grupo" : `${r.otherGroups} grupos más`} en otra moneda o forma de contar: míralos en Anuncios.` : null,
    r.synthetic ? "Datos sintéticos de prueba." : null,
  ].filter(Boolean);
  body.replaceChildren(
    el("div", { class: "ox-ads-hero" },
      el("div", { class: "ox-kpi" }, el("span", { class: "ox-kpi-l", text: "Leads" }), el("span", { class: "ox-hero-n", text: count(r.leads) }), change(deltaTag(r.change.leads, true))),
      kpi("Inversión", money(r.spend, r.currency), deltaTag(r.change.spend, null)),
      kpi("CPL medio", money(r.cpl, r.currency), deltaTag(r.change.cpl, false))),
    el("div", { class: "ox-ads-table" }, table),
    ...(notes.length ? [el("p", { class: "shell-small", text: notes.join(" ") })] : []));
  contarCifras(body);
}

// Vacío y error dentro de la tarjeta (#614): título, la frase y, en el error, «Reintentar». Centrados en el sitio que
// reservó el molde, sin caja dentro de la caja.
function message(body, title, text, retry) {
  const box = el("div", { class: retry ? "ox-error is-plain" : "ox-empty is-plain", role: retry ? "status" : null }, el("b", { text: title }), el("span", { text }));
  if (retry) { const button = el("button", { class: "ox-btn is-secondary is-sm", type: "button", text: "Reintentar" }); button.addEventListener("click", retry); box.append(button); }
  body.replaceChildren(box);
}

/** @param {{host: HTMLElement}} o  La sección [data-ads-summary] de Inicio. */
export function mountAdsSummary({ host }) {
  const body = host?.querySelector("[data-ads-summary-body]");
  // El molde (render-shell.mjs) va al lado del cuerpo, en el mismo .ox-load: reserva el sitio de lo que llega (#614).
  const cell = body?.closest(".ox-load");
  const waiting = body?.innerHTML ?? "";
  const state = (value) => { if (cell) cell.dataset.state = value; };
  let started = 0, done = false;
  async function load() {
    if (!host || host.hidden || done) return;
    const run = ++started;
    host.setAttribute("aria-busy", "true");
    body.innerHTML = waiting; state("loading");
    try {
      const { clients = [] } = await read("/clients");
      const open = clients.filter((c) => c.wall_enabled).slice(0, MAX_CLIENTS);
      if (run !== started) return;
      if (!open.length) { message(body, "Sin clientes con anuncios", "Cuando un cliente tenga el muro encendido, su resumen aparece aquí."); state("empty"); done = true; return; }
      const settled = await Promise.allSettled(open.map((c) => read(`/clients/${encodeURIComponent(c.id)}/totals?period=${PERIOD}`)));
      if (run !== started) return;
      const totals = new Map(), failed = [];
      settled.forEach((s, i) => s.status === "fulfilled" ? totals.set(open[i].id, s.value) : failed.push(open[i].name));
      if (!totals.size) throw new Error("ads_unavailable");
      const r = resumenPaid(open, totals);
      if (!r) { message(body, "Sin gasto en los últimos 30 días", "Ningún cliente tiene cifras en el periodo."); state("empty"); done = true; return; }
      render(body, r); state("ready");
      if (failed.length) body.append(el("p", { class: "shell-small", text: `Sin datos ahora de ${failed.join(", ")}.` }));
      done = true;
    } catch (error) {
      if (run !== started) return;
      if (error.status === 403) { message(body, "Sin acceso a Anuncios", "Pide acceso a los clientes que llevas."); state("empty"); }
      else { message(body, "Anuncios no está disponible ahora", "El resto de Inicio sigue funcionando.", () => { done = false; load(); }); state("error"); }
    } finally {
      if (run === started) host.setAttribute("aria-busy", "false");
    }
  }
  function clear() { started++; done = false; if (body) body.innerHTML = waiting; state("loading"); }
  return { load, clear };
}
