import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { tempDir } from "../test-support/tmp.mjs";
import { browsers } from "../test-support/work-browser.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs");
const { WorkNotices } = await import("../src/work-notices.mjs");

const [ASKER, READER, OTHER, GUEST] = Array.from({ length: 4 }, () => randomUUID());
const names = { [ASKER]: "Luis Sol", [READER]: "Marta Lago", [OTHER]: "Pedro Costa", [GUEST]: "Nora Sol" };
const MAIL = "/api/bff/v1/work-notices", ALL = "/api/bff/v1/requests", BOTH = ["clientes.leer", "context.leer", "context.editar", "context.confirmar"];
const address = id => names[id].split(" ")[0].toLowerCase() + "@workshop.test";
const expected = id => ["notice", { subject: "s-" + id, email: address(id) }];

async function agency(t, dist) {
  const calls = [], gateway = { notices: true, async send(...args) { calls.push(args); return { retry: false }; } };
  const f = await company(t, { names, guests: [GUEST], roles: { [READER]: "carpentry", [OTHER]: "carpentry" }, accountsGateway: gateway, dist });
  const { db, clock, as, server: { notices } } = f;
  const verify = person => db.run(`UPDATE oiksys_identities SET email=$2,email_verified_at=$3,last_seen=$3 WHERE user_id=$1`, [person, address(person), clock.now]);
  for (const id of [ASKER, READER, GUEST]) await verify(id);
  const client = await f.client("Café del Sol"), other = await f.client("Taller Verde");
  for (const who of [ASKER, READER, OTHER]) await f.give(who, client, ...BOTH);
  const ask = async () => {
    const id = randomUUID();
    const result = await as(ASKER, "PUT", ALL + "/" + id, { client_id: client, area: "carpentry", question: "¿Sale el jueves?", about: null });
    assert.equal(result.status, 200);
    return id;
  };
  const later = minutes => { clock.now += minutes * 60_000; };
  const drain = async (minutes = 0) => { later(minutes); await notices.drain(); };
  const where = async user => (await fetch(f.base + "/pendiente/", { redirect: "manual",
    headers: user ? { cookie: "__Host-nexo=" + (await f.session(user)).cookie } : {} })).headers.get("location");
  const restart = () => new WorkNotices(notices);
  return { ...f, verify, client, other, ask, later, drain, where, restart, calls, gateway };
}

test("ten minutes, one letter across a restart and two workers, no words or identifiers in the link", async t => {
  const f = await agency(t), first = await f.ask();
  await f.drain(9);
  const second = await f.ask();
  await f.as(READER, "GET", ALL);
  assert.deepEqual(f.calls, []);
  f.later(1);
  await Promise.all([f.restart().drain(), f.restart().drain()]);
  assert.deepEqual(f.calls, [expected(READER)]);
  assert.equal(await f.where(), "/?next=%2Fpendiente%2F");
  for (const who of [ASKER, OTHER, GUEST]) assert.equal(await f.where(who), "/next/");
  const target = await f.where(READER);
  assert.ok([first, second].some(id => target === "/next/?abre=requests%3A" + id), target);
  await f.drain(120);
  assert.equal(await f.where(READER), target);
  await f.give(READER, f.other, ...BOTH);
  assert.equal(await f.where(READER), "/next/");
  assert.deepEqual(f.calls, [expected(READER)]);
});

test("opening is personal and tied to the exact turn. Someone asking back and the next reply are new work", async t => {
  const f = await agency(t), id = await f.ask(), path = ALL + "/" + id;
  assert.equal((await f.as(READER, "GET", path)).status, 200);
  f.later(10);
  await f.restart().drain();
  assert.deepEqual(f.calls, []);
  const message = randomUUID();
  assert.equal((await f.as(READER, "PUT", path + "/messages/" + message, { last: null, text: "¿Qué versión?" })).status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(ASKER)]);
  assert.equal((await f.as(ASKER, "PUT", path + "/messages/" + randomUUID(), { last: message, text: "La segunda." })).status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(ASKER), expected(READER)]);
});

