// Compare independently with the disposable server. Never include a header, link or raw page in an assertion.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, enter, prepareAgency } from "../test-support/company-with-adverts.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";

const start = await companyWithAdverts({ after });
const offset = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);
const KEY = "/api/panel-de-anuncios/_key/";

async function reference({ address, key }, today) {
  async function list(path, limit, range) {
    const query = new URLSearchParams({ limit });
    if (range) query.set("time_range", JSON.stringify(range));
    const result = [];
    for (;;) {
      const response = await fetch(address + "/act_100/" + path + "?" + query, { headers: { authorization: "Bearer " + key } });
      assert.equal(response.status, 200);
      const { data, paging } = await response.json();
      result.push(...data);
      if (!paging?.next) return result;
      query.set("after", paging.cursors.after);
    }
  }
  // Different page sizes from those of the way out.
  const ads = await list("ads", 3);
  const rows = await list("insights", 53, { since: offset(today, -35), until: offset(today, -1) });
  return ads.map(({ id, creative, adset, effective_status, campaign }) => {
    const days = [];
    for (let n = -35; n < 0; n++) {
      const date = offset(today, n);
      if (date < adset.start_time.slice(0, 10) || date > adset.end_time?.slice(0, 10)) continue;
      const row = rows.find(one => one.ad_id === id && one.date_start === date);
      days.push({ date, spend: row ? Math.round(+row.spend * 100) : null, results: row ? +row.actions[0].value : null });
    }
    const format = creative.video_id ? "video" : creative.object_story_spec ? "carousel" : "image";
    return { id, title: creative.title, campaign: campaign.name, stopped: effective_status === "PAUSED", format, days };
  });
}

test("all bakery cards and days match Meta across cuts, late figures, missing adverts and a throttled night", async t => {
  const meta = await inventedMeta(t);
  let today = "2026-12-30", hour = 1;
  const company = await start({ address: meta.address, day: () => today, now: () => new Date(today + "T00:00:00").setHours(hour) });
  t.after(company.close);
  const { lumbre } = await prepareAgency(company);
  const owner = await enter(company, "admin"), { night } = company;
  const admin = async (path, method, data) => {
    const result = await owner.api(KEY + path, method, data);
    assert.equal(result.status, 200);
    return result.body;
  };
  const manual = async state => assert.equal((await admin("read", "POST")).manual.state, state);
  const automatic = async state => {
    await night.round();
    assert.equal((await admin("me", "GET")).night.state, state);
  };
  const order = async name => {
    const response = await fetch(meta.address + "/" + name, { method: "POST" });
    assert.equal(response.status, 200);
    return response.json();
  };
  const list = (days = 30) => owner.get("adverts?where=Meta&days=" + days + "&client=" + lumbre);
  const rows = () => night.snapshots.prepare("SELECT * FROM days ORDER BY ad,date").all().map(row => ({ ...row }));
  const prior = () => rows().filter(row => row.date < offset(today, -35));
  const compare = async expected => {
    const { adverts, byDay, now, before, silent } = await list();
    const visible = expected.filter(ad => ad.days.some(day => day.date >= offset(today, -30)));
    assert.equal(silent, expected.length - visible.length);
    assert.equal(adverts.length, visible.length);
    assert.equal(before !== null, true);
    assert.deepEqual((await list(90)).adverts.map(card => card.text).sort(), expected.map(ad => ad.title).sort());
    let spent = 0, contacts = 0;
    for (const ad of visible) {
      const card = adverts.find(one => one.id.endsWith("-" + ad.id));
      assert.ok(card && card.id.startsWith("meta-"), ad.id);
      assert.deepEqual([card.text, card.stopped, card.format], [ad.title, ad.stopped, ad.format]);
      const { advert, campaign } = await owner.get("advert?id=" + card.id);
      assert.equal(campaign.name, ad.campaign);
      assert.deepEqual(advert.days, ad.days, ad.id);
      const period = ad.days.filter(day => day.date >= offset(today, -30));
      const known = period.filter(day => day.spend !== null);
      const total = field => known.length ? known.reduce((n, day) => n + day[field], 0) : null;
      assert.deepEqual([card.spent, card.results, card.missing], [total("spend"), total("results"), period.length - known.length]);
      spent += card.spent ?? 0;
      contacts += card.results ?? 0;
    }
    assert.deepEqual([now.spent, now.results], [spent, contacts]);
    for (const day of byDay) {
      const same = expected.flatMap(ad => ad.days.filter(row => row.date === day.date));
      const sum = field => same.reduce((n, row) => n + (row[field] ?? 0), 0);
      assert.deepEqual(day.Meta, { spent: sum("spend"), results: sum("results") }, day.date);
    }
  };

  assert.equal((await list()).adverts.length, 0);
  await admin("tie", "PUT", { network: "Meta", account: "100", client: lumbre, previous: null });
  await admin("me", "PUT", { key: meta.key });
  hour = 2;
  await automatic("read");
  const original = await reference(meta, today);
  await compare(original);
  const first = rows(), older = prior();
  assert.equal(first.filter(row => row.ad === "401").length, 90);
  assert.ok(older.length);
  const correction = await order("correct");
  assert.equal(correction.day, offset(today, -7));
  await order("fail");
  await manual("failed");
  assert.deepEqual(rows(), first);
  await compare(original);
  await meta.fixture({ interrupt: "read" });
  await manual("failed");
  assert.deepEqual(rows(), first);
  await compare(original);
  await manual("read");
  const changed = await reference(meta, today);
  await compare(changed);
  const amended = rows();
  assert.deepEqual(amended, first.map(row => row.ad === "401" && row.date === correction.day ? { ...row, spend: row.spend + 1000 } : row));
  await meta.fixture({ correct: 28 });
  await manual("read");
  await compare(await reference(meta, today));
  assert.deepEqual(prior(), older);
  assert.deepEqual(rows(), amended.map(row => row.ad === "401" && row.date === offset(today, -28) ? { ...row, spend: row.spend + 1000 } : row));

  const yesterday = rows();
  today = offset(today, 1);
  await meta.fixture({ interrupt: "ads" });
  await automatic("failed");
  assert.deepEqual(rows(), yesterday);
  await meta.fixture({ interrupt: "limit" });
  await automatic("limited");
  assert.deepEqual(rows(), yesterday);
  night.restart();
  hour++;
  await automatic("read");
  await compare(await reference(meta, today));
  assert.deepEqual(prior(), yesterday.filter(row => row.date < offset(today, -35)));

  const complete = rows();
  await meta.fixture({ mode: "missing" });
  await manual("read");
  const absent = (await list()).adverts.find(ad => ad.id.endsWith("-401"));
  assert.equal(absent.absent, today);
  assert.deepEqual(rows(), complete);
  await meta.fixture({ mode: "empty" });
  await manual("read");
  assert.ok((await list(90)).adverts.every(ad => ad.absent === today));
  assert.deepEqual(rows(), complete);
  today = offset(today, 1);
  await automatic("read");
  assert.ok((await list(90)).adverts.every(ad => ad.absent === offset(today, -1)));
  assert.deepEqual(rows(), complete);
  await meta.fixture({ mode: "complete" });
  await manual("read");
  assert.ok((await list()).adverts.every(ad => !ad.absent));
  await compare(await reference(meta, today));
});
