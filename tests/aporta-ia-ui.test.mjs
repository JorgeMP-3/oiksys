// «¿Aporta la IA en Grapheus?» in Estudio (aporta_ia of nexo-estudio.v1), with synthetic data: with memory against
// without, reasons in words instead of zeros and the threshold of reviewed pieces.
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {emptyProfile} from "../public/profile-model.js";
import {tempDir} from "../test-support/tmp.mjs";
const browserModule=process.env.PROFILE_BROWSER_MODULE;
const id="00000000-0000-4000-8000-000000000001";
const zeros={bien:0,vigilar:0,mal:0,sin_datos:0,pendientes:0,anuncios:0};
const ok={state:"ok",window:{from:"2026-10-01",to:"2026-10-22",days:14},cobertura:{piezas:26,con_ia:13,sin_ia:12,desconocidas:1},
  memoria_creativa:{state:"ok",primera_aprobacion:{con:0.6667,sin:0.4545},rondas_cambios:{con:0.5,sin:1.25},n:{con:13,sin:12},
    revisadas:{con:12,sin:11},aprobadas_primera:{con:8,sin:5},cambios:{con:6,sin:14},
    jev_14d:{state:"ok",con:{bien:4,vigilar:2,mal:1,sin_datos:1,pendientes:2,anuncios:10},sin:{...zeros}}},
  qa_visual:{state:"ok",evaluadas:20,sin_evaluar:6,senalados:3,criterio:"clarity_below_3",
    confirmados:{state:"unavailable",reason:"missing_explicit_feedback"},descartados:{state:"unavailable",reason:"missing_explicit_feedback"},
    escapados:{state:"unavailable",reason:"missing_change_reason"}},
  min_piezas:10,lectura:"Aprobadas a la primera: con memoria 67%; sin memoria 45%. Comparación descriptiva, sin conclusión causal.",href:"/ejemplo/grapheus/"};
const scarce={...ok,state:"sin_datos",memoria_creativa:{...ok.memoria_creativa,state:"sin_datos",revisadas:{con:12,sin:4},
  primera_aprobacion:{con:0.6667,sin:0.25},jev_14d:{state:"unavailable",reason:"analysis_not_available"}},
  qa_visual:{state:"unavailable",reason:"analysis_not_available"},lectura:"Aún sin datos suficientes: hacen falta 10 piezas revisadas con memoria y 10 sin ella."};
const down={state:"unavailable",window:ok.window,min_piezas:10,href:"/ejemplo/grapheus/",lectura:"No se puede leer la muestra de Grapheus.",
  cobertura:{state:"unavailable",reason:"source_unavailable"},memoria_creativa:{state:"unavailable",reason:"source_unavailable"},qa_visual:{state:"unavailable",reason:"source_unavailable"}};
const humanQa={...ok,qa_visual:{...ok.qa_visual,claridad_sin_evaluar:2,sin_valorar:4,
  confirmados:{state:"ok",n:5},descartados:{state:"ok",n:0},
  escapados:{state:"ok",legal:2,cifras:1,evaluables:4,peticiones:7,sin_motivo:2,sin_qa_previa:1,criterio:"human_change_after_evaluated_qa"}}};

