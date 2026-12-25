// The campaigns of the example company, in the shape Plane gives them (nexo-planificador.v1): four months around today,
// so whoever opens it on any day finds a month half done, the one before beside it and the next one hardly begun. The
// client without a cycle has none this month on purpose. `due_date` and `assignees` are not in today's read of Plane:
// the page says so where it shows them (docs/contracts/oiksys-frame-v1.md, «Plan»).
const DAY_MS = 86400_000, DEFINITION = "00000000-0000-4000-8000-0000000000d1";
const dayOf = (date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(date);
const plus = (day, n) => new Date(Date.parse(day + "T12:00:00Z") + n * DAY_MS).toISOString().slice(0, 10);
const shift = (month, n) => { const [year, number] = month.split("-").map(Number), at = year * 12 + number - 1 + n; return `${Math.floor(at / 12)}-${String(at % 12 + 1).padStart(2, "0")}`; };
const lastDay = (month) => plus(shift(month, 1) + "-01", -1);

// Each campaign: the month it is in, counted from this one, and its client in the order of the directory. `from` is the
// one of the month before that it goes on from; `due` and `until`, days from today; without `until`, the end of its month.
const LIVE = { group: "completed", phase: null }, V = (brand, model, trim = null) => ({ brand, model, trim });
const CAMPAIGNS = [
  // Two months ago
  { n: 101, at: -2, client: 0, name: "VN Nébula Nova 209 €", kind: "vn", car: V("Nébula", "Nova"), pay: 209, ...LIVE, ads: [3, 0], result: [961.2, 58] },
  { n: 102, at: -2, client: 0, name: "VN Brumela Lumen Sport 269 €", kind: "vn", car: V("Brumela", "Lumen", "Sport"), pay: 269, ...LIVE, ads: [2, 0], result: [744.5, 39] },
  { n: 103, at: -2, client: 1, name: "VN Aldora Faro Híbrido 229 €", kind: "vn", car: V("Aldora", "Faro", "Híbrido"), pay: 229, ...LIVE, ads: [2, 0], result: [612.8, 31] },
  { n: 104, at: -2, client: 2, name: "Renting Brumela Lumen 199 €", kind: "vn", car: V("Brumela", "Lumen"), pay: 199, ...LIVE, ads: [2, 0], result: [518.3, 36] },
  // The month before
  { n: 111, at: -1, client: 0, name: "VN Nébula Nova 199 €", kind: "vn", car: V("Nébula", "Nova"), pay: 199, from: 101, order: "clone", ...LIVE, ads: [3, 0], result: [1042.6, 71] },
  { n: 112, at: -1, client: 0, name: "VN Brumela Lumen Sport 259 €", kind: "vn", car: V("Brumela", "Lumen", "Sport"), pay: 259, from: 102, order: "clone", ...LIVE, ads: [2, 0], result: [812.3, 41] },
  { n: 113, at: -1, client: 0, name: "VN Nébula Nova de otoño 209 €", kind: "vn", car: V("Nébula", "Nova"), pay: 209, order: "new_campaign", ...LIVE, ads: [2, 0], result: [402, 17] },
  { n: 114, at: -1, client: 0, name: "VO Kilómetro cero", kind: "vo", car: V("Brumela", "Arce"), pay: 179, order: "modify_price", ...LIVE, ads: [2, 1], result: [388.4, 24] },
  { n: 115, at: -1, client: 1, name: "VN Aldora Faro Híbrido 219 €", kind: "vn", car: V("Aldora", "Faro", "Híbrido"), pay: 219, from: 103, order: "modify_price", ...LIVE, ads: [2, 0], result: [655.9, 37] },
  { n: 116, at: -1, client: 1, name: "VN Aldora Risco Style 299 €", kind: "vn", car: V("Aldora", "Risco", "Style"), pay: 299, order: "new_campaign", ...LIVE, ads: [1, 0], result: [265.9, 5] },
  { n: 117, at: -1, client: 1, name: "VO Ocasión con garantía", kind: "vo", car: V("Aldora", "Lumbre"), pay: 169, ...LIVE, ads: [2, 0], result: [301.7, 19] },
  { n: 118, at: -1, client: 2, name: "Renting Brumela Lumen 189 €", kind: "vn", car: V("Brumela", "Lumen"), pay: 189, from: 104, order: "clone", ...LIVE, ads: [2, 2], until: 12, result: [566.1, 44] },
  { n: 119, at: -1, client: 2, name: "VN Brumela Cumbre 389 €", kind: "vn", car: V("Brumela", "Cumbre"), pay: 389, order: "new_campaign", ...LIVE, ads: [1, 1], until: 12, legal: "descuadre", result: [214.5, 4] },
  // This month
  { n: 121, at: 0, client: 0, name: "Vídeo de entrega inmediata", kind: "vn", video: true, car: V("Nébula", "Brisa"), until: 21, order: "new_campaign", phase: "producing", due: -3, who: ["marta"], ads: [0, 0] },
  { n: 122, at: 0, client: 0, name: "VN Nébula Brisa Line 239 €", kind: "vn", car: V("Nébula", "Brisa", "Line"), pay: 239, down: 0, until: 37, order: "new_campaign", phase: "final_review", due: 3, who: ["marta"], ads: [0, 0] },
  { n: 123, at: 0, client: 0, name: "VN Nébula Nova de invierno 219 €", kind: "vn", car: V("Nébula", "Nova"), pay: 219, until: 37, legal: "faltan_datos", doubts: 2, from: 113, order: "clone", phase: "producing", due: 5, who: ["luis"], ads: [0, 0] },
  { n: 124, at: 0, client: 0, name: "VN Nébula Nova 199 €", kind: "vn", car: V("Nébula", "Nova"), pay: 199, until: -4, from: 111, order: "clone", ...LIVE, ads: [3, 3], due: -20, result: [734.2, 46] },
  { n: 125, at: 0, client: 0, name: "VN Brumela Lumen Sport 249 €", kind: "vn", car: V("Brumela", "Lumen", "Sport"), pay: 249, until: 21, from: 112, order: "modify_price", ...LIVE, ads: [2, 2], due: -21, result: [688.4, 52] },
  { n: 126, at: 0, client: 1, name: "VN Aldora Risco Style 289 €", kind: "vn", car: V("Aldora", "Risco", "Style"), pay: 289, until: 37, order: "modify_elements", phase: "production", due: 4, who: ["luis"], ads: [0, 0] },
  { n: 127, at: 0, client: 1, name: "Revisión de invierno en el taller", due: 11, group: "unstarted", phase: null, who: [], ads: [0, 0] },
  { n: 128, at: 0, client: 1, name: "VO Seminuevos certificados", kind: "vo", car: V("Aldora", "Lumbre"), pay: 189, until: null, order: "new_campaign", phase: "ready_for_design", due: null, who: [], ads: [0, 0] },
  { n: 129, at: 0, client: 1, name: "VN Aldora Faro Híbrido 219 €", kind: "vn", car: V("Aldora", "Faro", "Híbrido"), pay: 219, until: 21, from: 115, order: "clone", ...LIVE, ads: [2, 2], due: -22, result: [521.7, 33] },
  { n: 130, at: 0, client: 1, name: "VO Ocasión con garantía", kind: "vo", car: V("Aldora", "Lumbre"), pay: 169, until: 21, from: 117, order: "clone", ...LIVE, ads: [2, 0], due: -18, result: [144.9, 7] },
  // The next one
  { n: 141, at: 1, client: 0, name: "VN Brumela Lumen Sport 249 €", kind: "vn", car: V("Brumela", "Lumen", "Sport"), pay: 249, from: 125, order: "clone", phase: "briefing", due: 14, who: ["marta"], ads: [0, 0] },
  { n: 142, at: 1, client: 0, name: "Rebajas de recambios", group: "backlog", phase: null, due: null, who: [], ads: [0, 0] },
  { n: 143, at: 1, client: 2, name: "Renting Brumela Lumen 195 €", kind: "vn", car: V("Brumela", "Lumen"), pay: 195, until: null, order: "modify_price", phase: "briefing", due: 17, who: ["luis"], ads: [0, 0] },
];
const KEYS = ["SUR", "NOR", "MOT"], idOf = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, linkOf = (one) => `/demo/browse/${KEYS[one.client]}-${one.n}/`;

/**
 * The answer of GET /api/sections/planner. ?planificador=ok|vacio|muchos|403|404|grande|503.
 * @param {{ query: URLSearchParams, mode: string, projects: { id: string, name: string }[], visible: { id: string, name: string, plane_project_id: string | null }[], names?: Record<string, string>, ids?: Record<string, string>, now?: Date }} o
 *   projects: those of the example, in the order of the directory; visible: the clients of whoever asks.
 * @returns {[number, object]}
 */
export function planAnswer({ query, mode, projects, visible, names = {}, ids = {}, now = new Date() }) {
  const failure = { 403: [403, "forbidden"], 404: [404, "not_found"], grande: [409, "read_limit"], 503: [503, "request_failed"] }[mode];
  if (failure) return [failure[0], { error: { code: failure[1] } }];
  const today = dayOf(now), present = today.slice(0, 7), month = query.get("month") ?? present, previous = shift(month, -1), only = query.get("project_id");
  const clients = projects.map((project, i) => ({ i, project, client: visible.find((client) => client.plane_project_id === project.id) })).filter(({ project, client }) => client && (!only || project.id === only));
  const of = (one) => clients.find(({ i }) => i === one.client), reference = (one) => one && { id: idOf(one.n), key: `${KEYS[one.client]}-${one.n}`, href: linkOf(one) };
  const row = (one) => {
    const { project, client } = of(one), own = shift(present, one.at), result = one.result, until = one.until === undefined ? lastDay(own) : one.until === null ? null : plus(today, one.until);
    return { work_item: { ...reference(one), name: one.name }, project_id: project.id, client: { id: client.id, name: client.name }, state: { name: one.phase ?? "", group: one.group ?? "started" }, phase: one.phase ?? null,
      piece_type: one.video ? "video" : one.kind ?? null, order_type: one.order ?? null, vn_vo: one.kind ?? null, vehicle: one.car ?? null,
      offer: one.car ? { state: "available", offer_type: one.kind, revision: 1, monthly_payment: one.pay ? one.pay.toFixed(2) : null, down_payment: one.down === undefined ? null : one.down.toFixed(2), doubt_fields: one.doubts ?? 0,
        valid_until: until, expired: until === null ? null : until < today, legal_status: one.legal ?? "generado" } : { state: "missing" },
      origin: reference(CAMPAIGNS.find((other) => other.n === one.from)) ?? null, continued: reference(CAMPAIGNS.find((other) => other.from === one.n)) ?? null,
      ads: { linked: one.ads[0], active: one.ads[1] },
      results: result ? [{ currency: "EUR", definition_id: DEFINITION, data_origin: "synthetic", spend: result[0].toFixed(2), leads: result[1], cpl: (result[0] / result[1]).toFixed(2) }] : [],
      due_date: one.due == null ? null : plus(today, one.due), assignees: (one.who ?? []).map((key) => ({ id: ids[key] ?? key, display_name: names[ids[key]] ?? key })) };
  };
  const rows = (which) => (mode === "vacio" ? [] : CAMPAIGNS.filter((one) => shift(present, one.at) === which && of(one)).map(row));
  // «muchos»: the month of an agency with a dozen campaigns for each one there is here.
  const many = (list) => (mode !== "muchos" ? list : list.flatMap((one) => Array.from({ length: 12 }, (_, i) => (i ? { ...one, work_item: { ...one.work_item, id: `${one.work_item.id.slice(0, -5)}${i + 10}${one.work_item.id.slice(-3)}`, name: `${one.work_item.name} · ${i + 1}` }, origin: null, continued: null } : one))));
  // The third client has its cycles of the other months, and nobody has opened the one of this month.
  const cycle = (which, i) => (i === 2 && which === present ? { state: "missing" } : { state: "available", name: which });
  return [200, { schema_version: "nexo-planificador.v1", generated_at: now.toISOString(), today, month, previous_month: previous,
    periods: { current: month > present ? null : { from: `${month}-01`, to: month === present ? today : lastDay(month) }, previous: { from: `${previous}-01`, to: lastDay(previous) } },
    projects: clients.map(({ i, project, client }) => ({ project: { id: project.id, identifier: KEYS[i], name: client.name }, cycles: { current: cycle(month, i), previous: cycle(previous, i) }, analysis: "available" })),
    current: many(rows(month)), previous: many(rows(previous)), decision: { state: "unavailable" }, next_cursor: { current: null, previous: null } }];
}
