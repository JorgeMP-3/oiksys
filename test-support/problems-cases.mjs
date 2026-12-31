// The cases of docs/contracts/oiksys-problems-v1.md: a server that passes them is right. They only speak HTTP.
//
// `start(t)` gives a company where nobody has told anything yet:
//   as(who)            → { get(path), post(path, body, headers?) }, each → { status, headers, body, bytes }. `path`: after /api/problems/v1
//   ids                → the identifier of each person. olga and luis administer; noa and nuria do not; clara is a guest, and
//                        what bruno is nobody has said. as("nobody") has no session
//   pass(ms)           lets that time go by, with every session still open
//   admin(who, is)     makes somebody administer, or stop doing it, with their session open
//   account(who, open) closes or opens an account. Afterwards `as` signs in again if it can
//   member(who, type)  makes somebody "team" or "client", with their session open
//   rename(who, name)  changes how somebody is called
//   restart()          starts the portal again with the same database, or null where nothing is kept
//   audit()            → [{ action, by, of }] of the record of Administración, the last first
//   outside()          → how many times anybody outside was asked for something
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { crc32, deflateSync, inflateSync } from "node:zlib";
import { LIMITS, SCHEMA } from "../public/_frame/v1/problems-model.js";

const HOUR = 3_600_000, DAY = 24 * HOUR, code = (answer) => answer.body?.error?.code;

