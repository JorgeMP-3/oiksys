import {test} from "node:test";
import assert from "node:assert/strict";
import {EventEmitter,once} from "node:events";
import {mkdir} from "node:fs/promises";
import {join} from "node:path";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {ORIENTATION_STATES,ORIENTATION_REASONS,ORIENTATION_UNITS,orientationMetric} from "../public/creative-orientation.js";
import {emptyProfile} from "../public/profile-model.js";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule=process.env.PROFILE_BROWSER_MODULE,id="00000000-0000-4000-8000-000000000001";
const part=(unit,fields={},reason=null)=>({state:reason?(["no_observations","insufficient_sample","source_not_instrumented"].includes(reason)?"sin_datos":"unavailable"):"ok",reason,unit,...fields});
const metric=(value,unit="piece",reason=null)=>part(unit,{value},reason);
const counts=(unit,values)=>Object.fromEntries(Object.entries(values).map(([key,n])=>[key,metric(n,unit)]));
const row=(unit,fields)=>part(unit,{piece_type:"vn",...fields});
function sample(){
  const duration=part("second",{...counts("piece",{n:10,sin_inicio:0,sin_fin:2,invalidos:0}),mediana_segundos:metric(3600,"second"),media_segundos:metric(4800,"second")});
  const flow=part("candidate",{cohortes:[row("candidate",{...counts("piece",{piezas:12}),...counts("candidate",{candidatos_generados:18,aprobados:10,sin_decidir:6,obsoletos:2}),...counts("operation",{operaciones:20,sin_cambios:1,escalados:2,sin_motivo:0}),...counts("attempt",{intentos:22,fallidos:2,en_preparacion:1}),motivos:[]})]});
  const value=part("piece",{schema_version:"grapheus.orientation-metrics.v1",min_muestra:10,window:{from:"2026-10-01",to:"2026-10-24",basis:"piece_created_at",outcome_days:14},href:"/ejemplo/grapheus/",lectura:"Lectura descriptiva.",
    cobertura:part("piece",{...counts("piece",{piezas:24,con_candidato:20,sin_candidato:4,sin_tipo:1,sin_linaje:2}),cohortes:[row("piece",{origen_base:"mac",piezas:metric(24)})],video_nativo:part("piece",{...counts("piece",{piezas:2,con_revision:1,sin_revision:1}),cobertura_completa:false})}),
    candidatas:part("candidate",{mac:flow,nivel0:structuredClone(flow),nivel1:part("candidate",{},"source_not_instrumented"),servidor:part("candidate",{cohortes:[]},"no_observations"),desconocido:part("candidate",{cohortes:[]},"no_observations")}),
    revision:part("review_cycle",{cohortes:[row("review_cycle",{origen_tecnico:"mac",...counts("piece",{piezas:12}),...counts("review_cycle",{ciclos:14,revisados:10,aprobados:8,aprobados_primera:7,con_cambios:3,sin_decidir:4,obsoletos:1}),rondas_total:metric(5,"round"),primera_aprobacion:metric(.7,"ratio"),rondas_media:metric(.5,"rounds_per_review_cycle")})]}),
    tiempos:part("second",{cohortes:[row("second",{origen_base:"mac",piezas:metric(12),inicio:part("piece",counts("piece",{alta:8,confirmacion_ficha:2,sin_confirmacion:2})),aprobacion:duration,entrega:structuredClone(duration),aprobacion_final:structuredClone(duration)})]}),
    jev_14d:part("ad",{basis:"first_seen_at_plus_14d",attribution:"work_item_link",cohortes:[row("ad",{origen_base:"mac",...counts("piece",{piezas:12,con_enlace:10,sin_enlace:2,piezas_con_veredicto:8}),...counts("ad",{anuncios:16,maduros:12,pendientes:4,bien:6,vigilar:4,mal:2,sin_datos:0}),distribucion:part("ratio",{bien:metric(.5,"ratio"),vigilar:metric(1/3,"ratio"),mal:metric(1/6,"ratio")})})]}),
    qa_humana:part("finding",{cohortes:[row("finding",{origen_tecnico:"mac",...counts("piece",{piezas:12,piezas_con_respuesta:8}),...counts("candidate",{candidatos:18,evaluados:14,sin_evaluar:4}),...counts("finding",{hallazgos:20,utiles:8,no_utiles:2,sin_valorar:10}),tasa_utilidad:metric(.8,"ratio")})]})});
  return {schema_version:"nexo-estudio-orientacion.v1",generated_at:"2026-10-24T12:00:00Z",workspace_slug:"ejemplo",filters:{project_ids:[],assignee_ids:[],kind:"all"},orientacion_creativa:value,next_cursor:{}};
}

