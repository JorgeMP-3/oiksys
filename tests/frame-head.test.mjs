import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { createBffServer } from "../src/server.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));

async function fixture(t, { newFrame, frameDefault = false, broken = false, pending = false }) {
  const dist = await tempDir(t, "frame-head-");
  for (const brand of ["oiksys", "nexo"]) {
    await mkdir(join(dist, brand, "next/entrada"), { recursive: true });
    await writeFile(join(dist, brand, "next/entrada/index.html"), `entry ${brand}`);
  }
  const fail = () => { throw new Error("unexpected dependency access"); };
  const db = { tx: pending ? () => new Promise(() => {}) : broken ? async () => fail() : async fn => fn({ query: async () => [{ mode: "0" }] }), query: fail, run: fail };
  const server = createBffServer({ dist, key: Buffer.alloc(32), secret: "s".repeat(48), matrix, ownerIds: ["00000000-0000-4000-8000-000000000001"], workspace: "demo", newFrame, frameDefault },
    { db, fetchImpl: broken ? fail : async () => Response.json({ nombre: "OikSys" }) });
  if (broken) server.sessionStore.get = fail;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); }));
  return (path, options = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, { redirect: "manual", ...options });
}

test("frame GET and other HEAD retain the base responses", async t => {
  for (const [options, status, body] of [[{}, 404, "No encontrado"], [{ newFrame: true }, 200, "entry oiksys"], [{ newFrame: true, frameDefault: true }, 200, "entry oiksys"]]) {
    const request = await fixture(t, options);
    const get = await request("/next/");
    assert.equal(get.status, status);
    assert.deepEqual(Buffer.from(await get.arrayBuffer()), Buffer.from(body));
    if (status === 200) {
      assert.equal(get.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(get.headers.get("content-length"), String(Buffer.byteLength(body)));
    }
    const other = await request("/next/unknown/", { method: "HEAD" });
    assert.equal(other.status, 404);
    assert.equal(await other.text(), "");
  }
});

test("frame HEAD does not wait for pending membership", async t => {
  const request = await fixture(t, { newFrame: true, broken: true, pending: true });
  const response = await request("/next/", { method: "HEAD", signal: AbortSignal.timeout(1000) });
  assert.equal(response.status, 200);
});

test("frame HEAD is independent of membership, session and brand", async t => {
  for (const [options, status] of [[{}, 404], [{ frameDefault: true }, 404], [{ newFrame: true }, 200], [{ newFrame: true, frameDefault: true }, 200]]) {
    const request = await fixture(t, { ...options, broken: true });
    for (const path of ["/next/", "/next/?probe=1"]) {
      const response = await request(path, { method: "HEAD", headers: { cookie: `__Host-nexo=${"a".repeat(43)}` } });
      assert.equal(response.status, status);
      assert.equal(response.headers.get("content-type"), "text/html; charset=utf-8");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("content-length"), null);
      for (const header of ["content-security-policy", "reporting-endpoints", "x-content-type-options", "referrer-policy"]) assert.ok(response.headers.has(header), header);
      assert.equal(await response.text(), "");
    }
  }
});
