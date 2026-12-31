// The server of Campañas (deploy/campaigns): what it keeps, what it takes for a picture, who sees and does what, and what the
// portal shows of it. Its page is in campaigns-company.test.mjs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer, request } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { campaigns, MOST } from "../deploy/campaigns/server/application.mjs";
import { cleanJpeg } from "../deploy/campaigns/server/jpeg.mjs";
import { addDays, FOUND, HALF_WAY, localDay, pieces, RECENT, Refused, SHOWN, WAITING } from "../deploy/campaigns/server/pieces.mjs";
import { applicationRows } from "../public/_frame/v1/home-model.js";
import { createHome } from "../public/_frame/v1/home-state.js";
import { tempDir } from "../test-support/tmp.mjs";

const [uploader, approver, outsider] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222", "33333333-3333-4333-8333-333333333333"], TODAY = "2026-12-29";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, all = new Set(["cl_bakery", "cl_choir"]), bakery = new Set(["cl_bakery"]), none = new Set();
const both = { edit: all, approve: all }, refused = (status, code) => (error) => error instanceof Refused && error.status === status && (!code || error.code === code);
const store = ({ day = () => TODAY, ...more } = {}) => pieces(new DatabaseSync(":memory:"), { retention: 730, day, ...more });

// ── A picture, part by part ──────────────────────────────────────────────────
const part = (kind, ...body) => { const bytes = Buffer.concat(body.map((one) => Buffer.from(one))), head = Buffer.from([0xff, kind, 0, 0]); head.writeUInt16BE(bytes.length + 2, 2); return Buffer.concat([head, bytes]); };
const START = Buffer.from([0xff, 0xd8]), END = Buffer.from([0xff, 0xd9]), TABLE = part(0xdb, [0], Buffer.alloc(64, 1)), HUFFMAN = part(0xc4, [0], Buffer.alloc(16), []);
const frame = (width, height, kind = 0xc0, bits = 8, colours = 1) => part(kind, [bits, height >> 8, height & 255, width >> 8, width & 255, colours], Buffer.alloc(colours * 3, 1));
const drawing = (bytes = [0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]) => Buffer.concat([part(0xda, [1, 1, 0, 0, 63, 0]), Buffer.from(bytes)]);
const jpeg = ({ width = 30, height = 40, extra = [], size = frame(width, height), scans = [drawing()], after = [] } = {}) => Buffer.concat([START, ...extra, TABLE, size, HUFFMAN, ...scans, END, ...after].map((one) => Buffer.from(one)));
const picture = cleanJpeg(jpeg(), MOST.picture), small = cleanJpeg(jpeg({ width: 3, height: 4 }), MOST.small);

test("of a picture only what draws it is kept: not the place, nor what a program wrote, nor what comes after it", () => {
  const plain = cleanJpeg(jpeg(), MOST.picture), extra = [part(0xe0, "JFIF\0", [1, 2, 0, 0, 1, 0, 1, 0, 0]), part(0xe1, "Exif\0\0GPS 28.46 -16.25"), part(0xed, "Photoshop"), part(0xfe, "<script>alert(1)</script>"), part(0xe2, "ICC_PROFILE")];
  assert.deepEqual([plain.width, plain.height], [30, 40]);
  const cleaned = cleanJpeg(jpeg({ extra, after: ["<html><script>alert(1)</script>", jpeg()] }), MOST.picture);
  assert.deepEqual(cleaned, plain, "the same picture, whatever came with it");
  for (const word of ["Exif", "GPS", "script", "Photoshop", "ICC"]) assert.equal(cleaned.bytes.includes(word), false, word);
  assert.equal(cleaned.bytes.subarray(6, 10).toString(), "JFIF");
  assert.deepEqual(cleanJpeg(plain.bytes, MOST.picture), plain, "cleaned twice, it is the same");
  // Between two passes a program can write too, and the drawing itself has bytes that look like a mark.
  const passes = cleanJpeg(jpeg({ size: frame(30, 40, 0xc2), scans: [drawing(), part(0xe1, "Exif"), HUFFMAN, drawing([1, 0xff, 0xff, 0x00, 2])] }), MOST.picture);
  assert.equal(passes.bytes.includes("Exif"), false);
  // The tables of a real one: several in one part, of 8 and of 16 bits, with their codes, and how often it restarts.
  const codes = (id, n) => [id, ...Array(15).fill(0), n, ...Array(n).fill(7)], tables = [part(0xdb, [0], Buffer.alloc(64, 1), [0x11], Buffer.alloc(128, 1)), part(0xc4, codes(0, 12), codes(0x10, 162), codes(1, 0), codes(0x11, 162)), part(0xdd, [0, 4])];
  const real = cleanJpeg(jpeg({ extra: tables }), MOST.picture);
  assert.ok(tables.every((table) => real.bytes.includes(table)));
});

test("what is not a picture, or is one that would do harm to the phone that opens it, is not taken", () => {
  const good = jpeg(), wrong = {
    "nothing": Buffer.alloc(0), "a page": Buffer.from("<!doctype html><script>alert(1)</script>"), "a drawing with a program": Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'),
    "a page that begins as a picture": Buffer.concat([START, Buffer.from("<html><script>alert(1)</script>")]), "a PNG": Buffer.from("89504e470d0a1a0a0000000d49484452", "hex"), "only the ends": Buffer.concat([START, END]),
    "cut in the drawing": good.subarray(0, -4), "cut in a table": good.subarray(0, 30), "cut before the length": good.subarray(0, 3), "without its size": Buffer.concat([START, TABLE, drawing(), END]), "without a drawing": Buffer.concat([START, TABLE, frame(3, 4), END]),
    "two sizes": jpeg({ size: Buffer.concat([frame(3, 4), frame(30, 40)]) }), "no height": jpeg({ height: 0 }), "too wide": jpeg({ width: 8193, height: 1 }), "too many pixels": jpeg({ width: 8000, height: 8000 }), "of twelve bits": jpeg({ size: frame(30, 40, 0xc1, 12) }),
    "of four colours": jpeg({ size: frame(30, 40, 0xc0, 8, 4) }), "of a kind no browser opens": jpeg({ size: frame(30, 40, 0xc9) }), "a size that says less than it has": jpeg({ size: part(0xc0, [8, 0, 40, 0, 30, 3], [1, 1, 1]) }),
    "hundreds of passes": jpeg({ size: frame(30, 40, 0xc2), scans: Array.from({ length: 300 }, () => drawing()) }), "a length of nothing": Buffer.concat([START, Buffer.from([0xff, 0xe1, 0, 0]), good.subarray(2)]), "an end that is far away": Buffer.concat([START, Buffer.from([0xff, 0xe1, 0xff, 0xff]), good.subarray(2)]),
    "a part nobody writes": jpeg({ extra: [part(0xdc, [0, 40])] }), "hundreds of parts": jpeg({ extra: Array.from({ length: 300 }, () => part(0xfe)) }),
    // What is after a table, or in the place of one, draws nothing: it is of whoever wrote it.
    "words after a table": jpeg({ extra: [part(0xdb, [0], Buffer.alloc(64, 1), "<script>")] }), "words after the codes": jpeg({ extra: [part(0xc4, [0], Buffer.alloc(16), "<script>")] }), "words in the place of a table": jpeg({ extra: [part(0xc4, "<script>alert(1)</script>".repeat(9))] }),
    "words after how often it restarts": jpeg({ extra: [part(0xdd, [0, 1], "<script>")] }), "an empty table": jpeg({ extra: [part(0xdb)] }), "words in the head of a pass": jpeg({ scans: [part(0xda, [1, 1, 0, 0, 63, 0], "<script>")] }), "a pass of more colours than it has": jpeg({ scans: [part(0xda, [2, 1, 0, 2, 0, 0, 63, 0])] }), "too heavy": jpeg({ extra: Array.from({ length: 34 }, () => part(0xe1, Buffer.alloc(65_000))) }) };
  for (const [name, bytes] of Object.entries(wrong)) assert.equal(cleanJpeg(bytes, MOST.picture), null, name);
  assert.equal(cleanJpeg(jpeg({ width: 481 }), MOST.small), null, "a large one in the place of the small one");
  // Nobody else is answered while one is read. These are 2 MB of what costs the most, and all of them together take less than a second.
  const heavy = (...one) => Buffer.concat(Array(Math.floor(2_000_000 / Buffer.concat(one).length)).fill(Buffer.concat(one)));
  const costly = [jpeg({ extra: [heavy(part(0xdd))] }), jpeg({ extra: [heavy(part(0xfe))] }), jpeg({ extra: [heavy(Buffer.from([0xff]))] }), ...[[0xff], [0xff, 0], [0xff, 0xd0]].map((some) => jpeg({ scans: [drawing(heavy(Buffer.from(some)))] }))], began = performance.now();
  for (const bytes of costly) cleanJpeg(bytes, MOST.picture);
  assert.ok(performance.now() - began < 1000, `${performance.now() - began} ms`);
  // Whatever arrives, it answers: none of these stops the server.
  for (let at = 0; at < good.length; at++) for (const value of [0, 0xd9, 0xda, 0xff]) { const bytes = Buffer.from(good); bytes[at] = value; cleanJpeg(bytes, MOST.picture); }
});

// ── What is kept ─────────────────────────────────────────────────────────────
const waiting = (app, n, person = uploader, client = "cl_bakery") => app.keep({ id: id(n), client, small, picture }, person);
const poster = { id: id(1), picture: id(101), client: "cl_bakery", name: "Cartel de Reyes", due: "2027-01-03", file: "cartel-reyes-v1.psd" };
const first = (app, more = {}) => { waiting(app, Number((more.picture ?? id(101)).slice(-12)), uploader, more.client); return app.make({ ...poster, ...more }, uploader); };
const say = (app, n, key, decision = "approve", text) => app.decide({ id: id(1), n, key: id(key), decision, text }, approver);

