// What an application shows of a piece of work: its picture, who asks for it, what is asked, since when and at what hour, what can
// be answered to it, the version before and what was done lately
// (docs/contracts/oiksys-work-v1.md, «What an item can show»).
import assert from "node:assert/strict";
import { test } from "node:test";
import { answersOf, namePeople, noPieces, pictureAt, recentOf, shownOf, worksOf } from "../public/_frame/v1/application-work.js";
import { clientReads } from "../public/_frame/v1/clients-reads.js";
import { applicationRows } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";
import { openingDirectory } from "../public/_frame/v1/people.js";
import { pressOf } from "../public/_frame/v1/work-actions.js";

const HOME = "/api/pieces/v1/home", MAKER = "11111111-1111-4111-8111-111111111111", ANOTHER = "22222222-2222-4222-8222-222222222222";
const app = { id: "pieces", label: "Piezas", icon: "apps", href: "/pieces/", home: HOME };
const picture = { src: "/api/pieces/v1/picture?v=a1", small: "/api/pieces/v1/small?v=a1", width: 1080, height: 1350, alt: "Cartel de Reyes, versión 2" };
const item = { id: "p1", title: "Cartel de Reyes", due: "2026-12-31", client: { id: "cl_1", name: "Obrador" }, picture, person: { id: MAKER }, asks: "espera tu visto bueno", since: "2026-12-30T08:12:00.000Z" };
const rowsOf = (...items) => applicationRows({ schema_version: "oiksys-work.v1", items }, app), shows = (more) => rowsOf({ ...item, ...more })[0].shows;

test("only an empty Campañas answer for this client says there are no pieces", () => {
  const campaigns = { id: "app:campaigns" }, empty = { schema_version: "oiksys-work.v1", client_id: "cl_1", items: [], work: [], more: 0 };
  assert.ok(noPieces(campaigns, "cl_1", empty));
  assert.ok(!noPieces({ id: "app:appointments" }, "cl_1", empty));
  assert.ok(!noPieces(campaigns, "cl_2", empty));
  for (const body of [null, {}, { ...empty, items: [item] }, { ...empty, work: [item] }, { ...empty, more: 1 }]) assert.ok(!noPieces(campaigns, "cl_1", body));
});

test("an item says its picture, who asks for it, what is asked and since when", () => {
  assert.deepEqual(shows(), { name: "Cartel de Reyes", hour: "", picture, person: { id: MAKER, name: "" }, asks: "espera tu visto bueno", since: "2026-12-30T08:12:00.000Z", before: null });
  assert.deepEqual(shows({ picture: { ...picture, small: undefined } }).picture.small, picture.src, "without a small one, the whole one is used");
  // The hour is apart from the title, also when the title says it for a portal of before. The title of today does not change.
  const [visit] = rowsOf({ id: "v", title: "17:30 · Clase de piano", time: "17:30" });
  assert.deepEqual([visit.title, visit.shows.name, visit.shows.hour], ["17:30 · Clase de piano", "Clase de piano", "17:30"]);
  assert.deepEqual([shows({ time: "09:00" }).name, shows({ title: "17:30 · ", time: "17:30" }).name], ["Cartel de Reyes", "17:30 ·"]);
});

test("what somebody asks for, with nothing to answer, is what has to be changed", () => {
  const asked = { asks: "pide cambios", text: "El precio es 12 €,\nno 21 €" };
  assert.equal(shows(asked).back, asked.text);
  for (const other of [{ answers: [] }, { completion: { label: "Hecho", past: "Hecho" }, revision: 1 }, { time: "17:30" }, { text: "" }, { asks: "" }]) assert.equal(shows({ ...asked, ...other }).back, undefined, JSON.stringify(other));
});

