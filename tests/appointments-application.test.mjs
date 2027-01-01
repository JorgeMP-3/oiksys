import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { appointments } from "../deploy/appointments/server/application.mjs";
import { application } from "../devkit/modules/application.mjs";
import { addDays, book, FOUND, localDay, Refused } from "../deploy/appointments/server/book.mjs";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { tempDir } from "../test-support/tmp.mjs";
import { execFileSync } from "node:child_process";

const [ana, bea] = ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"], TODAY = "2026-12-28";
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, all = new Set(["cl_a", "cl_b"]), none = new Set();
const can = { edit: all, arrive: all };
const visits = (day = () => TODAY) => book(new DatabaseSync(":memory:"), { retention: 30, day });
const refused = (status) => (error) => error instanceof Refused && error.status === status;

test("an appointment is written once, is seen only with its client and leaves Inicio when somebody says that they have come", () => {
  const app = visits(), one = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: " Primera clase " };
  assert.deepEqual(app.make(one, ana), { id: id(1) });
  assert.deepEqual(app.make(one, ana), { id: id(1) }, "the same press again");
  assert.throws(() => app.make({ ...one, time: "10:00" }, ana), refused(409));
  app.make({ id: id(2), client: "cl_b", date: TODAY, time: "08:00", reason: "Ensayo" }, bea);
  app.make({ id: id(3), client: "cl_a", date: addDays(TODAY, 3), time: "17:00", reason: "Segunda clase" }, ana);
  assert.deepEqual(app.home({ reads: all, can }).items.map(({ title, client }) => [title, client]), [["08:00 · Ensayo", { id: "cl_b" }], ["09:15 · Primera clase", { id: "cl_a" }]]);
  assert.deepEqual(app.home({ reads: new Set(["cl_a"]), can: { ...can, arrive: none } }).items, [{ id: id(1), title: "09:15 · Primera clase", due: TODAY, time: "09:15", person: { id: ana }, client: { id: "cl_a" } }]);

  assert.deepEqual(app.arrive({ id: id(1), revision: 0, done: true }, ana), { revision: 1, done: true });
  assert.throws(() => app.arrive({ id: id(1), revision: 0, done: true }, bea), refused(409), "somebody pressed first");
  assert.throws(() => app.arrive({ id: id(1), revision: 1, done: false }, bea), refused(403), "only who said it takes it back");
  assert.throws(() => app.arrive({ id: id(3), revision: 0, done: true }, ana), refused(404), "not before the day");
  assert.deepEqual(app.home({ reads: all, can }).items.map((row) => row.id), [id(2)]);
  assert.deepEqual(app.record("cl_a"), { schema_version: "oiksys-work.v1", client_id: "cl_a", items: [
    { label: "Última cita", text: "28 dic · 09:15 · Primera clase" }, { label: "Próxima cita", text: "31 dic · 17:00 · Segunda clase" }],
    work: [{ id: id(3), title: "17:00 · Segunda clase", due: "2026-12-31", time: "17:00", person: { id: ana }, state: "Próxima cita" }, { id: id(1), title: "09:15 · Primera clase", due: TODAY, time: "09:15", person: { id: ana }, state: "Última cita", done: true }] });
  assert.deepEqual(app.arrive({ id: id(1), revision: 1, done: false }, ana), { revision: 2, done: false });

  const week = app.list({ from: TODAY, reads: new Set(["cl_a"]), can: { edit: none, arrive: all }, person: bea });
  assert.deepEqual(week.items.map((one) => [one.id, one.can]), [[id(1), ["llegada"]], [id(3), []]]);
  // Its page draws the hours of a day: which one it is there, and who noted each one, as in Inicio.
  assert.match(week.now, /^\d\d:\d\d$/);
  assert.deepEqual(week.items.map(({ by }) => by), [ana, ana]);
  app.cancel({ id: id(3), revision: 0 });
  assert.equal(app.find(id(3)), null);
  assert.throws(() => app.cancel({ id: id(3), revision: 0 }), refused(404));
});

const word = (text, ...clients) => ({ word: text, clients: new Set(clients) });
test("the search finds an appointment of any day by what it is for, its hour or its client, first what is to come, and only of the clients of now", () => {
  const app = visits(), at = (n, days, client, reason, time = "09:15") => app.make({ id: id(n), client, date: addDays(TODAY, days), time, reason }, ana);
  at(1, -20, "cl_a", "Clase de violín"); at(2, 30, "cl_a", "Clase de violín"); at(3, 0, "cl_b", "Audición", "17:00"); at(4, -2, "cl_b", "Clase de canto");
  app.arrive({ id: id(3), revision: 0, done: true }, ana);
  const found = (reads, ...words) => app.found({ reads, words }).found.map((one) => one.id);
  assert.deepEqual(app.found({ reads: all, words: [word("violin")] }), { schema_version: "oiksys-work.v1", more: false, found: [
    { id: id(2), title: "09:15 · Clase de violín", due: "2027-01-27", time: "09:15", person: { id: ana }, client: { id: "cl_a" } },
    { id: id(1), title: "09:15 · Clase de violín", due: "2026-12-08", time: "09:15", person: { id: ana }, client: { id: "cl_a" }, state: "Sin marcar si vino", done: true }] });
  assert.deepEqual([found(all, word("cita")), found(all, word("17:00")), found(all, word("clase"), word("sol", "cl_b")), found(all, word("clase"), word("sol"))], [[id(3), id(2), id(4), id(1)], [id(3)], [id(4)], []]);
  assert.deepEqual(app.found({ reads: all, words: [word("audicion")] }).found[0].state, "Vino");
  // Of a client they do not see, nothing: neither by its words nor by naming the client.
  assert.deepEqual([found(new Set(["cl_a"]), word("canto")), found(new Set(["cl_a"]), word("x", "cl_b")), found(none, word("clase"))], [[], [], []]);
  for (let n = 10; n < 10 + FOUND; n++) at(n, n, "cl_a", "Clase de violín");
  const many = app.found({ reads: all, words: [word("violin")] });
  assert.deepEqual([many.found.length, many.more, many.found[0].id], [FOUND, true, id(10)]);
});

