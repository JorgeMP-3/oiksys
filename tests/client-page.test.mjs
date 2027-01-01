// The page of a client as the people of the invented agency use it, with the real portal and the real applications: Bea approves what
// waits from there and answers Luis with what is already written, Marta keeps whom to call and what the client looks like, and
// whoever may only see has nothing to press. What each one does is still so when the page opens again.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { companyWithApplications, firstWeek } from "../test-support/company-with-applications.mjs";
import { browsers, openOn, patient } from "../test-support/work-browser.mjs";

const start = await companyWithApplications({ after }), CLIENT = "Obrador Lumbre", PIECE = "Cartel de Reyes", NOTE = "Encargos de roscón", ENGINES = browsers().filter(({ name }) => ["chromium, computer", "webkit, phone"].includes(name));

for (const { name, wide, launch, context } of ENGINES) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser, company, id;
  before(async () => { company = await start(); await firstWeek(company); [{ id }] = await company.db.query("SELECT id FROM oiksys_clients WHERE name = $1", [CLIENT]); browser = await launch(); });
  after(async () => { await browser?.close(); await company?.close(); });

  const open = (title, who, use) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=" + who, ready: "main" }, async (tools) => {
    const { page } = tools, form = page.locator(".ok-ask"), people = page.locator(".ok-cl-person");
    const go = async () => { await page.goto(`${company.address}/next/clientes/?cliente=${id}`); await page.locator("#ok-client-title").waitFor(); await page.waitForLoadState("networkidle"); };
    const named = (what, at = page) => at.getByRole("button", { name: what, exact: true });
    await patient(page);
    await go();
    await use({ ...tools, go, form, people, named, lead: page.locator(".ok-cl-lead"), wall: page.locator(".ok-wall li"), ask: page.locator(".ok-known-ask"), done: page.locator(".ok-done"),
      as: async (other) => { await page.goto(`${company.address}/__entrar?quien=${other}`); },
      // A press that comes right after another one is taken for its second one.
      calm: () => page.waitForTimeout(700),
      choose: async (what) => { await named("Más de este cliente").click(); await page.getByRole(wide ? "menuitem" : "button", { name: what, exact: true }).click(); await form.waitFor(); } });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0, "nothing goes out at the side");
  }));

  open("the other readers of a client open beside it, return focus and disappear on an incomplete read", "bea", async ({ page, go, quiet }) => {
    const group = page.locator(".ok-readers"), list = group.getByRole("dialog"), line = group.locator(".ok-readers-line");
    await line.click();
    await list.waitFor();
    assert.match(await list.getByRole("heading").innerText(), /Quién más puede leer «Lo que sabemos»/);
    assert.equal(await list.evaluate((one) => document.activeElement === one), true);
    assert.equal(await list.locator("[data-chosen], button, a").count(), 0);
    assert.doesNotMatch(await list.innerText(), /Bea Soto|@/);
    await list.locator("li").filter({ hasText: "Nora Vidal" }).waitFor();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.matches(".ok-readers-line"));
    if (wide) {
      await page.setViewportSize({ width: 3440, height: 1409 });
      await group.getByRole("button", { name: "Nora Vidal" }).click();
      const marked = list.locator("li[data-chosen]");
      await marked.waitFor();
      assert.equal(await marked.evaluate((one) => document.activeElement === one), true);
      assert.match(await marked.innerText(), /Nora Vidal/);
      await page.mouse.click(10, 100);
      await list.waitFor({ state: "hidden" });
    }
    await page.route("**/colleagues", (route) => route.fulfill({ json: { schema_version: "oiksys.client-colleagues.v1", client_id: id, people: [] } }));
    await go(); await quiet();
    assert.equal(await group.count(), 0, "missing unnamed is not a complete list");
  });

  open("an answer can be taken back with the piece already closed, and then the piece waits again with what was written", "bea", async ({ page, go, named, lead, wall, writes, calm }) => {
    const layer = page.locator(".ok-layer[open]"), title = lead.getByRole("heading", { name: `${PIECE}, para mañana` }), done = page.locator(".ok-done"), WORDS = "El precio, más grande", close = async () => { await page.keyboard.press("Escape"); await layer.waitFor({ state: "detached" }); };
    await title.waitFor();
    await named("Verlo en grande").click();
    await named("Aprobar", layer).click();
    await layer.getByRole("button", { name: "Deshacer" }).waitFor();
    await close();
    // It does not lead any more, and it is not said to be done.
    assert.match((await done.innerText()).replace(/\s+/g, " "), new RegExp(`^Enviando tu respuesta… ${PIECE} Deshacer`));
    assert.equal(await title.count(), 0);
    assert.match(await wall.filter({ hasText: PIECE }).innerText(), /Enviando tu respuesta/);
    await named("Deshacer", done).click();
    await title.waitFor();
    await done.getByText("Te sigue esperando").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), "Verlo en grande");
    await calm();
    // With words, they come back too.
    await named("Verlo en grande").click();
    await named("Pedir un cambio", layer).click();
    await layer.locator("textarea").fill(WORDS);
    await calm();
    await layer.getByRole("button", { name: /^Enviar a Nora/ }).click();
    await close();
    await named("Deshacer", done).click();
    await layer.waitFor();
    assert.equal(await layer.locator("textarea").inputValue(), WORDS);
    await layer.getByRole("button", { name: /^Volver/ }).click();
    await close();
    await page.waitForTimeout(6_500);
    assert.deepEqual(writes.filter((path) => path.startsWith("/api/campanas/")), [], "nothing was sent");
    // Loaded again, it still waits.
    await go();
    await title.waitFor();
  });

  open("what waits is approved in large from the page of its client, once, and then it is in the work", "bea", async ({ page, go, named, lead, wall, writes, calm }) => {
    await lead.getByRole("heading", { name: `${PIECE}, para mañana` }).waitFor();
    await named("Verlo en grande").click();
    const layer = page.locator(".ok-layer[open]");
    await named("Aprobar", layer).dblclick();
    await layer.locator(".ok-layer-said b", { hasText: "Aprobada" }).waitFor();
    assert.equal(writes.filter((path) => path.startsWith("/api/campanas/")).length, 1);
    await calm();
    await layer.getByRole("button", { name: /^Cerrar/ }).first().click();
    await layer.waitFor({ state: "detached" });
    // The page says it too, once its application has said yes.
    assert.match((await page.locator(".ok-done").innerText()).replace(/\s+/g, " "), new RegExp(`^Aprobada ${PIECE}`));
    await go();
    assert.equal(await lead.filter({ hasText: PIECE }).count(), 0);
    assert.match(await wall.filter({ hasText: PIECE }).innerText(), /Aprobada hoy/);
  });

  open("the answer that comes from a note is under that note: it can be taken back, and goes once with those words", "empleado", async ({ page, go, api, as, ask, named, calm }) => {
    const question = randomUUID(), at = "/api/bff/v1/requests/" + question, QUESTION = "¿Hasta cuándo se puede encargar?";
    const { areas } = (await api(`/api/bff/v1/clients/${id}/request-areas`)).body, area = areas.find(({ people }) => people.some((one) => one.display_name === "Bea Soto")).id;
    assert.equal((await api(at, "PUT", { client_id: id, area, question: QUESTION, about: null })).status, 200);
    await as("bea");
    const note = (await api(`/api/bff/v1/clients/${id}/context`)).body.texts.find((one) => one.title === NOTE);
    assert.equal((await api(at + "/draft", "PUT", { draft_id: null, title: note.title, text: note.text, source: { id: note.id, version: note.version } })).status, 200);
    await go();
    // It goes first, whichever its place was.
    await ask.waitFor();
    assert.equal(await page.locator(".ok-known h4").first().innerText(), NOTE);
    assert.match((await ask.innerText()).replace(/\s+/g, " "), /^(LP )?Luis pregunta hoy: ¿Hasta cuándo se puede encargar\? Has propuesto contestarle con esto\. Enviárselo a Luis Contestar otra cosa$/);
    await named("Enviárselo a Luis").click();
    await named("Deshacer", ask).click();
    await page.waitForTimeout(6_500);
    assert.equal((await api(at)).body.request.state, "drafted", "nothing was sent");
    await calm();
    await named("Enviárselo a Luis").dblclick();
    await ask.waitFor({ state: "detached" });
    await as("empleado");
    const { request } = (await api(at)).body;
    assert.deepEqual([request.state, request.answer.choice, request.answer.text.text], ["answered", "still_right", note.text]);
  });

  open("somebody to call is written, corrected and taken away, with the way back, and whoever leaves the page has taken them away", "dueno", async ({ page, go, form, people, named, choose, done, calm }) => {
    const NEW = "Rosa Molino", one = people.filter({ hasText: NEW }), field = (label) => form.getByLabel(label, { exact: true });
    await choose("Añadir a alguien");
    await field("Teléfono").fill("no lo sé");
    await field("Nombre").fill(NEW);
    await calm();
    await named("Guardar", form).click();
    await form.getByText("Ese teléfono no vale.").waitFor();
    await field("Teléfono").fill("600 000 009");
    await field("Qué hace allí").fill("Lleva los encargos");
    await named("Guardar", form).click();
    await form.waitFor({ state: "detached" });
    await go();
    assert.equal(await one.getByRole("link", { name: "Llamar a " + NEW }).getAttribute("href"), "tel:600000009");
    const edit = async () => { await one.hover(); await named("Cambiar los datos de " + NEW, one).click(); await form.waitFor(); await calm(); };
    await edit();
    await field("Teléfono").fill("600 000 010");
    // What is half written is not lost by closing.
    await named("Cerrar", form.locator(".ok-ask-end")).click();
    await edit();
    assert.equal(await field("Teléfono").inputValue(), "600 000 010");
    await named("Guardar", form).click();
    await one.getByText("600 000 010").waitFor();
    await edit();
    await named("Quitar", form).click();
    await done.getByText("Has quitado a " + NEW).waitFor();
    assert.equal(await one.count(), 0);
    await named("Deshacer", done).click();
    await one.waitFor();
    await edit();
    await named("Quitar", form).click();
    await one.waitFor({ state: "detached" });
    await page.goto(company.address + "/next/");
    await go();
    assert.equal(await one.count(), 0);
  });

  open("a logo, a colour and a line are changed there, and are the ones that everybody sees", "dueno", async ({ page, go, as, form, named, choose, calm }) => {
    const mark = page.locator(".ok-cl-top .ok-logo img"), before = await mark.getAttribute("src"), LINE = "Pan de masa madre";
    await choose("Cambiar logo, color y qué es");
    await form.locator("input[type=file]").setInputFiles(fileURLToPath(new URL("../test-support/agency/cocinas-brizal.png", import.meta.url)));
    await form.locator('.ok-logo img[src^="data:image/png"]').waitFor();
    await form.getByLabel("Qué es, en una línea").fill(LINE);
    await form.getByLabel("Su color").fill("#0b6e52");
    await calm();
    await named("Guardar", form).click();
    await form.waitFor({ state: "detached" });
    await as("bea");
    await go();
    assert.equal(await page.locator(".ok-cl-line").innerText(), LINE);
    assert.notEqual(await mark.getAttribute("src"), before);
    assert.equal(await mark.evaluate((one) => one.complete && one.naturalWidth > 0), true);
    // Without a logo, its initial over the colour that somebody chose.
    await choose("Cambiar logo, color y qué es");
    await named("Quitar el logo", form).click();
    await calm();
    await named("Guardar", form).click();
    await page.locator(".ok-cl-top .ok-logo.is-none").waitFor();
    assert.deepEqual(await page.locator(".ok-cl-top .ok-logo").evaluate((one) => [one.textContent.trim(), getComputedStyle(one).backgroundColor]), ["O", "rgb(11, 110, 82)"]);
  });

  open("the office finds notes and keeps both the question and its approved answer, with no change of access", "dueno", async ({ page, api, as, named, calm, writes, origin, quiet }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "La oficina" })).body;
    const path = origin + "/next/clientes/?cliente=" + id, read = "/api/bff/v1/clients/" + id + "/context";
    const search = page.getByLabel("Busca en lo que sabemos de la oficina"), note = page.locator(".ok-office-new"), reply = page.locator(".ok-office-reply");
    const place = async (extra = "") => { await page.goto(path + extra); await page.locator(".ok-office-top").waitFor(); await quiet(); };
    await place();
    await page.getByText("Se llena con lo que preguntáis").waitFor();
    assert.equal(await page.locator(".ok-office-space").count(), 0);
    await place("#q=vacaciones");
    assert.equal(await search.inputValue(), "vacaciones");
    assert.equal(await page.title(), "La oficina · Clientes · OikSys");
    assert.ok(await page.locator(".ok-topnav [aria-current=page], .ok-bar [aria-current=page]").count());
    assert.equal(await page.locator(".ok-wall, .ok-cl-people, .ok-office-team").count(), 0);
    assert.doesNotMatch(await page.locator(".ok-office").innerText(), /cliente/i);
    await named("Escribirlo yo").click();
    assert.equal(await note.locator("input").inputValue(), "Vacaciones");
    await note.locator("textarea").fill("Antes del día veinte.");
    await place();
    assert.equal(await note.locator("textarea").inputValue(), "Antes del día veinte.");
    await named("Guardar y confirmar").click();
    await note.waitFor({ state: "detached" });
    await page.locator(".ok-known").first().waitFor();
    assert.equal(await search.count(), 0);
    await place("#q=DIA%20veinte");
    assert.equal(await page.locator(".ok-knowns mark").count(), 2);
    await search.fill("");
    assert.equal(await search.count(), 0);
    assert.equal(page.url(), path);
    const [saved] = (await api(read)).body.texts;
    await place("&texto=" + saved.id + "&version=" + saved.version);
    const shadow = await page.locator(".ok-known[data-found]").evaluate(one => getComputedStyle(one).boxShadow);
    assert.doesNotMatch(shadow, /0px 0px 12px/, "the mark does not spread above the first note");
    await as("empleado");
    await place("#q=plotter");
    await named("Preguntárselo al equipo").click();
    const form = page.locator("dialog[open]");
    assert.equal(await form.locator("textarea").inputValue(), "plotter");
    await form.locator("textarea").fill("¿Cómo se usa el plotter?");
    await form.locator("label").filter({ hasText: "Marta" }).click();
    await calm();
    await named("Preguntar", form).click();
    await form.waitFor({ state: "detached" });
    await as("dueno");
    await place();
    await reply.locator("textarea").fill("Se enciende por detrás.");
    await named("Ver cómo queda", reply).dblclick();
    const submit = named("Contestar a Luis");
    await submit.waitFor();
    await submit.press("Enter");
    assert.equal(writes.filter(url => url.endsWith("/approve")).length, 0);
    await calm();
    await named("Cambiar", page.locator(".ok-office-question")).click();
    assert.equal(await reply.locator("input").inputValue(), "Cómo se usa el plotter");
    await reply.locator("input").fill("Uso del plotter");
    await calm();
    await named("Ver cómo queda", reply).click();
    await page.locator("#ok-kept").getByText("Uso del plotter").waitFor();
    await calm();
    await submit.dblclick();
    await page.locator(".ok-known").filter({ hasText: "Se enciende por detrás." }).waitFor();
    assert.equal(writes.filter(url => url.endsWith("/approve")).length, 1);
    await as("empleado");
    await place();
    assert.equal((await api(read)).body.texts.length, 2);
    await as("nora");
    assert.equal((await api(read)).status, 404);
    await page.goto(path);
    await quiet();
    assert.doesNotMatch(await page.locator("body").innerText(), /La oficina|Se enciende por detrás/);
  });

  open("six office notes are read together and the seventh brings back the search", "dueno", async ({ page, api, origin }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "La oficina" })).body;
    const add = async title => {
      const path = `/api/bff/v1/clients/${id}/context/${randomUUID()}`;
      assert.equal((await api(path, "PUT", { version: 0, title, text: "Lo lleva Marta." })).status, 200);
      assert.equal((await api(path + "/confirm", "POST", { version: 1 })).status, 200);
    };
    for (const title of ["Vacaciones", "Llaves", "Furgoneta", "Llamadas", "Impresora", "Ofertas"]) await add(title);
    await page.goto(origin + "/next/clientes/?cliente=" + id);
    const notes = page.locator(".ok-knowns .ok-known"), search = page.getByLabel("Busca en lo que sabemos de la oficina");
    await notes.nth(5).waitFor();
    assert.equal(await search.count(), 0);
    await add("Correos");
    await page.reload();
    await notes.nth(6).waitFor();
    await search.fill("llaves");
    assert.equal(await notes.count(), 1);
    await search.fill("");
    assert.equal(await notes.count(), 7);
    assert.equal(await search.count(), 1);
  });

  open("whoever may only see reads all of it, and is offered nothing to write", "dueno", async ({ page, go, api, as, people, named }) => {
    const { users } = (await api("/api/admin/people")).body, reader = users.find((one) => one.display_name === "Nora Vidal").id, { version } = (await api("/api/admin/permisos")).body;
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: [{ kind: "persona", user_id: reader, app: "context", action: "editar", clients: [] }] })).status, 200);
    await as("nora");
    await go();
    assert.ok(await people.count() > 0 && await page.locator(".ok-known").count() > 3);
    assert.deepEqual([await page.locator(".ok-known-new").count(), await page.locator(".ok-cl-edit").count(), await page.getByRole("button", { name: /^Confirmar/ }).count()], [0, 0, 0]);
    await named("Más de este cliente").click();
    await page.getByText("Copiar enlace", { exact: true }).waitFor();
    assert.equal(await page.getByText(/^(Cambiar logo|Añadir a alguien|Cambiar nombre|Archivar)/).count(), 0);
  });

  open("only the confirmed words link to their site, including the last confirmed version and an office search hit", "dueno", async ({ page, api, origin, named }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "La oficina" })).body;
    const url = "https://archivos.example/campana?uno=1&dos=2#fotos", text = `Léelo en ${url}. <b>En papel</b> https://ana@otro.example/ http://otro.example/`;
    const note = randomUUID(), at = `/api/bff/v1/clients/${id}/context/${note}`, path = origin + "/next/clientes/?cliente=" + id;
    assert.equal((await api(at, "PUT", { version: 0, title: "Archivos", text })).status, 200);
    await page.goto(path);
    const line = page.locator(".ok-known .ok-known-text"), link = line.locator("a");
    assert.equal(await line.innerText(), text);
    assert.equal(await line.locator("a, b").count(), 0);
    await named("Confirmar: Archivos").click();
    assert.equal(await link.innerText(), url);
    assert.deepEqual(await link.evaluate(one => [one.href, one.target, one.rel, one.title]), [url, "_blank", "noopener noreferrer", "archivos.example"]);
    assert.equal(await line.innerText(), text);
    await page.goto(path + "#q=fotos");
    assert.equal(await link.locator("mark").innerText(), "fotos");
    const start = text.indexOf("campana");
    await page.goto(path + `&texto=${note}&version=1&desde=${start}&hasta=${start + 7}`);
    assert.equal(await link.locator("#ok-found").innerText(), "campana");
    assert.equal(await link.getAttribute("href"), url);
    assert.equal((await api(at, "PUT", { version: 1, title: "Archivos", text: "https://otra.example/" })).status, 200);
    await page.reload();
    assert.equal(await page.locator(".ok-known-before a").innerText(), url);
    assert.equal(await page.locator(".ok-known > .ok-known-text a").count(), 0);
  });

  open("a question starts beside the client search with its words and keeps its own draft", "dueno", async ({ page, form, named, calm, writes }) => {
    const bar = page.locator(".ok-cl-known .ok-known-search"), search = bar.getByRole("searchbox");
    await search.fill("  horarios de verano  ");
    await named("Preguntar", bar).click();
    assert.equal(await form.locator("textarea").inputValue(), "horarios de verano");
    await form.getByRole("radio").first().waitFor();
    const mark = form.locator(".ok-whom-faces .ok-face").first();
    assert.deepEqual(await mark.evaluate((node) => [node.offsetWidth, node.offsetHeight]), [36, 36]);
    assert.ok(await form.locator(".ok-pick strong").first().evaluate((node) => Number(getComputedStyle(node).fontWeight) >= 700));
    assert.ok(await form.locator(".ok-ask-end").evaluate((row) => {
      const main = row.querySelector(".is-primary").getBoundingClientRect(), other = row.querySelector(".is-quiet").getBoundingClientRect();
      return main.left === row.getBoundingClientRect().left && (main.right <= other.left || main.bottom <= other.top);
    }), "the primary action comes first on the left");
    if (await form.getByRole("radio").count() > 1) assert.equal(await form.getByRole("radio", { checked: true }).count(), 0);
    await form.locator("textarea").fill("¿Cuándo empieza el horario de verano?");
    await page.keyboard.press("Escape");
    await form.waitFor({ state: "detached" });
    await search.fill("otra cosa");
    await calm();
    await named("Seguir escribiendo", bar).click();
    assert.equal(await form.locator("textarea").inputValue(), "¿Cuándo empieza el horario de verano?");
    assert.equal(writes.filter(url => url.includes("/requests/")).length, 0);
  });

  open("the folder beside the logo waits for confirmation and its missing cue opens the ordinary draft", "dueno", async ({ page, api, origin, named, calm }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "Huerta de Prueba" })).body;
    const at = "/api/bff/v1/clients/" + id + "/context/", address = "https://archivos.example/huerta";
    assert.equal((await api(at + randomUUID(), "PUT", { version: 0, title: "Horario", text: "Abre a las nueve." })).status, 200);
    await page.goto(origin + "/next/clientes/?cliente=" + id);
    const cue = named("Escribirlo: Su carpeta"), form = page.locator(".ok-known-new"), folder = page.locator(".ok-cl-top .ok-cl-folder");
    await page.evaluate(() => { document.documentElement.dataset.okMode = "dark"; });
    const [topic, label, plus] = await cue.evaluate(button => ["b", "span", "svg"].map(part => getComputedStyle(button.querySelector(part)).color));
    assert.equal(label, topic);
    assert.notEqual(plus, label);
    await cue.click();
    assert.equal(await form.locator("input").inputValue(), "Su carpeta");
    await form.locator("textarea").fill(address);
    await calm();
    await named("Guardar sin confirmar", form).click();
    await named("Confirmar: Su carpeta").waitFor();
    assert.equal(await folder.count(), 0);
    await calm();
    await named("Confirmar: Su carpeta").click();
    assert.equal(await folder.innerText(), "Su carpeta");
    assert.deepEqual(await folder.evaluate(a => [a.href, a.title, a.target, a.rel]), [address, address, "_blank", "noopener noreferrer"]);
    assert.equal(await cue.count(), 0);
    await page.reload();
    await folder.waitFor();
    await page.route("**/context", route => route.fulfill({ status: 403, json: {} }));
    await page.reload();
    await page.locator("#ok-client-title").waitFor();
    await page.waitForLoadState("networkidle");
    assert.equal(await folder.count(), 0);
  });

  // An empty centre requires a complete answer. The invented Plane can report an incomplete list.
  const noTasks = page => page.route("**/api/tareas/v1/inicio", route => route.fulfill({ json: { schema_version: "oiksys-work.v1", items: [] } }));

  open("the new client keeps both drafts and its first steps when returning with fewer than six notes", "dueno", async ({ page, api, named, origin, writes, calm }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "Café de la Plazuela" })).body;
    const at = "/api/bff/v1/clients/" + id;
    // The menu is available before we know whether this client has any notes.
    const notes = Promise.withResolvers();
    await page.route("**" + at + "/context", async route => { await notes.promise; await route.continue(); }, { times: 1 });
    await page.goto(origin + "/next/clientes/?cliente=" + id + "#sin-agente");
    const rename = page.getByRole(wide ? "menuitem" : "button", { name: "Cambiar nombre", exact: true });
    await named("Más de este cliente").click();
    await rename.waitFor();
    notes.resolve();
    const start = page.locator(".ok-first"), call = start.locator(".ok-first-call"), write = start.locator(".ok-first-write"), quick = start.locator(".ok-first-quick");
    await write.waitFor({ state: "attached" });
    assert.ok(await rename.isVisible(), "the menu stays open when the first steps appear");
    await page.keyboard.press("Escape");
    await rename.waitFor({ state: "hidden" });
    await write.waitFor();
    const example = () => write.locator("textarea").getAttribute("placeholder"), another = "Otra cosa que te hayan contado. Escríbela como se la dirías a un compañero.";
    assert.equal(await example(), "Lo primero que te hayan contado. Escríbelo como se lo dirías a un compañero.");
    assert.equal(await start.getByText("Copiar el encargo").count(), 0);
    const marks = await start.locator(".ok-first-icon").evaluateAll(all => all.map(mark => getComputedStyle(mark).backgroundColor));
    assert.ok(marks.length && marks.every(colour => colour !== "rgba(0, 0, 0, 0)"), "each application has its square");
    const list = (await api(at + "/sharing")).body.people;
    const person = list.find(row => row.editable), button = start.locator("button.ok-first-person").getByText(person.display_name.split(" ")[0], { exact: true });
    const still = list.filter(row => row.all);
    assert.equal(await start.locator("div.ok-first-person").getByText("Ve todos los clientes").count(), still.length);
    await button.dblclick();
    await named("Deshacer", page.locator(".ok-done")).waitFor();
    assert.equal((await api(at + "/sharing")).body.people.find(row => row.id === person.id).sees, !person.sees);
    await calm();
    await named("Deshacer", page.locator(".ok-done")).click();
    await page.locator(".ok-first-person[title='" + person.display_name + "'][aria-pressed='" + person.sees + "']").waitFor();
    assert.equal(writes.filter(path => path === at + "/sharing").length, 2);
    await call.getByLabel("Su nombre").fill("María Olmo");
    await call.getByLabel("Su teléfono").fill("655 111 222");
    await named("Cuándo llamar", start).click();
    await quick.locator("textarea").fill("Antes de las diez.");
    await page.reload();
    assert.equal(await write.locator("textarea").inputValue(), "Antes de las diez.");
    assert.equal(await call.getByLabel("Su nombre").inputValue(), "María Olmo");
    await named("Guardar", call).dblclick();
    await start.locator(".ok-cl-person").getByText("María Olmo").waitFor();
    assert.equal(await write.locator("textarea").inputValue(), "Antes de las diez.");
    await page.reload();
    await start.locator(".ok-cl-person").getByText("María Olmo").waitFor();
    await named("Guardar", write).dblclick();
    const saved = page.locator(".ok-known");
    await saved.getByText("Antes de las diez.").waitFor();
    assert.equal(await saved.locator("h4").innerText(), "Cuándo llamar");
    assert.equal((await api(at + "/context")).body.texts[0].confirmed, null);
    await saved.getByRole("button", { name: /Confirmar/ }).waitFor();
    await start.getByText("Ya sabemos una cosa de ellos").waitFor();
    assert.equal(await example(), another);
    assert.equal(await start.locator(".ok-first-cues").count(), 0);
    await quick.locator("textarea").fill("Cobran el día veinte.");
    await calm();
    await named("Guardar", quick).click();
    await start.getByText("Ya sabemos dos cosas de ellos").waitFor();
    assert.equal((await saved.allInnerTexts()).join(" ").split("Cobran el día veinte.").length - 1, 1);
    await page.reload();
    await saved.getByText("Antes de las diez.").waitFor();
    await start.getByText("Ya sabemos dos cosas de ellos").waitFor();
    await page.locator(".ok-cl-person").getByText("María Olmo").waitFor();
    const add = async title => assert.equal((await api(at + "/context/" + randomUUID(), "PUT", { version: 0, title, text: "Habla con María." })).status, 200);
    for (const title of ["Horarios", "Quién aprueba", "Pedidos"]) await add(title);
    await page.reload();
    await start.getByText("Ya sabemos cinco cosas de ellos").waitFor();
    assert.equal(await example(), another);
    await add("Entregas");
    await noTasks(page);
    await page.reload();
    await page.locator(".ok-cl-main").getByText("No tienes nada pendiente de este cliente.").waitFor();
    assert.equal(await start.count(), 0);
    assert.equal(await saved.count(), 6);
  });

  open("whoever may see only who the client is reads it once, and who gives the rest; a client with nothing yet says another thing", "dueno", async ({ page, go, api, as }) => {
    const { users } = (await api("/api/admin/people")).body, reader = users.find((one) => one.display_name === "Nora Vidal").id, { version } = (await api("/api/admin/permisos")).body, only = page.locator(".ok-cl-do").getByText("solo puedes ver quién es");
    const none = [["context", "leer"], ["context", "editar"], ["campaigns", "leer"], ["campaigns", "editar"], ["appointments", "leer"], ["appointments", "editar"], ["plane-tasks", "leer"]].map(([app, action]) => ({ kind: "persona", user_id: reader, app, action, clients: [] }));
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes: none })).status, 200);
    const { id: empty } = (await api("/api/admin/client-registry", "POST", { name: "Taller Sin Nada" })).body;
    await page.goto(`${company.address}/next/clientes/?cliente=${empty}`);
    await page.getByText("Todavía no sabemos nada de ellos").waitFor();
    assert.equal(await only.count(), 0);
    await as("nora");
    await go();
    await only.waitFor();
    assert.equal((await page.locator(".ok-cl-do").innerText()).trim(), "De este cliente solo puedes ver quién es. Si necesitas más, pídeselo a Marta Roble.");
    assert.deepEqual([await page.locator(".is-lacking").count(), await page.locator(".ok-cl-known").count()], [0, 0]);
  });

  open("one known note and no work show the first steps only to a writer", "dueno", async ({ page, origin, api, as }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "Farmacia de la Plaza" })).body;
    const path = origin + "/next/clientes/?cliente=" + id, at = "/api/bff/v1/clients/" + id + "/context";
    assert.equal((await api(at + "/" + randomUUID(), "PUT", { version: 0, title: "Horario", text: "Abren a las nueve." })).status, 200);
    await page.goto(path);
    await page.locator(".ok-first").getByText("Ya sabemos una cosa de ellos").waitFor();
    const { users } = (await api("/api/admin/people")).body, { version } = (await api("/api/admin/permisos")).body;
    const reader = users.find(person => person.display_name === "Luis Pardo").id;
    const grant = (app, action, clients) => ({ kind: "persona", user_id: reader, app, action, clients });
    const changes = [grant("clientes", "leer", [id]), grant("context", "leer", [id]), grant("context", "editar", [])];
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
    await as("empleado");
    await noTasks(page);
    await page.goto(path);
    const clear = page.locator(".ok-cl-main").getByText("No tienes nada pendiente de este cliente.");
    await clear.waitFor();
    await page.locator(".ok-known").getByText("Abren a las nueve.").waitFor();
    assert.equal(await page.locator(".ok-first, .ok-known-new").count(), 0);
    await page.route("**/api/tareas/v1/inicio", route => route.fulfill({ json: { schema_version: "oiksys-work.v1", incomplete: true, items: [] } }), { times: 1 });
    await page.reload();
    await page.locator(".ok-now.is-lacking").waitFor();
    assert.equal(await clear.count(), 0, "a partial task list cannot be called empty");
    await page.route("**" + at, route => route.fulfill({ status: 503, json: {} }));
    await page.reload();
    await page.locator(".ok-now.is-lacking").waitFor();
    assert.equal(await clear.count(), 0, "a missing answer cannot be called empty");
  });

  open("client sharing explains other permissions, personal lists and Plane before the press and after undo", "dueno", async ({ page, api, origin, writes, named, calm, done }) => {
    const { id } = (await api("/api/admin/client-registry", "POST", { name: "Taller del Prado" })).body;
    const at = "/api/bff/v1/clients/" + id + "/sharing", { version, people } = (await api(at)).body;
    const luis = people.find(row => row.display_name === "Luis Pardo"), hugo = people.find(row => row.display_name === "Hugo Olmo");
    const grant = (person, app, clients) => ({ kind: "persona", user_id: person.id, app, action: "leer", clients });
    const changes = [{ kind: "rol", role: hugo.role, app: "clientes", action: "leer", clients: [] },
      grant(hugo, "clientes", null), grant(luis, "clientes", []), ...["context", "crm", "anuncios"].map(app => grant(luis, app, "*"))];
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
    // The test company has no project for this new client. Only add the last-known membership to the read.
    await page.route("**" + at, async route => {
      if (route.request().method() !== "GET") return route.continue();
      const response = await route.fetch(), json = await response.json();
      json.people.find(row => row.id === luis.id).in_plane_project = true;
      await route.fulfill({ response, json });
    });
    await page.goto(origin + "/next/clientes/?cliente=" + id);
    const area = page.locator(".ok-first-people"), effects = area.locator("#ok-first-effects"), face = area.getByTitle(luis.display_name, { exact: true });
    const warning = await effects.innerText();
    assert.equal(await face.getAttribute("aria-describedby"), "ok-first-effects");
    assert.equal(await area.locator("div + #ok-first-effects").count(), 1);
    assert.match(warning, /Si eliges a Hugo, tendrá una lista propia/);
    assert.doesNotMatch(warning, /Si eliges a Luis/);
    assert.match(warning, /Si das acceso a Luis, podrá usar también Anuncios, CRM.+Lo que sabemos/);
    assert.doesNotMatch(warning, /\(/);
    assert.match(await face.innerText(), /Por Plane/);
    assert.equal(writes.includes(at), false);
    await face.click();
    assert.match(await done.innerText(), /También puede usar .*Anuncios \(ver\).*CRM \(ver\).*Lo que sabemos \(leer/);
    await calm();
    await named("Deshacer", done).click();
    await done.getByText(/sigue viendo la página y los contactos por el proyecto/).waitFor();
    assert.doesNotMatch(await done.innerText(), /deja de ver/);
    assert.match(await face.innerText(), /Por Plane/);
    assert.equal(writes.filter(path => path === at).length, 2);
  });

  open("a sole reader of the texts is warned that others can open the card and contacts", "dueno", async ({ page, api, go, as }) => {
    const at = "/api/bff/v1/clients/" + id, name = "María Olmo";
    assert.equal((await api(at + "/contacts/" + randomUUID(), "PUT", { version: 0, name, role: "Pedidos", phone: null, email: null })).status, 200);
    const { version, people } = (await api(at + "/sharing")).body;
    const nora = people.find(person => person.display_name === "Nora Vidal");
    const changes = people.map(person => ({ kind: "persona", user_id: person.id, app: "context", action: "leer", clients: [] }));
    changes.push({ kind: "persona", user_id: nora.id, app: "clientes", action: "leer", clients: [id] });
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
    await go();
    const crowd = page.locator(".ok-readers");
    assert.match(await crowd.innerText(), /Solo tú puedes leer «Lo que sabemos»/);
    assert.match(await crowd.innerText(), /Otras personas podrían ver la página y los contactos/);
    assert.doesNotMatch(await crowd.innerText(), /Solo lo ves tú/);
    await as("nora");
    assert.equal((await api(at + "/context")).status, 403);
    assert.ok((await api(at + "/card")).body.contacts.some(person => person.name === name));
  });

  open("the client card distinguishes applications granted elsewhere, a visible appointment and a genuinely empty campaign", "dueno", async ({ page, origin, api, go, as }) => {
    const create = async name => (await api("/api/admin/client-registry", "POST", { name })).body.id;
    const card = await create("Taller de Papel Nimbo"), empty = await create("Taller de Papel Azul");
    const { users } = (await api("/api/admin/people")).body, reader = users.find(person => person.display_name === "Nora Vidal").id;
    const grant = (app, clients) => ({ kind: "persona", user_id: reader, app, action: "leer", clients });
    const changes = [grant("clientes", [card, empty, id]), grant("context", []), grant("appointments", [id]), grant("campaigns", [empty]), grant("plane-tasks", [empty])];
    const { version } = (await api("/api/admin/permisos")).body;
    assert.equal((await api("/api/admin/permisos", "PUT", { version, changes })).status, 200);
    await as("nora");
    const body = page.locator(".ok-cl-do"), visit = async client => {
      await page.goto(origin + "/next/clientes/?cliente=" + client);
      await body.waitFor();
      await page.waitForLoadState("networkidle");
    };
    await visit(card);
    assert.equal((await body.innerText()).trim(), "De este cliente solo puedes ver quién es. Si necesitas más, pídeselo a Marta Roble.");
    assert.equal(await body.locator("a, button").count(), 0);
    await go();
    await page.locator('.ok-cl-next a[href^="/citas/"]').first().waitFor();
    assert.doesNotMatch(await body.innerText(), /piezas|Campañas|Abrir Tareas|solo puedes ver/);
    await visit(empty);
    await body.getByRole("link", { name: "Subir la primera en Campañas" }).waitFor();
    assert.match(await body.innerText(), /Todavía no hay piezas de este cliente/);
    await page.route("**/api/bff/v1/my-permissions", route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await visit(card);
    await body.getByText("Falta por leer: Tareas.").waitFor();
    assert.doesNotMatch(await body.innerText(), /piezas|Abrir Tareas|solo puedes ver/);
    await body.getByRole("button", { name: "Reintentar" }).click();
    await body.getByText(/solo puedes ver quién es/).waitFor();
  });
});
