// The campaigns of the example company, in the shape Plane gives them (nexo-planificador.v1): four months around today,
// so whoever opens it on any day finds a month half done, the one before beside it and the next one hardly begun. The
// client without a cycle has none this month on purpose. `due_date` and `assignees` are not in today's read of Plane:
// the page says so where it shows them (docs/contracts/oiksys-frame-v1.md, «Plan»).
import { shiftMonth as shift } from "../../public/planner-model.js";
import { workday } from "../calendar.mjs";

const DAY_MS = 86400_000, DEFINITION = "00000000-0000-4000-8000-0000000000d1";
// One calendar for all: each one made holds memory that JavaScript does not count, and the figures ask for thousands of days.
const MADRID = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" });
export const dayOf = (date) => MADRID.format(date);
const plus = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
const lastDay = (month) => plus(shift(month, 1) + "-01", -1);

// Each campaign: the month it is in, counted from this one, and its client in the order of the directory. `from` is the
// one of the month before that it goes on from; `due` and `until`, days from today; without `until`, the end of its month.
// `product`, the brand and the model of its offer, when it has a card. `result`, what it takes of the spend and of the leads its client had that month, against the others with one.
// Plan and the running ads in Resultados refer to this same expired offer. What is being made this month is also in Piezas
// (pieces-data.mjs), with the same person and the same day.
export const expiredDays = 4;
const LIVE = { group: "completed", phase: null };
const CAMPAIGNS = [
  // Two months ago
  { n: 101, at: -2, client: 0, product: ["Surna", "Albor"], name: "Habitación Albor", ...LIVE, ads: [3, 0], result: [961.2, 58] },
  { n: 102, at: -2, client: 0, product: ["Surna", "Mirador"], name: "Suite Mirador", ...LIVE, ads: [2, 0], result: [744.5, 39] },
  { n: 103, at: -2, client: 1, product: ["Nortelia", "Cendal"], name: "Gafas de sol Cendal", ...LIVE, ads: [2, 0], result: [612.8, 31] },
  { n: 104, at: -2, client: 2, product: ["Calamiga", "Desayunos"], name: "Desayunos de equipo", ...LIVE, ads: [2, 0], result: [518.3, 36] },
  // The month before
  { n: 111, at: -1, client: 0, product: ["Surna", "Albor"], name: "Habitación Albor", from: 101, order: "clone", ...LIVE, ads: [3, 0], result: [1042.6, 71] },
  { n: 112, at: -1, client: 0, product: ["Surna", "Mirador"], name: "Suite Mirador", from: 102, order: "clone", ...LIVE, ads: [2, 0], result: [812.3, 41] },
  { n: 113, at: -1, client: 0, product: ["Surna", "Dunas"], name: "Carrusel Dunas de otoño", order: "new_campaign", ...LIVE, ads: [2, 0], result: [402, 17] },
  { n: 114, at: -1, client: 0, name: "Domingo con salida tardía", order: "modify_price", ...LIVE, ads: [2, 0], until: 37, result: [388.4, 24] },
  { n: 115, at: -1, client: 1, product: ["Nortelia", "Cendal"], name: "Gafas de sol Cendal", from: 103, order: "modify_price", ...LIVE, ads: [2, 0], result: [655.9, 37] },
  { n: 116, at: -1, client: 1, product: ["Nortelia", "Nacarí"], name: "Gafas progresivas Nacarí", order: "new_campaign", ...LIVE, ads: [1, 0], result: [265.9, 5] },
  { n: 117, at: -1, client: 1, name: "Monturas infantiles", ...LIVE, ads: [2, 0], result: [301.7, 19] },
  { n: 118, at: -1, client: 2, product: ["Calamiga", "Desayunos"], name: "Desayunos de equipo", from: 104, order: "clone", ...LIVE, ads: [2, 2], until: 12, result: [671.3, 44] },
  { n: 119, at: -1, client: 2, name: "Jornadas de puertas abiertas", order: "new_campaign", ...LIVE, ads: [1, 1], until: 12, legal: "descuadre", result: [109.3, 4] },
  // This month
  { n: 121, at: 0, client: 0, name: "Vídeo de la terraza al amanecer", video: true, until: 21, order: "new_campaign", phase: "producing", due: -3, who: ["marta"], ads: [0, 0] },
  { n: 122, at: 0, client: 0, product: ["Surna", "Salina"], name: "Escapada Salina 239 €", until: 37, order: "new_campaign", phase: "final_review", due: 3, who: ["marta"], ads: [0, 0] },
  { n: 123, at: 0, client: 0, product: ["Surna", "Dunas"], name: "Carrusel Dunas de invierno", until: 37, legal: "faltan_datos", doubts: 2, from: 113, order: "clone", phase: "producing", due: 5, who: ["luis"], ads: [0, 0] },
  { n: 124, at: 0, client: 0, product: ["Surna", "Albor"], name: "Habitación Albor", until: -expiredDays, from: 111, order: "clone", ...LIVE, ads: [3, 3], due: -20, result: [782.4, 45] },
  { n: 125, at: 0, client: 0, product: ["Surna", "Mirador"], name: "Suite Mirador", until: 21, from: 112, order: "modify_price", ...LIVE, ads: [2, 2], due: -21, result: [640.2, 53] },
  { n: 126, at: 0, client: 1, name: "Cita para una revisión visual", until: 37, order: "new_campaign", phase: "production", due: 4, who: ["marta"], ads: [0, 0] },
  { n: 127, at: 0, client: 1, name: "Cuidado de las lentillas", missing: true, due: 14, group: "unstarted", phase: "needs_information", who: [], ads: [0, 0] },
  { n: 128, at: 0, client: 1, name: "Monturas infantiles con estuche", until: null, order: "new_campaign", phase: "ready_for_design", due: null, who: ["luis"], ads: [0, 0] },
  { n: 129, at: 0, client: 1, product: ["Nortelia", "Cendal"], name: "Gafas de sol Cendal", until: 21, from: 115, order: "clone", ...LIVE, ads: [2, 2], due: -22, result: [520, 29] },
  { n: 130, at: 0, client: 1, name: "Monturas infantiles", until: 21, from: 117, order: "clone", ...LIVE, ads: [2, 0], due: -18, result: [146.6, 11] },
  // The next one
  { n: 141, at: 1, client: 0, product: ["Surna", "Mirador"], name: "Suite Mirador", from: 125, order: "clone", phase: "briefing", due: 14, who: ["marta"], ads: [0, 0] },
  { n: 142, at: 1, client: 0, name: "Bonos de spa para dos", missing: true, group: "backlog", phase: null, called: "Por concretar", due: null, who: [], ads: [0, 0] },
  { n: 143, at: 1, client: 2, product: ["Calamiga", "Desayunos"], name: "Desayunos de equipo", until: null, order: "modify_price", phase: "briefing", due: 17, who: ["luis"], ads: [0, 0] },
];
const idOf = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/**
 * The answer of GET /api/sections/planner. ?planificador=ok|vacio|muchos|403|404|grande|503.
 * `spent`: the spend and leads of a client between two days, so that the campaigns of a month add up to what Resultados says.
 * @param {{ query: URLSearchParams, mode: string, projects: { id: string, name: string, identifier: string }[], visible: { id: string, name: string, plane_project_id: string | null }[], names?: Record<string, string>, ids?: Record<string, string>, now?: Date, spent?: (client: number, from: string, to: string) => { spend: number, leads: number } }} o
 *   projects: those of the example, in the order of the directory; visible: the clients of whoever asks.
 * @returns {[number, object]}
 */
