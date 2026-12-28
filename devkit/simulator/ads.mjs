// The Anuncios routes that are in the catalogue, in the shape of their contracts (oiksys-ads.v1 and
// oiksys-ads.encargos.v1) and with synthetic data. What is not in the catalogue answers 404, as if it did not exist.
import { CLIENTS, BRANDS, MAX_CUSTOM_DAYS, PERIODS, group, todayIn, period, sourceResults, addDays } from "./data.mjs";

const CL = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class ApiError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const error = (status, code) => new ApiError(status, code);

/** Can the person do `action` in `app` for the client? As in oiksys.permisos.v1: "*" or the list of clients, and always
 * within the clients of the person, which is the list `clientes`. */
export function can(person, app, action, client) {
  if (app !== "clientes" && !can(person, "clientes", "leer", client)) return false;
  const scope = person.permissions?.[app]?.[action];
  return scope === "*" || (Array.isArray(scope) && client !== undefined && scope.includes(client.alias));
}

/** Parameters of the request: an unknown or repeated one is a 400, as in Anuncios. */
function parameters(search, allowed) {
  const out = {};
  for (const [k, v] of search) {
    if (!allowed.includes(k) || k in out) throw error(400, "invalid_filter");
    out[k] = v;
  }
  return out;
}

function periodQuery(p) {
  const key = p.period ?? "last_30_days";
  if (!PERIODS.includes(key)) throw error(400, "invalid_filter");
  const withRange = "from" in p || "to" in p;
  if (key !== "custom") {
    if (withRange) throw error(400, "invalid_filter");
    return { key };
  }
  if (!DATE.test(p.from ?? "") || !DATE.test(p.to ?? "") || Number.isNaN(Date.parse(p.from)) || Number.isNaN(Date.parse(p.to)))
    throw error(400, "invalid_filter");
  if (p.from > p.to || addDays(p.from, MAX_CUSTOM_DAYS) <= p.to) throw error(400, "invalid_filter");
  return { key, from: p.from, to: p.to };
}

const visibleTo = (person) => CLIENTS.filter((c) => person.clients.includes(c.alias));

function visibleClient(person, idOrRoute, { withWall = true } = {}) {
  const c = visibleTo(person).find((x) => x.id === idOrRoute || (x.oiksys_id && x.oiksys_id === idOrRoute));
  if (!c) throw error(404, "not_found");
  if (withWall && c.mode !== "ads") throw error(404, "not_found"); // it is listed, but its reads give 404
  return c;
}

const clientWire = (c) => ({
  id: c.id, oiksys_id: c.oiksys_id, name: c.name, level: "read", wall_enabled: c.mode === "ads", mode: c.mode,
  accounts: [c.account],
});

// Capabilities ---------------------------------------------------------------------------------------------------

function listClients({ person, search }) {
  parameters(search, []);
  const clients = visibleTo(person).map(clientWire).sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { schema: "oiksys-ads.clients.v1", clients };
}

function adsTotals({ person, search, args, now }) {
  const p = parameters(search, ["period", "from", "to"]);
  const c = visibleClient(person, args[0]);
  const per = period(c, periodQuery(p), now);
  return { schema: "oiksys-ads.totals.v1", client_id: c.id, periods: [per], groups: c.empty_totals ? [] : [group(c, c.ads, per, now)] };
}

function adWire(c, a, g, cohort, now) {
  const today = todayIn(c.account.timezone, now);
  const unread = a.verdict === "unknown";
  return {
    id: a.id, external_ad_id: a.external_ad_id, name: a.name, account_id: a.account_id,
    campaign_id: a.campaign_id, adset_id: a.adset_id, effective_status: a.effective_status,
    created_time: `${addDays(today, -a.age_days)}T10:00:00Z`, cohort: cohort,
    creative: { format: "single", image_count: 1, images: [] },
    business_line: {
      status: "recognized", key: `${a.brand}:${a.activity}`,
      brand: { key: a.brand, name: BRANDS[a.brand] },
      activity: { key: a.activity, name: a.activity === "posventa" ? "Posventa" : a.activity.toUpperCase() },
    },
    thumbnail: null,
    metrics: [g],
    verdict: {
      class: a.verdict, source: unread ? "none" : "jev",
      confidence: unread ? null : (0.5 + (a.level % 0.4)).toFixed(2),
      uncertain: false, doubt_threshold: "0.55", missing_reason: unread ? "no_run" : null, probabilities: null,
    },
    advice: [], comment_count: 0, link: { state: "unavailable", work_item_id: null, revision: null }, inventory_state: "seen",
  };
}

function cohortOf(a, g) {
  if (a.effective_status === "DISAPPROVED") return "rejected";
  const m = g.current;
  return m && (Number(m.spend) > 0 || m.leads > 0) ? "delivering" : "not_delivering";
}

const ORDER = {
  spend: (x) => (x.g.current ? -Number(x.g.current.spend) : Infinity),
  leads: (x) => (x.g.current ? -x.g.current.leads : Infinity),
  cpl: (x) => (x.g.current?.cpl != null ? Number(x.g.current.cpl) : Infinity),
};

