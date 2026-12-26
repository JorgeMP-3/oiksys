// OikSys frame v1 · the Spanish text of Piezas (/next/estudio/). What it shares with Inicio and Clientes (the buttons, the
// facts of a piece, what went wrong) is in es-work.js.
import { catalogue } from "./client-words.js";

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default catalogue({
  title: "Piezas", many: "Aprobar varias",
  views: { flow: "Piezas", team: "Equipo" },
  // The steps of a piece, in the order it goes through them.
  steps: { todo: "Por hacer", doing: "En curso", review: "En revisión", approved: "Por publicar" }, path: "En qué paso está",
  // How true a count is: whole, a floor while its list has more pages, or only what has been read.
  count: { exact: (n) => String(n), atLeast: (n) => `al menos ${n}`, inView: (n) => `${n} a la vista` },
  phases: { needs_information: "Falta información", ready_for_design: "Lista para diseñar", needs_attention: "Necesita atención" }, asked: "Cambios pedidos", own: "Es tuya",
  what: { proposal: "Propuesta", final_package: "Paquete final" }, kinds: { design: "Diseño", video: "Vídeo" }, untitled: "Pieza sin nombre", seeDelivery: "Ver los archivos en Plane", noClient: "Sin cliente",
  unassigned: "Sin asignar", late: (day) => `Con retraso, ${day}`, undated: "Sin fecha", waits: (when) => `Espera desde ${when}`, approved: (when) => `Aprobada ${when}`,
  facts: { step: "Paso", kind: "Tipo", reviewers: "Revisa", approved: "Aprobada", delivery: "Entrega", asked: "Cambios pedidos por" },
  more: (n) => `Ver ${n} más`, next: "Cargar más",
  // The filters. Whose, of which client, and the ones used now and then.
  filters: "Filtros", mine: "Mías", who: "De quién", everybody: "Todo el equipo", me: "Las mías", someone: "La persona del enlace", client: "Cliente", clients: "Todos los clientes",
  others: { open: "Más filtros", kind: "Tipo de pieza", all: "Todas", period: ["Periodo", "solo en revisión y por publicar"], periods: { 30: "Últimos 30 días", 90: "Últimos 90 días", 180: "Últimos 180 días", own: "Elegir fechas" }, from: "Desde", to: "Hasta", days: "Elige las dos fechas, con 180 días como mucho entre ellas.", done: "Ver las piezas" },
  filter: (n) => n ? `Filtrar · ${n}` : "Filtrar",
  clear: "Quitar filtros", whole: "Ver todos los pasos", anyStep: "Todos los pasos",
  empty: { flow: ["No hay piezas", "Aparecen aquí cuando alguien las crea en Plane."], step: (step) => [`Nada ${{ todo: "por hacer", doing: "en curso", review: "en revisión", approved: "por publicar" }[step]}`, ""],
    filtered: ["Ninguna pieza con estos filtros", ""], sheet: ["No queda ninguna por aprobar", "Las que haces tú las aprueba otra persona."], team: ["Nadie tiene piezas abiertas", ""], performance: ["Aún no hay resultados de ninguna pieza", ""] },
  partial: "Hay más en revisión sin cargar: alguna de estas puede estar ya allí.", kindNote: "El tipo no filtra las que están por publicar.",
  down: { studio: ["No se han podido leer las piezas", "Lo que haya en Plane sigue ahí."], step: (step) => `No se ha podido leer «${step}».`, more: "No se han podido cargar más." },
  denied: ["No tienes acceso a las piezas", "Pídeselo a quien administra."],
  link: ["Tu cuenta no está conectada con Plane", "Las piezas se guardan allí. Conéctala una vez y vuelves aquí."], linkAsk: ["Tu cuenta no está conectada con Plane", "Las piezas se guardan allí. Pídeselo a quien administra."], connect: "Conectar",
  noProjects: ["Aún no estás en ningún proyecto de Plane", "Cuando alguien te añada a uno, sus piezas saldrán aquí."],
  // Approving several, seeing each one.
  sheet: { text: "Marca las que están bien. Quien prepara los anuncios las verá como listas para publicar, con tu nombre.", pick: "Está bien", all: "Marcar todas", calm: "Marcar las que siguen igual", none: "Desmarcar todas",
    approve: (n) => `Aprobar ${plural(n, "pieza", "piezas")}`, nothing: "Marca alguna pieza", limit: "Hasta 20 de una vez.", skipped: (n) => `${plural(n, "pieza en revisión no sale", "piezas en revisión no salen")} aquí: las tuyas las aprueba otra persona y las propuestas se deciden en Plane.`,
    did: (n) => plural(n, "pieza", "piezas"), failed: (n) => `${plural(n, "no se ha aprobado", "no se han aprobado")}: el motivo está en cada una.` },
  // The version in front, what nobody has answered, and what has arrived after it.
  version: (n) => `versión ${n}`, newer: (n) => `Ha llegado la versión ${n}. Lo que ves es la anterior.`, seeNewer: (n) => `Ver la versión ${n}`,
  news: { open: "Sin contestar", before: (n) => `, antes de la versión ${n}`, title: (n) => (n ? `Ha llegado después de la versión ${n}` : "Ha llegado después"), approved: "Ha llegado después de aprobarla", row: { open: "Mensaje sin contestar", message: "Ha llegado un mensaje", change: "Ha cambiado el encargo" }, kinds: { message: (by) => `Mensaje de ${by}`, change: (by) => `Cambio de ${by}` }, somebody: "alguien" },
  confirm: { version: (n, when) => `Apruebas la versión ${n}, enviada ${when.replace(/^las /, "a las ")}.`, open: "Hay un mensaje sin contestar.", news: "Ha llegado algo después: míralo antes.", action: (n) => `Aprobar la versión ${n}` },
  manyDone: "Aprobadas", undo: "Deshacer la aprobación", undone: "De vuelta en revisión", until: (when) => `Puedes deshacerla hasta ${when}.`,
  gone: "Esta pieza ya no está pendiente. Puede que alguien la haya resuelto.",
  back: "Volver a la lista", place: (at, of) => `${at} de ${of} en revisión`, prev: "Anterior", following: "Siguiente",
  thumbs: "Miniaturas",
  team: { about: "Piezas abiertas de cada persona", cols: { person: "Persona", open: "Abiertas", late: "Con retraso", review: "Por revisar" }, nameless: "Sin nombre", unassigned: "Sin asignar",
    said: { open: (n) => plural(n, "abierta", "abiertas"), late: (n) => `${n} con retraso`, review: (n) => `${n} por revisar` }, orMore: "o más",
    partial: "Hay más piezas de las que se han leído: las cifras son un mínimo.", missing: { open: "No se han podido leer las piezas abiertas.", review: "No se han podido leer las que esperan revisión." }, down: ["No se ha podido leer el trabajo del equipo", ""] },
  performance: { name: "Rendimiento creativo", about: "Cómo han ido las piezas que ya están en anuncios", cols: { name: "Pieza", spend: "Gasto", leads: "Leads", cpl: "Coste por lead", ctr: "CTR", verdict: "Lectura" },
    verdicts: { bien: "Bien", vigilar: "Vigilar", mal: "Mal", sin_datos: "Sin datos" }, unknown: "Sin lectura", period: (from, to) => `${/^\d/.test(from) ? "Del" : "De"} ${from} ${/^\d/.test(to) ? "al" : "a"} ${to}` },
});
