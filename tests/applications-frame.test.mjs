// The four applications inside the frame of the portal, in a company that has them all: the same menu and tabs as Inicio around a
// page that the portal does not write (public/_frame/v1/mount.js), what is seen before it comes and when it does not, and what an
// application that was open shows when the person of that browser, or what they may open, changes.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek, PAGES } from "../test-support/company-with-applications.mjs";
import { apiOf, browsers, keyboard, leavesLate, openOn } from "../test-support/work-browser.mjs";
import ICONS from "../src/work-icons.mjs";

// Closed at the end of all, and not when the hook that started a company ends.
const closers = [];
after(async () => { for (const close of closers.reverse()) await close(); });
const start = await companyWithApplications({ after: (close) => closers.push(close) }), FRAME = "/_frame/v1/module.html", REFUSED = /Content Security Policy|Refused to/;
const cookieOf = async (company, who) => (await fetch(`${company.address}/__entrar?quien=${who}`, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");

test("the server writes the frame of a module for each person, and for nobody else", async (t) => {
  const company = await start();
  t.after(company.close);
  await firstWeek(company);
  const ask = async (who, query = "") => fetch(company.address + FRAME + query, { redirect: "manual", headers: who ? { cookie: await cookieOf(company, who) } : {} });
  assert.deepEqual([(await ask(null)).status, (await ask("invitado")).status], [401, 403]);
  assert.equal((await (await ask("invitado")).text()).length, 0);
  const answer = await ask("dueno", "?current=appointments&at=/citas/"), html = await answer.text();
  assert.deepEqual([answer.status, answer.headers.get("cache-control")], [200, "private, no-store"]);
  assert.match(html, /<p class="ok-band-title" aria-hidden="true">Citas<\/p>/);
  assert.match(html, /<a href="\/citas\/"[^>]*aria-current="page"/);
  assert.doesNotMatch(html, /\[\[|<!--ok:(?!module)|\sstyle=/);
  // The frame carries the person's catalogue. Its drawings are now on Aplicaciones.
  assert.match(html, /<a href="\/next\/todo\/">Aplicaciones<\/a>/);
  const data = JSON.parse(html.match(/<script type="application\/json" id="ok-data">([^<]+)<\/script>/)[1]);
  assert.ok(!data.sources.includes("left"), "this company has no agent service to leave anything in Inicio");
  const apps = data.catalogue.find(group => group.id === "applications").items;
  const drawings = (text) => Object.values(PAGES).map(([path]) => [...new Set(Array.from(text.matchAll(new RegExp(`<a href="${path}"[^>]*>\\s*<svg[^>]*>(.*?)</svg>`, "g")), (found) => found[1]))]);
  const whole = await (await fetch(company.address + "/next/todo/", { headers: { cookie: await cookieOf(company, "dueno") } })).text();
  assert.deepEqual(drawings(whole).map((of) => of.length), [1, 1, 1, 1]);
  assert.equal(new Set(drawings(whole).flat()).size, 4);
  assert.deepEqual(drawings(whole).flat(), Object.values(PAGES).map(([path]) => ICONS[apps.find(one => one.href === path).icon]));
  // By its address, as pre.js asks before the page has said which entry is its own.
  assert.match(await (await ask("dueno", "?at=/campanas/")).text(), /data-ok-current="campaigns"[\s\S]*aria-hidden="true">Campañas</);
  // An entry that this person does not have has no name, and what comes in the address is only text.
  assert.match(await (await ask("empleado", `?current=${encodeURIComponent('"><img src=x>')}`)).text(), /data-ok-current="&quot;&gt;&lt;img src=x&gt;"[\s\S]*aria-hidden="true"><\/p>/);
  const others = await (await ask("empleado")).text();
  assert.ok(html.includes('href="/equipo/"') && !others.includes('href="/equipo/"'), "the menu is the one of who asks");
});

for (const { name, wide, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 2 }, () => {
    let browser, company;
    before(async () => { [browser, company] = await Promise.all([launch(), start()]); await firstWeek(company); });
    after(async () => { await browser?.close(); await company?.close(); });
    const open = (title, use) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async (tools) => {
      const refused = [];
      tools.page.on("console", (message) => REFUSED.test(message.text()) && refused.push(message.text()));
      await use({ ...tools, to: (path) => tools.page.goto(company.address + path) });
      assert.deepEqual(refused, [], "nothing is refused by the policy of the application");
    }));
    const framed = (page) => page.locator(".ok-frame.is-module > .ok-page > .ok-stage > [data-ok-frame]"), menu = (page) => page.locator(wide ? ".ok-topnav" : ".ok-bar"),
      fromHome = async (page, path) => {
        await menu(page).getByRole("link", { name: "Aplicaciones" }).click();
        await page.locator(`.ok-all a[href="${path}"]`).first().click();
      };
    /** What the frame is made of on this size, as it is on the screen. */
    const shape = (page) => page.evaluate((places) => places.map((place) => { const { x, y, width, height } = document.querySelector(place).getBoundingClientRect(); return [place, ...[x, y, width, height].map(Math.round)].join(" "); }),
      wide ? [".ok-topbar", ".ok-topbar .ok-brand", ".ok-topnav li", ".ok-who.is-bar"] : [".ok-crown", ".ok-crown > .ok-brand", ".ok-band", ".ok-bar", ".ok-who.is-top"]);

    open("the agent menu explains a closed connection and the office does not count as a client", async ({ page, to }) => {
      await to("/next/todo/");
      const menu = page.locator(".ok-agent-menu:visible");
      await menu.locator("summary").click();
      const tools = [];
      page.on("request", one => { if (one.url().endsWith("/api/bff/v1/my-tools")) tools.push(one.url()); });
      await page.route("**/api/bff/v1/my-clients", route => route.fulfill({ json: { clients: [{ id: "cl_office", name: "La oficina" }] } }));
      await page.route("**/api/bff/v1/profile-permissions", route => route.fulfill({ json: { schema_version: "oiksys.bff-my-permissions.v1", apps: [
        { id: "appointments", label: "Citas", per_client: true, actions: { leer: { all: false, clients: ["cl_office"] } }, action_labels: { leer: "Ver citas" } },
      ] } }));
      await menu.locator('a[href="/next/perfil/?ver=agente"]').click();
      await page.locator(".ok-profile-agent").getByText("Ahora no se pueden conectar agentes desde aquí.").waitFor();
      const access = page.locator(".ok-profile-access");
      await access.getByText("Todavía no te han dado ningún cliente").waitFor();
      await access.getByText("Ves citas en La oficina", { exact: true }).waitFor();
      assert.equal(await access.getByRole("link", { name: "La oficina", exact: true }).getAttribute("href"), "/next/clientes/?cliente=cl_office");
      assert.equal(await access.locator(".ok-profile-clients a").count(), 0);
      assert.deepEqual(tools, []);
    });

    open("from Inicio to each application and back, the frame is the same and in the same place", async ({ page }) => {
      // Nobody presses «Ver» here: the list of Inicio is not what is looked at.
      await leavesLate(page);
      const home = await shape(page);
      for (const [path, label] of Object.values(PAGES)) {
        await fromHome(page, path);
        await framed(page).waitFor();
        assert.equal(new URL(page.url()).pathname, path);
        assert.equal((await page.locator(".ok-band-title").innerText()).trim(), label);
        assert.equal(await page.locator(".ok-app").count(), 0, "nothing of the earlier frame");
        assert.deepEqual(await shape(page), home, label);
        const lit = page.locator(wide ? ".ok-topnav > ul > li > [aria-current]" : ".ok-bar [aria-current]");
        assert.equal(await lit.count(), 1, label);
        if (wide) assert.equal(await lit.innerText(), label, "its own name is the one that is lit");
        // Its own title is for whoever listens to the page: on the screen it is once. In one look, because an application paints itself
        // again when each of its answers comes, and the title that was found may be gone when it is measured.
        await page.waitForFunction((label) => { const title = document.querySelector(".ok-stage .ok-ph h1"); return title?.textContent.trim() === label && title.checkVisibility({ visibilityProperty: true }) && title.getBoundingClientRect().height === 1; }, label);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${label} fits`);
        await menu(page).locator('a[href="/next/"]').first().click();
        await page.locator("[data-ok-home]").waitFor();
      }
    });

    open("nothing of the application is seen before its frame, and the place of the menu is there", async ({ page, to }) => {
      let release;
      await page.route(`**${FRAME}*`, async (route) => { await new Promise((done) => { release = done; }); await route.continue(); });
      await page.goto(company.address + "/citas/", { waitUntil: "commit" });
      await page.locator("body > [data-ok-frame]").waitFor({ state: "attached" });
      const look = () => page.evaluate(() => { const host = document.querySelector("[data-ok-frame]"), shape = getComputedStyle(document.body, "::before"); return [getComputedStyle(host).visibility, shape.content, shape.top]; });
      await page.waitForFunction(() => getComputedStyle(document.body, "::before").position === "fixed");
      assert.deepEqual(await look(), ["hidden", '""', wide ? "76px" : "52px"]);
      while (!release) await page.waitForTimeout(20);
      release();
      await framed(page).waitFor();
      assert.deepEqual((await look()).slice(0, 2), ["visible", "none"]);
    });

    open("without its frame the application goes on, with a way to Inicio", async ({ page, to }) => {
      await page.route(`**${FRAME}*`, (route) => route.fulfill({ status: 503, body: "" }));
      await to("/citas/");
      await page.locator("[data-ok-frame-error] > .ok-link").waitFor();
      assert.equal(await page.locator("[data-ok-frame-error] > .ok-link").getAttribute("href"), "/");
      await page.locator(".cit").getByText("Enseñar a Inés los carteles de enero").first().waitFor();
      await page.unroute(`**${FRAME}*`);
      await page.route("**/_frame/v1/mount.js*", (route) => route.abort());
      await to("/citas/");
      await page.locator("[data-frame-home] > a").waitFor();
      await page.locator(".cit").getByText("Enseñar a Inés los carteles de enero").first().waitFor();
    });

    open("somebody else signs in on another tab: the application that was open is not seen any more, and then it is theirs", async ({ page, to }) => {
      await to("/citas/");
      await framed(page).waitFor();
      const name = page.locator(wide ? ".ok-who.is-bar" : ".ok-who.is-top"), had = await name.textContent();
      assert.match(had, /Nora|Marta|Lucía|[A-Z]/);
      // It counts from here, with all that the other tab takes to open: with the machine full, that alone was the 20 s of the rest.
      const again = page.waitForEvent("load", { timeout: 60_000 }), other = await page.context().newPage();
      await other.goto(`${company.address}/__entrar?quien=empleado`);
      await other.locator("[data-ok-home]").waitFor();
      await again;
      await framed(page).waitFor();
      assert.notEqual(await name.textContent(), had);
      assert.equal(await menu(page).locator('a[href="/equipo/"]').count(), 0);
    });

    open("the session ends with an application open: nothing of it stays, and the way back is the same address", async ({ page, to }) => {
      await to("/citas/?semana=2026-12-28");
      await framed(page).waitFor();
      await page.locator(".cit").getByText("Enseñar a Inés los carteles de enero").first().waitFor();
      await page.context().clearCookies();
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await page.locator("[data-ok-frame]").waitFor({ state: "detached" });
      await page.waitForURL((url) => url.searchParams.get("next") === "/citas/" || url.pathname !== "/citas/");
      assert.ok(!(await page.locator("body").innerText()).includes("Enseñar a Inés los carteles de enero"));
      // The sign-in leads straight to that address, and not by Inicio.
      await page.evaluate(() => fetch("/__entrar?quien=dueno", { redirect: "manual" }));
      await to("/citas/");
      await framed(page).waitFor();
      assert.equal(new URL(page.url()).search, "?semana=2026-12-28");
    });

    test("what somebody may open changes while an application is open: the menu changes around it, and it goes when it is not theirs", { timeout: 240_000 }, async (t) => {
      const own = await start();
      t.after(own.close);
      await firstWeek(own);
      const [theirs, owner] = await Promise.all([browser.newContext(context), browser.newContext(context)]);
      t.after(() => Promise.all([theirs.close(), owner.close()]));
      const [page, admin] = await Promise.all([theirs.newPage(), owner.newPage()]), put = apiOf(admin);
      page.setDefaultTimeout(20_000);
      await admin.goto(own.address + "/__entrar?quien=dueno");
      const take = async (app, actions) => {
        const { version } = (await put("/api/admin/permisos")).body;
        assert.equal((await put("/api/admin/permisos", "PUT", { version, changes: actions.map((action) => ({ kind: "rol", role: "member", app, action, clients: [] })) })).status, 200);
        await page.evaluate(() => dispatchEvent(new Event("focus")));
      };
      await page.goto(own.address + "/__entrar?quien=empleado");
      await page.goto(own.address + "/campanas/");
      await framed(page).waitFor();
      await framed(page).evaluate((host) => { host.dataset.same = "1"; });
      const applications = menu(page).getByRole("link", { name: "Aplicaciones" });
      assert.equal(await applications.getAttribute("href"), "/next/todo/");
      const hasAppointments = (expected) => page.waitForFunction((wanted) =>
        JSON.parse(document.querySelector("#ok-data").textContent).catalogue.some(group => group.items.some(item => item.href === "/citas/")) === wanted, expected);
      await hasAppointments(true);
      await take("appointments", ["leer", "editar", "llegada"]);
      await hasAppointments(false);
      assert.equal(await applications.getAttribute("href"), "/next/todo/");
      assert.equal(await framed(page).getAttribute("data-same"), "1", "the content is the one that was there");
      await take("campaigns", ["leer", "editar"]);
      await framed(page).waitFor({ state: "detached" });
      await page.getByText("Sin acceso a Campañas").filter({ visible: true }).first().waitFor();
      assert.equal(await page.locator(".cam-page").count(), 0);
    });

    if (!wide) open("what an application keeps at the foot of a phone is over the tabs, and what is written in one is over the keyboard", async ({ page, to }) => {
      await to("/citas/");
      await framed(page).locator(".cit-day li").first().waitFor();
      // In one look: the application paints itself again when each of its answers comes.
      const over = () => page.waitForFunction(() => { const own = document.querySelector(".cit > [data-foot]")?.getBoundingClientRect(), bar = document.querySelector(".ok-bar").getBoundingClientRect(); return own?.height > 0 && bar.height > 0 && own.bottom <= bar.top + 1; });
      await page.route("**/api/citas/v1/lista?*", (route) => route.abort());
      await page.evaluate(() => dispatchEvent(new Event("focus")));
      await over();
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await over();
      // A piece takes the whole page, tabs and all, and ends where the keyboard begins: the words and what sends them are in sight.
      await to("/__entrar?quien=bea");
      await to("/campanas/");
      await framed(page).waitFor();
      await page.locator(".cam-lead li a").first().click();
      const layer = page.locator(".cam-layer"), text = layer.locator("textarea"), acts = layer.locator(".ok-layer-act");
      await acts.waitFor();
      await acts.getByRole("button", { name: "Pedir un cambio" }).click();
      await text.focus();
      await keyboard(page, 420);
      await page.waitForFunction(() => document.querySelector(".cam-layer .ok-layer-act").getBoundingClientRect().bottom <= 421);
      assert.ok(await text.evaluate((field) => field.getBoundingClientRect().top >= 0));
      await keyboard(page);
    });
  });
}