test("the story: a version is uploaded, a change is asked for, another one comes and is approved, and it is known which is the good one", () => {
  let now = 1000;
  // Each thing that is done has a moment of its own. Reading takes none.
  const app = store({ now: () => ++now }), rows = (person, reads = all, can = both) => { const before = now, { items } = app.home({ reads, can, person }); now = before; return items.map(({ answers, ...one }) => one); };
  assert.deepEqual(first(app), { id: id(1), n: 1 });
  const seen = { id: id(1), title: "Cartel de Reyes", due: "2027-01-03", client: { id: "cl_bakery" }, picture: { src: "/api/campanas/v1/imagen?v=" + id(101), small: "/api/campanas/v1/miniatura?v=" + id(101), width: 30, height: 40, alt: "Cartel de Reyes, versión 1" } };
  assert.deepEqual([rows(uploader), rows(approver)], [[], [{ ...seen, context: "Por aprobar, versión 1", text: "Ábrela para ver la imagen y aprobarla, o para pedir un cambio.", person: { id: uploader }, asks: "espera tu visto bueno", since: "1970-01-01T00:00:01.003Z", revision: 1 }]]);
  assert.deepEqual(say(app, 1, 201, "changes", " El precio es 12 €, no 21 €\r\nGracias "), { id: id(1), n: 1 });
  assert.deepEqual([rows(approver), rows(uploader)], [[], [{ ...seen, context: "Cambios pedidos en la versión 1", text: "El precio es 12 €, no 21 €\nGracias", person: { id: approver }, asks: "pide cambios", since: "1970-01-01T00:00:01.004Z" }]]);
  assert.deepEqual(app.record("cl_bakery").items, [{ label: "Cambios pedidos", text: "Cartel de Reyes" }]);

  waiting(app, 102);
  assert.deepEqual(app.add({ id: id(1), after: 1, picture: id(102), file: "cartel-reyes-v2.psd" }, uploader), { id: id(1), n: 2 });
  assert.deepEqual(rows(approver).map(({ context }) => context), ["Por aprobar, versión 2"]);
  assert.deepEqual(say(app, 2, 202), { id: id(1), n: 2 });
  assert.deepEqual([rows(uploader), rows(approver)], [[], []]);
  for (const person of [uploader, approver]) {
    const piece = app.detail(id(1), person, both);
    assert.deepEqual([piece.state, piece.good, piece.versions.map(({ n, file, decision, own }) => [n, file, decision?.what, decision?.own, own])],
      ["approved", { n: 2, file: "cartel-reyes-v2.psd" }, [[2, "cartel-reyes-v2.psd", "approve", person === approver, person === uploader], [1, "cartel-reyes-v1.psd", "changes", person === approver, person === uploader]]]);
    assert.deepEqual(piece.versions.map(({ by, decision }) => [by, decision.by]), [[uploader, approver], [uploader, approver]], "by the identifier, and the portal says the name");
  }
  const { work, more, ...words } = app.record("cl_bakery");
  assert.deepEqual(words, { schema_version: "oiksys-work.v1", client_id: "cl_bakery", items: [{ label: "Última aprobada", text: "Cartel de Reyes: cartel-reyes-v2.psd" }] });
  assert.deepEqual([more, work.map(({ picture, ...one }) => [picture.src.slice(-36), one])], [0, [[id(102), { id: id(1), title: "Cartel de Reyes", due: "2027-01-03", person: { id: approver }, state: "Aprobada", since: "1970-01-01T00:00:01.007Z", done: true, text: "cartel-reyes-v2.psd" }]]]);
  // Another one waits: the good one is still the one that was approved, also if what is asked of the new one is a change.
  waiting(app, 103);
  app.add({ id: id(1), after: 2, picture: id(103), file: "cartel-reyes-v3.psd" }, uploader);
  assert.deepEqual([app.detail(id(1), approver, both).state, app.detail(id(1), approver, both).good.n], ["review", 2]);
  say(app, 3, 203, "changes", "Mejor la de antes");
  assert.deepEqual([app.detail(id(1), approver, both).state, app.detail(id(1), approver, both).good], ["changes", { n: 2, file: "cartel-reyes-v2.psd" }]);
});

test("the rows of Inicio are read by the portal, with what can be answered, and none is finished without having seen it", () => {
  const app = store();
  first(app);
  const answer = app.home({ reads: all, can: both, person: approver }), rows = applicationRows(answer, { id: "campaigns", label: "Campañas", href: "/campanas/", home: "/api/campanas/v1/inicio" });
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].shows, { name: "Cartel de Reyes", hour: "", picture: answer.items[0].picture, person: { id: uploader, name: "" }, asks: "espera tu visto bueno", since: answer.items[0].since, before: null }, "all that it sends is believed");
  assert.deepEqual([rows[0].answering.revision, rows[0].answering.answers.map(({ id, label, words }) => [id, label, words?.most ?? null])], [1, [["approve", "Aprobar", null], ["changes", "Pedir un cambio", 2000]]]);
  // Whoever uploaded it, or may only read, has nothing to answer. The longest name of a file has room.
  assert.deepEqual([app.home({ reads: all, can: both, person: uploader }).items, app.home({ reads: all, can: { edit: none, approve: none }, person: approver }).items], [[], []]);
  first(app, { id: id(2), picture: id(102), file: "a".repeat(160) });
  assert.equal(applicationRows(app.home({ reads: all, can: both, person: approver }), { id: "campaigns", href: "/", home: "/api/campanas/v1/inicio" }).filter(({ answering }) => answering).length, 2);
  assert.equal(JSON.stringify([answer, rows]).includes("completion"), false);
});

test("a piece that comes back says what was asked for in the version before, and what was approved since yesterday goes apart", () => {
  let now = Date.parse("2026-12-28T12:00:00Z");
  const app = store({ now: () => now }), home = (person = approver, reads = all) => app.home({ reads, can: both, person });
  first(app);
  say(app, 1, 201, "changes", "El precio, a 18 €.\nY el roscón, más grande.");
  assert.deepEqual(home().latest, [], "a change request is never an approval");
  assert.equal(home(uploader).latest, undefined, "someone who must make a change has their own work instead");
  assert.deepEqual([home(uploader).items[0].text, home(uploader).items[0].before, home(uploader).items[0].answers], ["El precio, a 18 €.\nY el roscón, más grande.", undefined, undefined], "whoever uploaded it reads it in its own row");
  // Two versions come without anybody having decided on the second one: what they answer is still what was asked for in the first.
  for (const n of [2, 3]) { waiting(app, 100 + n); app.add({ id: id(1), after: n - 1, picture: id(100 + n), file: `v${n}.psd` }, uploader); }
  const [{ before, revision }] = home().items;
  assert.deepEqual([revision, before.text, before.person, before.at, before.picture.src.slice(-36), before.picture.alt], [3, "El precio, a 18 €.\nY el roscón, más grande.", { id: approver }, "2026-12-28T12:00:00.000Z", id(101), "Cartel de Reyes, versión 1"]);
  assert.deepEqual(home().recent, []);
  say(app, 3, 203);
  assert.deepEqual([home().items, home().recent.map(({ picture: { src }, ...one }) => [src.slice(-36), one])], [[], [[id(103), { id: id(1), title: "Cartel de Reyes", client: { id: "cl_bakery" }, person: { id: approver }, state: "Aprobada", at: "2026-12-28T12:00:00.000Z" }]]]);
  assert.deepEqual(home(outsider, new Set(["cl_choir"])).recent, [], "nor what was approved is told to whoever does not see the client");
  assert.deepEqual(home(outsider, new Set(["cl_choir"])).latest, []);
  // Another one comes of what was approved: it waits again, it is not told as approved, and nobody asked for anything.
  waiting(app, 104);
  app.add({ id: id(1), after: 3, picture: id(104), file: "v4.psd" }, uploader);
  assert.deepEqual([home().items[0].before, home().recent], [undefined, []]);
  // What was approved the day before yesterday is not there, and of many, the last twenty.
  now = Date.parse("2026-12-27T12:00:00Z");
  say(app, 4, 204);
  assert.deepEqual(home().recent, []);
  now = Date.parse("2026-12-29T12:00:00Z");
  for (let n = 10; n < 35; n++) { now += 1000; first(app, { id: id(n), picture: id(100 + n), name: "Pieza " + n }); app.decide({ id: id(n), n: 1, key: id(300 + n), decision: "approve" }, approver); }
  assert.deepEqual([home().recent.length, home().recent[0].title, home().recent[19].title], [20, "Pieza 34", "Pieza 15"]);
  assert.deepEqual(home().latest.map(({ title }) => title), ["Pieza 34", "Pieza 33", "Pieza 32"]);
});

test("one decision for each version: not a second one, nor of one that is no longer the last, nor of whoever uploaded it", () => {
  const app = store();
  first(app);
  assert.throws(() => app.decide({ id: id(1), n: 1, key: id(201), decision: "approve" }, uploader), refused(403, "own_version"));
  assert.equal(app.detail(id(1), uploader, both).can.decide, false);
  assert.throws(() => say(app, 2, 201), refused(409, "version_conflict"), "one that has not come yet");
  say(app, 1, 201, "changes", "Más grande");
  assert.deepEqual(say(app, 1, 201, "changes", "Más grande"), { id: id(1), n: 1 }, "the same press again, because the answer was lost");
  for (const [key, decision, text] of [[201, "approve"], [201, "changes", "Otra cosa"], [202, "approve"], [202, "changes", "Más grande"]]) assert.throws(() => say(app, 1, key, decision, text), refused(409), `${key} ${decision}`);
  assert.throws(() => app.decide({ id: id(1), n: 1, key: id(201), decision: "changes", text: "Más grande" }, outsider), refused(409), "the press of somebody else");
  waiting(app, 102);
  app.add({ id: id(1), after: 1, picture: id(102), file: "v2.psd" }, uploader);
  assert.throws(() => say(app, 1, 203), refused(409, "newer_version"), "the one before is not decided on");
  say(app, 2, 203);
  assert.throws(() => app.decide({ id: id(1), n: 2, key: id(204), decision: "changes", text: "Tarde" }, outsider), refused(409, "already_answered"));
  assert.throws(() => app.decide({ id: id(9), n: 1, key: id(205), decision: "approve" }, approver), refused(404));
  assert.deepEqual(app.detail(id(1), approver, both).versions.map(({ decision }) => decision.text), ["", "Más grande"]);
});

