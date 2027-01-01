// The release card and the same two origins as on the day, with no request outside the test.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, talking } from "../test-support/company-with-chat.mjs";
import { inventedCanva } from "../test-support/invented-canva.mjs";

const CANVA = {
  APP: "canva", PACKAGE: "deploy/canva", READ: "canva.comments@1", SAY: "canva.comment@1",
  MCP: "https://api.canva.com/connect/v1/mcp", SIGN_IN: ["https://www.canva.com", "https://api.canva.com"],
  invented: inventedCanva, registered: (chat, back) => chat.create(back),
};
const start = await companyWithChat({ after }, {}, CANVA);
const TITLE = "Cartel de Brizal", DAY = 86400_000;
const texts = ({ body }) => body.items.map(({ written_outside: { where, name, text } }) => [where, name, text]);

test("two accounts, one private design, one new comment in the name of the person who said yes", async (t) => {
  const { chat, member, owner, mine, connect, agentOf, actions, read, prepare, list, approve, ended, went } = await talking(t, start);
  assert.deepEqual(chat.requested, ["design:meta:read", "comment:read", "comment:write"]);
  assert.deepEqual((await actions()).map(({ name, writes, state }) => [name, writes, state]), [
    ["search-designs", false, "on"], ["list-comments", false, "on"], ["comment-on-design", true, "on"],
  ]);
  const connected = await connect(owner, "nora");
  assert.equal(connected.status, 200);
  assert.equal(connected.body.unverified_account, true);
  const theirs = await agentOf(owner);
  chat.write("DA_SHARED", "luis", "Viejo", Date.now() - 31 * DAY);
  chat.write("DA_SHARED", "nora", "¿Más grande el título?", Date.now() - DAY);
  chat.write("DA_PRIVATE", "marta", "Solo mío");
  const shared = await read(mine, TITLE);
  assert.equal(shared.body.status, "complete");
  assert.deepEqual(texts(shared), [[TITLE, "Nora Vidal", "¿Más grande el título?"]]);
  assert.doesNotMatch(JSON.stringify(shared.body), /DA_SHARED|COMMENT_|canva\.com\b|Viejo/);
  assert.deepEqual(texts(await read(mine, "Boceto privado")), [["Boceto privado", "Marta Roble", "Solo mío"]]);
  assert.deepEqual((await read(theirs, "Boceto privado")).body, (await read(theirs, "Nada")).body);
  assert.equal((await prepare(theirs, "Boceto privado", "Hola")).body.reason, "no_match");
  assert.equal((await prepare(mine, TITLE, "Lo cambio mañana")).status, 200);
  const [one] = await list();
  assert.deepEqual(one.parts[0].message, { program: "Canva", place: "Diseño", where: TITLE, account: null, everybody: [] });
  assert.equal((await list(owner)).length, 0);
  assert.notEqual((await approve(one, "Otro texto", {}, owner)).status, 200);
  assert.equal(chat.threads.length, 3);
  assert.equal((await approve(one)).status, 200);
  assert.deepEqual((await ended(one.id)).outcome, ["done"]);
  await approve(one);
  assert.equal(chat.threads.length, 4);
  assert.deepEqual(texts(await read(theirs, TITLE)).at(-1), [TITLE, "Marta Roble", "Lo cambio mañana"]);
  await member.api("/api/canva/_key/me", "DELETE");
  assert.equal((await read(mine, TITLE)).body.status, "not_connected");
  assert.equal((await read(theirs, TITLE)).body.status, "complete");
  assert.deepEqual(new Set(went), new Set([CANVA.MCP, "https://api.canva.com/auth/v1/oauth/token"]));
});

test("what a draft accepts, refused scopes, the secret in the body and one-use renewal", async (t) => {
  const { chat, owner, begin, connect, mine, read, lines } = await talking(t, start);
  const enter = async (person) => chat.agree((await begin(owner)).answer.body.go, person).searchParams;
  chat.audience = "maker";
  assert.equal((await enter("nora")).get("error"), "access_denied");
  chat.audience = "team";
  assert.ok((await enter("nora")).has("code"));
  assert.equal((await enter("luis")).get("error"), "access_denied");
  chat.audience = "none";
  assert.equal((await enter("marta")).get("error"), "access_denied");
  chat.audience = "all";
  chat.scopes.push("profile:read");
  assert.equal((await enter("nora")).get("error"), "invalid_scope");
  chat.scopes.pop();
  chat.basicOnly = true;
  assert.equal((await connect(owner, "nora")).status, 422);
  assert.ok(lines.some((line) => line.includes('"failed":"keys"') && line.includes("invalid_client")));
  chat.basicOnly = false;
  const [old] = chat.grants.values();
  old.until = 0;
  assert.equal((await read(mine, TITLE)).body.status, "complete");
  assert.equal(chat.grants.size, 1);
  assert.ok([...chat.grants.values()].every((one) => one.refresh !== old.refresh));
  chat.grants.clear();
  assert.equal((await read(mine, TITLE)).body.status, "reconnect");
  assert.throws(() => chat.create("http://portal.example/canva/_key/return"), /HTTPS/);
  chat.httpsOnly = false;
  assert.doesNotThrow(() => chat.create("http://portal.example/canva/_key/return"));
});

