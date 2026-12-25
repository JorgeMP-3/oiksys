// The simulator's synthetic data. Everything is invented and comes from a seed: the same values for the same date, on
// any machine. No name, ID or figure comes from OikSys, Meta, a CRM or a real client.
import es from "./es.mjs";

const TZ = "Europe/Madrid";
const DEFINITION = "meta-leads-7d-click";

/** A number between 0 and 1, always the same for the same string (FNV-1a and mulberry32). */
export function random(seed) {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 0x01000193);
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (seed, list) => list[Math.floor(random(seed) * list.length)];

const ACTIVITIES = es.data.activities;
export const BRANDS = es.data.brands;

const BASE_CLIENTS = [
  { alias: "norte", mode: "ads", brands: ["marca-a", "marca-b"], cl: "01", sources: [{ complete: true }] },
  { alias: "sur", mode: "ads", brands: ["marca-c"], cl: "02", sources: [{ complete: true }, { complete: false }] },
  { alias: "levante", mode: "ads", brands: ["marca-d", "marca-e"], cl: null, sources: [], empty_totals: true },
  { alias: "centro", mode: "shadow", brands: ["marca-f"], cl: "04", sources: [] },
].map((c) => ({ ...c, name: es.data.clients[c.alias] }));

const uuid = (prefix, n) => `00000000-0000-4000-8000-${prefix}${String(n).padStart(12 - prefix.length, "0")}`;

export const CLIENTS = BASE_CLIENTS.map((c, i) => {
  const account = {
    id: uuid("acc", i + 1), provider: "meta", external_account_id: `9000000000${i + 1}`,
    name: es.data.account(c.name.split(" (")[0]), currency: "EUR", timezone: TZ,
  };
  const ads = Array.from({ length: 8 }, (_, j) => {
    const s = `${c.alias}:${j}`;
    const brand = pick(`${s}:marca`, c.brands);
    const activity = pick(`${s}:act`, Object.keys(ACTIVITIES));
    const state = j === 6 ? "PAUSED" : j === 7 ? "DISAPPROVED" : "ACTIVE";
    return {
      id: uuid("ad", (i + 1) * 100 + j), external_ad_id: `1202000000${i + 1}${String(j).padStart(2, "0")}`,
      name: es.data.ad(ACTIVITIES[activity], pick(`${s}:modelo`, es.data.models), pick(`${s}:oferta`, es.data.offers)),
      account_id: account.id, campaign_id: `1201000000${i + 1}${j % 3}`, adset_id: `1203000000${i + 1}${j % 4}`,
      effective_status: state, age_days: 20 + Math.floor(random(`${s}:edad`) * 200),
      paused_days_ago: state === "PAUSED" ? 12 : null,
      brand, activity, level: 0.4 + random(`${s}:nivel`) * 1.2,
      verdict: pick(`${s}:ver`, ["good", "good", "warn", "bad", "insufficient", "unknown"]),
    };
  });
  return {
    alias: c.alias, id: uuid("c", i + 1), oiksys_id: c.cl ? `cl_${"0".repeat(24)}${c.cl}` : null,
    name: c.name, mode: c.mode, account, ads, empty_totals: c.empty_totals ?? false,
    sources: c.sources.map((f, k) => ({ ...f, source_id: uuid("f", (i + 1) * 10 + k), provider: "crm-sintetico" })),
    work_items: c.cl ? Array.from({ length: 6 }, (_, k) => ({
      id: uuid("e", (i + 1) * 10 + k), sequence_id: 100 + k,
      name: es.data.workItem(pick(`${c.alias}:e${k}`, Object.values(ACTIVITIES)), pick(`${c.alias}:m${k}`, es.data.offers)),
    })) : [],
  };
});

export const clientByAlias = (alias) => CLIENTS.find((c) => c.alias === alias);

// Dates ----------------------------------------------------------------------------------------------------------

export const todayIn = (tz, now = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(now);
export const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const dates = (from, to) => (from ? Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i)) : []);

export const PERIODS = ["today", "yesterday", "last_7_days", "last_30_days", "month", "lifetime", "custom"];
export const MAX_CUSTOM_DAYS = 366;

/** The period of an account, as Anuncios resolves it (lecturas.resolve_period). */
export function period(client, query, now = new Date()) {
  const account = client.account;
  const today = todayIn(account.timezone, now);
  let from, to;
  switch (query.key) {
    case "today": from = to = today; break;
    case "yesterday": from = to = addDays(today, -1); break;
    case "last_7_days": from = addDays(today, -7); to = addDays(today, -1); break;
    case "last_30_days": from = addDays(today, -30); to = addDays(today, -1); break;
    case "month": from = `${today.slice(0, 8)}01`; to = today; break;
    case "custom": from = query.from; to = query.to; break;
    default: {
      const oldest = Math.max(...client.ads.map((a) => a.age_days));
      return { account_id: account.id, key: query.key, from: addDays(today, -oldest), to: today, comparison_from: null, comparison_to: null, timezone: account.timezone };
    }
  }
  const n = daysBetween(from, to) + 1;
  return { account_id: account.id, key: query.key, from: from, to: to, comparison_from: addDays(from, -n), comparison_to: addDays(from, -1), timezone: account.timezone };
}