test("F5: traducciones cubren todo State/Reason/Unit del contrato Plane-v2#1354",()=>{
  // Normative vocabulary of §3 of the contract; not derived from the implementation.
  assert.deepEqual(Object.keys(ORIENTATION_STATES).sort(),["ok","sin_datos","unavailable"]);
  assert.deepEqual(Object.keys(ORIENTATION_REASONS).sort(),["analysis_not_available","insufficient_sample","no_observations","read_limit","source_invalid","source_not_instrumented","source_unavailable"]);
  assert.deepEqual(Object.keys(ORIENTATION_UNITS).sort(),["ad","attempt","candidate","finding","operation","piece","ratio","review_cycle","round","rounds_per_review_cycle","second"]);
  for(const [code,label] of Object.entries({...ORIENTATION_STATES,...ORIENTATION_REASONS,...ORIENTATION_UNITS})){assert.ok(label.length>0);assert.notEqual(label,code);}
  for(const code of Object.keys(ORIENTATION_REASONS)){
    const text=orientationMetric(metric(0,"ratio",code));assert.ok(text.includes(ORIENTATION_REASONS[code]));assert.doesNotMatch(text,/0\s*%/);
  }
  for(const [unit,label] of Object.entries(ORIENTATION_UNITS))assert.ok(orientationMetric(metric(.5,unit)).includes(unit==="ratio"?"%":label));
  for(const invalid of [undefined,metric(null),metric(NaN),metric(-1),metric(2,"ratio"),metric(1,"unknown"),{...metric(2),state:"other"}])assert.match(orientationMetric(invalid),/válida/);
});

async function open(t,{response=sample(),width=1440}={}){
  const {chromium}=await import(browserModule),dir=await tempDir(t, "orientation-ui-");
  await build(dir);const server=createPortalServer({dist:dir}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const page=await browser.newPage({viewport:{width,height:900}}),errors=[],calls=[],received=new EventEmitter();let reply=response;
  page.setDefaultTimeout(6000);page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/auth/session",route=>route.fulfill({json:{authenticated:true,workspace:{slug:"ejemplo"},csrf_token:"synthetic-csrf",user:{id,display_name:"Persona sintética",role:"studio",can_manage_roles:false,projects:[{id,name:"Cliente sintético"}]}}}));
  await page.route("**/api/profile",route=>route.fulfill({json:{csrf_token:"synthetic-csrf",profile:{...emptyProfile(),status:"skipped"}}}));
  await page.route("**/api/sections/*",async route=>{
    const url=new URL(route.request().url());
    if(url.pathname.endsWith("/studio-orientation")){calls.push(url);received.emit("orientation",url);return typeof reply==="function"?reply(route,url):route.fulfill({json:reply});}
    if(url.pathname.endsWith("/studio"))return route.fulfill({json:{schema_version:"nexo-estudio.v1",pending:[],to_review:[],performance:[],next_cursor:{}}});
    return route.fulfill({status:503,json:{error:"request_failed"}});
  });
  await page.goto(`http://127.0.0.1:${server.address().port}/shell/#studio`);
  // The preparation depends on the shell, the profile and its disclosure, not on another card.
  await page.locator('[data-nexo-shell]:not([data-session-pending]):not([data-profile-pending]) [data-view="studio"]:not([hidden]) [data-orientation] > summary').waitFor();
  return {page,errors,calls,box:page.locator("[data-orientation]"),setReply:value=>reply=value,
    nextOrientation:()=>once(received,"orientation",{signal:AbortSignal.timeout(6000)})};
}
const settle=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));

