// Real interface, BFF and database; identities, sites, keys and files, only synthetic.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { request as httpRequest } from "node:http";
import { execFileSync } from "node:child_process";
import { gzipSync } from "node:zlib";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { handleProfile } from "../src/profile.mjs";
import { PUBLIC_ORIGIN, INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { previewUrl } from "../public/_frame/v1/webs-model.js";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const OWNER="00000000-0000-4000-8000-000000000001", MEMBER="00000000-0000-4000-8000-000000000002";
const owner={id:OWNER,is_owner:true,is_guest:false,plane_role:20,projects:[]};

test("Webs: URLs of the viewer fixed to a website and a version, inside pages included",()=>{
  const web={slug:"demo"},version={label:"v1",preview_url:"https://vista.oiksys.example/demo/v1/"};
  assert.equal(previewUrl(web,version,"/contacto"),version.preview_url+"contacto");
  for(const url of ["https://evil.test/demo/v1/","https://vista.oiksys.example.evil.test/demo/v1/","https://user@vista.oiksys.example/demo/v1/",version.preview_url+"?x=1",version.preview_url+"../v2/"])
    assert.equal(previewUrl(web,{...version,preview_url:url}),null);
  for(const path of ["../v2/","https://evil.test/","%2e%2e/v2/","a\\..\\v2/","#x","?x=1"])assert.equal(previewUrl(web,version,path),null);
  assert.equal(previewUrl({slug:"../api"},version),null);
});

async function fixture(t) {
  const directory=await tempDir(t, "webs-ui-"),dist=join(directory,"dist"),identities=new Map(),writes=[];
  await build(dist);
  const matrix=JSON.parse(await readFile(new URL("../content/roles.json",import.meta.url)));
  const server=createBffServer({dist,websDir:join(directory,"webs"),key:randomBytes(32),secret:"synthetic-webs-ui-client-secret-for-tests-only",ownerIds:[OWNER],matrix,workspace:"demo"},{db:await testDb(t),fetchImpl:async(url,options)=>{
    assert.equal(url,INTERNAL_ORIGIN+"/nexo/me?workspace=demo");
    const identity=identities.get(options.headers.authorization.slice(7));
    return identity?Response.json({schema_version:"nexo-me.v1",user:{id:identity.id,display_name:"Persona sintética"},workspace:{slug:"demo",role:identity.role},projects:[]}):Response.json({error:"invalid_token"},{status:401});
  }});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  let browser;
  t.after(async()=>{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const {chromium}=await import(browserModule);browser=await chromium.launch({headless:true});
  async function login(id=OWNER,role=20){const access_token=randomBytes(16).toString("hex");identities.set(access_token,{id,role});const session=await server.sessionStore.create({access_token,refresh_token:"synthetic-refresh",expires_at:Date.now()+3600_000,user:{id}});
    await handleProfile({method:"PUT",userId:id,db:server.db,body:{status:"skipped"}});return {session,access_token};}
  async function pageFor(id=OWNER,role=20,width=1440,theme="light") {
    const {session,access_token}=await login(id,role),context=await browser.newContext({viewport:{width,height:900},colorScheme:theme,locale:"es-ES",serviceWorkers:"block"});
    await context.addCookies([{name:"__Host-nexo",value:session.cookie,url:PUBLIC_ORIGIN,secure:true,httpOnly:true,sameSite:"Lax"}]);
    const errors=[];
    // What the real server answers to this request.
    const ask=async request=>{
      const url=new URL(request.url());
      assert.ok([PUBLIC_ORIGIN,"https://vista.oiksys.example"].includes(url.origin),"no external network");
      const headers={...await request.allHeaders(),host:url.host};delete headers[":authority"];
      const body=request.postDataBuffer();
      if(!["GET","HEAD"].includes(request.method()))writes.push({path:url.pathname,method:request.method(),headers,body});
      return new Promise((resolve,reject)=>{
        const req=httpRequest({hostname:"127.0.0.1",port:server.address().port,path:url.pathname+url.search,method:request.method(),headers},res=>{const chunks=[];res.on("data",chunk=>chunks.push(chunk));res.on("end",()=>resolve({status:res.statusCode,headers:Object.fromEntries(Object.entries(res.headers).map(([k,v])=>[k,Array.isArray(v)?v.join("\n"):String(v)])),body:Buffer.concat(chunks)}));});req.on("error",reject);req.end(body);
      });
    };
    await context.route("**/*",async route=>route.fulfill(await ask(route.request())));
    const page=await context.newPage();page.setDefaultTimeout(10_000);page.on("pageerror",error=>errors.push(error.message));
    await page.goto(PUBLIC_ORIGIN+"/next/webs/");await page.locator(".ok-list-area:not([aria-busy])").waitFor();
    return {page,context,session,access_token,errors,ask};
  }
  const source=join(directory,"source");await mkdir(source);
  await writeFile(join(source,"index.html"),'<!doctype html><html lang="es"><h1>Prototipo sintético</h1><p>Datos de ejemplo</p></html>');
  await writeFile(join(source,"contacto.html"),'<h1>Contacto sintético</h1>');
  const archive=gzipSync(execFileSync("tar",["--format=ustar","-cf","-","-C",source,"."]));
  return {server,pageFor,writes,archive,identities};
}

const button = (where, name) => where.getByRole("button", { name, exact: true });
const dialog = (page) => page.locator("dialog[open]");
const panel = (page) => page.locator(".ok-web-panel");
async function more(page, name) {
  await button(panel(page), "Más acciones").click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}

test("Webs in the real frame: create, upload, compare, handle a conflict, audit a decision", { skip: !browserModule }, async t => {
  const f = await fixture(t), { page, session, errors } = await f.pageFor(), form = dialog(page), ui = panel(page);
  await button(page, "Nueva web").click();
  await form.getByLabel("Nombre de la web").fill('<img src=x onerror="throw 1"> Web sintética');
  await form.getByLabel("Dirección", { exact: true }).fill("demo");
  await button(form, "Crear web").click();
  const field = form.locator("[data-webs-secret]");
  await field.waitFor();
  assert.equal(await field.getAttribute("type"), "password");
  const handle = await field.elementHandle();
  await button(form, "Ya la he guardado").click();
  await field.waitFor({ state: "detached" });
  assert.ok(await handle.evaluate(input => !input.value));
  await ui.getByText("Aún no hay ninguna versión").waitFor();
  assert.equal(await ui.locator("img").count(), 0);
  for (const label of ["v1", "v2"]) {
    if (label === "v1") await button(ui, "Subir versión").click();
    else await more(page, "Subir versión");
    assert.equal(await form.getByLabel("Nombre de la versión").inputValue(), label);
    await form.getByLabel("Elegir archivo").setInputFiles({ name: "site.tar.gz", mimeType: "application/gzip", buffer: f.archive });
    await button(form, "Subir").click();
    await ui.locator(".ok-web-summary b").filter({ hasText: label }).waitFor();
  }
  await button(ui.locator(".ok-web-controls"), "Comparar").click();
  assert.equal(await ui.locator("iframe").count(), 2);
  for (const frame of await ui.locator("iframe").all()) await frame.contentFrame().getByRole("heading", { name: "Prototipo sintético" }).waitFor();
  if (process.env.WEBS_SCREENSHOTS) await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,"webs-comparador-1440-light.png")});
  await button(ui, "Teléfono").click();
  await more(page, "Ir a otra página");
  await form.getByLabel("Página de la web").fill("contacto");
  await button(form, "Ir").click();
  for (const frame of await ui.locator("iframe").all()) {
    await frame.contentFrame().getByRole("heading", { name: "Contacto sintético" }).waitFor();
    assert.equal(await frame.getAttribute("width"), "390");
  }
  await button(ui.locator(".ok-web-frames"), "Ver").click();
  await button(ui, "Dejar de comparar").click();
  assert.equal(await ui.locator(".ok-web-summary b").textContent(), "v1");
  await button(ui, "Ordenador").click();
  for (const width of [1536, 1280]) await t.test("the desktop viewport fits at " + width, async () => {
    await page.setViewportSize({ width, height: 720 });
    const frame = ui.locator("iframe");
    await page.waitForFunction(() => {
      const area = document.querySelector(".ok-web-viewport").getBoundingClientRect(), scaled = document.querySelector("iframe").getBoundingClientRect();
      return area.width > 0 && Math.abs(area.width - scaled.width) < 1 && scaled.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
    });
    assert.equal(await frame.contentFrame().locator("html").evaluate(() => innerWidth), 1440);
    await button(ui, "Teléfono").click();
    assert.equal(await frame.getAttribute("width"), "390");
    await button(ui, "Ordenador").click();
  });
  const site = await f.server.websStore.get("demo"), version = await f.server.websStore.version(site, "v1");
  await button(ui, "Descartar").click();
  await button(form, "Descartar").click();
  assert.equal((await f.server.websStore.decisions(version)).length, 0);
  const draft = "Comentario UI <script>throw 1</script>";
  await form.locator("textarea").fill(draft);
  await f.server.websStore.decide(site, "v1", { state: "aprobada", expected_state: "propuesta", comment: "Otra revisión sintética" }, owner);
  // While what they decided cannot be read, it is not said how it is now, and it can be looked at again from there.
  const api = "**/api/webs/demo/versions/v1", down = (route) => route.fulfill({ status: 503, json: { error: { code: "unavailable" } } });
  await page.route(api, down);
  await button(form, "Descartar").click();
  await form.getByText("Alguien ha decidido antes y no se ha podido leer qué.", { exact: false }).waitFor();
  assert.doesNotMatch(await form.innerText(), /ahora está/);
  assert.equal(await button(form, "Descartar").isDisabled(), true);
  await page.unroute(api, down);
  await button(form, "Comprobar").click();
  await form.getByText("ahora está «Aprobada»", { exact: false }).waitFor();
  assert.equal(await form.locator("textarea").inputValue(), draft);
  await button(form, "Descartar").click();
  await ui.locator(".ok-said-text").filter({ hasText: draft }).waitFor();
  assert.equal((await f.server.websStore.version(site, "v1")).state, "descartada");
  assert.equal((await f.server.websStore.decisions(version)).length, 2);
  assert.equal(await ui.locator("script").count(), 0);
  assert.deepEqual(errors, []);
  const upload = f.writes.find(r => r.path.endsWith("/ingest"));
  assert.equal(upload.headers["content-type"], "application/gzip");
  for (const request of f.writes.filter(r => r.path.startsWith("/api/webs"))) {
    assert.ok(request.headers["x-csrf-token"] === session.csrf);
    assert.equal(request.headers.origin, PUBLIC_ORIGIN);
  }
  assert.deepEqual(JSON.parse(f.writes.findLast(r => r.path.endsWith("/decisions")).body), { state: "descartada", expected_state: "aprobada", comment: draft });
});

