// The format and publication boundary installed by 2.0.2. Both versions use the same SQLite file.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { history } from "../deploy/adverts/server/history.mjs";
import { graph } from "../deploy/server/way-out/graph.mjs";
import { repeated } from "../deploy/server/way-out/way-out.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const { servidor: { salida } } = JSON.parse(readFileSync("deploy/adverts/oiksys-modulo.json"));
const tie = { id: "original", publication: "agreed", network: "Meta", account: "100", client: "bakery" };
const until = "2026-12-29", today = () => "2026-12-30";
const allDays = db => db.prepare("SELECT ad,date,spend,results,views,clicks,sales FROM days ORDER BY ad,date").all();

test("the old three queries, an interrupted migration, correction and a lost publication preserve the agreed days", async t => {
  const { address: origin, key } = await inventedMeta(t);
  const read = routes => graph({ origin, key, account: "100", repeated, salida: { ...salida, rutas: routes } });
  const old = read(salida.rutas.slice(0, 3));
  assert.equal(await old.verify(), "EUR");
  const { advert, days, image } = await old.read({ since: "2026-11-25", until });
  assert.equal(advert.id, "401");
  assert.equal(days.length, 35);
  const earlier = { date: "2026-11-24", spend: 100, results: 1, views: 500, clicks: 25, sales: 1250 };
  const report = { ad: "401", group: "300", campaign: "200", creative: "500", name: advert.campaign.name,
    title: advert.creative.title, body: advert.creative.body, stopped: false, days: [earlier, ...days.map(row =>
      ({ ...earlier, date: row.date_start, spend: Math.round(+row.spend * 100) }))] };
  const file = join(await tempDir(t, "adverts-upgrade-"), "adverts.db");
  let db = new DatabaseSync(file);
  t.after(() => db.close());
  db.exec(`CREATE TABLE snapshots (publication TEXT PRIMARY KEY, tie TEXT NOT NULL, network TEXT NOT NULL,
    account TEXT NOT NULL, client TEXT NOT NULL, report TEXT NOT NULL, picture BLOB NOT NULL)`);
  const insert = db.prepare("INSERT INTO snapshots VALUES(?,?,?,?,?,?,?)");
  for (const [id, data] of [["agreed", report], ["not-acknowledged", { ...report, ad: "402" }]])
    insert.run(id, tie.id, tie.network, tie.account, tie.client, JSON.stringify(data), Buffer.from(image, "base64"));

  let store = history(db, today);
  db.close();
  db = new DatabaseSync(file);
  store = history(db, today);
  assert.throws(() => store.load({ ...tie, client: "other" }, earlier.date));
  store.receive("/prune", { ties: [tie] });
  const before = allDays(db);
  assert.deepEqual(before.map(({ ad, ...day }) => day), report.days);
  assert.ok(before.every(row => row.ad === "401"));
  assert.equal(store.load(tie, earlier.date).reports.length, 1);
  assert.equal(db.prepare("SELECT count(*) n FROM batches").get().n, 0);

  const since = "2026-10-01", data = await read(salida.rutas).read({ since, until });
  const batch = { tie, publication: "new", since, until, data };
  const duplicate = structuredClone(batch);
  duplicate.data.at(-1).days.push(data[0].days[0]);
  assert.throws(() => store.receive("/read", duplicate));
  assert.deepEqual(allDays(db), before);
  store.receive("/read", batch);
  assert.deepEqual(allDays(db), before, "a cut after staging has not changed a day");
  store.receive("/prune", { ties: [tie] });
  assert.deepEqual(allDays(db), before);
  store.receive("/read", batch);
  const updated = { ...tie, publication: batch.publication };
  db.exec("CREATE TRIGGER cut BEFORE INSERT ON days WHEN NEW.ad='403' BEGIN SELECT RAISE(ABORT,'cut'); END");
  assert.throws(() => store.receive("/prune", { ties: [updated] }), /cut/);
  assert.deepEqual(allDays(db), before, "the middle of a batch rolls back as a whole");
  db.exec("DROP TRIGGER cut");
  db.close();
  db = new DatabaseSync(file);
  store = history(db, today);
  assert.equal(store.load(updated, since).reports.length, 11);
  const complete = allDays(db);
  assert.deepEqual(complete.filter(row => row.ad === "401" && row.date >= earlier.date), before);
  assert.equal(complete.filter(row => row.ad === "401").length, 90);

  // Simulate a missing last publication. The 35-day refresh must not erase the first 55 days.
  const lost = { ...tie, publication: "absent" };
  assert.throws(() => store.load(lost, since));
  store.receive("/prune", { ties: [lost] });
  const recent = "2026-11-25";
  store.receive("/read", { tie: lost, publication: "recovered", since: recent, until,
    data: await read(salida.rutas).read({ since: recent, until }) });
  const recovered = { ...tie, publication: "recovered" };
  store.receive("/prune", { ties: [recovered] });
  assert.deepEqual(allDays(db), complete);
  const correction = { before: recovered, id: "right", client: "other", publication: "corrected" };
  store.receive("/correct", correction);
  store.receive("/prune", { ties: [recovered] });
  assert.deepEqual(allDays(db), complete, "a lost acknowledgement for a correction keeps the original");
  store.receive("/correct", correction);
  const corrected = { ...tie, id: correction.id, client: correction.client, publication: correction.publication };
  store.receive("/prune", { ties: [corrected] });
  assert.throws(() => store.load(recovered, since));
  assert.deepEqual(allDays(db), complete);
  assert.deepEqual(db.prepare("SELECT DISTINCT tie FROM days").all().map(row => row.tie), [corrected.id]);
  store = history(db, () => "2028-10-02");
  store.receive("/prune", { ties: [corrected] });
  assert.ok(allDays(db).length > 0 && allDays(db).every(row => row.date >= "2026-10-03"));
});