test("what is uploaded waits where nobody sees it, makes one version however many times it is asked for, and goes after a day", () => {
  let now = 10 * HALF_WAY;
  const app = store({ now: () => now }), next = (n, more = {}) => app.add({ id: id(1), after: 1, picture: id(n), file: "v2.psd", ...more }, more.by ?? uploader);
  waiting(app, 101);
  assert.deepEqual([app.clientOf(id(101)), app.find(id(1))], [null, null], "until there is a version, it is not of any client");
  assert.throws(() => app.make(poster, approver), refused(410), "of whoever sent it, and nobody else");
  assert.throws(() => app.make({ ...poster, client: "cl_choir" }, uploader), refused(410), "for the client it was sent for");
  assert.equal(app.find(id(1)), null, "and nothing is left of the piece");
  assert.deepEqual([app.make(poster, uploader), app.make(poster, uploader)], [{ id: id(1), n: 1 }, { id: id(1), n: 1 }]);
  assert.deepEqual(waiting(app, 101), { id: id(101) }, "sent again after that, it changes nothing");
  assert.throws(() => waiting(app, 101, approver), refused(409));
  // Whoever names what is of another reads the same as if it were not there.
  assert.throws(() => app.make({ ...poster, id: id(2) }, uploader), refused(410), "nor is it the picture of another piece");
  for (const asked of [poster, { ...poster, id: id(2) }, { ...poster, picture: id(999) }, { ...poster, id: id(2), picture: id(999) }]) assert.throws(() => app.make({ ...asked, client: "cl_choir" }, outsider), refused(410, "upload_again"));
  waiting(app, 102);
  assert.throws(() => app.make({ ...poster, picture: id(102) }, uploader), refused(409), "a piece is not made twice");

  assert.deepEqual([next(102), next(102)], [{ id: id(1), n: 2 }, { id: id(1), n: 2 }]);
  waiting(app, 103);
  assert.throws(() => next(103), refused(409), "somebody has uploaded the 2 meanwhile");
  assert.throws(() => next(104, { after: 2 }), refused(410), "what never arrived");
  now += HALF_WAY + 1;
  app.forget();
  assert.throws(() => next(103, { after: 2 }), refused(410), "after a day it has gone");
  assert.equal(app.detail(id(1), uploader, both).versions.length, 2, "and what makes a version stays");
  // Whoever begins again and again does not fill the disk.
  for (let n = 0; n <= WAITING; n++) waiting(app, 110 + n);
  assert.throws(() => next(110, { after: 2 }), refused(410));
  assert.deepEqual(next(110 + WAITING, { after: 2 }), { id: id(1), n: 3 });
});

