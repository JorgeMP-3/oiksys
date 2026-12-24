import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {emptyProfile} from "../public/profile-model.js";
import { tempDir } from "../test-support/tmp.mjs";
import { openProfile, closeProfile } from "../test-support/menu.mjs";

const browserModule=process.env.PROFILE_BROWSER_MODULE;
async function setup(t,basePath="/"){
  const {chromium}=await import(browserModule),directory=await tempDir(t, "nexo-palette-");
  await build(directory,{basePath});const server=createPortalServer({dist:directory,basePath}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
  async function open(role="admin",width=1280,theme="light",view="shell/"){
    const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme,reducedMotion:"reduce"}),errors=[];
    page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(30_000);
    page.on("console",m=>{if(m.type()==="error"&&/Content Security Policy|Refused to/.test(m.text()))errors.push(m.text());});
    await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:true,workspace:{slug:"demo"},csrf_token:"synthetic",user:{id:"00000000-0000-4000-8000-000000000001",display_name:"Alex Sintético",role,is_guest:role==="client",can_manage_roles:role==="admin",projects:[]}}}));
    await page.route("**/api/profile",r=>r.fulfill({json:{csrf_token:"synthetic",profile:{...emptyProfile(),status:"complete",theme}}}));
    await page.route("**/api/admin/roles",r=>r.fulfill({json:{users:[]}}));
    await page.route("**/api/sections/*",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
    await page.route("**/api/issues/*",r=>r.fulfill({status:401,json:{}}));
    await page.goto(`http://127.0.0.1:${server.address().port}${basePath}${view}`);
    if(view==="shell/")await page.waitForFunction(()=>{const shell=document.querySelector("[data-nexo-shell]");return !shell.hasAttribute("data-session-pending")&&!shell.hasAttribute("data-profile-pending");});
    else await page.waitForFunction(()=>document.querySelector("[data-user-initial]").textContent==="A");
    return {page,errors};
  }
  return {open,origin:`http://127.0.0.1:${server.address().port}${basePath}`};
}

test("Buscador: contexto del rol, grupos, teclado y vacío en claro/oscuro y móvil",{skip:!browserModule},async t=>{
  const {open}=await setup(t);
  for(const role of ["admin","agile","client"])for(const width of [1280,390])for(const theme of ["light","dark"]){
    const {page,errors}=await open(role,width,theme);let indexLoads=0;
    page.on("request",r=>{if(new URL(r.url()).pathname.endsWith("search-index.json"))indexLoads++;});
    await page.keyboard.press("Control+k");
    const dialog=page.getByRole("dialog",{name:"Buscar en NEXO"}),input=dialog.getByRole("combobox");await input.waitFor({state:"visible"});
    const space=dialog.getByRole("group",{name:"Tu espacio"}),options=space.getByRole("option");
    assert.equal(await options.filter({has:page.locator("b",{hasText:/^Resultados$/})}).count(),1);
    assert.equal(await options.filter({has:page.locator("b",{hasText:/^Estudio$/})}).count(),role==="admin"?1:0);
    assert.equal(await options.filter({has:page.locator("b",{hasText:/^Inicio$/})}).count(),role==="client"?0:1);
    assert.equal(await dialog.getByRole("group",{name:"Aplicaciones"}).count(),1);
    if(width===390)assert.equal(await page.locator("[data-menu-toggle]").getAttribute("aria-expanded"),"false","el contexto no obliga a abrir Menú");
    await input.fill("res");assert.equal(await dialog.getByRole("option").first().locator("b").textContent(),"Resultados");
    await page.keyboard.press("ArrowDown");
    assert.equal(await dialog.locator('[role="option"][aria-selected="true"]').getAttribute("id"),await input.getAttribute("aria-activedescendant"));
    if(process.env.PROFILE_SCREENSHOTS&&role==="admin"){
      await mkdir(process.env.PROFILE_SCREENSHOTS,{recursive:true});
      await dialog.locator(".nx-palette-box").screenshot({path:join(process.env.PROFILE_SCREENSHOTS,`buscador-${width}-${theme}.png`)});
    }
    await input.fill("no-existe-esta-busqueda");assert.equal(await dialog.getByRole("option").count(),0);
    assert.equal(await input.getAttribute("aria-activedescendant"),null);
    await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");assert.equal(await dialog.isVisible(),true);
    await input.fill("resultados");await page.keyboard.press("Enter");await dialog.waitFor({state:"hidden"});
    assert.equal(new URL(page.url()).hash,"#results");
    await page.keyboard.press("Control+k");await input.waitFor({state:"visible"});await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
    assert.equal(indexLoads,1,"el catálogo se carga una sola vez");
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);await page.close();
  }
});

test("Buscador de páginas del equipo: conserva /nexo/ al abrir una sección y ofrece solo acciones disponibles",{skip:!browserModule},async t=>{
  const {open,origin}=await setup(t,"/nexo/"),{page,errors}=await open("admin",390,"light","aplicaciones/");
  await page.keyboard.press("Control+k");const dialog=page.getByRole("dialog",{name:"Buscar en NEXO"}),input=dialog.getByRole("combobox");await input.waitFor({state:"visible"});
  assert.equal(await dialog.getByRole("group",{name:"Acciones"}).count(),0,"esa página no tiene editor de perfil");
  await input.fill("resultados");await page.keyboard.press("Enter");await page.waitForURL(origin+"#results");
  assert.deepEqual(errors,[]);
});

test("Buscador: Ver como actualiza el contexto, Mi perfil recibe el foco y la sesión caducada limpia el diálogo",{skip:!browserModule},async t=>{
  const {open}=await setup(t),{page,errors}=await open();
  await page.keyboard.press("Control+k");const dialog=page.getByRole("dialog",{name:"Buscar en NEXO"}),input=dialog.getByRole("combobox");await input.waitFor({state:"visible"});
  await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});await openProfile(page);await page.locator("[data-view-as]").selectOption("agile");await closeProfile(page);
  await page.keyboard.press("Control+k");await input.fill("estudio");assert.equal(await dialog.getByRole("group",{name:"Tu espacio"}).count(),0);
  await input.fill("mi perfil");await page.keyboard.press("Enter");
  const title=page.locator("[data-profile-editor] h2");await title.waitFor({state:"visible"});assert.equal(await title.evaluate(n=>n===document.activeElement),true);
  await page.locator("[data-profile-editor]").getByRole("button",{name:"Cerrar",exact:true}).click();
  let release,arrived;const pending=new Promise(r=>arrived=r);
  await page.route("**/api/sections/plan",r=>{release=()=>r.fulfill({status:401,json:{error:"authentication_required"}});arrived();});
  await page.locator("[data-plan-refresh]").click();await pending;
  await page.keyboard.press("Control+k");await input.waitFor({state:"visible"});await release();
  await page.locator("[data-session-error]").waitFor({state:"visible"});await dialog.waitFor({state:"hidden"});
  assert.equal(await page.locator('.nx-palette [role="option"]').count(),0);assert.equal(await page.locator(".nx-palette input").getAttribute("aria-activedescendant"),null);assert.deepEqual(errors,[]);
});
