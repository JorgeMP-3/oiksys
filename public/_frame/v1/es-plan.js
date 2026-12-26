// OikSys frame v1 · the Spanish text of Plan. What it shares with Inicio and Clientes is in es-work.js.
import { catalogue, clientText } from "./client-words.js";

const missing = "Plane aún no da la fecha de salida de cada campaña ni quién la lleva: las del ejemplo son inventadas. Sin ellas, el retraso solo se puede estimar por el fin de la oferta.";
const number = new Intl.NumberFormat("es-ES");
const plural = (n, one, many) => `${typeof n === "number" ? number.format(n) : n} ${n === 1 ? one : many}`;

export default catalogue({
  title: "Plan", views: { month: "Mes", accounts: "Cuentas", studio: "Estudio", paid: "Paid Media" },
  to: (month) => `Ir a ${month}`, now: "Este mes",
  shows: { all: "Todas", late: "Con retraso", tight: "Van justas", pending: "Sin publicar", live: "En marcha", alerts: "Con alertas", undecided: "Sin decidir" },
  narrow: { open: "Filtrar", title: "Qué campañas quieres ver", show: "Cómo van", client: "Cliente", clients: "Todos los clientes", type: "Tipo", types: "Todos los tipos", product: "Producto", products: "Todos los productos", whole: (brand) => `Todo ${brand}`, loose: "Sin producto", apply: "Aplicar filtros", clear: "Quitar filtros" },
  steps: { offer: "Oferta", legal: "Textos legales", piece: "Pieza", ads: "Publicación" }, short: { offer: "Oferta", legal: "Legales", piece: "Pieza", ads: "Publicación" },
  cols: { campaign: "Campaña", out: "Salida", before: (month) => `En ${month}` },
  state: {
    offer: { available: "Lista", undated: "Sin fecha de fin", missing: "Falta la ficha" }, until: (day) => `Hasta el ${day}`, expired: (day) => (day ? `Caducó el ${day}` : "Caducada"),
    legal: { generado: "Generados", aportado: "Aportados", descuadre: "No cuadran", faltan_datos: "Faltan datos", sin_plantilla: "Sin plantilla", condicion_no_cumplida: "No cumple la condición", waiting: "Esperan la oferta", unknown: "Sin dato" },
    piece: { approved: "Aprobada", completed: "Terminada", proposal_review: "Propuesta en revisión", final_review: "Revisión final", producing: "En curso", ready_for_design: "Lista para diseñar", briefing: "En briefing", needs_information: "Falta información", needs_attention: "Necesita atención", cancelled: "Cancelada", unknown: "Sin estado" },
    // Of a piece without a phase and whose state in Plane has no name: the kind of state it is.
    group: { backlog: "Pendiente", unstarted: "Sin empezar", started: "En marcha", triage: "Por clasificar" }, inPlane: (name) => `En Plane: ${name}`,
    ads: { missing: "Sin publicar", paused: "Anuncios parados", unknown: "Sin dato" }, running: (n) => plural(n, "anuncio en marcha", "anuncios en marcha"), runningShort: (n) => plural(n, "anuncio", "anuncios"),
  },
  standing: { late: "Con retraso", tight: "Va justa", preparing: "En preparación", live: "En marcha", paused: "Parada", finished: "Terminada", cancelled: "Cancelada", unknown: "Publicación sin confirmar" },
  groups: { late: "Con retraso", tight: "Van justas", preparing: "En preparación", live: "En marcha", paused: "Paradas", finished: "Terminadas", cancelled: "Canceladas", unknown: "Publicación sin confirmar" }, previous: (month) => `Otras de ${month}`,
  undated: "Sin fecha", leads: (n) => plural(n, "lead", "leads"), chain: "Preparación de la campaña", principal: "Pieza principal",
  group: (currency, n) => `${currency} · grupo ${n}`, linked: (n) => plural(n, "anuncio vinculado", "anuncios vinculados"),
  risk: { late: (n) => `${n} con retraso`, tight: (n) => n === 1 ? "1 va justa" : `${n} van justas`, alerts: (n) => plural(n, "con alerta", "con alertas") },
  fresh: "Nueva", noFigures: "Sin cifras", hidden: "Sin referencia",
  noCycle: (month) => `Aún no tiene ciclo de ${month} en Plane.`, noCycles: (names, month) => `Sin ciclo de ${month} en Plane: ${names}.`, none: (month) => `Sin campañas en ${month}.`,
  tasks: { "offer-missing": "Poner la oferta", "offer-expired": "Renovar la oferta", "offer-undated": "Poner fecha de fin a la oferta", legal: "Cerrar los textos legales",
    proposal_review: "Aprobar la propuesta", final_review: "Aprobar la pieza", needs_attention: "Mirar qué la frena", needs_information: "Pedir lo que falta", producing: "Terminar la pieza", ready_for_design: "Diseñar la pieza", briefing: "Cerrar el briefing", completed: "Confirmar la aprobación", unknown: "Comprobar el estado de la pieza",
    publish: "Publicar los anuncios", expired: "Parar los anuncios: la oferta ha caducado", blocked: "Esperan la revisión de Cuentas", waiting: "Esperan la oferta de Cuentas" },
  why: { due: (day) => `Tenía que salir el ${day}.`, soon: (day) => `Salida prevista para el ${day}.`, offer: "La oferta ha caducado y la campaña no ha salido.", ends: (day) => `La oferta vence el ${day} y la campaña aún no ha salido.` },
  offer: { monthly: (amount) => `${amount} al mes`, down: (amount) => `entrada de ${amount}`, doubts: (n) => `${plural(n, "dato", "datos")} de la ficha en duda` },
  results: { title: "Resultados", leads: "Leads", spend: "Gasto", cpl: "Coste por lead", notStarted: "El mes aún no ha empezado.", none: "Sin cifras de anuncios en el mes.", unknown: "Cifras no disponibles." },
  facts: { client: "Cliente", type: "Tipo", product: "Producto", order: "Encargo", who: "Lleva la pieza", from: "Viene de", next: (month) => `En ${month}` }, nobody: "Nadie", video: "Vídeo", unseen: "Una campaña que no puedes ver",
  orders: { new_campaign: "Campaña nueva", modify_elements: "Cambio de elementos", modify_price: "Cambio de precio", clone: "La misma del mes anterior" },
  next: { sigue: "Sigue", pausada: "Anuncios parados", pendiente: "Sin decidir", sin_clon: "Sin continuación" },
  open: { plane: "Abrir en Plane", pieces: "Piezas del cliente" },
  sum: (spend, leads, cpl) => `${spend}, ${plural(leads, "lead", "leads")}${cpl ? `, a ${cpl}` : ""}`,
  without: (n) => ` Sin contar ${plural(n, "campaña que no tiene", "campañas que no tienen")} las cifras completas.`,
  mixed: (month) => `En ${month} hay varias monedas o maneras de contar los leads: las cifras están en cada campaña.`, noTotal: (month) => `En ${month} todavía no hay cifras de anuncios.`,
  carried: (month, { of, on, undecided }) => `De ${month} ${on === 1 ? "sigue" : "siguen"} ${on} de ${of}${undecided ? `, y ${undecided === 1 ? "1 está" : `${undecided} están`} sin decidir` : ""}.`,
  total: (month, spend, leads, cpl) => `En ${month}: ${spend} de gasto y ${plural(leads, "lead", "leads")}${cpl ? `, a ${cpl} por lead` : ""}.`, refresh: "Actualizar", read: (time) => `Leído de Plane a las ${time}.`, readAgain: (time) => `Actualizado a las ${time}.`,
  dates: "Fechas de salida y personas simuladas", missing, needs: `Aún no existe. ${missing}`,
  partial: "Hay más campañas de las que se han podido leer: los números son al menos estos.", least: (n) => `al menos ${n}`,
  incomplete: ["Sin coincidencias en las páginas leídas", ""], empty: (month) => [`No hay campañas en ${month}`, clientText("Salen de los ciclos del mes de cada cliente en Plane.")], emptyArea: (area) => [`Nada pendiente para ${area}`, "Lo que haya que preparar este mes aparecerá aquí."], noMatch: ["Ninguna campaña con esos filtros", ""],
  gone: ["Esa campaña no está en este mes", "Puede ser de otro mes, o de un cliente que no ves."],
  failed: { denied: ["No tienes acceso al Plan", "Pídeselo a quien administra."], missing: ["El Plan aún no está disponible aquí", "Falta la parte de Plane que lo lee."], big: ["Este mes tiene demasiadas campañas para leerlo de una vez", "Elige otro mes, o míralo en Plane."],
    down: ["No se ha podido leer el plan", "Plane no responde ahora."], link: ["Conecta tu cuenta de Plane", "El plan sale de los ciclos de Plane que tú puedes ver."] }, connect: "Conectar", askLink: "Tu cuenta no está conectada con Plane. Pídeselo a quien administra.",
});
