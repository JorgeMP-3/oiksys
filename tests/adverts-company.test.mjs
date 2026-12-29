// The portal, its sessions and client permissions, the gateway of the example, and the real application.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, enter, withBakery } from "../test-support/company-with-adverts.mjs";

const start = await companyWithAdverts({ after });
const PAGE = "/panel-de-anuncios/", API = "/api" + PAGE + "v1/";
const grant = (role, clients, app = "adverts") => ({ kind: "rol", role, app, action: "leer", clients });

test("the other person's list, totals, days, details and pictures are exactly those of their own client, even after a cut", async t => {
  const { company, owner, clients: { lumbre: bakery, timon: school } } = await withBakery(t, start);
  const member = await enter(company, "member");
  assert.equal((await owner.get("adverts")).clients.length, 3);
  assert.equal((await member.get("adverts")).clients.includes(bakery), false);
  // Narrow the panel alone. Both people still have a longer list in the directory.
  await owner.give(grant("admin", [bakery, school]), grant("member", [school]));
  for (const path of ["adverts?", "adverts?days=7&state=stopped", "adverts?days=90&order=cheapest", "adverts?where=Google&state=running",
    "adverts?where=Meta&order=newest", "campaigns?", "campaigns?where=Google"]) {
    const mine = await member.get(path), chosen = await owner.get(path + "&client=" + school);
    assert.deepEqual(chosen.clients.sort(), [school, bakery].sort());
    assert.deepEqual(mine, { ...chosen, clients: [school] }, path);
    assert.ok(!JSON.stringify(mine).includes(bakery), path);
  }

  const one = async id => (await owner.get("adverts?client=" + id)).adverts.find(ad => ad.picture && !ad.stopped && ad.where === "Meta");
  const seen = await one(school), hidden = await one(bakery);
  const campaign = (await owner.get("advert?id=" + hidden.id)).campaign;
  const open = await member.get("advert?days=7&id=" + seen.id);
  assert.ok(open.others.length > 0 && open.others.every(card => card.client === school && card.id !== seen.id));
  for (const path of ["advert?days=7&id=" + seen.id, "campaign?days=7&id=" + open.campaign.id, "picture?id=" + seen.id])
    assert.deepEqual(await member.get(path), await owner.get(path));
  const batch = "pictures?ids=" + [seen.id, hidden.id, ...Array.from({ length: 58 }, (_, n) => "absent" + n)].join(",");
  assert.deepEqual(await member.get(batch), await owner.get("pictures?ids=" + seen.id));
  assert.ok((await owner.get(batch))[hidden.id].startsWith("data:image/png;base64,"));

  const absent = async (who, path) => {
    const response = await who.api(API + path);
    assert.deepEqual(response, { status: 404, location: null, body: { error: { code: "not_found" } } }, path);
  };
  const hiddenPaths = ["picture?id=" + hidden.id, "advert?id=" + hidden.id, "campaign?id=" + campaign.id,
    "adverts?client=" + bakery, "campaigns?client=" + bakery];
  for (const path of hiddenPaths) {
    await absent(member, path);
    await absent(member, path.replace(bakery, "cl_absent"));
  }
  // The very next request still uses the same session and may have the old pass.
  // The first owner of a company has «Clientes» in their own name, which counts before their role.
  await owner.give({ kind: "persona", user_id: owner.id, app: "clientes", action: "leer", clients: [school] });
  for (const path of hiddenPaths) await absent(owner, path);
  for (const path of ["adverts", "campaigns", batch]) assert.deepEqual(await owner.get(path), await member.get(path));
});

test("no session, no permission, no client in the company and no active client of one's own", async t => {
  const company = await start();
  t.after(company.close);
  assert.equal((await fetch(company.address + API + "adverts")).status, 401);
  const owner = await enter(company, "admin"), member = await enter(company, "member");
  assert.equal((await member.api(PAGE, "GET", undefined, { accept: "text/html" })).location, "/_shell/sin-acceso/adverts/");
  assert.deepEqual((await member.api(API + "adverts")).body, { error: { code: "forbidden" } });
  await owner.give(grant("member", "*"), grant("member", "*", "clientes"));
  const empty = await member.get("adverts");
  assert.deepEqual([empty.waiting, empty.clients, empty.adverts], ["company", [], []]);
  const registry = "/api/admin/client-registry";
  const { id, version } = (await owner.api(registry, "POST", { name: "Escuela de ejemplo" })).body;
  await owner.give(grant("member", [id]));
  const before = await member.get("adverts");
  assert.deepEqual([before.clients, before.adverts, before.networks, before.waiting], [[id], [], [], "account"]);
  const campaigns = await member.get("campaigns");
  assert.deepEqual([campaigns.running, campaigns.stopped, campaigns.waiting], [[], [], "account"]);
  assert.deepEqual((await member.get("cliente?client=" + id)).items, []);
  assert.equal((await owner.api(registry + "/" + id, "PATCH", { version, state: "archived" })).status, 200);
  const waiting = await member.get("campaigns");
  assert.deepEqual([waiting.waiting, waiting.clients, waiting.running, waiting.stopped], ["person", [], [], []]);
  await owner.give(grant("member", null));
  assert.equal((await member.api(API + "pictures?ids=absent")).status, 403);
});
