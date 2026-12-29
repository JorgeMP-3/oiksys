// The way out owns the publication decision. The panel owns the durable history of each assignment.
// An unacknowledged batch is never a source for the next one.
const dateAfter = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const check = ok => { if (!ok) throw Error(); };
const number = value => typeof value === "string" && /^[1-9]\d{0,24}$/.test(value);
const text = value => typeof value === "string" && value.trim() && value.length <= 2048;
const date = value => typeof value === "string" && dateAfter(value, 0) === value;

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

function normalize({ tie, since, until }, { advert, days, image }) {
  const { creative, campaign, starts, ends } = advert;
  check(advert.account_id === tie.account && [advert.id, advert.adset_id, creative.id, campaign.id].every(number)
    && text(creative.title) && text(creative.body) && text(campaign.name) && typeof image === "string" && image
    && ["image", "video", "carousel"].includes(creative.format) && ["ACTIVE", "PAUSED"].includes(advert.effective_status)
    && date(starts) && (!ends || date(ends) && ends >= starts));
  const rows = new Map();
  for (const row of days) {
    const day = row.date_start;
    check(row.ad_id === advert.id && row.account_id === tie.account && day === row.date_stop && date(day)
      && day >= since && day <= until && !rows.has(day));
    rows.set(day, { date: day, spend: amount(row.spend, true), results: action(row.actions, "lead"),
      views: amount(row.impressions), clicks: amount(row.clicks), sales: action(row.action_values, "purchase", true) });
  }
  // Only an actual row can replace a stored day. The panel fills never-read dates at display time.
  return { ad: advert.id, group: advert.adset_id, campaign: campaign.id, creative: creative.id, name: campaign.name,
    title: creative.title, body: creative.body, format: creative.format, stopped: advert.effective_status === "PAUSED",
    starts, ends, days: [...rows.values()], image };
}

