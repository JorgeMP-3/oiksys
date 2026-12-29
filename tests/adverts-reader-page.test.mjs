import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithAdverts, prepareAgency } from "../test-support/company-with-adverts.mjs";
import { inventedMeta } from "../test-support/invented-meta.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithAdverts({ after });
const phone = browsers(["phone"]).find(one => one.launch);
const home = "/panel-de-anuncios/", output = process.env.OIKSYS_TEST_PICTURES;
const capture = async (page, name) => {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  if (output) await page.screenshot({ path: output + "/" + name + ".png" });
};

test("on a phone the administrator connects the invented account and orders a read", { skip: phone ? false : "no browser is installed" }, async t => {
  const { address, key, fixture } = await inventedMeta(t);
  const company = await start({ address });
  t.after(company.close);
  const { lumbre, timon } = await prepareAgency(company);
  const browser = await phone.launch();
  t.after(() => browser.close());
  const options = { browser, context: phone.context, origin: company.address, ready: '[data-waiting="account"]' };
  let id;
  await openOn(t, { ...options, path: home + "?rol=admin" }, async ({ page, api }) => {
    await page.getByText(/Aún no se ha leído ninguna cuenta de Meta/).waitFor();
    await capture(page, "before-reading");
    await page.getByRole("link", { name: "Lectura de Meta" }).click();
    await page.getByLabel("Número de cuenta de Meta").fill("100");
    await page.locator(".way select").first().selectOption(lumbre);
    await page.getByRole("button", { name: "Asignar cuenta" }).click();
    await page.locator(".way-key").waitFor();
    await page.evaluate(value => { document.querySelector(".way-key").value = value; }, key);
    await page.getByRole("button", { name: "Conectar", exact: true }).click();
    await page.getByText("Clave comprobada y guardada.").waitFor();
    assert.equal(await page.locator(".way-key").inputValue(), "");
    await fixture({ mode: "expired" });
    await page.getByRole("button", { name: "Leer ahora" }).click();
    await page.getByText(/Meta ya no acepta la clave/).waitFor();
    await fixture({ mode: "complete" });
    await page.getByRole("button", { name: "Leer ahora" }).click();
    await page.getByText(/Lectura manual.*Completada/).waitFor();
    await page.evaluate(() => scrollTo(0, 0));
    await capture(page, "administracion");
    await page.getByRole("link", { name: "Ir a la aplicación" }).click();
    const card = page.locator('.pan-card[data-id^="meta-"][data-id$="-401"]');
    await card.waitFor();
    id = await card.getAttribute("data-id");
    await card.getByRole("link").click();
    await page.waitForFunction(() => document.querySelector(".pan-big img")?.naturalWidth === 400);
    await page.locator(".pan-open .pan-figure").waitFor();
    await capture(page, "marta");
    await fixture({ mode: "missing" });
    const result = await api("/api" + home + "_key/read", "POST");
    assert.equal(result.body.manual.state, "read");
    await page.reload();
    await page.locator(".pan-open").getByText(/Meta no lo devuelve desde el/).waitFor();
    await capture(page, "absent");
  });
  await openOn(t, { ...options, path: home + "?rol=member" }, async ({ page, api }) => {
    await page.getByText("Todavía no hay anuncios para ti.").waitFor();
    assert.doesNotMatch(await page.locator(".pan-page").innerText(), /cuenta de Meta|Lumbre|Brizal|Timón|Ningún anuncio gastó/);
    assert.equal(await page.getByRole("link", { name: "Lectura de Meta" }).count(), 0);
    assert.equal(await page.locator('.pan-card[data-id^="meta-"]').count(), 0);
    assert.equal((await api("/api" + home + "v1/advert?id=" + id)).status, 404);
    assert.equal((await api("/api" + home + "_key/me")).status, 403);
    await capture(page, "luis");
  });
  const { ANA } = await import("../test-support/tools.mjs");
  await company.db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [ANA]);
  await company.db.run("UPDATE permisos_rol SET clients=$1 WHERE role='admin' AND app='adverts'", [JSON.stringify([timon])]);
  await openOn(t, { ...options, path: home + "_key/?rol=member", ready: ".way .ok-card" }, async ({ page }) => {
    await page.getByText(/No tienes acceso al cliente/).waitFor();
    assert.equal(await page.locator(".way button, .way input, .way select").count(), 0);
    assert.ok(!/Lumbre|100|Completada/.test(await page.locator(".way").innerText()));
    await capture(page, "limited");
  });
});