// ── A picture, made here so that every byte of it is known ──
const chunk = (type, data = Buffer.alloc(0)) => { const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
/** @param {{ width?: number, height?: number, pixels?: Buffer, extra?: Buffer[], after?: string }} [o] */
export function png({ width = 4, height = 2, pixels = null, extra = [], after = "" } = {}) {
  const head = Buffer.alloc(13), rows = pixels ?? Buffer.concat(Array.from({ length: height }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 4, 200)])));
  head.writeUInt32BE(width); head.writeUInt32BE(height, 4); head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", head), ...extra, chunk("IDAT", deflateSync(rows)), chunk("IEND"), Buffer.from(after)]);
}
const base64 = (bytes) => ({ png: bytes.toString("base64") });
/** What a picture has inside: its parts by name, and its pixels one after another. */
function inside(bytes) {
  const types = [], data = [];
  for (let at = 8; at < bytes.length;) { const size = bytes.readUInt32BE(at), type = bytes.toString("latin1", at + 4, at + 8); types.push(type); if (type === "IDAT") data.push(bytes.subarray(at + 8, at + 8 + size)); at += size + 12; }
  return { types, size: inflateSync(Buffer.concat(data)).length, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

const problem = (over = {}) => ({ request_id: randomUUID(), kind: "problem", title: "No me deja guardar", text: "Pulso y no pasa nada.", page: "Clientes", device: "Safari 26 en iPhone, 390 × 844", picture: null, ...over });
const said = (revision, text, over = {}) => ({ request_id: randomUUID(), revision, text, picture: null, state: null, ...over });
async function told(who, over) { const answer = await who.post("", problem(over)); assert.equal(answer.status, 201, JSON.stringify(answer.body)); return answer.body.item; }
async function ok(asked, status = 201) { const answer = await asked; assert.equal(answer.status, status, JSON.stringify(answer.body)); return answer.body.item ?? answer.body; }
const titles = async (who, path = "") => (await who.get(path)).body.items.map((item) => item.title);
const count = async (who) => (await who.get("")).body.counts;

/** @type {[string, (w: any) => Promise<void>, string?][]}  name, what it does, and the function of `start` it cannot do without */
export const CASES = [
  ["nobody from outside tells, reads or changes one", async ({ as }) => {
    const noa = await as("noa"), item = await told(noa, { picture: base64(png()) }), picture = item.messages[0].picture.src.split("/v1")[1];
    const asks = [["get", ""], ["get", "/home"], ["get", `/${item.id}`], ["get", picture], ["post", "", problem()], ["post", `/${item.id}/messages`, said(1, "x")], ["post", `/${item.id}/seen`, { last: item.messages[0].id }], ["post", `/${item.id}/delete`, { revision: 1 }]];
    for (const [who, status] of [["nobody", 401], ["clara", 403], ["bruno", 403]]) { const own = await as(who); for (const [how, path, body] of asks) assert.equal((await own[how](path, body)).status, status, `${who} ${how} ${path}`); }
    for (const headers of [{ "x-csrf-token": "" }, { origin: "https://another.example" }]) assert.equal((await noa.post("", problem(), headers)).status, 403, JSON.stringify(headers));
    assert.deepEqual([await count(noa), (await noa.get(`/${item.id}`)).body.item.revision], [{ open: 1, solved: 0 }, 1], "and nothing has changed");
  }],

  ["one line is enough, and it reaches everybody who administers and nobody else", async ({ as, ids }) => {
    const [noa, nuria, olga, luis] = await Promise.all(["noa", "nuria", "olga", "luis"].map(as)), answer = await noa.post("", problem({ title: "  No veo   a Ana ", text: "", page: null, device: null })), { item } = answer.body;
    assert.equal(answer.status, 201);
    assert.deepEqual([answer.body.schema_version, answer.headers.get("cache-control")], [SCHEMA, "private, no-store"]);
    assert.deepEqual([item.title, item.kind, item.state, item.waits_for, item.unread, item.revision, item.page, item.device], ["No veo a Ana", "problem", "open", "admin", 0, 1, null, null]);
    assert.deepEqual([item.author.id, item.author.active, item.messages.length, item.messages[0].text, item.messages[0].picture], [ids.noa, true, 1, "", null]);
    for (const who of [olga, luis]) {
      assert.deepEqual([await titles(who), (await who.get("/home")).body.items.map(({ id, what }) => [id, what])], [["No veo a Ana"], [[item.id, "told"]]]);
      assert.equal((await who.get(`/${item.id}`)).body.item.author.id, ids.noa);
    }
    const [row] = (await olga.get("")).body.items;
    assert.ok(!["page", "device", "messages"].some((field) => field in row), "the list does not carry the whole of each one");
    assert.deepEqual([await titles(nuria), await count(nuria), (await nuria.get("/home")).body.items], [[], { open: 0, solved: 0 }, []]);
    assert.deepEqual([(await noa.get("/home")).body.items, await count(noa)], [[], { open: 1, solved: 0 }], "nobody is told what they have just told");
    const asks = [["get", `/${item.id}`], ["post", `/${item.id}/messages`, said(1, "x")], ["post", `/${item.id}/messages`, said(9, "x")], ["post", `/${item.id}/seen`, { last: item.messages[0].id }], ["post", `/${item.id}/delete`, { revision: 1 }]];
    for (const [how, path, body] of asks) {
      const [there, not] = [await nuria[how](path, body), await nuria[how](path.replace(item.id, randomUUID()), body)];
      assert.deepEqual([there.status, code(there)], [404, "not_found"], path);
      assert.deepEqual(there.body, not.body, "one of somebody else is as one that does not exist");
    }
  }],

  ["what is sent besides is what the person saw, and the list does not tell it", async ({ as }) => {
    const noa = await as("noa"), olga = await as("olga"), item = await told(noa);
    const seen = (await olga.get(`/${item.id}`)).body.item;
    assert.deepEqual([seen.page, seen.device], ["Clientes", "Safari 26 en iPhone, 390 × 844"]);
    assert.doesNotMatch(JSON.stringify(seen), /Mozilla|user.?agent|127\.0\.0\.1|::1/i, "nothing else is kept");
  }],

  ["it is answered, and whoever told it knows until they have seen it", async ({ as, ids }) => {
    const [noa, olga, luis] = await Promise.all(["noa", "olga", "luis"].map(as)), { id, messages: [first] } = await told(noa), home = async (who) => (await who.get("/home")).body.items.map(({ id: which, what, text }) => [which, what, text]);
    let item = await ok(olga.post(`/${id}/messages`, said(1, "¿En qué página?")));
    assert.deepEqual([item.revision, item.waits_for, item.unread, item.last.text, item.messages[1].by.id], [2, "author", 0, "¿En qué página?", ids.olga]);
    assert.deepEqual([await home(olga), await home(luis)], [[], []], "the first who answers takes it out for the others");
    assert.deepEqual([await home(noa), (await noa.get("")).body.items[0].unread], [[[id, "answered", "¿En qué página?"]], 1]);
    await ok(olga.post(`/${id}/messages`, said(2, "Ya está.", { state: "solved" })));
    const { items: [row] } = (await noa.get("/home")).body;
    assert.deepEqual([row.what, row.text, row.from.id], ["solved", "Ya está.", ids.olga], "one row, with the last");
    item = (await noa.get(`/${id}`)).body.item;
    assert.deepEqual([item.state, item.waits_for, item.unread, item.messages[2].did], ["solved", null, 2, "solved"], "reading it does not count as seeing it: the page says it");
    await ok(noa.post(`/${id}/seen`, { last: item.messages[1].id }), 200);
    assert.equal((await noa.get(`/${id}`)).body.item.unread, 1, "what came after is still new");
    await ok(noa.post(`/${id}/seen`, { last: item.messages[2].id }), 200);
    await ok(noa.post(`/${id}/seen`, { last: first.id }), 200);
    item = (await noa.get(`/${id}`)).body.item;
    assert.deepEqual([item.unread, item.revision, await home(noa)], [0, 3, []], "it never goes back, and it is not a new version");
    assert.deepEqual([(await olga.post(`/${id}/seen`, { last: first.id })).status, (await noa.post(`/${id}/seen`, { last: randomUUID() })).status], [403, 422]);
  }],

  ["whoever told it opens it again, and it comes back to who administers", async ({ as }) => {
    const [noa, olga, luis] = await Promise.all(["noa", "olga", "luis"].map(as)), { id } = await told(noa), can = async (who) => (await who.get(`/${id}`)).body.item.can.toSorted();
    assert.deepEqual([await can(noa), await can(olga)], [["delete", "reply", "solve"], ["delete", "reply", "solve"]]);
    await ok(olga.post(`/${id}/messages`, said(1, "", { state: "solved" })));
    assert.deepEqual([await can(noa), await can(olga)], [["reopen", "reply"], ["delete", "reopen", "reply"]]);
    assert.deepEqual([await count(noa), await count(luis)], [{ open: 0, solved: 1 }, { open: 0, solved: 1 }]);
    const item = await ok(noa.post(`/${id}/messages`, said(2, "Sigue pasando.", { state: "open" })));
    assert.deepEqual([item.state, item.waits_for, item.messages[2].did], ["open", "admin", "open"]);
    assert.deepEqual((await luis.get("/home")).body.items.map(({ what, text }) => [what, text]), [["told", "Sigue pasando."]]);
    await ok(noa.post(`/${id}/messages`, said(3, "Ya va.", { state: "solved" })));
    assert.deepEqual([(await luis.get("/home")).body.items, (await noa.get("/home")).body.items], [[], []], "they can also say that it is solved");
    await ok(olga.post(`/${id}/messages`, said(4, "", { state: "open" })));
    assert.equal((await noa.get("/home")).body.items[0].what, "reopened");
  }],

  ["what an administrator tells reaches the others, and not themselves", async ({ as }) => {
    const [olga, luis] = await Promise.all(["olga", "luis"].map(as)), { id } = await told(olga);
    assert.deepEqual([(await olga.get("/home")).body.items, (await luis.get("/home")).body.items.length], [[], 1]);
    const item = await ok(olga.post(`/${id}/messages`, said(1, "También en el móvil.")));
    assert.equal(item.waits_for, "admin", "it is their own problem, and it still waits for somebody else");
  }],

  ["a send is kept once, also at the same time", async ({ as }) => {
    const [noa, olga, nuria] = await Promise.all(["noa", "olga", "nuria"].map(as)), send = problem({ picture: base64(png()) });
    const answers = await Promise.all(Array.from({ length: 6 }, () => noa.post("", send)));
    assert.deepEqual(answers.map(({ status }) => status).toSorted(), [200, 200, 200, 200, 200, 201]);
    const { id } = answers[0].body.item;
    assert.ok(answers.every(({ body }) => body.item.id === id));
    assert.deepEqual([await count(olga), (await olga.get("/home")).body.items.length], [{ open: 1, solved: 0 }, 1]);
    const late = await noa.post("", { ...send, text: "Y ahora con más detalle." });
    assert.deepEqual([late.status, code(late), late.body.item.id, late.body.item.messages[0].text], [409, "already_sent", id, send.text]);
    assert.notEqual((await told(nuria, { request_id: send.request_id })).id, id, "the receipt belongs to the person");
    const answer = said(1, "¿Desde cuándo?"), twice = await Promise.all(Array.from({ length: 4 }, () => olga.post(`/${id}/messages`, answer)));
    assert.deepEqual([twice.map(({ status }) => status).toSorted(), (await noa.get(`/${id}`)).body.item.messages.length], [[200, 200, 200, 201], 2]);
    assert.equal((await olga.post(`/${id}/messages`, { ...answer, revision: 2 })).status, 200, "the version is not part of what is said");
  }],

  ["what is refused leaves no receipt, and what was deleted does not come back", async ({ as }) => {
    const noa = await as("noa"), send = problem({ title: "" });
    assert.equal((await noa.post("", send)).status, 422);
    const { id } = await ok(noa.post("", { ...send, title: "Ahora sí" }));
    await ok(noa.post(`/${id}/delete`, { revision: 1 }), 200);
    assert.deepEqual([(await noa.post("", { ...send, title: "Ahora sí" })).status, await count(noa)], [404, { open: 0, solved: 0 }]);
  }],

  ["two who administer never answer the same without knowing", async ({ as }) => {
    const [noa, olga, luis] = await Promise.all(["noa", "olga", "luis"].map(as));
    for (let round = 0; round < 5; round++) {
      const { id } = await told(noa), both = await Promise.all([olga.post(`/${id}/messages`, said(1, "La de Olga", { state: "solved" })), luis.post(`/${id}/messages`, said(1, "La de Luis"))]);
      assert.deepEqual(both.map(({ status }) => status).toSorted(), [201, 409]);
      const [won, lost] = both[0].status === 201 ? both : both.toReversed(), kept = won.body.item.messages[1];
      assert.deepEqual([code(lost), lost.body.error.by, lost.body.item.revision, lost.body.item.messages.map(({ text }) => text)], ["changed", kept.by.name, 2, ["Pulso y no pasa nada.", kept.text]], "who was first, and what they said");
      const second = won === both[0] ? luis : olga, item = await ok(second.post(`/${id}/messages`, said(2, "Lo he leído")));
      assert.deepEqual(item.messages.map(({ text }) => text).slice(1), [kept.text, "Lo he leído"]);
    }
  }],

  ["what is not right is not kept", async ({ as }) => {
    const noa = await as("noa"), { id } = await told(noa);
    const bad = [{ title: "   " }, { title: "a".repeat(LIMITS.title + 1) }, { title: "con\u0000nada" }, { title: 7 }, { text: "a".repeat(LIMITS.text + 1) }, { text: "\u0007" }, { text: null }, { kind: "otra" }, { page: "a".repeat(LIMITS.page + 1) }, { page: "dos\nlíneas" }, { device: "" }, { device: "a".repeat(LIMITS.device + 1) }, { request_id: "1" }, { request_id: undefined }, { client: "cl_1" }];
    for (const over of bad) { const answer = await noa.post("", problem(over)); assert.deepEqual([answer.status, code(answer)], [422, "invalid_request"], JSON.stringify(over).slice(0, 80)); }
    for (const body of [said(1, ""), said(1, "x", { state: "open" }), said(1, "x", { state: "cerrado" }), said(null, "x"), said(1, "x", { assignee: "y" })]) assert.equal((await noa.post(`/${id}/messages`, body)).status, 422, JSON.stringify(body));
    for (const [how, path, status] of [["get", "?estado=open", 422], ["get", "?cursor=nada", 422], ["post", `/${id}`, 405], ["get", `/${id}/messages`, 405], ["get", `/${id}/otra`, 404], ["get", "/no-es-uno", 404]]) assert.equal((await noa[how](path, how === "post" ? {} : undefined)).status, status, path);
    assert.deepEqual([await count(noa), (await noa.get(`/${id}`)).body.item.revision], [{ open: 1, solved: 0 }, 1]);
    const lines = await told(noa, { text: "\r\nuna\r\ndos\t<b>tres</b>\n" });
    assert.equal(lines.messages[0].text, "una\ndos\t<b>tres</b>", "what is written stays as text");
  }],

  ["a picture brings only what is seen, and only to who may read the problem", async ({ as }) => {
    const [noa, nuria, olga, nobody] = await Promise.all(["noa", "nuria", "olga", "nobody"].map(as)), sent = png({ width: 30, height: 20, extra: [chunk("tEXt", Buffer.from("GPS\0" + "40.4,-3.7")), chunk("tIME", Buffer.alloc(7, 1))] });
    const { id, messages: [{ picture }] } = await told(noa, { picture: base64(sent) }), path = picture.src.split("/v1")[1], seen = await olga.get(path);
    assert.deepEqual([picture.width, picture.height, seen.status], [30, 20, 200]);
    assert.deepEqual([seen.headers.get("content-type"), seen.headers.get("cache-control"), seen.headers.get("x-content-type-options"), seen.headers.get("content-security-policy")], ["image/png", "private, no-store", "nosniff", "default-src 'none'; sandbox"]);
    const { types, size, width, height } = inside(seen.bytes);
    assert.ok(types.every((type) => ["IHDR", "PLTE", "tRNS", "IDAT", "IEND"].includes(type)), types.join());
    assert.deepEqual([width, height, size % 20, seen.bytes.includes("GPS")], [30, 20, 0, false]);
    assert.deepEqual([(await nuria.get(path)).status, (await nobody.get(path)).status, (await olga.get(path.replace(/[0-9a-f-]+\.png$/, randomUUID() + ".png"))).status], [404, 401, 404]);
    assert.equal((await ok(olga.post(`/${id}/messages`, said(1, "", { picture: base64(png()) })))).messages[1].picture.width, 4, "an answer may be only a picture");
  }],

  ["what is not a picture, or would fill the memory, is refused and nothing of it is kept", async ({ as }) => {
    const noa = await as("noa"), side = LIMITS.picture.width + 1;
    const cut = png(), wrong = Buffer.from(cut); wrong[20] ^= 1;
    const bad = { svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'), empty: Buffer.alloc(0), cut: cut.subarray(0, 50), changed: wrong, wide: png({ width: side, height: 1 }), tall: png({ width: 1, height: side }),
      "less than it says": png({ pixels: Buffer.alloc(3) }), "a bomb": png({ width: 1600, height: 1600, pixels: Buffer.alloc(60_000_000) }) };
    for (const [name, bytes] of Object.entries(bad)) { const answer = await noa.post("", problem({ picture: base64(bytes) })); assert.deepEqual([answer.status, code(answer)], [422, "picture_invalid"], name); }
    const heavy = await noa.post("", problem({ picture: { png: "A".repeat(LIMITS.body) } }));
    assert.deepEqual([heavy.status, code(heavy)], [413, "too_large"]);
    assert.deepEqual(await count(noa), { open: 0, solved: 0 });
  }],

  ["what changes while a picture is being drawn counts, and nothing is kept by half", async ({ as }) => {
    const [noa, olga] = await Promise.all(["noa", "olga"].map(as)), large = base64(png({ width: 1600, height: 1600 }));
    for (let round = 0; round < 3; round++) {
      const { id } = await told(noa), [mine, theirs] = await Promise.all([noa.post(`/${id}/messages`, said(1, "Va la captura", { picture: large })), olga.post(`/${id}/messages`, said(1, "Lo miro."))]);
      assert.deepEqual([mine.status, theirs.status].toSorted(), [201, 409]);
      const { messages } = (await noa.get(`/${id}`)).body.item, won = mine.status === 201;
      assert.deepEqual(messages.slice(1).map(({ text, picture }) => [text, picture?.width ?? null]), [won ? ["Va la captura", 1600] : ["Lo miro.", null]]);
      if (!won) assert.deepEqual([code(mine), (await ok(noa.post(`/${id}/messages`, said(2, "Va la captura", { picture: large })))).messages[2].picture.height], ["changed", 1600], "and it is sent again with what the other one said");
    }
  }],

  ["whoever told it deletes it while they are alone in it, and who administers, any", async ({ as, ids, audit }) => {
    const [noa, olga, luis] = await Promise.all(["noa", "olga", "luis"].map(as)), one = await told(noa, { picture: base64(png()) }), path = one.messages[0].picture.src.split("/v1")[1];
    await ok(noa.post(`/${one.id}/messages`, said(1, "Y otra cosa.")));
    assert.equal(code(await noa.post(`/${one.id}/delete`, { revision: 1 })), "changed");
    await ok(olga.post(`/${one.id}/messages`, said(2, "Lo miro.")));
    assert.deepEqual([(await noa.post(`/${one.id}/delete`, { revision: 3 })).status, (await luis.post(`/${one.id}/delete`, { revision: 3 })).status], [403, 200]);
    for (const who of [noa, olga, luis]) assert.deepEqual([(await who.get(`/${one.id}`)).status, (await who.get(path)).status, (await who.get("/home")).body.items, await titles(who)], [404, 404, [], []]);
    if (audit) { const [entry] = await audit(); assert.deepEqual([entry.action, entry.by, entry.of], ["problem_deleted", ids.luis, ids.noa]); assert.doesNotMatch(JSON.stringify(await audit()), /No me deja guardar|Lo miro/, "who and of whom, and nothing of what it said"); }
    const own = await told(noa);
    await ok(noa.post(`/${own.id}/delete`, { revision: 1 }), 200);
    assert.equal((await noa.post(`/${own.id}/delete`, { revision: 1 })).status, 404);
  }],

  ["whoever starts administering finds what was told before, and who stops keeps only their own", async ({ as, admin }) => {
    const [noa, nuria, luis] = await Promise.all(["noa", "nuria", "luis"].map(as)), { id } = await told(noa), own = await told(luis, { title: "El de Luis" });
    await admin("nuria", true);
    assert.deepEqual([(await titles(nuria)).toSorted(), (await nuria.get("/home")).body.items.length], [["El de Luis", "No me deja guardar"], 2]);
    await admin("luis", false);
    assert.deepEqual([await titles(luis), (await luis.get("/home")).body.items, (await luis.get(`/${id}`)).status, (await luis.post(`/${id}/messages`, said(1, "x"))).status], [["El de Luis"], [], 404, 404], "from the next request, with the session open");
    assert.equal((await luis.get(`/${own.id}`)).status, 200);
  }, "admin"],

  ["what somebody told stays when they leave, and nobody waits for them", async ({ as, account }) => {
    const noa = await as("noa"), olga = await as("olga"), { id } = await told(noa);
    await account("noa", false);
    assert.ok([401, 403].includes((await noa.get(`/${id}`)).status), "they read nothing");
    let { item } = (await olga.get(`/${id}`)).body;
    assert.deepEqual([item.author.active, item.waits_for, (await olga.get("/home")).body.items.length], [false, "admin", 1]);
    assert.ok(item.author.name, "it is still known who told it");
    item = await ok(olga.post(`/${id}/messages`, said(1, "Arreglado.")));
    assert.equal(item.waits_for, null);
    await account("noa", true);
    item = (await (await as("noa")).get(`/${id}`)).body.item;
    assert.deepEqual([item.unread, item.author.active, item.waits_for], [1, true, "author"], "with their account open again, they read it");
  }, "account"],

  ["whoever is now a guest reads nothing, and nobody waits for them either", async ({ as, member }) => {
    const noa = await as("noa"), olga = await as("olga"), { id } = await told(noa);
    await member("noa", "client");
    assert.equal((await noa.get(`/${id}`)).status, 403);
    let item = (await olga.get(`/${id}`)).body.item;
    assert.deepEqual([item.author.active, item.waits_for], [false, "admin"]);
    item = await ok(olga.post(`/${id}/messages`, said(1, "¿En qué página?")));
    assert.deepEqual([item.waits_for, (await olga.get("")).body.items[0].waits_for], [null, null]);
    await member("noa", "team");
    item = (await noa.get(`/${id}`)).body.item;
    assert.deepEqual([item.unread, item.author.active, item.waits_for], [1, true, "author"], "back in the team, they read it");
  }, "member"],

  ["each one is called as they are called today, and never by their address", async ({ as, rename }) => {
    const noa = await as("noa"), olga = await as("olga"), { id } = await told(noa);
    await rename("noa", "Noa Nuevo");
    assert.equal((await olga.get(`/${id}`)).body.item.author.name, "Noa Nuevo");
    await rename("noa", "noa@example.com");
    assert.doesNotMatch(JSON.stringify([(await olga.get(`/${id}`)).body, (await olga.get("")).body, (await olga.get("/home")).body]), /@/);
  }, "rename"],

  ["the picture of a solved one goes after 90 days, and its text stays", async ({ as, pass }) => {
    const noa = await as("noa"), olga = await as("olga"), picture = base64(png()), [solved, again] = [await told(noa, { picture }), await told(noa, { picture })], path = ({ messages }) => messages[0].picture.src.split("/v1")[1];
    for (const { id } of [solved, again]) await ok(olga.post(`/${id}/messages`, said(1, "Ya.", { state: "solved" })));
    await ok(noa.post(`/${again.id}/messages`, said(2, "Sigue.", { state: "open" })));
    await pass(89 * DAY);
    await told(noa);
    assert.equal((await olga.get(path(solved))).status, 200);
    await pass(2 * DAY);
    await told(noa);
    assert.deepEqual([(await olga.get(path(solved))).status, (await olga.get(path(again))).status], [404, 200], "not of one that was opened again");
    const { item } = (await olga.get(`/${solved.id}`)).body;
    assert.deepEqual([item.messages[0].picture, item.messages[0].text, item.revision], [{ removed: true }, "Pulso y no pasa nada.", 2]);
  }, "pass"],

  ["nobody fills it by sending without end", async ({ as, pass }) => {
    const noa = await as("noa"), nuria = await as("nuria"), first = problem();
    await ok(noa.post("", first));
    let last;
    for (let n = 1; n < LIMITS.hourly; n++) last = await told(noa, { title: `Problema ${n}` });
    await ok(noa.post(`/${last.id}/delete`, { revision: 1 }), 200);
    const more = await noa.post("", problem()); // deleting one makes no room for another
    assert.deepEqual([more.status, code(more)], [429, "too_many"]);
    assert.ok(Number(more.headers.get("retry-after")) >= 1 && Number(more.headers.get("retry-after")) <= 3600);
    assert.equal((await noa.post("", first)).status, 200, "trying the same again is not another one");
    await told(nuria);
    await pass(HOUR + 1000);
    await told(noa);
  }, "pass"],

  ["pictures that are refused count too, and a page that is wrong is refused before looking at the picture", async ({ as, pass }) => {
    const [noa, nuria] = await Promise.all(["noa", "nuria"].map(as)), bad = base64(Buffer.from("nothing"));
    await told(noa);
    for (let n = 0; n < 2; n++) assert.equal(code(await noa.post("", problem({ page: "dos\nlíneas", picture: bad }))), "invalid_request");
    for (let n = 1; n < LIMITS.hourly; n++) assert.equal(code(await noa.post("", problem({ picture: bad }))), "picture_invalid", `${n}`);
    const more = await noa.post("", problem({ picture: bad })), wait = Number(more.headers.get("retry-after"));
    assert.deepEqual([more.status, code(more), code(await noa.post("", problem()))], [429, "too_many", "too_many"]);
    assert.ok(wait >= 1 && wait <= 3600, String(wait));
    await told(nuria);
    await pass(HOUR + 1000);
    await told(noa, { picture: base64(png()) });
  }, "pass"],

  ["the list has first the open ones, by pages, each one once", async ({ as, pass }) => {
    const noa = await as("noa"), olga = await as("olga"), all = [];
    for (let n = 0; n < 57; n++) { if (n && n % LIMITS.hourly === 0) await pass(HOUR + 1000); all.push(await told(noa, { title: `Problema ${n}` })); await pass(1000); }
    await pass(HOUR + 1000);
    for (const { id } of all.slice(50, 53)) await ok(olga.post(`/${id}/messages`, said(1, "", { state: "solved" })));
    const one = (await olga.get("")).body, two = (await olga.get("?cursor=" + encodeURIComponent(one.next))).body;
    assert.deepEqual([one.items.length, two.items.length, two.next, one.counts, two.counts], [LIMITS.list, 7, null, { open: 54, solved: 3 }, { open: 54, solved: 3 }]);
    const got = [...one.items, ...two.items];
    assert.equal(new Set(got.map(({ id }) => id)).size, 57);
    assert.ok(got.slice(0, 54).every(({ state }) => state === "open") && got.slice(54).every(({ state }) => state === "solved"));
    assert.equal(got[0].title, "Problema 56", "the last to change, first");
  }, "pass"],

  ["it is all there after starting again", async ({ as, restart }) => {
    const send = problem({ picture: base64(png({ width: 30, height: 20 })) }), noa = await as("noa"), { id, messages } = await ok(noa.post("", send)), path = messages[0].picture.src.split("/v1")[1], { bytes } = await noa.get(path);
    await ok((await as("olga")).post(`/${id}/messages`, said(1, "Lo miro.")));
    await restart();
    const again = await as("noa"), { item } = (await again.get(`/${id}`)).body;
    assert.deepEqual([item.messages.map(({ text }) => text), item.unread, item.revision], [["Pulso y no pasa nada.", "Lo miro."], 1, 2]);
    assert.ok((await again.get(path)).bytes.equals(bytes));
    assert.equal((await again.post("", send)).status, 200, "and it still knows that it was sent");
  }, "restart"],

  ["nothing of it leaves the installation", async ({ as, outside }) => {
    const noa = await as("noa"), before = await outside(), { id } = await told(noa, { picture: base64(png()) });
    await ok((await as("olga")).post(`/${id}/messages`, said(1, "Ya.", { state: "solved" })));
    assert.equal(await outside(), before);
  }, "outside"],
];

/** @param {(name: string, options: object, run: (t: any) => Promise<void>) => void} test  @param {(t: any) => Promise<object>} start */
export function runCases(test, start, { skip = false, timeout = 60_000 } = {}) {
  for (const [name, run, needs] of CASES) test(name, { skip, timeout }, async (t) => {
    const world = await start(t);
    if (needs && !world[needs]) return t.skip(`here nothing can ${needs}`);
    await run(world);
  });
}
