// The installed company's real portal, private application listener, way out and Python Graph. All on loopback.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, enter, prepareAgency } from "../test-support/company-with-adverts.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";

const start = await companyWithAdverts({ after });
const KEY = "/api/panel-de-anuncios/_key/", API = "/api/panel-de-anuncios/v1/";

test("a night without a person, transfers, corrections, gaps, currency and cuts", async t => {
  const { address, key, fixture } = await inventedMeta(t);
  let date = "2026-12-29", hour = 1;
  const company = await start({ address, day: () => date, now: () => new Date(date + "T00:00:00").setHours(hour) });
  t.after(company.close);
  const { night } = company;
  const { lumbre: bakery, timon: school, brizal } = await prepareAgency(company);
  const owner = await enter(company, "admin"), member = await enter(company, "member");
  const noKey = body => assert.ok(!JSON.stringify(body).includes(key), "no credential in the answer");
  const admin = async (path = "me", method = "GET", data, expected = 200) => {
    const { status, body } = await owner.api(KEY + path, method, data);
    noKey(body);
    assert.equal(status, expected, method + " " + path + " " + body.error?.code);
    return body;
  };
  const assign = (client, previous = null, reason) => admin("tie", "PUT", { account: "100", network: "Meta", client, previous, reason });
  const read = () => admin("read", "POST");
  const before = await member.get("adverts"), all = await owner.get("adverts");
  for (const [path, method] of [["me", "GET"], ["me", "PUT"], ["me", "DELETE"], ["tie", "PUT"], ["read", "POST"]])
    assert.equal((await member.api(KEY + path, method, method === "GET" ? undefined : { key })).status, 403);
  await admin("me", "PUT", { key }, 409);
  await night.round();
  assert.equal((await fixture()).reads, 0);
  const tie = (await assign(bakery)).tie;
  await admin("me", "PUT", { key: key.slice(1) }, 422);
  assert.ok((await admin("me", "PUT", { key })).until);
  // Neither the service credential nor the public listener starts a read, not even for a declared route.
  const calls = (await fixture()).reads;
  await admin("read", "POST", { account: "101", fields: "business" }, 422);
  await admin("read?fields=business", "POST", undefined, 404);
  assert.equal((await fetch(night.exit + "/_account")).status, 401);
  for (const path of ["/out/act_100", "/out/act_100/ads?fields=business", "/_account", "/_accounts", "/read"])
    assert.equal((await night.service(path)).status, 403);
  assert.equal((await night.service("/api/panel-de-anuncios/_key/read", "POST")).status, 401);
  assert.equal((await fetch(night.destination + "/read", { method: "POST" })).status, 403);
  assert.equal((await owner.api(API + "read", "POST")).status, 404);
  await night.round();
  assert.equal((await fixture()).reads, calls);
  hour = 2;
  await night.round();
  await night.round();
  assert.equal((await admin()).night.state, "read");
  assert.equal((await fixture()).reads - calls, 8, "one account, one advert and six pages, once");
  assert.equal((await fixture()).pictures, 1);
  const panel = await owner.get("adverts"), extra = panel.adverts.find(one => one.id.startsWith("meta-"));
  noKey(panel);
  assert.equal(panel.adverts.length, all.adverts.length + 1);
  assert.deepEqual([extra.client, extra.spent, extra.results, extra.missing], [bakery, 3585, 30, 0]);
  assert.equal(panel.now.spent, all.now.spent + 3585);
  assert.equal(panel.now.results, all.now.results + 30);
  const open = await owner.get("advert?id=" + extra.id);
  assert.equal(open.advert.days.length, 35);
  assert.deepEqual(open.advert.days.at(-1), { date: "2026-12-28", spend: 134, results: 1 });
  const block = await owner.get("cliente?client=" + bakery);
  assert.equal(block.items.length, 3);
  assert.equal(block.client_id, bakery);
  const picture = "picture?id=" + extra.id, batch = "pictures?ids=" + extra.id;
  assert.ok((await owner.get(batch))[extra.id].startsWith("data:image/png;base64,"));
  assert.equal((await owner.api(API + picture)).status, 200);
  assert.deepEqual(await member.get("adverts"), before);
  for (const path of [picture, "campaign?id=" + open.campaign.id, "advert?id=" + extra.id, "cliente?client=" + bakery])
    assert.equal((await member.api(API + path)).status, 404);
  assert.equal((await member.get(batch))[extra.id], undefined);
  const saved = () => night.snapshots.prepare("SELECT * FROM snapshots").all();
  const first = saved()[0], report = JSON.parse(first.report);
  noKey(first);
  assert.ok(!first.report.includes("pictures/"));
  assert.deepEqual([first.network, first.account, first.client, report.ad, report.campaign, report.group, report.creative],
    ["Meta", "100", bakery, "401", "200", "300", "500"]);
  assert.deepEqual(report.days[0], { date: "2026-11-24", spend: 100, results: 1, views: 500, clicks: 25, sales: 1250 });

  date = "2026-12-30";
  await fixture({ interrupt: "read" });
  await night.round();
  assert.equal((await admin()).night.state, "failed");
  assert.deepEqual(saved(), [first]);
  assert.equal((await owner.get("advert?id=" + extra.id)).advert.days.at(-1).spend, null);
  await fixture({ mode: "dollars" });
  assert.equal((await read()).manual.state, "currency");
  assert.ok((await owner.get("adverts")).adverts.length > 1);
  assert.deepEqual(saved(), [first]);
  await fixture({ mode: "gap" });
  const retried = await read();
  assert.equal(retried.manual.state, "read");
  assert.equal(retried.night.state, "failed", "a manual retry does not disguise a failed night");
  assert.deepEqual((await owner.get("advert?id=" + extra.id)).advert.days[12], { date: "2026-12-07", spend: null, results: null });
  await fixture({ mode: "complete" });
  // An unacknowledged staging write is invisible. Recovery reports the cut and removes the orphan.
  night.accounts.exec("UPDATE readings SET state='reading' WHERE kind='manual'");
  night.snapshots.exec("INSERT INTO snapshots SELECT 'orphan',tie,network,account,client,'{}',picture FROM snapshots LIMIT 1");
  night.restart();
  assert.equal((await admin()).manual.state, "cut");
  assert.equal((await owner.get("advert?id=" + extra.id)).advert.days[12].spend, null);
  await night.round();
  assert.equal(saved().length, 1);

  const changed = await assign(school, tie.id, "transfer");
  assert.equal(changed.tie.first, date);
  assert.equal((await read()).manual.state, "tomorrow");
  assert.equal((await member.api(API + picture)).status, 404);
  assert.equal((await owner.api(API + picture)).status, 200, "the previous client keeps its own past");
  date = "2026-12-31";
  await night.round();
  const current = (await member.get("adverts")).adverts.find(one => one.id.startsWith("meta-"));
  assert.equal(current.client, school);
  assert.notEqual(current.id, extra.id);
  assert.deepEqual((await member.get("advert?id=" + current.id)).advert.days, [{ date: "2026-12-30", spend: 134, results: 1 }]);
  assert.equal((await member.api(API + picture)).status, 404);
  // Take this client away in the same session, then give back the original role.
  const access = clients => owner.give({ kind: "persona", user_id: member.id, app: "adverts", action: "leer", clients });
  await access([brizal]);
  for (const path of ["advert?id=", "picture?id="]) assert.equal((await member.api(API + path + current.id)).status, 404);
  assert.equal((await member.get("adverts")).adverts.some(one => one.id === current.id), false);
  await access(null);
  assert.equal((await member.api(API + "picture?id=" + current.id)).status, 200);
  const fixed = await assign(bakery, changed.tie.id, "correction");
  assert.equal((await member.api(API + "picture?id=" + current.id)).status, 404);
  assert.equal((await owner.api(API + "advert?id=" + current.id)).status, 404);
  assert.equal(saved().some(one => one.client === school), false);
  assert.equal((await read()).manual.state, "read");
  assert.equal((await owner.get("adverts")).adverts.filter(one => one.id.startsWith("meta-")).length, 2);
  assert.equal((await member.get("adverts")).adverts.some(one => one.id.startsWith("meta-")), false);

  const registry = "/api/admin/client-registry/" + bakery;
  assert.equal((await owner.api(registry, "PATCH", { version: 1, state: "archived" })).status, 200);
  const reads = (await fixture()).reads;
  assert.equal((await read()).manual.state, "inactive");
  date = "2027-01-01";
  await night.round();
  assert.equal((await admin()).night.state, "inactive");
  assert.equal((await fixture()).reads, reads);
  assert.equal((await owner.api(API + picture)).status, 404);
  await admin("tie", "DELETE", { previous: fixed.tie.id });
  assert.equal((await admin()).until, null);
  assert.equal((await admin()).pending.length, 1);
  assert.equal((await fixture()).reads, reads);
});