test("the address of a picture is one of the same application on this portal, and no other", () => {
  for (const good of ["/api/pieces/v1/picture?v=a1", "/api/pieces/v1/pictures/a1.jpg", "/api/pieces/v1/a?v=1&s=2%20x"]) assert.equal(pictureAt(good, HOME), good);
  for (const bad of ["https://evil.example/a.jpg", "//evil.example/a.jpg", "http:/api/pieces/v1/a", "data:image/png;base64,AAAA", "javascript:alert(1)", "blob:https://x/1", "/auth/logout", "/api/campanas/v1/imagen?v=1", "/api/piecesx/v1/a", "/api/pieces/v2/a", "/pieces/a.jpg",
    "/api/pieces/v1/", "/api/pieces/v1/../../../auth/logout", "/api/pieces/v1/..%2f..%2fbff", "/api/pieces/v1/%2e%2e/a", "/api/pieces/v1/a/../../b", "/api/pieces/v1/a/./b", "/api/pieces/v1/a//b", "/api/pieces/v1/_key/me", "/api/pieces/v1/a\\..\\b", "/api/pieces/v1/a#b", "/api/pieces/v1/a b",
    "/api/pieces/v1/a\n", "/api/pieces/v1/a?x=\"><script>", "/api/pieces/v1/" + "a".repeat(500), " /api/pieces/v1/a", "", null, undefined, 7, ["/api/pieces/v1/a"], { toString: () => "/api/pieces/v1/a" }]) assert.equal(pictureAt(bad, HOME), null, String(bad));
  assert.equal(pictureAt("/x", "/home"), null, "an address of the application is always under /api/");
  // A small one that is not right does not take away the whole one, and the other way it does.
  assert.equal(shows({ picture: { ...picture, small: "https://evil.example/a" } }).picture.small, picture.src);
  assert.equal(shows({ picture: { ...picture, src: "https://evil.example/a" } }).picture, null);
});

test("a field that is not right is left out and the row stays: an application of before may have sent something with that name", () => {
  const nothing = { name: "Cartel de Reyes", hour: "", picture: null, person: null, asks: "", since: null, before: null };
  for (const wrong of [7, "x", [], {}, null, true]) assert.deepEqual(shows({ picture: wrong, person: wrong, asks: Array.isArray(wrong) || typeof wrong !== "string" ? wrong : " ", since: wrong, time: wrong, before: wrong, last: wrong }), nothing, JSON.stringify(wrong));
  for (const wrong of [{ alt: "" }, { alt: undefined }, { alt: 7 }, { width: 0 }, { width: "1080" }, { height: 1.5 }, { height: 20_001 }, { height: undefined }]) assert.equal(shows({ picture: { ...picture, ...wrong } }).picture, null, JSON.stringify(wrong));
  for (const id of ["nora", MAKER + " ", MAKER.toUpperCase().replace("1", "A"), "nora@example.test", 7]) assert.equal(shows({ person: { id } }).person, null, String(id));
  for (const since of ["2026-12-30", "2026-12-30T08:12:00", "2026-02-31T99:00:00Z", "ayer"]) assert.equal(shows({ since }).since, null, since);
  for (const time of ["24:00", "9:30", "17:60", "17:30:00", " 17:30"]) assert.equal(shows({ time }).hour, "", time);
  // The name that an application gives is not read: only the portal says who somebody is.
  assert.deepEqual(shows({ person: { id: MAKER, name: "La dueña" } }).person, { id: MAKER, name: "" });
  // Who did the last thing with it is whole or it is not there: nobody is said to have done what is not known.
  const last = { person: { id: MAKER, name: "La dueña" }, did: "La movió", at: "2026-12-30T16:20:00.000Z" };
  assert.deepEqual(shows({ last }).last, { person: { id: MAKER, name: "" }, did: "La movió", at: last.at });
  for (const wrong of [{ person: null }, { person: { id: "nora" } }, { did: "" }, { did: 7 }, { at: "ayer" }, { at: undefined }]) assert.equal(shows({ last: { ...last, ...wrong } }).last, undefined, JSON.stringify(wrong));
  // What does not show, or turns the rest around, is not kept, and nothing fills the screen.
  assert.equal(shows({ asks: "espera\u202e tu\nvisto bueno" }).asks, "espera  tu visto bueno");
  assert.deepEqual([shows({ asks: "a".repeat(200) }).asks.length, shows({ picture: { ...picture, alt: "a".repeat(900) } }).picture.alt.length], [80, 200]);
});

