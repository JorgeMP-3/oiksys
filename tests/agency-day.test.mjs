import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { after, test } from "node:test";
import { MOST } from "../deploy/campaigns/server/application.mjs";
import { cleanJpeg } from "../deploy/campaigns/server/jpeg.mjs";
import { pieces } from "../deploy/campaigns/server/pieces.mjs";
import { book } from "../deploy/appointments/server/book.mjs";
import { dayPictures } from "../test-support/agency-day.mjs";
import { putPieces, putVisits, together } from "../test-support/agency/applications.mjs";
import sample from "../test-support/agency/day.json" with { type: "json" };
import { companyWithApplications, firstWeek, giveDay } from "../test-support/company-with-applications.mjs";

const closers = [], start = await companyWithApplications({ after: close => closers.push(close) });
after(async () => { for (const close of closers.reverse()) await close(); });

async function enter(company, name) {
  const signIn = await fetch(company.address + "/__entrar?quien=" + name, { redirect: "manual" });
  const cookie = signIn.headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  const { csrf_token, user } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
  const ask = async (path, method = "GET", data, status = 200) => {
    const response = await fetch(company.address + path, { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(data) });
    assert.equal(response.status, status, path);
    if (response.headers.get("content-type").includes("image/jpeg")) return Buffer.from(await response.arrayBuffer());
    return response.json();
  };
  return { id: user.id, ask };
}

test("the day across New Year, through the portal as Bea, Nora and the owner", async t => {
  const company = await start({ day: () => "2027-01-01" });
  t.after(company.close);
  assert.equal((await firstWeek(company)).length, 28);
  const bea = await enter(company, "bea"), designer = await enter(company, "nora"), owner = await enter(company, "dueno");
  const home = "/api/campanas/v1/inicio", { items, recent } = await bea.ask(home);
  assert.equal(items.length, 3);
  assert.ok(items.every(item => item.person.id === designer.id && item.due === "2027-01-02"));
  const poster = items.find(item => item.title === "Cartel de Reyes");
  assert.deepEqual([poster.revision, poster.since, poster.before.person.id, poster.before.text],
    [2, "2027-01-01T09:00:00.000Z", bea.id, "El precio, a 18 €. Y el roscón, más grande."]);
  const large = await bea.ask(poster.picture.src), small = await bea.ask(poster.picture.small);
  assert.ok(large.length > small.length && small.length > 10_000);
  assert.notDeepEqual(large, await bea.ask(poster.before.picture.src));
  assert.deepEqual(recent.map(item => item.at.slice(0, 10)), ["2027-01-01", ...Array(4).fill("2026-12-31")]);
  assert.equal(recent[0].person.id, owner.id);
  assert.deepEqual((await designer.ask(home)).items.map(item => item.text), ["Que se lea la fecha: hasta el 4 de enero."]);
  const list = (await bea.ask("/api/campanas/v1/lista")).items;
  assert.equal(list.length, 17);
  assert.equal(list.filter(item => item.state === "approved").length, 13);
  assert.ok(list.every(item => item.by === designer.id));
  assert.equal(new Set(list.filter(item => item.name === "Portada de la web").map(item => item.client)).size, 2);

  const visits = (await bea.ask("/api/citas/v1/inicio")).items;
  assert.deepEqual(visits.map(v => [v.time, v.person.id]), [["12:30", bea.id], ["17:15", owner.id]]);
  assert.equal(company.calendar.prepare("SELECT date FROM visits WHERE time='07:00'").get().date, "2027-01-10");
  const path = "/api/bff/v1/clients/" + poster.client.id + "/context";
  const { texts } = await bea.ask(path);
  assert.equal(texts.length, 6);
  assert.ok(texts.every(text => text.may.confirm && text.confirmed));
  assert.equal(texts.find(text => text.title === "Fotos").confirmed.by.id, designer.id);
  assert.ok((await designer.ask(path)).texts.every(text => !text.may.confirm));
  const { clients } = await owner.ask("/api/admin/client-registry"), { exceptions } = await owner.ask("/api/admin/permisos");
  const four = clients.filter(c => Object.values(sample.clients).includes(c.name)).map(c => c.id).sort();
  assert.equal(four.length, 4);
  assert.deepEqual(exceptions[bea.id].campaigns.aprobar, four);
  assert.deepEqual(exceptions[bea.id].context.confirmar, four);
  const fifth = clients.find(c => !four.includes(c.id)).id;
  await bea.ask("/api/bff/v1/clients/" + fifth + "/context", "GET", undefined, 404);
  await bea.ask("/api/campanas/v1/cliente?client=" + fifth, "GET", undefined, 404);
  await designer.ask(home, "POST", { id: poster.id, revision: 2, key: randomUUID(), answer: "approve" }, 403);
  await bea.ask(home, "POST", { id: poster.id, revision: 2, key: randomUUID(), answer: "approve" });
  assert.equal((await bea.ask(home)).items.length, 2);
});

