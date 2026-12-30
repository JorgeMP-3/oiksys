import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { lstat, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import test from "node:test";
import { spawn } from "node:child_process";
import { tempDir } from "../test-support/tmp.mjs";
import { pageDigest } from "../deploy/herramientas/page-digest.mjs";
import { rebuild } from "../deploy/herramientas/rebuild.mjs";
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

test("only kit inputs reach the build and every served path and byte counts", async t => {
  const work = await tempDir(t, "build-"), socket = join(work, "server.sock");
  const files = new Map([["index.html", Buffer.from("source")], ["other", Buffer.from("private")],
    ["dist/index.html", Buffer.from("page")], ["dist/icon.png", Buffer.from([255, 0, 1])]]);
  await mkdir(join(work, "dist"));
  for (const [file, bytes] of files) await writeFile(join(work, file), bytes);
  let reply = pageDigest(new Map([["icon.png", files.get("dist/icon.png")], ["index.html", files.get("dist/index.html")]]));
  const service = createServer(async (req, res) => {
    assert.equal(req.method, "POST");
    assert.equal(req.url, "/build");
    assert.equal(req.headers.authorization, undefined);
    let input = "";
    for await (const part of req) input += part;
    assert.deepEqual(JSON.parse(input), ["index.html", Buffer.from("source").toString("base64")]);
    res.end(reply);
  });
  // A new job can arrive while Docker is bringing back the listener of the previous one.
  const next = rebuild(work, files, socket);
  await listen(service, socket);
  t.after(() => service.close());
  await next;
  files.set("dist/icon.png", Buffer.from([255, 0, 2]));
  await assert.rejects(rebuild(work, files, socket), { refused: "build_mismatch" });
  files.delete("dist/icon.png");
  files.set("dist/other.png", Buffer.from([255, 0, 1]));
  await assert.rejects(rebuild(work, files, socket), { refused: "build_mismatch" });
  reply = "failed";
  await assert.rejects(rebuild(work, files, socket), { refused: "build_failed" });
  reply = "diagnostic that must never be shown";
  await assert.rejects(rebuild(work, files, socket), { message: "invalid_reply" });
  await assert.rejects(rebuild(work, new Map(), socket), { refused: "build_failed" });
});
