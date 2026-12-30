// What somebody has just pressed is kept or dropped, and never lost while the page says that it is done: they sign out, they leave with
// the first read still on its way, or they sign out in another tab. In Inicio and in the page of a client, with the real portal and
// the real applications.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), CLIENT = "Obrador Lumbre", POSTER = "Cartel de Reyes", HOURS = "Horario de enero", MARA = "Mara Valle", ANSWERS = "/api/campanas/v1/inicio", OUT = "/auth/logout";
// After the installation is there: it reads it.
const { OWNER } = await import("../test-support/tools.mjs");

for (const { name, launch, context } of browsers(["computer"])) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, company, client;
  before(async () => { [company, browser] = await Promise.all([start(), launch()]); await firstWeek(company); [{ id: client }] = await company.db.query("SELECT id FROM oiksys_clients WHERE name = $1", [CLIENT]); });
  after(async () => { await browser?.close(); await company?.close(); });

  const open = (title, who, use) => test(title, { timeout: 100_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async (tools) => {
    // The browser says nothing outside of what leaves with a page: each page writes down what it sends, where the next one finds it.
    await tools.page.context().addInitScript(() => {
      const own = globalThis.fetch;
      globalThis.fetch = (url, o) => { if (o?.method && o.method !== "GET") localStorage.setItem("test:sent", `${localStorage.getItem("test:sent") ?? ""} ${new URL(url, location.href).pathname}`); return own(url, o); };
    });
    const sent = (page) => page.evaluate(() => { const all = (localStorage.getItem("test:sent") ?? "").split(" ").filter(Boolean); localStorage.removeItem("test:sent"); return all; });
    const named = (what, at) => at.getByRole("button", { name: what, exact: true }), layer = (page) => page.locator(".ok-layer[open]");
    const go = async (page, where) => { await page.goto(company.address + (where === "home" ? "/next/" : "/next/clientes/?cliente=" + client)); await page.locator(where === "home" ? '.ok-turns[aria-busy="false"]' : "#ok-client-title").first().waitFor(); };
    /** A piece in large, with its picture seen. */
    const large = async (page, where, piece) => {
      const lead = page.locator(where === "home" ? ".ok-lead" : ".ok-cl-lead");
      if (where === "home") await page.locator(".ok-turn .ok-row-main", { hasText: piece }).first().click();
      await lead.getByRole("heading", { name: piece }).first().waitFor();
      await named("Verlo en grande", lead).click();
      await layer(page).locator(".ok-layer-pics img").last().evaluate((img) => img.decode());
    };
    const signOut = async (page) => {
      await page.locator("[data-ok-who] summary:visible").first().click();
      await Promise.all([page.waitForResponse((answer) => answer.url().endsWith(OUT)), page.locator("[data-ok-logout]:visible").first().click()]);
    };
    /** What is decided of the version of a piece that there is now, and how many times. */
    const decided = (piece) => { const { id } = company.gallery.prepare("SELECT id FROM pieces WHERE name = ?").get(piece); const now = company.pieces.find(id); return [now.what ?? null, company.gallery.prepare("SELECT count(*) n FROM decisions WHERE piece = ? AND n = ?").get(id, now.n).n]; };
    await use({ ...tools, sent, named, layer, go, large, signOut, decided });
  }));

  open("whoever takes a contact away, or keeps what their agent proposed, and signs out, finds it done", "dueno", async ({ page, named, signOut, sent }) => {
    const contact = randomUUID(), proposed = randomUUID(), { db } = company, now = Date.now(), at = `${company.address}/next/clientes/?cliente=${client}`, failed = [];
    await db.run("INSERT INTO oiksys_client_contacts (id, client_id, version, name, phone, created_at, person, at) VALUES ($1, $2, 1, $3, '600 000 002', $4, $5, $4)", [contact, client, MARA, now - 4_000, OWNER]);
    await db.run("INSERT INTO oiksys_proposed_texts (id, client_id, person, connection, program, at, place, title, body) VALUES ($1, $2, $3, $4, 'Ejemplo', $5, 1, 'Las llamadas', 'Por la tarde.')", [proposed, client, OWNER, randomUUID(), now - 60_000]);
    page.on("response", (answer) => answer.request().method() !== "GET" && answer.status() >= 300 && failed.push(answer.url()));
    await page.goto(at);
    await page.locator(".ok-cl-person", { hasText: MARA }).hover();
    await named(`Cambiar los datos de ${MARA}`, page).click();
    await page.waitForTimeout(700);
    await named("Quitar", page.locator(".ok-ask")).click();
    await page.locator(".ok-done", { hasText: MARA }).waitFor();
    await signOut(page);
    await page.goto(company.address + "/__entrar?quien=dueno");
    assert.deepEqual([await sent(page), await db.query("SELECT id FROM oiksys_client_contacts WHERE id = $1", [contact])], [[`/api/bff/v1/clients/${client}/contacts/${contact}`, OUT], []]);
    await page.goto(at + "&propuestas=1");
    await page.locator(".ok-pt").waitFor();
    await page.waitForTimeout(1_000);
    await page.getByRole("button", { name: /^Sí, guardarlo/ }).first().click();
    await page.locator(".ok-done", { hasText: "Las llamadas" }).waitFor();
    await signOut(page);
    await page.goto(company.address + "/__entrar?quien=dueno");
    const writes = await sent(page);
    assert.deepEqual([writes.length, writes.at(-1), (await db.query("SELECT outcome FROM oiksys_proposed_texts WHERE id = $1", [proposed]))[0].outcome, failed], [2, OUT, "kept", []]);
  });

  open("signing out in another tab drops what waited in the others, and nothing is sent afterwards", "bea", async ({ page, named, layer, go, large, signOut, decided, sent }) => {
    const [one, two] = await Promise.all([page.context().newPage(), page.context().newPage()]);
    await Promise.all([go(page, "home"), go(one, "home"), go(two, "client")]);
    await Promise.all([large(one, "home", HOURS), large(two, "client", POSTER)]);
    await sent(page);
    for (const tab of [one, two]) { await named("Aprobar", layer(tab)).click(); await named("Deshacer", layer(tab)).waitFor(); }
    await signOut(page);
    await Promise.all([one, two].map((tab) => layer(tab).waitFor({ state: "detached" })));
    await page.waitForTimeout(6_300);
    assert.deepEqual([await sent(page), decided(HOURS), decided(POSTER)], [[OUT], [null, 0], [null, 0]]);
  });

  open("with the first read late nothing can be approved yet, and then whoever approves and leaves at once has approved it once", "bea", async ({ page, named, layer, go, large, decided, sent }) => {
    for (const [where, piece] of [["home", HOURS], ["client", POSTER]]) {
      let arrive;
      const late = new Promise((resolve) => { arrive = resolve; }), hold = async (route) => { await late; await route.continue(); };
      await page.route("**/auth/session", hold);
      await go(page, where);
      await large(page, where, piece);
      const yes = named("Aprobar", layer(page));
      assert.equal(await yes.isDisabled(), true, where);
      arrive();
      // Taken back, whoever leaves sends nothing.
      await yes.click();
      await named("Deshacer", layer(page)).click();
      await yes.waitFor();
      await page.unroute("**/auth/session");
      await go(page, where);
      assert.deepEqual([await sent(page), decided(piece)[1]], [[], 0]);
      await large(page, where, piece);
      await yes.click();
      await named("Deshacer", layer(page)).waitFor();
      await page.goto(company.address + "/next/ayuda/", { waitUntil: "commit" });
      for (let left = 30; left && !decided(piece)[1]; left--) await page.waitForTimeout(100);
      await page.waitForLoadState();
      assert.deepEqual([(await sent(page)).filter((path) => path === ANSWERS).length, ...decided(piece)], [1, "approve", 1], where);
    }
  });
});
