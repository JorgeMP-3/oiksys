// The same portal, way out and Graph as the night test. Only selected returned rows change.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, enter, prepareAgency } from "../test-support/company-with-adverts.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";

const start = await companyWithAdverts({ after });
const KEY = "/api/panel-de-anuncios/_key/", API = "/api/panel-de-anuncios/v1/";
const offset = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);

async function rehearsal(t) {
  const { address, key, fixture } = await inventedMeta(t);
  const state = { today: "2026-12-29", change: () => true };
  const request = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const response = await request(url, options);
    if (!String(url).startsWith(address + "/act_100/") || !response.ok) return response;
    const page = await response.json();
    return Response.json({ ...page, data: page.data.filter(state.change) });
  });
  const company = await start({ address, day: () => state.today, now: () => new Date(state.today + "T03:00:00").getTime() });
  t.after(company.close);
  const { lumbre, timon } = await prepareAgency(company);
  const owner = await enter(company, "admin"), member = await enter(company, "member");
  const admin = async (path = "me", method = "GET", data) => {
    const response = await owner.api(KEY + path, method, data);
    assert.equal(response.status, 200);
    return response.body;
  };
  const assign = async (client, previous = null) => {
    const { tie } = await admin("tie", "PUT", { network: "Meta", account: "100", client, previous,
      ...(previous ? { reason: "transfer" } : {}) });
    return tie;
  };
  const connect = () => admin("me", "PUT", { key });
  const initial = await assign(lumbre);
  await connect();
  const archive = async (version, state) => {
    assert.equal((await owner.api("/api/admin/client-registry/" + lumbre, "PATCH", { version, state })).status, 200);
  };
  const read = async () => assert.equal((await admin("read", "POST")).manual.state, "read");
  const night = async (days, expected = "read") => {
    state.today = offset(state.today, days);
    await company.night.round();
    const recorded = company.night.accounts.prepare("SELECT state FROM readings WHERE kind='night'").get();
    assert.equal(recorded.state, expected);
  };
  const rows = ad => company.night.snapshots.prepare("SELECT date,spend,results FROM days WHERE ad=? ORDER BY date").all(ad);
  return { owner, member, admin, assign, connect, archive, initial, read, night, rows, fixture, state, timon };
}

for (const archived of [true, false]) test("a paused advert stays private when the account is " +
  (archived ? "transferred from an archived client" : "removed and assigned to someone else"), async t => {
  const { state, member, owner, initial, admin, archive, assign, connect, read, night, timon } = await rehearsal(t);
  state.change = row => {
    if (row.id === "407") row.effective_status = "PAUSED";
    return row.ad_id !== "407" || row.date_start <= "2026-11-30";
  };
  await read();
  assert.ok((await owner.get("adverts?days=90")).adverts.some(one => one.id.endsWith("-407")));
  if (archived) await archive(1, "archived");
  else await admin("tie", "DELETE", { previous: initial.id });
  const tie = await assign(timon, archived ? (await admin()).retire : null);
  if (!archived) await connect();
  await night(1);
  const id = "meta-" + tie.id + "-407", cards = () => member.get("adverts?days=90");
  const list = await cards();
  assert.deepEqual(list.adverts.map(one => one.id.slice(-3)).sort(), ["401", "402", "403", "404", "405", "406", "411"]);
  assert.equal(list.silent, 0);
  const sibling = await member.get("advert?id=meta-" + tie.id + "-406");
  assert.deepEqual(sibling.others, []);
  assert.equal((await member.get("campaign?id=" + sibling.campaign.id)).adverts.length, 1);
  for (const path of ["advert?id=", "picture?id="]) assert.equal((await member.api(API + path + id)).status, 404);
  assert.equal((await member.get("pictures?ids=" + id))[id], undefined);
  const resumed = state.today;
  state.change = row => row.ad_id !== "407" || row.date_start >= resumed;
  await night(1);
  assert.ok((await cards()).adverts.some(one => one.id === id && !one.stopped));
  assert.equal((await member.api(API + "picture?id=" + id)).status, 200);
  assert.deepEqual((await member.get("advert?id=" + id)).advert.days.filter(day => day.spend !== null).map(day => day.date), [resumed]);
});

test("each advert catches up independently after an empty list, a missing advert, a lost key and an archive", async t => {
  const { fixture, owner, admin, archive, connect, state, read, night, rows } = await rehearsal(t);
  await fixture({ mode: "empty" });
  await read();
  assert.equal((await owner.get("adverts")).waiting, "adverts");
  await fixture({ mode: "missing" });
  await read();
  assert.deepEqual([rows("401").length, rows("406").length], [0, 90]);
  const first = rows("406")[0];
  state.change = row => {
    if (row.ad_id === "406" && row.date_start === first.date) row.spend = "0.01";
    return true;
  };
  await fixture({ mode: "complete" });
  await read();
  assert.equal(rows("401").length, 90);
  assert.deepEqual(rows("406")[0], first, "another advert's long read cannot touch an old figure");
  const complete = n => assert.deepEqual(rows("401").map(row => row.date), Array.from({ length: n }, (_, i) => offset(state.today, i - n)));
  await admin("me", "DELETE");
  await night(50, "no_key");
  await connect();
  await read();
  complete(140);
  await archive(1, "archived");
  await night(50, "inactive");
  await archive(2, "active");
  await night(1);
  complete(191);
});

test("neither a missing daily row nor a changed schedule hides stored spend or rejects days outside the schedule", async t => {
  const { owner, state, read, rows, night } = await rehearsal(t);
  const look = async () => {
    const list = await owner.get("adverts?days=90");
    const card = list.adverts.find(one => one.id.endsWith("-406"));
    return [card.spent, card.missing, list.now.spent, list.now.results];
  };
  await read();
  const before = await look(), saved = rows("406");
  for (const [field, value] of [["start_time", "2026-11-20"], ["start_time", "2026-12-20"], ["end_time", "2026-12-10"]]) {
    state.change = row => {
      if (row.id === "406") row.adset[field] = value + "T00:00:00+0100";
      return row.ad_id !== "406" || row.date_start !== "2026-12-07";
    };
    await read();
    assert.deepEqual(await look(), before);
    assert.deepEqual(rows("406"), saved);
  }
  await night(35);
  assert.deepEqual(rows("406").slice(0, 90), saved, "the omitted day survives leaving the window");
});
