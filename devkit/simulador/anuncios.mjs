// The Anuncios routes that are in the catalogue, in the shape of their contracts (oiksys-ads.v1 and
// oiksys-ads.encargos.v1) and with synthetic data. What is not in the catalogue answers 404, as if it did not exist.
import { CLIENTES, MAX_DIAS_CUSTOM, PERIODOS, grupo, hoyEn, periodo, resultadosFuente, sumarDias } from "./datos.mjs";

const CL = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export class ErrorApi extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const error = (status, code) => new ErrorApi(status, code);

/** Can the person do `accion` in `app` for the client? As in oiksys.permisos.v1: «*» or the list. */
export function puede(persona, app, accion, cliente) {
  const alcance = persona.permisos?.[app]?.[accion];
  return alcance === "*" || (Array.isArray(alcance) && cliente !== undefined && alcance.includes(cliente.alias));
}

/** Parameters of the request: an unknown or repeated one is a 400, as in Anuncios. */
function parametros(busqueda, permitidos) {
  const out = {};
  for (const [k, v] of busqueda) {
    if (!permitidos.includes(k) || k in out) throw error(400, "invalid_filter");
    out[k] = v;
  }
  return out;
}

function consultaDePeriodo(p) {
  const key = p.period ?? "last_30_days";
  if (!PERIODOS.includes(key)) throw error(400, "invalid_filter");
  const conRango = "from" in p || "to" in p;
  if (key !== "custom") {
    if (conRango) throw error(400, "invalid_filter");
    return { key };
  }
  if (!FECHA.test(p.from ?? "") || !FECHA.test(p.to ?? "") || Number.isNaN(Date.parse(p.from)) || Number.isNaN(Date.parse(p.to)))
    throw error(400, "invalid_filter");
  if (p.from > p.to || sumarDias(p.from, MAX_DIAS_CUSTOM) <= p.to) throw error(400, "invalid_filter");
  return { key, from: p.from, to: p.to };
}

const visibles = (persona) => CLIENTES.filter((c) => persona.clientes.includes(c.alias));

function clienteVisible(persona, idORuta, { conMuro = true } = {}) {
  const c = visibles(persona).find((x) => x.id === idORuta || (x.oiksys_id && x.oiksys_id === idORuta));
  if (!c) throw error(404, "not_found");
  if (conMuro && c.mode !== "ads") throw error(404, "not_found"); // it is listed, but its reads give 404
  return c;
}

const clienteWire = (c) => ({
  id: c.id, oiksys_id: c.oiksys_id, name: c.name, level: "read", wall_enabled: c.mode === "ads", mode: c.mode,
  accounts: [c.cuenta],
});

// Capacidades ----------------------------------------------------------------------------------------------------

function clientesListar({ persona, busqueda }) {
  parametros(busqueda, []);
  const clients = visibles(persona).map(clienteWire).sort((a, b) => a.name.localeCompare(b.name, "es"));
  return { schema: "oiksys-ads.clients.v1", clients };
}

function anunciosTotales({ persona, busqueda, args, ahora }) {
  const p = parametros(busqueda, ["period", "from", "to"]);
  const c = clienteVisible(persona, args[0]);
  const per = periodo(c, consultaDePeriodo(p), ahora);
  return { schema: "oiksys-ads.totals.v1", client_id: c.id, periods: [per], groups: c.empty_totals ? [] : [grupo(c, c.anuncios, per, ahora)] };
}

