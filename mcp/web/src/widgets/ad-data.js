// What the table of ads paints, taken only from the result of get_analysis_wall (compact or with detail=true). It shows
// no UUID or email: the name goes through `visible`, and IDs, accounts and links are not painted. The figures are the
// tool's, only formatted: different groups of metrics (currency, definition or origin) are never added up; if an ad has
// several, the cell shows one value for each group.
import { visible } from './work-item-data.js';

const MAX = 50;
const CURRENCY = /^[A-Z]{3}$/;
const NUMBER = /^-?\d+(\.\d+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// The same words Anuncios uses (`correo.py`); `unknown` means that Jev has no reading.
export const VERDICTS = {
  good: { name: 'Bien', tone: 'good' },
  warn: { name: 'Vigilar', tone: 'warn' },
  bad: { name: 'Malo', tone: 'bad' },
  insufficient: { name: 'Sin datos', tone: 'neutral' },
  unknown: { name: 'Sin lectura', tone: 'neutral' },
};

function numberValue(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  return typeof value === 'string' && NUMBER.test(value.trim()) ? Number(value) : null;
}

function formatValue(value, currency, decimals) {
  const n = numberValue(value);
  if (n === null) return null;
  const options = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  return new Intl.NumberFormat('es-ES', currency ? { ...options, style: 'currency', currency: currency } : options).format(n);
}

function currency(group, contexts) {
  const context = Number.isInteger(group.context) ? contexts[group.context] : null;
  const value = group.currency ?? context?.currency;
  return typeof value === 'string' && CURRENCY.test(value) ? value : null;
}

// Compact: the figures are in the row (one group) or in `metrics` (several). With detail=true, in `metrics[].current`.
function groups(row, contexts) {
  const list = Array.isArray(row.metrics) && row.metrics.length ? row.metrics : [row];
  return list.filter(g => g && typeof g === 'object').map(group => {
    const current = group.current && typeof group.current === 'object' ? group.current : group;
    const m = currency(group, contexts);
    return { spend: formatValue(current.spend, m, 0), leads: formatValue(current.leads, null, 0), cpl: formatValue(current.cpl, m, 2) };
  });
}

function verdict(row) {
  const value = row.verdict ?? row.effective_verdict;
  const kind = value && typeof value === 'object' ? value.class : value;
  return Object.hasOwn(VERDICTS, kind) ? VERDICTS[kind] : null;
}

// The window of the figures, only if the whole page shares the same dates.
function dateRange(result) {
  const list = Array.isArray(result?.windows) ? result.windows : [];
  const dates = new Set(list.filter(v => v && DATE.test(v.from) && DATE.test(v.to)).map(v => `${v.from}/${v.to}`));
  if (dates.size !== 1) return '';
  const date = iso => new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`));
  const [start, end] = [...dates][0].split('/');
  return start === end ? date(start) : `${date(start)} – ${date(end)}`;
}

export function ads(result) {
  const rows = Array.isArray(result?.results) ? result.results : [];
  const contexts = Array.isArray(result?.contexts) ? result.contexts : [];
  return {
    rows: rows.slice(0, MAX).filter(row => row && typeof row === 'object').map((row, index) => ({
      key: index,
      name: visible(row.name) || 'Sin nombre',
      groups: groups(row, contexts),
      verdict: verdict(row),
    })),
    client: visible(result?.project_name),
    dateRange: dateRange(result),
    hasMore: (typeof result?.next_cursor === 'string' && result.next_cursor !== '') || result?.has_more === true,
  };
}
