import assert from "node:assert/strict";
import test from "node:test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { crc32 } from "node:zlib";
import { PNG } from "pngjs";
import { testDb } from "../test-support/pg.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { CompanyStore, initialCompany } from "../src/company-store.mjs";
import { companyLogo } from "../src/company-logo.mjs";
import { companyPages } from "../src/company-pages.mjs";
import { MATRIX } from "../src/installation-roles.mjs";
import { SettingsStore } from "../src/admin-settings.mjs";

const first = initialCompany(MATRIX);
const actor = { id: "one", display_name: "Example A", is_guest: false, can_manage_roles: true };
const options = () => ({ entries: [{ id: "home" }, { id: "plan", application: true }] });
const call = (store, action, sent, who = actor, allow = true) => store.perform(action, sent, who, () => allow, options);
const pixels = Buffer.from([255, 0, 0, 255, 1, 2, 3, 0]);
const image = PNG.sync.write({ data: pixels, width: 2, height: 1 });
const upload = data => ({ png: data.toString("base64"), on: "dark" });

test("only visible pixels survive a logo upload, with every chunk checked before decoding", () => {
  const hidden = Buffer.from("tEXtTitle\0Discard this");
  const chunk = Buffer.alloc(hidden.length + 8);
  chunk.writeUInt32BE(hidden.length - 4);
  hidden.copy(chunk, 4);
  chunk.writeUInt32BE(crc32(hidden), hidden.length + 4);
  const bytes = Buffer.concat([image.subarray(0, 33), chunk, image.subarray(33)]);
  const clean = companyLogo(upload(bytes));
  assert.equal(clean.bytes.includes(hidden), false);
  assert.deepEqual(PNG.sync.read(clean.bytes).data, Buffer.from([255, 0, 0, 255, 0, 0, 0, 0]));
  bytes[45] ^= 1;
  for (const bad of [bytes, image.subarray(0, -1), Buffer.from("<svg/>"),
    PNG.sync.write({ data: Buffer.alloc(641 * 4), width: 641, height: 1 })]) assert.equal(companyLogo(upload(bad)), null);
});

test("two servers save once, name the competing writer and replay the original receipt after another change", async t => {
  const db = await testDb(t), a = new CompanyStore(db, first), b = new CompanyStore(db, first);
  assert.equal(await a.current(), null);
  const other = { ...actor, id: "two", display_name: "Example B" };
  const writes = [actor, other].map(who => ({ revision: 1, request_id: "one", company: { ...first, name: who.display_name } }));
  const results = await Promise.allSettled([call(a, "put", writes[0]), call(b, "put", writes[1], other)]);
  const winner = results.findIndex(r => r.status === "fulfilled");
  assert.notEqual(winner, -1);
  const saved = results[winner].value;
  assert.equal(saved.revision, 2);
  assert.deepEqual(results[1 - winner].reason.error, { code: "version_conflict", by: saved.company.name });
  const back = await call(a, "back", { version: 1, revision: 2, request_id: "back" });
  assert.deepEqual(back.company, first);
  assert.deepEqual(back.versions[1].changed, ["name"]);
  assert.equal(back.versions[1].by, saved.company.name);
  assert.deepEqual(await call(b, "put", writes[winner], [actor, other][winner]), saved);
  assert.equal((await call(b, "get")).revision, 3);
  assert.equal(await new SettingsStore(db, MATRIX).version(), 0);
});

test("validate the whole change, recheck authority and prune only unreferenced images", async t => {
  const db = await testDb(t), store = new CompanyStore(db, first);
  const save = (revision, patch) => ({ revision, request_id: String(revision), company: { ...first, ...patch } });
  for (const who of [{ ...actor, is_guest: true }, { ...actor, can_manage_roles: false }])
    await assert.rejects(call(store, "get", null, who), { status: 403 });
  await assert.rejects(call(store, "put", save(1), actor, false), { status: 403 });
  for (const patch of [{ colour: "#eeeeee" }, { logo: { id: "unknown" } }, { name: "<x>" }, { off: ["home"] },
    { roles: { ...first.roles, admin: { label: "Example", menu: ["home", "unknown"] } } }])
    await assert.rejects(call(store, "put", save(1, patch)), { status: 422 });
  const draft = save(1, { logo: upload(image), name: "Example", off: ["plan"] });
  await call(store, "preview", draft);
  assert.equal(await store.current(), null);
  const saved = await call(store, "put", draft), id = saved.company.logo.id;
  const restarted = new CompanyStore(db, first);
  assert.deepEqual(await restarted.current(), saved.company);
  await call(restarted, "put", save(2, { logo: { id } }));
  for (let n = 3; n <= 21; n++) await call(store, "put", save(n, { name: "Example " + n }));
  assert.ok(await store.image(id));
  const result = await call(store, "put", save(22, {}));
  assert.equal(result.versions.length, 19);
  assert.equal(await restarted.image(id), undefined);
});

test("an upgrade and rollback preserve dormant settings, role names and historical versions", async t => {
  const db = await testDb(t);
  const admin = { label: "A".repeat(45), menu: ["plan", "home", "clients"] };
  const roles = { admin, night: { label: "Night", menu: null } };
  const old = new CompanyStore(db, { ...first, roles });
  const put = async (server, request_id, patch, entries) => {
    const { company, revision } = await call(server, "get");
    return server.perform("put", { revision, request_id, company: { ...company, ...patch } }, actor,
      () => true, () => ({ entries }));
  };
  const entries = [...options().entries, { id: "clients" }];
  const saved = await put(old, "initial", { roles: { admin: { ...admin, menu: ["plan", "home"] },
    night: { label: "Evening", menu: null } }, off: ["plan"] }, entries);
  assert.deepEqual(saved.company.roles.admin.menu, ["home", "plan"]);
  const logo = { ...first.logo, src: "/brand/new.svg" };
  const update = new CompanyStore(db, { ...first, roles: { admin }, logo });
  assert.equal((await update.current()).logo.src, logo.src);
  const without = new CompanyStore(db, { ...first, roles: { admin }, logo: null });
  assert.equal((await without.current()).logo, null);
  const changed = await put(without, "changed", { name: "Example" }, [{ id: "home" }]);
  assert.deepEqual(changed.company.off, ["plan"]);
  assert.deepEqual(Object.keys(changed.company.roles), ["admin"]);
  assert.equal((await old.current()).roles.night.label, "Evening");
  const back = await call(old, "back", { version: 2, revision: 3, request_id: "back" });
  assert.equal(back.company.roles.night.label, "Evening");
  assert.deepEqual(back.company.logo, first.logo);
  await assert.rejects(put(old, "unknown", { off: ["unknown"] }, entries), { status: 422 });
});

test("a name edited in the site folder after the build does not move the name in the pages", async t => {
  const dist = await tempDir(t, "dist-"), html = "<title>Taller Azul</title><p>Taller Azul, Planes</p>";
  await mkdir(join(dist, "_frame/v1"), { recursive: true });
  await writeFile(join(dist, "_frame/v1/company-brand.css"), "");
  await writeFile(join(dist, "_frame/v1/company-slots.json"), JSON.stringify({ name: "Taller Azul", at: { "/index.html": [7, 29] } }));
  const store = new CompanyStore(await testDb(t), { ...first, name: "Un nombre mucho más largo" });
  await call(store, "put", { revision: 1, request_id: "one", company: { ...store.first, name: "Plan" } });
  const show = await companyPages({ store, dist, matrix: MATRIX }).current();
  assert.equal(show.template(html, "/index.html"), "<title>Plan</title><p>Plan, Planes</p>");
});
