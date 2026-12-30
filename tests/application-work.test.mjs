// What an application shows of a piece of work: its picture, who asks for it, what is asked, since when and at what hour
// (docs/contracts/oiksys-work-v1.md, «What an item can show»).
import assert from "node:assert/strict";
import { test } from "node:test";
import { namePeople, pictureAt, shownOf, worksOf } from "../public/_frame/v1/application-work.js";
import { clientReads } from "../public/_frame/v1/clients-reads.js";
import { applicationRows } from "../public/_frame/v1/home-model.js";
import { homeReads } from "../public/_frame/v1/home-reads.js";

const HOME = "/api/pieces/v1/home", MAKER = "11111111-1111-4111-8111-111111111111", ANOTHER = "22222222-2222-4222-8222-222222222222";
const app = { id: "pieces", label: "Piezas", icon: "apps", href: "/pieces/", home: HOME };
const picture = { src: "/api/pieces/v1/picture?v=a1", small: "/api/pieces/v1/small?v=a1", width: 1080, height: 1350, alt: "Cartel de Reyes, versión 2" };
const item = { id: "p1", title: "Cartel de Reyes", due: "2026-12-31", client: { id: "cl_1", name: "Obrador" }, picture, person: { id: MAKER }, asks: "espera tu visto bueno", since: "2026-12-30T08:12:00.000Z" };
const rowsOf = (...items) => applicationRows({ schema_version: "oiksys-work.v1", items }, app), shows = (more) => rowsOf({ ...item, ...more })[0].shows;

test("an item says its picture, who asks for it, what is asked and since when", () => {
  assert.deepEqual(shows(), { name: "Cartel de Reyes", hour: "", picture, person: { id: MAKER, name: "" }, asks: "espera tu visto bueno", since: "2026-12-30T08:12:00.000Z" });
  assert.deepEqual(shows({ picture: { ...picture, small: undefined } }).picture.small, picture.src, "without a small one, the whole one is used");
  // The hour is apart from the title, also when the title says it for a portal of before. The title of today does not change.
  const [visit] = rowsOf({ id: "v", title: "17:30 · Clase de piano", time: "17:30" });
  assert.deepEqual([visit.title, visit.shows.name, visit.shows.hour], ["17:30 · Clase de piano", "Clase de piano", "17:30"]);
  assert.deepEqual([shows({ time: "09:00" }).name, shows({ title: "17:30 · ", time: "17:30" }).name], ["Cartel de Reyes", "17:30 ·"]);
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
  const nothing = { name: "Cartel de Reyes", hour: "", picture: null, person: null, asks: "", since: null };
  for (const wrong of [7, "x", [], {}, null, true]) assert.deepEqual(shows({ picture: wrong, person: wrong, asks: Array.isArray(wrong) || typeof wrong !== "string" ? wrong : " ", since: wrong, time: wrong }), nothing, JSON.stringify(wrong));
  for (const wrong of [{ alt: "" }, { alt: undefined }, { alt: 7 }, { width: 0 }, { width: "1080" }, { height: 1.5 }, { height: 20_001 }, { height: undefined }]) assert.equal(shows({ picture: { ...picture, ...wrong } }).picture, null, JSON.stringify(wrong));
  for (const id of ["nora", MAKER + " ", MAKER.toUpperCase().replace("1", "A"), "nora@example.test", 7]) assert.equal(shows({ person: { id } }).person, null, String(id));
  for (const since of ["2026-12-30", "2026-12-30T08:12:00", "2026-02-31T99:00:00Z", "ayer"]) assert.equal(shows({ since }).since, null, since);
  for (const time of ["24:00", "9:30", "17:60", "17:30:00", " 17:30"]) assert.equal(shows({ time }).hour, "", time);
  // The name that an application gives is not read: only the portal says who somebody is.
  assert.deepEqual(shows({ person: { id: MAKER, name: "La dueña" } }).person, { id: MAKER, name: "" });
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
  await namePeople(async (url) => { asked.push(url.split(",").length); return {}; }, Array.from({ length: 130 }, (_, n) => ({ person: { id: MAKER.slice(0, -3) + String(n).padStart(3, "0"), name: "" } })));
  assert.deepEqual(asked, [60, 60, 10], "no more in each than what the portal answers");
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

test("the block of a client brings its pieces, seen, and its lines in words when one is not right", async () => {
  const client = { id: "cl_1" }, items = [{ label: "Por aprobar", text: "Cartel de Reyes" }], block = { id: "app:pieces", endpoint: "/api/pieces/v1/client", href: "/pieces/" };
  const work = [{ ...item, state: "Por aprobar" }, { id: "p/2", title: "10:00 · Primera reunión", time: "10:00", due: "2026-01-02", state: "Última cita", done: true, text: "Fue bien" }];
  const read = async (more) => clientReads({ blocks: [block], read: async (url) => (url.startsWith("/api/bff/v1/people") ? { people: [{ id: MAKER, name: "Nora" }] } : { schema_version: "oiksys-work.v1", client_id: "cl_1", items, ...more }) }).block("app:pieces").read(client);
  const found = await read({ work, more: 3 });
  assert.deepEqual([found.kind, found.items, found.more], ["ready", items, 3]);
  assert.deepEqual(found.work, [
    { id: "p1", name: "Cartel de Reyes", hour: "", picture, person: { id: MAKER, name: "Nora" }, asks: "espera tu visto bueno", since: item.since, state: "Por aprobar", done: false, due: "2026-12-31", text: "", href: "/pieces/?item=p1" },
    { id: "p/2", name: "Primera reunión", hour: "10:00", picture: null, person: null, asks: "", since: null, state: "Última cita", done: true, due: "2026-01-02", text: "Fue bien", href: "/pieces/?item=p%2F2" }]);
  // One of before, or with something that cannot be a piece: the block is what it was.
  for (const wrong of [undefined, null, "x", [], [null], [{ ...item }], [{ ...item, state: " " }], [{ ...work[0], id: 7 }], [work[0], work[0]], [{ ...work[0], title: "" }]]) assert.deepEqual(await read({ work: wrong, more: 3 }), { kind: "ready", items }, JSON.stringify(wrong));
  assert.deepEqual([-1, "3", 1.5, null].map((more) => worksOf({ work, more }, block).more), [0, 0, 0, 0]);
  assert.equal(shownOf(work[0], block.endpoint).picture.src, picture.src);
});