test("a cut in the last store rolls back all three, and a repeat leaves removals and changed permissions alone", async t => {
  const company = await start(), { gallery, calendar, db } = company;
  t.after(company.close);
  gallery.exec("CREATE TRIGGER stop BEFORE INSERT ON decisions WHEN (SELECT count(*) FROM decisions)=8 BEGIN SELECT RAISE(ABORT,'cut'); END");
  await assert.rejects(firstWeek(company), /cut/);
  assert.equal(gallery.prepare("SELECT count(*) AS n FROM pictures").get().n, 0);
  assert.equal(calendar.prepare("SELECT count(*) AS n FROM visits").get().n, 0);
  assert.deepEqual(await db.query("SELECT id FROM oiksys_context"), []);
  assert.deepEqual(await db.query("SELECT 1 FROM permisos_persona JOIN identities USING(user_id) WHERE name IN ('Bea Soto','Nora Vidal') AND action IN ('aprobar','confirmar')"), []);
  gallery.exec("DROP TRIGGER stop");

  const owner = await enter(company, "dueno"), bea = await enter(company, "bea");
  const bakery = (await owner.ask("/api/admin/client-registry")).clients.find(c => c.name === "Obrador Lumbre");
  const path = "/api/bff/v1/clients/" + bakery.id + "/context";
  await owner.ask(path + "/" + randomUUID(), "PUT", { version: 0, title: "Roscón sin azúcar", text: "Lo de antes." });
  const first = await giveDay(company);
  assert.equal(first.length, 28);
  const { texts } = await owner.ask(path);
  assert.equal(texts.length, 6);
  assert.equal(texts.find(text => text.title === "Roscón sin azúcar").confirmed, null);
  for (const title of ["Colores", "Roscón sin azúcar"]) {
    const note = texts.find(text => text.title === title);
    await owner.ask(path + "/" + note.id, "DELETE", { version: 1 });
  }
  company.visits.cancel({ id: calendar.prepare("SELECT id FROM visits LIMIT 1").get().id, revision: 0 });
  for (const { id } of company.pieces.weights()) company.pieces.remove(id);
  const permissions = "/api/admin/permisos", { version } = await owner.ask(permissions);
  await owner.ask(permissions, "PUT", { version, changes: [{ kind: "persona", user_id: bea.id, app: "campaigns", action: "aprobar", clients: null }] });
  const after = await owner.ask(permissions);
  assert.ok((await giveDay(company, { day: "2027-01-02" })).every(line => line.includes("left as found")));
  assert.equal((await owner.ask(permissions)).version, after.version);
  assert.deepEqual(company.pieces.weights(), []);
  assert.equal(calendar.prepare("SELECT count(*) AS n FROM visits").get().n, 2);
  assert.equal((await owner.ask(path)).texts.length, 4);
});

test("only untouched original posters are replaced, without consuming an unfinished upload or reusing an old approval target", async t => {
  const db = new DatabaseSync(":memory:"), store = pieces(db, { retention: 730 }), pictures = await dayPictures();
  t.after(() => db.close());
  const ids = sample.installed, person = ids.nora, old = sample.pieces.slice(0, 3).map(item => ({
    ...item, client: ids[item.client], label: item.name, versions: item.versions.map(v => ({ ...v, allowed: true, by: person, at: Date.now(),
      decision: v.decision && { ...v.decision, by: ids.bea, at: Date.now() } })),
  }));
  const image = cleanJpeg(Buffer.from(pictures["oven-v1.jpg"].small, "base64"), MOST.small);
  const keep = (client, id = randomUUID()) => store.keep({ id, client, small: image, picture: image }, person).id;
  for (const { original, name, client, due } of old) store.make({ ...original, name, client, due, picture: keep(client, original.picture) }, person);
  store.decide({ id: old[1].original.id, n: 1, key: randomUUID(), decision: "approve" }, ids.bea);
  store.add({ id: old[2].original.id, after: 1, picture: keep(ids.driving), file: "new.psd" }, person);
  const other = randomUUID();
  store.make({ ...old[0], id: other, file: old[0].original.file, picture: keep(ids.bakery) }, person);
  const waiting = Array.from({ length: 5 }, () => keep(ids.bakery));
  const write = () => putPieces(db, { pieces, MOST, cleanJpeg }, old, pictures);
  await assert.rejects(together(db, sample.day, old, write, () => { throw Error("interrupted"); }), /interrupted/);
  assert.equal(store.find(old[0].original.id).picture, old[0].original.picture);
  await together(db, sample.day, old, write, lines => assert.equal(lines.length, 3));
  assert.equal(store.find(old[0].original.id), null);
  assert.ok(store.find(other));
  assert.equal(store.find(old[1].original.id).what, "approve");
  assert.equal(store.find(old[2].original.id).file, "new.psd");
  assert.equal(store.weights().length, 4);
  for (const id of waiting) assert.ok(db.prepare("SELECT 1 FROM pictures WHERE id=?").get(id));
});

test("a differently worded appointment, one that moved and one that was cancelled are not added", t => {
  const db = new DatabaseSync(":memory:"), store = book(db, { retention: 730 });
  t.after(() => db.close());
  const items = sample.visits.map(item => ({ ...item, client: sample.installed[item.client], by: sample.installed[item.by], label: item.reason, allowed: true }));
  for (const item of items) store.make({ ...item, id: item.alias ? randomUUID() : item.original, reason: item.alias ?? item.reason }, item.by);
  store.move({ id: items[0].original, revision: 0, date: "2027-01-01", time: "14:00" });
  store.cancel({ id: items[2].original, revision: 0 });
  assert.ok(putVisits(db, store, items).every(line => line.endsWith("left as found")));
  assert.equal(store.find(items[0].original).time, "14:00");
  assert.equal(db.prepare("SELECT count(*) AS n FROM visits").get().n, 2);
});
