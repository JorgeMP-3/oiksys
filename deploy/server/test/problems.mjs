// One isolated --lab host with no application. A member tells a problem from a phone, the owner finds it on a computer, answers
// and solves it, and the member reads the answer. The owner, the member and the guest came through the normal invitation flow.
import assert from "node:assert/strict";
import { webkit, devices } from "playwright-core";
import { png } from "../../../test-support/problems-cases.mjs";

const TITLE = "No me deja guardar el teléfono de una ficha", ANSWER = "Ya está arreglado. Prueba otra vez.", LIST = "/next/guias/?ver=problemas", API = "/api/problems/v1";
const status = (page, path, body) => page.evaluate(async ([path, body]) => {
  const headers = body && { "content-type": "application/json", "x-csrf-token": (await (await fetch("/auth/session")).json()).csrf_token };
  return (await fetch(path, body && { method: "POST", headers, body: JSON.stringify(body) })).status;
}, [path, body]);
const read = (page, path) => page.evaluate(async (path) => (await fetch(path)).json(), path);

export async function problems({ admin, employee, guest, origin, newPage, invite, enroll, database, pictures, step }) {
  step("bring the session of the member to a phone");
  const engine = await webkit.launch();
  try {
    const context = await engine.newContext({ ...devices["iPhone 13"], locale: "es-ES", ignoreHTTPSErrors: true, storageState: await employee.context().storageState() }), phone = await context.newPage();
    phone.setDefaultTimeout(60000);
    const shot = (page, name) => page.screenshot({ path: `${pictures}/problem-${name}.png` });
    const go = async (page, path) => { await page.goto(origin + path); await page.locator('.ok-list-area:not([aria-busy="true"])').waitFor({ state: "attached" }); };
    const row = (page) => page.locator(".ok-row", { hasText: TITLE }), form = phone.locator("dialog[open]");

    step("tell a problem with a picture, and lose the answer");
    await go(phone, "/next/");
    await phone.goto(origin + "/next/todo/");
    // It is in the menu of one's own face, above, on every page.
    await phone.locator("[data-ok-who]:visible summary").tap();
    await phone.getByRole("link", { name: /^Contar un problema/ }).tap();
    await form.getByLabel("Qué ha pasado").fill(TITLE);
    await form.getByLabel("Más detalle, si ayuda").fill("Pulso Guardar y no pasa nada.");
    await form.locator('input[type="file"]').setInputFiles({ name: "capture.png", mimeType: "image/png", buffer: png({ width: 1600, height: 3200 }) }); // Twice the dots that are kept.
    await form.getByRole("img", { name: "La captura que se enviará" }).waitFor();
    let arrived;
    await phone.route(origin + API, async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      arrived = (await route.fetch()).status();
      await route.abort();
    });
    await form.getByRole("button", { name: "Enviar" }).tap();
    await form.getByText("No se sabe si ha llegado.").waitFor();
    assert.equal(arrived, 201);
    await phone.unroute(origin + API);
    await shot(phone, "1-lost");
    await form.getByRole("button", { name: "Enviar" }).tap();
    await phone.locator(".ok-done").getByText(TITLE).waitFor();
    const { items } = await read(phone, API), [{ id }] = items;
    assert.equal(items.length, 1, "It is there twice");
    await shot(phone, "2-told");
    console.log("A member told a problem from a phone, and sending again after losing the answer kept one");

    step("nobody else reads it");
    await invite("Nora Taller", "nora@workshop.test", "member");
    const other = await enroll("nora@workshop.test"), nobody = await newPage();
    await nobody.goto(origin + "/");
    const { messages: [{ id: first, picture }] } = (await read(phone, `${API}/${id}`)).item, asks = [[`${API}/${id}`], [picture.src], [`${API}/${id}/messages`, { request_id: crypto.randomUUID(), revision: 1, text: "x", picture: null, state: null }], [`${API}/${id}/seen`, { last: first }], [`${API}/${id}/delete`, { revision: 1 }]];
    // Without a session there is no key to write with, and that is said first.
    for (const [who, page, expected] of [["another member", other, [404]], ["the guest", guest, [403]], ["nobody", nobody, [401, 403]]])
      for (const [path, body] of asks) assert.ok(expected.includes(await status(page, path, body)), `${who}: ${path.replace(id, "ID")}`);
    assert.deepEqual((await read(other, API)).items, []);
    assert.equal(await status(phone, picture.src), 200);
    console.log("Another member, a guest and nobody could not read it, see its picture or change it");

    step("the owner finds it in Inicio, answers and solves it");
    await go(admin, "/next/");
    await row(admin).getByText("Lo cuenta Sol Taller").waitFor();
    await shot(admin, "3-inicio");
    await go(admin, `${LIST}&abrir=${id}`);
    const image = admin.locator(".ok-said-picture img");
    await image.evaluate((image) => image.decode());
    assert.equal(await image.evaluate((image) => image.naturalWidth), 1131, "Not drawn again at its size");
    await admin.getByLabel("Contestar a Sol Taller").fill(ANSWER);
    await shot(admin, "4-answer");
    await admin.getByRole("button", { name: "Está resuelto" }).click();
    await admin.locator(".ok-state-word", { hasText: "Resuelto" }).waitFor();
    await go(admin, "/next/");
    assert.equal(await row(admin).count(), 0);

    step("the member reads the answer");
    await go(phone, "/next/?ver=llegado");
    await row(phone).getByText("lo da por resuelto").waitFor();
    await shot(phone, "5-avisos");
    await go(phone, LIST);
    const seen = phone.waitForResponse("**/seen");
    await row(phone).locator(".ok-row-main").tap();
    assert.equal((await seen).status(), 200);
    await phone.locator(".ok-said[data-fresh]").getByText(ANSWER).waitFor();
    await shot(phone, "6-seen");
    assert.deepEqual((await read(phone, API + "/home")).items, []);
    assert.equal(database("SELECT count(*) FROM problems"), "1");
    console.log("The owner found it in Inicio, answered and solved it, and the member read the answer");
  } finally { await engine.close(); }
}
