// The untrusted side of the company reader. Never put the generated word in an assertion message.
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync, unlinkSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { PNG } from "pngjs";
import { companyReader } from "../deploy/server/way-out/company.mjs";
import { openKeep } from "../deploy/server/way-out/keep.mjs";
import { repeated } from "../deploy/server/way-out/way-out.mjs";
import { listening } from "../test-support/invented-plane.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const { servidor: { salida } } = JSON.parse(readFileSync("deploy/adverts/oiksys-modulo.json"));
const client = "cl_" + "a".repeat(26), other = "cl_" + "b".repeat(26), actor = randomUUID(), application = "adverts";
const png = PNG.sync.write({ width: 1, height: 1, data: Buffer.from([217, 96, 82, 255]) });

test("only fixed Graph reads, an active account and a real bounded PNG can be published", async t => {
  const key = randomBytes(32).toString("base64url"), credential = randomBytes(32).toString("base64url");
  let mode = "", clock = new Date(2026, 11, 29, 1).getTime(), crossed = false, delivered = 0, calls = 0;
  const elsewhere = await listening(t, createServer((_, res) => { crossed = true; res.end(); }));
  const origin = await listening(t, createServer((req, res) => {
    calls++;
    const url = new URL(req.url, origin), auth = req.headers.authorization;
    const target = "/pictures/" + "a".repeat(32) + ".png";
    const json = (body, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    if (repeated(key)(req.url) || req.method !== "GET") crossed = true;
    if (url.pathname === target) {
      if (auth || req.headers.cookie || req.headers["x-oiksys-identity"]) crossed = true;
      if (mode === "redirect") return res.writeHead(302, { location: elsewhere }).end();
      const contents = { svg: "<svg/>", html: "<html></html>", oversized: Buffer.alloc(1024 * 1024 + 1),
        truncated: png.subarray(0, -4), trailing: Buffer.concat([png, Buffer.from(key)]) };
      return res.writeHead(200, { "content-type": mode === "mime" ? "text/html" : "image/png" }).end(contents[mode] ?? png);
    }
    const route = salida.rutas.findLast(one => one.ruta.replace("{cuenta}", "100") === url.pathname);
    if (!route || auth !== "Bearer " + key) { crossed = true; return json({}, 403); }
    const query = new URLSearchParams(route.query);
    if (query.has("time_range")) query.set("time_range", url.searchParams.get("time_range"));
    if (query.toString() !== url.searchParams.toString()) crossed = true;
    if (mode === "refused") return json({ message: key }, 401);
    if (mode === "expired") return json({ error: { code: 190, message: key } }, 400);
    if (mode === "forward") return res.writeHead(302, { location: elsewhere }).end();
    if (url.pathname === "/act_100") return json({ id: "act_100", account_id: mode === "identity" ? "101" : "100", currency: "EUR" });
    if (url.pathname.endsWith("/ads")) return json({ data: [{ id: "401", account_id: mode === "account" ? "101" : "100",
      adset: { start_time: "2025-01-01" }, campaign: { id: "200", name: mode === "repeat" ? key : "A" },
      creative: { id: "500", title: mode === "encoded" ? Buffer.from(key).toString("base64") : "B",
        image_url: (mode === "host" ? elsewhere : origin) + target + (mode === "query" ? "?more=yes" : "") } }] });
    const { since } = JSON.parse(query.get("time_range"));
    const data = [{ account_id: mode === "other" ? "101" : "100", ad_id: "401",
      date_start: mode === "undated" ? undefined : since, date_stop: since }];
    const paging = { next: elsewhere + "?access_token=" + key, cursors: { after: mode === "missing" ? null : "a&fields=business" } };
    return json(["cursor", "missing"].includes(mode) ? { data, paging } : { data });
  }));
  const destination = await listening(t, createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks).toString();
    if (repeated(key)(body) || body.includes("pictures/") || body.includes("paging") || body.includes("image_url")) crossed = true;
    if (req.url === "/correct" && mode === "interrupted") return res.destroy();
    if (req.url === "/read") {
      delivered++;
      if (mode === "interrupted") return res.destroy();
    }
    res.writeHead(204).end();
  }));
  const folder = await tempDir(t, "company-keys-"), dir = await tempDir(t, "ties-");
  const db = new DatabaseSync(join(dir, "accounts.db"));
  t.after(() => db.close());
  const keep = openKeep({ folder, db, application, address: origin, credential, now: () => clock });
  const reader = companyReader({ keep, application, origin, salida, destination, authorization: "Bearer " + credential,
    repeated, no: (_, code) => { throw Error(code); }, portal: async () => {
      if (mode === "unavailable") throw Error();
      return { schema_version: "oiksys.permisos.v1", app: application,
        clientes: mode === "inactive" ? [] : mode === "malformed" ? [client, null] : [client, other] };
    } });
  const admin = (what, method = "GET", data = {}) => reader.administer(actor, method, what, data, { todos: true, clientes: [client, other] });
  const tie = { client, account: "100", network: "Meta", previous: null };
  await admin("tie", "PUT", tie);
  await assert.rejects(admin("tie", "PUT", tie), /changed/);
  mode = "identity";
  await assert.rejects(admin("me", "PUT", { key }), /key_refused/);
  mode = "";
  await admin("me", "PUT", { key });
  const start = calls;
  clock += 3600_000;
  for (mode of ["unavailable", "malformed"]) {
    await reader.round();
    assert.equal((await admin("me")).night.state, "portal");
    assert.equal(calls, start);
  }
  mode = "";
  await reader.round();
  assert.equal((await admin("me")).night.state, "read", "the backup ended");
  const [whole] = reader.publications();
  for (mode of ["refused", "expired"]) {
    const result = await admin("read", "POST");
    assert.equal(result.manual.state, "key_refused");
    assert.ok(!repeated(key)(JSON.stringify(result)));
    assert.deepEqual(reader.publications(), [whole]);
  }
  for (mode of ["identity", "account", "forward", "host", "redirect", "query", "mime", "html", "svg", "trailing", "truncated",
    "oversized", "repeat", "encoded", "other", "undated", "cursor", "missing"]) {
    const result = await admin("read", "POST");
    assert.equal(result.manual.state, "failed", mode);
    assert.ok(!repeated(key)(JSON.stringify(result)));
    assert.deepEqual(reader.publications(), [whole]);
  }
  assert.equal(delivered, 1);
  mode = "interrupted";
  assert.equal((await admin("read", "POST")).manual.state, "delivery");
  assert.equal(delivered, 2);
  assert.deepEqual(reader.publications(), [whole], "lost acknowledgement cannot select the new snapshot");
  await assert.rejects(admin("tie", "PUT", { ...tie, previous: whole.id, client: other, reason: "correction" }), /correction_failed/);
  assert.deepEqual(reader.publications(), [whole], "a cut while copying leaves the existing assignment complete");
  assert.equal(crossed, false);
  for (const path of [dir, folder]) for (const file of readdirSync(path)) assert.ok(!repeated(key)(readFileSync(join(path, file))));
  clock += 86400_000;
  mode = "forward";
  await reader.round();
  assert.equal((await admin("me")).night.state, "failed");
  clock += 3600_000;
  mode = "";
  await reader.round();
  assert.equal((await admin("me")).night.state, "read");
  assert.notDeepEqual(reader.publications(), [whole]);
  clock += 86400_000;
  mode = "expired";
  await reader.round();
  assert.equal((await admin("me")).night.state, "key_refused");
  const stopped = calls, latest = reader.publications();
  clock += 3600_000;
  await reader.round();
  assert.equal(calls, stopped, "a rejected credential does not cause hourly retries");
  // A restore retains the ties but never the file of the key.
  unlinkSync(join(folder, "company"));
  const before = calls;
  await reader.round();
  assert.equal((await admin("read", "POST")).manual.state, "no_key");
  assert.equal(calls, before);
  assert.deepEqual(reader.publications(), latest);
  assert.equal((await admin("me")).pending.length, 1);
});
