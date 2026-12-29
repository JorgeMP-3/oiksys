// What is read on the panel, in Spanish. The rest of the words are the ones of words.js.
import { longDay, money, most } from "./words.js";

const weekday = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });
const count = n => n === 1 ? "1 anuncio" : `${n} anuncios`;

export const P = {
  title: "Panel de anuncios", all: "Anuncios", campaigns: "Campañas",
  client: "Cliente", anyClient: "Todos los clientes",
  network: "Dónde", anyNetwork: "Meta y Google",
  period: "Días", periods: { 7: "Últimos 7 días", 14: "Últimos 14 días", 35: "Últimas 5 semanas" },
  state: "Cuáles", states: { "": "Todos", running: "En marcha", stopped: "Parados" },
  order: "Orden", orders: { spent: "Más gasto", dearest: "Más caros", cheapest: "Más baratos", newest: "Más nuevos" },
  spent: "Gastado", results: "Contactos", each: "Cada contacto",
  byDaySpent: "Gastado cada día", byDayResults: "Contactos de cada día",
  against: days => `Al lado, el cambio frente a los ${days} días anteriores.`, noBefore: "De antes de estas cinco semanas no hay cifras para comparar.",
  same: "igual",
  table: "Ver las cifras de cada día", day: "Día",
  dayOf: date => `${weekday.format(Date.parse(date))}, ${longDay(date)}`,
  help: "Toca un día para ver sus cifras.",
  count, silent: n => `${n === 1 ? "Otro no gastó nada" : `Otros ${n} no gastaron nada`} en estos días.`,
  none: "Ningún anuncio gastó nada con esta elección.", noCampaigns: "No hay campañas con esta elección.",
  missing: n => `${n === 1 ? "Falta 1 día" : `Faltan ${n} días`} de algún anuncio que no se pudo leer, y no está en la suma.`,
  made: "Agencia, clientes, anuncios y cifras inventados. Aquí no hay ninguna cuenta de Meta ni de Google.",
  yesterday: "La página de ayer, con el precio que se mueve",
  contact: "Un contacto es alguien que escribe, llama o encarga por un anuncio.",
  sponsored: "Patrocinado", stopped: "Parado", stoppedGroup: "Paradas",
  formats: { video: "Vídeo", carousel: "Varias fotos", group: "Grupo de Google" },
  warnings: { advert: "Este anuncio va mal", campaign: { look: "Su campaña va mal", watch: "Su campaña, a vigilar" } },
  noContacts: "Sin contactos", apiece: "cada uno",
  back: { "": "Anuncios", campaigns: "Campañas" }, close: "Cerrar",
  inCampaign: name => `Su campaña es «${name}».`, seeCampaign: "Ver la campaña",
  others: "Los otros anuncios de su campaña", itsAdverts: "Sus anuncios", inPeriod: "En los días elegidos", nothing: "nada en estos días",
  ended: date => `Dejó de salir el ${longDay(date)}.`, began: date => `Empezó el ${longDay(date)}.`,
  limit: (client, target) => `Para ${client}, un contacto puede costar ${most(target)} como mucho.`,
  mended: "La última semana, en cambio, va bien. Si sigue así, dejará de avisar.",
  oneSays: "De este anuncio solo no se puede decir todavía: tiene pocas cifras.",
};

/** «12 % más»: a change is a word and a number, never only a colour. */
export function change(now, before) {
  if (!before || now === null) return "";
  const by = Math.round((now / before - 1) * 100);
  return by === 0 ? P.same : `${Math.abs(by)} % ${by > 0 ? "más" : "menos"}`;
}
