// The example of docs/adverts.md in a browser, at the size of a phone: Marta finds the advert of the bakery that takes most of its money,
// Luis finds nothing of the bakery, and what is taken away from Marta leaves her screen. Who sees what is tested whole in
// tests/adverts-company.test.mjs: here, that the page shows no more than what it was given.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, prepareAgency } from "../test-support/company-with-adverts.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithAdverts({ after }), BAKERY = "Obrador Lumbre";
// Safari if it is there, which is what opens it on most of their phones.
const phone = browsers(["phone"]).reverse().find(({ launch }) => launch);

test("the example: the bakery, its dearest advert and why, and nothing of it for who does not have it", { skip: phone ? false : "no browser is installed", timeout: 120_000 }, async (t) => {
  const browser = await phone.launch();
  t.after(() => browser.close());
  const company = await start({ day: () => "2026-12-29" }), { lumbre } = await prepareAgency(company);
  t.after(company.close);
  const HOME = "/panel-de-anuncios/", API = "/api/panel-de-anuncios/v1/", ready = ".pan-card", card = (page) => page.locator(".pan-list .pan-card"), html = (page) => page.locator(".pan-page").innerHTML();
  const asked = (page, path) => page.evaluate(async (to) => { const answer = await fetch(to); return { status: answer.status, body: await answer.json().catch(() => null) }; }, API + path);
  const spent = async (page) => Number((await page.locator(".pan-tile b").first().innerText()).replace(/\D/g, ""));
  // What says that it is invented is in front of everything, wherever the page is: under the bar of the portal, and not behind it.
  const inSight = (page, at) => page.waitForFunction((at) => { scrollTo(0, at); const { left, top, width, height } = document.querySelector(".pan-invented span").getBoundingClientRect(); return scrollY >= at && document.elementFromPoint(left + width / 2, top + height / 2)?.closest(".pan-invented"); }, at);
  let advert, campaign, all;

  await openOn(t, { browser, context: phone.context, origin: company.address, path: HOME + "?rol=admin", ready }, async ({ page, api, writes }) => {
    all = await spent(page);
    for (const at of [1500, 0]) await inSight(page, at);
    await page.getByLabel("Cliente", { exact: true }).selectOption({ label: BAKERY });
    await page.waitForFunction((name) => [...document.querySelectorAll(".pan-list .pan-from")].every((one) => one.textContent.includes(name)), BAKERY);
    const { body } = await asked(page, "adverts?client=" + lumbre);
    assert.equal(await card(page).count(), body.adverts.length);
    assert.equal(body.adverts.reduce((sum, one) => sum + (one.spent ?? 0), 0), body.now.spent, "the total is the sum of the cards");
    assert.ok(await spent(page) < all);
    advert = body.adverts[0].id;
    assert.ok(body.adverts.every((one) => (one.spent ?? 0) <= body.adverts[0].spent), "the one that takes most of the money comes first");
    await card(page).first().getByText("Su campaña va mal").waitFor();

    await card(page).first().getByRole("link").click();
    const open = page.locator(".pan-open");
    await open.locator(".pan-verdict").waitFor();
    await page.waitForFunction(() => document.querySelector(".pan-big img")?.naturalWidth > 0);
    for (const at of [600, 0]) await inSight(page, at);
    assert.equal(await open.getByRole("heading", { level: 2 }).innerText(), body.adverts[0].text);
    assert.match((await open.innerText()).replace(/\s+/g, " "), /Tu máximo es 4,50 €.*un contacto puede costar 4,50 € como mucho/, "the maximum is the same figure everywhere");
    campaign = (await asked(page, "advert?id=" + advert)).body.campaign.id;

    // Taken away while she looks at it: the next thing that the page asks takes it from the screen, with its picture.
    const { version } = (await api("/api/admin/permisos")).body, others = body.clients.filter((id) => id !== lumbre);
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "rol", role: "admin", app: "adverts", action: "leer", clients: others }] })).status, 200);
    await page.evaluate(() => dispatchEvent(new Event("focus")));
    await page.getByText("Ese anuncio no está, o es de un cliente que no ves.").waitFor();
    for (const left of [BAKERY, lumbre, body.adverts[0].text]) assert.ok(!(await html(page)).includes(left), left);
    await open.getByRole("link", { name: "Anuncios" }).click();
    await card(page).first().waitFor();
    assert.ok(await spent(page) < all, "nor in the total");
    assert.deepEqual(writes, ["/api/admin/permisos"], "the panel only looks");
  });

  await openOn(t, { browser, context: phone.context, origin: company.address, path: HOME + "?rol=member", ready }, async ({ page }) => {
    await page.waitForFunction(() => [...document.querySelectorAll(".pan-plot")].filter((plot) => plot.querySelectorAll(".pan-day path").length > 30).length === 2);
    for (const left of [BAKERY, lumbre]) assert.ok(!(await html(page)).includes(left), left);
    assert.ok(await spent(page) < all);
    for (const path of ["advert?id=" + advert, "campaign?id=" + campaign, "picture?id=" + advert, "adverts?client=" + lumbre]) assert.equal((await asked(page, path)).status, 404, path);
    const { body } = await asked(page, "pictures?ids=" + advert);
    assert.ok(!(advert in body));
    // The pass of the portal ran out on its way, once: the page asks again, and nobody reads that it could not be read.
    let late = 0;
    await page.route(`**${API}adverts*`, (route) => late++ ? route.continue() : route.fulfill({ status: 401, json: { error: { code: "expired" } } }));
    await page.reload();
    await card(page).first().waitFor();
    assert.equal(late, 2);
    await page.unroute(`**${API}adverts*`);
    // An address that somebody sent: it says so, and shows the rest.
    await page.goto(`${company.address}${HOME}?client=${lumbre}&advert=${advert}`);
    await page.getByText("Ese anuncio no está, o es de un cliente que no ves.").waitFor();
    assert.ok(!(await html(page)).includes(BAKERY));
  });
});

