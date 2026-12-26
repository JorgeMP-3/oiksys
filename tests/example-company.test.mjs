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
import { byClient, planState } from "../public/_frame/v1/plan-model.js";
import { currentMonth, shiftMonth } from "../public/planner-model.js";
import { INSTALLATION, SITE } from "../src/installation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const OF_THE_TEAM = ["/api/sections/plan", "/api/sections/planner", "/api/sections/results", "/api/sections/notifications", "/api/bff/v1/my-clients", "/api/bff/v1/my-permissions", "/api/bff/v1/my-tools",
  "/api/bff/v1/buscar?q=surna", "/api/anuncios/v1/clients", "/api/issues/me", "/api/agentes/v2/notices", "/api/reception/v1/summary", "/api/webs"];
const read = async (demo, path, cookie = "") => fetch(demo.address + path, { redirect: "manual", headers: { cookie, accept: "text/html,application/json" } });
const signIn = async (demo, who) => (await read(demo, "/__entrar?quien=" + who)).headers.getSetCookie()[0].split(";")[0];
const signOut = async (demo) => (await read(demo, "/__salir")).headers.getSetCookie()[0].split(";")[0];

test("the example company", async t => {
  const demo = await startExample({ port: 0, signIn: true, views: "si" });
  t.after(demo.close);
  const [ana, owner, guest, nobody] = [await signIn(demo, "ana"), await signIn(demo, "dueno"), await signIn(demo, "invitado"), await signOut(demo)];

  await t.test("refuses what the real servers refuse: with no session, and to a guest", async () => {
    for (const path of OF_THE_TEAM) {
      assert.deepEqual([(await read(demo, path, nobody)).status, (await read(demo, path, guest)).status], [401, 403], path);
      assert.equal((await read(demo, path, owner)).status, 200, path);
    }
    // Administración is only for who administers, its page included.
    for (const path of ["/api/equipo/v1/personas", "/equipo/"]) assert.deepEqual([(await read(demo, path, ana)).status, (await read(demo, path, guest)).status, (await read(demo, path, owner)).status], [403, 403, 200], path);
  });

  await t.test("signing in goes back to the page that asked for it, and to Inicio when it is no page of the portal", async () => {
    const goes = async (path, cookie = nobody) => (await read(demo, path, cookie)).headers.get("location"), asked = "?" + new URLSearchParams({ next: "/next/clientes/" });
    assert.equal(await goes("/next/clientes/?buscar=sur"), "/next/" + asked, "what follows the path is kept by the page itself (session.js)");
    for (const login of ["/auth/oidc/login", "/auth/login"]) {
      assert.equal(await goes(await goes(login + asked)), "/next/clientes/", login);
      for (const next of ["", "?next=//example.test/", "?next=https://example.test/", "?next=/next/%0d%0ax"]) assert.equal(await goes(await goes(login + next)), "/next/", login + next);
    }
  });

  await t.test("each campaign opens its own page, which names it only to who has it in their lists", async () => {
    const campaigns = async who => (await (await read(demo, "/api/sections/planner?month=" + shiftMonth(currentMonth(), 1), who)).json()).current.map(row => row.work_item);
    const all = await campaigns(owner), hers = new Set((await campaigns(ana)).map(({ href }) => href)), foreign = all.find(({ href }) => !hers.has(href));
    assert.equal(new Set(all.map(({ href }) => href)).size, all.length);
    const says = async ({ href, name }, who) => { const page = await read(demo, href, who); return [page.status, (await page.text()).includes(name)]; };
    assert.deepEqual([await says(all[0], owner), await says(foreign, owner), await says(foreign, ana), await says(all[0], guest)], [[200, true], [200, true], [200, false], [200, false]]);
    // The address may be kept: signed out it asks to sign in.
    const out = await read(demo, all[0].href, nobody);
    assert.deepEqual([out.status, out.headers.get("location")], [302, "/?" + new URLSearchParams({ next: all[0].href })]);
  });

  await t.test("a guest opens their project while it is theirs: its page says its name and has no menu of the team", async () => {
    const { user, workspace } = await (await read(demo, "/auth/session", guest)).json(), [{ id, name }] = user.projects;
    for (const [state, named] of [["ninguno", false], ["503", false], ["si", true]]) {
      await read(demo, "/next/?proyectos=" + state, guest);
      const page = await read(demo, `/${workspace.slug}/projects/${id}/issues/`, guest), html = await page.text();
      assert.deepEqual([page.status, html.includes(name)], [200, named], state);
      assert.doesNotMatch(html, /<script type="module"|\{marca\}/);
    }
  });

  await t.test("no page links an address of the invented company: each opens here", async () => {
    const hosts = [INSTALLATION.origin, INSTALLATION.plane, INSTALLATION.login, INSTALLATION.correo, INSTALLATION.vault, INSTALLATION.mcp, "https://github.com/empresa-ejemplo"];
    const opened = new Set();
    for (const path of ["/next/", "/next/guias/", "/next/perfil/", "/next/clientes/", "/next/apps/correo/", "/next/apps/vault/"]) {
      const page = await read(demo, path, ana), html = await page.text();
      assert.equal(page.status, 200, path);
      for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
        assert.ok(!hosts.some(host => href.startsWith(host)), `${path} links ${href}`);
        if (href.includes("/demo-app/")) opened.add(new URL(href).pathname);
      }
    }
    assert.ok(opened.size >= 2, [...opened].join(" "));
    for (const path of [...opened, "/demo-app/correo/", "/demo-app/vault/", "/demo-app/cuenta/", "/demo-app/mcp/", "/demo-app/github/"]) {
      const page = await read(demo, path, ana);
      assert.equal(page.status, 200, path);
      assert.match(await page.text(), /no está instalada en el ejemplo/, path);
      assert.equal((await read(demo, path, nobody)).status, 302, path);
    }
    assert.ok(SITE.devkitUrl.startsWith(hosts.at(-1)));
    assert.equal((await read(demo, "/demo-app/otra/", ana)).status, 404);
  });
});

