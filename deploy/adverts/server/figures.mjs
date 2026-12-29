// Invented campaigns. All amounts are whole cents.
export const DAYS = 90, TARGET = 2500;

// Dates count back from today. starts: the first day it ran. ends: how many days it has been stopped.
// turn: how many days the new cost has applied. unread: days when the figures were lost.
// perDay is the daily spend. costs is what a contact costs, or null when nobody answers.
export const CAMPAIGNS = [
  { id: "islas", name: "Cocinas con isla", where: "Meta", starts: 28, adverts: [
    { id: "isla", kind: "island", text: "La isla con la que soñabas", perDay: 1650, costs: null },
    { id: "marmol", kind: "table", text: "Encimeras que se miran dos veces", perDay: 700, costs: null }] },
  { id: "precio", name: "Precio de una cocina", where: "Google", adverts: [
    { id: "barata", kind: "search", text: "Cocinas baratas · Mira precios hoy", perDay: 2500, costs: 5600 },
    { id: "medida", kind: "search", text: "Tu cocina a medida · Precio cerrado", perDay: 850, costs: 3000 }] },
  { id: "antes", name: "Antes y después", where: "Meta", turn: 7, adverts: [
    { id: "cambio", kind: "split", text: "La misma cocina, seis días después", perDay: 2150, costs: 1700, later: null },
    { id: "familia", kind: "table", text: "Volvimos a desayunar en casa", perDay: 750, costs: 2000, later: null }] },
  { id: "financia", name: "Paga tu cocina en 12 meses", where: "Meta", adverts: [
    { id: "cuotas", kind: "drawers", text: "Estrena ahora, paga poco a poco", perDay: 1900, costs: 2850 },
    { id: "sin", kind: "island", text: "Doce meses, sin sorpresas", perDay: 700, costs: 2700 }] },
  { id: "pequenas", name: "Cocinas pequeñas", where: "Meta", starts: 4, adverts: [
    { id: "seis", kind: "drawers", text: "Seis metros dan para mucho", perDay: 1150, costs: 2600 }] },
  { id: "cerca", name: "Reformas cerca de ti", where: "Google", unread: [4], adverts: [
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
function dice(text) {
  let a = 2166136261;
  for (const letter of text) a = Math.imul(a ^ letter.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function arrivals(mean, roll) {
  const limit = Math.exp(-mean);
  let count = 0;
  for (let product = roll(); product > limit; product *= roll()) count++;
  return count;
}

function advertDays({ id, perDay, costs, later }, { starts = DAYS, ends = 0, turn = 0, unread = [] }, seed, ago) {
  const roll = dice(`${seed}/${id}`), days = [];
  for (let n = Math.min(starts, DAYS); n > ends; n--) {
    const date = ago(n), weekday = new Date(date).getUTCDay();
    const spend = Math.round(perDay * (weekday === 0 || weekday === 6 ? 0.8 : 1.08) * (0.88 + 0.24 * roll()));
    const price = n <= turn ? later : costs;
    const results = price === null ? 0 : arrivals(spend / price, roll);
    days.push(unread.includes(n) ? { date, spend: null, results: null } : { date, spend, results });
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

export function campaigns(today, seed, list) {
  const ago = n => new Date(Date.parse(today) - n * 864e5).toISOString().slice(0, 10);
  return list.map(campaign => {
    const { id, name, where, starts = 120, ends = 0 } = campaign;
    const adverts = campaign.adverts.map(advert => ({
      ...advert, format: advert.kind === "search" ? "search" : advert.format ?? "image",
      days: advertDays(advert, campaign, seed, ago),
    }));
    return { id, name, where, starts: ago(starts), ends: ends ? ago(ends + 1) : null, adverts, days: sum(adverts.map(advert => advert.days)) };
  });
}
