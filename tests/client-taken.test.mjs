// A client is taken away from somebody who has something of it open, in Inicio, in the page of the client or from the search: when they
// come back to the tab nothing of what they had read stays, on the screen or in the tab, and what they were writing does. What somebody
// else has only decided is another thing. With the real portal and the real applications.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn, patient } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), CLIENT = "Obrador Lumbre", POSTER = "Cartel de Reyes", HOURS = "Horario de enero", MARA = "Mara Valle", PHONE = "600 000 902", NOTE = "Encargos de roscón", OWN = "Lo que yo escribía";
// After the installation is there: it reads it.
const { OWNER } = await import("../test-support/tools.mjs");

for (const { name, launch, context } of browsers(["computer"])) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, company, client, others, permit;
  before(async () => {
    [company, browser] = await Promise.all([start(), launch()]);
    await firstWeek(company);
    const { db, address } = company, rows = await db.query("SELECT id, name FROM oiksys_clients"), [{ user_id: bea }] = await db.query("SELECT user_id FROM identities WHERE name = 'Bea Soto'");
    client = rows.find((one) => one.name === CLIENT).id;
    await db.run("INSERT INTO oiksys_client_contacts (id, client_id, version, name, phone, created_at, person, at) VALUES ($1, $2, 1, $3, $4, $5, $6, $5)", [randomUUID(), client, MARA, PHONE, Date.now() - 4_000, OWNER]);
    const cookie = (await fetch(address + "/__entrar?quien=dueno", { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; "), { csrf_token: token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
    const call = async (method, body) => (await fetch(address + "/api/admin/permisos", { method, headers: { cookie, "content-type": "application/json", "x-csrf-token": token }, body: body && JSON.stringify(body) })).json();
    permit = async (clients, app = "clientes") => { const { version } = await call("GET"); assert.ok((await call("PUT", { version, changes: [{ kind: "persona", user_id: bea, app, action: "leer", clients }] })).version); };
    others = rows.map(({ id }) => id).filter((id) => id !== client);
  });
  after(async () => { await browser?.close(); await company?.close(); });

  const open = (title, use) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=bea", ready: "main" }, async (tools) => {
    const { page } = tools, named = (what, at = page) => at.getByRole("button", { name: what, exact: true }), layer = page.locator(".ok-layer[open]"), form = page.locator(".ok-ask");
    const go = async (path) => { await page.goto(company.address + path); await page.waitForLoadState("networkidle"); };
    const back = () => page.evaluate(() => { dispatchEvent(new Event("focus")); });
    /** Somebody comes back after more than a minute out of sight. */
    const late = () => page.evaluate(() => {
      const hidden = (value) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => value }); document.dispatchEvent(new Event("visibilitychange")); }, now = Date.now;
      hidden(true);
      const then = now() + 70_000;
      Date.now = () => then;
      hidden(false);
      Date.now = now;
    });
    /** What of the client is on the screen, in its fields and in the tab. */
    const left = () => page.evaluate((all) => { const has = (text) => all.filter((one) => text.includes(one)); return [has(document.body.innerText), has([...document.querySelectorAll("input, textarea")].map(({ value }) => value).join("\n")), has(Object.values(sessionStorage).join("\n"))]; }, [CLIENT, POSTER, MARA, PHONE, NOTE, OWN]);
    const large = async (lead) => { await named("Verlo en grande", lead).first().click(); await layer.locator(".ok-layer-pics img").last().evaluate((img) => img.decode()); };
    /** The poster, in the list of the search, over the page of another client. */
    const find = async () => {
      await go(`/next/clientes/?cliente=${others[0]}`);
      await page.keyboard.press("/");
      await page.locator("[data-ok-search-input]").fill("cartel reyes");
      const option = page.locator(".ok-search-option", { hasText: POSTER });
      await option.waitFor();
      return option;
    };
    // A press on the one that is in front already opens it.
    const bring = async (row) => { if (await row.getAttribute("aria-current") !== "true") await row.click(); };
    await patient(page);
    await permit("*");
    await use({ ...tools, named, layer, form, go, back, late, left, large, find, take: () => permit(others), home: async (piece = POSTER) => { await go("/next/"); await bring(page.locator(".ok-turn .ok-row-main", { hasText: piece }).first()); await page.locator(".ok-lead").getByRole("heading", { name: piece }).first().waitFor(); await large(page.locator(".ok-lead")); }, there: async () => { await go(`/next/clientes/?cliente=${client}`); await large(page.locator(".ok-cl-lead")); } });
  }));

  open("a piece in large closes, wherever it was opened, on coming back at once or after a while", async ({ page, layer, back, late, left, take, home, there, find }) => {
    // Whose it is is seen as in the list: with its logo.
    const search = async () => { await (await find()).click(); await layer.waitFor(); assert.ok(await layer.locator(".ok-layer-client .ok-logo img").evaluate((img) => img.decode().then(() => img.naturalWidth > 0))); }, application = () => permit(others, "campaigns");
    for (const [where, begin, comes, leave = take] of [["Inicio", home, back], ["the page of the client", there, back], ["the search", search, back], ["the search, and only the application", search, back, application], ["Inicio, after a while", home, late]]) {
      await permit("*");
      await begin();
      assert.ok((await left())[0].includes(POSTER), where);
      // With everything as it was, coming back changes nothing.
      if (comes === back) { await back(); await page.waitForTimeout(1_200); assert.equal(await layer.count(), 1, where); }
      await leave();
      await comes();
      await layer.waitFor({ state: "detached" });
      // The page behind reads its own list at the same time.
      await page.waitForFunction((names) => !names.some((name) => document.body.innerText.includes(name)), [CLIENT, POSTER]);
      assert.deepEqual(await left(), [[], [], []], where);
      if (leave === application) await permit("*", "campaigns");
    }
  });

  open("what the search had found leaves the list on coming back, and does not open if it is pressed before", async ({ page, layer, back, left, take, find }) => {
    for (const act of [back, (option) => option.click()]) {
      await permit("*");
      const option = await find();
      await take();
      await act(option);
      await option.waitFor({ state: "detached" });
      // The page behind has the client in its list until somebody comes back to it.
      if (act !== back) await back();
      await page.waitForFunction((names) => !names.some((name) => document.body.innerText.includes(name)), [CLIENT, POSTER]);
      assert.deepEqual([await layer.count(), await page.locator("[data-ok-search-layer]").evaluate((one) => one.open), await left()], [0, true, [[], [], []]]);
    }
  });

  open("one that somebody else has decided stays in front of whoever still has its client, while the page has it", async ({ page, layer, home, there, back, late }) => {
    for (const [piece, begin, after] of [[HOURS, home, 0], [POSTER, there, 1]]) {
      await begin(piece);
      const { id } = company.gallery.prepare("SELECT id FROM pieces WHERE name = ?").get(piece), { n } = company.pieces.find(id);
      company.pieces.decide({ id, n, key: randomUUID(), decision: "approve" }, OWNER);
      await back();
      await page.waitForTimeout(1_500);
      assert.equal(await layer.getByRole("heading", { name: piece }).count(), 1, piece);
      // After a while Inicio cannot say that it is still there, and the page of the client can: it is one of its works.
      await late();
      await page.waitForTimeout(300);
      await page.locator("body:not([data-ok-covered])").waitFor();
      assert.equal(await layer.count(), after, piece);
    }
  });

  open("of one that was withdrawn nothing stays in front once its application has said so, and the others of its client do", async ({ page, layer, home, back, quiet }) => {
    const db = company.pieces, { id: poster } = company.gallery.prepare("SELECT id FROM pieces WHERE name = ?").get(POSTER), { made_by: uploader, picture } = db.find(poster), [{ width, height }] = db.detail(poster, uploader, { edit: new Set(), approve: new Set() }).versions;
    const upload = (name, due) => { const one = { id: randomUUID(), picture: randomUUID() }; db.keep({ id: one.picture, client, small: { bytes: db.small(picture) }, picture: { bytes: db.picture(picture), width, height } }, uploader); db.make({ ...one, client, name, due, file: name + ".psd" }, uploader); return one.id; };
    const today = company.visits.today(), sign = upload("Rótulo", today), last = upload("Tarjeta", "2027-03-01"), title = layer.getByRole("heading", { name: "Rótulo" }), pictures = layer.locator(".ok-layer-pics img");
    await home("Rótulo");
    db.withdraw({ id: last, n: 1 }, uploader);
    await back();
    // Until it has read again: with the machine full, that reading would find the other one withdrawn too, before anybody approves it.
    await page.waitForTimeout(1_200);
    await quiet();
    assert.deepEqual([await title.count(), await pictures.count()], [1, 1]);
    await layer.getByRole("button", { name: "Aprobar" }).first().click();
    db.withdraw({ id: sign, n: 1 }, uploader);
    await layer.getByText("Quien subió la pieza la ha retirado. No se ha enviado nada.").first().waitFor();
    assert.deepEqual([await title.count(), await pictures.count(), await layer.getByRole("button", { name: "Aprobar" }).count(), await layer.getByRole("link", { name: "Abrir en Campañas" }).count()], [1, 0, 0, 0]);
    // The next one is a press away.
    await layer.locator(".ok-layer-next").click();
    await title.waitFor({ state: "detached" });
    await pictures.last().evaluate((img) => img.decode());
  });

  open("a form closes with the client, and only what they were writing stays in the tab", async ({ page, form, go, back, left, named, take }) => {
    const at = `/next/clientes/?cliente=${client}`, correct = async () => { await page.locator(".ok-cl-person", { hasText: MARA }).hover(); await named(`Cambiar los datos de ${MARA}`).click(); await form.waitFor(); };
    await go(at);
    await correct();
    await form.getByLabel("Nombre", { exact: true }).fill(OWN);
    await take();
    await back();
    await form.waitFor({ state: "detached" });
    await page.locator(".ok-cl").waitFor({ state: "detached" });
    assert.deepEqual(await left(), [[], [], [OWN]]);
    await permit("*");
    await go(at);
    await correct();
    assert.deepEqual([await form.getByLabel("Nombre", { exact: true }).inputValue(), await form.getByLabel(/^Teléfono/).inputValue()], [OWN, PHONE]);
    await page.keyboard.press("Escape");
    // So does the one of a note that is being corrected.
    const more = named(`Más acciones: ${NOTE}`);
    // A menu closes when what is under it moves.
    await more.scrollIntoViewIfNeeded();
    await page.waitForTimeout(100);
    await more.click();
    await page.getByRole("menuitem", { name: "Cambiar", exact: true }).click();
    await form.waitFor();
    await take();
    await back();
    await form.waitFor({ state: "detached" });
    await page.locator(".ok-cl").waitFor({ state: "detached" });
    assert.deepEqual((await left()).slice(0, 2), [[], []]);
  });
});
