// OikSys frame v1 · the Spanish text of Resultados. What it shares with the other screens is in es-work.js.
import { agree, catalogue, phrase } from "./client-words.js";

const UNITS = { lead: ["Leads", "lead", "leads"], opportunity: ["Oportunidades", "oportunidad", "oportunidades"] };
const some = (unit, n) => (UNITS[unit] ? UNITS[unit][n === 1 ? 1 : 2] : unit);
const number = new Intl.NumberFormat("es-ES");
const moved = (unit, diff) => (diff === 0 ? `los mismos ${some(unit, 2)}` : `${number.format(Math.abs(diff))} ${some(unit, Math.abs(diff))} ${diff > 0 ? "más" : "menos"}`);
const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export default catalogue({
  title: "Resultados",
  periods: { last_7_days: "7 días", last_30_days: "30 días", month: "Este mes", last_month: "Mes pasado", last_90_days: "90 días", other: "Otras fechas" },
  period: "Periodo", all: "Todos los clientes", client: "Cliente", change: "Cambiar de cliente", filter: "Filtrar clientes", noMatch: "Ningún cliente se llama así.",
  unit: (id) => UNITS[id]?.[0] ?? id ?? "Unidad", units: "Qué se mira",
  dates: (now, before) => `${now}, frente a ${before}`,
  toLook: (n) => (n === 1 ? "1 alerta" : `${n} alertas`), foot: "Leads de los anuncios, frente a antes.", better: "mejor", worse: "peor", before: (value) => `antes ${value}`, noBefore: "sin periodo anterior", fromZero: "desde cero", unknown: "Sin lectura",
  // What a person understands in five seconds. `parts`: [unit, how many more or fewer].
  goes: { good: "Va mejor", bad: "Va peor" },
  says: {
    good: (parts) => moved(...parts[0]), bad: (parts) => moved(...parts[0]), neutral: () => "Va igual que antes",
    mixed: (parts) => capital(parts.map((part) => moved(...part)).join(", ")),
    incomplete: () => "Faltan datos para saber cómo va", unknown: () => "No hay con qué comparar",
    dearer: (parts) => `${capital(moved(...parts[0]))}, pero más caros`, cheaper: (parts) => `${capital(moved(...parts[0]))}, pero más baratos`,
  },
  byAds: "Según los anuncios.", byPart: (currency) => (currency ? `Según los anuncios en ${currency}. Los de otra moneda van aparte, más abajo.` : "Según una parte de los anuncios. Los demás van aparte, más abajo."),
  apart: (names, n) => phrase`${n > 3 ? phrase`${n} clientes` : names} ${n > 1 ? "tienen" : "tiene"} también cifras en otra moneda, o contadas de otra forma, que no salen aquí. Se ven al pulsar su nombre.`,
  span: (from, to) => (from === to ? `el ${from}` : `del ${from} al ${to}`),
  why: ({ name, unit, diff, channel }) => `Lo que más pesa: ${name}, ${moved(unit, diff)}${channel ? `, sobre todo en ${channel}` : ""}.`,
  missing: { some: (days) => `Sin datos ${days}. Lo que falta no es cero: no se sabe.`, before: (days) => `Al periodo anterior le faltan datos ${days}. Lo que falta no es cero: no se sabe.`, loose: (n, of) => `Faltan ${n} de ${of} lecturas. Lo que falta no es cero: no se sabe.`, partial: "La lectura no está completa: puede faltar algo.", unread: (units) => `No se ha podido leer del CRM: ${units.map((unit) => (UNITS[unit]?.[0] ?? unit ?? "una de sus cuentas").toLowerCase()).join(" y ")}.` },
  crm: { name: "CRM", about: "Todo lo que ha entrado" }, ads: { name: "Anuncios", about: "Lo que cuentan los anuncios", spend: "Gasto", leads: "Leads", cpl: "Coste por lead", none: "Sin anuncios en este periodo.", down: "Las cifras de los anuncios no responden ahora.", lost: "Las cifras de antes no responden ahora: no se puede comparar.", more: "Hay más cifras de las que caben aquí.", cut: "Faltan cifras: una parte no responde ahora.", outside: ["Anuncios de otros proyectos", "No están en tu lista de clientes"], impressions: "Impresiones", ctr: "CTR", of: (currency) => `Gasto en ${currency}` },
  now: { name: "Qué va mal ahora", none: "Nada que mirar ahora.", down: "Las alertas no responden ahora.", part: { alerts: "Las alertas de los anuncios no están disponibles ahora.", offers: "Las ofertas no están disponibles ahora." }, more: "Hay más de las que caben aquí.", cut: "Puede haber más: una parte no responde ahora.",
    verdicts: { mal: "Mal", vigilar: "Vigilar", bien: "Bien", sin_datos: "Sin datos" }, since: (day) => `desde el ${day}`, ad: "Anuncio sin nombre", offer: "Oferta sin nombre",
    ended: (day) => (day ? `Caducó el ${day} y sus anuncios siguen` : "Ha caducado y sus anuncios siguen"), undated: "Tiene anuncios y no tiene fecha de fin", validity: "No se sabe hasta cuándo vale", running: (n) => (n === null ? "No se sabe cuántos anuncios siguen" : n === 1 ? "1 anuncio en marcha" : `${n} anuncios en marcha`) },
  cause: { name: "De dónde viene el cambio", by: { brands: "Marca", channels: "Canal", models: "Producto" }, rest: (n) => `Ver ${n} más`, none: "No hay filas que comparar.", from: (now, before) => `${now}, antes ${before}` },
  rows: { noBrand: "Sin marca", noVehicle: "Sin clasificar", noModel: "Sin producto", meta: "Meta, incluido en su canal" },
  when: { name: "Cuándo ha cambiado", by: { sum: "Suma", day: "Días", week: "Semanas" }, parted: (day) => `La diferencia empieza el ${day}`, now: "Ahora", then: "Antes", gap: "Sin datos", none: "No hay lecturas por días de este periodo.", weekly: "Por semanas: por días no cabe en una lectura.", about: (unit, how) => `${UNITS[unit]?.[0] ?? unit}, ${{ sum: "sumados día a día", day: "por días", week: "por semanas" }[how]}, ahora y en el periodo anterior. Los valores están en «Todas las cifras».` },
  rest: { name: "Todas las cifras", sources: "Por fuente del CRM", source: "Fuente", only: (name) => `Solo ${name}`, everything: "Ver todas las fuentes", noSource: "Este cliente no tiene un CRM conectado.", detail: "Por marca y canal", row: "Marca y canal", brands: "Por marca", models: "Por producto", meta: "Lo de Meta ya está contado en su canal.", values: { day: "Por días", week: "Por semanas" }, noSalespeople: "Por comercial no se puede ver todavía: el CRM no lo da.", now: "Ahora", then: "Antes", change: "Cambio", unnamed: "CRM sin nombre" },
  share: { send: "Compartir", copy: "Copiar enlace", copied: "Enlace copiado", title: "Enlace a lo que ves", text: "Cópialo desde aquí: este navegador no deja hacerlo solo." }, print: "Imprimir", page: "Ver su ficha",
  other: { title: "Otras fechas", now: "Periodo", then: "Comparar con", from: "Desde", to: "Hasta", same: "El periodo anterior, de los mismos días", own: "Otras fechas", see: "Ver estas fechas", invalid: "Elige dos fechas en orden, con un máximo de 180 días." },
  report: { none: ["No hay informe de este cliente", "Quien lleva su proyecto puede revisar la conexión con su CRM."], denied: ["No tienes acceso a su informe", "Pídelo a quien lleva su proyecto en Plane."],
    "too-big": ["El informe es demasiado grande", "Elige un periodo más corto."], down: ["El informe no responde ahora", "Lo demás de esta página sigue al día."] },
  silence: { report: "el informe", now: "las alertas", ads: "los anuncios" }, silent: (names) => `Ahora no responden ${names.slice(0, -1).join(", ")} ni ${names.at(-1)}.`,
  empty: { none: ["Todavía no ves ningún cliente", "Pide a quien lleva su proyecto en Plane que te añada."], apart: ["No estás en el proyecto de ningún cliente", "Los resultados se leen con tu cuenta de Plane. Pide a quien lleva el proyecto que te añada."], connect: ["Falta conectar tu cuenta de Plane", "Los resultados se leen con tu cuenta."], ask: ["Falta conectar tu cuenta de Plane", "Los resultados se leen con tu cuenta. Pídeselo a quien administra."],
    denied: ["Esta página no es de tu puesto", "Pide acceso a quien administra."], down: ["No se han podido cargar tus clientes", "Prueba otra vez."], unknown: ["No encontramos ese cliente", agree("Puede estar archivado, o no estar entre los que puedes ver.", "Puede estar archivada, o no estar entre las que puedes ver.")] }, connect: "Conectar", mine: "Ver tus clientes",
});
