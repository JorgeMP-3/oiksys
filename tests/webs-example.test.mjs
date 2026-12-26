// The webs of the example company: the real server answers, with the roles and the address of the screen. Only the
// previews are at the address of the example, each one in its own box.
import assert from "node:assert/strict";
import { test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { INSTALLATION } from "../src/installation.mjs";
import { account } from "../test-support/work-pages.mjs";

test("Estudio prepares, Gerencia decides, and a preview opens closed in a box of its own", async t => {
  const example = await startExample({ port: 0 });
  t.after(() => example.close());
  const studio = await account(example.address, "studio"), manager = await account(example.address, "management");
  const { webs } = await manager.json("/api/webs"), last = {};
  for (const { slug } of webs) last[slug] = (await manager.json("/api/webs/" + slug)).versions[0]?.state;
  assert.deepEqual(last, { "escapada-salina": "propuesta", citas: "descartada", desayunos: "aprobada", "empresa-ejemplo": undefined });

  const version = "/api/webs/escapada-salina/versions/v2", decisions = version + "/decisions";
  const approve = { state: "aprobada", expected_state: "propuesta", comment: "Se ve la fecha y el precio." };
  await studio.json(decisions, approve, 403);
  // The server knows two decisions: asking for changes is not one of them.
  await manager.json(decisions, { ...approve, state: "cambios" }, 400);
  await manager.json(decisions, approve);
  await manager.json(decisions, { ...approve, state: "descartada" }, 409);
  const result = await studio.json(version);
  assert.deepEqual([result.version.state, result.decisions.at(-1).comment], ["aprobada", approve.comment]);

  const base = example.address + "/__vista";
  const seen = new Set();
  for (const { label, preview_url: url } of (await studio.json("/api/webs/escapada-salina/versions")).versions) {
    assert.equal(url, `${base}/escapada-salina/${label}/`);
    const preview = await fetch(url), policy = preview.headers.get("content-security-policy"), html = await preview.text();
    assert.equal(preview.status, 200);
    assert.match(policy, /frame-ancestors 'self'.*; sandbox allow-scripts allow-popups$/);
    assert.equal(preview.headers.get("set-cookie"), null);
    assert.match(html, /<h1>Salina<\/h1>/);
    assert.doesNotMatch(html, /company-brand\.css/);
    assert.equal((await fetch(url + "condiciones")).status, 200);
    seen.add(html);
  }
  assert.equal(seen.size, 2);
  assert.equal((await fetch(base + "/escapada-salina/otra/")).status, 404);

  for (const address of ["/next/webs/", "/next/webs/index.html"]) {
    const portal = await manager.request(address);
    assert.ok(portal.headers.get("content-security-policy").includes(`frame-src ${base}/;`), address);
    assert.ok(!portal.headers.get("content-security-policy").includes(INSTALLATION.vista), address);
    const data = JSON.parse(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/.exec(await portal.text())[1]);
    assert.equal(data.vista, base, address);
  }
});
