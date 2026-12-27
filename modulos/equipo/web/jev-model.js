// Jev analysis (oiksys.jev-lectura.v1): what the tab paints, with no DOM. The switches are settings of the BFF
// (group «jev» of oiksys.config.v1); the spending and the limits, the last state left by the producer of the host.
import { phrase } from "./words.js?v=asset-cache-1411";
export const JEV_URL = "/api/admin/jev";
const NANO = 1e9;
// At or above this fraction, the budget is «casi agotado».
export const NEAR_LIMIT = 0.8;

export const BUDGET_LABEL = { mensual: "Mensual general", visual_mensual: "Lectura visual, este mes", visual_diario: "Lectura visual, hoy" };
export const EXPERIMENT_LABEL = { fotogramas: "Fotogramas de los vídeos" };
const SOURCE = { bff: "el panel", ultimo_bueno: "la última respuesta guardada del panel", config_json: "el config.json del host" };
// «Ajustes leídos del panel»: with the preposition already contracted.
const FROM_SOURCE = { bff: "del panel", ultimo_bueno: "de la última respuesta guardada del panel", config_json: "del config.json del host" };

const usdFormat = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = nanoUsd => usdFormat.format(nanoUsd / NANO) + " USD";
const yesNo = value => value ? "sí" : "no";

// The answer of /api/admin/jev, or null if it does not have the expected shape.
export function parseJev(body) {
  if (body?.schema_version !== "oiksys.jev-lectura.v1" || typeof body.reciente !== "boolean") return null;
  const state = body.reciente && body.estado && typeof body.estado === "object" ? body.estado : null;
  return { recent: Boolean(state), generatedAt: typeof body.generado_en === "string" ? body.generado_en : null,
    maxAgeHours: Number.isInteger(body.frescura_horas) ? body.frescura_horas : 26, state };
}

function budgetRow(label, spent, limit, cap, period) {
  const ratio = limit > 0 ? spent / limit : spent > 0 ? Infinity : 0;
  const level = limit === 0 ? "cero" : spent >= limit ? "agotado" : ratio >= NEAR_LIMIT ? "casi" : "ok";
  return { label, spent, limit, cap, period, remaining: Math.max(0, limit - spent), ratio: Math.min(1, ratio), level };
}

// Budgets and experiments, in the order of the contract; an unknown id does not show.
export function jevRows(state) {
  const budgets = (state?.presupuestos ?? []).filter(p => BUDGET_LABEL[p?.id])
    .map(p => ({ id: p.id, ...budgetRow(BUDGET_LABEL[p.id], p.gastado_nano, p.limite_nano, p.techo_nano, p.id === "visual_diario" ? "día" : "mes") }))
    .sort((a, b) => Object.keys(BUDGET_LABEL).indexOf(a.id) - Object.keys(BUDGET_LABEL).indexOf(b.id));
  const experiments = (state?.experimentos ?? []).filter(e => EXPERIMENT_LABEL[e?.id])
    .map(e => ({ id: e.id, ...budgetRow(EXPERIMENT_LABEL[e.id], e.gastado_nano, e.techo_nano, e.techo_nano, "total") }));
  return { budgets, experiments };
}

// Notices in order of severity. Compare the last run with the current panel switches.
export function jevNotices(state, currentSettings = null) {
  if (!state) return [];
  const out = [], { budgets, experiments } = jevRows(state), r = state.resultado;
  if (r?.estado === "budget_exhausted")
    out.push({ level: "bad", text: phrase`La última lectura salió sin presupuesto en ${r.agotadas} de ${r.clientes} clientes (budget_exhausted).` });
  for (const row of [...budgets, ...experiments]) {
    if (row.level === "agotado") out.push({ level: "bad", text: `«${row.label}» está agotado: ${usd(row.spent)} de ${usd(row.limit)}.` });
    else if (row.level === "casi") out.push({ level: "warn", text: `«${row.label}» está casi agotado: quedan ${usd(row.remaining)}.` });
  }
  if (r?.fallidas > 0) out.push({ level: "warn", text: phrase`La última lectura falló en ${r.fallidas} de ${r.clientes} clientes.` });
  const a = state.ajustes;
  if (a && a.origen !== "bff")
    out.push({ level: "warn", text: `La última pasada no pudo leer estos ajustes del panel y usó ${SOURCE[a.origen] ?? a.origen}.` });
  if (a && currentSettings && (a.imagenes !== currentSettings.imagenes || a.fotogramas !== currentSettings.fotogramas))
    out.push({ level: "info", text: `La última pasada usó imágenes ${yesNo(a.imagenes)} y fotogramas ${yesNo(a.fotogramas)}. Lo de aquí vale desde la siguiente.` });
  const priority = { bad: 0, warn: 1, info: 2 };
  return out.sort((x, y) => priority[x.level] - priority[y.level]);
}

const when = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" });
export const formatDate = iso => when.format(new Date(iso));

// The line of origin, under the tables.
export function jevFooter(state) {
  return `Datos de la pasada del ${formatDate(state.generado_en)} (perfil ${state.pasada.perfil}). Ajustes leídos ${FROM_SOURCE[state.ajustes.origen] ?? "de " + state.ajustes.origen}.`;
}

// With no recent state: never old figures, only when the last one was.
export function noDataMessage(parsed) {
  return parsed?.generatedAt ? `La última foto es del ${formatDate(parsed.generatedAt)}, hace más de ${parsed.maxAgeHours} horas.`
    : "Todavía no ha llegado ninguna.";
}

export const CAPS_NOTE = "Los techos son del código del productor: se ven aquí, pero no se suben desde aquí. Subirlos es una decisión de gasto de la empresa.";