test("Webs: a version that somebody uploads while the list is open is the one offered on opening the web", { skip: !browserModule }, async t => {
  const f = await fixture(t), studio = await f.pageFor(), { page, errors } = await f.pageFor(), form = dialog(studio.page), theirs = panel(studio.page), ui = panel(page);
  const upload = async (label) => {
    if (label === "v1") await button(theirs, "Subir versión").click();
    else await more(studio.page, "Subir versión");
    await form.getByLabel("Elegir archivo").setInputFiles({ name: "site.tar.gz", mimeType: "application/gzip", buffer: f.archive });
    await button(form, "Subir").click();
    await theirs.locator(".ok-web-summary b").filter({ hasText: label }).waitFor();
  };
  await button(studio.page, "Nueva web").click();
  await form.getByLabel("Nombre de la web").fill("Web sintética");
  await form.getByLabel("Dirección", { exact: true }).fill("demo");
  await button(form, "Crear web").click();
  await button(form, "Ya la he guardado").click();
  await upload("v1");
  await page.reload();
  const row = page.locator('[data-key="demo"] .ok-row-main');
  await row.waitFor();
  for (const label of ["v2", "v3"]) {
    await upload(label);
    // While it is not known which is the last one, neither button can be pressed.
    const held = Promise.withResolvers(), hold = async (route) => { await held.promise; await route.fallback(); };
    await page.route("**/api/webs/demo", hold);
    await row.click();
    await ui.locator(".ok-web-summary b").waitFor();
    for (const name of ["Aprobar", "Descartar"]) assert.equal(await button(ui, name).isDisabled(), true, name);
    held.resolve();
    await ui.locator(".ok-web-summary b").filter({ hasText: label }).waitFor();
    await page.unroute("**/api/webs/demo", hold);
    await button(ui, "Aprobar").click();
    await dialog(page).getByText(label).first().waitFor();
    await button(dialog(page), "Cancelar").click();
    await button(ui, "Cerrar").click();
    await ui.waitFor({ state: "detached" });
  }
  // With the web left open, and with the form left open: whoever decides reads that there is a newer one before anything is
  // saved. What they were looking at and what they wrote stay, and they may still decide on it.
  await row.click();
  await ui.locator(".ok-web-summary b").filter({ hasText: "v3" }).waitFor();
  const site = await f.server.websStore.get("demo"), states = async () => Object.fromEntries((await f.server.websStore.versions(site)).map(({ label, state }) => [label, state])), text = dialog(page).locator("textarea");
  for (const [label, newer, first] of [["v3", "v4", "the upload"], ["v4", "v5", "the form"]]) {
    if (first === "the upload") await upload(newer);
    await button(ui, "Aprobar").click();
    await text.fill("Aprobada " + label);
    if (first === "the form") await upload(newer);
    await button(dialog(page), "Aprobar").click();
    await dialog(page).getByText(`Hay una más nueva: ${newer}.`).waitFor();
    assert.deepEqual([(await states())[label], await text.inputValue(), await button(dialog(page), "Aprobar").isDisabled()], ["propuesta", "Aprobada " + label, true]);
    await button(dialog(page), "Cancelar").click();
    await ui.getByText(`Hay una más nueva: ${newer}.`).waitFor();
    assert.equal(await ui.locator(".ok-web-summary b").textContent(), label);
    await button(ui, "Aprobar").click();
    assert.equal(await text.inputValue(), "Aprobada " + label);
    await button(dialog(page), "Aprobar").click();
    await page.locator(".ok-done", { hasText: label }).waitFor();
    assert.deepEqual([(await states())[label], (await states())[newer]], ["aprobada", "propuesta"]);
    await button(ui, "Verla").click();
    await ui.locator(".ok-web-summary b").filter({ hasText: newer }).waitFor();
  }
  // Whoever comes back to the page reads it without pressing anything.
  await upload("v6");
  await page.evaluate(() => dispatchEvent(new Event("focus")));
  await ui.getByText("Hay una más nueva: v6.").waitFor();
  assert.equal(await ui.locator(".ok-web-summary b").textContent(), "v5");
  assert.deepEqual([errors, studio.errors], [[], []]);
});

