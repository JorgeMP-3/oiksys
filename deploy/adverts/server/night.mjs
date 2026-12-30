// The only writer is the way out, on a separate port. A delivery is invisible until the way out
// publishes its ID. A cut before that leaves the previous complete delivery in service.
import { history } from "./history.mjs";
import { localDay, source } from "./source.mjs";

const MAX = 12 * 1024 * 1024;

// Unlike the original examples, adverts of a campaign may start and end on different days.
function total(adverts) {
  const sums = new Map();
  for (const advert of adverts) for (const { date, spend, results } of advert.days) {
    const row = sums.get(date) ?? { date, spend: 0, results: 0 };
    if (spend === null) row.spend = row.results = null;
    else if (row.spend !== null) { row.spend += spend; row.results += results; }
    sums.set(date, row);
  }
  return [...sums.values()].sort((a, b) => a.date.localeCompare(b.date));
}

function addAccount(client, dates, pictures, tie, { since, reports }) {
  const groups = new Map(), prefix = "meta-" + tie.id + "-";
  for (const report of reports) {
    // A change to the ad set's schedule cannot hide a day already reported for this assignment.
    const first = report.days[0]?.date, last = report.days.at(-1)?.date;
    const start = first < report.starts ? first : report.starts;
    const starts = start < since ? since : start;
    const end = report.ends && last > report.ends ? last : report.ends;
    const ended = end && end <= dates.at(-1) ? end : null;
    const ends = ended && (!tie.last || ended < tie.last) ? ended : tie.last;
    const amounts = new Map(report.days.map(one => [one.date, one]));
    const days = dates.filter(date => date >= starts && (!ends || date <= ends)).map(date => {
      const row = amounts.get(date);
      return row && row.spend !== null && row.results !== null
        ? { date, spend: row.spend, results: row.results } : { date, spend: null, results: null };
    });
    const id = prefix + report.ad;
    pictures.set(id, { type: "image/png", bytes: Buffer.from(report.picture) });
    const campaign = prefix + report.campaign;
    if (!groups.has(campaign)) groups.set(campaign, { id: campaign, name: report.name, where: tie.network, adverts: [] });
    const group = groups.get(campaign);
    if (!report.absent) group.name = report.name;
    group.adverts.push({ id, text: report.title, body: report.body, format: report.format, picture: true, button: null,
      starts, ends, days, since: report.since, absent: report.absent, paused: report.stopped });
  }
  for (const group of groups.values()) {
    const { adverts } = group;
    const starts = adverts.map(one => one.starts).sort()[0];
    const ends = adverts.every(one => one.ends) ? adverts.map(one => one.ends).sort().at(-1) : null;
    client.campaigns.push({ ...group, starts, ends, days: total(adverts) });
  }
}

export function nightStore(db, { authorization, wayOut = "http://way-out:8082", day = localDay, sampleAgency = false }) {
  const store = history(db, day);
  async function receive(req, res) {
    if (req.method !== "POST" || !["/read", "/prune", "/correct"].includes(req.url) || req.headers.authorization !== authorization
      || req.headers["x-oiksys-identity"]) return res.writeHead(403).end();
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        if ((size += chunk.length) > MAX) throw Error();
        chunks.push(chunk);
      }
      store.receive(req.url, JSON.parse(Buffer.concat(chunks)));
      res.writeHead(204).end();
    } catch { res.writeHead(503).end(); }
  }

  const initial = source(day, { sampleAgency });
  async function figures(ids) {
    if (!ids.length) return initial(ids);
    const response = await fetch(wayOut + "/_publications", { headers: { authorization }, redirect: "error", signal: AbortSignal.timeout(2500) });
    if (response.status !== 200) throw Error();
    const { publications } = await response.json();
    if (!Array.isArray(publications)) throw Error();
    // A transfer can replace the example cards of a different client. Suppress their picture routes too.
    const result = initial(ids, new Set(publications.map(tie => tie.client)));
    const { dates, clients, picture } = result, pictures = new Map();
    for (const tie of publications) {
      const client = clients.find(one => one.id === tie.client);
      if (!client || tie.last && tie.last < dates[0]) continue;
      client.read = true;
      addAccount(client, dates, pictures, tie, store.load(tie, dates[0]));
    }
    result.picture = id => pictures.get(id) ?? picture(id);
    return result;
  }

  return { receive, figures };
}