test("a client that was taken away goes from an open page, whatever else fails at the same time", { skip: phone ? false : "no browser is installed", timeout: 120_000 }, async (t) => {
  const browser = await phone.launch();
  t.after(() => browser.close());
  const company = await start({ day: () => "2026-12-29" }), { lumbre, brizal, timon } = await prepareAgency(company);
  t.after(company.close);
  await openOn(t, { browser, context: phone.context, origin: company.address, path: "/panel-de-anuncios/?rol=admin", ready: ".pan-card" }, async ({ page, api }) => {
    const NAMES = "**/api/bff/v1/my-clients", SESSION = "**/auth/session", LIST = "**/api/panel-de-anuncios/v1/adverts*", REGISTRY = "/api/admin/client-registry";
    const fails = (address) => page.route(address, (route) => route.fulfill({ status: 503, json: {} })), back = () => page.evaluate(() => dispatchEvent(new Event("focus")));
    const give = async (clients) => {
      const { version } = (await api("/api/admin/permisos")).body;
      assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "rol", role: "admin", app: "adverts", action: "leer", clients }] })).status, 200);
    };
    const there = (yes) => page.waitForFunction(([yes, ...signs]) => { const html = document.querySelector(".pan-page").innerHTML; return signs.every((sign) => html.includes(sign) === yes); }, [yes, lumbre, BAKERY]);
    await there(true);

    // The names cannot be read. The list was: it counts, and the names of the others stay.
    await fails(NAMES);
    await give([brizal, timon]);
    await back();
    await there(false);
    await page.getByText("No se han podido leer los nombres de los clientes.").waitFor();
    assert.ok(await page.locator(".pan-card").filter({ hasText: "Cocinas Brizal" }).count() > 0);
    // Nor does it close the panel to whoever opens it then.
    await page.reload();
    await page.locator(".pan-card").filter({ hasText: "Sin nombre" }).first().waitFor();
    await page.unroute(NAMES);
    await give("*");
    await back();
    await there(true);

    // The last one that this person had is archived, and who they are cannot be read.
    await give([lumbre]);
    await back();
    await page.waitForFunction((bakery) => [...document.querySelectorAll(".pan-list .pan-card")].every((card) => card.dataset.client === bakery), lumbre);
    const { version } = (await api(REGISTRY)).body.clients.find(({ id }) => id === lumbre), archived = await api(REGISTRY + "/" + lumbre, "PATCH", { version, state: "archived" });
    assert.equal(archived.status, 200);
    await fails(SESSION);
    await back();
    await there(false);
    await page.getByText("No tienes ningún cliente en activo").waitFor();
    await page.unroute(SESSION);
    assert.equal((await api(REGISTRY + "/" + lumbre, "PATCH", { version: archived.body.version, state: "active" })).status, 200);
    await give("*");
    await back();
    await there(true);

    // One question is never answered. The next one comes at its time, five minutes later at most.
    await page.clock.install();
    await page.reload();
    await there(true);
    let asked = 0;
    // The route stays: without any, WebKit lets go the one that was held.
    await page.route(LIST, (route) => asked++ ? route.continue() : null);
    while (!asked) { await back(); await page.waitForTimeout(100); }
    await give([brizal, timon]);
    await there(true);
    await page.clock.fastForward(31_000);
    await page.getByText("No se ha podido poner al día lo que ves.").waitFor();
    assert.equal(asked, 1);
    await page.clock.fastForward(270_000);
    await there(false);
  });
});