test("Webs: coming into the permissions reads the space again, with the warning that an upload has just earned", { skip: !browserModule }, async t => {
  const f = await fixture(t);
  await f.server.websStore.create({ slug: "demo", name: "Sitio sintético", source: { type: "upload" } }, owner);
  const { page, errors } = await f.pageFor(), ui = panel(page), form = dialog(page), rules = page.getByRole("link", { name: "Permisos y espacio" });
  const over = (where) => where.getByRole("alert").filter({ hasText: "el aviso está en" });
  await rules.click();
  await ui.getByLabel("Avisar al superar").fill("0.0001");
  await ui.getByLabel("Por qué lo cambias").fill("Aviso sintético");
  await button(ui, "Guardar permisos").click();
  await page.getByText("Permisos guardados").waitFor();
  assert.equal(await over(ui).count(), 0);
  await page.locator(".ok-row-main").first().click();
  await button(ui, "Subir versión").click();
  await form.getByLabel("Elegir archivo").setInputFiles({ name: "index.html", mimeType: "text/html", buffer: Buffer.from("<h1>Prototipo</h1><p>" + "sintético ".repeat(20_000)) });
  await button(form, "Subir").click();
  await ui.locator(".ok-web-summary b").filter({ hasText: "v1" }).waitFor();
  // With a web open, the list beside it leaves the space out.
  await button(ui, "Cerrar").click();
  await over(page.locator(".ok-list-foot")).waitFor();
  // Somebody else changes them: what is seen on coming in is what there is now, and the keyboard is on its title.
  const settings = await f.server.websStore.administration(owner);
  await f.server.websStore.configure({ expected_revision: settings.revision, permissions: settings.permissions, storage_warning_bytes: 200_000, comment: "Umbral externo sintético" }, owner);
  await rules.click();
  await over(ui).waitFor();
  assert.equal(await ui.getByLabel("Avisar al superar").inputValue(), "0.0002");
  await ui.getByText("Umbral externo sintético").waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Permisos y espacio");
  assert.deepEqual(errors, []);
});

