// The only writer is the way out, on a separate port. A delivery is invisible until the way out
// publishes its ID. A cut before that leaves the previous complete delivery in service.
import { localDay, source } from "./source.mjs";

const MAX = 2 * 1024 * 1024, RETENTION = 730;
const dateAfter = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const check = ok => { if (!ok) throw Error(); };
const number = value => typeof value === "string" && /^[1-9]\d{0,24}$/.test(value);
const text = value => typeof value === "string" && value.trim() && value.length <= 2048;
const unknown = date => ({ date, spend: null, results: null, views: null, clicks: null, sales: null });

function amount(value, cents = false) {
  if (value == null) return null;
  check(typeof value === "string" && (cents ? /^\d{1,9}(?:\.\d{1,2})?$/ : /^\d{1,9}$/).test(value));
  return cents ? Math.round(Number(value) * 100) : Number(value);
}
function action(list, kind, cents) {
  const values = (list ?? []).filter(one => one.action_type === kind);
  check(values.length <= 1);
  return amount(values[0]?.value, cents);
}

function history({ tie, data, since, until }, before) {
  const { advert, days } = data, { creative, campaign } = advert;
  check(tie.network === "Meta" && number(tie.account) && advert.account_id === tie.account
    && [advert.id, advert.adset_id, creative.id, campaign.id].every(number)
    && text(creative.title) && text(creative.body) && text(campaign.name)
    && ["ACTIVE", "PAUSED"].includes(advert.effective_status));
  check(since <= until && since >= dateAfter(until, -34) && (!tie.first || since >= tie.first));
  const rows = new Map();
  for (const row of days) {
    const date = row.date_start;
    check(row.ad_id === advert.id && row.account_id === tie.account && date === row.date_stop
      && date >= since && date <= until && dateAfter(date, 0) === date && !rows.has(date));
    const spend = amount(row.spend, true), results = action(row.actions, "lead");
    // The panel judges a day only with both figures. Store the other metrics even for an incomplete day.
    rows.set(date, { date, spend, results, views: amount(row.impressions), clicks: amount(row.clicks),
      sales: action(row.action_values, "purchase", true) });
  }
  const earlier = before?.ad === advert.id ? before.days.filter(one => one.date < since && one.date > dateAfter(until, -RETENTION)) : [];
  for (let date = since; date <= until; date = dateAfter(date, 1)) earlier.push(rows.get(date) ?? unknown(date));
  return { ad: advert.id, group: advert.adset_id, campaign: campaign.id, creative: creative.id, name: campaign.name,
    title: creative.title, body: creative.body, stopped: advert.effective_status === "PAUSED", days: earlier };
}

export function nightStore(db, { authorization, wayOut = "http://way-out:8082", day = localDay }) {
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS snapshots (publication TEXT PRIMARY KEY, tie TEXT NOT NULL, network TEXT NOT NULL,
      account TEXT NOT NULL, client TEXT NOT NULL, report TEXT NOT NULL, picture BLOB NOT NULL);`);
  const reports = db.prepare("SELECT report FROM snapshots WHERE publication=? AND tie=? AND network=? AND account=? AND client=?");
  const lookup = (tie, allowMissing = false) => {
    const row = reports.get(tie.publication, tie.id, tie.network, tie.account, tie.client);
    if (!row && allowMissing) return null;
    check(row);
    return JSON.parse(row.report);
  };

  function store(input) {
    const { publication, tie, data } = input;
    const report = history(input, tie.publication ? lookup(tie, true) : null);
    db.prepare("INSERT INTO snapshots VALUES(?,?,?,?,?,?,?)").run(publication, tie.id, tie.network,
      tie.account, tie.client, JSON.stringify(report), Buffer.from(data.image, "base64"));
  }

  async function receive(req, res) {
    if (req.method !== "POST" || !["/read", "/prune", "/correct"].includes(req.url) || req.headers.authorization !== authorization
      || req.headers["x-oiksys-identity"]) return res.writeHead(403).end();
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        check((size += chunk.length) <= MAX);
        chunks.push(chunk);
      }
      const input = JSON.parse(Buffer.concat(chunks));
      if (req.url === "/read") store(input);
      else if (req.url === "/correct") {
        // Keep the entire stored window, including days that Graph will no longer return.
        const { before, publication, id, client } = input;
        const copied = db.prepare(`INSERT INTO snapshots
          SELECT ?,?,network,account,?,report,picture FROM snapshots
          WHERE publication=? AND tie=? AND network=? AND account=? AND client=?`)
          .run(publication, id, client, before.publication, before.id, before.network, before.account, before.client);
        check(copied.changes === 1);
      } else {
        check(Array.isArray(input.keep) && input.keep.every(id => typeof id === "string"));
        db.prepare("DELETE FROM snapshots WHERE publication NOT IN (SELECT value FROM json_each(?))").run(JSON.stringify(input.keep));
        // Transferred and disconnected accounts receive no fresh reports to roll the window forward.
        const first = dateAfter(day(), -RETENTION);
        for (const row of db.prepare("SELECT publication, report FROM snapshots").all()) {
          const report = JSON.parse(row.report);
          if (report.days[0]?.date < first) {
            report.days = report.days.filter(one => one.date >= first);
            db.prepare("UPDATE snapshots SET report=? WHERE publication=?").run(JSON.stringify(report), row.publication);
          }
        }
      }
      res.writeHead(204).end();
    } catch { res.writeHead(503).end(); }
  }

  const sample = source(day);
  async function figures(ids) {
    const result = sample(ids);
    if (!ids.length) return result;
    const response = await fetch(wayOut + "/_publications", { headers: { authorization }, redirect: "error", signal: AbortSignal.timeout(2500) });
    check(response.status === 200);
    const { publications } = await response.json();
    check(Array.isArray(publications));
    const { dates, clients, picture } = result, pictures = new Map();
    for (const tie of publications) {
      const client = clients.find(one => one.id === tie.client);
      if (!client || tie.last && tie.last < dates[0]) continue;
      const report = lookup(tie);
      if (!report.days.length) continue;
      const starts = report.days[0].date;
      const amounts = new Map(report.days.map(one => [one.date, one]));
      const days = dates.filter(date => date >= starts && (!tie.last || date <= tie.last)).map(date => {
        const one = amounts.get(date);
        return one && one.spend !== null && one.results !== null
          ? { date, spend: one.spend, results: one.results } : { date, spend: null, results: null };
      });
      const ends = tie.last ?? (report.stopped ? report.days.at(-1).date : null);
      const prefix = "meta-" + tie.id + "-", id = prefix + report.ad;
      pictures.set(id, tie.publication);
      client.campaigns.push({ id: prefix + report.campaign, name: report.name, where: tie.network, starts, ends, days,
        adverts: [{ id, text: report.title, body: report.body, format: "image", picture: true, button: null, starts, ends, days }] });
    }
    result.picture = id => {
      if (!pictures.has(id)) return picture(id);
      const row = db.prepare("SELECT picture FROM snapshots WHERE publication=?").get(pictures.get(id));
      return row && { type: "image/png", bytes: Buffer.from(row.picture) };
    };
    return result;
  }

  return { receive, figures };
}