async function open(t,aporta,{version="v1",width=1280,aiStatus=200}={}){
  const {chromium}=await import(browserModule),dir=await tempDir(t, "aporta-ui-");
  await build(dir);const server=createPortalServer({dist:dir}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],calls=[],controls={version,aiStatus,aiHandler:null};page.on("pageerror",e=>errors.push(e.message));page.setDefaultTimeout(30_000);
  await page.route("**/auth/session",route=>route.fulfill({json:{authenticated:true,workspace:{slug:"ejemplo"},csrf_token:"synthetic-csrf",user:{id,display_name:"Persona Sintética",role:"studio",can_manage_roles:false,projects:[{id,name:"Cliente"}]}}}));
  await page.route("**/api/profile",route=>route.fulfill({json:{csrf_token:"synthetic-csrf",profile:{...emptyProfile(),status:"skipped"}}}));
  await page.route("**/api/sections/*",route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/studio-ai")){
      calls.push(url);if(controls.aiHandler)return controls.aiHandler(route,url);
      return route.fulfill({status:controls.aiStatus,json:controls.aiStatus===200?{schema_version:"nexo-estudio-aporta-ia.v1",workspace_slug:"ejemplo",aporta_ia:aporta}:{error:"request_failed"}});
    }
    if(!url.pathname.endsWith("/studio"))return route.fulfill({status:503,json:{error:"request_failed"}});
    return route.fulfill({json:{schema_version:"nexo-estudio."+controls.version,pending:[{work_item:{id,name:"Pendiente sintético",href:"/ejemplo/browse/TEST-1/"},kind:"design",phase:"producing"}],to_review:[],performance:[],next_cursor:{pending:controls.version==="v2"?"opaque-next":null,to_review:null,performance:null},...(controls.version==="v1"&&aporta!==undefined?{aporta_ia:aporta}:{})}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/shell/#studio`);
  return {page,errors,box:page.locator("[data-aporta]"),calls,controls};
}
const cells=async box=>(await box.locator("tbody tr").evaluateAll(rows=>rows.map(r=>[...r.children].map(c=>c.innerText.replace(/\s+/g," ").trim()))));

for(const version of ["v1","v2"])test(`Estudio ${version}: neither offers nor asks for the comparison of Grapheus`,{skip:!browserModule},async t=>{
  const {page,box,calls,errors}=await open(t,ok,{version});
  await page.locator('[data-panel-block="pending"][data-state="ready"]').waitFor();
  assert.equal(await box.count(),0);
  assert.equal(calls.length,0);
  assert.deepEqual(errors,[]);
});

test("aporta_ia: with memory against without, Jev at 14 days and visual QA, readable and with no invented zeros",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,errors,box}=await open(t,ok);await box.getByText(ok.lectura,{exact:true}).waitFor();
  assert.equal(await box.locator("[data-aporta-window]").textContent(),"Propuestas creadas del 1 oct 2026 al 22 oct 2026. Jev, a 14 días de cada anuncio.");
  assert.match(await box.textContent(),/26 piezas en la muestra: 13 con memoria, 12 sin memoria y 1 sin saber\./);
  assert.deepEqual(await box.locator("thead th").allTextContents(),["","Con memoria","Sin memoria"]);
  assert.deepEqual(await cells(box),[
    ["Aprobadas a la primera","67 % 8 de 12 revisadas","45 % 5 de 11 revisadas"],
    ["Rondas de cambios por pieza","0,5 6 cambios en 12 piezas","1,3 14 cambios en 11 piezas"],
    ["Jev a 14 días","4 bien · 2 vigilar · 1 mal 10 anuncios: 2 aún sin 14 días, 1 sin lectura","Sin anuncios enlazados"]]);
  assert.match(await box.locator(".nx-aporta-qa").textContent(),/^20 evaluadas · 3 señaladas · 6 sin evaluar$/);
  assert.match(await box.textContent(),/Señales confirmadas por una persona: Todavía no se registra si una persona confirma o descarta cada señal\./);
  assert.match(await box.textContent(),/Problemas que se escaparon: Todavía no se registra el motivo de cada cambio\./);
  assert.equal(await box.locator("[data-aporta-link]").getAttribute("href"),"https://plane.oiksys.example/ejemplo/grapheus/");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);
});

test("aporta_ia: below min_piezas nothing is compared and what is not available says why",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {errors,box}=await open(t,scarce);await box.getByText(scarce.lectura,{exact:true}).waitFor();
  const rows=await cells(box);
  assert.equal(rows[0][1],"67 % 8 de 12 revisadas");
  assert.equal(rows[0][2],"Aún sin datos suficientes 4 de 10 piezas revisadas");
  assert.equal(rows[1][2],"Aún sin datos suficientes 4 de 10 piezas revisadas");
  assert.deepEqual(rows[2].slice(1),Array(2).fill("No disponible Analysis no está disponible para alguno de estos proyectos."),"el motivo manda sobre el umbral");
  assert.match(await box.locator(".nx-aporta-part").nth(1).textContent(),/^QA visualAnalysis no está disponible para alguno de estos proyectos\.$/);
  assert.equal(await box.locator(".nx-aporta-human").count(),0);
  assert.deepEqual(errors,[]);
});

test("aporta_ia: shows a failure or a missing field (earlier image)",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const fallen=await open(t,down);await fallen.box.getByText("No se puede leer la muestra de Grapheus.",{exact:true}).waitFor();
  assert.match(await fallen.box.locator(".nx-aporta-reason").textContent(),/^Grapheus no responde ahora\.$/);
  assert.equal(await fallen.box.locator("table").count(),0);
  assert.doesNotMatch(await fallen.box.locator("[data-aporta-body]").textContent(),/\b0\b/);
  const old=await open(t,undefined);await old.page.locator('[data-panel-block="pending"][data-state]').waitFor();
  await old.page.waitForFunction(()=>!document.querySelector('[data-panel-block="pending"]')?.matches('[data-state="loading"]'));
  assert.equal(await old.box.isVisible(),false);
  assert.deepEqual([...fallen.errors,...old.errors],[]);
});