for(const width of [1440,375])test(`F5 Chromium ${width}: diferido hasta abrir, espera estable y métricas por unidad`,{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  let release;const gate=new Promise(resolve=>release=resolve);
  const f=await open(t,{width,response:async route=>{await gate;return route.fulfill({json:sample()});}}),{page,box,calls,errors,nextOrientation}=f;
  await box.scrollIntoViewIfNeeded();await settle(page);assert.equal(calls.length,0,"incluso al alcanzar el bloque cerrado");
  await Promise.all([nextOrientation(),box.locator("summary").click(),box.getByText("Cargando orientación creativa…",{exact:true}).waitFor()]);
  assert.equal(calls.length,1);const content=box.locator("[data-orientation-content]"),height=(await content.boundingBox()).height;
  assert.equal(await content.getAttribute("aria-busy"),"true");release();
  await box.getByRole("heading",{name:"Cobertura de piezas",exact:true}).waitFor();
  assert.equal((await content.boundingBox()).height,height,"la respuesta conserva la altura reservada");
  assert.equal(await content.getAttribute("aria-busy"),"false");
  assert.match(await box.textContent(),/24 piezas/);assert.match(await box.textContent(),/10 ciclos de revisión/);
  assert.match(await box.textContent(),/70\s*%/);assert.match(await box.textContent(),/3600 segundos/);
  assert.match(await box.textContent(),/Todavía no se mide/);assert.match(await box.textContent(),/cobertura incompleta/);
  assert.match(await box.textContent(),/Origen base/);assert.match(await box.textContent(),/Origen técnico/);
  for(const code of Object.keys(ORIENTATION_REASONS))assert.ok(!(await box.textContent()).includes(code));
  assert.equal(await box.getByRole("link",{name:"Abrir Grapheus ↗"}).getAttribute("href"),"https://plane.oiksys.example/ejemplo/grapheus/");
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await box.locator("summary").click();await box.locator("summary").click();await settle(page);assert.equal(calls.length,1,"reabrir no duplica la lectura");
  if(process.env.ORIENTATION_SCREENSHOTS){await mkdir(process.env.ORIENTATION_SCREENSHOTS,{recursive:true});await box.screenshot({path:join(process.env.ORIENTATION_SCREENSHOTS,`orientation-${width}.png`)});}
  assert.deepEqual(errors,[]);
});

test("F5 Chromium: sin_datos conserva recuentos; cada parte conserva su estado",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const response=sample(),v=response.orientacion_creativa;
  v.state="sin_datos";v.reason="insufficient_sample";
  v.revision.state="sin_datos";v.revision.reason="insufficient_sample";
  const row=v.revision.cohortes[0];row.state="sin_datos";row.reason="insufficient_sample";row.revisados=metric(9,"review_cycle");
  row.primera_aprobacion=metric(null,"ratio","insufficient_sample");row.rondas_media=metric(null,"rounds_per_review_cycle","insufficient_sample");
  v.qa_humana=part("finding",{},"analysis_not_available");
  v.tiempos.cohortes[0].aprobacion=part("second",{...counts("piece",{n:0,sin_inicio:0,sin_fin:12,invalidos:0}),media_segundos:metric(null,"second","no_observations"),mediana_segundos:metric(null,"second","no_observations")},"no_observations");
  const {box,errors}=await open(t,{response});await box.locator("summary").click();
  await box.getByRole("heading",{name:"Revisión por ciclo",exact:true}).waitFor();
  assert.match(await box.textContent(),/Aún sin datos suficientes/);assert.match(await box.textContent(),/9 ciclos de revisión/);
  assert.match(await box.textContent(),/Las métricas no están disponibles/);assert.match(await box.textContent(),/0 piezas/);
  assert.doesNotMatch(await box.textContent(),/\b0\s*%|\b0 segundos/);assert.deepEqual(errors,[]);
});

