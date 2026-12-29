// The school has no sample agency. Compare the panel with the private fixture independently of the reader.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { PNG } from "pngjs";
import { companyWithAdverts, enter } from "../test-support/company-with-adverts.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";

const start = await companyWithAdverts({ after }, { own: { name: "Siete Notas",
  clientNoun: { singular: "alumno", plural: "alumnos", gender: "m" } } });
const KEY = "/api/panel-de-anuncios/_key/", API = "/api/panel-de-anuncios/v1/";
const offset = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);

test("only the school sees its six adverts, their pictures and all ninety days of the account", async t => {
  const { address, key } = await inventedMeta(t, "700");
  let today = "2026-12-29", hour = 1;
  const company = await start({ address, day: () => today, now: () => new Date(today + "T00:00:00").setHours(hour) });
  t.after(company.close);
  const owner = await enter(company, "admin"), member = await enter(company, "member");
  const create = async name => (await owner.api("/api/admin/client-registry", "POST", { name })).body.id;
  const school = await create("La escuela"), student = await create("Alumno de violín");
  await owner.give(...["adverts", "clientes"].map(app => ({ kind: "rol", role: "member", app, action: "leer", clients: [student] })),
    { kind: "rol", role: "admin", app: "adverts", action: "leer", clients: "*" });
  const empty = await member.get("adverts");
  assert.deepEqual([empty.waiting, empty.clients, empty.adverts], ["account", [student], []]);
  assert.equal((await owner.api(KEY + "tie", "PUT", { network: "Meta", account: "700", client: school, previous: null })).status, 200);
  assert.equal((await owner.api(KEY + "me", "PUT", { key })).status, 200);
  const get = path => fetch(address + path, { headers: { authorization: "Bearer " + key } });
  assert.equal((await get("/act_100")).status, 404);
  assert.equal((await owner.api(KEY + "read", "POST")).body.manual.state, "read");
  assert.deepEqual(await member.get("adverts"), empty);
  const list = (days = 30) => owner.get("adverts?days=" + days);
  const first = await list();
  assert.equal(first.adverts.length, 6);
  assert.deepEqual(first.networks, ["Meta"]);
  assert.equal((await owner.get("adverts?client=" + student)).adverts.length, 0);
  assert.deepEqual((await owner.get("cliente?client=" + student)).items, []);
  const campaigns = await owner.get("campaigns");
  assert.deepEqual(campaigns.running.map(one => one.group), ["look", "good", "good", "good"]);
  assert.equal(campaigns.running[0].name, "Audición de enero");
  assert.deepEqual(campaigns.stopped.map(one => [one.name, one.group]), [["Regala música", "good"]]);
  assert.ok([...campaigns.running, ...campaigns.stopped].every(one => one.target === 900));
  // The reader uses pages of 4 and 100. Compare across different page boundaries.
  async function all(path, limit, range) {
    const query = new URLSearchParams({ limit });
    if (range) query.set("time_range", JSON.stringify(range));
    const result = [];
    for (;;) {
      const response = await get("/act_700/" + path + "?" + query);
      assert.equal(response.status, 200);
      const { data, paging } = await response.json();
      result.push(...data);
      if (!paging) return result;
      query.set("after", paging.cursors.after);
    }
  }
  const ads = await all("ads", 3);
  assert.equal(ads.length, 6);
  const images = await owner.get("pictures?ids=" + first.adverts.map(one => one.id));
  const names = ["choir", "piano", "guitar", "recital", "children", "gift"];
  for (const [i, ad] of ads.entries()) {
    const card = first.adverts.find(one => one.id.endsWith("-" + ad.id));
    const { advert, campaign } = await owner.get("advert?id=" + card.id);
    assert.deepEqual([card.client, card.where, card.text, advert.body, campaign.name],
      [school, "Meta", ad.creative.title, ad.creative.body, ad.campaign.name]);
    assert.equal(card.format, ["image", "image", "carousel", "image", "video", "image"][i]);
    assert.equal(card.stopped, i === 5);
    const expected = name => readFileSync("samples/ads/invented-meta/school/" + name + ".png");
    const picture = async url => Buffer.from(await (await fetch(url)).arrayBuffer());
    const raw = expected(names[i]);
    assert.ok(raw.equals(await picture(ad.creative.image_url)));
    if (i === 2) assert.ok(expected("piano").equals(await picture(ad.creative.object_story_spec.link_data.child_attachments[1].picture)));
    const decoded = PNG.sync.read(Buffer.from(images[card.id].split(",")[1], "base64"));
    assert.deepEqual([decoded.width, decoded.height], [600, 600]);
    assert.ok(decoded.data.equals(PNG.sync.read(raw).data));
    for (const path of ["advert?id=" + card.id, "picture?id=" + card.id, "campaign?id=" + campaign.id])
      assert.equal((await member.api(API + path)).status, 404);
    assert.equal((await member.get("pictures?ids=" + card.id))[card.id], undefined);
  }
  const compare = async () => {
    const rows = [];
    for (let n = -90; n < 0; n += 30)
      rows.push(...await all("insights", 71, { since: offset(today, n), until: offset(today, n + 29) }));
    const expected = rows.map(row => ({ ad: row.ad_id, date: row.date_start, spend: Math.round(+row.spend * 100), results: +row.actions[0].value }));
    const saved = company.night.snapshots.prepare("SELECT ad,date,spend,results FROM days WHERE date>=? ORDER BY date,ad").all(offset(today, -90));
    assert.deepEqual(saved.map(day => ({ ...day })), expected);
    const total = part => [part.reduce((sum, day) => sum + day.spend, 0), part.reduce((sum, day) => sum + day.results, 0)];
    const { now, before, adverts } = await list();
    assert.ok(now.spent > 47000 && now.spent < 53000 && now.cost >= 500 && now.cost <= 900);
    assert.deepEqual([before.spent, before.results], total(expected.filter(day => day.date >= offset(today, -60) && day.date < offset(today, -30))));
    const full = await list(90);
    assert.equal(full.byDay.length, 90);
    for (const day of full.byDay)
      assert.deepEqual([day.Meta.spent, day.Meta.results], total(expected.filter(row => row.date === day.date)));
    for (const card of adverts) {
      const days = expected.filter(row => card.id.endsWith("-" + row.ad));
      const { advert } = await owner.get("advert?id=" + card.id);
      assert.deepEqual(advert.days, days.filter(row => row.date >= offset(today, -35)).map(({ ad, ...day }) => day));
      assert.deepEqual([card.spent, card.results], total(days.filter(row => row.date >= offset(today, -30))));
    }
  };
  await compare();
  today = "2026-12-30";
  company.night.restart();
  await company.night.round();
  assert.equal((await owner.api(KEY + "me")).body.night, null);
  hour = 2;
  await company.night.round();
  assert.equal((await owner.api(KEY + "me")).body.night.state, "read");
  await compare();
});
