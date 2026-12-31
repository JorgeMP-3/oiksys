// What the installer loads before every application and way out (deploy/server/ending.mjs): told to end, each one finishes and ends.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";
import { Agent, createServer, request } from "node:http";
import { connect } from "node:net";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { setTimeout as wait } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { tempDir } from "../test-support/tmp.mjs";

const LOADED = fileURLToPath(new URL("../deploy/server/diagnose.mjs", import.meta.url));

const PICTURE = 6_000_000;
/** Like Tareas: it writes outside, reads there again, notes it in a database of its own and only then answers. */
const PROGRAM = `
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
const [,, file, outside, holds] = process.argv, db = new DatabaseSync(file);
db.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS kept (id TEXT PRIMARY KEY)");
setInterval(() => {}, 3600_000)[holds === "holds" ? "ref" : "unref"]();
if (holds === "slow start") await new Promise(done => setTimeout(done, 700));
const server = createServer(async (req, res) => {
  const id = req.url.slice(1);
  try {
    if (id) for (const step of ["write", "read"]) await (await fetch(outside + step + "/" + id)).text();
    if (id) db.prepare("INSERT INTO kept VALUES (?)").run(id);
    res.end(id.startsWith("picture") ? Buffer.alloc(${PICTURE}, "p") : "kept");
  } catch { res.writeHead(502).end(); }
}).listen(0, "127.0.0.1", () => process.send(server.address().port));
process.send("started");
`;

async function program(t, { holds = "", delay = 60 } = {}) {
  const dir = await tempDir(t, "ending-"), file = join(dir, "kept.db"), seen = { write: new Set(), read: new Set() };
  await writeFile(join(dir, "index.mjs"), PROGRAM);
  const outside = createServer(async (req, res) => { const [, step, id] = req.url.split("/"); seen[step].add(id); await wait(delay); res.end("done"); }).listen(0, "127.0.0.1");
  await once(outside, "listening");
  t.after(() => { outside.closeAllConnections(); outside.close(); });
  const child = spawn(process.execPath, ["--import", LOADED, join(dir, "index.mjs"), file, `http://127.0.0.1:${outside.address().port}/`, holds],
    { stdio: ["ignore", "ignore", "inherit", "pipe", "ipc"] });
  t.after(() => child.kill("SIGKILL"));
  const messages = []; let port;
  child.on("message", (said) => { if (typeof said === "number") port = said; messages.push(said); });
  while (!messages.length || (holds !== "slow start" && !port)) await wait(5);
  // The channel of this test would hold it too.
  if (port) child.disconnect();
  const agent = new Agent({ keepAlive: true });
  t.after(() => agent.destroy());
  const ask = (path) => { const sent = request({ host: "127.0.0.1", port, path: "/" + path, agent });
    return Object.assign(new Promise((done) => sent.on("response", (res) => { res.resume(); res.on("end", () => done(res.statusCode)); }).on("error", ({ code }) => done(code)).end()), { sent }); };
  const kept = () => { const db = new DatabaseSync(file); try { assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok"); return new Set(db.prepare("SELECT id FROM kept").all().map(({ id }) => id)); } finally { db.close(); } };
  const end = async () => { const at = performance.now(), over = once(child, "exit"); child.kill("SIGTERM"); const [code, signal] = await over; return { code, signal, took: performance.now() - at }; };
  return { child, port, ask, kept, end, seen };
}

test("with nothing left to do it ends at once, with connections kept open on both sides", async (t) => {
  const { ask, end, kept } = await program(t);
  assert.equal(await ask("one"), 200);
  const { code, took } = await end();
  assert.equal(code, 0);
  assert.ok(took < 2000, `${took} ms`);
  assert.deepEqual([...kept()], ["one"]);
});

test("the order comes in the middle of sixty changes: what was answered as kept is kept, and what had gone outside is noted here", async (t) => {
  const { ask, end, kept, seen } = await program(t), answers = new Map();
  let going = true, n = 0;
  const people = Array.from({ length: 12 }, async () => { while (going && n < 60) { const id = "change-" + n++; answers.set(id, await ask(id)); } });
  while (seen.read.size < 15) await wait(2);
  const { code } = await end();
  going = false;
  await Promise.all(people);
  assert.equal(code, 0);
  const said = [...answers].filter(([, status]) => status === 200).map(([id]) => id), there = kept();
  assert.ok(said.length >= 12 && said.length < 60, `${said.length} of ${answers.size}`);
  assert.deepEqual(said.filter((id) => !there.has(id)), []);
  assert.deepEqual([...seen.write].filter((id) => !there.has(id)), [], "a change that is outside and not here");
  assert.deepEqual([...answers.values()].filter((status) => ![200, "ECONNREFUSED", "ECONNRESET"].includes(status)), []);
});

test("whoever asked has gone, and the change is finished all the same", async (t) => {
  const { ask, end, kept, seen } = await program(t, { delay: 300 }), gone = ask("gone");
  while (!seen.write.has("gone")) await wait(2);
  gone.sent.destroy();
  assert.equal((await end()).code, 0);
  assert.ok(seen.read.has("gone") && kept().has("gone"));
});

for (const connection of ["keep-alive", "close"]) test(`somebody slow gets the whole answer that was leaving, with «Connection: ${connection}»`, async (t) => {
  const { port, end, kept } = await program(t), socket = connect(port, "127.0.0.1");
  t.after(() => socket.destroy());
  let got = 0, head = 0;
  socket.on("data", (chunk) => { if (!head) got -= head = chunk.indexOf("\r\n\r\n") + 4; got += chunk.length; });
  socket.write(`GET /picture HTTP/1.1\r\nHost: a\r\nConnection: ${connection}\r\n\r\n`);
  await once(socket, "data");
  // Nobody takes the rest for a while: some of it is still in the program, and some in the system.
  socket.pause();
  const over = end(), closed = once(socket, "close");
  assert.equal(await Promise.race([over.then(() => "ended"), wait(800, "goes on")]), "goes on");
  assert.ok(got < PICTURE / 2, `${got} bytes were enough for all of it to have left`);
  socket.resume();
  await closed;
  assert.equal(got, PICTURE);
  const { code, took } = await over;
  assert.equal(code, 0);
  assert.ok(took < 5000, `${took} ms`);
  assert.ok(kept().has("picture"));
});

test("told before it listens, it ends too", async (t) => {
  const { end } = await program(t, { holds: "slow start" });
  const { code, took } = await end();
  assert.ok(took < 5000, `${took} ms`);
  assert.equal(code, 0);
});

test("one that something holds is not cut: it is left for Docker, as before", async (t) => {
  const { child, ask, end } = await program(t, { holds: "holds" });
  assert.equal(await ask("one"), 200);
  const over = end();
  assert.equal(await Promise.race([over.then(() => "ended"), wait(800, "goes on")]), "goes on");
  assert.equal(await ask("two"), "ECONNREFUSED");
  child.kill("SIGKILL");
  assert.equal((await over).signal, "SIGKILL");
});

test("every container that runs a program of an application loads it", async () => {
  const services = await readFile(new URL("../deploy/server/application.yaml", import.meta.url), "utf8"), image = await readFile(new URL("../deploy/server/Dockerfile", import.meta.url), "utf8");
  assert.equal(services.match(/exec node /g).length, services.match(/exec node --import \/app\/deploy\/server\/diagnose\.mjs /g).length);
  assert.match(image, /^COPY .*deploy\/server\/ending\.mjs .*deploy\/server\/$/m);
});