test("what a version of before noted is found at once, also what it notes when somebody goes back to it, and that version opens this one", async (t) => {
  const file = join(await tempDir(t, "appointments-"), "book.db"), old = new DatabaseSync(file), options = { retention: 30, day: () => TODAY }, found = (app, ...words) => app.found({ reads: all, words }).found.map((one) => one.id);
  // The table as 1.7.0 left it, and what it writes.
  old.exec("CREATE TABLE visits (id TEXT PRIMARY KEY, client TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, reason TEXT NOT NULL, made_by TEXT NOT NULL, made_at INTEGER NOT NULL, arrived_by TEXT, revision INTEGER NOT NULL DEFAULT 0)");
  const note = (db, n, reason) => db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at) VALUES (?, 'cl_a', ?, '09:15', ?, ?, 0)").run(id(n), addDays(TODAY, n), reason, ana);
  note(old, 1, "Audición de violín"); old.close();
  let app = book(new DatabaseSync(file), options);
  assert.deepEqual([found(app, word("audicion")), app.find(id(1)).reason], [[id(1)], "Audición de violín"]);
  app.make({ id: id(2), client: "cl_a", date: TODAY, time: "10:00", reason: "Audición de piano" }, ana);
  // Back to it, with this one open or not: it notes one, and moves another to an hour that is looked for.
  const back = new DatabaseSync(file); note(back, 3, "Audición de canto"); back.prepare("UPDATE visits SET time = '19:45', revision = revision + 1 WHERE id = ?").run(id(1)); back.close();
  assert.deepEqual([found(app, word("audicion")), found(app, word("19:45"))], [[id(2), id(1), id(3)], [id(1)]]);
  app = book(new DatabaseSync(file), options);
  assert.deepEqual(found(app, word("audicion"), word("canto")), [id(3)]);
});

test("the approved move and its receipt survive together or neither does, even across a restart", async t => {
  const file = join(await tempDir(t, "appointments-"), "book.db");
  let db = new DatabaseSync(file), clock = new Date(2026, 11, 28, 8);
  const options = { retention: 30, day: () => localDay(clock), now: () => clock.getTime() };
  let app = book(db, options);
  const visit = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" };
  app.make(visit, ana);
  const seal = app.prepareMove({ client: "cl_a", date: TODAY, time: "11:00" });
  const move = () => app.approvedMove(id(2), bea, "cl_a", seal);
  db.exec("CREATE TEMP TRIGGER cut BEFORE INSERT ON approved_moves BEGIN SELECT RAISE(ABORT, 'cut'); END");
  assert.throws(move, /cut/);
  db.close();
  db = new DatabaseSync(file);
  app = book(db, options);
  assert.deepEqual([app.find(visit.id).revision, app.receipt(id(2), bea)], [0, false]);
  move();
  db.close();
  db = new DatabaseSync(file);
  app = book(db, options);
  move();
  assert.deepEqual([app.find(visit.id).revision, app.receipt(id(2), bea), app.receipt(id(2), ana)], [1, true, false]);
  app.cancel({ id: visit.id, revision: 1 });
  move();
  assert.equal(app.find(visit.id), null);
  assert.equal(app.receipt(id(2), bea), true);
  clock = new Date(2027, 0, 29);
  app.forget();
  assert.equal(app.receipt(id(2), bea), false);
  db.close();
});

test("an approved new appointment and its receipt are saved together or neither is, and it does not come back whatever is done with it", async t => {
  const file = join(await tempDir(t, "appointments-"), "book.db"), options = { retention: 30, day: () => TODAY, now: () => new Date(2026, 11, 28, 8).getTime() }, seen = new Set(["cl_a"]);
  let db = new DatabaseSync(file), app = book(db, options);
  const again = () => { db.close(); db = new DatabaseSync(file); app = book(db, options); }, ask = { client: "cl_a", date: TODAY, time: "11:00", reason: "Clase" };
  const seal = app.prepareMake(ask, seen), make = (part = id(2)) => app.approvedMake(part, bea, "cl_a", seal);
  assert.deepEqual(seal, { change: { date: TODAY, time: "11:00", reason: "Clase" }, busy: false });
  db.exec("CREATE TEMP TRIGGER cut BEFORE INSERT ON approved_moves BEGIN SELECT RAISE(ABORT, 'cut'); END");
  assert.throws(make, /cut/);
  again();
  assert.deepEqual([app.find(id(2)), app.receipt(id(2), bea)], [null, false]);
  make(); again(); make();
  const { made_by, revision, time, reason } = app.find(id(2));
  assert.deepEqual([made_by, revision, time, reason, app.receipt(id(2), bea), app.receipt(id(2), ana)], [bea, 0, "11:00", "Clase", true, false]);
  assert.equal(db.prepare("SELECT count(*) AS n FROM visits").get().n, 1);
  // Of another part it is another appointment, and nobody has read that they coincide.
  assert.throws(() => make(id(3)), (error) => error.code === "slot_taken");
  // Moved, and then cancelled, by hand: the first yes says nothing more of it.
  app.move({ id: id(2), revision: 0, date: TODAY, time: "17:00" }, ana);
  make();
  assert.equal(app.find(id(2)).time, "17:00");
  app.cancel({ id: id(2), revision: 1 }, ana);
  make();
  assert.deepEqual([app.find(id(2)), app.receipt(id(2), bea)], [null, true]);
  db.close();
});

