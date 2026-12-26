// The to-dos that OikSys keeps, in the pages people work in and with the real portal behind: the example workshop, which
// has no Plane. What each person may do with each one is in work-storage.test.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { browsers, keyboard, openOn } from "../test-support/work-browser.mjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { startWorkshop } = await import("../deploy/workshop/server.mjs");
const LIST = "/api/work/v1/todos", CLIENT = "Librería Papel de Río";
let demo;
before(async () => { demo = await startWorkshop({ port: 0 }); });
after(() => demo?.close());

for (const { name, launch, context, wide } of browsers()) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  const open = (t, role, use, path = "/next/", own = context) => openOn(t, { browser, context: own, origin: demo.address, path: `${path}${path.includes("?") ? "&" : "?"}rol=${role}`, ready: ".ok-bar, .ok-side" }, use);
  const row = (page, title) => page.locator(".ok-row", { hasText: title }), option = (page, label) => page.getByRole(wide ? "menuitem" : "button", { name: label });
  /** What the server answers to the press, and not only that the row has moved. */
  const press = async (page, button, end, status = 200) => {
    const answer = page.waitForResponse((one) => new URL(one.url()).pathname.endsWith(end) && one.request().method() === "POST");
    await button.click();
    assert.equal((await answer).status(), status);
    return (await answer).json();
  };
  const write = async (page, title, pick = {}) => {
    await page.getByRole("button", { name: "Nuevo pendiente" }).first().click();
    await page.getByLabel("Qué hay que hacer").fill(title);
    for (const [label, value] of Object.entries(pick)) await page.locator(".ok-fill").getByLabel(label).selectOption({ label: value });
    return (await press(page, page.getByRole("button", { name: "Guardar pendiente" }), "/todos", 201)).item;
  };

  test("a to-do is written, put off, brought back, finished and taken back, and each step stays", (t) => open(t, "admin", async ({ page, api, origin }) => {
    const title = "Barnizar la mesa " + name, item = await write(page, title, { Cliente: CLIENT }), own = page.locator(`[data-key="todos:${item.id}"]`);
    await own.waitFor();
    await page.reload();
    await own.locator(".ok-row-main").click();
    await page.locator(".ok-panel-do").getByRole("button", { name: "Más tarde" }).click();
    await option(page, /En una semana/).click();
    await own.waitFor({ state: "detached" });
    // The page of its client says until when, also when it is the first one that is opened.
    await page.goto(`${origin}/next/clientes/?cliente=${item.client.id}`);
    await page.locator('[data-block="todos"] li', { hasText: title }).getByText(/^vuelve /).waitFor();
    await page.goto(origin + "/next/");
    await page.getByRole("link", { name: /Más tarde/ }).click();
    await own.getByRole("button", { name: "Traer ahora" }).click();
    await own.waitFor({ state: "detached" });
    await page.getByRole("link", { name: /Te toca/ }).click();
    await press(page, own.getByRole("button", { name: "Hecho" }), "/done");
    await own.waitFor({ state: "detached" });
    await press(page, page.getByRole("button", { name: "Deshacer" }), "/done");
    await own.waitFor();
    const { body } = await api(`${LIST}?client=${item.client.id}`);
    assert.equal(body.items.find((one) => one.id === item.id).revision, 3);
    await page.goto(origin + "/next/clientes/");
    await page.locator(".ok-client", { hasText: CLIENT }).getByRole("link").click();
    await page.locator('[data-block="todos"] li', { hasText: title }).waitFor();
  }));

  test("what one person gives, the other finishes, and it comes back to who gave it", async (t) => {
    const title = "Medir la barra " + name;
    await open(t, "admin", async ({ page }) => {
      await write(page, title, { "Quién lo hace": "Mateo Lino" });
      // It stays in sight of who gave it, with who has it, and it is not theirs to finish at a touch.
      await row(page, title).getByText("Mateo Lino").waitFor();
      assert.equal(await row(page, title).getByRole("button", { name: "Hecho" }).count(), 0);
    });
    await open(t, "carpentry", async ({ page, origin }) => {
      // Whoever wrote it decides alone that a private one is of a client: the form does not offer what the server refuses.
      await row(page, title).first().locator(".ok-row-main").click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      assert.equal(await option(page, "Borrar").count(), 0);
      await option(page, "Editar").click();
      assert.equal(await page.getByRole("dialog").getByLabel("Cliente").isDisabled(), true);
      await page.goto(origin + "/next/");
      await press(page, row(page, title).getByRole("button", { name: "Hecho" }), "/done");
      await row(page, title).waitFor({ state: "detached" });
      await page.getByRole("button", { name: /Ver lo hecho/ }).click();
      await page.getByText(title).first().waitFor();
    });
    await open(t, "admin", async ({ page }) => {
      assert.equal(await row(page, title).count(), 0, "it waits for nobody");
      await page.getByRole("link", { name: /Avisos/ }).first().click();
      await row(page, title).locator(".ok-row-main").click();
      await page.locator(".ok-panel").getByText("Mateo Lino").first().waitFor();
      await press(page, page.locator(".ok-panel").getByRole("button", { name: "Reabrir" }), "/done");
    });
    await open(t, "carpentry", ({ page }) => row(page, title).waitFor());
    // Only whoever asked for it deletes it.
    await open(t, "admin", async ({ page }) => {
      await row(page, title).locator(".ok-row-main").click();
      await page.getByRole("button", { name: "Más acciones" }).click();
      await option(page, "Borrar").click();
      await row(page, title).waitFor({ state: "detached" });
    });
  });

  test("the page of a client has the to-dos of everybody, and there they are added, corrected and finished", (t) => open(t, "admin", async ({ page, api }) => {
    const nobody = "Llamar por el cartel " + name, added = "Pedir las muestras " + name, client = page.locator(".ok-client", { hasText: CLIENT });
    await api(LIST, "POST", { title: nobody, client_id: await client.getAttribute("data-key"), due: null, assignee_id: null });
    await client.getByRole("link").click();
    const block = page.locator('[data-block="todos"]'), one = (title) => block.locator("li", { hasText: title });
    assert.match(await one(nobody).innerText(), /Sin asignar/);
    await page.getByLabel("Añadir un pendiente").fill(added);
    await press(page, block.getByRole("button", { name: "Añadir" }), "/todos", 201);
    assert.match(await one(added).innerText(), /Tú/);
    await one(added).getByRole("button", { name: "Más acciones" }).click();
    await option(page, "Editar").click();
    const box = page.getByRole("dialog");
    await box.getByLabel("Quién lo hace").selectOption({ label: "Mateo Lino" });
    await press(page, box.getByRole("button", { name: "Guardar" }), "/edit");
    await one(added).getByText("Mateo Lino").waitFor();
    await press(page, one(nobody).getByRole("button", { name: "Hecho" }), "/done");
    await one(nobody).waitFor({ state: "detached" });
  }, "/next/clientes/"));

  test("one that was written wrong is put right, and one that was not needed goes and comes back", (t) => open(t, "admin", async ({ page }) => {
    const title = "Hacer 5 patas " + name, right = "Hacer 4 patas " + name, choose = async (label) => { await page.getByRole("button", { name: "Más acciones" }).click(); await option(page, label).click(); };
    await write(page, title);
    await row(page, title).locator(".ok-row-main").press("Enter");
    await choose("Editar");
    const box = page.getByRole("dialog");
    await box.getByLabel("Qué hay que hacer").fill(right);
    await box.getByLabel("Cliente").selectOption({ label: CLIENT });
    await press(page, box.getByRole("button", { name: "Guardar" }), "/edit");
    await box.waitFor({ state: "detached" });
    assert.match(await row(page, right).innerText(), new RegExp(CLIENT));
    await choose("Borrar");
    await row(page, right).waitFor({ state: "detached" });
    await press(page, page.getByRole("button", { name: "Deshacer" }), "/todos", 201);
    await row(page, right).waitFor();
  }));

  for (const where of ["Inicio", "Clientes"]) test(`two people correct the same to-do and nothing of either is lost, in ${where}`, async (t) => {
    const title = `Cepillar el tablero ${where} ${name}`, theirs = title + ", por las dos caras", mine = title + ", solo por arriba", due = "2030-01-15";
    await open(t, "carpentry", ({ api: other }) => open(t, "admin", async ({ page, api }) => {
      const { id } = (await api("/api/bff/v1/my-clients")).body.clients.find((one) => one.name === CLIENT), { people } = (await api("/api/work/v1/people")).body, { item } = (await api(LIST, "POST", { title, client_id: id, due: null, assignee_id: people.find((one) => one.name === "Mateo Lino").id })).body;
      const now = async () => (await api(`${LIST}?client=${id}`)).body.items.find((one) => one.id === item.id);
      const rename = async (to) => assert.equal((await other(`${LIST}/${item.id}/edit`, "POST", { revision: (await now()).revision, title: to })).status, 200);
      if (where === "Inicio") { await page.reload(); await row(page, title).locator(".ok-row-main").press("Enter"); }
      else await page.goto(new URL(`/next/clientes/?cliente=${id}`, page.url()).href);
      await (where === "Inicio" ? page.locator(".ok-panel") : page.locator('[data-block="todos"] li', { hasText: title })).getByRole("button", { name: "Más acciones" }).click();
      await option(page, "Editar").click();
      const box = page.getByRole("dialog"), field = box.getByLabel("Qué hay que hacer"), save = box.getByRole("button", { name: "Guardar" });
      // Only the day is touched, and Mateo corrects the words meanwhile.
      await rename(theirs);
      await box.locator('input[type="date"]').fill(due);
      await press(page, save, "/edit", 409);
      await box.getByText(/lo ha cambiado antes\. Aquí ya está como ha quedado/).waitFor();
      assert.deepEqual([await field.inputValue(), await box.locator('input[type="date"]').inputValue()], [theirs, due]);
      // Then the two write the same words in another way: it is said before it takes the place of the other.
      await rename(title);
      await field.fill(mine);
      await press(page, save, "/edit", 409);
      await box.getByText(`ahora pone «${title}». Si guardas, queda lo que has puesto tú.`).waitFor();
      assert.deepEqual([await field.inputValue(), (await now()).title, (await now()).due], [mine, title, null]);
      await press(page, save, "/edit");
      await box.waitFor({ state: "detached" });
      assert.deepEqual([(await now()).title, (await now()).due], [mine, due]);
    }));
  });

  for (const where of ["Inicio", "Clientes"]) test(`what is written after an answer that was lost is saved, in ${where}`, (t) => open(t, "admin", async ({ page, api }) => {
    const title = `Elegir el tirador ${where} ${name}`, first = title + " de haya", then = title + " de nogal", { id } = (await api("/api/bff/v1/my-clients")).body.clients.find((one) => one.name === CLIENT), { people } = (await api("/api/work/v1/people")).body;
    await api(LIST, "POST", { title, client_id: id, due: null, assignee_id: people.find((one) => one.name === "Mateo Lino").id });
    if (where === "Inicio") await page.reload();
    else await page.goto(new URL(`/next/clientes/?cliente=${id}`, page.url()).href);
    if (where === "Inicio") await row(page, title).locator(".ok-row-main").press("Enter");
    const edit = async (words) => {
      await (where === "Inicio" ? page.locator(".ok-panel") : page.locator('[data-block="todos"] li', { hasText: words })).getByRole("button", { name: "Más acciones" }).click();
      await option(page, "Editar").click();
      // It is saved, and nobody hears it.
      await page.route("**/edit", async (route) => { await route.fetch(); await route.abort(); }, { times: 1 });
    };
    await edit(title);
    const box = page.getByRole("dialog"), field = box.getByLabel("Qué hay que hacer"), save = box.getByRole("button", { name: "Guardar" });
    await field.fill(first);
    await save.click();
    await box.getByText("No se sabe si se ha guardado.").waitFor();
    await field.fill(then);
    await press(page, save, "/edit");
    await box.waitFor({ state: "detached" });
    const saved = async (words) => assert.equal((await api(`${LIST}?client=${id}`)).body.items.filter((one) => one.title === words).length, 1);
    await saved(then);
    // The same, and back to the words of before.
    await edit(then);
    await field.fill(first);
    await save.click();
    await box.getByText("No se sabe si se ha guardado.").waitFor();
    await field.fill(then);
    await press(page, save, "/edit");
    await box.waitFor({ state: "detached" });
    await saved(then);
  }));

  test("«Deshacer» of what was given and is already finished reads what there is now", async (t) => {
    const title = "Comprobar el tirador " + name;
    await open(t, "carpentry", ({ api: other }) => open(t, "admin", async ({ page }) => {
      const { id } = await write(page, title, { "Quién lo hace": "Mateo Lino" }), given = page.locator(".ok-done");
      await row(page, title).locator(".ok-row-main").press("Enter");
      // Given, and corrected by who gave it: that is what can be taken back.
      await page.getByRole("button", { name: "Más acciones" }).click();
      await option(page, "Editar").click();
      await page.getByRole("dialog").locator('input[type="date"]').fill("2030-01-15");
      await press(page, page.getByRole("dialog").getByRole("button", { name: "Guardar" }), "/edit");
      const { revision } = (await other(LIST)).body.items.find((one) => one.id === id);
      assert.equal((await other(`${LIST}/${id}/done`, "POST", { revision, done: true })).status, 200);
      await press(page, given.getByRole("button", { name: "Deshacer" }), "/edit", 409);
      await given.getByText(/lo ha cambiado antes/).waitFor();
      await row(page, title).waitFor({ state: "detached" });
      assert.equal(await given.getByRole("button", { name: "Deshacer" }).count(), 0);
    }));
  });

  test("a to-do that was put off, deleted and taken back waits until the same day", (t) => open(t, "admin", async ({ page, api, origin }) => {
    const title = "Afilar los formones " + name, { id } = await write(page, title), until = new Date(Date.now() + 9 * 86400_000).toISOString().slice(0, 10);
    assert.equal((await api(`${LIST}/${id}/later`, "POST", { until })).status, 200);
    // It is opened from an address of before, and until when it waits has not come yet.
    let come;
    const held = new Promise((done) => { come = done; });
    await page.route("**/api/work/v1/later", async (route) => { await held; await route.continue(); });
    await page.goto(`${origin}/next/?abre=todos:${id}`);
    await page.locator(".ok-panel").getByRole("button", { name: "Más acciones" }).click();
    await option(page, "Borrar").click();
    come();
    await page.locator(".ok-panel").waitFor({ state: "detached" });
    // Saved, and nobody hears it.
    await page.route("**/api/work/v1/todos/*/later", async (route) => { await route.fetch(); await route.abort(); });
    const looked = page.waitForResponse((one) => new URL(one.url()).pathname === "/api/work/v1/later");
    await press(page, page.getByRole("button", { name: "Deshacer" }), "/todos", 201);
    await looked;
    await page.locator(".ok-done").waitFor({ state: "detached" });
    assert.equal(await row(page, title).count(), 0, "it is not for today");
    await page.getByRole("link", { name: /Más tarde/ }).click();
    await row(page, title).waitFor();
    assert.deepEqual((await api("/api/work/v1/later")).body.items.map((one) => one.until).filter((one) => one === until), [until]);
  }));

  test("a correction that is refused keeps what was written, and is not offered again", (t) => open(t, "admin", async ({ page }) => {
    const title = "Lijar el canto " + name;
    await write(page, title);
    await page.route("**/api/work/v1/todos/*/edit", (route) => route.fulfill({ status: 403, json: { error: { code: "forbidden" } } }));
    await row(page, title).locator(".ok-row-main").press("Enter");
    await page.getByRole("button", { name: "Más acciones" }).click();
    await option(page, "Editar").click();
    const box = page.getByRole("dialog"), field = box.getByLabel("Qué hay que hacer");
    await field.fill("Lijar los dos cantos");
    await box.getByRole("button", { name: "Guardar" }).click();
    await box.getByText("Ya no tienes permiso para esto.").waitFor();
    assert.deepEqual([await field.inputValue(), await field.isEditable(), await box.getByRole("button", { name: "Guardar" }).count()], ["Lijar los dos cantos", false, 0]);
  }));

  const chosen = (select) => select.evaluate((node) => node.selectedOptions[0].textContent);
  test("whoever does not see the client stays chosen, it is said, and it is not saved for nobody", (t) => open(t, "admin", async ({ page, writes }) => {
    const who = page.getByLabel("Quién lo hace"), client = page.locator(".ok-fill").getByLabel("Cliente"), save = page.getByRole("button", { name: "Guardar pendiente" });
    await who.locator("option", { hasText: "Mateo" }).waitFor({ state: "attached" });
    await page.getByLabel("Qué hay que hacer").fill("Medir la balda " + name);
    await who.selectOption({ label: "Mateo Lino" });
    await client.selectOption({ label: "Café de la Plazuela" });
    assert.match(await page.getByRole("alert").innerText(), /Mateo Lino no puede ver este cliente/);
    await save.click();
    assert.deepEqual([writes, await chosen(who)], [[], "Mateo Lino"]);
    await client.selectOption({ label: CLIENT });
    assert.equal(await page.getByRole("alert").count(), 0);
    await press(page, save, "/todos", 201);
    await page.getByText("Se lo has pasado a Mateo Lino").waitFor();
  }, "/next/?nuevo=1"));

  test("whoever was chosen before a refresh is not lost when it cannot be read who there is, and until then it is for whoever writes it", (t) => open(t, "admin", async ({ page, writes }) => {
    const who = page.getByLabel("Quién lo hace"), save = page.getByRole("button", { name: "Guardar pendiente" });
    await who.locator("option", { hasText: "Mateo" }).waitFor({ state: "attached" });
    assert.equal(await chosen(who), "Lucía Roble");
    await page.getByLabel("Qué hay que hacer").fill("Cortar el tablero " + name);
    await who.selectOption({ label: "Mateo Lino" });
    let down = true;
    await page.route("**/api/work/v1/people", (route) => (down ? route.fulfill({ status: 503, json: {} }) : route.fallback()));
    await page.reload();
    await save.click();
    await page.getByText("No se ha podido leer a quién se lo puedes dar.").waitFor();
    assert.deepEqual([writes, await chosen(who)], [[], "Quien elegiste"]);
    down = false;
    await press(page, save, "/todos", 201);
    await page.getByText("Se lo has pasado a Mateo Lino").waitFor();
  }, "/next/?nuevo=1"));

  test("pressing again after a lost answer leaves one to-do", (t) => open(t, "admin", async ({ page, api }) => {
    const title = "Encolar el cajón " + name, save = page.getByRole("button", { name: "Guardar pendiente" });
    await save.click();
    assert.match(await page.getByRole("alert").innerText(), /Escribe qué hay que hacer/);
    // The server saves it, and the answer never arrives.
    await page.route("**/api/work/v1/todos", async (route) => { if (route.request().method() !== "POST") return route.fallback(); await route.fetch(); await route.abort(); }, { times: 1 });
    await page.getByLabel("Qué hay que hacer").fill(title);
    await save.click();
    await page.getByText("No se sabe si se ha guardado.").waitFor();
    await press(page, save, "/todos");
    await page.waitForSelector(".ok-panel", { state: "detached" });
    assert.equal((await api(LIST)).body.items.filter((one) => one.title === title).length, 1);
  }, "/next/?nuevo=1"));

  test("what was done is found again after its line has gone, and it can be reopened", (t) => open(t, "admin", async ({ page, focused }) => {
    const title = "Pulir el pomo " + name, { id } = await write(page, title), key = "todos:" + id;
    await press(page, row(page, title).getByRole("button", { name: "Hecho" }), "/done");
    await row(page, title).waitFor({ state: "detached" });
    await page.reload();
    await page.getByRole("button", { name: "Ver lo hecho" }).click();
    const done = page.getByRole("list", { name: "Hecho" }).locator("li", { hasText: title });
    await done.getByRole("button", { name: /^Reabrir/ }).click();
    await page.waitForSelector(`[data-key="${key}"]`);
    await done.waitFor({ state: "detached" });
    assert.equal(await focused(), key);
    assert.match(await page.locator(".ok-done").innerText(), /Reabierto/);
  }));

  test("a link to one that was finished says who did it, and what cannot be told is not", async (t) => {
    let id;
    await open(t, "admin", async ({ page }) => { ({ id } = await write(page, "Montar la puerta " + name, { "Quién lo hace": "Mateo Lino" })); });
    await open(t, "carpentry", async ({ page }) => { await press(page, row(page, "Montar la puerta " + name).getByRole("button", { name: "Hecho" }), "/done"); });
    await open(t, "admin", async ({ page, origin }) => {
      await page.goto(`${origin}/next/?abre=todos:${id}`);
      await page.getByText(`Mateo Lino terminó «Montar la puerta ${name}»`).waitFor();
      await page.goto(`${origin}/next/?abre=todos:00000000-0000-4000-8000-0000000000ff`);
      await page.getByText("Esto ya no está pendiente.").waitFor();
    });
  });

  test("a note written in several lines is read in several lines", (t) => open(t, "admin", async ({ page, api, origin }) => {
    const { status, body } = await api(LIST, "POST", { title: "Llevar las muestras " + name, note: "Dos cajas\nUna de repuesto" });
    assert.equal(status, 201);
    await page.goto(`${origin}/next/?abre=todos:${body.item.id}`);
    assert.match(await page.locator(".ok-panel-text", { hasText: "Dos cajas" }).innerText(), /Dos cajas\nUna de repuesto/);
  }));

  if (wide) return;
  // The sizes of an iPhone 17, as in work-phone.test.mjs: what the keyboard leaves in sight, without the address over it.
  const PAGE = { width: 402, height: 718 }, SEEN = 419, ADDRESS = 42;
  test("a new to-do is written and saved with the keyboard open, and going out of it keeps what was written", (t) => open(t, "admin", async ({ page }) => {
    const own = page.locator(".ok-writes"), title = own.getByLabel("Qué hay que hacer"), due = own.getByLabel("Para cuándo"), who = own.getByLabel("Quién lo hace"), save = own.locator("[type=submit]"), again = () => page.getByRole("button", { name: "Nuevo pendiente" }).click();
    await own.waitFor();
    const [day, person] = [await due.boundingBox(), await who.boundingBox()];
    assert.ok(day.x + day.width < person.x && day.y === person.y && day.height === person.height, `the day does not go over who does it: ${JSON.stringify([day, person])}`);
    assert.ok(day.height >= 44, `a finger needs 44 px: ${day.height}`);
    await keyboard(page, SEEN);
    for (const field of [own.getByRole("button", { name: "Inicio" }), save, title, own.getByLabel("Cliente"), due, who]) {
      const box = await field.boundingBox();
      assert.ok(box.y >= 0 && box.y + box.height <= SEEN - ADDRESS, JSON.stringify(box));
    }
    await title.fill("A medias");
    await own.getByRole("button", { name: "Inicio" }).click();
    await own.waitFor({ state: "detached" });
    await again();
    assert.equal(await title.inputValue(), "A medias");
    await own.getByRole("button", { name: "Cancelar" }).click();
    await own.waitFor({ state: "detached" });
    await again();
    assert.equal(await title.inputValue(), "");
    await title.fill("Llamar al rotulista " + name);
    await keyboard(page, SEEN);
    await press(page, save, "/todos", 201);
    await own.waitFor({ state: "detached" });
    await row(page, "Llamar al rotulista " + name).waitFor();
  }, "/next/?nuevo=1", { ...context, viewport: PAGE }));
});
