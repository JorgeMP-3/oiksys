// The calendar and the clients of this request, before night.mjs adds the read.
// Only the rehearsal agency opts in to the original sample cards and their pictures.
import { CLIENTS } from "./agency.mjs";
import { campaigns, DAYS } from "./figures.mjs";
import { picture } from "./scenes.mjs";

/** Today where the company is. The installer sets TZ. Only calendar dates are used after this point. */
export const localDay = (now = new Date()) => [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, "0")).join("-");

function example(client) {
  let n = 0;
  for (const letter of client) n = (n * 31 + letter.charCodeAt(0)) >>> 0;
  return CLIENTS[n % CLIENTS.length];
}

/** The example company can give a newly registered client the name of its invented advertiser. */
export function advertiser(client) {
  const { id, name } = example(client);
  return { id, name };
}

/** The only things reused between requests are the three invented histories for today. */
export function source(day = localDay, { sampleAgency = false } = {}) {
  const histories = new Map();
  let today;
  return (ids, readFromMeta = new Set()) => {
    const date = day();
    if (date !== today) { today = date; histories.clear(); }
    const dates = Array.from({ length: DAYS }, (_, i) => new Date(Date.parse(date) - (DAYS - i) * 864e5).toISOString().slice(0, 10));
    const pictures = new Map();
    const clients = ids.map(client => {
      if (!sampleAgency) return { id: client, target: 900, currency: "EUR", campaigns: [] };
      const { id, list, target, seed, site } = example(client);
      if (!histories.has(id)) histories.set(id, campaigns(date, seed, list));
      const visible = histories.get(id).filter(one => one.where !== "Meta" || !readFromMeta.has(client));
      return { id: client, target, currency: "EUR", campaigns: visible.map(one => {
        const key = `${client}-${one.id}`;
        return { ...one, id: key, adverts: one.adverts.map(advert => {
          const id = `${key}-${advert.id}`, available = advert.kind !== null && advert.format !== "search";
          if (available) pictures.set(id, advert);
          return { id, text: advert.text, body: advert.body, button: advert.button ?? null, format: advert.format,
            picture: available, site, starts: one.starts, ends: one.ends, days: advert.days };
        }) };
      }) };
    });
    return { dates, invented: true, clients, picture(id) {
      const advert = pictures.get(id);
      return advert && { type: "image/svg+xml", bytes: Buffer.from(picture({ ...advert, id })) };
    } };
  };
}