test("a time that was already taken is accepted only with the ones that were there: another one stops it, made or moved, and one that leaves does not", () => {
  const clock = new Date(2026, 11, 28, 8).getTime(), stops = (run) => assert.throws(run, (error) => error.code === "slot_taken"), long = (n) => `${String(n).padStart(8, "0")}-0000-4000-8000-000000000000`;
  const start = () => {
    const app = book(new DatabaseSync(":memory:"), { retention: 30, day: () => TODAY, now: () => clock }), at = (n, time, client = "cl_b") => app.make({ id: long(n), client, date: TODAY, time, reason: "Clase" }, ana);
    at(1, "11:00"); at(2, "09:15", "cl_a"); at(3, "12:00");
    const make = app.prepareMake({ client: "cl_a", date: TODAY, time: "11:00", reason: "Clase" }, new Set(["cl_a"])), move = app.prepareMove({ client: "cl_a", date: TODAY, time: "11:00" });
    return { app, at, make, move, run: { make: (n, seal = make) => app.approvedMake(long(n), bea, "cl_a", seal), move: (n, seal = move) => app.approvedMove(long(n), bea, "cl_a", seal) } };
  };
  for (const what of ["make", "move"]) {
    let { app, at, run, ...seals } = start();
    assert.deepEqual([seals[what].busy, seals[what].others], [true, ["00000001"]]);
    at(4, "11:00"); stops(() => run[what](9));
    // The one that came leaves again, and then the one that was there too.
    app.cancel({ id: long(4), revision: 0 }); app.cancel({ id: long(1), revision: 0 }); run[what](9);
    assert.equal(app.list({ from: TODAY, days: 1, reads: new Set(["cl_a"]), can: { edit: new Set(), arrive: new Set() } }).items.filter(({ time }) => time === "11:00").length, 1);
    ({ app, at, run, ...seals } = start());
    app.move({ id: long(3), revision: 0, date: TODAY, time: "11:00" }, ana); stops(() => run[what](9));
    // One that waited since the version before only knows that it was taken, and goes on as it did.
    const { others, ...before } = seals[what];
    run[what](9, before);
  }
  // Two yeses of the same person on that time make one, and so does one of each kind.
  const { run } = start();
  run.make(10); run.make(10); stops(() => run.make(11)); stops(() => run.move(12));
  // Two hundred at the same minute fit in what the portal keeps.
  const { app, at } = start();
  for (let n = 100; n < 300; n++) at(n, "18:00");
  const seal = app.prepareMake({ client: "cl_a", date: TODAY, time: "18:00", reason: "ñ".repeat(120) }, new Set());
  assert.ok(seal.others.length === 200 && JSON.stringify(seal).length < 4096);
  app.approvedMake(long(400), bea, "cl_a", seal);
});

test("an appointment that was cancelled does not come back when somebody asks for it again", () => {
  let day = TODAY;
  const app = visits(() => day), one = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" };
  app.make(one, ana);
  app.cancel({ id: id(1), revision: 0 });
  for (const again of [one, { ...one, time: "10:00" }]) assert.throws(() => app.make(again, ana), refused(410));
  assert.equal(app.find(id(1)), null);
  assert.deepEqual(app.make({ ...one, id: id(2) }, ana), { id: id(2) }, "another one at the same time is another one");
  // What is kept of it goes with the rest of its day, and is not counted as an appointment.
  day = addDays(TODAY, 30);
  app.forget();
  assert.throws(() => app.make(one, ana), refused(410));
  day = addDays(TODAY, 31);
  assert.equal(app.forget(), 1);
  assert.deepEqual(app.make(one, ana), { id: id(1) });
});

test("an appointment is moved once to another day or time, and never over what somebody else has done", () => {
  const app = visits(), one = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }, to = { id: id(1), revision: 0, date: addDays(TODAY, 7), time: "17:00" };
  app.make(one, ana);
  assert.deepEqual([app.move(to), app.move(to)], [{ revision: 1 }, { revision: 1 }], "asked twice, as when the answer is lost");
  assert.deepEqual(app.list({ from: to.date, reads: all, can, person: bea }).items.map(({ date, time, reason, revision }) => [date, time, reason, revision]), [[to.date, "17:00", "Clase", 1]]);
  assert.deepEqual([app.home({ reads: all, can }).items, app.record("cl_a").items.map(({ text }) => text)], [[], ["4 ene · 17:00 · Clase"]]);
  assert.throws(() => app.move({ ...to, time: "18:00" }), refused(409), "it was moved meanwhile");
  for (const wrong of [{ date: "2026-02-30" }, { date: null }, { time: "24:00" }, { revision: "1" }, { revision: undefined }]) assert.throws(() => app.move({ ...to, revision: 1, ...wrong }), refused(422), JSON.stringify(wrong));
  assert.throws(() => app.move({ ...to, id: id(2) }), refused(404));
  app.move({ ...to, revision: 1, date: TODAY });
  app.arrive({ id: id(1), revision: 2, done: true }, ana);
  assert.throws(() => app.move({ ...to, revision: 3 }), refused(409), "whoever has arrived is not moved");
  assert.throws(() => app.cancel({ id: id(1), revision: 3 }), refused(409), "nor cancelled");
  assert.equal(app.find(id(1)).arrived_by, ana);
  // Whoever asks again to note it as it was at first is told that it is there.
  assert.throws(() => app.make(one, ana), refused(409));
});

