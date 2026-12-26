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
import { currentMonth, monthName, shiftMonth } from "../public/planner-model.js";
import { INSTALLATION, SITE } from "../src/installation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const SIMULATED = ["/api/sections/plan", "/api/sections/planner", "/api/sections/results", "/api/sections/notifications", "/api/bff/v1/my-clients", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/buscar?q=lumen",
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
    assert.equal((await read(demo, "/api/equipo/v1/personas", ana)).status, 403);
    const page = await read(demo, "/equipo/", ana);
    assert.deepEqual([page.status, page.headers.get("location")], [302, "/_shell/sin-acceso/equipo/"]);
  });

  await t.test("the page of a module gets the menu of who asks, written for that module", async () => {
    for (const current of ["ads", "boards"]) {
      const answer = await read(demo, "/_frame/v1/frame.json?current=" + current, owner), frame = await answer.json();
      assert.deepEqual([answer.status, frame.current], [200, current]);
      assert.match(frame.rail, /<a href="/);
      assert.doesNotMatch(frame.rail + frame.top + frame.bar, /<!--ok:/);
    }
    // Going back after signing out has to ask again, and not show the page the browser kept.
    for (const path of ["/__modulo/", "/__modulo-v1/", "/anuncios/", "/equipo/"]) {
      const page = await read(demo, path, owner), out = await read(demo, path, nobody);
      assert.deepEqual([page.status, out.status, out.headers.get("location")], [200, 302, "/?" + new URLSearchParams({ next: path })], path);
      for (const answer of [page, out]) assert.match(answer.headers.get("cache-control") ?? "", /no-store/, path);
    }
    assert.deepEqual([(await read(demo, "/_frame/v1/frame.json", nobody)).status, (await read(demo, "/_frame/v1/frame.json", guest)).status], [401, 403]);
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

  await t.test("the versions of a web are seen, closed in a box of their own", async () => {
    const script = await (await read(demo, "/webs.js", owner)).text();
    const base = demo.address + "/demo-app/vista";
    assert.ok(script.includes(`const VISTA = "${base}"`) && !script.includes(INSTALLATION.vista));
    assert.ok((await read(demo, "/next/webs/", owner)).headers.get("content-security-policy").includes(`frame-src ${base}/;`));
    const { versions } = await (await read(demo, "/api/webs/ejemplo-marco/versions", owner)).json();
    assert.equal(versions.length, 2);
    const seen = new Set();
    for (const { label, preview_url: url } of versions) {
      assert.equal(url, `${base}/ejemplo-marco/${label}/`);
      const page = await fetch(url), policy = page.headers.get("content-security-policy");
      assert.equal(page.status, 200);
      assert.match(policy, /frame-ancestors 'self'; sandbox allow-scripts$/);
      seen.add(/<h1>(.+)<\/h1>/.exec(await page.text())[1]);
      assert.equal((await fetch(url + "contacto")).status, 200);
    }
    assert.equal(seen.size, 2);
    assert.equal((await fetch(base + "/ejemplo-marco/otra/")).status, 404);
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
      assert.match(await page.text(), /no está instalada en el ejemplo/, path);
      assert.equal((await read(demo, path, nobody)).status, 302, path);
    }
    assert.ok(SITE.devkitUrl.startsWith(hosts.at(-1)));
    assert.equal((await read(demo, "/demo-app/otra/", ana)).status, 404);
  });
});

