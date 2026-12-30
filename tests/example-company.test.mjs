// The example company is what a new person sees first: what it answers in the place of Plane and of the modules
// must refuse as the real ones do, and what it links must lead somewhere.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { startExample } from "../deploy/example/server.mjs";
import { planBlockOf } from "../public/_frame/v1/clients-model.js";
import { areas } from "../public/_frame/v1/plan-model.js";
import { INSTALLATION, SITE } from "../src/installation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const SIMULATED = ["/api/sections/plan", "/api/sections/notifications", "/api/bff/v1/my-clients", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/buscar?q=lumen",
  "/api/anuncios/v1/me", "/api/issues/", "/api/agentes/v2/notices", "/api/reception/v1/summary"];
const read = async (demo, path, cookie = "") => fetch(demo.address + path, { redirect: "manual", headers: { cookie, accept: "text/html,application/json" } });
const signIn = async (demo, who) => (await read(demo, "/__entrar?quien=" + who)).headers.getSetCookie()[0].split(";")[0];
const signOut = async (demo) => (await read(demo, "/__salir")).headers.getSetCookie()[0].split(";")[0];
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
  const [ana, owner, guest, nobody] = [await signIn(demo, "ana"), await signIn(demo, "dueno"), await signIn(demo, "invitado"), await signOut(demo)];

  await t.test("refuses what the real servers refuse: with no session, and to a guest", async () => {
    for (const path of SIMULATED) {
      assert.deepEqual([(await read(demo, path, nobody)).status, (await read(demo, path, guest)).status], [401, 403], path);
      assert.notEqual((await read(demo, path, ana)).status, 403, path);
    }
    // Administración is only for who administers, its page included.
    for (const path of ["/api/equipo/v1/personas", "/equipo/"]) assert.deepEqual([(await read(demo, path, ana)).status, (await read(demo, path, guest)).status, (await read(demo, path, owner)).status], [403, 403, 200], path);
  });

  await t.test("each task opens its own page, which names it", async () => {
    const tasks = linksOf(await (await read(demo, "/api/sections/plan", owner)).json()).filter(([href]) => /\/browse\/./.test(href));
    assert.ok(tasks.length > 1);
    const names = new Map();
    for (const [href, name] of tasks) { assert.ok(!names.has(href) || names.get(href) === name, `${href} opens «${names.get(href)}» and «${name}»`); names.set(href, name); }
    const [href, name] = tasks[0], page = await read(demo, new URL(href, demo.address).pathname, owner);
    assert.equal(page.status, 200);
    assert.ok((await page.text()).includes(name));
    // The address may be kept: signed out it asks to sign in, and it tells nobody else what the task is.
    const path = new URL(href, demo.address).pathname, out = await read(demo, path, nobody);
    assert.deepEqual([out.status, out.headers.get("location")], [302, "/?" + new URLSearchParams({ next: path })]);
    for (const who of [guest, ana]) {
      const other = await read(demo, path, who);
      assert.equal(other.status, 200);
      assert.ok(!(await other.text()).includes(name));
    }
  });

  await t.test("a guest opens their project: its page says its name and has no menu of the team", async () => {
    const { user, workspace } = await (await read(demo, "/auth/session", guest)).json();
    const page = await read(demo, `/${workspace.slug}/projects/${user.projects[0].id}/issues/`, guest), html = await page.text();
    assert.equal(page.status, 200);
    assert.ok(html.includes(user.projects[0].name));
    assert.doesNotMatch(html, /<script type="module"|\{marca\}/);
  });

  await t.test("a guest who has no project now does not read its name in a link they kept", async () => {
    const { user, workspace } = await (await read(demo, "/auth/session", guest)).json(), [{ id, name }] = user.projects;
    for (const [state, named] of [["ninguno", false], ["503", false], ["si", true]]) {
      await read(demo, "/next/?proyectos=" + state, guest);
      const page = await read(demo, `/${workspace.slug}/projects/${id}/issues/`, guest);
      assert.deepEqual([page.status, (await page.text()).includes(name)], [200, named], state);
    }
  });

  await t.test("what a person reads or sends is theirs", async () => {
    const session = async who => (await read(demo, "/auth/session", who)).json(), notices = async who => (await (await read(demo, "/api/agentes/v2/notices", who)).json()).unread;
    const [{ id }] = (await (await read(demo, "/api/agentes/v2/notices", owner)).json()).notices;
    assert.equal((await fetch(`${demo.address}/api/agentes/v2/notices/${id}/read`, { method: "POST", headers: { cookie: owner, "x-csrf-token": (await session(owner)).csrf_token } })).status, 200);
    assert.deepEqual([await notices(owner), await notices(ana)], [0, 1]);
    for (const who of [owner, ana])
      assert.equal((await (await read(demo, "/api/issues/me", who)).json()).label, (await session(who)).user.display_name);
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
    // The guides link the root of Plane, which takes each person to their workspace: here, to the page that says what Plane is.
    for (const path of ["/next/guias/interfaz/", "/next/guias/primer-dia/"]) {
      const html = await (await read(demo, path, ana)).text(), links = [...html.matchAll(/<a\b[^>]*\shref="([^"]+)"[^>]*>Plane</g)].map(([, href]) => href);
      assert.deepEqual([...new Set(links)], [demo.address + "/demo/"], path);
      assert.match(await (await read(demo, "/demo/", ana)).text(), /no está instalada en el ejemplo/);
    }
    for (const path of opened) {
      const page = await read(demo, path, ana);
      assert.equal(page.status, 200, path);
      assert.match(await page.text(), /no está instalada en el ejemplo/, path);
      assert.equal((await read(demo, path, nobody)).status, 302, path);
    }
    assert.ok(SITE.devkitUrl.startsWith(hosts.at(-1)));
    assert.equal((await read(demo, "/demo-app/otra/", ana)).status, 404);
  });
});

test("an installation without the optional `devkitUrl` has its applications all the same", async t => {
  const dir = await tempDir(t, "example-no-kit-");
  await cp(new URL("../deploy/example/", import.meta.url), dir, { recursive: true });
  const { devkitUrl, ...site } = JSON.parse(await readFile(join(dir, "site.json"), "utf8"));
  assert.ok(devkitUrl);
  await writeFile(join(dir, "site.json"), JSON.stringify(site));
  const pages = new URL("../deploy/example/app-pages.mjs", import.meta.url).href;
  const { stdout } = await promisify(execFile)(process.execPath, ["--input-type=module", "-e",
    `const { appOf } = await import(${JSON.stringify(pages)}); console.log(JSON.stringify([appOf("/demo-app/vault/"), appOf("/demo-app/github/")]))`],
  { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(stdout), ["vault", null]);
});
