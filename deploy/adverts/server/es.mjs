// Everything that is read in Panel de anuncios, in Spanish. The rules (verdict.mjs) and the figures know no words. A company with a word
// of its own for its clients reads that one (docs/contracts/oiksys-shell-v1.md).
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};

const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const exact = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, useGrouping: "always" });
const day = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });
const weekday = new Intl.DateTimeFormat("es-ES", { weekday: "long", timeZone: "UTC" });

export const money = cents => euros.format(cents / 100);
/** What one contact costs: with its cents when it is little, because 2,60 and 3,40 are not the same price. */
export const apiece = cents => cents < 1000 ? exact.format(cents / 100) : money(cents);
/** What one contact may cost, as somebody would write it: with cents only if it has them. */
const most = target => target % 100 ? exact.format(target / 100) : money(target);
/** Two amounts side by side: with cents when rounding would make them look the same, or when one has them. */
const pair = (a, b) => (money(a) === money(b) && Math.round(a) !== Math.round(b)) || b % 100 ? [exact.format(a / 100), exact.format(b / 100)] : [money(a), money(b)];
export const longDay = date => day.format(Date.parse(date));
export const shortDay = date => short.format(Date.parse(date)).replace(".", "");
const whole = new Intl.NumberFormat("es-ES", { useGrouping: "always" });
export const count = n => whole.format(n);
export const contacts = n => n === 1 ? "1 contacto" : `${count(n)} contactos`;
/** «about 46»: what should have come is never a whole number. */
export const about = n => n < 1 ? "menos de 1" : String(Math.round(n));

const t = {
  title: "Panel de anuncios", views: "Vistas", all: "Anuncios", campaigns: "Campañas",
  sampleSpend: "Gasto inventado · 30 días", connection: "Lectura de Meta",
  invented: "Anuncios y cifras inventados", none: "—", unnamed: "Sin nombre", retry: "Reintentar",
  // Nothing to show, for four reasons: it is on its way, nothing was chosen that spent, it could not be read, and (below) no client yet.
  loading: "Cargando los anuncios…", nothingSpent: "Ningún anuncio gastó nada con esta elección.", noCampaigns: "No hay campañas con esta elección.",
  unread: "No se han podido leer los anuncios.", old: "No se ha podido poner al día lo que ves. Puede haber cambiado algo.", nameless: clientText("No se han podido leer los nombres de los clientes."),
  gone: { client: clientText("Los anuncios que buscabas son de un cliente que no ves. Aquí están los demás."), advert: clientText("Ese anuncio no está, o es de un cliente que no ves."), campaign: clientText("Esa campaña no está, o es de un cliente que no ves.") },

  // Choosing.
  client: clientText("Cliente"), anyClient: clientText("Todos los clientes"),
  network: "Dónde", networks: { "": "Meta y Google", Meta: "Meta", Google: "Google" },
  period: "Días", periods: { 7: "Últimos 7 días", 30: "Últimos 30 días", 90: "Últimos 90 días" },
  state: "Cuáles", states: { "": "Todos", running: "En marcha", stopped: "Parados" },
  order: "Orden", orders: { spent: "Más gasto", dearest: "Más caros", cheapest: "Más baratos", newest: "Más nuevos" },

  // What they add up to, and day by day.
  spent: "Gastado", results: "Contactos", each: "Cada contacto", same: "igual",
  against: days => `Al lado, el cambio frente a los ${days} días anteriores.`, noBefore: days => `De los ${days} días anteriores no hay cifras para comparar.`,
  missing: n => `${n === 1 ? "Falta 1 día" : `Faltan ${n} días`} de algún anuncio que no se pudo leer, y no está en la suma.`,
  byDaySpent: "Gastado cada día", byDayResults: "Contactos de cada día", table: "Ver las cifras de cada día", day: "Día",
  dayOf: date => `${weekday.format(Date.parse(date))}, ${longDay(date)}`, help: "Toca un día para ver sus cifras.",
  dayMissing: n => n === 1 ? "Falta 1 anuncio" : `Faltan ${n} anuncios`,
  count: n => n === 1 ? "1 anuncio" : `${n} anuncios`, silent: n => `${n === 1 ? "Otro anuncio no gastó nada" : `Otros ${n} anuncios no gastaron nada`} en estos días.`,
  invention: "Los anuncios, las cuentas y las cifras son inventados.",
  contact: "Un contacto es alguien que escribe, llama o encarga por un anuncio.",

  // A card, and one advert or one campaign open.
  sponsored: "Patrocinado", stopped: "Parado", stoppedGroup: "Paradas", formats: { video: "Vídeo", carousel: "Varias fotos", group: "Grupo de Google" },
  pictureOf: text => `La imagen del anuncio «${text}»`, pictureLost: "No se ha podido leer la imagen",
  warnings: { advert: "Este anuncio va mal", campaign: { look: "Su campaña va mal", watch: "Su campaña, a vigilar" } },
  noContacts: "Sin contactos", apiece: "cada uno", unreadDays: "sin leer",
  back: { "": "Anuncios", campaigns: "Campañas" }, close: "Cerrar",
  inCampaign: name => `Su campaña es «${name}».`, seeCampaign: "Ver la campaña", others: "Los otros anuncios de su campaña", itsAdverts: "Sus anuncios",
  inPeriod: days => `En los últimos ${days} días`,
  ended: date => `Dejó de salir el ${longDay(date)}.`, began: date => `Empezó el ${longDay(date)}.`,
  absent: date => `Meta no lo devuelve desde el ${longDay(date)}.`,
  limit: (name, target) => `Para ${name}, un contacto puede costar ${most(target)} como mucho.`, limitAlone: target => `Un contacto puede costar ${most(target)} como mucho.`,
  mended: "La última semana, en cambio, va bien. Si sigue así, dejará de avisar.", oneSays: "De este anuncio solo no se puede decir todavía: tiene pocas cifras.",
  judged: (from, to) => `Se mira lo que ha pasado en cinco semanas, del ${longDay(from)} al ${longDay(to)}.`, days: (from, to) => `Del ${longDay(from)} al ${longDay(to)}.`,
  groups: { look: "Van mal", watch: "Vigila", unknown: "Aún no se sabe", good: "Van bien" },
  verdicts: { "no-results": "Gasta sin traer contactos", expensive: "Sale cara", worse: "Va a peor", pricey: "Un poco cara", unknown: "Aún no se sabe", good: "Va bien" },

  // The chart of one advert or one campaign.
  chart: "Contactos: los que tenía que traer y los que ha traído", got: "Ha traído", due: "Tenía que traer", upTo: date => `Hasta el ${longDay(date)}`,
  lastWeek: ["última", "semana"], unreadDay: "Ese día no se pudo leer",

  // What is missing for the people who may see the panel.
  anyone: "quien administra", another: "otra persona que administra",
  waiting: {
    account: { title: "Todavía no hay anuncios para ti.", own: clientText("Aún no se ha leído ninguna cuenta de Meta para los clientes que ves. Abre «Lectura de Meta» para configurar la lectura o comprobar cómo ha ido.") },
    adverts: { title: "Todavía no hay anuncios para ti." },
    company: { title: clientText("Primero hace falta un cliente"), own: clientText(agree("Cada anuncio es de un cliente de la empresa, y no hay ninguno en activo. Regístralo en Clientes y vuelve al Panel de anuncios.", "Cada anuncio es de un cliente de la empresa, y no hay ninguna en activo. Regístrala en Clientes y vuelve al Panel de anuncios.")),
      others: (who) => `${clientText("Cada anuncio es de un cliente de la empresa")}, y no hay ${agree("ninguno", "ninguna")} en activo. Pide a ${who} que ${agree("lo registre", "la registre")}: después, sus anuncios salen aquí.`, go: clientText("Ir a Clientes"), href: "/next/clientes/" },
    person: { title: clientText("No tienes ningún cliente en activo"), own: clientText(agree("Los clientes que tienes en Panel de anuncios ya no están en activo. Puedes darte otros en Administración.", "Los clientes que tienes en Panel de anuncios ya no están en activo. Puedes darte otras en Administración.")),
      others: (who) => `${clientText("Los clientes que tienes en Panel de anuncios ya no están en activo")}. Si necesitas ${agree("otros, pídeselos", "otras, pídeselas")} a ${who}.`, go: "Ir a Administración", href: "/equipo/" },
  },
};
export default t;