function adsWall({ person, search, args, now }) {
  const p = parameters(search, ["period", "from", "to", "cohort", "order", "limit", "cursor"]);
  const c = visibleClient(person, args[0]);
  const per = period(c, periodQuery(p), now);
  const cohort = p.cohort ?? "delivering";
  const order = p.order ?? "spend";
  if (!["delivering", "not_delivering", "rejected"].includes(cohort) || !["spend", "name", "leads", "cpl"].includes(order))
    throw error(400, "invalid_filter");
  const limit = p.limit === undefined ? 30 : Number(p.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || (p.limit !== undefined && !/^\d+$/.test(p.limit)))
    throw error(400, "invalid_filter");

  const all = c.ads.map((a) => {
    const g = group(c, [a], per, now);
    return { a, g, cohort: cohortOf(a, g) };
  });
  const filtered = all.filter((x) => x.cohort === cohort);
  const sortKey = order === "name" ? null : ORDER[order];
  filtered.sort((x, y) => (sortKey ? sortKey(x) - sortKey(y) : x.a.name.localeCompare(y.a.name, "es")) || x.a.id.localeCompare(y.a.id));

  const fingerprint = JSON.stringify([p.period ?? "", p.from ?? "", p.to ?? "", cohort, order]);
  let from = 0;
  if (p.cursor !== undefined) {
    let cur;
    try {
      cur = JSON.parse(Buffer.from(p.cursor, "base64url").toString("utf8"));
    } catch {
      throw error(400, "invalid_cursor");
    }
    if (!Number.isInteger(cur?.o) || cur.o < 0 || typeof cur.h !== "string") throw error(400, "invalid_cursor");
    if (cur.h !== fingerprint) throw error(409, "stale_cursor");
    from = cur.o;
  }
  const page = filtered.slice(from, from + limit);
  const next = from + limit < filtered.length ? Buffer.from(JSON.stringify({ o: from + limit, h: fingerprint })).toString("base64url") : null;

  const byVerdict = { good: 0, warn: 0, bad: 0, insufficient: 0, unknown: 0 };
  for (const x of filtered) byVerdict[x.a.verdict]++;
  const cohortCounts = { delivering: 0, not_delivering: 0, rejected: 0 };
  for (const x of all) cohortCounts[x.cohort]++;
  return {
    schema: "oiksys-ads.ads.v1", client_id: c.id, oiksys_id: c.oiksys_id, can_link: false,
    periods: [per], accounts: [c.account], filters: { period: per.key, cohort: cohort, order: order },
    count: filtered.length, next_cursor: next, cohort_counts: cohortCounts,
    kpis: { ads: filtered.length, by_verdict: byVerdict },
    totals: [group(c, filtered.map((x) => x.a), per, now)],
    facets: { verdicts: Object.entries(byVerdict).filter(([, n]) => n).map(([value, count]) => ({ value, count })) },
    results: page.map((x) => adWire(c, x.a, x.g, x.cohort, now)),
  };
}

function cost(spent, total) {
  if (spent === null) return { value: null, reason: "gasto_incompleto" };
  if (total === null) return { value: null, reason: "no_acreditado" };
  if (total === 0) return { value: null, reason: "sin_resultados" };
  return { value: (spent / total).toFixed(2), reason: null };
}

function crmResults({ person, search, args, now, fault }) {
  const p = parameters(search, ["period", "from", "to"]);
  const c = visibleClient(person, args[0]);
  const per = period(c, periodQuery(p), now);
  if (fault === "crm") throw error(503, "unavailable");
  const base = { schema: "oiksys-ads.crm.v1", client_id: c.id, from: per.from, to: per.to };
  const current = group(c, c.ads, per, now).current;
  const spent = current ? Number(current.spend) : null;
  const spend = { currency: c.account.currency, amount: current ? current.spend : null, reason: current ? null : "gasto_incompleto" };
  if (!c.oiksys_id) return { ...base, status: "unlinked", spend, sources: [] };
  if (c.sources.length === 0) return { ...base, status: "not_in_crm", spend, sources: [] };
  const sources = c.sources.map((f) => {
    const r = sourceResults(f, per.from, per.to);
    return {
      source_id: f.source_id, provider: f.provider, timezone_name: c.account.timezone,
      observed_at: `${todayIn(c.account.timezone, now)}T06:00:00+00:00`, mapping_version: "sintetico.1",
      capture_origin: "crmnav", ...r,
      cost: {
        lead: cost(spent, r.counts.leads_total),
        appointment: cost(spent, r.counts.appointments_total),
        sale: cost(spent, r.counts.sales_total),
      },
    };
  });
  return { ...base, status: "ok", spend, sources };
}

function planeWorkItems({ person, search, args }) {
  parameters(search, []);
  if (!CL.test(args[0])) throw error(404, "not_found");
  const c = visibleTo(person).find((x) => x.oiksys_id === args[0] && ["ads", "shadow"].includes(x.mode));
  if (!c) throw error(404, "not_found");
  if (!can(person, "anuncios", "leer", c) || !can(person, "plane", "leer", c)) throw error(403, "forbidden");
  return {
    schema_version: "oiksys-ads.encargos.v1", client_id: c.oiksys_id,
    results: c.work_items.map(({ id, name, sequence_id }) => ({ id, name, sequence_id })),
  };
}

function planeWorkItem(context) {
  const { args } = context;
  const list = planeWorkItems(context);
  const workItem = list.results.find((item) => item.id === args[1]);
  if (!workItem) throw error(404, "not_found");
  return { schema_version: "oiksys-ads.encargo.v1", client_id: list.client_id,
    work_item: { ...workItem, state: null }, ads: [], has_more: false };
}

/** What the pretend Anuncios serves, by capability id. */
export const HANDLERS = {
  "clientes.listar": listClients,
  "anuncios.totales": adsTotals,
  "anuncios.muro": adsWall,
  "crm.resultados": crmResults,
  "plane.encargos": planeWorkItems,
  "plane.encargo": planeWorkItem,
};
