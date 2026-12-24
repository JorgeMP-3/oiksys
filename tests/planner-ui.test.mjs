import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {emptyProfile} from "../public/profile-model.js";
import {tempDir} from "../test-support/tmp.mjs";
const browserModule=process.env.PROFILE_BROWSER_MODULE, shots=process.env.PLANNER_CAPTURES;
const id="00000000-0000-4000-8000-000000000001";
const fixture=JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json",import.meta.url),"utf8"));

// With PLANNER_CAPTURES=<folder> it also saves the screenshots (light and dark, desktop and phone).
test("Planificador: marca, modelo y concesionario, mes anterior al lado, efecto de la decisión y fallo sin cifras viejas",{skip:!browserModule},async t=>{
  const {chromium}=await import(browserModule),dir=await tempDir(t, "nexo-planner-");
  await build(dir,{marca:"OikSys"});const server=createPortalServer({dist:dir}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  for(const [width,height] of [[1440,1000],[390,844]])for(const theme of ["light","dark"]){
    const page=await browser.newPage({viewport:{width,height},colorScheme:theme,locale:"es-ES",timezoneId:"Europe/Madrid"}),errors=[];
    page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error"&&!m.text().startsWith("Failed to load resource"))errors.push(m.text());});
    page.setDefaultTimeout(30_000);await page.clock.setFixedTime(new Date("2026-11-03T09:00:00Z"));
    await page.addInitScript(([k,v])=>{try{localStorage.setItem(k,"oculto");localStorage.setItem("theme",v);}catch{}},[`nexo:bienvenida:${id}:paid`,theme]);
    let mode="ok";const asked=[];
    await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:true,workspace:{slug:"ejemplo"},user:{id,display_name:"Marta Gil",role:"paid",can_manage_roles:false,projects:[]},csrf_token:"synthetic"}}));
    await page.route("**/api/profile",r=>r.fulfill({json:{profile:{...emptyProfile(),status:"complete",theme},csrf_token:"synthetic"}}));
    await page.route("**/api/sections/*",r=>{
      const url=new URL(r.request().url());
      if(!url.pathname.endsWith("/planner"))return r.fulfill({status:503,json:{error:{code:"section_unavailable"}}});
      asked.push(url.search);
      return mode==="ok"?r.fulfill({json:fixture}):r.fulfill({status:503,json:{error:"request_failed"}});
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/shell/#plan`);
    const view=page.locator('[data-view="plan"]');await view.locator(".pl-model").first().waitFor();
    assert.deepEqual(asked,["?month=2026-11"]);
    assert.deepEqual(await view.locator("[data-planner-brands] .ox-chip").evaluateAll(n=>n.map(b=>b.firstChild.textContent)),["Aldora","Brumela","Sin ficha de oferta"]);
    const lumen=view.locator(".pl-model").first();
    assert.equal(await lumen.locator(".ox-card-t").textContent(),"Lumen");
    assert.deepEqual(await lumen.locator(".pl-dealer > b").allTextContents(),["Prueba Hermanos","Motordemo"]);
    assert.match(await lumen.locator(".pl-cell.is-prev").first().textContent(),/Sigue en noviembre.*Anuncios pausados/s);
    assert.equal(await lumen.locator(".pl-decision a").first().getAttribute("href"),"https://plane.oiksys.example/ejemplo/browse/PRUEBAH-412/");
    assert.match(await view.locator("[data-planner-kpis]").textContent(),/Inversión en noviembre/);
    assert.match(await view.locator("[data-planner-cycles]").textContent(),/Brisa Motor/);
    await view.locator("[data-planner-shows] .ox-chip",{hasText:"Con alertas"}).click();
    assert.ok((await view.locator(".pl-card").count())>0);
    assert.equal(await view.locator(".pl-card:not(.has-alert)").count(),0);
    await view.locator("[data-planner-shows] .ox-chip",{hasText:"Todo"}).click();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"sin scroll horizontal");
    if(shots){
      const name=`planificador-${width}-${theme==="light"?"claro":"oscuro"}`;
      await page.mouse.move(width-1,height-1);await page.waitForTimeout(300);
      await page.screenshot({path:join(shots,name+".png"),fullPage:true});
    }
    mode="error";await view.locator("[data-planner-refresh]").click();
    await view.getByText("No hemos podido cargar el Planificador",{exact:true}).waitFor();
    assert.equal(await view.locator("[data-planner-kpis]").textContent(),"","sin cifras de la lectura anterior");
    assert.equal(await view.locator(".pl-card").count(),0);
    assert.deepEqual(errors,[]);await page.close();
  }
});