test("aporta_ia: new QA counts human ratings and breaks down requests without inferring errors",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,errors,box}=await open(t,humanQa);await box.getByText(ok.lectura,{exact:true}).waitFor();
  assert.deepEqual(await box.locator(".nx-aporta-human li").allTextContents(),[
    "Señales confirmadas por una persona: 5",
    "Señales descartadas: 0",
    "Peticiones de cambio tras la QA: Legal: 2 · cifras: 1Evaluables: 4 · peticiones: 7 · sin motivo: 2 · sin QA previa: 1"]);
  assert.match(await box.textContent(),/Señales sin valorar: 4/);
  assert.match(await box.textContent(),/QA sin puntuación de claridad: 2/);
  assert.match(await box.textContent(),/No acredita errores legales o de cifras ni que Jev pudiera detectarlos\./);
  assert.doesNotMatch(await box.locator(".nx-aporta-human").textContent(),/no disponible/i);
  await page.setViewportSize({width:375,height:812});
  await page.evaluate(()=>document.documentElement.dataset.theme="dark");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
});

test("aporta_ia: QA sin_datos and counters n=0 are not presented as zero problems",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const value={...humanQa,qa_visual:{...humanQa.qa_visual,state:"sin_datos",evaluadas:0,sin_evaluar:0,senalados:0,claridad_sin_evaluar:0,sin_valorar:0,
    confirmados:{state:"sin_datos",n:0},descartados:{state:"sin_datos",n:0},
    escapados:{state:"sin_datos",legal:0,cifras:0,evaluables:0,peticiones:0,sin_motivo:0,sin_qa_previa:0}}};
  const {errors,box}=await open(t,value);await box.getByText(ok.lectura,{exact:true}).waitFor();
  const qa=box.locator(".nx-aporta-part").nth(1);
  assert.equal(await qa.getByText("Sin datos todavía.",{exact:true}).count(),1);
  for(const text of await qa.locator(".nx-aporta-human li").allTextContents())assert.match(text,/: Sin datos todavía\.$/);
  assert.doesNotMatch(await qa.textContent(),/\b0\b|no disponible/i);assert.deepEqual(errors,[]);
});

test("aporta_ia: with no ratings or no sample to assess it keeps the coverage and the reasons",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const value={...humanQa,qa_visual:{...humanQa.qa_visual,confirmados:{state:"sin_datos",n:0},descartados:{state:"unavailable",reason:"source_unavailable"},
    escapados:{state:"sin_datos",legal:0,cifras:0,evaluables:0,peticiones:3,sin_motivo:2,sin_qa_previa:1}}};
  const {errors,box}=await open(t,value);await box.getByText(ok.lectura,{exact:true}).waitFor();
  assert.deepEqual(await box.locator(".nx-aporta-human li").allTextContents(),[
    "Señales confirmadas por una persona: Sin datos todavía.","Señales descartadas: Grapheus no responde ahora.",
    "Peticiones de cambio tras la QA: Sin datos todavía.Evaluables: 0 · peticiones: 3 · sin motivo: 2 · sin QA previa: 1"]);
  assert.doesNotMatch(await box.locator(".nx-aporta-human").textContent(),/Legal: 0|cifras: 0/);assert.deepEqual(errors,[]);
});

for(const width of [1440,375])test(`Estudio v1 Chromium ${width}: embedded block with no extra request`,{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,box,calls,errors}=await open(t,ok,{width});await box.getByText(ok.lectura,{exact:true}).waitFor();
  assert.equal(calls.length,0);assert.equal(await box.locator("summary").isVisible(),false);
  assert.equal(await box.locator("[data-aporta-disclosure]").getAttribute("open"),"");
  assert.equal(await page.getByText("Pendiente sintético",{exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
});

for(const width of [1440,375])test(`Estudio v2 Chromium ${width}: closed until opened, one read and independent paging`,{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,box,calls,controls,errors}=await open(t,humanQa,{version:"v2",width});
  await box.locator("summary").waitFor({state:"visible"});await box.scrollIntoViewIfNeeded();
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  assert.equal(calls.length,0);assert.equal(await box.locator("[data-aporta-disclosure]").getAttribute("open"),null);
  let release;const gate=new Promise(resolve=>release=resolve);
  controls.aiHandler=async route=>{await gate;return route.fulfill({json:{schema_version:"nexo-estudio-aporta-ia.v1",workspace_slug:"ejemplo",aporta_ia:humanQa}});};
  await box.locator("summary").click();await box.getByText("Cargando comparación…",{exact:true}).waitFor();
  const height=(await box.locator("[data-aporta-content]").boundingBox()).height;assert.equal(calls.length,1);release();
  await box.getByText(ok.lectura,{exact:true}).waitFor();assert.equal((await box.locator("[data-aporta-content]").boundingBox()).height,height);
  assert.equal(await box.locator(".nx-aporta-human li").count(),3);
  await box.locator("summary").click();await box.locator("summary").click();
  await page.locator('[data-next-list="pending"]').click();await page.waitForLoadState("networkidle");
  assert.equal(calls.length,1);assert.equal(await box.getByText(ok.lectura,{exact:true}).count(),1,"paginar conserva las métricas ya leídas");
  assert.equal(await page.getByText("Pendiente sintético",{exact:true}).count(),1);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
  if(process.env.APORTA_SCREENSHOTS){await mkdir(process.env.APORTA_SCREENSHOTS,{recursive:true});await box.screenshot({path:join(process.env.APORTA_SCREENSHOTS,`estudio-v2-${width}.png`)});}
});

test("Estudio v2: 404/503 of the new section stay in the block, with a retry",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  for(const aiStatus of [404,503]){
    const {page,box,calls,controls,errors}=await open(t,ok,{version:"v2",aiStatus});
    await box.locator("summary").click();await box.getByText("No disponible ahora.",{exact:true}).waitFor();
    assert.equal(calls.length,1);assert.equal(await box.locator("table").count(),0);
    assert.equal(await page.locator('[data-panel-block="pending"]').getAttribute("data-state"),"ready");
    assert.equal(await page.locator('[data-view="studio"] .shell-load-error').count(),0);
    assert.equal(await page.getByText("Pendiente sintético",{exact:true}).count(),1);
    controls.aiStatus=200;await box.getByRole("button",{name:"Volver a intentar",exact:true}).click();await box.getByText(ok.lectura,{exact:true}).waitFor();
    assert.equal(calls.length,2);assert.deepEqual(errors,[]);
  }
});

