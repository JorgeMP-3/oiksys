// An invented company with invented campaigns, always the same: a fixed seed and fixed days. Nothing here is of anybody.
export const COMPANY = "Cocinas Brizal";
export const FIRST = "2026-11-23", DAYS = 35;   // five whole weeks, Monday to Sunday
export const TARGET = 2500;                      // cents: where the page starts

// `perDay`: cents a day. `costs`: what a contact really costs, in cents; `null`, that nobody ever answers.
// `turn`: from that day on, it costs something else. `starts`, `ends` and `unread` are days counted from the first.
export const CAMPAIGNS = [
  { id: "islas", name: "Cocinas con isla", where: "Meta", starts: 7, adverts: [
    { id: "isla", kind: "island", text: "La isla con la que soñabas", perDay: 1650, costs: null },
    { id: "marmol", kind: "table", text: "Encimeras que se miran dos veces", perDay: 700, costs: null }] },
  { id: "precio", name: "Precio de una cocina", where: "Google", adverts: [
    { id: "barata", kind: "search", text: "Cocinas baratas · Mira precios hoy", perDay: 2500, costs: 5600 },
    { id: "medida", kind: "search", text: "Tu cocina a medida · Precio cerrado", perDay: 850, costs: 3000 }] },
  { id: "antes", name: "Antes y después", where: "Meta", turn: 28, adverts: [
    { id: "cambio", kind: "split", text: "La misma cocina, seis días después", perDay: 2150, costs: 1700, later: 9000 },
    { id: "familia", kind: "table", text: "Volvimos a desayunar en casa", perDay: 750, costs: 2000, later: 7000 }] },
  { id: "financia", name: "Paga tu cocina en 12 meses", where: "Meta", adverts: [
    { id: "cuotas", kind: "drawers", text: "Estrena ahora, paga poco a poco", perDay: 1900, costs: 2850 },
    { id: "sin", kind: "island", text: "Doce meses, sin sorpresas", perDay: 700, costs: 2700 }] },
  { id: "pequenas", name: "Cocinas pequeñas", where: "Meta", starts: 31, adverts: [
    { id: "seis", kind: "drawers", text: "Seis metros dan para mucho", perDay: 1150, costs: 2600 }] },
  { id: "cerca", name: "Reformas cerca de ti", where: "Google", unread: [16], adverts: [
    { id: "zona", kind: "search", text: "Reforma de cocinas en tu zona", perDay: 2700, costs: 1900 },
    { id: "visita", kind: "search", text: "Te medimos la cocina gratis", perDay: 900, costs: 1600 }] },
  { id: "vuelven", name: "Quien ya miró la web", where: "Meta", adverts: [
    { id: "sigue", kind: "split", text: "¿Seguimos con tu cocina?", perDay: 1100, costs: 1000 }] },
  { id: "marca", name: "Quien busca nuestro nombre", where: "Google", adverts: [
    { id: "nombre", kind: "search", text: "Cocinas Brizal · Página oficial", perDay: 700, costs: 850 }] },
  { id: "catalogo", name: "Catálogo de invierno", where: "Meta", adverts: [
    { id: "pagina", kind: "table", text: "Hojea las cocinas de este año", perDay: 1500, costs: 1950 },
    { id: "color", kind: "drawers", text: "El verde vuelve a la cocina", perDay: 800, costs: 1750 }] },
];

/** Numbers between 0 and 1, always the same for the same text (mulberry32). */
export function dice(text) {
  let a = 2166136261;
  for (const letter of text) a = Math.imul(a ^ letter.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function arrivals(mean, roll) {
  const limit = Math.exp(-mean);
  let count = 0;
  for (let product = roll(); product > limit; product *= roll()) count++;
  return count;
}

export const dayAt = index => new Date(Date.parse(FIRST) + index * 864e5).toISOString().slice(0, 10);

function advertDays({ id, perDay, costs, later }, { starts = 0, ends = DAYS, turn = DAYS, unread = [] }, seed) {
  const roll = dice(`${seed}/${id}`), days = [];
  for (let index = starts; index < ends; index++) {
    // Less at the weekend, and never twice the same.
    const spend = Math.round(perDay * (index % 7 > 4 ? 0.8 : 1.08) * (0.88 + 0.24 * roll()));
    const price = index >= turn ? later : costs;
    const results = price === null ? 0 : arrivals(spend / price, roll);
    days.push(unread.includes(index) ? { date: dayAt(index), spend: null, results: null } : { date: dayAt(index), spend, results });
  }
  return days;
}

/** The days of a campaign are the sum of the ones of its adverts. A day that was not read stays unknown. */
export function sum(lists) {
  return lists[0].map((day, index) => {
    const same = lists.map(list => list[index]);
    if (same.some(one => one.date !== day.date)) throw new Error("adverts with other days");
    if (same.some(one => one.spend === null)) return { date: day.date, spend: null, results: null };
    return { date: day.date, spend: same.reduce((n, one) => n + one.spend, 0), results: same.reduce((n, one) => n + one.results, 0) };
  });
}

export function campaigns(seed = "brizal-4", list = CAMPAIGNS) {
  return list.map(campaign => {
    const adverts = campaign.adverts.map(({ id, kind, text, ...rest }) => ({ id, kind, text, days: advertDays({ id, ...rest }, campaign, seed) }));
    return { id: campaign.id, name: campaign.name, where: campaign.where, adverts, days: sum(adverts.map(advert => advert.days)) };
  });
}