test("a piece goes whole, with its pictures, when nothing has happened to it for the declared time", () => {
  let day = TODAY;
  const db = new DatabaseSync(":memory:"), app = pieces(db, { retention: 730, day: () => day, now: () => Date.parse(day + "T12:00:00Z") }), left = () => ["pieces", "versions", "decisions", "pictures"].map((table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
  first(app, { due: TODAY });
  day = addDays(TODAY, 400);
  say(app, 1, 201);
  day = addDays(TODAY, 1130);
  assert.deepEqual([app.forget(), left()], [0, [1, 1, 1, 1]], "it was approved later than it was needed");
  day = addDays(TODAY, 1131);
  assert.deepEqual([app.forget(), left()], [1, [0, 0, 0, 0]]);
  assert.equal(localDay(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
});

test("whoever uploaded a piece by mistake withdraws it, and it is seen nowhere: its pictures go, and what it was stays in the record", () => {
  let now = Date.parse("2026-12-29T10:00:00Z");
  const db = new DatabaseSync(":memory:"), app = pieces(db, { retention: 730, day: () => TODAY, now: () => ++now }), count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  const seen = (person) => [app.home({ reads: all, can: both, person }).items, app.list({ reads: all, can: both, person }).items, app.found({ reads: all, can: both, person, words: [{ word: "cartel", clients: new Set() }] }).found, app.record("cl_bakery").work, app.waiting(), app.waiting(true)].map((some) => some.length);
  first(app); say(app, 1, 201, "changes", "Es de otro cliente"); waiting(app, 102); app.add({ id: id(1), after: 1, picture: id(102), file: "v2.psd" }, uploader); app.opened(id(102), approver);
  assert.deepEqual([seen(approver), app.detail(id(1), uploader, both).can.withdraw, app.detail(id(1), approver, both).can.withdraw], [[1, 1, 1, 1, 1, 1], true, false]);
  assert.deepEqual(app.withdraw({ id: id(1), n: 2 }, uploader), { id: id(1) });
  assert.deepEqual([seen(approver), seen(uploader), app.find(id(1)), app.clientOf(id(102))], [[0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], null, null]);
  assert.deepEqual(["pieces", "versions", "decisions", "pictures", "work_opened"].map(count), [0, 0, 0, 0, 0]);
  const [{ made_at, versions, ...record }] = app.withdrawals();
  assert.deepEqual([record, new Date(made_at).toISOString().slice(0, 16)], [{ id: id(1), client: "cl_bakery", name: "Cartel de Reyes", due: "2027-01-03", person: uploader }, "2026-12-29T10:00"]);
  assert.deepEqual(versions.map(({ n, file, made_by, decision }) => [n, file, made_by, decision?.what, decision?.text, decision?.person]), [[2, "v2.psd", uploader, undefined, undefined, undefined], [1, "cartel-reyes-v1.psd", uploader, "changes", "Es de otro cliente", approver]]);
  // The answer was lost and it is asked for again: the same one. And nothing that was on its way brings it back.
  assert.deepEqual([app.withdraw({ id: id(1), n: 2 }, uploader), app.withdrawals()[0].made_at], [{ id: id(1) }, made_at]);
  for (const late of [() => say(app, 2, 202), () => say(app, 1, 201, "changes", "Es de otro cliente"), () => app.add({ id: id(1), after: 2, picture: id(102), file: "v3.psd" }, uploader), () => first(app), () => app.withdraw({ id: id(1), n: 2 }, outsider)]) assert.throws(late, refused(409, "withdrawn"));
  assert.equal(app.find(id(1)), null);
  // Whoever names a client of theirs, and not its own, reads the same as of a piece that is there: with a picture that waits, and without.
  first(app, { id: id(2), picture: id(103) });
  const upload = (n) => () => app.make({ ...poster, id: id(n), picture: id(301), client: "cl_choir" }, outsider);
  for (const n of [1, 2]) assert.throws(upload(n), refused(410, "upload_again"));
  waiting(app, 301, outsider, "cl_choir");
  for (const n of [1, 2]) assert.throws(upload(n), refused(409, "version_conflict"));
  assert.throws(() => app.make({ ...poster, picture: id(301) }, outsider), refused(409, "withdrawn"));
  // The record lasts as long as a piece does.
  now += 729 * 86400_000; app.forget(); assert.equal(count("withdrawn"), 1);
  now += 2 * 86400_000; app.forget(); assert.equal(count("withdrawn"), 0);
});

test("whoever was going to approve a piece is told that day that it was withdrawn, and nobody else", async (t) => {
  let now = Date.parse("2026-12-29T07:40:00Z");
  const app = pieces(new DatabaseSync(":memory:"), { retention: 730, now: () => now }), told = (person, o = { reads: all, can: both }) => app.home({ ...o, person }).withdrawn, names = (...how) => told(...how).map(({ title }) => title);
  first(app); first(app, { id: id(2), picture: id(102), name: "Carta" }); first(app, { id: id(3), picture: id(103), name: "Coro", client: "cl_choir" }); first(app, { id: id(4), picture: id(104), name: "Tarjeta" });
  // Of the first one she had asked for a change, and the new version waits for her. Of the second one she has asked for it, and it waits for nobody.
  say(app, 1, 201, "changes", "Más grande"); waiting(app, 111); app.add({ id: id(1), after: 1, picture: id(111), file: "v2.psd" }, uploader); app.decide({ id: id(2), n: 1, key: id(202), decision: "changes", text: "Otra foto" }, approver);
  assert.deepEqual(told(approver), []);
  now = Date.parse("2026-12-29T08:12:00Z");
  for (const [n, last] of [[1, 2], [2, 1], [3, 1]]) app.withdraw({ id: id(n), n: last }, uploader);
  assert.deepEqual(told(approver, { reads: bakery, can: { edit: none, approve: bakery } }), [{ id: id(1), title: "Cartel de Reyes", due: "2027-01-03", client: { id: "cl_bakery" }, person: { id: uploader }, since: "2026-12-29T07:40:00.000Z", at: "2026-12-29T08:12:00.000Z" }]);
  assert.deepEqual([names(approver), names(outsider)], [["Cartel de Reyes", "Coro"], ["Cartel de Reyes", "Coro"]], "everybody who may approve it, and the last one first");
  // Not whoever withdrew it, nor who sees that client and does not decide there, nor who decides somewhere else, nor who has lost the client or the permission meanwhile.
  const nobody = { uploader: [uploader], "only reads": [approver, { reads: all, can: { edit: all, approve: none } }], "without the client": [approver, { reads: none, can: both }], "of another client": [approver, { reads: new Set(["cl_other"]), can: { edit: none, approve: new Set(["cl_other"]) } }] };
  for (const [who, how] of Object.entries(nobody)) assert.deepEqual(told(...how), [], who);
  assert.deepEqual(names(approver, { reads: all, can: { edit: all, approve: bakery } }), ["Cartel de Reyes"], "of each client, what they decide there");
  // Reading it changes nothing, and the day after nobody is told.
  assert.deepEqual([names(approver).length, app.withdrawals().length], [2, 3]);
  now += 20 * 3600_000;
  assert.deepEqual([names(approver), app.withdrawals().length], [[], 3]);
  // However many are withdrawn in one day, the last ones.
  for (let n = 0; n < RECENT + 5; n++) { first(app, { id: id(500 + n), picture: id(600 + n), name: `Pieza ${n}` }); now += 1000; app.withdraw({ id: id(500 + n), n: 1 }, uploader); }
  assert.deepEqual([names(approver).length, names(approver)[0]], [RECENT, `Pieza ${RECENT + 4}`]);
});

test("nobody else withdraws a piece, nor whoever uploaded it once it has been approved, or while it has something that they have not seen or is of somebody else", () => {
  const app = store(), withdraw = (n, person = uploader) => () => app.withdraw({ id: id(1), n }, person), can = (person) => app.detail(id(1), person, both).can.withdraw;
  first(app);
  for (const person of [approver, outsider]) assert.throws(withdraw(1, person), refused(403, "not_yours"));
  for (const wrong of [{ id: id(1) }, { id: id(1), n: "1" }, { id: "x", n: 1 }, { id: [id(1)], n: 1 }]) assert.throws(() => app.withdraw(wrong, uploader), refused(422));
  assert.throws(() => app.withdraw({ id: id(9), n: 1 }, uploader), refused(404));
  assert.equal(app.detail(id(1), uploader, { edit: none, approve: all }).can.withdraw, false, "without the permission of uploading, neither");
  // Another version came while they were being asked.
  waiting(app, 102); app.add({ id: id(1), after: 1, picture: id(102), file: "v2.psd" }, uploader);
  assert.throws(withdraw(1), refused(409, "newer_version"));
  // Approved a moment before: it stays, with its approval. And a later version does not make it one that nobody has approved.
  say(app, 2, 201);
  assert.deepEqual([withdraw(2), withdraw(1)].map((late) => { try { late(); } catch ({ status, code }) { return [status, code]; } }), [[409, "already_answered"], [409, "already_answered"]]);
  waiting(app, 103); app.add({ id: id(1), after: 2, picture: id(103), file: "v3.psd" }, uploader);
  assert.throws(withdraw(3), refused(409, "already_answered"));
  assert.deepEqual([can(uploader), app.detail(id(1), approver, both).good.n, app.withdrawals()], [false, 2, []]);
  // With a version of somebody else in it, it is not only theirs: neither of the two takes away the work of the other.
  const shared = store();
  first(shared); waiting(shared, 102, outsider); shared.add({ id: id(1), after: 1, picture: id(102), file: "v2.psd" }, outsider);
  for (const person of [uploader, outsider]) { assert.throws(() => shared.withdraw({ id: id(1), n: 2 }, person), refused(403, "not_yours")); assert.equal(shared.detail(id(1), person, both).can.withdraw, false); }
});

test("a database of before opens with what it had, and one with something withdrawn opens in the version of before", async (t) => {
  const file = join(await tempDir(t, "campanas-"), "campaigns.db"), db = new DatabaseSync(file), app = pieces(db, { retention: 730, day: () => TODAY });
  first(app); first(app, { id: id(2), picture: id(102), name: "Carta" });
  db.exec("DROP TABLE withdrawn; DROP INDEX pieces_to_fold; ALTER TABLE pieces DROP COLUMN folded"); db.close();
  const again = new DatabaseSync(file), now = pieces(again, { retention: 730, day: () => TODAY });
  t.after(() => again.close());
  assert.equal(now.list({ reads: all, can: both, person: uploader }).items.length, 2);
  // The search finds what was kept before, and what the version of before keeps while it is back, which writes nothing in `folded`.
  const found = (word) => now.found({ reads: all, words: [{ word, clients: new Set() }], can: both, person: uploader }).found.map((one) => one.id);
  assert.deepEqual([found("reyes"), found("carta")], [[id(1)], [id(2)]]);
  const back = new DatabaseSync(file); back.prepare("UPDATE pieces SET name = 'Cartón', folded = NULL WHERE id = ?").run(id(2)); back.close();
  assert.deepEqual([found("carton"), found("carta")], [[id(2)], []]);
  again.prepare("UPDATE pieces SET name = 'Carta', folded = NULL WHERE id = ?").run(id(2));
  now.withdraw({ id: id(1), n: 1 }, uploader);
  // What the version of before reads: the tables that it knows, whole.
  assert.deepEqual([again.prepare("PRAGMA foreign_key_check").all(), again.prepare("PRAGMA user_version").get().user_version, now.list({ reads: all, can: both, person: uploader }).items.map(({ name }) => name)], [[], 1, ["Carta"]]);
});

test("root takes one piece away with the application open, after reading which one it is", async (t) => {
  const file = join(await tempDir(t, "campanas-"), "campaigns.db"), db = new DatabaseSync(file), app = pieces(db, { retention: 730, day: () => TODAY }), left = () => ["pieces", "versions", "decisions", "pictures"].map((table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n);
  const remove = (...args) => { const { status, stdout, stderr } = spawnSync(process.execPath, [new URL("../deploy/campaigns/server/remove.mjs", import.meta.url).pathname, ...args], { env: { CAMPAIGNS_DB: file }, encoding: "utf8" }); return [status, stdout + stderr]; };
  assert.match(remove()[1], /There are no pieces/);
  first(app); first(app, { id: id(2), picture: id(102), name: "Carta" }); say(app, 1, 201);
  assert.match(remove()[1], new RegExp(`${id(1)} .* 1 versions .*cl_bakery {2}Cartel de Reyes`));
  assert.deepEqual([remove(id(9))[0], remove(id(1))[0], left()], [1, 0, [2, 2, 1, 2]], "without «--yes» it only says which one");
  assert.equal(remove(id(1), "--yes")[0], 0);
  assert.deepEqual([left(), app.find(id(1)), app.find(id(2)).name], [[1, 1, 0, 1], null, "Carta"]);
  // What somebody withdrew is read there, and root takes its record away too.
  assert.match(remove("--withdrawn")[1], /Nothing has been withdrawn/);
  app.decide({ id: id(2), n: 1, key: id(202), decision: "changes", text: "El precio.\nY «el» \"roscón\"" }, approver); waiting(app, 103); app.add({ id: id(2), after: 1, picture: id(103), file: "carta-v2.psd" }, uploader);
  app.withdraw({ id: id(2), n: 2 }, uploader);
  // All that the guide says is there: its client, its name, its day, its files, what was said of it, who withdrew it and when.
  for (const args of [["--withdrawn"], [id(2)]]) assert.match(remove(...args)[1], new RegExp(`${id(2)} {2}withdrawn 20\\S+ by ${uploader} {2}cl_bakery {2}Carta {2}for 2027-01-03\n {4}version 2 {2}carta-v2.psd\n {4}version 1 {2}cartel-reyes-v1.psd {2}changes by ${approver} 20\\S+: "El precio.\\\\nY «el» \\\\"roscón\\\\""\n`));
  assert.equal(app.withdrawals().length, 1);
  assert.equal(remove(id(2), "--yes")[0], 0);
  assert.deepEqual(app.withdrawals(), []);
  db.close();
});

test("what does not make sense is refused, and a name does not hide what it says", () => {
  const app = store();
  waiting(app, 101);
  for (const wrong of [{ id: "1" }, { id: null }, { picture: "x" }, { client: "bakery" }, { client: null }, { name: " " }, { name: "x".repeat(121) }, { name: 3 }, { due: "2027-02-30" }, { due: "3/1/2027" }, { due: null }, { file: "" }, { file: "x".repeat(161) }, { file: null }, { id: [id(1)] }, { picture: [id(101)] }, { client: ["cl_bakery"] }, { due: ["2027-01-03"] }])
    assert.throws(() => app.make({ ...poster, ...wrong }, uploader), refused(422), JSON.stringify(wrong));
  app.make({ ...poster, name: "Cartel \u202egnp.exe\u0000 👩‍🍳", file: "reyes\u200b\n.psd" }, uploader);
  const { name, file } = app.find(id(1));
  assert.deepEqual([name, file], ["Cartel gnp.exe  👩‍🍳", "reyes .psd"]);
  for (const wrong of [{ after: "1" }, { after: undefined }, { file: " " }, { id: [id(1)] }, { picture: [id(102)] }]) assert.throws(() => app.add({ id: id(1), after: 1, picture: id(102), file: "v2.psd", ...wrong }, uploader), refused(422), JSON.stringify(wrong));
  for (const wrong of [{ n: "1" }, { key: "1" }, { id: [id(1)] }, { key: [id(201)] }, { decision: "delete" }, { decision: "changes" }, { decision: "changes", text: " \u200b " }, { decision: "changes", text: "x".repeat(2001) }, { text: "aprobada, pero cambia el precio" }])
    assert.throws(() => app.decide({ id: id(1), n: 1, key: id(201), decision: "approve", ...wrong }, approver), refused(422), JSON.stringify(wrong));
  for (const wrong of [{ id: "1" }, { id: [id(103)] }, { client: "bakery" }, { client: ["cl_bakery"] }, { small: null }, { picture: null }]) assert.throws(() => app.keep({ id: id(103), client: "cl_bakery", small, picture, ...wrong }, uploader), refused(422));
  for (const approved of [0, 1.5, NaN, 3001]) assert.throws(() => app.list({ reads: all, can: both, person: uploader, approved }), refused(422));
});

test("the list has first what is needed first, and only as many of the approved ones as are asked for", () => {
  let now = 0;
  const app = store({ now: () => ++now }), names = (more) => { const { items, more: left } = app.list({ reads: all, can: both, person: approver, ...more }); return [items.map(({ name }) => name), left]; };
  for (const [n, name, due, client] of [[1, "Tarde", "2027-01-20"], [2, "Pronto", "2027-01-02"], [3, "Coro", "2027-01-01", "cl_choir"], [4, "Hecha antes", "2027-01-05"], [5, "Hecha después", "2027-01-04"]]) first(app, { id: id(n), picture: id(100 + n), name, due, client: client ?? "cl_bakery" });
  for (const n of [4, 5]) app.decide({ id: id(n), n: 1, key: id(200 + n), decision: "approve" }, approver);
  assert.deepEqual(names(), [["Coro", "Pronto", "Tarde", "Hecha después", "Hecha antes"], 0]);
  assert.deepEqual(names({ approved: 1 }), [["Coro", "Pronto", "Tarde", "Hecha después"], 1]);
  assert.deepEqual(names({ reads: bakery }), [["Pronto", "Tarde", "Hecha después", "Hecha antes"], 0]);
  assert.deepEqual(names({ client: "cl_choir" }), [["Coro"], 0]);
  assert.deepEqual(names({ reads: none }), [[], 0]);
});

test("the search finds a piece that waits for nobody, by its name, how it is or its client, first what waits, and only of the clients of now", () => {
  let now = 1000;
  const app = store({ now: () => ++now }), word = (text, ...clients) => ({ word: text, clients: new Set(clients) }), found = (reads, ...words) => app.found({ reads, words, can: both, person: uploader }).found.map(({ title, state }) => [title, state]);
  first(app); say(app, 1, 201);
  first(app, { id: id(2), picture: id(102), name: "Vídeo de otoño" }); first(app, { id: id(3), picture: id(103), client: "cl_choir", name: "Cartel del coro", due: "2027-02-01" });
  const [last] = app.found({ reads: all, words: [word("reyes")], can: both, person: approver }).found;
  assert.deepEqual(last, { id: id(1), title: "Cartel de Reyes", due: "2027-01-03", client: { id: "cl_bakery" }, state: "Aprobada", done: true, picture: { src: "/api/campanas/v1/imagen?v=" + id(101), small: "/api/campanas/v1/miniatura?v=" + id(101), width: 30, height: 40, alt: "Cartel de Reyes, versión 1" } });
  assert.deepEqual([found(all, word("cartel")), found(all, word("video")), found(all, word("aprobada")), found(all, word("pieza"), word("lumbre", "cl_bakery"))],
    [[["Cartel del coro", "Por aprobar"], ["Cartel de Reyes", "Aprobada"]], [["Vídeo de otoño", "Por aprobar"]], [["Cartel de Reyes", "Aprobada"]], [["Vídeo de otoño", "Por aprobar"], ["Cartel de Reyes", "Aprobada"]]]);
  assert.deepEqual([found(bakery, word("coro")), found(bakery, word("x", "cl_choir")), found(none, word("cartel"))], [[], [], []]);
  for (let n = 10; n < 10 + FOUND; n++) first(app, { id: id(n), picture: id(100 + n) });
  // What waits for somebody says it as in Inicio, with its answers, and only to them.
  const video = (person, can) => app.found({ reads: all, words: [word("video")], can, person }).found[0], row = app.home({ reads: all, can: both, person: approver }).items.find((one) => one.id === id(2));
  assert.deepEqual([video(approver, both), video(uploader, both).answers, video(approver, { edit: all, approve: none }).answers], [{ ...row, state: "Por aprobar", done: false }, undefined, undefined]);
  const many = app.found({ reads: all, words: [word("cartel")], can: both, person: approver });
  assert.deepEqual([many.found.length, many.more], [FOUND, true]);
});

// ── Who may do what, with the portal in between ──────────────────────────────
const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
function passOf(person, claims = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000), text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, { sub: person, aud: "campaigns", iss: "test", iat: now, nbf: now, exp: now + 15, member_type: "team", authorization_version: 1, ...claims }].map(encoded).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), key).toString("base64url");
}
/** `may`: what each one may do and with which clients, and `agent`, in which ones the portal lets an agent look. It is read on every question, and can change half way. */
async function serverWith(t, may, { times, free, size, late = 0 } = {}) {
  const listen = async (answer) => { const server = createServer(answer); server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => { server.closeAllConnections(); server.close(); }); return "http://127.0.0.1:" + server.address().port; };
  const app = store(), portal = await listen((req, res) => {
    const { pathname, searchParams: ask } = new URL(req.url, "http://portal"), mine = may[ask.get("persona") ?? pathname.split("/").at(-1)] ?? {}, theirs = mine[ask.get("accion")] ?? [], archived = may.archived ?? [];
    const answer = pathname === "/identity/v1/me" ? { user: { id: JSON.parse(Buffer.from(req.headers["x-oiksys-identity"].split(".")[1], "base64url")).sub, member_type: "team" }, authorization_version: 1, ...(may.agent && { clientes: may.agent.map((id) => ({ id, nivel: "read" })) }) }
      : pathname === "/permisos/v1/clientes" ? { clientes: theirs.filter((client) => !archived.includes(client)), ...(ask.has("con") && may.others) } : pathname === "/permisos/v1/comprobar" ? { permitido: theirs.includes(ask.get("cliente")) } : { permisos: { campaigns: { leer: mine.given } } };
    if (!mine.given && !theirs.length && pathname === "/permisos/v1/personas/" + outsider) answer.permisos = {};
    // One of before does not know the question, and one that is in trouble does not answer it.
    if (ask.has("con") && may.refuses) res.writeHead(may.refuses);
    if (late !== null) setTimeout(() => res.end(JSON.stringify(answer)), late);
  });
  const own = await listen(campaigns({ app: "campaigns", issuer: "test", jwk, authorization: "Bearer test", pieces: app, base: portal + "/", free, size, ...(times && { times }) }));
  const call = async (person, path, body, { claims, method = body === undefined ? "GET" : "POST", at = "/api/campanas/v1/" } = {}) => {
    const response = await fetch(own + at + path, { method, redirect: "manual", headers: { "x-oiksys-identity": passOf(person, claims) }, ...(body !== undefined && { body: Buffer.isBuffer(body) ? body : JSON.stringify(body) }) }), bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, bytes, body: /json/.test(response.headers.get("content-type")) ? JSON.parse(bytes) : null };
  };
  const mini = jpeg({ width: 3, height: 4 }), up = (person, n, { client = "cl_bakery", body = Buffer.concat([mini, jpeg()]), size = mini.length, ...more } = {}) => call(person, `subida?id=${id(n)}&client=${client}&mini=${size}`, body, more);
  return { app, own, call, up, mini };
}
const story = () => ({ [uploader]: { leer: ["cl_bakery"], editar: ["cl_bakery"] }, [approver]: { leer: ["cl_bakery"], aprobar: ["cl_bakery"] }, [outsider]: { leer: ["cl_choir"], editar: ["cl_choir"], aprobar: ["cl_choir"] } });