test("Webs: the late answer to a save of the permissions takes away neither the next one nor what is being written", { skip: !browserModule }, async t => {
  const f = await fixture(t), { page, errors, ask } = await f.pageFor(), ui = panel(page), rules = page.getByRole("link", { name: "Permisos y espacio" });
  const warning = ui.getByLabel("Avisar al superar"), why = ui.getByLabel("Por qué lo cambias"), save = ui.locator("button[type=submit]");
  const comments = async () => (await ui.locator(".ok-web-history li").allInnerTexts()).map(text => /Aviso de \d+/.exec(text)[0]);
  let answers = [];
  await page.route("**/api/webs/admin", async route => {
    if (route.request().method() !== "PUT") return route.fallback();
    // Saved in the server, and its answer is on its way.
    const response = await ask(route.request()), come = Promise.withResolvers();
    answers.push(come);
    await come.promise;
    await route.fulfill(response);
  });
  const change = async (to) => { const sent = answers.length; await warning.fill(String(to)); await why.fill("Aviso de " + to); await save.click(); while (answers.length === sent) await page.waitForTimeout(20); };
  const arrives = async (answer) => { const response = page.waitForResponse(one => one.request().method() === "PUT"); answer.resolve(); await response; await page.waitForTimeout(100); };
  const comeBack = async (saved) => {
    await page.keyboard.press("Escape");
    await ui.waitFor({ state: "detached" });
    await rules.click();
    await warning.waitFor();
    assert.equal(await warning.inputValue(), String(saved));
  };
  await rules.click();
  await warning.waitFor();
  await change(3);
  await comeBack(3);
  await why.fill("A medio escribir");
  await arrives(answers[0]);
  assert.deepEqual([await why.inputValue(), await page.getByText("Permisos guardados").count()], ["A medio escribir", 0], "what is on screen has not been saved");
  for (const [first, second, order] of [[8, 7, "last"], [6, 9, "before the other one"]]) {
    answers = [];
    await change(first);
    await comeBack(first);
    await change(second);
    if (order === "last") await arrives(answers[1]);
    else {
      await arrives(answers[0]);
      assert.deepEqual([await warning.inputValue(), await save.isDisabled()], [String(second), true], "the second one is still being saved");
      await arrives(answers[1]);
    }
    await page.getByText("Permisos guardados").waitFor();
    await why.fill("Aviso de 4");
    if (order === "last") await arrives(answers[0]);
    assert.deepEqual([await warning.inputValue(), await why.inputValue(), await save.isDisabled()], [String(second), "Aviso de 4", false], order);
    assert.deepEqual((await comments()).slice(0, 2), ["Aviso de " + second, "Aviso de " + first]);
  }
  assert.equal((await f.server.websStore.administration(owner)).storage_warning_bytes, 9_000_000_000);
  assert.deepEqual(errors, []);
});

