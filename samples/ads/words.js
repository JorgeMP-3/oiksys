// Everything that is read on the screen, in Spanish. The rules (verdict.mjs) and the figures know no words.
const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" });
const exact = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", minimumFractionDigits: 2, useGrouping: "always" });
const day = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "long", timeZone: "UTC" });
const short = new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", timeZone: "UTC" });

export const money = cents => euros.format(cents / 100);
/** The most that a contact may cost, whole: 4,50 € is not 5 €. */
export const most = target => target % 100 ? exact.format(target / 100) : money(target);
/** Two amounts side by side: with cents when rounding would make them look the same, or when one has them. */
export const pair = (a, b) => (money(a) === money(b) && Math.round(a) !== Math.round(b)) || b % 100 ? [exact.format(a / 100), exact.format(b / 100)] : [money(a), money(b)];
export const longDay = date => day.format(Date.parse(date));
export const shortDay = date => short.format(Date.parse(date)).replace(".", "");
export const contacts = n => n === 1 ? "1 contacto" : `${n} contactos`;
/** «about 46»: what should have come is never a whole number. */
export const about = n => n < 1 ? "menos de 1" : String(Math.round(n));

export const T = {
  title: "Anuncios", sample: "Muestra", back: "Anuncios",
  dark: "Ver en oscuro", light: "Ver en claro",
  period: (from, to) => `5 semanas, del ${longDay(from)} al ${longDay(to)}`,
  since: date => `empezó el ${longDay(date)}`,
  target: "Lo máximo que puede costar un contacto",
  targetShort: "Lo máximo por contacto",
  targetHelp: "Un contacto es alguien que escribe o llama por un anuncio. Mueve el precio y mira cómo cambia la lista.",
  less: "Un euro menos", more: "Un euro más",
  groups: { look: "Van mal", watch: "Vigila", unknown: "Aún no se sabe", good: "Van bien" },
  verdicts: { "no-results": "Gasta sin traer contactos", expensive: "Sale cara", worse: "Va a peor", pricey: "Un poco cara", unknown: "Aún no se sabe", good: "Va bien" },
  total: (spent, n, cost) => `En total: ${money(spent)} gastados, ${contacts(n)}, ${cost === null ? "" : `${money(cost)} cada uno`}.`,
  made: "Empresa, campañas y cifras inventadas. Aquí no hay ninguna cuenta de Meta ni de Google.",
  chart: "Contactos: los que tenía que traer y los que ha traído",
  got: "Ha traído", due: "Tenía que traer", upTo: date => `Hasta el ${longDay(date)}`,
  lastWeek: ["última", "semana"], unread: "sin leer", unreadDay: "Ese día no se pudo leer",
  weeks: "Semana a semana", week: "Semana", spent: "Gastado", results: "Contactos", each: "Cada uno", none: "—",
  adverts: "Sus anuncios", advertsHelp: "La barra es la parte del dinero que se lleva cada uno.",
  noneYet: "sin contactos", apiece: "cada uno",
  ai: "Por qué puede ser y qué probar",
  aiSays: "Ejemplo de lo que añadiría una IA. Aquí no responde ninguna: lo hemos escrito a mano.",
  maybe: "Puede ser", attempt: "Prueba",
};

export function headline(judged) {
  const bad = judged.filter(one => one.group === "look");
  const lost = bad.reduce((sum, one) => sum + one.atStake, 0);
  if (!bad.length) return ["Ninguna campaña va mal", "Con este precio, ninguna gasta de más."];
  return [bad.length === 1 ? "1 campaña va mal" : `${bad.length} campañas van mal`,
    `${bad.length === 1 ? "En ella" : "Entre todas"} se han ido ${money(lost)} de más.`];
}

