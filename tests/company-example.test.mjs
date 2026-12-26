// «Tu empresa» against the example's server (deploy/example/company-data.mjs): who gets in, what a save changes for
// everybody, what a preview may do and which logo is admitted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, deflateSync } from "node:zlib";
import { account } from "../test-support/work-pages.mjs";
import { cleanPng, companyDemo } from "../deploy/example/company-data.mjs";
import { listenDemo } from "../deploy/demo.mjs";
import { startExample } from "../deploy/example/server.mjs";

const API = "/api/company/v1";
const part = (type, data = Buffer.alloc(0)) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
function png({ width = 4, height = 2, pixels, extra = [], after = "" } = {}) {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), part("IHDR", head), ...extra, part("IDAT", deflateSync(pixels ?? Buffer.alloc((width * 4 + 1) * height))), part("IEND"), Buffer.from(after)]);
}

test("only the pixels of a logo stay", () => {
  const clean = cleanPng(png({ extra: [part("tEXt", Buffer.from("note\0<script>alert(1)</script>"))], after: "<html><script>alert(1)</script>" }));
  assert.deepEqual([clean.width, clean.height], [4, 2]);
  assert.deepEqual(clean.png, png(), "nothing else is kept");
  const cut = png(), wrong = Buffer.from(png());
  wrong[20] ^= 1;
  for (const [name, bytes] of Object.entries({ svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), empty: Buffer.alloc(0), cut: cut.subarray(0, 50), changed: wrong,
    huge: png({ width: 30_000, height: 30_000, pixels: Buffer.alloc(10) }), "less than it says": png({ pixels: Buffer.alloc(3) }), "more than it says": png({ pixels: Buffer.alloc(5_000_000) }) }))
    assert.throws(() => cleanPng(bytes), { status: 422 }, name);
});

test("a server that fails after having answered does not answer twice", async (t) => {
  const company = companyDemo({ kind: "workshop", site: { installation: { name: "Veta" } }, matrix: { roles: [] }, accounts: {}, transport: {} }), said = [];
  t.mock.method(console, "error", (...words) => { said.push(words.at(-1).message); });
  const { address, close } = await listenDemo(company.around(async (req, res) => { res.writeHead(200, { "content-type": "text/plain" }).end("first"); throw new Error("late"); }), 0, "127.0.0.1", []);
  t.after(close);
  // Nobody would catch the second one: it would end the process, and the suite with it.
  const lost = [], note = (error) => lost.push(error.code);
  process.on("unhandledRejection", note);
  t.after(() => process.off("unhandledRejection", note));
  const answer = await fetch(address + "/demo/restart", { method: "POST" });
  assert.deepEqual([answer.status, await answer.text()], [200, "first"]);
  await new Promise((done) => { setTimeout(done, 20); });
  assert.deepEqual([said, lost], [["late"], []]);
});