test("the agent's unsent question, reading and own draft never trigger or suppress mail on the person's behalf", async t => {
  const f = await agency(t);
  for (const id of [ASKER, READER]) await f.db.run(`INSERT INTO permisos_persona VALUES ($1,'mcp','editar','"*"', $2,0)`, [id, ASKER]);
  const agent = (who, action, fields) => f.agent(who, undefined, { path: "/internal/requests/v1/" + action, client_id: undefined, ...fields });
  const prepared = await agent(ASKER, "ask", { client_id: f.client, area: "carpentry", question: "¿Sale el viernes?", about: null, another: false });
  assert.equal(prepared.status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, []);
  const id = await f.ask();
  assert.equal((await agent(READER, "read", { id })).status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(READER)]);
  assert.equal((await agent(READER, "draft", { id, draft_id: null, title: "Fecha", text: "Sí." })).status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(READER)]);
});

test("an answer waits for the other approver, never for the author. A closed question needs no letter", async t => {
  const f = await agency(t);
  await f.verify(OTHER);
  const draft = async () => {
    const path = ALL + "/" + await f.ask();
    await f.as(READER, "GET", path);
    const { body: { request } } = await f.as(OTHER, "PUT", path + "/draft", { draft_id: null, title: "Fecha", text: "Sí." });
    return { path, request };
  };
  const { path, request } = await draft();
  assert.equal((await f.as(OTHER, "POST", path + "/approve", { draft_id: request.draft.id, known: request.review.known, choice: "new", text_id: null })).status, 200);
  await f.drain(11);
  assert.deepEqual(f.calls, []);
  await draft();
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(READER)]);
});

test("losing the client, the area, team membership, sign-in or verification cancels a waiting letter", async t => {
  const f = await agency(t);
  await f.ask();
  await f.drain(9);
  await f.give(READER, f.other, ...BOTH);
  await f.drain(1);
  await f.give(READER, f.client, ...BOTH);
  for (const change of ["INSERT INTO role_access VALUES ('carpentry','home','none',$1,0)", "UPDATE role_assignments SET role='admin' WHERE user_id=$1",
    "UPDATE local_membership SET member_type='client' WHERE user_id=$1", "UPDATE oiksys_users SET status='disabled' WHERE id=$1",
    "UPDATE oiksys_identities SET last_seen=NULL WHERE user_id=$1", "UPDATE oiksys_identities SET email=NULL,email_verified_at=NULL WHERE user_id=$1"]) {
    await f.db.tx(async tx => {
      await tx.run(change, [READER]);
      const work = await f.restart().waiting(tx, READER, f.clock.now);
      assert.equal(work?.pending.length ?? 0, 0, change);
      throw new Error("restore");
    }).catch(error => { if (error.message !== "restore") throw error; });
  }
  assert.deepEqual(f.calls, []);
});

test("only the holder changes the preference, turning it back on does not send the backlog", async t => {
  const f = await agency(t), off = { enabled: false };
  assert.deepEqual((await f.as(READER, "GET", MAIL)).body, { enabled: true });
  assert.equal((await f.as(GUEST, "PUT", MAIL, off)).status, 403);
  assert.equal((await f.as(READER, "PUT", MAIL, { ...off, person: ASKER })).status, 400);
  assert.equal((await f.as(READER, "PUT", MAIL, off, { origin: "https://other.example" })).status, 403);
  assert.equal((await f.as(READER, "PUT", MAIL, off, { "x-csrf-token": "" })).status, 403);
  await f.ask();
  await f.drain(9);
  assert.deepEqual((await f.as(READER, "PUT", MAIL, off)).body, off);
  assert.deepEqual((await f.as(ASKER, "GET", MAIL)).body, { enabled: true });
  await f.drain(2);
  assert.equal((await f.as(READER, "PUT", MAIL, { enabled: true })).status, 200);
  await f.drain(10);
  assert.deepEqual(f.calls, []);
  await f.ask();
  await f.drain(10);
  assert.deepEqual(f.calls, [expected(READER)]);
});