test("an opening survives closing the application. After a week the mark leaves before the picture", async t => {
  const file = join(await tempDir(t, "poster-"), "campaigns.db");
  let now = Date.now();
  const options = { retention: 730, now: () => now, day: () => TODAY };
  const db = new DatabaseSync(file), app = pieces(db, options);
  first(app);
  app.opened(id(101), approver);
  db.close();
  const again = new DatabaseSync(file), reopened = pieces(again, options);
  t.after(() => again.close());
  assert.deepEqual(reopened.waiting()[0].opened, [approver]);
  now += 2 * 3600_000;
  assert.equal(reopened.waiting().length, 0);
  assert.deepEqual(reopened.waiting(true)[0].opened, [approver]);
  now += 7 * 86400_000;
  reopened.forget();
  assert.equal(again.prepare("SELECT count(*) AS n FROM work_opened").get().n, 0);
  assert.ok(reopened.find(id(1)));
});

test("only opening the detail counts: a picture, also the large one, is drawn by Inicio. A session is no pass to the work list", async t => {
  const { app, call } = await serverWith(t, story());
  first(app);
  assert.equal((await call(approver, "work-notices", undefined, { at: "/internal/" })).status, 401);
  for (const address of ["lista", "inicio", "miniatura?v=" + id(101), "imagen?v=" + id(101)]) assert.equal((await call(approver, address)).status, 200);
  assert.deepEqual(app.waiting()[0].opened, []);
  assert.equal((await call(approver, "pieza?item=" + id(1))).status, 200);
  assert.deepEqual(app.waiting()[0].opened, [approver]);
  waiting(app, 102);
  app.add({ ...poster, after: 1, picture: id(102) }, uploader);
  assert.deepEqual(app.waiting()[0].opened, []);
  assert.equal((await call(approver, "pieza?item=" + id(1))).status, 200);
  assert.deepEqual(app.waiting()[0].opened, [approver]);
  say(app, 2, 201);
  assert.deepEqual(app.waiting(), []);
});