test("the published search example and the Inspector picture disagree, and the argument may change", async (t) => {
  const { chat, mine, read, actions, accept, prepare, lines } = await talking(t, start);
  chat.inspector = true;
  assert.equal((await read(mine, TITLE)).body.status, "unreachable");
  assert.equal((await prepare(mine, TITLE, "Texto privado")).body.reason, "unreachable");
  assert.ok(lines.some((line) => line.includes('"not_understood":"search-designs"') && line.includes('"items"')));
  chat.inspector = false;
  chat.argument = "keywords";
  assert.equal((await read(mine, TITLE)).body.status, "action_closed");
  const [search] = await actions();
  assert.equal(search.state, "changed");
  assert.ok(search.now.asks.some((ask) => ask.name === "keywords"));
  await accept(search.name);
  assert.equal((await read(mine, TITLE)).body.status, "unreachable");
  assert.ok(lines.some((line) => line.includes('"failed":"search-designs"') && line.includes("-32602")));
  assert.doesNotMatch(lines.join(" "), /Brizal|DA_SHARED|privado/);
});

test("an older first page can hide the newest comment, even though a short page reads in either order", async (t) => {
  const { chat, mine, read } = await talking(t, start), now = Date.now();
  chat.write("DA_SHARED", "marta", "Hoy", now);
  chat.write("DA_SHARED", "nora", "Ayer", now - DAY);
  for (const order of [true, false]) {
    chat.oldestFirst = order;
    assert.deepEqual(texts(await read(mine, TITLE)).map((row) => row[2]), ["Ayer", "Hoy"]);
  }
  for (let n = 0; n < 100; n++) chat.write("DA_SHARED", "luis", "Anterior", now - 40 * DAY + n * 1000);
  const newest = await read(mine, TITLE);
  assert.deepEqual([newest.body.status, texts(newest).length], ["complete", 2]);
  chat.oldestFirst = true;
  const oldest = await read(mine, TITLE);
  assert.deepEqual([oldest.body.status, texts(oldest)], ["incomplete", []]);
  chat.oldestFirst = false;
  for (let n = 0; n < 100; n++) chat.write("DA_SHARED", "luis", "Reciente");
  const many = await read(mine, TITLE);
  assert.deepEqual([many.body.status, many.body.items.length], ["incomplete", 40]);
});

test("a second title, a renamed design and a lost receipt never cause a second comment", async (t) => {
  const { chat, mine, read, prepare, list, approve, ended, lines } = await talking(t, start);
  chat.designs.push({ id: "DA_OTHER", title: TITLE.toUpperCase(), who: ["marta"] });
  assert.equal((await read(mine, TITLE)).body.status, "several");
  assert.equal((await prepare(mine, TITLE, "Hola")).body.reason, "several");
  chat.designs.pop();
  async function send(text, change) {
    assert.equal((await prepare(mine, TITLE, text)).status, 200);
    const one = (await list()).find(({ state }) => state === "prepared");
    change();
    await approve(one);
    const part = await ended(one.id);
    await approve(one);
    return [part.outcome[0], part.reason, chat.threads.filter((thread) => thread.thread_type.content.plaintext === text).length];
  }
  assert.deepEqual(await send("Se movió", () => { chat.designs[0].title = "Otra cosa"; }), ["none", "changed", 0]);
  chat.designs[0].title = TITLE;
  for (const receipt of ["cut", "comment_id"]) {
    chat.mentions = receipt === "cut";
    assert.deepEqual(await send("Hola @nora " + receipt, () => { chat.receipt = receipt; }), ["unknown", "interrupted", 1]);
    assert.equal(Boolean(chat.threads.at(-1).thread_type.mentions.nora), chat.mentions);
  }
  assert.ok(lines.some((line) => line.includes('"not_confirmed":"comment-on-design"')));
  assert.doesNotMatch(lines.join(" "), /Brizal|Hola|nora/);
});
