import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ANA, BEA, toolManifest, publishTool, bff } from "../test-support/tools.mjs";

const hash = body => `"${createHash("sha256").update(body).digest("hex")}"`;
const conditional = etag => ({ headers: { "if-none-match": etag } });

async function checked200(response) {
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.ok(response.headers.get("server-timing"));
  const body = await response.text(), etag = response.headers.get("etag");
  assert.equal(etag, hash(body));
  return { body, etag };
}

async function checked304(response, etag) {
  assert.equal(response.status, 304);
  assert.equal(await response.text(), "");
  assert.equal(response.headers.get("etag"), etag);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.ok(response.headers.get("server-timing"));
}

test("menu ETags follow each person's current permissions", async t => {
  const allowed = new Set([`${ANA}:resumen`, `${BEA}:otra`]);
  let unavailable = false;
  const { toolsRoot, signIn, request } = await bff(t, { permission: async (id, name) => {
    if (unavailable) throw new Error("unavailable");
    return allowed.has(`${id}:${name}`);
  } });
  await publishTool(toolsRoot, toolManifest("resumen"));
  await publishTool(toolsRoot, toolManifest("otra"));
  const ana = await signIn(ANA), bea = await signIn(BEA), path = "/api/herramientas/v1";
  const first = await checked200(await request(path, ana));
  assert.deepEqual(JSON.parse(first.body).herramientas.map(tool => tool.nombre), ["resumen"]);
  await checked200(await request(path, ana, conditional('"different,*,validator"')));
  await checked304(await request(path, ana, conditional(first.etag)), first.etag);
  await checked304(await request(path, ana, conditional(`"other,tag", ${first.etag}, "another"`)), first.etag);
  await checked304(await request(path, ana, conditional(`W/${first.etag}`)), first.etag);
  await checked304(await request(path, ana, conditional(" * ")), first.etag);
  for (const malformed of [`${first.etag}, broken`, `${first.etag},`, `*, ${first.etag}`, `"unterminated`]) {
    await checked200(await request(path, ana, conditional(malformed)));
  }
  const other = await checked200(await request(path, bea, conditional(first.etag)));
  assert.deepEqual(JSON.parse(other.body).herramientas.map(tool => tool.nombre), ["otra"]);
  assert.notEqual(other.etag, first.etag);
  allowed.delete(`${ANA}:resumen`);
  const changed = await checked200(await request(path, ana, conditional(first.etag)));
  assert.deepEqual(JSON.parse(changed.body).herramientas, []);
  assert.notEqual(changed.etag, first.etag);
  const anonymous = await request(path, null, conditional("*"));
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get("etag"), null);
  unavailable = true;
  const error = await request(path, ana, conditional("*"));
  assert.equal(error.status, 503);
  assert.equal(error.headers.get("etag"), null);
});

test("roles ETags follow the served file after authentication", async t => {
  const { dist, signIn, request } = await bff(t), file = join(dist, "roles.json");
  await writeFile(file, '{"roles":["one"]}');
  const ana = await signIn(ANA), path = "/roles.json";
  const first = await checked200(await request(path, ana));
  await checked304(await request(path, ana, conditional(`"other", ${first.etag}`)), first.etag);
  await writeFile(file, '{"roles":["two"]}');
  const changed = await checked200(await request(path, ana, conditional(first.etag)));
  assert.notEqual(changed.etag, first.etag);
  const anonymous = await request(path, null, conditional("*"));
  assert.equal(anonymous.status, 401);
  assert.equal(anonymous.headers.get("etag"), null);
  const invalidRange = await request(path, ana, { headers: { range: "bytes=999-" } });
  assert.equal(invalidRange.status, 416);
  assert.equal(invalidRange.headers.get("etag"), null);
});