export function history(db, today) {
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  function atomic(work) {
    db.exec("BEGIN IMMEDIATE");
    try { work(); db.exec("COMMIT"); }
    catch (error) { db.exec("ROLLBACK"); throw error; }
  }

  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS batches (publication TEXT PRIMARY KEY, tie TEXT NOT NULL, network TEXT NOT NULL,
      account TEXT NOT NULL, client TEXT NOT NULL, since TEXT NOT NULL, until TEXT NOT NULL, items TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS assignments (tie TEXT PRIMARY KEY, network TEXT NOT NULL, account TEXT NOT NULL,
      client TEXT NOT NULL, publication TEXT NOT NULL, since TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS adverts (tie TEXT REFERENCES assignments ON DELETE CASCADE,
      ad TEXT NOT NULL, report TEXT NOT NULL, picture BLOB NOT NULL, absent TEXT, since TEXT NOT NULL, PRIMARY KEY(tie,ad));
    CREATE TABLE IF NOT EXISTS days (tie TEXT REFERENCES assignments ON DELETE CASCADE, ad TEXT NOT NULL,
      date TEXT NOT NULL, spend INTEGER, results INTEGER, views INTEGER, clicks INTEGER, sales INTEGER,
      PRIMARY KEY(tie,ad,date));`);

  // Version 2 can leave several snapshots, even an unacknowledged one, for a single tie.
  // Import them separately. Only the ID in accounts.db can select one, also after a cut.
  if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='snapshots'").get()) atomic(() => {
    for (const row of db.prepare("SELECT * FROM snapshots").all()) {
      const report = JSON.parse(row.report), since = report.days[0]?.date ?? today(), until = report.days.at(-1)?.date ?? since;
      const item = { ...report, image: Buffer.from(row.picture).toString("base64"), format: "image", starts: since,
        ends: report.stopped ? until : null };
      run("INSERT INTO batches VALUES(?,?,?,?,?,?,?,?)", row.publication, row.tie, row.network, row.account,
        row.client, since, until, JSON.stringify([item]));
    }
    db.exec("DROP TABLE snapshots");
  });

  const saved = db.prepare("SELECT * FROM assignments WHERE tie=?");
  const pending = db.prepare("SELECT * FROM batches WHERE publication=?");
  const saveAdvert = db.prepare(`INSERT INTO adverts VALUES(?,?,?,?,NULL,?) ON CONFLICT(tie,ad) DO UPDATE SET
    report=excluded.report, picture=excluded.picture, absent=NULL, since=min(since,excluded.since)`);
  const saveDay = db.prepare("INSERT OR REPLACE INTO days VALUES(?,?,?,?,?,?,?,?)");
  const known = db.prepare(`SELECT 1 FROM days WHERE tie=? AND ad=? AND date>=?
    AND coalesce(spend,results,views,clicks,sales) IS NOT NULL LIMIT 1`);
  // A stopped advert may still be listed long after the previous owner paused it.
  // Only a day of the new assignment proves that it belongs to that client too.
  function belongs(tie, { ad, stopped, ends, days = [] }) {
    if (!tie.first || !stopped && (!ends || ends >= tie.first)) return true;
    return days.some(day => day.date >= tie.first && Object.hasOwn(day, "spend")) || !!known.get(tie.id, ad, tie.first);
  }
  const matches = (row, tie) => row.tie === tie.id && row.client === tie.client && row.network === tie.network && row.account === tie.account;

  // Called with a publication supplied by the way out, never one supplied by a browser.
  function publish(tie, required = true) {
    const current = saved.get(tie.id);
    if (current) {
      check(matches(current, tie));
      if (current.publication === tie.publication) return;
    }
    const batch = pending.get(tie.publication);
    if (!batch && !required) return; // A lost batch must not take the older rows with it.
    check(batch && matches(batch, tie));
    run(`INSERT INTO assignments VALUES(?,?,?,?,?,?) ON CONFLICT(tie) DO UPDATE SET
      publication=excluded.publication, since=min(since,excluded.since)`,
      tie.id, tie.network, tie.account, tie.client, tie.publication, batch.since);
    run("UPDATE adverts SET absent=? WHERE tie=? AND absent IS NULL", dateAfter(batch.until, 1), tie.id);
    for (const { ad, days, image, ...report } of JSON.parse(batch.items)) {
      if (!belongs(tie, { ad, days, ...report })) continue;
      saveAdvert.run(tie.id, ad, JSON.stringify(report), Buffer.from(image, "base64"), batch.since);
      for (const row of days) {
        // A pending 3.0.0 batch can still contain a date-only placeholder.
        if (Object.hasOwn(row, "spend")) saveDay.run(tie.id, ad, row.date, row.spend, row.results ?? null,
          row.views ?? null, row.clicks ?? null, row.sales ?? null);
      }
    }
    run("DELETE FROM batches WHERE publication=?", tie.publication);
  }

  function stage(input) {
    const { publication, tie, data, since, until } = input;
    check(tie.network === "Meta" && number(tie.account) && date(since) && date(until)
      && since <= until && since >= dateAfter(until, -89) && (!tie.first || since >= tie.first));
    if (tie.publication) publish(tie, false);
    const normalized = data.map(one => normalize(input, one));
    check(new Set(normalized.map(item => item.ad)).size === normalized.length);
    const items = normalized.filter(item => belongs(tie, item));
    run("INSERT INTO batches VALUES(?,?,?,?,?,?,?,?)", publication, tie.id, tie.network, tie.account,
      tie.client, since, until, JSON.stringify(items));
  }

  function correct({ before, id, client, publication }) {
    publish(before);
    run("INSERT INTO assignments SELECT ?,network,account,?,?,since FROM assignments WHERE tie=?",
      id, client, publication, before.id);
    run("INSERT INTO adverts SELECT ?,ad,report,picture,absent,since FROM adverts WHERE tie=?", id, before.id);
    run("INSERT INTO days SELECT ?,ad,date,spend,results,views,clicks,sales FROM days WHERE tie=?", id, before.id);
  }

  function prune({ ties }) {
    check(Array.isArray(ties));
    for (const tie of ties) publish(tie, false);
    run("DELETE FROM assignments WHERE tie NOT IN (SELECT value FROM json_each(?))", JSON.stringify(ties.map(tie => tie.id)));
    run("DELETE FROM batches");
    run("DELETE FROM days WHERE date < ?", dateAfter(today(), -730));
  }

  function load(tie, from) {
    const current = saved.get(tie.id);
    if (current?.publication !== tie.publication) atomic(() => publish(tie));
    else check(matches(current, tie));
    const records = db.prepare("SELECT ad,report,absent,picture,since FROM adverts WHERE tie=?").all(tie.id);
    const amounts = db.prepare("SELECT date,spend,results FROM days WHERE tie=? AND ad=? AND date>=? ORDER BY date");
    // Apply the same rule to rows published before this version, including picture lookups.
    const reports = records.map(({ report, ...row }) => ({ ...JSON.parse(report), ...row }))
      .filter(item => belongs(tie, item))
      .map(item => ({ ...item, days: amounts.all(tie.id, item.ad, from) }));
    return { since: saved.get(tie.id).since, reports };
  }

  return { load, receive: (path, body) => atomic(() => ({ "/read": stage, "/correct": correct, "/prune": prune })[path](body)) };
}