test("Webs: what is written in the permissions stays when a save cannot be compared, was saved without saying so, or fails after closing", { skip: !browserModule }, async t => {
  const f = await fixture(t), { page, errors, ask } = await f.pageFor(), ui = panel(page), rules = page.getByRole("link", { name: "Permisos y espacio" });
  const warning = ui.getByLabel("Avisar al superar"), why = ui.getByLabel("Por qué lo cambias"), save = button(ui, "Guardar permisos"), written = async () => [await warning.inputValue(), await why.inputValue()];
  const somebody = async (gb, comment) => { const settings = await f.server.websStore.administration(owner); await f.server.websStore.configure({ expected_revision: settings.revision, permissions: settings.permissions, storage_warning_bytes: gb * 1e9, comment }, owner); };
  let read, sent;
  await page.route("**/api/webs/admin", (route) => (route.request().method() === "PUT" ? sent : read)?.(route) ?? route.fallback());
  await rules.click();
  await warning.waitFor();
  // Somebody saved before, and what there is now cannot be read: only that is said, and it can be read again.
  await somebody(3, "De otra persona");
  await warning.fill("4");
  await why.fill("Lo mío");
  read = (route) => route.fulfill({ status: 503, json: {} });
  await save.click();
  await ui.getByText("no se ha podido leer cómo está ahora").waitFor();
  assert.deepEqual(await written(), ["4", "Lo mío"]);
  read = null;
  await button(ui, "Reintentar").click();
  await ui.getByText("Esto es lo que hay ahora, con lo tuyo encima").waitFor();
  assert.deepEqual(await written(), ["4", "Lo mío"]);
  // It is saved, and the answer is lost: checking finds it there, and what was written meanwhile goes on.
  sent = async (route) => { await ask(route.request()); await route.fulfill({ status: 502, body: "" }); };
  await save.click();
  await button(ui, "Comprobar").waitFor();
  await why.fill("Lo siguiente");
  await button(ui, "Comprobar").click();
  await page.getByText("Permisos guardados").waitFor();
  assert.deepEqual([await written(), await ui.getByText("Alguien lo ha cambiado antes").count()], [["4", "Lo siguiente"], 0]);
  // Refused after closing: whoever comes back is told that it is of the one before, and nothing of the new one is touched.
  const refused = Promise.withResolvers();
  sent = async (route) => { await refused.promise; await route.fulfill({ status: 503, json: { error: { code: "webs_unavailable" } } }); };
  await save.click();
  await page.keyboard.press("Escape");
  await ui.waitFor({ state: "detached" });
  await rules.click();
  await warning.waitFor();
  assert.deepEqual(await written(), ["4", ""]);
  await why.fill("Otra cosa");
  refused.resolve();
  await ui.getByText("El cambio anterior no se ha guardado.").waitFor();
  assert.deepEqual([await written(), await save.isDisabled()], [["4", "Otra cosa"], false]);
  sent = null;
  await save.click();
  await page.getByText("Permisos guardados").waitFor();
  assert.deepEqual((await f.server.websStore.administration(owner)).audit.slice(0, 3).map(({ comment }) => comment), ["Otra cosa", "Lo mío", "De otra persona"]);
  assert.deepEqual(errors, []);
});

