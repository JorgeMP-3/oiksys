// The sums of what the applications of ads answer (oiksys-ads.v1), for Inicio and Clientes: what may be added up, the
// change against the period before and how a figure is written. Pure: who reads and who paints is each page's.
import { formatMoney } from "./dinero.js";

const MAX_ROWS = 5;

const number = new Intl.NumberFormat("es-ES");
const percent = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
export const money = (value, currency) => formatMoney(value, currency);
export const count = (value) => value == null ? "—" : number.format(value);
export function delta(value) {
  if (value == null || !Number.isFinite(value)) return null;
  return `${value > 0 ? "+" : value < 0 ? "−" : "±"}${percent.format(Math.abs(value))} %`;
}
const pct = (now, before) => before > 0 ? (now - before) / before * 100 : null;

// Joins the totals of each client without mixing what the contract separates: only groups with the same currency, the
// same way of counting leads and the same source of data are added up. The group with most spending wins; the others
// are counted, to say that they exist.
export function summarizePaidMedia(clients, totals) {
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
  // The previous period only counts if all of them have it: otherwise the change would mislead.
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
