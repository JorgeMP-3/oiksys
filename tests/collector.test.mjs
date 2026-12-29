import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { lstat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { spawn } from "node:child_process";
import { tempDir } from "../test-support/tmp.mjs";
import { listen } from "../deploy/herramientas/socket.mjs";
import { gitApi } from "../deploy/herramientas/git-api.mjs";
import { LIMITS, repositories } from "../deploy/herramientas/repositories.mjs";

const address = "https://github.com/workshop", key = randomBytes(32).toString("base64url");
const source = (fetchImpl, limits) => repositories({ address, key, fetchImpl, limits: { ...LIMITS, ...limits } });

test("the reply size, number of requests and total bytes are bounded without trusting headers or tree sizes", async () => {
  let stopped = false;
  const long = () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(Buffer.alloc(10)); },
    cancel() { stopped = true; },
  }), { headers: { "content-length": "1" } });
  await assert.rejects(source(long, { json: 30 }).list(), /unreachable/);
  assert.ok(stopped);
  const page = () => Response.json(Array.from({ length: 100 }, (_, id) => ({ id, name: "test" })));
  await assert.rejects(source(page, { requests: 2 }).list(), /failed/);
  await assert.rejects(source(page, { bytes: 3000 }).list(), /failed/);
  await assert.rejects(source(page, { duration: 0 }).list(), /failed/);
  const sha = "a".repeat(40);
  const files = source(url => {
    if (url.includes("/git/commits/")) return Response.json({ sha, message: "", parents: [] });
    if (url.includes("/git/trees/")) return Response.json({ truncated: false, tree: [{ type: "blob", mode: "100644", sha, path: "x", size: 2 }] });
    return long();
  });
  await assert.rejects(files.files({ id: 1, name: "test" }, sha), /too_big/);
  await assert.rejects(source(() => Response.json([{ id: 1, name: key }])).list(), /failed/);
  const deep = source(url => url.includes("/git/commits/") ? Response.json({ sha, message: "", parents: [] })
    : Response.json({ truncated: false, tree: [{ type: "blob", mode: "100644", sha, path: "dist/one/two/file.png", size: 2 }] }), { files: 3 });
  await assert.rejects(deep.files({ id: 1, name: "test" }, sha), /too_big/);
});

test("only the chosen API receives GET, with no second destination on a redirect", async t => {
  const dir = await tempDir(t, "api-"), socket = join(dir, "api.sock");
  let reads = 0;
  const host = createServer((req, res) => {
    reads++;
    assert.equal(req.method, "GET");
    assert.ok(req.headers.authorization === "Bearer " + key);
    res.writeHead(302, { location: "http://localhost/again", connection: "close" }).end();
  });
  await listen(host, socket);
  t.after(() => host.close());
  const request = gitApi(socket, true);
  await assert.rejects(repositories({ address: "http://localhost/workshop", key, fetchImpl: request }).list(), /unreachable/);
  await assert.rejects(request("http://elsewhere.test", {}), /invalid_origin/);
  await assert.rejects(gitApi(socket, false)("https://github.com", {}), /invalid_origin/);
  assert.equal(reads, 1);
});

test("a private socket survives a killed listener without taking a live socket or a regular file", async t => {
  const dir = await tempDir(t, "socket-"), socket = join(dir, "collector.sock");
  const child = spawn(process.execPath, ["-e", 'require("net").createServer().listen(process.argv[1], () => console.log("ready"))', socket]);
  await once(child.stdout, "data");
  child.kill("SIGKILL");
  await once(child, "exit");
  const server = await listen(createServer(), socket);
  t.after(() => server.close());
  assert.equal((await lstat(socket)).mode & 0o777, 0o600);
  await assert.rejects(listen(createServer(), socket), /already_listening/);
  const file = join(dir, "ordinary");
  await writeFile(file, "");
  await assert.rejects(listen(createServer(), file), /invalid_socket/);
  assert.ok((await lstat(file)).isFile());
});