test("a slow relay holds no locks. A refusal retries for a while, an uncertain result never does", async t => {
  const f = await agency(t), started = Promise.withResolvers(), stopped = Promise.withResolvers();
  await f.ask();
  f.gateway.send = async () => { started.resolve(); return stopped.promise; };
  const running = f.drain(10);
  await Promise.race([started.promise, running.then(() => assert.fail("not attempted"))]);
  await f.give(READER, f.other, ...BOTH);
  stopped.resolve({ retry: true });
  await running;
  f.gateway.send = async () => { f.calls.push("failed"); return { retry: true }; };
  await f.drain(3);
  assert.deepEqual(f.calls, []);
  await f.give(READER, f.client, ...BOTH);
  for (const time of [0, 4, 1, 15, 20]) await f.drain(time);
  assert.equal(f.calls.length, 3);
  for (let i = 0; i < 40; i++) await f.ask();
  f.later(24 * 60);
  await f.restart().drain();
  assert.equal(f.calls.length, 3);
  await f.ask();
  f.gateway.send = async () => { f.calls.push("lost"); throw Error(); };
  await f.drain(10);
  await f.restart().drain();
  assert.deepEqual(f.calls, ["failed", "failed", "failed", "lost"]);
});

const chrome = browsers().find(one => one.name === "chromium, computer");
test("the mail opens the question and the choice in Mi perfil survives a reload, by keyboard and on a phone",
  { skip: !chrome.launch && "Chromium is not installed", timeout: 90_000 }, async t => {
    const dist = await tempDir(t, "notices-"), { build } = await import("../src/build.mjs");
    const { demoTransport, listenDemo, respond } = await import("../deploy/demo.mjs");
    await build(dist);
    const f = await agency(t, dist), browser = await chrome.launch();
    t.after(() => browser.close());
    const page = await browser.newPage(chrome.context);
    page.setDefaultTimeout(10_000);
    const { enter, forward } = demoTransport("notice", async () => (await f.session(READER)).cookie);
    const demo = await listenDemo(async (req, res) => {
      const url = new URL(req.url, "http://localhost");
      if (await enter(req, res, url, { signIn: true, plane: false }, {})) return;
      const { upstream, headers } = await forward(req, f.base);
      return respond(req, res, url, upstream, headers);
    }, 0, "127.0.0.1", []);
    t.after(demo.close);
    await f.ask();
    await f.drain(10);
    await page.goto(demo.address + "/pendiente/");
    assert.ok(new URL(page.url()).searchParams.get("abre")?.startsWith("requests:"), new URL(page.url()).pathname);
    await page.locator(".ok-panel.is-request").getByRole("heading", { name: "¿Sale el jueves?" }).waitFor();
    await page.goto(demo.address + "/next/perfil/");
    const group = page.getByRole("group", { name: "Avisos por correo" });
    const chosen = name => group.getByRole("button", { name, pressed: true }).waitFor();
    await chosen("Sí");
    for (const [width, height] of [[3440, 1409], [1440, 900], [1280, 720], [390, 844]]) {
      await page.setViewportSize({ width, height });
      for (const mode of ["dark", "light"]) {
        await page.evaluate(mode => globalThis.oiksysTheme.set({ mode }), mode);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        if (process.env.OIKSYS_SHOTS) await page.screenshot({ path: process.env.OIKSYS_SHOTS + "/notices-" + width + "-" + mode + ".png" });
      }
      if (width === 1440) {
        await group.getByRole("button", { name: "No" }).press("Enter");
        await chosen("No");
        await page.reload();
        await chosen("No");
      }
    }
    await group.getByRole("button", { name: "Sí" }).click();
    await chosen("Sí");
    assert.deepEqual((await f.as(READER, "GET", MAIL)).body, { enabled: true });
  });