function anuncioWire(c, a, g, cohorte, ahora) {
  const hoy = hoyEn(c.cuenta.timezone, ahora);
  const sinLectura = a.veredicto === "unknown";
  return {
    id: a.id, external_ad_id: a.external_ad_id, name: a.name, account_id: a.account_id,
    campaign_id: a.campaign_id, adset_id: a.adset_id, effective_status: a.effective_status,
    created_time: `${sumarDias(hoy, -a.edad_dias)}T10:00:00Z`, cohort: cohorte,
    creative: { format: "single", image_count: 1, images: [] },
    business_line: {
      status: "recognized", key: `${a.marca}:${a.actividad}`,
      brand: { key: a.marca, name: a.marca[0].toUpperCase() + a.marca.slice(1) },
      activity: { key: a.actividad, name: a.actividad === "posventa" ? "Posventa" : a.actividad.toUpperCase() },
    },
    thumbnail: null,
    metrics: [g],
    verdict: {
      class: a.veredicto, source: sinLectura ? "none" : "jev",
      confidence: sinLectura ? null : (0.5 + (a.nivel % 0.4)).toFixed(2),
      uncertain: false, doubt_threshold: "0.55", missing_reason: sinLectura ? "no_run" : null, probabilities: null,
    },
    advice: [], comment_count: 0, link: { state: "unavailable", work_item_id: null, revision: null }, inventory_state: "seen",
  };
}

function cohorteDe(a, g) {
  if (a.effective_status === "DISAPPROVED") return "rejected";
  const m = g.current;
  return m && (Number(m.spend) > 0 || m.leads > 0) ? "delivering" : "not_delivering";
}

const ORDEN = {
  spend: (x) => (x.g.current ? -Number(x.g.current.spend) : Infinity),
  leads: (x) => (x.g.current ? -x.g.current.leads : Infinity),
  cpl: (x) => (x.g.current?.cpl != null ? Number(x.g.current.cpl) : Infinity),
};

function anunciosMuro({ persona, busqueda, args, ahora }) {
  const p = parametros(busqueda, ["period", "from", "to", "cohort", "order", "limit", "cursor"]);
  const c = clienteVisible(persona, args[0]);
  const per = periodo(c, consultaDePeriodo(p), ahora);
  const cohorte = p.cohort ?? "delivering";
  const orden = p.order ?? "spend";
  if (!["delivering", "not_delivering", "rejected"].includes(cohorte) || !["spend", "name", "leads", "cpl"].includes(orden))
    throw error(400, "invalid_filter");
  const limite = p.limit === undefined ? 30 : Number(p.limit);
  if (!Number.isInteger(limite) || limite < 1 || limite > 100 || (p.limit !== undefined && !/^\d+$/.test(p.limit)))
    throw error(400, "invalid_filter");

  const todos = c.anuncios.map((a) => {
    const g = grupo(c, [a], per, ahora);
    return { a, g, cohorte: cohorteDe(a, g) };
  });
  const filtrados = todos.filter((x) => x.cohorte === cohorte);
  const clave = orden === "name" ? null : ORDEN[orden];
  filtrados.sort((x, y) => (clave ? clave(x) - clave(y) : x.a.name.localeCompare(y.a.name, "es")) || x.a.id.localeCompare(y.a.id));

  const huella = JSON.stringify([p.period ?? "", p.from ?? "", p.to ?? "", cohorte, orden]);
  let desde = 0;
  if (p.cursor !== undefined) {
    let cur;
    try {
      cur = JSON.parse(Buffer.from(p.cursor, "base64url").toString("utf8"));
    } catch {
      throw error(400, "invalid_cursor");
    }
    if (!Number.isInteger(cur?.o) || cur.o < 0 || typeof cur.h !== "string") throw error(400, "invalid_cursor");
    if (cur.h !== huella) throw error(409, "stale_cursor");
    desde = cur.o;
  }
  const pagina = filtrados.slice(desde, desde + limite);
  const siguiente = desde + limite < filtrados.length ? Buffer.from(JSON.stringify({ o: desde + limite, h: huella })).toString("base64url") : null;

  const porVeredicto = { good: 0, warn: 0, bad: 0, insufficient: 0, unknown: 0 };
  for (const x of filtrados) porVeredicto[x.a.veredicto]++;
  const cuentaCohortes = { delivering: 0, not_delivering: 0, rejected: 0 };
  for (const x of todos) cuentaCohortes[x.cohorte]++;
  return {
    schema: "oiksys-ads.ads.v1", client_id: c.id, oiksys_id: c.oiksys_id, can_link: false,
    periods: [per], accounts: [c.cuenta], filters: { period: per.key, cohort: cohorte, order: orden },
    count: filtrados.length, next_cursor: siguiente, cohort_counts: cuentaCohortes,
    kpis: { ads: filtrados.length, by_verdict: porVeredicto },
    totals: [grupo(c, filtrados.map((x) => x.a), per, ahora)],
    facets: { verdicts: Object.entries(porVeredicto).filter(([, n]) => n).map(([value, count]) => ({ value, count })) },
    results: pagina.map((x) => anuncioWire(c, x.a, x.g, x.cohorte, ahora)),
  };
}

