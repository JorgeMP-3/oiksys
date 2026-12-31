// What somebody has just pressed is kept or dropped, and never lost while the page says that it is done: they sign out, they leave with
// the first read still on its way, or they sign out in another tab. In Inicio and in the page of a client, with the real portal and
// the real applications.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, homeReady, openOn, patient } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), CLIENT = "Obrador Lumbre", POSTER = "Cartel de Reyes", HOURS = "Horario de enero", MARA = "Mara Valle", ANSWERS = "POST /api/campanas/v1/inicio", OUT = "/auth/logout";
// After the installation is there: it reads it.
const { OWNER } = await import("../test-support/tools.mjs");

for (const { name, launch, context } of browsers(["computer"])) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, company, client;
  before(async () => { [company, browser] = await Promise.all([start(), launch()]); await firstWeek(company); [{ id: client }] = await company.db.query("SELECT id FROM oiksys_clients WHERE name = $1", [CLIENT]); });
  after(async () => { await browser?.close(); await company?.close(); });

  const open = (title, who, use) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async (tools) => {
    const named = (what, at) => at.getByRole("button", { name: what, exact: true }), layer = (page) => page.locator(".ok-layer[open]");
    const go = async (page, where) => { await page.goto(company.address + (where === "home" ? "/next/" : "/next/clientes/?cliente=" + client)); await (where === "home" ? homeReady(page) : page.locator("#ok-client-title").waitFor()); };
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
      // The page goes to the sign-in by itself, and whoever goes somewhere else meanwhile would find it in the way.
      await Promise.all([page.waitForResponse((answer) => answer.url().endsWith(OUT)), page.waitForEvent("load"), page.locator("[data-ok-logout]:visible").first().click()]);
    };
    /** What is decided of the version of a piece that there is now, and how many times. */
    const decided = (piece) => { const { id } = company.gallery.prepare("SELECT id FROM pieces WHERE name = ?").get(piece); const now = company.pieces.find(id); return [now.what ?? null, company.gallery.prepare("SELECT count(*) n FROM decisions WHERE piece = ? AND n = ?").get(id, now.n).n]; };
    /** What has come to the server, from any tab and also from a page that had gone. */
    const answers = () => company.received.splice(0).filter((one) => one === ANSWERS).length;
    await use({ ...tools, answers, named, layer, go, large, signOut, decided });
  }));

  open("whoever takes a contact away, or keeps what their agent proposed, and signs out, finds it done", "dueno", async ({ page, named, signOut, writes }) => {
    const contact = randomUUID(), proposed = randomUUID(), { db } = company, now = Date.now(), at = `${company.address}/next/clientes/?cliente=${client}`, failed = [];
    await db.run("INSERT INTO oiksys_client_contacts (id, client_id, version, name, phone, created_at, person, at) VALUES ($1, $2, 1, $3, '600 000 002', $4, $5, $4)", [contact, client, MARA, now - 4_000, OWNER]);
    await db.run("INSERT INTO oiksys_proposed_texts (id, client_id, person, connection, program, at, place, title, body) VALUES ($1, $2, $3, $4, 'Ejemplo', $5, 1, 'Las llamadas', 'Por la tarde.')", [proposed, client, OWNER, randomUUID(), now - 60_000]);
    page.on("response", (answer) => answer.request().method() !== "GET" && answer.status() >= 300 && failed.push(answer.url()));
    await page.goto(at);
    await page.waitForLoadState("networkidle");
    await page.locator(".ok-cl-person", { hasText: MARA }).hover();
    await named(`Cambiar los datos de ${MARA}`, page).click();
    await page.waitForTimeout(700);
    await named("Quitar", page.locator(".ok-ask")).click();
    await page.locator(".ok-done", { hasText: MARA }).waitFor();
    await signOut(page);
    assert.deepEqual([writes.splice(0), await db.query("SELECT id FROM oiksys_client_contacts WHERE id = $1", [contact])], [[`/api/bff/v1/clients/${client}/contacts/${contact}`, OUT], []]);
    await page.goto(company.address + "/__entrar?quien=dueno");
    await page.goto(at + "&propuestas=1");
    await page.locator(".ok-pt").waitFor();
    // What has just come has to be read before a press counts, and each answer that arrives counts as new.
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1_000);
    await page.getByRole("button", { name: /^Sí, guardarlo/ }).first().click();
    await page.locator(".ok-done", { hasText: "Las llamadas" }).waitFor();
    await signOut(page);
    assert.deepEqual([writes.length, writes.at(-1), (await db.query("SELECT outcome FROM oiksys_proposed_texts WHERE id = $1", [proposed]))[0].outcome, failed], [2, OUT, "kept", []]);
  });

  open("signing out in another tab drops what waited in the others, and nothing is sent afterwards", "bea", async ({ page, named, layer, go, large, signOut, decided, answers }) => {
    const [one, two] = await Promise.all([page.context().newPage(), page.context().newPage()]);
    await Promise.all([go(page, "home"), go(one, "home"), go(two, "client")]);
    await Promise.all([large(one, "home", HOURS), large(two, "client", POSTER)]);
    answers();
    for (const tab of [one, two]) { await named("Aprobar", layer(tab)).click(); await named("Deshacer", layer(tab)).waitFor(); }
    await signOut(page);
    await Promise.all([one, two].map((tab) => layer(tab).waitFor({ state: "detached" })));
    await page.waitForTimeout(6_300);
    assert.deepEqual([answers(), decided(HOURS), decided(POSTER)], [0, [null, 0], [null, 0]]);
  });

  open("with the first read late nothing can be approved yet, and then whoever approves and leaves at once has approved it once", "bea", async ({ page, named, layer, go, large, decided, answers }) => {
    // A page that could not read it in 15 s lets them approve: the sending asks for it again. Here it only takes long.
    await patient(page);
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
      assert.deepEqual([answers(), decided(piece)[1]], [0, 0]);
      await large(page, where, piece);
      await yes.click();
      await named("Deshacer", layer(page)).waitFor();
      await page.goto(company.address + "/next/ayuda/", { waitUntil: "commit" });
      for (let left = 200; left && !decided(piece)[1]; left--) await page.waitForTimeout(100);
      await page.waitForLoadState();
      assert.deepEqual([answers(), ...decided(piece)], [1, "approve", 1], where);
    }
  });
});