/** One sentence that says why. It is made from the figures: nobody writes it by hand for each campaign. */
export function why(j, target) {
  const { spent, results, cost, before, recent } = j;
  const [real, limit] = cost === null ? [] : pair(cost, target);
  switch (j.verdict) {
    case "no-results": return `Ha gastado ${money(spent)} y no ha traído ningún contacto.`;
    case "expensive": return `Cada contacto cuesta ${real}. Tu máximo es ${limit}.`;
    case "pricey": return `Cada contacto cuesta ${real}, algo más que tu máximo de ${limit}.`;
    case "worse": {
      const was = before.cost <= target ? `Iba bien, a ${money(before.cost)} por contacto.` : `Antes costaba ${money(before.cost)} cada contacto.`;
      return recent.cost === null ? `${was} La última semana ha gastado ${money(recent.spent)} sin traer ninguno.` : `${was} La última semana, a ${money(recent.cost)}.`;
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

export const missingNote = missing => !missing.length ? "" : missing.length === 1 ? `Falta el ${longDay(missing[0])}: ese día no se pudo leer.` : `Faltan ${missing.length} días que no se pudieron leer.`;

/** The rule behind the verdict, with the person's own price in it. */
export function rule(j, target, rules) {
  const dear = pair(target * rules.expensiveOver, target * rules.expensiveOver)[0];
  switch (j.verdict) {
    case "no-results": return `Avisa cuando se gasta lo que costarían ${rules.noResultsAfter} contactos, ${money(target * rules.noResultsAfter)}, y no llega ninguno.`;
    case "expensive": return j.results >= rules.minResults ? `Es cara cuando cada contacto pasa de ${dear}, una vez y media tu máximo.` : `Tiene menos de ${rules.minResults} contactos, pero la diferencia es demasiado grande para ser casualidad.`;
    case "pricey": return `Pasa de tu máximo, pero no de ${dear}. A partir de ahí sería cara.`;
    case "worse": return "Avisa cuando la última semana es peor que las anteriores y ya no puede ser casualidad.";
    case "good": return "Va bien mientras cada contacto cueste tu máximo o menos.";
  }
  return `Con ${rules.minResults} contactos ya se puede decir. Con menos, solo si la diferencia es muy clara.`;
}

/** What the money should have brought and what came. Of the last week alone, when that is what went wrong. */
export function expected(j, target) {
  const { spent, expected: due, results } = j.verdict === "worse" ? j.recent : j;
  return `${j.verdict === "worse" ? "La última semana, con" : "Con"} ${money(spent)}, a ${money(target)} cada uno, tenía que traer ${due < 1 ? "menos de 1 contacto" : `unos ${about(due)}`}. Ha traído ${results}.`;
}

/** Written beforehand, by hand. They speak of the advert and not of figures, which move with the price. */
export const IDEAS = {
  islas: ["Enseña cocinas muy grandes. Puede gustar a mucha gente que luego no se ve comprando una así. O el formulario falla y nadie se ha dado cuenta.", "Rellena tú el formulario y mira si os llega. Si llega, enseña una isla en una cocina normal y di desde qué precio."],
  precio: ["La palabra «baratas» atrae a quien solo compara precios y no va a encargar una cocina a medida.", "Quita «baratas» y pon desde qué precio trabajáis. Quien busque menos no pulsará, y ese clic no lo pagas."],
  antes: ["Son las mismas fotos desde el primer día. Es posible que la gente de la zona ya las haya visto muchas veces.", "Cambia las fotos por otra cocina vuestra y compara una semana con la otra."],
  financia: ["Pagar a plazos interesa a mucha gente, también a quien todavía no piensa en cambiar la cocina.", "Enseña una cocina concreta con su cuota al mes, en lugar de hablar solo de plazos."],
  pequenas: ["Acaba de salir y todavía se está enseñando a gente muy distinta.", "Déjala una o dos semanas sin tocar nada."],
  cerca: ["Puede que aparezca en pueblos a los que no llegáis.", "Revisa la lista de zonas y quita las que quedan lejos."],
  vuelven: ["Se enseña siempre a las mismas personas, y son pocas.", "Limita las veces que cada una ve el anuncio."],
  marca: ["Quien busca vuestro nombre ya os conocía. Quizá habría llegado sin pagar.", "Baja un poco el gasto y mira si llegan menos contactos."],
  catalogo: ["Un catálogo se mira por gusto. No todo el que lo abre quiere una cocina ya.", "Pide el teléfono solo a quien quiera que le llaméis."],
};