test("Estudio v2: filters with no cursors, old answers discarded and back to v1",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,box,calls,controls,errors}=await open(t,ok,{version:"v2"}),form=page.locator('[data-piece-filters="studio"]');
  await box.locator("summary").waitFor({state:"visible"});
  await form.locator('[name="mine"]').selectOption("1");await form.locator('[name="kind"]').selectOption("video");
  await form.getByRole("button",{name:"Aplicar",exact:true}).click();await page.waitForLoadState("networkidle");assert.equal(calls.length,0);
  let release;const gate=new Promise(resolve=>release=resolve);
  controls.aiHandler=async route=>{await gate;return route.fulfill({json:{schema_version:"nexo-estudio-aporta-ia.v1",aporta_ia:ok}});};
  await box.locator("summary").click();await box.getByText("Cargando comparación…",{exact:true}).waitFor();
  assert.equal(calls[0].searchParams.get("mine"),"1");assert.equal(calls[0].searchParams.get("kind"),"video");
  const newer={...ok,lectura:"Lectura nueva"};controls.aiHandler=route=>route.fulfill({json:{schema_version:"nexo-estudio-aporta-ia.v1",aporta_ia:newer}});
  await form.locator('[name="kind"]').selectOption("design");await form.getByRole("button",{name:"Aplicar",exact:true}).click();await box.getByText(newer.lectura,{exact:true}).waitFor();
  assert.equal(calls.length,2);assert.equal(calls[1].searchParams.get("kind"),"design");assert.equal([...calls[1].searchParams.keys()].some(k=>k.startsWith("cursor_")),false);
  release();await page.waitForLoadState("networkidle");assert.equal(await box.getByText(newer.lectura,{exact:true}).count(),1);
  controls.version="v1";await form.getByRole("button",{name:"Aplicar",exact:true}).click();await box.getByText(ok.lectura,{exact:true}).waitFor();
  assert.equal(calls.length,2);assert.equal(await box.locator("summary").isVisible(),false);assert.deepEqual(errors,[]);
});

test("Estudio v2: signing out discards the comparison still in flight",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {page,box,controls,errors}=await open(t,ok,{version:"v2"});
  let release;const gate=new Promise(resolve=>release=resolve);
  controls.aiHandler=async route=>{await gate;return route.fulfill({json:{schema_version:"nexo-estudio-aporta-ia.v1",aporta_ia:ok}});};
  await box.locator("summary").click();await box.getByText("Cargando comparación…",{exact:true}).waitFor();
  await page.route("**/api/sections/paid",route=>route.fulfill({status:401,json:{error:"authentication_required"}}));
  await page.locator('nav [data-section="paid"]').click();await page.locator("[data-session-error]").waitFor({state:"visible"});
  release();await page.waitForLoadState("networkidle");
  assert.equal(await box.locator("[data-aporta-body]").textContent(),"");assert.equal(await box.locator("[data-aporta-window]").textContent(),"");
  assert.equal(await box.locator("[data-aporta-disclosure]").getAttribute("open"),null);assert.equal(await box.isVisible(),false);assert.deepEqual(errors,[]);
});