test("F5 Chromium: unavailable mínimo, error de transporte y reintento sin inventar ceros",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const response=sample(),v=response.orientacion_creativa;v.state="unavailable";v.reason="source_unavailable";
  for(const [key,unit] of [["cobertura","piece"],["candidatas","candidate"],["revision","review_cycle"],["tiempos","second"],["jev_14d","ad"],["qa_humana","finding"]])v[key]=part(unit,{},"source_unavailable");
  const {box,page,errors,setReply}=await open(t,{response:route=>route.fulfill({status:409,json:{error:{code:"read_limit"}}})});
  await box.locator("summary").click();await box.getByText(ORIENTATION_REASONS.read_limit,{exact:true}).waitFor();
  setReply(response);await box.getByRole("button",{name:"Volver a intentar",exact:true}).click();
  await box.getByRole("heading",{name:"Cobertura de piezas",exact:true}).waitFor();
  assert.match(await box.textContent(),/La fuente no responde ahora/);assert.equal(await box.locator("dl").count(),0);assert.doesNotMatch(await box.textContent(),/\b0\b/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
});

test("F5 Chromium: filtros actuales, sin duplicados ni respuesta antigua tras cambiar o salir",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const {box,page,calls,errors,setReply,nextOrientation}=await open(t),form=page.locator('[data-piece-filters="studio"]');
  await form.locator('[name="mine"]').selectOption("1");await form.locator('[name="kind"]').selectOption("video");
  await form.getByRole("button",{name:"Aplicar",exact:true}).click();await settle(page);assert.equal(calls.length,0);
  let release;const gate=new Promise(resolve=>release=resolve);
  setReply(async route=>{await gate;return route.fulfill({json:sample()});});
  await Promise.all([nextOrientation(),box.locator("summary").click(),box.getByText("Cargando orientación creativa…",{exact:true}).waitFor()]);
  assert.equal(calls[0].searchParams.get("mine"),"1");assert.equal(calls[0].searchParams.get("kind"),"video");
  const newer=sample();newer.orientacion_creativa.cobertura.piezas=metric(99);setReply(newer);
  await form.locator('[name="kind"]').selectOption("design");await form.getByRole("button",{name:"Aplicar",exact:true}).click();
  await box.getByText("99 piezas",{exact:true}).waitFor();assert.equal(calls.length,2);assert.equal(calls[1].searchParams.get("kind"),"design");
  release();await page.waitForLoadState("networkidle");assert.equal(await box.getByText("99 piezas",{exact:true}).count(),1);
  await page.locator('nav [data-section="home"]').click();await settle(page);assert.equal(calls.length,2);assert.deepEqual(errors,[]);
});

test("F5 Chromium: texto hostil, enlaces ajenos y cierre de sesión limpian sin reinserción",{skip:"Grapheus congelado: bloque retirado de Estudio"},async t=>{
  const response=sample();response.orientacion_creativa.href="https://evil.test/";
  response.orientacion_creativa.candidatas.nivel0.cohortes[0].motivos=[part("operation",{code:'<img src=x onerror="throw 1">',required_level:1,n:metric(2,"operation")})];
  const {box,page,errors,setReply,nextOrientation}=await open(t,{response});await box.locator("summary").click();
  await box.getByText('Código de diagnóstico: <img src=x onerror="throw 1">',{exact:true}).waitFor();
  assert.equal(await box.locator("img,script,a").count(),0);
  let release;const gate=new Promise(resolve=>release=resolve);
  setReply(async route=>{await gate;return route.fulfill({json:sample()});});
  const form=page.locator('[data-piece-filters="studio"]');await form.locator('[name="mine"]').selectOption("1");
  await Promise.all([nextOrientation(),form.getByRole("button",{name:"Aplicar",exact:true}).click(),box.getByText("Cargando orientación creativa…",{exact:true}).waitFor()]);
  await page.route("**/api/sections/paid",route=>route.fulfill({status:401,json:{error:"authentication_required"}}));
  await page.locator('nav [data-section="paid"]').click();await page.locator("[data-session-error]").waitFor({state:"visible"});
  release();await page.waitForLoadState("networkidle");
  assert.equal(await box.locator("[data-orientation-content]").textContent(),"");assert.equal(await box.getAttribute("open"),null);assert.deepEqual(errors,[]);
});