test("the portal writes the names, asks for each person once, and says nobody when it may not", async () => {
  const asked = [], shown = [{ person: { id: ANOTHER, name: "" } }, { person: { id: MAKER, name: "" } }, { person: null }, { person: { id: MAKER, name: "" } }];
  await namePeople(async (url) => { asked.push(url); return { schema_version: "oiksys.bff-people.v1", people: [{ id: MAKER, name: "Nora" }] }; }, shown);
  assert.deepEqual([asked, shown.map(({ person }) => person?.name)], [[`/api/bff/v1/people?ids=${MAKER},${ANOTHER}`], ["", "Nora", undefined, "Nora"]]);
  await namePeople(async () => { throw Object.assign(Error(), { status: 403 }); }, shown);
  assert.deepEqual(shown.map(({ person }) => person?.name), ["", "", undefined, ""], "a name that may no longer be read does not stay");
  asked.length = 0;
  await namePeople(async (url) => asked.push(url), [{ person: null }]);
  assert.deepEqual(asked, [], "without people nothing is asked");
  const moved = { person: { id: MAKER, name: "" }, last: { person: { id: ANOTHER, name: "" } } };
  await namePeople(async () => ({ people: [{ id: ANOTHER, name: "Luis" }] }), [moved]);
  assert.deepEqual([moved.person.name, moved.last.person.name], ["", "Luis"]);
  await namePeople(async (url) => { asked.push(url.split(",").length); return {}; }, Array.from({ length: 130 }, (_, n) => ({ person: { id: MAKER.slice(0, -3) + String(n).padStart(3, "0"), name: "" } })));
  assert.deepEqual(asked, [60, 60, 10], "no more in each than what the portal answers");
});

test("the opening list and rows share only the clients and people they asked for, until an action or a return", async () => {
  const prefix = "/api/bff/v1/people?ids=", clients = "/api/bff/v1/my-clients", asked = [], events = new EventTarget();
  let allowed = true;
  const { read, end } = openingDirectory(async (url) => {
    asked.push(url);
    if (!allowed) throw Object.assign(Error(), { status: 403 });
    if (url === clients) return { clients: [{ id: "cl_1" }] };
    return { people: url.slice(prefix.length).split(",").filter((id) => id === MAKER).map((id) => ({ id, name: "Nora" })) };
  }, events);
  const [one, both] = await Promise.all([read(prefix + MAKER), read(prefix + MAKER + "," + ANOTHER)]);
  assert.deepEqual(one.people, [{ id: MAKER, name: "Nora" }]);
  assert.deepEqual(both.people, one.people);
  assert.deepEqual((await read(prefix + ANOTHER)).people, [], "a missing person stays absent");
  assert.deepEqual((await read(clients)).clients, [{ id: "cl_1" }]);
  await read(clients);
  assert.deepEqual(asked, [prefix + MAKER, prefix + ANOTHER, clients]);
  allowed = false;
  events.dispatchEvent(new Event("visibilitychange"));
  await assert.rejects(read(clients), { status: 403 });
  await assert.rejects(read(prefix + MAKER), { status: 403 });
  assert.equal(asked.length, 5);
  end();
});

test("an opening read that failed can be retried, and the next round asks again", async () => {
  let calls = 0;
  const { read, end } = openingDirectory(async () => { if (!calls++) throw Error("down"); return { clients: [] }; }, new EventTarget());
  const clients = "/api/bff/v1/my-clients";
  await assert.rejects(read(clients), /down/);
  assert.deepEqual(await read(clients), { clients: [] });
  end();
  await read(clients);
  assert.equal(calls, 3);
});