/** «12 % más»: a change is a word and a number, never only a colour. */
export function change(now, before) {
  if (!before || now === null) return "";
  const by = Math.round((now / before - 1) * 100);
  return by === 0 ? t.same : `${Math.abs(by)} % ${by > 0 ? "más" : "menos"}`;
}

/** One sentence that says why. It is made from the figures: nobody writes it by hand for each campaign. */
export function why(j, target) {
  const { spent, results, cost, before, recent } = j;
  const [real, limit] = cost === null || target === null ? [] : pair(cost, target);
  switch (j.verdict) {
    case "no-results": return `Ha gastado ${money(spent)} y no ha traído ningún contacto.`;
    case "expensive": return `Cada contacto cuesta ${real}. Tu máximo es ${limit}.`;
    case "pricey": return `Cada contacto cuesta ${real}, algo más que tu máximo de ${limit}.`;
    case "worse": {
      const was = before.cost <= target ? `Iba bien, a ${apiece(before.cost)} por contacto.` : `Antes costaba ${apiece(before.cost)} cada contacto.`;
      return recent.cost === null ? `${was} La última semana ha gastado ${money(recent.spent)} sin traer ninguno.` : `${was} La última semana, a ${apiece(recent.cost)}.`;
    }
    case "good": return `Cada contacto cuesta ${real}. Tu máximo es ${limit}.`;
  }
  switch (j.why) {
    case "no-spend": return "Todavía no ha gastado nada.";
    case "missing-days": return `Faltan ${j.missing.length} días por leer. Con tantos huecos no se puede decir.`;
    case "just-started": return `Acaba de empezar y solo ha gastado ${money(spent)}.`;
    case "no-target": return "Falta decir cuánto puede costar un contacto.";
  }
  if (!results) return `Ha gastado ${money(spent)} sin traer contactos. Es poco dinero para saberlo.`;
  return `Ha traído ${contacts(results)} con ${money(spent)}. Con tan pocos, puede ser casualidad.`;
}