export function planAnswer({ query, mode, projects, visible, names = {}, ids = {}, now = new Date(), spent }) {
  const failure = { 403: [403, "forbidden"], 404: [404, "not_found"], grande: [409, "read_limit"], 503: [503, "request_failed"] }[mode];
  if (failure) return [failure[0], { error: { code: failure[1] } }];
  const today = dayOf(now), present = today.slice(0, 7), month = query.get("month") ?? present, only = query.get("project_id");
  if (!/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month)) return [400, { error: { code: "invalid_month" } }];
  const previous = shift(month, -1);
  const clients = projects.map((project, i) => ({ i, project, client: visible.find((client) => client.plane_project_id === project.id) })).filter(({ project, client }) => client && (!only || project.id === only));
  const of = (one) => clients.find(({ i }) => i === one.client), reference = (one) => one && { id: idOf(one.n), key: `${projects[one.client].identifier}-${one.n}`, href: `/demo/browse/${projects[one.client].identifier}-${one.n}/` };
  // Shared out one after the other: the last one takes what is left, and nothing is lost in the rounding.
  const shared = new Map();
  const resultOf = (one) => {
    if (!one.result || !spent) return one.result;
    const own = shift(present, one.at), key = `${one.client} ${one.at}`, end = lastDay(own);
    if (!shared.has(key)) {
      const all = spent(one.client, own + "-01", end < today ? end : today), rest = CAMPAIGNS.filter((other) => other.client === one.client && other.at === one.at && other.result);
      const cut = (total, i, digits) => { const whole = rest.reduce((sum, other) => sum + other.result[i], 0); let sum = 0, before = 0; return rest.map((other) => { sum += other.result[i]; const until = Math.round(total * sum / whole * digits) / digits, part = until - before; before = until; return part; }); };
      const spend = cut(all.spend, 0, 100), leads = cut(all.leads, 1, 1);
      shared.set(key, new Map(rest.map((other, i) => [other.n, [spend[i], leads[i]]])));
    }
    return shared.get(key).get(one.n);
  };
  const row = (one) => {
    const { project, client } = of(one), own = shift(present, one.at), result = resultOf(one), until = one.until === undefined ? lastDay(own) : one.until === null ? null : plus(today, one.until);
    return { work_item: { ...reference(one), name: one.name }, project_id: project.id, client: { id: client.id, name: client.name }, state: { name: one.called ?? one.phase ?? "", group: one.group ?? "started" }, phase: one.phase ?? null,
      piece_type: one.video ? "video" : null, order_type: one.order ?? null, vn_vo: null,
      vehicle: one.product ? { brand: one.product[0], model: one.product[1], trim: null } : null,
      offer: !one.missing ? { state: "available", offer_type: null, revision: 1, monthly_payment: null, down_payment: null, doubt_fields: one.doubts ?? 0,
        valid_until: until, expired: until === null ? null : until < today, legal_status: one.legal ?? "generado" } : { state: "missing" },
      origin: reference(CAMPAIGNS.find((other) => other.n === one.from)) ?? null, continued: reference(CAMPAIGNS.find((other) => other.from === one.n)) ?? null,
      ads: { linked: one.ads[0], active: one.ads[1] },
      results: result ? [{ currency: "EUR", definition_id: DEFINITION, data_origin: "synthetic", spend: result[0].toFixed(2), leads: result[1], cpl: result[1] ? (result[0] / result[1]).toFixed(2) : null }] : [],
      ...("due" in one && { due_date: one.due == null ? null : workday(today, one.due) }),
      ...(one.who && { assignees: one.who.map((key) => ({ id: ids[key] ?? key, display_name: names[ids[key]] ?? key })) }) };
  };
  const rows = (which) => (mode === "vacio" ? [] : CAMPAIGNS.filter((one) => shift(present, one.at) === which && of(one)).map(row));
  // «muchos»: the month of an agency with a dozen campaigns for each one there is here.
  const many = (list) => (mode !== "muchos" ? list : list.flatMap((one) => Array.from({ length: 12 }, (_, i) => (i ? { ...one, work_item: { ...one.work_item, id: `${one.work_item.id.slice(0, -5)}${i + 10}${one.work_item.id.slice(-3)}`, name: `${one.work_item.name} · ${i + 1}` }, origin: null, continued: null } : one))));
  // The third client has its cycles of the other months, and nobody has opened the one of this month.
  const cycle = (which, i) => (i === 2 && which === present ? { state: "missing" } : { state: "available", name: which });
  return [200, { schema_version: "nexo-planificador.v1", generated_at: now.toISOString(), today, month, previous_month: previous,
    periods: { current: month > present ? null : { from: `${month}-01`, to: month === present ? today : lastDay(month) }, previous: previous > present ? null : { from: `${previous}-01`, to: previous === present ? today : lastDay(previous) } },
    projects: clients.map(({ i, project, client }) => ({ project: { id: project.id, identifier: project.identifier, name: client.name }, cycles: { current: cycle(month, i), previous: cycle(previous, i) }, analysis: "available" })),
    current: many(rows(month)), previous: many(rows(previous)), decision: { state: "unavailable" }, next_cursor: { current: null, previous: null } }];
}