test("from the page of a client the next appointment is opened, or the last one if there is none to come", () => {
  const app = visits(), visit = (n, days) => app.make({ id: id(n), client: "cl_a", date: addDays(TODAY, days), time: "10:00", reason: "Clase" }, ana);
  assert.equal(app.ofClient("cl_a"), null);
  visit(1, -14); visit(2, -7);
  assert.equal(app.ofClient("cl_a").id, id(2));
  visit(3, 14); visit(4, 7);
  assert.equal(app.ofClient("cl_a").id, id(4));
});

test("who moved or cancelled one, and when, is read by whoever sees its client, and by nobody else", () => {
  let clock = new Date(2026, 11, 28, 10, 20);
  const db = new DatabaseSync(":memory:"), app = book(db, { retention: 30, day: (on = clock) => localDay(on), now: () => clock.getTime() }), only = (client) => new Set([client]);
  const seen = (reads) => { const { items, cancelled } = app.list({ from: TODAY, days: 14, reads, can, person: ana }); return [items.map(({ id, moved }) => [id, moved]), cancelled]; };
  for (const [n, client, reason] of [[1, "cl_a", "Clase"], [2, "cl_a", "Escaparate"], [3, "cl_b", "Ensayo"]]) app.make({ id: id(n), client, date: "2026-12-30", time: "17:00", reason }, ana);
  assert.deepEqual(seen(all), [[[id(1), null], [id(2), null], [id(3), null]], []]);
  app.move({ id: id(1), revision: 0, date: "2026-12-31", time: "18:00" }, bea);
  clock = new Date(2026, 11, 29, 9, 5);
  // The same press again, whose answer was lost: it is still the first one.
  app.move({ id: id(1), revision: 0, date: "2026-12-31", time: "18:00" }, ana);
  app.cancel({ id: id(2), revision: 0 }, bea);
  assert.throws(() => app.cancel({ id: id(2), revision: 0 }, ana), refused(404));
  const gone = { id: id(2), client: "cl_a", date: "2026-12-30", time: "17:00", reason: "Escaparate", cancelled: { by: bea, date: "2026-12-29", time: "09:05" } };
  assert.deepEqual(seen(only("cl_a")), [[[id(1), { by: bea, date: "2026-12-28", time: "10:20" }]], [gone]]);
  assert.deepEqual(seen(only("cl_b")), [[[id(3), null]], []]);
  assert.deepEqual(app.cancelledOne(id(2)), { id: id(2), client: "cl_a", date: "2026-12-30" });
  // In the page of the client, in words and as the portal draws it, until its hour has passed.
  const last = (did, at) => ({ last: { person: { id: bea }, did, at: at.toISOString() } });
  const record = app.record("cl_a");
  assert.deepEqual(record.items, [{ label: "Anulada", text: "30 dic · 17:00 · Escaparate" }, { label: "Próxima cita", text: "31 dic · 18:00 · Clase" }]);
  assert.deepEqual(JSON.parse(JSON.stringify(record.work)), [
    { id: id(1), title: "18:00 · Clase", due: "2026-12-31", time: "18:00", person: { id: ana }, state: "Próxima cita", ...last("La movió", new Date(2026, 11, 28, 10, 20)) },
    { id: id(2), title: "17:00 · Escaparate", due: "2026-12-30", time: "17:00", state: "Anulada", done: true, ...last("La anuló", new Date(2026, 11, 29, 9, 5)) }]);
  assert.deepEqual(app.record("cl_b").work.map(({ state }) => state), ["Próxima cita"]);
  clock = new Date(2026, 11, 30, 17, 0);
  // Inicio, and the agent of a person with it, get neither what was cancelled nor who changed anything.
  const today = () => app.home({ reads: all, can }).items.map((item) => [item.id, "last" in item]);
  assert.deepEqual(today(), [[id(3), false]]);
  clock = new Date(2026, 11, 31, 8, 0);
  assert.deepEqual(today(), [[id(1), false]]);
  clock = new Date(2026, 11, 30, 17, 0);
  assert.deepEqual(app.record("cl_a").items.map(({ label }) => label), ["Próxima cita"]);
  // It goes when the appointments of its day go.
  clock = new Date(2027, 1, 15, 9, 0);
  app.forget();
  assert.equal(db.prepare("SELECT count(*) AS n FROM cancelled").get().n, 0);
});