test("Inicio asks for the names of the clients and of the people at the same time, and shows the rows without them if they do not come", async () => {
  const data = { can: [], sources: ["app:pieces"], catalogue: [{ id: "applications", items: [app] }] }, sent = { ...item, client: { id: "cl_1" } };
  const rows = async (people) => {
    const asked = [];
    const [row] = await homeReads({ data, pages: {}, read: async (url) => {
      asked.push(url.split("?")[0]);
      if (url === HOME) return { schema_version: "oiksys-work.v1", items: [sent] };
      // Neither waits for the other to be asked.
      for (let n = 0; asked.length < 3; n++) { assert.ok(n < 50); await new Promise(setImmediate); }
      return url.startsWith("/api/bff/v1/people") ? people() : { clients: [{ id: "cl_1", name: "Obrador" }] };
    } }).sources["app:pieces"]();
    return [row.client.name, row.shows.person.name, row.shows.asks];
  };
  assert.deepEqual(await rows(() => ({ people: [{ id: MAKER, name: "Nora" }] })), ["Obrador", "Nora", "espera tu visto bueno"]);
  assert.deepEqual(await rows(() => { throw new Error("down"); }), ["Obrador", "", "espera tu visto bueno"]);
});

test("the block of a client brings its pieces, seen, and its lines in words when none is right", async () => {
  const client = { id: "cl_1" }, items = [{ label: "Por aprobar", text: "Cartel de Reyes" }], block = { id: "app:pieces", endpoint: "/api/pieces/v1/client", href: "/pieces/" };
  const work = [{ ...item, state: "Por aprobar" }, { id: "p/2", title: "10:00 · Primera reunión", time: "10:00", due: "2026-01-02", state: "Última cita", done: true, text: "Fue bien" }];
  const read = async (more) => clientReads({ blocks: [block], read: async (url) => (url.startsWith("/api/bff/v1/people") ? { people: [{ id: MAKER, name: "Nora" }] } : { schema_version: "oiksys-work.v1", client_id: "cl_1", items, ...more }) }).block("app:pieces").read(client);
  const found = await read({ work, more: 3 });
  assert.deepEqual([found.kind, found.items, found.more], ["ready", items, 3]);
  assert.deepEqual(found.work, [
    { id: "p1", name: "Cartel de Reyes", hour: "", picture, person: { id: MAKER, name: "Nora", photo: null }, asks: "espera tu visto bueno", since: item.since, before: null, state: "Por aprobar", done: false, due: "2026-12-31", text: "", href: "/pieces/?item=p1" },
    { id: "p/2", name: "Primera reunión", hour: "10:00", picture: null, person: null, asks: "", since: null, before: null, state: "Última cita", done: true, due: "2026-01-02", text: "Fue bien", href: "/pieces/?item=p%2F2" }]);
  // One of before, or with something that cannot be a piece: the block is what it was.
  for (const wrong of [undefined, null, "x", [], [null], [{ ...item }], [{ ...item, state: " " }], [{ ...work[0], id: 7 }], [{ ...work[0], title: "\u3164" }]]) assert.deepEqual(await read({ work: wrong, more: 3 }), { kind: "ready", items }, JSON.stringify(wrong));
  // One that is not right does not hide the others.
  assert.deepEqual((await read({ work: [work[0], { ...work[0] }, { ...work[1], state: "" }, null, work[1]] })).work.map(({ id }) => id), ["p1", "p/2"]);
  assert.deepEqual([-1, "3", 1.5, null].map((more) => worksOf({ work, more }, block).more), [0, 0, 0, 0]);
  assert.equal(shownOf(work[0], block.endpoint).picture.src, picture.src);
});

test("the version before says what was asked for, in the words of whoever asked, and nothing without them", () => {
  const before = { picture: { ...picture, src: "/api/pieces/v1/picture?v=a0", small: "/api/pieces/v1/small?v=a0", alt: "Cartel de Reyes, versión 1" }, person: { id: ANOTHER }, text: "El precio, a 18 €.\nY el roscón, más grande.", at: "2026-12-28T15:20:00.000Z" };
  assert.deepEqual(shows({ before }).before, { ...before, person: { id: ANOTHER, name: "" } });
  for (const text of ["", " \n ", undefined, 7, ["x"]]) assert.equal(shows({ before: { ...before, text } }).before, null, String(text));
  assert.deepEqual(shows({ before: { text: "Más\u202e grande", picture: { ...before.picture, src: "https://evil.example/a" }, person: { id: "nora" }, at: "ayer" } }).before, { picture: null, person: null, text: "Más  grande", at: null }, "the words stay without the rest");
  assert.equal(shows({ before: { text: "a".repeat(3000) } }).before.text.length, 2000);
});