test("Webs: a web and a version whose dialog was closed before the answer came are in the list", { skip: !browserModule }, async t => {
  const f = await fixture(t), { page, errors, ask } = await f.pageFor(), form = dialog(page), ui = panel(page), row = page.locator('[data-key="demo"]');
  /** It is saved in the server, and its answer waits until the dialog has been closed. */
  const late = async (url, act) => {
    const saved = Promise.withResolvers(), closed = Promise.withResolvers();
    await page.route(url, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const response = await ask(route.request());
      saved.resolve();
      await closed.promise;
      await route.fulfill(response);
    });
    await act();
    await saved.promise;
    await button(form, "Cancelar").click();
    await form.waitFor({ state: "detached" });
    closed.resolve();
  };
  await button(page, "Nueva web").click();
  await form.getByLabel("Nombre de la web").fill("Web sintética");
  await form.getByLabel("Dirección", { exact: true }).fill("demo");
  await late("**/api/webs", () => button(form, "Crear web").click());
  await row.getByText("Aún no hay ninguna versión").waitFor();
  await row.locator(".ok-row-main").click();
  await button(ui, "Subir versión").click();
  await form.getByLabel("Elegir archivo").setInputFiles({ name: "site.tar.gz", mimeType: "application/gzip", buffer: f.archive });
  await late("**/api/webs/demo/ingest?*", () => button(form, "Subir").click());
  await ui.locator(".ok-web-summary b").filter({ hasText: "v1" }).waitFor();
  await button(ui, "Aprobar").waitFor();
  assert.deepEqual(errors, []);
});

