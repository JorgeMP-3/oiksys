// What the summary of a client's results paints, taken only from the result of `get_analysis_dealer_results`: the
// orders of this month and the previous one, with their source, and Meta's leads, spend and CPL by account. It
// calculates no figure: it puts them side by side as they arrive. A missing figure is «—», never a zero. It paints no
// UUID or email: accounts come out as «Cuenta 1», «Cuenta 2» and free text goes through `visible`.
import { visible } from './work-item-data.js';

const LEVELS = [['account', 'cuenta'], ['campaign', 'campañas'], ['ad', 'anuncios']];
const METRICS = [['leads', 'Leads'], ['spend', 'Gasto'], ['cpl', 'CPL']];
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const CURRENCY = /^[A-Z]{3}$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;
const MAX_ACCOUNTS = 10;
const RECONCILIATION = { incomplete: 'incompleta', mismatch: 'con diferencias', unmatched: 'con diferencias' };

export function monthText(value, month = 'long') {
  const parts = typeof value === 'string' ? MONTH.exec(value) : null;
  if (!parts) return '';
  const date = new Date(Date.UTC(Number(parts[1]), Number(parts[2]) - 1, 1));
  return new Intl.DateTimeFormat('es-ES', { month, year: 'numeric', timeZone: 'UTC' }).format(date);
}

function dayText(value) {
  if (typeof value !== 'string') return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

function integer(value) {
  return Number.isInteger(value) && value >= 0 ? new Intl.NumberFormat('es-ES').format(value) : '—';
}

function amount(value, currency) {
  const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
  if (typeof text !== 'string' || !DECIMAL.test(text)) return '—';
  const numberValue = Number(text);
  if (!CURRENCY.test(currency ?? '')) return new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numberValue);
  try {
    return new Intl.NumberFormat('es-ES', { style: 'currency', currency: currency }).format(numberValue);
  } catch {
    return `${new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(numberValue)} ${currency}`;
  }
}

function orders(period) {
  const orders = period?.orders;
  if (!orders || typeof orders !== 'object') return { value: '—', source: '' };
  return {
    value: integer(orders.pedidos),
    source: [visible(orders.source), dayText(orders.observed_at)].filter(Boolean).join(' · '),
  };
}

// Complete coverage follows the server's rule: the days asked for are the days consulted, and none is missing.
function incomplete(coverage) {
  if (coverage === undefined || coverage === null) return false;
  if (typeof coverage === 'string') return coverage !== 'complete';
  if (typeof coverage !== 'object') return true;
  if ('query' in coverage || 'delivery' in coverage) return true;
  if (coverage.status !== undefined) return coverage.status !== 'complete';
  return !(coverage.requested_days != null && coverage.requested_days === coverage.queried_days
    && !coverage.failed_days && !coverage.partial_days && !coverage.retained_rows);
}

// Compact: the group points at `contexts[i]`. With detail=true it brings its native fields inside.
function context(group, result) {
  const contexts = Array.isArray(result?.contexts) ? result.contexts : [];
  const own = Number.isInteger(group.context) ? contexts[group.context] : group;
  return own && typeof own === 'object' ? own : {};
}

// The same account in both months: same account, currency, origin and definition; the window is the only thing that
// changes.
function key(ctx, result) {
  const definitions = Array.isArray(result?.definitions) ? result.definitions : [];
  const definition = Number.isInteger(ctx.definition) ? definitions[ctx.definition] : ctx.definition;
  return JSON.stringify([ctx.account_id ?? null, ctx.currency ?? null, ctx.data_origin ?? null, definition ?? null]);
}

function groups(period) {
  if (Array.isArray(period?.groups)) return period.groups;
  return Array.isArray(period?.metrics?.groups) ? period.metrics.groups : [];
}

function level(group) {
  const totals = group?.totals && typeof group.totals === 'object' ? group.totals : {};
  for (const [key, name] of LEVELS) {
    const value = totals[key];
    if (value && typeof value === 'object') {
      // Compact: `coverage` only exists if something is missing. With detail=true, the query's and the delivery's.
      const missing = [value.coverage, group.coverage?.[key], value.delivery_coverage].some(incomplete);
      return { key, name, values: value, incomplete: missing };
    }
  }
  return null;
}

function reconciliation(group) {
  const state = group?.reconciliation?.status;
  if (state === undefined || state === null || state === 'matched') return '';
  return RECONCILIATION[state] || visible(state) || 'sin cuadrar';
}

export function results(result) {
  const data = result && typeof result === 'object' ? result : {};
  const periods = { current: data.current ?? {}, previous: data.previous ?? {} };
  const accounts = new Map();
  for (const [side, period] of Object.entries(periods)) {
    for (const group of groups(period)) {
      if (!group || typeof group !== 'object') continue;
      const ctx = context(group, data);
      const id = key(ctx, data);
      if (!accounts.has(id)) {
        if (accounts.size >= MAX_ACCOUNTS) continue;
        accounts.set(id, {
          key: accounts.size,
          name: `Cuenta ${accounts.size + 1}`,
          currency: CURRENCY.test(ctx.currency ?? '') ? ctx.currency : '',
          isTest: typeof ctx.data_origin === 'string' && ctx.data_origin !== 'real',
          current: null, previous: null,
        });
      }
      const account = accounts.get(id);
      if (!account[side]) account[side] = { level: level(group), reconciliation: reconciliation(group) };
    }
  }
  const present = METRICS.filter(([key]) => [...accounts.values()].some(c =>
    ['current', 'previous'].some(side => c[side]?.level && key in c[side].level.values)));
  const list = [...accounts.values()].map(account => {
    const levels = [...new Set(['current', 'previous'].map(l => account[l]?.level?.name).filter(Boolean))];
    const value = (side, metric) => {
      const v = account[side]?.level?.values?.[metric];
      return metric === 'leads' ? integer(v) : amount(v, account.currency);
    };
    const notices = [];
    for (const [side, text] of [['current', monthText(periods.current.month)], ['previous', monthText(periods.previous.month)]]) {
      const suffix = text ? ` en ${text}` : '';
      if (account[side]?.level?.incomplete) notices.push(`Cobertura incompleta${suffix}.`);
      if (account[side]?.reconciliation) notices.push(`Anuncios y campañas: conciliación ${account[side].reconciliation}${suffix}.`);
    }
    return {
      key: account.key, name: account.name, currency: account.currency, isTest: account.isTest,
      level: levels.join(' / '),
      rows: present.map(([key, label]) => ({ key, label, current: value('current', key), previous: value('previous', key) })),
      notices,
    };
  });
  const unqueried = ['current', 'previous'].map(side => {
    const list = periods[side].unqueried_accounts ?? periods[side].metrics?.unqueried_accounts;
    return Array.isArray(list) ? list.length : 0;
  });
  const connector = data.connector ?? periods.current.connector ?? periods.current.metrics?.connector;
  return {
    client: visible(data.project_name),
    current: { monthText: monthText(periods.current.month), short: monthText(periods.current.month, 'short'), orders: orders(periods.current) },
    previous: { monthText: monthText(periods.previous.month), short: monthText(periods.previous.month, 'short'), orders: orders(periods.previous) },
    accounts: list,
    unqueried: Math.max(...unqueried),
    noConnector: connector && typeof connector === 'object' && connector.configured === false,
  };
}