const answers = [{ id: "approve", label: "Aprobar", past: "Aprobada", about: "Queda como la buena." }, { id: "changes", label: "Pedir un cambio", past: "Cambio pedido", words: { label: "Qué hay que cambiar", most: 20 } }];
test("the answers of an item are all right or none is offered, and the row stays", () => {
  const [row] = rowsOf({ ...item, revision: 2, answers });
  assert.deepEqual(row.answering, { url: HOME, revision: 2, answers: [{ ...answers[0], words: null }, { ...answers[1], about: "" }] });
  assert.deepEqual(row.actions, ["open"], "the list of today does not draw them");
  const [one, two] = answers;
  for (const wrong of [undefined, null, "x", {}, [], [null], [one, one], [one, two, { ...one, id: "c" }, { ...one, id: "d" }], ...[{ id: "" }, { id: "a b" }, { id: 7 }, { label: "" }, { label: " Aprobar" }, { label: "a".repeat(41) }, { label: "Aprobar\u202e" }, { past: undefined }, { past: "a".repeat(61) }, { about: 7 }, { about: "a".repeat(161) },
    { words: true }, { words: { label: "Qué" } }, { words: { label: "", most: 5 } }, { words: { label: "Qué", most: 0 } }, { words: { label: "Qué", most: 2001 } }].map((change) => [{ ...one, ...change }, two])]) {
    const [without] = rowsOf({ ...item, revision: 2, answers: wrong });
    assert.deepEqual([without.answering, without.title], [undefined, "Cartel de Reyes"], JSON.stringify(wrong));
  }
  for (const revision of [undefined, null, "", " ", 1.5, {}, "a".repeat(201)]) assert.deepEqual(answersOf({ answers, revision }), [], String(revision));
  assert.equal(answersOf({ answers, revision: 0 }).length, 2);
});

test("what cannot be seen is not something said, and a drawing of several is one", () => {
  for (const nothing of ["\u3164", "\u2800\u2800", "\u200d", "\u0301\u0301"]) assert.deepEqual([shows({ asks: nothing }).asks, shows({ picture: { ...picture, alt: nothing } }).picture], ["", null], JSON.stringify(nothing));
  assert.equal(shows({ asks: "e" + "\u0301".repeat(79) }).asks, "e" + "\u0301".repeat(4));
  const family = "\u{1F468}\u200d\u{1F469}\u200d\u{1F467}";
  assert.equal(shows({ asks: `${family} fin\u200dal` }).asks, `${family} fin al`);
  assert.equal(answersOf({ revision: 1, answers: [{ ...answers[0], about: `Queda «${family}.jpg».` }] })[0].about, `Queda «${family}.jpg».`);
});

test("a picture that was left out takes the answers with it, and an item that brought none keeps them", () => {
  const of = (change) => rowsOf({ ...item, revision: 2, answers, ...change })[0];
  for (const wrong of [{ ...picture, src: "https://evil.example/a" }, { ...picture, width: 0 }, { ...picture, height: 90_000 }, { ...picture, alt: "" }, "x"]) {
    const row = of({ picture: wrong });
    assert.deepEqual([row.shows.picture, row.answering, pressOf(row, "approve")], [null, undefined, { lacks: "row" }], JSON.stringify(wrong));
  }
  for (const none of [undefined, null]) assert.ok(pressOf(of({ picture: none }), "approve").press);
  assert.deepEqual([pressOf(null, "approve"), pressOf(of({}), "other")], [{ lacks: "row" }, { lacks: "row" }]);
});

