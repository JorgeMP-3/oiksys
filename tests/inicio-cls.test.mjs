import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const id = "00000000-0000-4000-8000-000000000001";

test("Inicio: sesión y perfil tardíos conservan CLS ≤0,1 y el primer uso del perfil", { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule), directory = await tempDir(t, "inicio-cls-");
  await build(directory);
  const server = createPortalServer({dist:directory}); server.listen(0,"127.0.0.1"); await once(server,"listening");
  const browser = await chromium.launch({headless:true});
  t.after(async () => {await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
  const origin = `http://127.0.0.1:${server.address().port}`;
  for (const width of [1366,390]) {
    const scores = [];
    for (let run=0;run<3;run++) {
      const page = await browser.newPage({viewport:{width,height:900}}), errors = [];
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript(() => {
        window.layoutShifts=[];
        new PerformanceObserver(list=>{for(const e of list.getEntries())if(!e.hadRecentInput)window.layoutShifts.push({time:e.startTime,value:e.value});}).observe({type:"layout-shift",buffered:true});
      });
      await page.route("**/auth/session",async r=>{
        await new Promise(resolve=>setTimeout(resolve,150));
        return r.fulfill({json:{authenticated:true,workspace:{slug:"demo"},csrf_token:"synthetic-csrf",user:{id,display_name:"Persona de demostración",role:"admin",is_owner:true,can_manage_roles:true,projects:[]}}});
      });
      await page.route("**/api/**",async r=>{
        const path=new URL(r.request().url()).pathname;
        if(path==="/api/profile"){
          await new Promise(resolve=>setTimeout(resolve,250));
          return r.fulfill({json:{csrf_token:"synthetic-csrf",profile:null}});
        }
        if(path==="/api/admin/roles")return r.fulfill({json:{users:[]}});
        if(path.endsWith("/today"))return r.fulfill({json:{schema_version:"nexo-hoy.v1",today:{total:0,items:[]}}});
        if(path.endsWith("/inbox"))return r.fulfill({json:{schema_version:"nexo-recepcion.v1",total:0,items:[],next_cursor:{items:null}}});
        return r.fulfill({status:503,json:{error:"unavailable"}});
      });
      await page.goto(origin+"/shell/#home");
      await page.locator("[data-profile-editor] h2").waitFor({state:"visible"});
      await page.locator("[data-welcome]").waitFor({state:"visible"});
      await page.evaluate(()=>document.fonts.ready); await page.waitForTimeout(550);
      const score = await page.evaluate(() => {
        let max=0,value=0,first=0,last=-Infinity;
        for(const e of window.layoutShifts){if(e.time-last>1000||e.time-first>5000){value=0;first=e.time;}value+=e.value;max=Math.max(max,value);last=e.time;}
        return max;
      });
      scores.push(score);
      assert.match(await page.locator("[data-profile-editor]").textContent(),/Tu Nexo, a tu manera/);
      assert.equal(await page.locator("[data-profile-editor] h2").evaluate(h=>h===document.activeElement),true);
      assert.deepEqual(errors,[]); await page.close();
    }
    scores.sort((a,b)=>a-b);
    t.diagnostic(`${width}px: CLS ${scores.join(", ")}; mediana ${scores[1]}`);
    assert.ok(scores[1]<=.1, `${width}px: CLS mediano ${scores[1]}, pasadas ${scores.join(", ")}`);
  }

  // A failure of the profile must not leave Inicio or the session error covered.
  for(const sessionStatus of [200,401]) {
    const page=await browser.newPage({viewport:{width:1366,height:900}});
    await page.route("**/auth/session",r=>r.fulfill({status:sessionStatus,json:{authenticated:true,workspace:{slug:"demo"},user:{id,role:"studio",display_name:"Demo"}}}));
    await page.route("**/api/**",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
    await page.goto(origin+"/shell/#home");
    if(sessionStatus===401)await page.locator("[data-session-error]").waitFor({state:"visible"});
    else await page.locator("[data-profile-status]").filter({hasText:"Las preferencias no están disponibles"}).waitFor({state:"visible"});
    await page.close();
  }

  const page=await browser.newPage({viewport:{width:1366,height:900}});
  await page.route("**/profile.js*",r=>r.fulfill({status:404,body:"No encontrado"}));
  await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:true,workspace:{slug:"demo"},user:{id,role:"studio",display_name:"Demo"}}}));
  await page.route("**/api/**",r=>r.fulfill({status:503,json:{error:"unavailable"}}));
  const start=Date.now();
  await page.goto(origin+"/shell/#home");
  assert.equal(await page.locator(".nx-shell-loading").isVisible(),true);
  await page.locator('[data-view="home"] h1').waitFor({state:"visible",timeout:30_000});
  assert.ok(Date.now()-start>=8000,"el perfil ausente no libera la carga antes de la válvula");
  const shell=page.locator("[data-nexo-shell]");
  assert.equal(await shell.getAttribute("data-session-pending"),null);
  assert.equal(await shell.getAttribute("data-profile-pending"),null);
  assert.equal(await page.locator(".shell-content").getAttribute("aria-busy"),null);
  await page.close();
});