test("Webs permissions, admin conflicts, keys and an expired session", { skip: !browserModule }, async t => {
  const f = await fixture(t);
  await f.server.websStore.create({ slug: "demo", name: "Sitio sintético", source: { type: "upload" } }, owner);
  const { page, errors, access_token, session } = await f.pageFor(), ui = panel(page);
  await page.getByRole("link", { name: "Permisos y espacio" }).click();
  const warning = ui.getByLabel("Avisar al superar");
  await warning.waitFor();
  const settings = await f.server.websStore.administration(owner);
  const { permissions } = settings, mark = (who, what) => ui.getByRole("checkbox", { name: `${who} · ${what}`, exact: true });
  await f.server.websStore.configure({ expected_revision: settings.revision, permissions: { ...permissions, create: { ...permissions.create, all_internal: true } }, storage_warning_bytes: 1, comment: "Umbral externo sintético" }, owner);
  await mark("Todo el equipo", "Decidir").check();
  await mark("Quien administra Plane", "Añadir").uncheck();
  await warning.fill("6.5");
  await ui.getByLabel("Por qué lo cambias").fill("Cambio concurrente desde UI");
  await button(ui, "Guardar permisos").click();
  await ui.getByText("Alguien lo ha cambiado antes", { exact: false }).waitFor();
  assert.equal((await f.server.websStore.administration(owner)).storage_warning_bytes, 1);
  // What the other person saved is there, with what this one had marked and written over it.
  assert.deepEqual([await mark("Todo el equipo", "Añadir").isChecked(), await mark("Todo el equipo", "Decidir").isChecked(), await mark("Quien administra Plane", "Añadir").isChecked(), await warning.inputValue(), await ui.getByLabel("Por qué lo cambias").inputValue()],
    [true, true, false, "6.5", "Cambio concurrente desde UI"]);
  await ui.getByLabel("Por qué lo cambias").fill("Ajuste sintético del aviso");
  await button(ui, "Guardar permisos").click();
  await page.getByText("Permisos guardados").waitFor();
  const after = await f.server.websStore.administration(owner);
  assert.equal(after.storage_warning_bytes, 6500000000);
  assert.deepEqual(after.permissions, { ...permissions, create: { ...permissions.create, all_internal: true, roles: permissions.create.roles.filter((id) => id !== "workspace_admin") }, decide: { ...permissions.decide, all_internal: true } });
  assert.equal(after.audit[0].comment, "Ajuste sintético del aviso");
  await page.locator(".ok-row-main").first().click();
  await more(page, "Clave de publicación");
  await button(dialog(page), "Generar clave").click();
  const key = page.locator("[data-webs-secret]");
  await key.waitFor();
  const handle = await key.elementHandle();
  await button(dialog(page), "Ya la he guardado").click();
  await key.waitFor({ state: "detached" });
  assert.ok(await handle.evaluate(input => !input.value));
  await more(page, "Clave de publicación");
  await dialog(page).locator("select").selectOption("DELETE");
  await button(dialog(page), "Anular la clave").click();
  await page.getByText("Clave anulada").waitFor();
  for (const method of ["POST", "DELETE", "PUT"]) assert.ok(f.writes.some(r => r.method === method && r.path.startsWith("/api/webs/") && r.headers["x-csrf-token"] === session.csrf));
  await more(page, "Clave de publicación");
  f.identities.delete(access_token);
  await button(dialog(page), "Generar clave").click();
  await page.locator("[data-ok-webs]").waitFor({ state: "detached" });
  assert.equal(await page.locator("[data-webs-secret]").count(), 0);
  assert.deepEqual(errors, []);
  // With the permissions of the beginning, whoever does not administer has none of the buttons.
  await f.server.websStore.configure({ expected_revision: after.revision, permissions, storage_warning_bytes: after.storage_warning_bytes, comment: "Los del principio" }, owner);
  const member = await f.pageFor(MEMBER, 15);
  await member.page.locator(".ok-row-main").first().click();
  for (const name of ["Nueva web", "Subir versión", "Más acciones", "Aprobar"]) assert.equal(await button(member.page, name).count(), 0);
  assert.equal(await member.page.getByRole("link", { name: "Permisos y espacio" }).count(), 0);
  const manager = await f.pageFor(MEMBER, 20);
  await button(manager.page, "Nueva web").waitFor();
  assert.equal(await manager.page.getByRole("link", { name: "Permisos y espacio" }).count(), 0);
});

test("Webs upload fits light and dark on a phone and a computer", { skip: !browserModule }, async t => {
  const f = await fixture(t);
  await f.server.websStore.create({ slug: "demo", name: "Sitio sintético", source: { type: "upload" } }, owner);
  for (const width of [1440, 390]) for (const theme of ["light", "dark"]) {
    const { page, context, errors } = await f.pageFor(OWNER, 20, width, theme);
    await button(page, "Subir versión").click();
    await dialog(page).getByLabel("Elegir archivo").waitFor({ state: "attached" });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector("dialog").scrollWidth <= document.querySelector("dialog").clientWidth));
    if (process.env.WEBS_SCREENSHOTS) await page.screenshot({ path: join(process.env.WEBS_SCREENSHOTS, `webs-publicar-${width}-${theme}.png`) });
    assert.deepEqual(errors, []);
    await context.close();
  }
});