// Plan has campaigns the day somebody opens the example, whichever it is, and its views and the page of a client say
// the same of each one.
test("Plan of the example company lives in the month in course", async t => {
  const demo = await startExample({ port: 0, signIn: true });
  t.after(demo.close);
  t.mock.timers.enable({ apis: ["Date"], now: new Date() });
  // Each instant, and the month it is in Madrid: the fourth is already March there, the last already January.
  for (const [now, month] of [["2026-12-26T09:00:00Z", "2026-12"], ["2027-01-31T12:00:00Z", "2027-01"], ["2027-02-10T12:00:00Z", "2027-02"], ["2027-02-28T23:30:00Z", "2027-03"],
    ["2027-03-01T08:00:00Z", "2027-03"], ["2027-12-15T12:00:00Z", "2027-12"], ["2028-02-29T12:00:00Z", "2028-02"], ["2028-12-31T23:30:00Z", "2029-01"]]) await t.test(now, async () => {
    t.mock.timers.setTime(Date.parse(now));
    const owner = await signIn(demo, "dueno");
    const plan = async (month, more = "") => { const answer = await read(demo, `/api/sections/planner?month=${month}${more}`, owner); assert.equal(answer.status, 200); return answer.json(); };
    assert.equal(currentMonth(), month);
    const [before, own, after] = [await plan(shiftMonth(month, -1)), await plan(month), await plan(shiftMonth(month, 1))];
    const today = own.today, named = rows => rows.map(({ work_item: { id, name, href } }) => [id, name, href]);
    assert.equal(today.slice(0, 7), month);
    assert.ok(own.current.length && own.previous.length && before.current.length, "both months have campaigns");
    // One campaign is the same whichever month it is seen from, and its page says the name Plan gives it now.
    assert.deepEqual([named(own.previous), named(after.previous)], [named(before.current), named(own.current)]);
    for (const { work_item: { href, name } } of [own.current[0], own.previous[0]]) assert.ok((await (await read(demo, href, owner)).text()).includes(name), `${href}: ${name}`);
    for (const value of [before, own]) assert.ok(byClient({ ...planState("/next/plan/"), kind: "ready", value }).some(({ rows }) => rows.length), `client by client, ${value.month}`);
    // What a campaign comes from is in the month before its own, and what goes on from it in the one after.
    for (const [from, rows, to] of [["origin", own.current, own.previous], ["origin", own.previous, before.previous], ["continued", own.previous, own.current], ["continued", own.current, after.current]])
      for (const row of rows.filter(row => row[from])) assert.ok(to.some(other => other.work_item.key === row[from].key), `${row.work_item.key} ${from}`);

    for (const value of [before, own, after]) {
      assert.deepEqual([value.previous_month, value.next_cursor], [shiftMonth(value.month, -1), { current: null, previous: null }]);
      for (const [, date] of JSON.stringify(value).matchAll(/"(\d{4}-\d\d-\d\d)"/g)) assert.equal(new Date(date + "T12:00:00Z").toISOString().slice(0, 10), date, "a day of the calendar");
      for (const [list, of] of [["current", value.month], ["previous", value.previous_month]]) {
        const period = value.periods[list];
        if (of > month) assert.equal(period, null); else assert.ok(period.from === of + "-01" && period.to.startsWith(of) && period.to <= today, `${of} until ${period.to}`);
        for (const { work_item: { name }, offer } of value[list]) if (offer.valid_until) assert.equal(offer.expired, offer.valid_until < today, `${name}: ${offer.valid_until}`);
        for (const { project, cycles } of value.projects)
          if (cycles[list].state !== "available") assert.ok(!value[list].some(row => row.project_id === project.id), `${project.name} has a cycle in ${of}`);
      }
    }

    // The block of a client counts the campaigns Plan has of that client, under the same name.
    const { clients } = await (await read(demo, "/api/bff/v1/my-clients", owner)).json(), inPlane = clients.filter(client => client.plane_project_id);
    assert.ok(own.projects.filter(({ project }) => own.current.some(row => row.project_id === project.id)).length > 1, "campaigns of several clients");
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