// Plan has campaigns the day somebody opens the example, whichever it is, and its views, «Por área» and the page of a
// client say the same of each one.
test("Plan of the example company lives in the month in course", async t => {
  const demo = await startExample({ port: 0, signIn: true });
  t.after(demo.close);
  t.mock.timers.enable({ apis: ["Date"], now: new Date() });
  await t.test("the page of a campaign says the name Plan gives it now, also when the month changes on a running server", async () => {
    t.mock.timers.setTime(Date.parse("2026-12-31T22:59:00Z"));
    const owner = await signIn(demo, "dueno"), said = [];
    for (const [now, month] of [["2026-12-31T22:59:00Z", "2026-12"], ["2026-12-31T23:01:00Z", "2027-01"]]) {
      t.mock.timers.setTime(Date.parse(now));
      const { current, previous } = await (await read(demo, "/api/sections/planner?month=" + month, owner)).json();
      for (const { work_item: { href, name } } of [...current, ...previous]) {
        const page = await read(demo, new URL(href, demo.address).pathname, owner);
        assert.ok((await page.text()).includes(name), `${href} at ${now}: ${name}`);
      }
      said.push(current[0].work_item);
    }
    assert.equal(said[0].href, said[1].href);
    assert.notEqual(said[0].name, said[1].name);
  });
  // Each instant, and the month it is in Madrid: the fourth is already March there, the last already January.
  for (const [now, month] of [["2026-12-26T09:00:00Z", "2026-12"], ["2027-01-31T12:00:00Z", "2027-01"], ["2027-02-10T12:00:00Z", "2027-02"], ["2027-02-28T23:30:00Z", "2027-03"],
    ["2027-03-01T08:00:00Z", "2027-03"], ["2027-12-15T12:00:00Z", "2027-12"], ["2028-02-29T12:00:00Z", "2028-02"], ["2028-12-31T23:30:00Z", "2029-01"]]) await t.test(now, async () => {
    t.mock.timers.setTime(Date.parse(now));
    const owner = await signIn(demo, "dueno");
    const plan = async (month, more = "") => { const answer = await read(demo, `/api/sections/planner?month=${month}${more}`, owner); assert.equal(answer.status, 200); return answer.json(); };
    assert.equal(currentMonth(), month);
    const [before, own, after] = [await plan(shiftMonth(month, -1)), await plan(month), await plan(shiftMonth(month, 1))];
    const today = own.today;
    assert.equal(today.slice(0, 7), month);
    assert.ok(own.current.length && own.previous.length && before.current.length, "both months have campaigns");
    // One campaign is the same whichever month it is seen from.
    assert.deepEqual([own.previous, after.previous, after.current], [before.current, own.current, []]);
    for (const value of [before, own]) assert.ok(areas(value).some(({ items }) => items.length), `«Por área» of ${value.month}`);
    for (const [from, to] of [["origin", own.previous], ["continued", own.current]])
      for (const row of [...own.current, ...own.previous].filter(row => row[from])) assert.ok(to.some(other => other.work_item.key === row[from].key), `${row.work_item.key} ${from}`);

    for (const value of [before, own, after]) {
      assert.deepEqual([value.previous_month, value.next_cursor], [shiftMonth(value.month, -1), { current: null, previous: null }]);
      for (const [, date] of JSON.stringify(value).matchAll(/"(\d{4}-\d\d-\d\d)"/g)) assert.equal(new Date(date + "T12:00:00Z").toISOString().slice(0, 10), date, "a day of the calendar");
      for (const [list, of] of [["current", value.month], ["previous", value.previous_month]]) {
        const period = value.periods[list];
        if (of > month) assert.equal(period, null); else assert.ok(period.from === of + "-01" && period.to.startsWith(of) && period.to <= today, `${of} until ${period.to}`);
        for (const { work_item: { name }, offer } of value[list]) {
          const said = /(\p{L}+) (\d\d)$/u.exec(name);
          if (said) assert.deepEqual(said.slice(1), [monthName(of), of.slice(2, 4)], name);
          if (offer.valid_until) assert.equal(offer.expired, offer.valid_until < today, `${name}: ${offer.valid_until}`);
        }
        for (const { project, cycles } of value.projects) {
          if (cycles[list].state === "available") assert.equal(cycles[list].name, of);
          else assert.ok(!value[list].length || project.identifier === "MOT", `${project.name} has a cycle in ${of}`);
        }
      }
    }

    // The block of a client counts the pieces Plan has of that client, under the same name.
    const { clients } = await (await read(demo, "/api/bff/v1/my-clients", owner)).json(), inPlane = clients.filter(client => client.plane_project_id);
    assert.ok(inPlane.filter(({ plane_project_id: id }) => own.current.some(row => row.project_id === id)).length > 1, "pieces of several clients");
    for (const { name, plane_project_id: id } of inPlane) {
      const block = planBlockOf(await plan(month, "&project_id=" + id));
      assert.equal(own.projects.find(({ project }) => project.id === id).project.name, name);
      assert.deepEqual(block, planBlockOf({ ...own, current: own.current.filter(row => row.project_id === id) }), name);
    }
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