test("nobody answers about a picture that they have not seen, nor without the words that it needs, and the same press is one", () => {
  const [row] = rowsOf({ ...item, revision: 2, answers }), [later] = rowsOf({ ...item, revision: 3, answers, picture: { ...picture, src: "/api/pieces/v1/picture?v=a2" } }), seen = picture.src;
  let n = 0;
  const uuid = () => "key-" + ++n;
  for (const other of [undefined, null, picture.small, "/api/pieces/v1/picture?v=a0"]) assert.deepEqual(pressOf(row, "approve", { seen: other, uuid }), { lacks: "picture" }, String(other));
  assert.deepEqual(pressOf(later, "approve", { seen, uuid }), { lacks: "picture" }, "the list was read again, and it is another one");
  for (const words of [undefined, "", " \n", "a".repeat(21)]) assert.deepEqual(pressOf(row, "changes", { seen, words, uuid }), { lacks: "words" });
  const { press } = pressOf(row, "changes", { seen, words: " Más grande ", uuid });
  assert.deepEqual(press, { url: HOME, revision: 2, answer: "changes", words: "Más grande", past: "Cambio pedido", key: "key-1" });
  assert.equal(pressOf(row, "changes", { seen, words: "Más grande", last: press, uuid }).press.key, "key-1");
  assert.deepEqual([pressOf(row, "changes", { seen, words: "Más pequeño", last: press, uuid }).press.key, pressOf(row, "approve", { seen, last: press, uuid }).press.key, pressOf({ ...row, answering: { ...row.answering, revision: 3 } }, "changes", { seen, words: "Más grande", last: press, uuid }).press.key], ["key-2", "key-3", "key-4"]);
  // What somebody wrote and did not need is not sent, and an item without a picture does not wait for one.
  assert.equal(pressOf(row, "approve", { seen, words: "Un borrador", uuid }).press.words, "");
  assert.ok(pressOf(rowsOf({ ...item, picture: undefined, revision: 2, answers })[0], "approve", { uuid }).press);
});

test("what was done lately is apart from the rows, the last one first, and one that is not right is left out", async () => {
  const recent = [{ id: "r1", title: "Cuentos", client: { id: "cl_1" }, picture, person: { id: MAKER }, state: "Aprobada", at: "2026-12-29T09:00:00.000Z" }, { id: "r2", title: "Horno", state: "Aprobada", at: "2026-12-30T09:00:00.000Z" }];
  const body = { schema_version: "oiksys-work.v1", items: [], recent }, rows = applicationRows(body, app);
  assert.deepEqual([rows.length, rows.recent.map(({ name }) => name)], [0, ["Horno", "Cuentos"]]);
  assert.deepEqual(rows.recent[1], { key: "app:pieces:r1", app: "Piezas", name: "Cuentos", client: { id: "cl_1", name: "" }, picture, person: { id: MAKER, name: "" }, state: "Aprobada", at: recent[0].at, href: "/pieces/?item=r1" });
  for (const wrong of [undefined, null, "x", {}, [null], [{ ...recent[0], at: "ayer" }], [{ ...recent[0], title: "" }], [{ ...recent[0], state: 7 }], [{ ...recent[0], id: "" }]]) assert.deepEqual(applicationRows({ ...body, recent: wrong }, app).recent, [], JSON.stringify(wrong));
  assert.deepEqual([recentOf({ recent: [recent[0], recent[0]] }, app).length, recentOf({ recent: Array.from({ length: 30 }, (_, n) => ({ ...recent[0], id: "r" + n })) }, app).length], [1, 20]);
  // The portal writes their names too, also of whoever asked for a change in the version before.
  const data = { can: [], sources: ["app:pieces"], catalogue: [{ id: "applications", items: [app] }] }, items = [{ ...item, client: undefined, before: { text: "Más grande", person: { id: ANOTHER } } }];
  const [[row], [, done]] = await homeReads({ data, pages: {}, read: async (url) => (url === HOME ? { ...body, items } : url.startsWith("/api/bff/v1/people") ? { people: [{ id: MAKER, name: "Nora" }, { id: ANOTHER, name: "Bea" }] } : { clients: [{ id: "cl_1", name: "Obrador" }] }) }).sources["app:pieces"]().then((found) => [found, found.recent]);
  assert.deepEqual([row.shows.person.name, row.shows.before.person.name, done.person.name, done.client.name], ["Nora", "Bea", "Nora", "Obrador"]);
});