test("what who administers saves changes for everybody, and goes back", { timeout: 120_000 }, async (t) => {
  const demo = await startExample({ port: 0 });
  t.after(demo.close);
  const admin = await account(demo.address, "admin"), studio = await account(demo.address, "studio"), page = async (who, path) => (await who.request(path)).text();
  const first = await admin.json(API), PUT = (company, revision, status = 200, more = {}) => admin.json(API, { revision, company, ...more }, status, "PUT");
  assert.equal(first.revision, 1);
  for (const ask of [[API], [API, {}, 403, "PUT"], [API + "/preview", {}, 403], [API + "/back", {}, 403]]) await studio.json(ask[0], ask[1], 403, ask[3]);
  assert.equal((await fetch(demo.address + API)).status, 401);

  const roles = { ...first.company.roles, studio: { label: "Mesa azul", menu: ["home", "plan"] } };
  const next = { ...first.company, name: "Zafiro & Hijos", noun: { singular: "obra", plural: "obras", gender: "f" }, roles, off: ["crm"], logo: { png: png({ width: 300, height: 60 }).toString("base64"), on: "light" }, colour: "#b4235a" };
  const { id } = await admin.json(API + "/preview", { company: next });
  const seen = await page(admin, `/next/?vista=${id}.studio`);
  assert.match(seen, /Zafiro &amp; Hijos/);
  assert.match(seen, /Mesa azul/);
  assert.doesNotMatch(await page(studio, "/next/"), /Zafiro|Mesa azul/, "a preview is of whoever looks");
  const door = await page(admin, `/next/?vista=${id}`);
  assert.match(door, /<div class="ok-entry-door">\s*<img class="ok-company-logo" data-on="light" src="\/brand\/company\/[0-9a-f]+\.png" alt="Zafiro &amp; Hijos">/);
  assert.doesNotMatch(door, /<script|\shref="\/auth/, "the sign-in page is only to look at");
  assert.doesNotMatch(seen, /ok-company-logo/, "the logo is at sign-in, and not in Inicio");
  const from = await fetch(demo.address + "/api/admin/client-registry", { method: "POST", headers: { referer: `${demo.address}/next/?vista=${id}.admin` } });
  assert.equal(from.status, 503, "nothing is written from a preview");

  for (const [wrong, why] of [[{ name: "<b>x</b>" }, "name"], [{ colour: "#ffee00" }, "colour"], [{ logo: { png: Buffer.from("<svg/>").toString("base64") } }, null]]) {
    const { error } = await PUT({ ...next, ...wrong }, 1, 422);
    if (why) assert.equal(error.part, why);
  }
  const saved = await PUT(next, 1, 200, { request_id: "one" });
  assert.deepEqual([saved.revision, saved.company.name, saved.last.parts.length], [2, "Zafiro & Hijos", 6]);
  assert.equal((await PUT(next, 1, 200, { request_id: "one" })).revision, 2, "sent twice, saved once");
  assert.equal((await PUT(next, 1, 409, { request_id: "two" })).error.code, "version_conflict");
  const home = await page(studio, "/next/"), nav = /<nav class="ok-menu"[^>]*>(.*?)<\/nav>/s.exec(home)[1];
  assert.deepEqual([...nav.matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]), ["Inicio", "Plan"]);
  assert.match(home, /<span class="ok-brand-company">Zafiro &amp; Hijos<\/span>/);
  assert.doesNotMatch(home, /tool:(?:muestra|ejemplo)/);
  assert.match(await page(admin, "/next/clientes/"), /<title>Obras · OikSys<\/title>/);
  // The two scripts that say the name and the word are kept as the rest are, each at the address of its words.
  for (const file of ["es.js", "client-words.js"]) {
    const [was, is] = [seen.replaceAll(/&(?:amp;)?c=\w+/g, ""), home].map((html) => new RegExp(`/_frame/v1/${file}\\?v=[^"' ]+`).exec(html)[0].replace("&amp;", "&"));
    const kept = await Promise.all([was, is, "/_frame/v1/" + file].map(async (address) => (await fetch(demo.address + address)).headers.get("cache-control")));
    assert.deepEqual([is.startsWith(was + "&c="), ...kept], [true, "no-store", "public, max-age=31536000, immutable", "no-store"], file);
  }
  assert.equal((await studio.json("/auth/session")).capabilities.format_approvals, studio.session.capabilities.format_approvals, "a name and a menu are not a permission");
  assert.equal((await studio.request("/crm/")).status, 302, "a disabled module stays closed");
  for (const app of ["/anuncios/", "/tableros/", "/demo/"]) {
    const module = await page(studio, app);
    assert.match(module, /<option value="studio" selected>Mesa azul<\/option>/);
    assert.equal(module.match(/class="pr-strip"/g)?.length, 1);
  }
  const logo = await fetch(demo.address + saved.company.logo.src);
  assert.deepEqual([logo.headers.get("content-type"), logo.headers.get("x-content-type-options"), logo.headers.get("content-security-policy")], ["image/png", "nosniff", "default-src 'none'; sandbox"]);

  const [{ id: before, name, parts, changed }] = (await admin.json(API)).versions;
  assert.deepEqual([before, name, changed], [1, first.company.name, parts], "one change after it: what it would undo");
  const back = await admin.json(API + "/back", { revision: 2, version: 1 });
  assert.deepEqual(back.company, first.company);
  assert.doesNotMatch(await page(studio, "/next/"), /Zafiro|Mesa azul/);
});