function coste(gasto, total) {
  if (gasto === null) return { value: null, reason: "gasto_incompleto" };
  if (total === null) return { value: null, reason: "no_acreditado" };
  if (total === 0) return { value: null, reason: "sin_resultados" };
  return { value: (gasto / total).toFixed(2), reason: null };
}

function crmResultados({ persona, busqueda, args, ahora, fallo }) {
  const p = parametros(busqueda, ["period", "from", "to"]);
  const c = clienteVisible(persona, args[0]);
  const per = periodo(c, consultaDePeriodo(p), ahora);
  if (fallo === "crm") throw error(503, "unavailable");
  const base = { schema: "oiksys-ads.crm.v1", client_id: c.id, from: per.from, to: per.to };
  const actual = grupo(c, c.anuncios, per, ahora).current;
  const gasto = actual ? Number(actual.spend) : null;
  const spend = { currency: c.cuenta.currency, amount: actual ? actual.spend : null, reason: actual ? null : "gasto_incompleto" };
  if (!c.oiksys_id) return { ...base, status: "unlinked", spend, sources: [] };
  if (c.fuentes.length === 0) return { ...base, status: "not_in_crm", spend, sources: [] };
  const sources = c.fuentes.map((f) => {
    const r = resultadosFuente(f, per.from, per.to);
    return {
      source_id: f.source_id, provider: f.provider, timezone_name: c.cuenta.timezone,
      observed_at: `${hoyEn(c.cuenta.timezone, ahora)}T06:00:00+00:00`, mapping_version: "sintetico.1",
      capture_origin: "crmnav", ...r,
      cost: {
        lead: coste(gasto, r.counts.leads_total),
        appointment: coste(gasto, r.counts.appointments_total),
        sale: coste(gasto, r.counts.sales_total),
      },
    };
  });
  return { ...base, status: "ok", spend, sources };
}

function planeEncargos({ persona, busqueda, args }) {
  parametros(busqueda, []);
  if (!CL.test(args[0])) throw error(404, "not_found");
  const c = visibles(persona).find((x) => x.oiksys_id === args[0] && ["ads", "shadow"].includes(x.mode));
  if (!c) throw error(404, "not_found");
  if (!puede(persona, "anuncios", "leer", c) || !puede(persona, "plane", "leer", c)) throw error(403, "forbidden");
  return {
    schema_version: "oiksys-ads.encargos.v1", client_id: c.oiksys_id,
    results: c.encargos.map(({ id, name, sequence_id }) => ({ id, name, sequence_id })),
  };
}

function planeEncargo(contexto) {
  const { args } = contexto;
  const lista = planeEncargos(contexto);
  const encargo = lista.results.find((item) => item.id === args[1]);
  if (!encargo) throw error(404, "not_found");
  return { schema_version: "oiksys-ads.encargo.v1", client_id: lista.client_id,
    work_item: { ...encargo, state: null }, ads: [], has_more: false };
}

/** What the pretend Anuncios serves, by capability id. */
export const MANEJADORES = {
  "clientes.listar": clientesListar,
  "anuncios.totales": anunciosTotales,
  "anuncios.muro": anunciosMuro,
  "crm.resultados": crmResultados,
  "plane.encargos": planeEncargos,
  "plane.encargo": planeEncargo,

};
