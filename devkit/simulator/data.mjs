// The simulator's synthetic data. Everything is invented and comes from a seed: the same values for the same date, on
// any machine. No name, ID or figure comes from OikSys, Meta, a CRM or a real client.

const TZ = "Europe/Madrid";
const DEFINICION = "meta-leads-7d-click";

/** A number between 0 and 1, always the same for the same string (FNV-1a and mulberry32). */
export function azar(semilla) {
  let h = 0x811c9dc5;
  for (let i = 0; i < semilla.length; i++) h = Math.imul(h ^ semilla.charCodeAt(i), 0x01000193);
  let t = (h += 0x6d2b79f5);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const elige = (semilla, lista) => lista[Math.floor(azar(semilla) * lista.length)];

export const MARCAS = {
  "marca-a": "Marca A", "marca-b": "Marca B", "marca-c": "Marca C", "marca-d": "Marca D", "marca-e": "Marca E", "marca-f": "Marca F",
};
const ACTIVIDADES = { vn: "VN", vo: "VO", posventa: "Posventa" };
const MODELOS = ["Modelo A", "Modelo B", "Modelo C", "Furgoneta D", "SUV E"];
const OFERTAS = ["Oferta del mes", "Financiación", "Revisión", "Stock", "Evento"];

const CLIENTES_BASE = [
  { alias: "norte", nombre: "Concesionario Ejemplo Norte (sintético)", modo: "ads", marcas: ["marca-a", "marca-b"], cl: "01", fuentes: [{ completa: true }] },
  { alias: "sur", nombre: "Motor Ficticio Sur (sintético)", modo: "ads", marcas: ["marca-c"], cl: "02", fuentes: [{ completa: true }, { completa: false }] },
  { alias: "levante", nombre: "Automoción Demo Levante (sintético)", modo: "ads", marcas: ["marca-d", "marca-e"], cl: null, fuentes: [], empty_totals: true },
  { alias: "centro", nombre: "Garaje Prueba Centro (sintético)", modo: "shadow", marcas: ["marca-f"], cl: "04", fuentes: [] },
];

const uuid = (prefijo, n) => `00000000-0000-4000-8000-${prefijo}${String(n).padStart(12 - prefijo.length, "0")}`;

export const CLIENTES = CLIENTES_BASE.map((c, i) => {
  const cuenta = {
    id: uuid("acc", i + 1), provider: "meta", external_account_id: `9000000000${i + 1}`,
    name: `Cuenta ${c.nombre.split(" (")[0]}`, currency: "EUR", timezone: TZ,
  };
  const anuncios = Array.from({ length: 8 }, (_, j) => {
    const s = `${c.alias}:${j}`;
    const marca = elige(`${s}:marca`, c.marcas);
    const actividad = elige(`${s}:act`, Object.keys(ACTIVIDADES));
    const estado = j === 6 ? "PAUSED" : j === 7 ? "DISAPPROVED" : "ACTIVE";
    return {
      id: uuid("ad", (i + 1) * 100 + j), external_ad_id: `1202000000${i + 1}${String(j).padStart(2, "0")}`,
      name: `${ACTIVIDADES[actividad]} · ${elige(`${s}:modelo`, MODELOS)} · ${elige(`${s}:oferta`, OFERTAS)} (sintético)`,
      account_id: cuenta.id, campaign_id: `1201000000${i + 1}${j % 3}`, adset_id: `1203000000${i + 1}${j % 4}`,
      effective_status: estado, edad_dias: 20 + Math.floor(azar(`${s}:edad`) * 200),
      pausado_hace: estado === "PAUSED" ? 12 : null,
      marca, actividad, nivel: 0.4 + azar(`${s}:nivel`) * 1.2,
      veredicto: elige(`${s}:ver`, ["good", "good", "warn", "bad", "insufficient", "unknown"]),
    };
  });
  return {
    alias: c.alias, id: uuid("c", i + 1), oiksys_id: c.cl ? `cl_${"0".repeat(24)}${c.cl}` : null,
    name: c.nombre, mode: c.modo, cuenta, anuncios, empty_totals: c.empty_totals ?? false,
    fuentes: c.fuentes.map((f, k) => ({ ...f, source_id: uuid("f", (i + 1) * 10 + k), provider: "crm-sintetico" })),
    encargos: c.cl ? Array.from({ length: 6 }, (_, k) => ({
      id: uuid("e", (i + 1) * 10 + k), sequence_id: 100 + k,
      name: `Pieza sintética · ${elige(`${c.alias}:e${k}`, ["VN", "VO", "Posventa"])} · ${elige(`${c.alias}:m${k}`, OFERTAS)}`,
    })) : [],
  };
});

export const clientePorAlias = (alias) => CLIENTES.find((c) => c.alias === alias);

// Fechas ---------------------------------------------------------------------------------------------------------

export const hoyEn = (tz, ahora = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(ahora);
export const sumarDias = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const diasEntre = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const fechas = (desde, hasta) => (desde ? Array.from({ length: diasEntre(desde, hasta) + 1 }, (_, i) => sumarDias(desde, i)) : []);

export const PERIODOS = ["today", "yesterday", "last_7_days", "last_30_days", "month", "lifetime", "custom"];
export const MAX_DIAS_CUSTOM = 366;

/** The period of an account, as Anuncios resolves it (lecturas.resolve_period). */
export function periodo(cliente, consulta, ahora = new Date()) {
  const cuenta = cliente.cuenta;
  const hoy = hoyEn(cuenta.timezone, ahora);
  let desde, hasta;
  switch (consulta.key) {
    case "today": desde = hasta = hoy; break;
    case "yesterday": desde = hasta = sumarDias(hoy, -1); break;
    case "last_7_days": desde = sumarDias(hoy, -7); hasta = sumarDias(hoy, -1); break;
    case "last_30_days": desde = sumarDias(hoy, -30); hasta = sumarDias(hoy, -1); break;
    case "month": desde = `${hoy.slice(0, 8)}01`; hasta = hoy; break;
    case "custom": desde = consulta.from; hasta = consulta.to; break;
    default: {
      const primero = Math.max(...cliente.anuncios.map((a) => a.edad_dias));
      return { account_id: cuenta.id, key: consulta.key, from: sumarDias(hoy, -primero), to: hoy, comparison_from: null, comparison_to: null, timezone: cuenta.timezone };
    }
  }
  const n = diasEntre(desde, hasta) + 1;
  return { account_id: cuenta.id, key: consulta.key, from: desde, to: hasta, comparison_from: sumarDias(desde, -n), comparison_to: sumarDias(desde, -1), timezone: cuenta.timezone };
}

// Cifras ---------------------------------------------------------------------------------------------------------

/** The row of an ad on a day, or null if there was no row that day (which is not the same as zero). */
export function fila(anuncio, fecha, hoy) {
  const atras = diasEntre(fecha, hoy);
  if (atras < 0 || atras > anuncio.edad_dias) return null;
  if (anuncio.pausado_hace !== null && atras < anuncio.pausado_hace) return null;
  const r = azar(`${anuncio.id}:${fecha}`);
  const gasto = anuncio.effective_status === "DISAPPROVED" ? r * 3 : (8 + r * 40) * anuncio.nivel;
  const impresiones = Math.round(gasto * (90 + azar(`${anuncio.id}:${fecha}:i`) * 60));
  return {
    spend: Math.round(gasto * 100) / 100,
    leads: Math.floor(azar(`${anuncio.id}:${fecha}:l`) * 3 * anuncio.nivel),
    impressions: impresiones,
    clicks: Math.round(impresiones * (0.008 + azar(`${anuncio.id}:${fecha}:c`) * 0.014)),
  };
}

const dec = (x, n = 2) => (x === null || x === undefined || !Number.isFinite(x) ? null : x.toFixed(n));

/** Add up the rows of some ads on some dates. null if there is no row. */
export function sumar(anuncios, desde, hasta, hoy) {
  let dias = 0;
  const s = { spend: 0, leads: 0, impressions: 0, clicks: 0 };
  for (const fecha of fechas(desde, hasta)) {
    let alguna = false;
    for (const a of anuncios) {
      const f = fila(a, fecha, hoy);
      if (!f) continue;
      alguna = true;
      for (const k of Object.keys(s)) s[k] += f[k];
    }
    if (alguna) dias++;
  }
  return { dias, s: dias ? s : null };
}

export function metricas(s) {
  if (!s) return null;
  return {
    spend: dec(s.spend), leads: s.leads, cpl: s.leads ? dec(s.spend / s.leads) : null,
    impressions: s.impressions, clicks: s.clicks,
    ctr: s.impressions ? dec((s.clicks / s.impressions) * 100) : null,
    cpm: s.impressions ? dec((s.spend / s.impressions) * 1000) : null,
  };
}

const variacion = (a, b) => (a === null || b === null || b === 0 ? null : dec(((a - b) / b) * 100));

/** A MetricGroup of oiksys-ads.v1 for some ads of an account in a period. */
export function grupo(cliente, anuncios, per, ahora = new Date()) {
  const hoy = hoyEn(cliente.cuenta.timezone, ahora);
  const actual = sumar(anuncios, per.from, per.to, hoy);
  const previo = per.comparison_from ? sumar(anuncios, per.comparison_from, per.comparison_to, hoy) : null;
  const cur = metricas(actual.s);
  const prev = previo ? metricas(previo.s) : null;
  const num = (m, k) => (m && m[k] !== null ? Number(m[k]) : null);
  return {
    currency: cliente.cuenta.currency, definition_id: DEFINICION, data_origin: "synthetic",
    period: { from: per.from, to: per.to }, account_ids: [cliente.cuenta.id],
    current: cur, previous: prev,
    change: {
      spend_percent: variacion(num(cur, "spend"), num(prev, "spend")),
      leads_percent: variacion(num(cur, "leads"), num(prev, "leads")),
      cpl_percent: variacion(num(cur, "cpl"), num(prev, "cpl")),
    },
    coverage: { requested_days: per.from ? diasEntre(per.from, per.to) + 1 : 0, days_with_rows: actual.dias, failed_days: 0 },
  };
}

/** CRM results of a source in a window: invented counts, with the rule «null is not zero». */
export function resultadosFuente(fuente, desde, hasta) {
  let leads = 0;
  for (const fecha of fechas(desde, hasta)) leads += Math.floor(azar(`${fuente.source_id}:${fecha}`) * 4);
  const citas = Math.round(leads * 0.3);
  const ventas = Math.round(leads * 0.08);
  const provisional = azar(`${fuente.source_id}:${desde}:${hasta}`) < 0.4 && ventas > 0 ? 1 : 0;
  const completa = fuente.completa;
  const nullReasons = {};
  if (!completa) for (const k of ["leads_total", "appointments_total", "sales_total"]) nullReasons[k] = ["incomplete_coverage"];
  else if (provisional) nullReasons.sales_total = ["provisional"];
  return {
    complete: completa,
    counts: {
      leads_observed: leads, appointments_observed: citas, sales_observed: ventas,
      appointments_provisional: 0, sales_provisional: provisional,
      appointments_provisional_unknown: 0, sales_provisional_unknown: 0,
      leads_total: completa ? leads : null, appointments_total: completa ? citas : null,
      sales_total: completa && !provisional ? ventas : null,
    },
    null_reasons: nullReasons,
  };
}