// Figures --------------------------------------------------------------------------------------------------------

/** The row of an ad on a day, or null if there was no row that day (which is not the same as zero). */
export function rowOf(ad, date, today) {
  const back = daysBetween(date, today);
  if (back < 0 || back > ad.age_days) return null;
  if (ad.paused_days_ago !== null && back < ad.paused_days_ago) return null;
  const r = random(`${ad.id}:${date}`);
  const spend = ad.effective_status === "DISAPPROVED" ? r * 3 : (8 + r * 40) * ad.level;
  const impressions = Math.round(spend * (90 + random(`${ad.id}:${date}:i`) * 60));
  return {
    spend: Math.round(spend * 100) / 100,
    leads: Math.floor(random(`${ad.id}:${date}:l`) * 3 * ad.level),
    impressions: impressions,
    clicks: Math.round(impressions * (0.008 + random(`${ad.id}:${date}:c`) * 0.014)),
  };
}

const dec = (x, n = 2) => (x === null || x === undefined || !Number.isFinite(x) ? null : x.toFixed(n));

/** Add up the rows of some ads on some dates. null if there is no row. */
export function addUp(ads, from, to, today) {
  let days = 0;
  const s = { spend: 0, leads: 0, impressions: 0, clicks: 0 };
  for (const date of dates(from, to)) {
    let any = false;
    for (const a of ads) {
      const f = rowOf(a, date, today);
      if (!f) continue;
      any = true;
      for (const k of Object.keys(s)) s[k] += f[k];
    }
    if (any) days++;
  }
  return { days, s: days ? s : null };
}

export function metrics(s) {
  if (!s) return null;
  return {
    spend: dec(s.spend), leads: s.leads, cpl: s.leads ? dec(s.spend / s.leads) : null,
    impressions: s.impressions, clicks: s.clicks,
    ctr: s.impressions ? dec((s.clicks / s.impressions) * 100) : null,
    cpm: s.impressions ? dec((s.spend / s.impressions) * 1000) : null,
  };
}

const variation = (a, b) => (a === null || b === null || b === 0 ? null : dec(((a - b) / b) * 100));

/** A MetricGroup of oiksys-ads.v1 for some ads of an account in a period. */
export function group(client, ads, per, now = new Date()) {
  const today = todayIn(client.account.timezone, now);
  const current = addUp(ads, per.from, per.to, today);
  const prior = per.comparison_from ? addUp(ads, per.comparison_from, per.comparison_to, today) : null;
  const cur = metrics(current.s);
  const prev = prior ? metrics(prior.s) : null;
  const num = (m, k) => (m && m[k] !== null ? Number(m[k]) : null);
  return {
    currency: client.account.currency, definition_id: DEFINITION, data_origin: "synthetic",
    period: { from: per.from, to: per.to }, account_ids: [client.account.id],
    current: cur, previous: prev,
    change: {
      spend_percent: variation(num(cur, "spend"), num(prev, "spend")),
      leads_percent: variation(num(cur, "leads"), num(prev, "leads")),
      cpl_percent: variation(num(cur, "cpl"), num(prev, "cpl")),
    },
    coverage: { requested_days: per.from ? daysBetween(per.from, per.to) + 1 : 0, days_with_rows: current.days, failed_days: 0 },
  };
}

/** CRM results of a source in a window: invented counts, with the rule that null is not zero. */
export function sourceResults(source, from, to) {
  let leads = 0;
  for (const date of dates(from, to)) leads += Math.floor(random(`${source.source_id}:${date}`) * 4);
  const appointments = Math.round(leads * 0.3);
  const sales = Math.round(leads * 0.08);
  const provisional = random(`${source.source_id}:${from}:${to}`) < 0.4 && sales > 0 ? 1 : 0;
  const complete = source.complete;
  const nullReasons = {};
  if (!complete) for (const k of ["leads_total", "appointments_total", "sales_total"]) nullReasons[k] = ["incomplete_coverage"];
  else if (provisional) nullReasons.sales_total = ["provisional"];
  return {
    complete: complete,
    counts: {
      leads_observed: leads, appointments_observed: appointments, sales_observed: sales,
      appointments_provisional: 0, sales_provisional: provisional,
      appointments_provisional_unknown: 0, sales_provisional_unknown: 0,
      leads_total: complete ? leads : null, appointments_total: complete ? appointments : null,
      sales_total: complete && !provisional ? sales : null,
    },
    null_reasons: nullReasons,
  };
}