test("the appointments that version 1.0.0 wrote are there with the new one, and can be moved and cancelled", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE visits (id TEXT PRIMARY KEY, client TEXT NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL,
      reason TEXT NOT NULL, made_by TEXT NOT NULL, made_at INTEGER NOT NULL, arrived_by TEXT, revision INTEGER NOT NULL DEFAULT 0);
    CREATE INDEX visits_by_day ON visits (date, time)`);
  for (const [n, time, arrived, revision] of [[1, "09:15", ana, 1], [2, "10:15", null, 0], [3, "11:15", null, 2]])
    db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at, arrived_by, revision) VALUES (?, 'cl_a', ?, ?, 'Clase', ?, 0, ?, ?)").run(id(n), TODAY, time, ana, arrived, revision);
  const app = book(db, { retention: 30, day: () => TODAY }), now = () => app.list({ from: TODAY, reads: all, can, person: ana }).items.map(({ time, arrived, revision }) => [time, arrived, revision]);
  assert.deepEqual(now(), [["09:15", true, 1], ["10:15", false, 0], ["11:15", false, 2]]);
  app.move({ id: id(3), revision: 2, date: TODAY, time: "12:00" });
  app.cancel({ id: id(2), revision: 0 });
  assert.deepEqual(now(), [["09:15", true, 1], ["12:00", false, 3]]);
  // Of what was changed when nobody was kept, nothing is made up. And the version before opens what this one leaves: it writes the columns that it knows.
  db.prepare("INSERT INTO cancelled (id, date) VALUES (?, ?)").run(id(4), TODAY);
  const { items, cancelled } = book(db, { retention: 30, day: () => TODAY }).list({ from: TODAY, reads: all, can, person: ana });
  assert.deepEqual([items.map(({ moved }) => moved), cancelled], [[null, null], []]);
  db.prepare("INSERT INTO visits (id, client, date, time, reason, made_by, made_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(id(5), "cl_a", TODAY, "13:00", "Clase", ana, 0);
  assert.equal(now().length, 3);
  // It moves one that somebody had moved here. Who moved it the last time is not known, and it is not the one before.
  const moved = () => app.list({ from: TODAY, reads: all, can, person: ana }).items.find((item) => item.id === id(5)).moved?.by;
  app.move({ id: id(5), revision: 0, date: TODAY, time: "14:00" }, bea);
  assert.equal(moved(), bea);
  db.prepare("UPDATE visits SET date = ?, time = ?, revision = revision + 1 WHERE id = ?").run(TODAY, "15:00", id(5));
  assert.equal(moved(), undefined);
});

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "test" };
/** The pass of Ana, given `ago` seconds ago. */
function passOf(ago, more = {}) {
  const at = Math.floor(Date.now() / 1000) - ago, text = [{ alg: "RS256", kid: "test", typ: "oiksys.identity.v1+jwt" }, { sub: ana, aud: "appointments", iss: "test", iat: at, nbf: at, exp: at + 15, member_type: "team", authorization_version: 1, ...more }].map((value) => Buffer.from(JSON.stringify(value)).toString("base64url")).join(".");
  return text + "." + sign("RSA-SHA256", Buffer.from(text), privateKey).toString("base64url");
}
const listen = async (t, answer) => { const server = createServer(answer); server.listen(0, "127.0.0.1"); await once(server, "listening"); t.after(() => { server.closeAllConnections(); server.close(); }); return "http://127.0.0.1:" + server.address().port; };
const answers = { "/identity/v1/me": { user: { id: ana, member_type: "team" }, authorization_version: 1, clientes: [{ id: "cl_a", nivel: "read" }] }, "/permisos/v1/clientes": { clientes: ["cl_a"] }, "/permisos/v1/comprobar": { permitido: true } };

test("whoever opens the page with a pass that ran out on its way goes for another, and never reads a code", async (t) => {
  let ended = null;
  const portal = await listen(t, (req, res) => { const path = req.url.split("?")[0]; if (path === ended) res.statusCode = 401; res.end(JSON.stringify(answers[path])); }), app = visits();
  const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", visits: app, base: portal + "/" }));
  const ask = async (path, pass, more = {}) => { const got = await fetch(own + path, { redirect: "manual", headers: { "x-oiksys-identity": pass }, ...more }); return [got.status, got.headers.get("location")]; };
  const good = passOf(0), late = passOf(16), item = "/citas/?item=" + id(1);
  assert.deepEqual(await ask(item, good), [200, null]);
  for (const path of [item, "/citas/page.js"]) assert.deepEqual(await ask(path, late), [302, path]);
  // It ran out between this application and the portal.
  ended = "/identity/v1/me";
  assert.deepEqual(await ask(item, good), [302, item]);
  // The credential of the application is no reason to ask again, and neither is a pass that never was good.
  ended = "/permisos/v1/clientes";
  assert.deepEqual(await ask(item, good), [401, null]);
  ended = null;
  for (const wrong of ["", late.slice(0, -4), passOf(16, { aud: "plane-tasks" }), passOf(16, { iss: "other" })]) assert.deepEqual(await ask(item, wrong), [401, null], wrong.slice(-8));
  // With it nothing is read and nothing is written.
  const written = { method: "POST", body: JSON.stringify({ id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }) };
  assert.deepEqual([await ask("/api/citas/v1/lista", late), await ask("/api/citas/v1/lista", late, written), await ask(item, late, { method: "POST" }), app.find(id(1))], [[401, null], [401, null], [401, null], null]);
});

test("the address of the search only reads, takes words and clients, and refuses what is not that", async (t) => {
  const portal = await listen(t, (req, res) => res.end(JSON.stringify(answers[req.url.split("?")[0]]))), app = visits();
  const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", visits: app, base: portal + "/" }));
  app.make({ id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }, ana); app.make({ id: id(2), client: "cl_b", date: TODAY, time: "09:15", reason: "Clase" }, ana);
  const ask = async (query, more) => { const got = await fetch(own + "/api/citas/v1/buscar" + query, { headers: { "x-oiksys-identity": passOf(0) }, ...more }), body = await got.json(); return [got.status, body.found?.map((one) => one.id) ?? body.error.code]; };
  assert.deepEqual([await ask("?word=CLASE"), await ask("?word=sol+cl_a+cl_b"), await ask("?word=nada")], [[200, [id(1)]], [200, [id(1)]], [200, []]]);
  for (const wrong of ["", "?word=", "?word=+cl_a", "?word=" + "a".repeat(101), "?" + "word=a&".repeat(51), "?word=a" + Array.from({ length: 101 }, (_, i) => "+cl_" + i).join("")]) assert.deepEqual(await ask(wrong), [422, "invalid_request"], wrong.slice(0, 20));
  assert.deepEqual([await ask("?word=clase", { method: "POST", body: "{}" }), await ask("?word=clase", { headers: {} })], [[405, "method_not_allowed"], [401, "authentication_required"]]);
});

test("one search at a time for each person, and somebody else is answered in between", async (t) => {
  const portal = await listen(t, (req, res) => res.end(JSON.stringify(answers[req.url.split("?")[0]]))), app = visits(), looked = [];
  let turn = 0;
  const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", base: portal + "/", visits: { ...app, found: (asked) => { looked.push(turn); setImmediate(() => turn++); if (looked.length === 2) throw Error("one that fails"); return app.found(asked); } } }));
  app.make({ id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }, ana);
  const told = await Promise.all(Array.from({ length: 12 }, async () => (await fetch(own + "/api/citas/v1/buscar?word=clase", { headers: { "x-oiksys-identity": passOf(0) } })).status));
  assert.deepEqual([told.filter((one) => one === 200).length, told.filter((one) => one === 503).length, new Set(looked).size], [11, 1, 12], "one that fails holds nobody back, and no two in the same turn");
});

test("nothing is written of a client that is archived while the request arrives", async (t) => {
  // `comprobar` goes on saying yes to it, and the list no longer has it.
  let clients = ["cl_a"];
  const portal = await listen(t, (req, res) => { const path = req.url.split("?")[0]; res.end(JSON.stringify(path === "/permisos/v1/clientes" ? { clientes: clients } : answers[path])); if (path === "/permisos/v1/clientes") clients = []; }), app = visits();
  const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", visits: app, base: portal + "/" }));
  const { status } = await fetch(own + "/api/citas/v1/lista", { method: "POST", headers: { "x-oiksys-identity": passOf(0) }, body: JSON.stringify({ id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }) });
  assert.deepEqual([status, app.find(id(1))], [404, null]);
});

test("a portal that takes more than two seconds is waited for, and one that does not answer leaves nothing saved, before the gateway gives up", { timeout: 20_000 }, async (t) => {
  const pass = passOf(0);
  /** One appointment, with a portal whose first answers take `late`; null, they never come. */
  async function noting(late) {
    let asked = 0;
    const app = visits(), portal = await listen(t, (req, res) => { const path = req.url.split("?")[0]; if (late !== null) setTimeout(() => res.end(JSON.stringify(answers[path])), ++asked > 2 ? 0 : late); });
    const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", visits: app, base: portal + "/" })), began = Date.now();
    const { status } = await fetch(own + "/api/citas/v1/lista", { method: "POST", headers: { "x-oiksys-identity": pass }, body: JSON.stringify({ id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" }) });
    return [status, Boolean(app.find(id(1))), Date.now() - began < 5000];
  }
  assert.deepEqual(await Promise.all([noting(0), noting(2300), noting(null)]), [[201, true, true], [201, true, true], [503, false, true]]);
});

test("what does not make sense is refused, and what is older than the declared time goes", () => {
  let day = TODAY;
  const app = visits(() => day), good = { id: id(1), client: "cl_a", date: TODAY, time: "09:15", reason: "Clase" };
  for (const wrong of [{ id: "1" }, { client: "a" }, { date: "2026-02-30" }, { date: "28/12/2026" }, { time: "24:00" }, { reason: " " }, { reason: "x".repeat(121) }, { reason: null }])
    assert.throws(() => app.make({ ...good, ...wrong }, ana), refused(422), JSON.stringify(wrong));
  for (const wrong of [{ from: "ayer" }, { days: 32 }, { days: 1.5 }]) assert.throws(() => app.list({ from: TODAY, reads: all, can, person: ana, ...wrong }), refused(422));
  app.make(good, ana);
  day = addDays(TODAY, 30);
  assert.equal(app.forget(), 0);
  day = addDays(TODAY, 31);
  assert.equal(app.forget(), 1);
  assert.equal(localDay(new Date(2027, 0, 5, 23, 59)), "2027-01-05");
});

test("an hour that the clock skips is not given, by hand or by an agent, and the ones around it are", (t) => {
  const zone = process.env.TZ;
  process.env.TZ = "Europe/Madrid";
  t.after(() => { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; });
  const app = visits(() => "2027-03-01"), good = { id: id(1), client: "cl_a", date: "2027-03-28", time: "09:00", reason: "Clase" }, at = (time) => ({ client: "cl_a", date: "2027-03-28", time, reason: "Clase" });
  app.make(good, ana);
  for (const time of ["02:00", "02:30", "02:59"]) {
    assert.throws(() => app.make({ ...good, id: id(2), time }, ana), refused(422));
    assert.throws(() => app.move({ id: id(1), revision: 0, date: "2027-03-28", time }, ana), refused(422));
    assert.throws(() => app.prepareMake(at(time), all), (error) => error.code === "invalid_slot");
    assert.throws(() => app.prepareMove(at(time)), (error) => error.code === "invalid_slot");
  }
  for (const [n, [date, time]] of [["2027-03-28", "01:59"], ["2027-03-28", "03:00"], ["2027-10-31", "02:30"]].entries()) app.make({ ...good, id: id(3 + n), date, time }, ana);
});

test("the portal takes the package as it is, and offers it in Inicio and beside a client", async (t) => {
  const dir = await tempDir(t, "citas-"), site = new URL("../deploy/workshop/", import.meta.url).pathname, app = join(dir, "modules/appointments");
  await cp(site, dir, { recursive: true });
  await mkdir(app, { recursive: true });
  await cp(new URL("../deploy/appointments/oiksys-modulo.json", import.meta.url), join(app, "oiksys-modulo.json"));
  const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8"));
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { appointments: { roles: roles.roles.map((role) => role.id).filter((one) => one !== "client") } } }));
  const out = execFileSync(process.execPath, ["--input-type=module", "-e", `import { ROUTES, INSTALLED } from "./src/modules.mjs"; console.log(JSON.stringify([ROUTES, INSTALLED.get("appointments").manifest.interfaz]))`],
    { cwd: new URL("..", import.meta.url), encoding: "utf8", env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(out.trim().split("\n").at(-1)), [[{ id: "appointments", path: "citas", page: true, health: "/api/citas/salud", protected: "/api/citas/v1/lista", timeout: 5 }],
    { menu: true, inicio: "/api/citas/v1/inicio", cliente: "/api/citas/v1/cliente", busqueda: ["leer"] }]);
});

test("Inicio writes the names that an application does not know, only of the clients this person sees, and asks for them only then", async () => {
  const app = { id: "appointments", href: "/citas/", home: "/api/citas/v1/inicio", label: "Citas", icon: "apps" }, data = { can: [], sources: ["app:appointments"], catalogue: [{ id: "applications", items: [app] }] };
  const rowsOf = async (items, clients) => {
    const asked = [], read = async (url) => {
      asked.push(url);
      if (url === app.home) return { schema_version: "oiksys-work.v1", items };
      if (!clients) throw new Error("down");
      return { clients };
    };
    const rows = await homeReads({ data, read, pages: {} }).sources["app:appointments"]();
    return [rows.map(({ client }) => client?.name ?? null), asked.length, rows.map(({ context }) => context)];
  };
  const item = (id, client) => ({ id, title: id, client }), names = [{ id: "cl_a", name: "Coral del Puerto" }];
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a" }), item("2", { id: "cl_z" }), item("3", null), item("4", { id: "cl_a", name: "Suyo" }), { ...item("5", { id: "cl_a" }), context: "Aula 2" }], names),
    [["Coral del Puerto", "", null, "Suyo", "Coral del Puerto"], 2, ["Coral del Puerto", "", "", "", "Coral del Puerto · Aula 2"]], "and where the row is read");
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a", name: "Suyo" })], names), [["Suyo"], 1, [""]]);
  assert.deepEqual(await rowsOf([item("1", { id: "cl_a" })], null), [[""], 2, [""]], "without the names, the row is there");
});

test("the client page and the agent skip unmarked past appointments even when arrival can still be recorded", () => {
  let clock = new Date(2026, 11, 28, 12, 0);
  const app = book(new DatabaseSync(":memory:"), { retention: 30, day: () => localDay(clock), now: () => clock.getTime() });
  const put = (n, date, time) => app.make({ id: id(n), client: "cl_a", date, time, reason: "Clase" }, ana);
  put(1, TODAY, "11:59");
  assert.equal(app.next("cl_a"), null);
  assert.deepEqual(app.record("cl_a").items, [{ label: "Última sin marcar", text: "28 dic · 11:59 · Clase" }]);
  put(2, TODAY, "12:01");
  put(3, TODAY, "12:30");
  put(4, addDays(TODAY, 1), "08:15");
  app.arrive({ id: id(2), revision: 0, done: true }, ana);
  assert.deepEqual(app.next("cl_a"), { date: TODAY, time: "12:30" });
  assert.equal(app.ofClient("cl_a").id, id(3));
  clock = new Date(2026, 11, 28, 12, 30);
  assert.deepEqual(app.next("cl_a"), { date: addDays(TODAY, 1), time: "08:15" });
  assert.equal(app.ofClient("cl_a").id, id(4));
  assert.deepEqual(app.record("cl_a").items, [
    { label: "Última cita", text: "28 dic · 12:01 · Clase" },
    { label: "Última sin marcar", text: "28 dic · 12:30 · Clase" },
    { label: "Próxima cita", text: "29 dic · 08:15 · Clase" },
  ]);
  // Drawn, they are the same three, and the one without a mark only waits for somebody on its own day.
  const drawn = () => app.record("cl_a").work.map(({ id: one, state, done }) => [one, state, done === true]);
  assert.deepEqual(drawn(), [[id(4), "Próxima cita", false], [id(3), "Última sin marcar", false], [id(2), "Última cita", true]]);
  clock = new Date(2026, 11, 29, 9, 0);
  assert.deepEqual(drawn(), [[id(4), "Última sin marcar", false], [id(2), "Última cita", true]]);
  clock = new Date(2026, 11, 30, 9, 0);
  assert.deepEqual(drawn(), [[id(4), "Última sin marcar", true], [id(2), "Última cita", true]]);
});

test("the old next appointment card is still accepted and only the new one offers dates", async () => {
  const card = JSON.parse(await readFile(new URL("../deploy/appointments/oiksys-modulo.json", import.meta.url)));
  application(card);
  for (const change of [op => delete op.input.to_date, op => op.input.period.values.push("all"),
    op => op.input.client.optional = false, op => op.input.to_date.type = "time", op => op.id = "appointments.other"]) {
    const bad = structuredClone(card);
    change(bad.agent_operations[0]);
    assert.throws(() => application(bad));
  }
  const [op] = card.agent_operations;
  op.input = { client: { type: "string", maxLength: 200 } };
  Object.assign(op.output, { maxItems: 1, statuses: ["complete"] });
  application(card);
});

test("the week belongs to the company even at midnight on a Sunday when the clocks change", t => {
  const before = process.env.TZ;
  t.after(() => { if (before === undefined) delete process.env.TZ; else process.env.TZ = before; });
  process.env.TZ = "Europe/Madrid";
  const app = book(new DatabaseSync(":memory:"), { retention: 30, now: () => Date.parse("2027-03-27T23:15Z") });
  for (const [n, date] of ["2027-03-21", "2027-03-22", "2027-03-28", "2027-03-29", "2027-03-30"].entries())
    app.make({ id: id(n), client: "cl_a", date, time: "09:00", reason: "Solo en la cita" }, ana);
  const days = period => app.times(["cl_a"], { period }).items.map(item => item.date);
  assert.deepEqual(days("week"), ["2027-03-22", "2027-03-28"]);
  assert.deepEqual(days("today"), ["2027-03-28"]);
  assert.deepEqual(days("sunday"), days("today"));
  assert.deepEqual(days("tomorrow"), ["2027-03-29"]);
  assert.deepEqual(days("tuesday"), ["2027-03-30"]);
});

test("only permitted appointments fill the list or tell the agent there are more", () => {
  const app = visits(), list = () => app.times(["cl_a"], { period: "today" });
  const add = (n, client, time) => app.make({ id: id(n), date: TODAY, time, client, reason: "Privada" }, ana);
  add(0, "cl_b", "08:00");
  assert.deepEqual(list(), { status: "complete", items: [] });
  for (let n = 1; n <= 200; n++) add(n, "cl_a", "10:00");
  const full = list();
  assert.deepEqual([full.status, full.items.length], ["complete", 200]);
  add(201, "cl_b", "11:00");
  assert.deepEqual(list(), full);
  add(202, "cl_a", "10:00");
  assert.deepEqual(list(), { ...full, status: "incomplete" });
});

test("a Citas agent needs both live lists and cannot give the day or clients in the URL", async t => {
  const app = visits();
  let selected = ["cl_a"], input, level = "read";
  const portal = await listen(t, (req, res) => {
    const path = req.url.split("?")[0];
    res.end(JSON.stringify(path === "/identity/v1/me" ? { ...answers[path], input, clientes: selected.map(id => ({ id, nivel: level })) } : answers[path]));
  });
  const own = await listen(t, appointments({ app: "appointments", issuer: "test", jwk, authorization: "Bearer test", visits: app, base: portal + "/" }));
  const next = "/api/citas/v1/proxima";
  const ask = (path, method = "GET", more = {}) => fetch(own + path, { method, redirect: "manual", headers: {
    "x-oiksys-identity": passOf(0, { canal: "agent", operation: "appointments.next@1", connection_id: id(1), ...more }) } });
  assert.equal((await ask(next)).status, 200);
  for (const path of ["/api/citas/v1/lista", "/api/citas/v1/cliente?client=cl_a", "/api/citas/v1/inicio", next + "?client=cl_a", "/citas/page.js"])
    assert.equal((await ask(path)).status, 403);
  for (const path of [next, "/api/citas/v1/lista", "/api/citas/v1/mover", "/api/citas/v1/anular", "/api/citas/v1/inicio"])
    assert.equal((await ask(path, "POST")).status, 403);
  for (const wrong of [{ operation: "other" }, { connection_id: null }, { canal: "token_personal" }, { herramienta: id(2) }])
    assert.equal((await ask(next, "GET", wrong)).status, 403);
  for (selected of [[], ["cl_b"], ["cl_a", "cl_b"]]) assert.equal((await ask(next)).status, 403);
  input = { period: "week" };
  assert.equal((await ask(next)).status, 403);
  selected = ["cl_a"];
  assert.equal((await ask(next)).status, 200);
  assert.equal((await ask(next + "?period=week")).status, 403);
  level = "write";
  assert.equal((await ask(next)).status, 403);
  level = "read";
  for (input of [{}, { period: "all" }, { by_client: true, period: "week" }, { from_date: TODAY }, { period: "today", client: "cl_b" }]) assert.equal((await ask(next)).status, 422);
  selected = ["cl_a", "cl_b"];
  input = { by_client: true };
  assert.equal((await ask(next)).status, 403, "cl_b is still outside this permission");
  selected = ["cl_a"];
  app.make({ id: id(51), client: "cl_a", date: addDays(TODAY, 1), time: "09:15", reason: "Private" }, ana);
  app.make({ id: id(52), client: "cl_a", date: addDays(TODAY, 1), time: "15:30", reason: "Private" }, ana);
  assert.deepEqual((await (await ask(next)).json()).items, [{ client: { id: "cl_a" }, date: addDays(TODAY, 1), time: "09:15" }]);
});

test("two hundred clients in one appointment query, with the same local cutoff as individual reads", () => {
  const app = visits();
  const clients = Array.from({ length: 200 }, (_, i) => "cl_" + i);
  for (const [i, client] of clients.entries()) {
    if (i % 5 === 0) continue;
    for (const offset of [2, 1]) app.make({ id: id(offset * 200 + i), client, date: addDays(TODAY, offset),
      time: String(Math.floor(i / 60) + 10) + ":" + String(i % 60).padStart(2, "0"), reason: "Private" }, ana);
  }
  assert.deepEqual(app.nextFor(clients), clients.toSorted().flatMap(id => app.next(id) ? [{ client: { id }, ...app.next(id) }] : []));
});
