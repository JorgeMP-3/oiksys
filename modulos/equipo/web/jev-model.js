// Lectura de Jev (#634, oiksys.jev-lectura.v1): what the tab paints, with no DOM. The switches are settings of the BFF
// (group «jev» of oiksys.config.v1); the spending and the limits, the last state left by the producer of the host.
export const JEV_URL = "/api/admin/jev";
const NANO = 1e9;
// Above this, «casi agotado».
export const CASI = 0.8;

export const PRESUPUESTO_LABEL = { mensual: "Mensual general", visual_mensual: "Lectura visual, este mes", visual_diario: "Lectura visual, hoy" };
export const EXPERIMENTO_LABEL = { fotogramas: "Fotogramas de los vídeos" };
const ORIGEN = { bff: "el panel", ultimo_bueno: "la última respuesta guardada del panel", config_json: "el config.json del host" };
// «Ajustes leídos del panel»: with the preposition already contracted.
const DESDE = { bff: "del panel", ultimo_bueno: "de la última respuesta guardada del panel", config_json: "del config.json del host" };

const usdFormat = new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = nanoUsd => usdFormat.format(nanoUsd / NANO) + " USD";
const sinoFmt = value => value ? "sí" : "no";

// The answer of /api/admin/jev, or null if it does not have the expected shape.
export function parseJev(body) {
  if (body?.schema_version !== "oiksys.jev-lectura.v1" || typeof body.reciente !== "boolean") return null;
  const estado = body.reciente && body.estado && typeof body.estado === "object" ? body.estado : null;
  return { reciente: Boolean(estado), generadoEn: typeof body.generado_en === "string" ? body.generado_en : null,
    frescura: Number.isInteger(body.frescura_horas) ? body.frescura_horas : 26, estado };
}

function fila(label, gastado, limite, techo, periodo) {
  const ratio = limite > 0 ? gastado / limite : gastado > 0 ? Infinity : 0;
  const nivel = limite === 0 ? "cero" : gastado >= limite ? "agotado" : ratio >= CASI ? "casi" : "ok";
  return { label, gastado, limite, techo, periodo, queda: Math.max(0, limite - gastado), ratio: Math.min(1, ratio), nivel };
}

// Budgets and experiments, in the order of the contract; an unknown id does not show.
export function jevRows(estado) {
  const presupuestos = (estado?.presupuestos ?? []).filter(p => PRESUPUESTO_LABEL[p?.id])
    .map(p => ({ id: p.id, ...fila(PRESUPUESTO_LABEL[p.id], p.gastado_nano, p.limite_nano, p.techo_nano, p.id === "visual_diario" ? "día" : "mes") }))
    .sort((a, b) => Object.keys(PRESUPUESTO_LABEL).indexOf(a.id) - Object.keys(PRESUPUESTO_LABEL).indexOf(b.id));
  const experimentos = (estado?.experimentos ?? []).filter(e => EXPERIMENTO_LABEL[e?.id])
    .map(e => ({ id: e.id, ...fila(EXPERIMENTO_LABEL[e.id], e.gastado_nano, e.techo_nano, e.techo_nano, "total") }));
  return { presupuestos, experimentos };
}

// Notices, from the most serious to the least: { nivel: "bad" | "warn" | "info", texto }. `vigentes`: the switches of
// the panel now.
export function jevAvisos(estado, vigentes = null) {
  if (!estado) return [];
  const out = [], { presupuestos, experimentos } = jevRows(estado), r = estado.resultado;
  if (r?.estado === "budget_exhausted")
    out.push({ nivel: "bad", texto: `La última lectura salió sin presupuesto en ${r.agotadas} de ${r.clientes} clientes (budget_exhausted).` });
  for (const row of [...presupuestos, ...experimentos]) {
    if (row.nivel === "agotado") out.push({ nivel: "bad", texto: `«${row.label}» está agotado: ${usd(row.gastado)} de ${usd(row.limite)}.` });
    else if (row.nivel === "casi") out.push({ nivel: "warn", texto: `«${row.label}» está casi agotado: quedan ${usd(row.queda)}.` });
  }
  if (r?.fallidas > 0) out.push({ nivel: "warn", texto: `La última lectura falló en ${r.fallidas} de ${r.clientes} clientes.` });
  const a = estado.ajustes;
  if (a && a.origen !== "bff")
    out.push({ nivel: "warn", texto: `La última pasada no pudo leer estos ajustes del panel y usó ${ORIGEN[a.origen] ?? a.origen}.` });
  if (a && vigentes && (a.imagenes !== vigentes.imagenes || a.fotogramas !== vigentes.fotogramas))
    out.push({ nivel: "info", texto: `La última pasada usó imágenes ${sinoFmt(a.imagenes)} y fotogramas ${sinoFmt(a.fotogramas)}. Lo de aquí vale desde la siguiente.` });
  const peso = { bad: 0, warn: 1, info: 2 };
  return out.sort((x, y) => peso[x.nivel] - peso[y.nivel]);
}

const when = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" });
export const fecha = iso => when.format(new Date(iso));

// The line of origin, under the tables.
export function jevPie(estado) {
  return `Datos de la pasada del ${fecha(estado.generado_en)} (perfil ${estado.pasada.perfil}). Ajustes leídos ${DESDE[estado.ajustes.origen] ?? "de " + estado.ajustes.origen}.`;
}

// With no recent state: never old figures, only when the last one was.
export function sinDatos(parsed) {
  return parsed?.generadoEn ? `La última foto es del ${fecha(parsed.generadoEn)}, hace más de ${parsed.frescura} horas.`
    : "Todavía no ha llegado ninguna.";
}

export const TECHOS_NOTA = "Los techos son del código del productor: se ven aquí, pero no se suben desde aquí. Subirlos es una decisión de gasto de la empresa.";