test("the story by its addresses, and whoever does not have that client finds nothing at any of them", async (t) => {
  const { call, up } = await serverWith(t, story()), statusOf = async (...asked) => (await call(...asked)).status;
  assert.equal((await up(uploader, 101)).status, 201);
  assert.equal(await statusOf(uploader, "imagen?v=" + id(101)), 404, "it waits, and not even whoever sent it reads it");
  assert.deepEqual((await call(uploader, "pieza", poster)).body, { id: id(1), n: 1 });
  assert.deepEqual((await call(approver, "inicio")).body.items.map(({ context }) => context), ["Por aprobar, versión 1"]);
  const image = await call(approver, "imagen?v=" + id(101));
  assert.deepEqual([image.status, ...["content-type", "x-content-type-options", "content-security-policy", "cross-origin-resource-policy"].map((name) => image.headers.get(name)), image.bytes.equals(picture.bytes)], [200, "image/jpeg", "nosniff", "default-src 'none'; sandbox", "same-origin", true]);

  const light = await call(approver, "miniatura?v=" + id(101));
  assert.deepEqual([light.status, light.headers.get("content-type"), light.headers.get("content-security-policy"), light.bytes.equals(small.bytes)], [200, "image/jpeg", "default-src 'none'; sandbox", true]);

  const list = await call(outsider, "lista");
  assert.deepEqual([list.status, list.body.items, list.body.uploads], [200, [], ["cl_choir"]]);
  for (const path of ["pieza?item=" + id(1), "imagen?v=" + id(101), "miniatura?v=" + id(101), "cliente?client=cl_bakery", "pieza?item=" + id(9), "imagen?v=" + id(109), "miniatura?v=" + id(109), "imagen", "miniatura", "pieza"]) assert.equal(await statusOf(outsider, path), 404, path);
  assert.deepEqual([(await call(outsider, "miniaturas?v=" + id(101))).body, (await call(outsider, "inicio")).body.items, (await call(outsider, "lista?client=cl_bakery")).body.items], [{}, [], []]);
  assert.deepEqual(Object.keys((await call(approver, `miniaturas?v=${id(101)},${id(109)}`)).body), [id(101)]);
  assert.equal((await up(outsider, 102)).status, 404);
  assert.equal((await up(outsider, 102, { client: "cl_choir" })).status, 201);
  assert.equal(await statusOf(outsider, "version", { id: id(1), after: 1, picture: id(102), file: "x.psd" }), 404);
  assert.equal(await statusOf(outsider, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" }), 404);
  assert.equal(await statusOf(outsider, "pieza", { ...poster, id: id(2), picture: id(102) }), 404);

  // Each one does what they were given, and no more.
  assert.equal(await statusOf(uploader, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" }), 403);
  assert.equal((await up(approver, 103)).status, 403);
  assert.equal(await statusOf(approver, "version", { id: id(1), after: 1, picture: id(103), file: "x.psd" }), 403);
  assert.deepEqual([(await call(uploader, "pieza?item=" + id(1))).body.can, (await call(approver, "pieza?item=" + id(1))).body.can], [{ upload: true, decide: false, withdraw: true }, { upload: false, decide: true, withdraw: false }]);
  assert.equal(await statusOf(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "changes", text: "El precio es 12 €, no 21 €" }), 200);
  assert.equal(await statusOf(approver, "decision", { id: id(1), n: 1, key: id(202), decision: "approve" }), 409);
  assert.deepEqual((await call(uploader, "inicio")).body.items.map(({ text }) => text), ["El precio es 12 €, no 21 €"]);
});

test("what is answered in Inicio is the same decision as in Campañas, once, about the version that was seen, and only by whoever may decide", async (t) => {
  const may = story();
  may[approver].editar = may[uploader].aprobar = ["cl_bakery"];
  const { app, call, up } = await serverWith(t, may), entry = { id: "campaigns", label: "Campañas", icon: "apps", href: "/campanas/", home: "/api/campanas/v1/inicio" }, KEY = "app:campaigns:" + id(1), sent = [];
  /** Inicio, as the page of that person has it. `lost`: the answer does not come back. */
  async function homeOf(person, lost = () => false, key = KEY) {
    const read = async () => { const { status, body } = await call(person, "inicio"); if (status !== 200) throw Object.assign(Error(), { status }); return applicationRows(body, entry); };
    const home = createHome({ sources: { "app:campaigns": read }, address: { search: () => "", push() {}, replace() {} }, send: async (url, body) => { assert.equal(url, entry.home); sent.push(body); const answer = await call(person, "inicio", body); if (lost()) throw Error("cut"); return answer; } });
    await home.start();
    const answer = (id_, words, seen = home.find(key)?.shows.picture.src) => home.act("answer", key, home.press(key, id_, { words, seen }).press);
    return { home, answer, said: () => [home.state().problems.get(key)?.kind ?? null, home.state().done?.past ?? home.state().done?.action ?? null] };
  }
  const versions = () => app.detail(id(1), approver, both).versions.map(({ decision }) => decision && [decision.what, decision.text, decision.by]);
  const upload = async (n, person = uploader) => { await up(person, 100 + n); return call(person, n === 1 ? "pieza" : "version", n === 1 ? poster : { id: id(1), after: n - 1, picture: id(100 + n), file: `v${n}.psd` }); };
  await upload(1);

  assert.equal((await homeOf(uploader)).home.find(KEY), null, "whoever uploaded it has nothing to answer");
  assert.deepEqual((await call(uploader, "inicio", { id: id(1), revision: 1, answer: "approve", key: id(200) })).body.error, { code: "own_version" });
  // The answer is lost, and it is pressed again: it is one decision.
  let cut = true;
  const first_ = await homeOf(approver, () => cut), row = first_.home.find(KEY), press = first_.home.press(KEY, "changes", { words: "Más grande", seen: row.shows.picture.src }).press;
  assert.equal(await first_.home.act("answer", KEY, press), false);
  assert.deepEqual([first_.said()[0], versions()], ["unknown", [["changes", "Más grande", approver]]]);
  assert.deepEqual((await call(approver, "inicio", sent[0])).body, { done: true });
  assert.deepEqual([versions(), Object.keys(sent[0])], [[["changes", "Más grande", approver]], ["id", "revision", "answer", "key", "words"]]);
  cut = false;

  // With the 2 in front of them, the 3 arrives: nobody approves the one that they have not seen.
  await upload(2);
  const late = await homeOf(approver);
  await upload(3);
  assert.equal(await late.answer("approve"), false);
  assert.deepEqual([late.said(), late.home.find(KEY).answering.revision, versions()[0]], [["newer", null], 3, null]);
  assert.deepEqual(late.home.press(KEY, "approve", { seen: row.shows.picture.src }), { lacks: "picture" });
  // Two people at once: one decision, and the other one is told that it was already decided.
  const other = "44444444-4444-4444-8444-444444444444";
  may[other] = { leer: ["cl_bakery"], aprobar: ["cl_bakery"] };
  const second = await homeOf(other);
  assert.deepEqual([await second.answer("approve"), second.said(), second.home.find(KEY), second.home.recent().map(({ name }) => name)], [true, [null, "Aprobada"], null, []]);
  assert.deepEqual([await late.answer("changes", "Tarde"), late.said(), late.home.recent().map(({ name, state }) => [name, state])], [false, [null, "decided"], [["Cartel de Reyes", "Aprobada"]]]);
  assert.deepEqual(versions()[0], ["approve", "", other]);

  // Whoever uploaded another one withdraws it while they look at it.
  await up(uploader, 109);
  await call(uploader, "pieza", { ...poster, id: id(9), picture: id(109), name: "Tarjeta" });
  const mistaken = await homeOf(approver, undefined, "app:campaigns:" + id(9));
  assert.equal((await call(uploader, "retirada", { id: id(9), n: 1 })).status, 200);
  assert.deepEqual([await mistaken.answer("approve"), mistaken.said(), mistaken.home.find("app:campaigns:" + id(9))], [false, [null, "withdrawn"], null]);

  // With the page open they lose the permission, and then the client: nothing is written, and it is not offered again.
  await upload(4);
  const without = await homeOf(approver);
  may[approver].aprobar = [];
  assert.deepEqual([await without.answer("approve"), without.said(), without.home.find(KEY)], [false, [null, "left"], null]);
  may[approver].aprobar = ["cl_bakery"];
  const gone = await homeOf(approver);
  may[approver].leer = may[approver].aprobar = ["cl_choir"];
  assert.deepEqual([await gone.answer("approve"), gone.said(), gone.home.recent()], [false, [null, "left"], []]);
  assert.equal(versions()[0], null);
  may[approver].leer = may[approver].aprobar = ["cl_bakery"];
  // Asked for directly, with something that is not an answer.
  const good = { id: id(1), revision: 4, answer: "approve", key: id(210) };
  for (const wrong of [{ answer: "delete" }, { answer: undefined }, { key: "x" }, { key: undefined }, { revision: "4" }, { revision: undefined }, { words: "No hacen falta" }, { answer: "changes" }, { answer: "changes", words: " " }, { answer: "changes", words: "\u3164" }, { answer: "changes", words: "\u200d" }, { answer: "changes", words: "a".repeat(2001) }, { answer: "changes", words: ["x"] }, { done: true, answer: undefined }]) assert.equal((await call(approver, "inicio", { ...good, ...wrong })).status, 422, JSON.stringify(wrong));
  for (const claims of [{ canal: "mcp" }, { member_type: "client" }]) assert.equal((await call(approver, "inicio", good, { claims })).status, 403);
  assert.equal((await call(outsider, "inicio", good)).status, 404);
  assert.equal(versions()[0], null);
});

test("a pass that is not of this person, of this application and of now does not enter, nor one that came by a tool", async (t) => {
  const { call, own, up } = await serverWith(t, story()), other = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey, now = Math.floor(Date.now() / 1000);
  await up(uploader, 101);
  await call(uploader, "pieza", poster);
  const ask = async (pass, path = "/api/campanas/v1/lista") => (await fetch(own + path, { redirect: "manual", headers: pass === null ? {} : { "x-oiksys-identity": pass } })).status;
  for (const pass of [null, "", "a", "a.b.c", "a.b.c.d", passOf(approver, {}, other), passOf(approver, { aud: "appointments" }), passOf(approver, { iss: "other" }), passOf(approver, { exp: now + 3600 }), passOf(approver).slice(0, -4)]) {
    assert.equal(await ask(pass), 401, String(pass).slice(0, 20));
    assert.equal(await ask(pass, "/campanas/"), 401);
  }
  // One of ours that ran out on the way: nothing is read with it, and whoever opens the page goes for another.
  const late = passOf(approver, { iat: now - 60, nbf: now - 60, exp: now - 45 }), again = await fetch(own + "/campanas/?item=" + id(1), { redirect: "manual", headers: { "x-oiksys-identity": late } });
  assert.deepEqual([await ask(late), again.status, again.headers.get("location")], [401, 302, "/campanas/?item=" + id(1)]);
  assert.equal((await call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" }, { claims: { iat: now - 60, nbf: now - 60, exp: now - 45 } })).status, 401);
  for (const claims of [{ canal: "mcp" }, { herramienta: "aprobar" }, { intento: id(1) }, { member_type: "client" }, { authorization_version: 2 }]) {
    assert.equal(await ask(passOf(approver, claims)), 403, JSON.stringify(claims));
    assert.equal((await call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" }, { claims })).status, 403);
  }
  assert.equal((await call(approver, "pieza?item=" + id(1))).body.state, "review");
  assert.equal((await fetch(own + "/api/campanas/salud")).status, 200);
});

test("by its addresses, only whoever uploaded a piece withdraws it, and whoever was about to approve it reads why it is not there", async (t) => {
  const may = story(), { app, call, up } = await serverWith(t, may), withdraw = async (person, body = { id: id(1), n: 1 }, more) => { const { status, body: said } = await call(person, "retirada", body, more); return [status, said?.error?.code]; };
  may[id(7)] = { leer: ["cl_bakery"], editar: ["cl_bakery"], aprobar: ["cl_bakery"] };
  await up(uploader, 101); await call(uploader, "pieza", poster);
  // Whoever does not see that client, whoever only approves, whoever uploads for it too, and an agent of whoever uploaded it.
  assert.deepEqual([await withdraw(outsider), await withdraw(approver), await withdraw(id(7)), await withdraw(uploader, undefined, { claims: { canal: "mcp" } })], [[404, "not_found"], [403, "forbidden"], [403, "not_yours"], [403, "forbidden"]]);
  assert.equal((await call(uploader, "retirada")).status, 405);
  // The agent of whoever uploaded it, with the pass that the portal gives it: it searches with it, and withdraws nothing, whatever it says that it is for.
  may.agent = ["cl_bakery"];
  const agent = (operation) => ({ claims: { canal: "agent", connection_id: id(40), operation } });
  assert.equal((await call(uploader, "buscar?word=cartel", undefined, agent("campaigns.search@1"))).body.found.length, 1);
  for (const operation of ["campaigns.search@1", "campaigns.withdraw@1", undefined]) {
    assert.deepEqual(await withdraw(uploader, undefined, agent(operation)), [403, "forbidden"], operation);
    assert.deepEqual(await withdraw(uploader, { id: id(1), n: 1 }, { ...agent(operation), at: "/api/campanas/v1/buscar?/../" }), [403, "forbidden"], operation);
  }
  assert.deepEqual([app.find(id(1)) !== null, app.withdrawals().length], [true, 0]);
  // Without the permission of now, neither whoever uploaded it.
  may[uploader].editar = []; assert.deepEqual(await withdraw(uploader), [403, "forbidden"]); may[uploader].editar = ["cl_bakery"];
  assert.ok(app.find(id(1)));
  assert.deepEqual(await withdraw(uploader), [200, undefined]);
  assert.deepEqual([(await call(approver, "inicio")).body.items, (await call(approver, "lista")).body.items, (await call(approver, "buscar?word=cartel")).body.found, (await call(approver, "cliente?client=cl_bakery")).body.work], [[], [], [], []]);
  // In Inicio, one line for whoever was about to approve it, with what they may do at that moment.
  const told = async (person) => { const { status, body: said } = await call(person, "inicio"); return status === 200 ? said.withdrawn.map(({ title, person: by }) => [title, by.id]) : status; }, { leer, aprobar } = may[approver];
  assert.deepEqual([await told(approver), await told(uploader), await told(outsider)], [[["Cartel de Reyes", uploader]], [], []]);
  may[approver].aprobar = []; assert.deepEqual(await told(approver), [], "they no longer decide there"); Object.assign(may[approver], { leer: ["cl_choir"], aprobar });
  assert.deepEqual(await told(approver), [], "the client was taken from them meanwhile"); Object.assign(may[approver], { leer, aprobar });
  for (const path of ["pieza?item=" + id(1), "imagen?v=" + id(101), "miniatura?v=" + id(101)]) assert.equal((await call(uploader, path)).status, 404, path);
  const press = { id: id(1), key: id(201) };
  for (const [path, body] of [["decision", { ...press, n: 1, decision: "approve" }], ["inicio", { ...press, revision: 1, answer: "approve" }]]) { const { status, body: said } = await call(approver, path, body); assert.deepEqual([status, said.error.code], [409, "withdrawn"], path); }
  assert.deepEqual([await withdraw(uploader), await withdraw(outsider)], [[200, undefined], [404, "not_found"]], "again, and whoever does not see that client learns nothing");
});

test("of an approval and a withdrawal at once one counts, and the other is told", async (t) => {
  for (let turn = 0; turn < 6; turn++) {
    const { app, call } = await serverWith(t, story());
    first(app);
    const asks = [() => call(uploader, "retirada", { id: id(1), n: 1 }), () => call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" })];
    const answers = await Promise.all((turn % 2 ? asks : asks.reverse()).map((ask) => ask())), [away, yes] = turn % 2 ? answers : answers.reverse();
    if (app.find(id(1))) assert.deepEqual([yes.status, away.status, away.body.error.code, app.find(id(1)).good, app.withdrawals()], [200, 409, "already_answered", 1, []]);
    else assert.deepEqual([away.status, yes.status, yes.body.error.code, app.withdrawals().length], [200, 409, "withdrawn", 1]);
  }
});

test("a permission that is taken away while a picture is on its way is not one any more when the version is made", async (t) => {
  const may = story(), { app, call, up } = await serverWith(t, may);
  assert.equal((await up(uploader, 101)).status, 201);
  may[uploader].editar = [];
  assert.equal((await call(uploader, "pieza", poster)).status, 403);
  may[uploader] = { leer: [], editar: ["cl_bakery"], given: ["cl_bakery"] };
  assert.equal((await call(uploader, "pieza", poster)).status, 404, "nor for whoever no longer sees that client");
  assert.equal(app.find(id(1)), null);
});

test("whoever has no client is told why, and whoever has no permission does not see the page", async (t) => {
  const { call } = await serverWith(t, { [uploader]: { given: "*" }, [approver]: { given: ["cl_bakery"] }, [outsider]: {} });
  assert.deepEqual([(await call(uploader, "lista")).body.waiting, (await call(approver, "lista")).body.waiting, (await call(uploader, "inicio")).body.items], ["company", "person", []]);
  assert.equal((await call(outsider, "lista")).status, 403);
  const page = await call(outsider, "", undefined, { at: "/campanas/" });
  assert.deepEqual([page.status, page.headers.get("location")], [302, "/_shell/sin-acceso/campaigns/"]);
});

test("a picture that is not one, that is too heavy or for which there is no room is not kept, and the answer says which", async (t) => {
  const GB = 1024 ** 3;
  let free = Infinity, size = 0;
  const { app, call, up, mini } = await serverWith(t, story(), { free: () => free, size: () => size }), codeOf = async (asked) => { const { status, body } = await asked; return [status, body?.error?.code ?? null]; };
  assert.deepEqual(await codeOf(up(uploader, 101, { body: Buffer.concat([mini, Buffer.from("<script>alert(1)</script>")]) })), [422, "invalid_picture"]);
  assert.deepEqual(await codeOf(up(uploader, 101, { body: Buffer.concat([jpeg({ width: 4000, height: 1000 }), jpeg()]), size: jpeg().length })), [422, "invalid_picture"], "a small one that is not small");
  for (const size of [0, -1, 1.5, "x", 50_000]) assert.deepEqual(await codeOf(up(uploader, 101, { size })), [422, "invalid_picture"], String(size));
  assert.deepEqual(await codeOf(up(uploader, "x".repeat(12))), [422, "invalid_picture"]);
  assert.deepEqual(await codeOf(up(uploader, 101, { body: Buffer.alloc(3_000_000) })).catch(() => [413, "too_large"]), [413, "too_large"]);
  // The nightly copy needs twice the installation and 1 GB more (check_space, deploy/server/nightly.py). Of 40 GB, with what else there is
  // in one, Campañas has to stop before the copy does.
  for (size = 1 * GB; size < 39 * GB; size += GB) {
    free = 40 * GB - size;
    const [status, code] = await codeOf(up(uploader, 101, { body: Buffer.alloc(9), size: 4 })), copied = free >= 2 * (size + GB) + GB;
    assert.ok(status === 507 ? code === "no_room" : status === 422 && copied, `${size / GB} GB: ${status}`);
  }
  [free, size] = [3 * GB - 1, 0];
  assert.deepEqual(await codeOf(up(uploader, 101)), [507, "no_room"]);
  assert.throws(() => app.make(poster, uploader), refused(410), "none of them waits");
  assert.equal((await call(uploader, "pieza", poster)).status, 410);
  assert.deepEqual(await codeOf(call(uploader, "pieza", Buffer.from("{"))), [422, "invalid_request"]);
  assert.deepEqual(await codeOf(call(uploader, "lista", {})), [405, "method_not_allowed"]);
  assert.deepEqual(await codeOf(call(uploader, "borrar", {})), [404, "not_found"]);
});

test("an upload that is slow arrives, one that is too slow is told so, and one that is cut leaves nothing", { timeout: 30_000 }, async (t) => {
  const { app, own, call, mini } = await serverWith(t, story(), { times: { portal: 7000, upload: 1500, body: 1000 } }), whole = Buffer.concat([mini, jpeg()]);
  /** Sent in ten parts, `pause` ms apart; `cut`, the connection goes after that many. */
  const drip = (n, pause, cut = Infinity) => new Promise((resolve) => {
    const req = request(`${own}/api/campanas/v1/subida?id=${id(n)}&client=cl_bakery&mini=${mini.length}`, { method: "POST", headers: { "x-oiksys-identity": passOf(uploader), "content-length": whole.length } }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", () => resolve("cut"));
    const step = Math.ceil(whole.length / 10);
    let sent = 0;
    const next = () => { if (sent === cut) return req.destroy(); if (sent === 10 || req.destroyed) return req.end(); req.write(whole.subarray(sent * step, ++sent * step)); setTimeout(next, pause); };
    next();
  });
  assert.deepEqual(await Promise.all([drip(101, 60), drip(102, 400), drip(103, 20, 5)]), [201, 408, "cut"]);
  assert.equal((await call(uploader, "pieza", poster)).status, 201);
  for (const n of [102, 103]) assert.equal((await call(uploader, "pieza", { ...poster, id: id(n), picture: id(n) })).status, 410, String(n));
  assert.equal(app.list({ reads: all, can: both, person: uploader }).items.length, 1);
});

test("whoever begins uploads and stops keeps out nobody but themselves", { timeout: 30_000 }, async (t) => {
  const may = story(), { own, up, mini } = await serverWith(t, { ...may, [approver]: { ...may[approver], editar: ["cl_bakery"] } }, { times: { portal: 7000, upload: 2500, body: 1000 } });
  const stopped = (n) => new Promise((resolve) => {
    const req = request(`${own}/api/campanas/v1/subida?id=${id(n)}&client=cl_bakery&mini=${mini.length}`, { method: "POST", headers: { "x-oiksys-identity": passOf(uploader), "content-length": 500 } }, (res) => { res.resume(); res.on("end", () => resolve(res.statusCode)); });
    req.on("error", () => resolve("cut"));
    req.write(mini.subarray(0, 10));
  });
  const held = Array.from({ length: 12 }, (_, n) => stopped(110 + n));
  await new Promise((resolve) => setTimeout(resolve, 700));
  assert.deepEqual([(await up(approver, 101)).status, (await up(uploader, 102)).status], [201, 503]);
  assert.deepEqual((await Promise.all(held)).sort(), [408, 408, 408, ...Array(9).fill(503)]);
  assert.equal((await up(uploader, 102)).status, 201, "and their places come back");
});

test("whoever uploads is told where nobody else can approve, and not when the portal does not know", async (t) => {
  const may = story(), { call, up } = await serverWith(t, may), alone = async (person = uploader, asking = "") => { const { body } = await call(person, "lista" + asking); return [body.nobody, body.alone]; };
  may[uploader] = { leer: ["cl_bakery", "cl_choir"], editar: ["cl_bakery", "cl_choir"], aprobar: ["cl_bakery"] };
  const quiet = [false, []], upload = async (n, client) => { await up(uploader, 100 + n, { client }); assert.equal((await call(uploader, "pieza", { ...poster, id: id(n), picture: id(100 + n), client })).status, 201); };
  // With nothing uploaded, only whether there is somebody. In a company of two, which clients would say what the other one may do.
  for (const others of [["cl_choir"], ["cl_bakery"], ["cl_bakery", "cl_choir"]]) { may.others = { otros: others }; assert.deepEqual(await alone(), quiet, String(others)); }
  may.others = { otros: [] };
  assert.deepEqual([await alone(), await alone(approver)], [[true, []], quiet], "it is only for whoever uploads");
  // Of what they have uploaded they do need to know it, also while they look at another client.
  await upload(1, "cl_bakery"); may.others = { otros: ["cl_choir"] };
  assert.deepEqual([await alone(), await alone(uploader, "?client=cl_choir"), await alone(approver)], [[false, ["cl_bakery"]], [false, ["cl_bakery"]], quiet], "their own permission does not count");
  may.others = { otros: ["cl_bakery"] };
  assert.deepEqual(await alone(), quiet, "nothing of theirs waits in the other one");
  may.others = { otros: "cl_bakery" };
  assert.deepEqual(await alone(), quiet);
  may.others = undefined;
  assert.deepEqual(await alone(), quiet, "a portal of before says nothing of it");
  may.others = { otros: [] };
  for (may.refuses of [400, 403, 503]) { const { status, body } = await call(uploader, "lista"); assert.deepEqual([status, body.nobody, body.alone, body.uploads], [200, false, [], ["cl_bakery", "cl_choir"]], `${may.refuses}: the rest of the page is there`); }
  may.refuses = undefined;
  // Once it is decided on, it needs nobody.
  assert.equal((await call(approver, "decision", { id: id(1), n: 1, key: id(30), decision: "approve" })).status, 200);
  assert.deepEqual(await alone(), [true, []]);
});

test("whoever loses the client loses the picture too, with the address from before", async (t) => {
  const may = story(), { call, up } = await serverWith(t, may);
  await up(uploader, 101);
  await call(uploader, "pieza", poster);
  const [{ picture }] = (await call(approver, "inicio")).body.items, block = (await call(approver, "cliente?client=cl_bakery")).body;
  assert.deepEqual(block.work.map(({ picture: { src }, person, state }) => [src, person.id, state]), [[picture.src, uploader, "Por aprobar"]]);
  const read = async () => Promise.all([picture.src, picture.small].map(async (address) => (await call(approver, address.replace("/api/campanas/v1/", ""))).status));
  assert.deepEqual(await read(), [200, 200]);
  assert.deepEqual([(await call(approver, "buscar?word=cartel")).body.found.map((one) => one.id), (await call(approver, "buscar?word=")).status, (await call(approver, "buscar?word=a", {})).status], [[id(1)], 422, 405]);
  may[approver] = { leer: ["cl_choir"], aprobar: ["cl_choir"] };
  assert.deepEqual(await read(), [404, 404]);
  const after = [await call(approver, "inicio"), await call(approver, "cliente?client=cl_bakery"), await call(approver, "buscar?word=cartel"), await call(approver, "buscar?word=x+cl_bakery")];
  assert.deepEqual([after[0].body.items, after[1].status, ...after.slice(2).map(({ status, body }) => [status, body.found])], [[], 404, [200, []], [200, []]]);
  assert.equal(after.some(({ bytes }) => bytes.includes(picture.src.slice(-36))), false, "nor is its address in any answer");
});

test("one search at a time for each person, and somebody else is answered in between", async (t) => {
  const { app, call, up } = await serverWith(t, story()), { found } = app, looked = [];
  await up(uploader, 101); await call(uploader, "pieza", poster);
  let turn = 0;
  app.found = (asked) => { looked.push(turn); setImmediate(() => turn++); if (looked.length === 2) throw Error("one that fails"); return found(asked); };
  const told = await Promise.all(Array.from({ length: 12 }, async () => { const { status, body } = await call(approver, "buscar?word=cartel"); return [status, body.found?.length]; }));
  assert.deepEqual([told.filter(([status, n]) => status === 200 && n === 1).length, told.filter(([status]) => status === 503).length, new Set(looked).size], [11, 1, 12], "one that fails holds nobody back, and no two in the same turn");
});

test("a client with many pieces shows the ones that wait and the last ones approved, and says how many more there are", () => {
  let now = Date.UTC(2026, 11, 1);
  const app = store({ now: () => (now += 60_000) });
  for (let n = 1; n <= SHOWN + 3; n++) {
    waiting(app, 300 + n);
    app.make({ ...poster, id: id(n), picture: id(300 + n), name: `Pieza ${n}` }, uploader);
    if (n > 1) app.decide({ id: id(n), n: 1, key: id(400 + n), decision: "approve" }, approver);
  }
  const { work, more } = app.record("cl_bakery");
  assert.deepEqual([work.length, more, work[0].title, work[1].title, work[0].done, work[1].done], [SHOWN, 3, "Pieza 1", `Pieza ${SHOWN + 3}`, undefined, true]);
});

test("nothing is written of a client that is archived while the request arrives", async (t) => {
  const may = story(); may[uploader].given = ["cl_bakery"];
  const { app, call, up } = await serverWith(t, may), find = app.clientOfPiece;
  first(app);
  // Between who asks and the write: the piece is looked for in the middle.
  app.clientOfPiece = (item) => { may.archived = ["cl_bakery"]; return find(item); };
  assert.equal((await call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" })).status, 404);
  app.clientOfPiece = find;
  assert.deepEqual([app.find(id(1)).what, (await up(uploader, 102)).status], [null, 404]);
  may.archived = [];
  assert.equal((await call(approver, "decision", { id: [id(1)], n: 1, key: id(201), decision: "approve" })).status, 422, "a list is not an identifier");
  assert.equal((await call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" })).status, 200);
});

test("a portal that does not answer leaves nothing saved, and it is known before the gateway gives up", { timeout: 20_000 }, async (t) => {
  const { app, call } = await serverWith(t, story(), { late: null, times: { portal: 500, upload: 1000, body: 1000 } });
  first(app);
  const answer = await call(approver, "decision", { id: id(1), n: 1, key: id(201), decision: "approve" });
  assert.deepEqual([answer.status, answer.body.error.code, app.detail(id(1), approver, both).state], [503, "unavailable", "review"]);
});

test("the portal takes the package as it is, with a minute for its uploads, and offers it in Inicio and beside a client", async (t) => {
  const dir = await tempDir(t, "campanas-"), app = join(dir, "modules/campaigns");
  await cp(new URL("../deploy/workshop/", import.meta.url).pathname, dir, { recursive: true });
  await mkdir(app, { recursive: true });
  await cp(new URL("../deploy/campaigns/oiksys-modulo.json", import.meta.url), join(app, "oiksys-modulo.json"));
  const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { campaigns: { roles: roles.roles.map((role) => role.id).filter((one) => one !== "client") } } }));
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import { ROUTES, INSTALLED } from "./src/modules.mjs"; const { interfaz, acceso } = INSTALLED.get("campaigns").manifest; console.log(JSON.stringify([ROUTES, interfaz, Object.keys(acceso.acciones)]))`],
    { cwd: new URL("..", import.meta.url), encoding: "utf8", env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(out.trim().split("\n").at(-1)), [[{ id: "campaigns", path: "campanas", page: true, health: "/api/campanas/salud", protected: "/api/campanas/v1/lista", timeout: 60 }],
    { menu: true, inicio: "/api/campanas/v1/inicio", cliente: "/api/campanas/v1/cliente", busqueda: ["leer"] }, ["leer", "editar", "aprobar"]]);
});
