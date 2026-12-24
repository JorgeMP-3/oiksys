// A walk through the portal with synthetic data and session: notices (nexo-avisos.v1) and notifications
// (nexo-notificaciones.v1) of Inicio, «Así funciona NEXO», videos with chapters, Aplicaciones and reduced motion.
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {closeFirstProfile} from "../test-support/menu.mjs";
import {readFile} from "node:fs/promises";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {videosManifest} from "../src/pages.mjs";
import {tempDir} from "../test-support/tmp.mjs";
const browserModule=process.env.PROFILE_BROWSER_MODULE;
const id="00000000-0000-4000-8000-000000000001",work={id,key:"DEMO-1",name:"Pieza sintética",href:"/ejemplo/browse/DEMO-1/"};
const planeGuideIds=JSON.parse(await readFile(new URL('../content/guides.json',import.meta.url))).guides.filter(g=>g.tool==='plane').map(g=>'v-'+g.id);

async function setup(t){
  const {chromium}=await import(browserModule),dir=await tempDir(t, "v4-ui-");
  await build(dir);const server=createPortalServer({dist:dir}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  return {browser,origin:`http://127.0.0.1:${server.address().port}`};
}
async function session(page,{notices="counts",notifications="list"}={}){
  const calls=[];
  await page.route("**/auth/session",route=>route.fulfill({json:{authenticated:true,workspace:{slug:"ejemplo"},csrf_token:"synthetic-csrf",user:{id,display_name:"Persona Sintética",role:"admin",can_manage_roles:true,is_owner:true,projects:[{id,name:"Cliente"}]}}}));
  await page.route("**/api/profile",route=>route.fulfill({json:{csrf_token:"synthetic-csrf",profile:null}}));
  await page.route("**/api/admin/roles",route=>route.fulfill({json:{users:[]}}));
  await page.route("**/api/sections/*",route=>{
    const url=new URL(route.request().url());calls.push(url.pathname);
    if(url.pathname.endsWith("today"))return route.fulfill({json:{schema_version:"nexo-hoy.v1",today:{total:2,items:[{name:"Mi tarea sintética",href:work.href,date:"2026-10-22"},{name:"Otra tarea",href:work.href}]}}});
    if(url.pathname.endsWith("inbox"))return route.fulfill({json:{schema_version:"nexo-recepcion.v1",total:3,items:[{id,channel:"email",received_at:"2026-10-22T08:00:00+00:00",title:"Entrada sintética",project:{id,name:"Recepción"},unassigned:true,href:`/ejemplo/projects/${id}/intake/`}],next_cursor:{items:null}}});
    if(url.pathname.endsWith("notices"))return notices==="error"?route.fulfill({status:503,json:{error:"request_failed"}}):route.fulfill({json:{schema_version:"nexo-avisos.v1",workspace_slug:"ejemplo",
      inbox:{count:3,more:false},to_review:{count:50,more:true},alerts:notices==="no-jev"?{state:"unavailable",reason:"flag_disabled"}:{count:1,more:false},offer_alerts:{count:0,more:false},ready_to_publish:{count:1,more:false}}});
    if(url.pathname.endsWith("notifications"))return route.fulfill({json:{schema_version:"nexo-notificaciones.v1",workspace_slug:"ejemplo",href:"/ejemplo/notifications/",
      unread:{total:1,mentions:1},items:notifications==="empty"?[]:[
        {id,kind:"mention",verb:"updated",value:null,actor:{id,display_name:"Lucía"},work_item:{...work,key:"DEMO-1"},project:{id,identifier:"DEMO",name:"Cliente"},created_at:"2026-10-22T08:00:00Z",read:false},
        {id:"00000000-0000-4000-8000-000000000002",kind:"state",verb:"updated",value:"Revisión",actor:{id,display_name:"Mario"},work_item:{...work,key:"DEMO-1"},project:{id,identifier:"DEMO",name:"Cliente"},created_at:"2026-10-21T08:00:00Z",read:true},
        {id:"00000000-0000-4000-8000-000000000003",kind:"comment",verb:"created",value:null,actor:null,work_item:{...work,key:"DEMO-2",href:"https://evil.test/ejemplo/"},project:{id,identifier:"DEMO",name:"Cliente"},created_at:"2026-10-20T08:00:00Z",read:false}]}});
    return route.fulfill({status:404,json:{}});
  });
  return calls;
}

test("Inicio v4: avisos de nexo-avisos.v1 según el rol, notificaciones de Plane y sin precargar departamentos",{skip:!browserModule},async t=>{
  const {browser,origin}=await setup(t),page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(30_000);
  await page.clock.setFixedTime(new Date('2026-10-22T12:00:00Z'));
  const calls=await session(page);
  await page.goto(origin+"/shell/");await page.getByText("Mi tarea sintética",{exact:true}).waitFor();
  const notices=page.locator("[data-notice-list] .nx-notice");await page.waitForFunction(()=>document.querySelectorAll("[data-notice-list] .nx-notice").length===4);
  assert.deepEqual((await notices.allTextContents()).map(s=>s.replace(/\s+/g," ").trim()),["3conversaciones por clasificarEn Plane, Recepción","50+piezas en revisiónEn Estudio","1alerta de JevEn Paid Media","1pieza lista para publicarEn Paid Media"]);
  assert.match(await page.locator("[data-home-summary]").textContent(),/^2 piezas para hoy y 4 avisos en tus departamentos\.$/);
  assert.ok(!calls.some(path=>/\/(studio|paid)$/.test(path)),"Inicio ya no pide las listas de los departamentos");
  // Notifications: a sentence in Spanish, links only to Plane, without marking anything as read from here.
  const notifs=page.locator("[data-notifs]");await notifs.getByText("Lucía",{exact:true}).waitFor();
  assert.equal(await notifs.locator("[data-notif-count]").textContent(),"2 sin leer");
  assert.equal(await notifs.locator("[data-notif-all]").getAttribute("href"),"https://plane.oiksys.example/ejemplo/notifications/");
  const rows=await notifs.locator("[data-notif-list] .nx-notif").allTextContents();
  assert.match(rows[0],/Lucía te ha mencionado en DEMO-1 Pieza sintética/);
  assert.match(rows[1],/Mario ha cambiado el estado de DEMO-1 Pieza sintética a «Revisión»/);
  assert.equal(await notifs.locator("[data-notif-list] .nx-notif").nth(2).evaluate(n=>n.tagName),"DIV","un enlace fuera de Plane no se pinta");
  assert.equal(await notifs.locator(".nx-unread-dot:not([hidden])").count(),2);
  assert.equal(await notifs.getByRole("button").count(),0,"solo lectura: nada que marcar");
  assert.deepEqual(await notifs.locator('[data-notif-list] .nx-notif-group > h3').allTextContents(),['Hoy','Ayer','Anteriores']);
  assert.deepEqual(await notifs.locator('[data-notif-list] .nx-notif-avatar').allTextContents(),['L','M','P']);
  assert.equal(await notifs.locator('img').count(),0,'los avatares usan iniciales locales');
  assert.match(await notifs.locator('[data-notif-list] .nx-notif').first().textContent(),/Mención/);
  assert.match(await notifs.locator('time').first().textContent(),/^Hoy,/);
  assert.match(await notifs.locator('time').first().getAttribute('aria-label'),/22 oct 2026/);
  // Ver como Agile Coach: Estudio and Paid out, from the notices too.
  await page.locator("[data-view-as]").selectOption("agile");
  assert.equal(await page.locator('nav [data-section="studio"]').isVisible(),false);
  assert.deepEqual((await notices.allTextContents()).map(s=>s.slice(0,1)),["3"]);
  assert.deepEqual(errors,[]);
  // Jev off: no figure appears, not even zero. Counters down: a clear notice, not gaps.
  const other=await browser.newPage();await session(other,{notices:"no-jev",notifications:"empty"});await other.goto(origin+"/shell/");
  await other.waitForFunction(()=>document.querySelectorAll("[data-notice-list] .nx-notice").length===3);
  assert.ok(!(await other.locator("[data-notice-list]").textContent()).includes("Jev"));
  await other.getByText("Nada nuevo. Lo que pase en tus piezas aparecerá aquí.",{exact:true}).waitFor();
  const down=await browser.newPage();await session(down,{notices:"error"});await down.goto(origin+"/shell/");
  await down.getByText("Los avisos no están disponibles ahora.",{exact:true}).waitFor();
});

test("Inicio: «Tus incidencias» con la sesión de Issues y sus permisos; sin ella no aparece y Nexo sigue",{skip:!browserModule},async t=>{
  const {browser,origin}=await setup(t),errors=[];
  const issues=async(page,mode)=>{
    const calls=[];
    await page.route("**/api/issues/*",route=>{const path=new URL(route.request().url()).pathname;calls.push(path);
      if(mode==="out")return route.fulfill({status:401,json:{error:"Tu sesión ha caducado. Vuelve a entrar."}});
      if(path.endsWith("/me"))return route.fulfill({json:{email:"persona@synthetic.test",admin:false,createRepos:mode==="none"?[]:["empresa-ejemplo/plane"],grants:mode==="none"?[]:[{repo:"empresa-ejemplo/plane",number:41},{repo:"empresa-ejemplo/portal",number:18},{repo:"empresa-ejemplo/plane",number:57}],csrf:"x"}});
      return route.fulfill({json:{items:[{repo:"empresa-ejemplo/portal",number:18,title:"Cerrada sintética",state:"closed"},{repo:"empresa-ejemplo/plane",number:41,title:"Abierta sintética",state:"open"},{repo:"empresa-ejemplo/plane",number:57,title:"Otra abierta",state:"open"}],total:3,nextOffset:null}});
    });return calls;
  };
  const page=await browser.newPage({viewport:{width:1280,height:900}});page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(30_000);
  await session(page);const calls=await issues(page,"shared");await page.goto(origin+"/shell/");
  const card=page.locator("[data-issues-card]");await card.getByText("Abierta sintética",{exact:true}).waitFor();
  assert.equal(await card.locator("[data-issues-count]").textContent(),"2 abiertas");
  assert.deepEqual(await card.locator(".nx-issue-text b").allTextContents(),["Abierta sintética","Otra abierta","Cerrada sintética"],"primero las abiertas");
  assert.equal(await card.locator(".nx-issue").first().getAttribute("href"),"/incidencias/#ver=empresa-ejemplo/plane/41");
  assert.equal(await card.locator("[data-issues-create]").isVisible(),true);
  await page.waitForFunction(()=>[...document.querySelectorAll("[data-notice-list] .nx-notice")].some(n=>n.textContent.includes("incidencias abiertas")));
  assert.match(await page.locator('[data-notice-list] a[href="#tus-incidencias"]').textContent(),/^2incidencias abiertasEn Incidencias$/);
  assert.match(await page.locator("[data-home-summary]").textContent(),/4 avisos en tus departamentos\.$/,"las incidencias no cuentan como departamento");
  assert.deepEqual(calls,["/api/issues/me","/api/issues/issues"]);
  assert.deepEqual(errors,[]);
  // With none shared: the card says so, with no notice; without being able to create, with no link.
  const none=await browser.newPage();await session(none);await issues(none,"none");await none.goto(origin+"/shell/");
  await none.getByText("Todavía no te han compartido ninguna. Las que crees aparecen aquí cuando te las habiliten.",{exact:true}).waitFor();
  assert.equal(await none.locator("[data-issues-create]").isVisible(),false);
  assert.equal(await none.locator('[data-notice-list] a[href="#tus-incidencias"]').count(),0);
  // With no session of Issues: nothing of Incidencias and the session of Nexo stands.
  const out=await browser.newPage();await session(out);await issues(out,"out");await out.goto(origin+"/shell/");
  await out.getByText("Mi tarea sintética",{exact:true}).waitFor();await out.waitForTimeout(500);
  assert.equal(await out.locator("[data-issues-card]").isVisible(),false);
  assert.equal(await out.locator("[data-session-error]").isVisible(),false);
});

test("«Así funciona NEXO»: nada se descarga hasta pulsar, abre en su capítulo y ocultarlo se recuerda",{skip:!browserModule},async t=>{
  const {browser,origin}=await setup(t),context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage(),media=[];page.setDefaultTimeout(30_000);
  page.on("request",r=>{if(/\.(mp4|vtt)$/.test(new URL(r.url()).pathname))media.push(r.url());});
  await session(page);await page.goto(origin+"/shell/");await page.getByText("Mi tarea sintética",{exact:true}).waitFor();await closeFirstProfile(page);
  const intro=page.locator("aside[data-intro]");assert.ok(await intro.isVisible());assert.deepEqual(media,[]);
  await intro.getByRole("button",{name:"Buscador",exact:true}).click();
  await page.waitForFunction(()=>{const v=document.querySelector(".nx-player video");return v&&v.currentTime>=9&&!v.paused;});
  assert.equal(await page.locator(".nx-player video").evaluate(v=>v.textTracks.length),1);
  assert.equal(await page.locator(".nx-player [data-at][aria-current]").textContent(),"0:10Buscador");
  await page.keyboard.press("Escape");await page.waitForFunction(()=>!document.querySelector(".nx-player").open);
  await page.getByRole("button",{name:"Ocultar «Así funciona Nexo»"}).click();await page.waitForFunction(()=>getComputedStyle(document.querySelector("aside[data-intro]")).display==="none");
  // On coming back, hidden from before painting: the attribute is already there when the DOM is read.
  await page.reload({waitUntil:"domcontentloaded"});
  assert.equal(await page.locator("aside[data-intro]").evaluate(el=>getComputedStyle(el).display),"none");
  await page.goto(origin+"/guias/");assert.equal(await page.locator('#v-nexo .nx-poster[data-play="nexo"]').count(),1,"el vídeo sigue en Guías");
});

test("Guías: el VTT quemado no se activa solo y sigue siendo seleccionable",{skip:!browserModule},async t=>{
  const {browser,origin}=await setup(t);
  const guides=JSON.parse(await readFile(new URL("../content/guides.json",import.meta.url),"utf8"));
  for(const burned of [true,false,undefined]){
    const page=await browser.newPage({locale:"es-ES"});
    const manifest=videosManifest(guides);
    if(burned!==undefined)manifest.nexo.captions_burned=burned;
    await page.route("**/guias/videos.json",route=>route.fulfill({json:manifest}));
    await page.goto(origin+"/guias/");
    await page.locator('#v-nexo .nx-poster[data-play="nexo"]').click();
    await page.waitForFunction(()=>document.querySelector('.nx-player video')?.readyState>=1);
    const track=page.locator('.nx-player track');
    assert.equal(await track.count(),1);
    assert.ok((await track.getAttribute("src")).endsWith("/guias/video/nexo.vtt"));
    assert.equal(await track.evaluate(t=>t.default),burned!==true);
    assert.equal(await page.locator('.nx-player video').evaluate(v=>v.textTracks[0].mode),burned===true?"disabled":"showing");
    await page.locator('.nx-player video').evaluate(v=>{v.textTracks[0].mode="showing";});
    assert.equal(await page.locator('.nx-player video').evaluate(v=>v.textTracks[0].mode),"showing");
    await page.close();
  }
});

test("Aplicaciones y Guías: ilustraciones al llegar, índice que sigue la app y filtros; quietas con movimiento reducido",{skip:!browserModule},async t=>{
  const {browser,origin}=await setup(t),page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(30_000);
  await page.goto(origin+"/aplicaciones/");
  // The card in view marks its entry in the index (#192).
  const plane=page.locator("#app-plane");await plane.evaluate(e=>e.scrollIntoView({block:"center"}));
  // The illustration (public/art.js) comes in on being seen and again on passing over the card: the pointer passes over
  // the title (not over the drawing, which would start its loop) and the test waits to see its GSAP timeline running.
  await plane.locator("h3").hover();
  await page.waitForFunction(()=>!("intro" in document.documentElement.dataset)&&window.gsap?.getTweensOf(document.querySelectorAll("#app-plane [data-art] svg *"),true).length>0);
  await page.waitForFunction(()=>document.querySelector('[data-index] a[aria-current]')?.getAttribute("href")==="#app-plane");
  const mapLink=page.locator('#conexiones a[href="/conexiones/"]');
  await mapLink.click(); await page.waitForURL(/\/conexiones\/$/);
  assert.equal(await page.locator(".diagram-wide").isVisible(),true);
  await page.goto(origin+"/guias/");await page.getByRole("button",{name:"Plane",exact:true}).click();
  assert.deepEqual(await page.locator(".nx-vcard:not([hidden])").evaluateAll(cards=>cards.map(card=>card.id)),planeGuideIds,"el filtro muestra todas las guías de Plane del catálogo");
  assert.deepEqual(errors,[]);
  const still=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:"reduce"});
  for(const path of ["/aplicaciones/","/shell/"]){
    if(path==="/shell/")await session(still);
    await still.goto(origin+path);for(let y=0;y<4;y++){await still.mouse.wheel(0,900);await still.waitForTimeout(150);}
    assert.equal(await still.evaluate(()=>document.getAnimations().length),0,`sin animaciones en ${path}`);
  }
});
