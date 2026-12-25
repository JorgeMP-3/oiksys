// The example company is what a new person sees first: what it answers in the place of Plane and of the modules
// must refuse as the real ones do, and what it links must lead somewhere.
import assert from "node:assert/strict";
import test from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { INSTALLATION, SITE } from "../src/installation.mjs";

const SIMULATED = ["/api/sections/today", "/api/sections/plan", "/api/bff/v1/my-clients", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/buscar?q=lumen",
  "/api/anuncios/v1/me", "/api/issues/", "/api/agentes/v2/notices", "/api/reception/v1/summary"];
const read = async (demo, path, cookie = "") => fetch(demo.address + path, { redirect: "manual", headers: { cookie, accept: "text/html,application/json" } });
const signIn = async (demo, who) => (await read(demo, "/__entrar?quien=" + who)).headers.getSetCookie()[0].split(";")[0];
// Every address a JSON answer gives, with the name of what it opens.
function linksOf(value, found = []) {
  if (!value || typeof value !== "object") return found;
  if (typeof value.href === "string") found.push([value.href, value.name ?? value.title]);
  for (const inner of Object.values(value)) linksOf(inner, found);
  return found;
}

test("the example company", async t => {
  const demo = await startExample({ port: 0, signIn: true, views: "si" });
  t.after(demo.close);
  const [ana, guest] = [await signIn(demo, "ana"), await signIn(demo, "invitado")];

  await t.test("refuses what the real servers refuse: with no session, and to a guest", async () => {
    for (const path of SIMULATED) {
      assert.deepEqual([(await read(demo, path)).status, (await read(demo, path, guest)).status], [401, 403], path);
      assert.notEqual((await read(demo, path, ana)).status, 403, path);
    }
    // Administración is only for who administers, its page included.
    assert.equal((await read(demo, "/api/equipo/v1/personas", ana)).status, 403);
    const page = await read(demo, "/equipo/", ana);
    assert.deepEqual([page.status, page.headers.get("location")], [302, "/_shell/sin-acceso/equipo/"]);
  });

  await t.test("each task opens its own page, which names it", async () => {
    const tasks = linksOf(await (await read(demo, "/api/sections/plan", ana)).json()).filter(([href]) => /\/issues\/./.test(href));
    assert.ok(tasks.length > 1);
    const names = new Map();
    for (const [href, name] of tasks) { assert.ok(!names.has(href) || names.get(href) === name, `${href} opens «${names.get(href)}» and «${name}»`); names.set(href, name); }
    const [href, name] = tasks[0], page = await read(demo, new URL(href, demo.address).pathname, ana);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(name));
  });

  await t.test("no page links an address of the invented company: each opens here", async () => {
    const hosts = [INSTALLATION.origin, INSTALLATION.plane, INSTALLATION.login, INSTALLATION.correo, INSTALLATION.vault, INSTALLATION.mcp, "https://github.com/empresa-ejemplo"];
    const opened = new Set();
    for (const path of ["/next/", "/next/aplicaciones/", "/next/conexiones/", "/next/herramientas/", "/next/perfil/", "/next/apps/correo/", "/next/apps/vault/"]) {
      const page = await read(demo, path, ana), html = await page.text();
      assert.equal(page.status, 200, path);
      for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
        assert.ok(!hosts.some(host => href.startsWith(host)), `${path} links ${href}`);
        if (href.includes("/demo-app/")) opened.add(new URL(href).pathname);
      }
    }
    assert.ok(opened.size >= 4, [...opened].join(" "));
    for (const path of opened) {
      const page = await read(demo, path, ana);
      assert.equal(page.status, 200, path);
      assert.match(await page.text(), /no viene en este ejemplo/, path);
      assert.equal((await read(demo, path)).status, 302, path);
    }
    assert.ok(SITE.devkitUrl.startsWith(hosts.at(-1)));
    assert.equal((await read(demo, "/demo-app/otra/", ana)).status, 404);
  });
});
