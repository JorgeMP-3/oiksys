// Resultados: synthetic data; it uses neither Plane nor a live BFF.
import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import {emptyProfile} from "../public/profile-model.js";
import {tempDir} from "../test-support/tmp.mjs";
const browserModule=process.env.PROFILE_BROWSER_MODULE,id="00000000-0000-4000-8000-000000000001";
const point=(date,total)=>({date,metrics:{total}});
const segment=(unit,current,previous)=>({unit,status:"partial",table:{total:{total:{current,previous}},rows:[{brand:"Marca sintética",vehicle:"VN",channels:{total:{current:80,previous:64},web:{current:0,previous:4}},meta:{current:null,previous:2}}]},models:{rows:[{brand:"Marca sintética",model:"Modelo sintético",vehicle:"VN",channels:{total:{current:9,previous:8}}}]},series:{granularity:"week",current:[point("2026-09-28",38),point("2026-10-05",52),point("2026-10-12",47),point("2026-10-19",61)],previous:[point("2026-08-31",44),point("2026-09-07",40),point("2026-09-14",null),point("2026-09-21",49)]}});
async function setup(t){
  const {chromium}=await import(browserModule),dir=await tempDir(t, "nexo-results-");
  await build(dir);const server=createPortalServer({dist:dir});server.listen(0,"127.0.0.1");await once(server,"listening");
  const browser=await chromium.launch({headless:true}),origin=`http://127.0.0.1:${server.address().port}`;
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
  const state={value:{schema_version:"nexo-resultados.v1",report:{project_id:id,project_name:"Grupo sintético",totals:[segment("lead",198,176),segment("opportunity",64,71)],sources:[{name:"CRM sintético",provider:"crm",tables:[segment("lead",120,98)]}]},unavailable:[{dimension:"comercial"}]}};
  async function open(role="admin",width=1280,theme="light"){
    const page=await browser.newPage({viewport:{width,height:844},colorScheme:theme,reducedMotion:"reduce"}),errors=[],calls=[];page.setDefaultTimeout(30_000);
    await page.clock.setFixedTime(new Date("2026-10-26T10:00:00+01:00"));
    page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error"&&/Content Security Policy|Refused to/.test(m.text()))errors.push(m.text());});
    await page.route("**/*",r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:true,csrf_token:"synthetic",workspace:{slug:"demo"},user:{id,display_name:"Alex Sintético",role,is_guest:role==="client",can_manage_roles:role==="admin",projects:[{id,name:"Grupo sintético"}]}}}));
    await page.route("**/api/profile",r=>r.fulfill({json:{csrf_token:"synthetic",profile:{...emptyProfile(),status:"complete",theme}}}));
    await page.route("**/api/admin/roles",r=>r.fulfill({json:{users:[]}}));
    await page.route("**/api/issues/*",r=>r.fulfill({status:401,json:{}}));
    await page.route("**/api/sections/*",r=>{const url=new URL(r.request().url());if(url.pathname.endsWith("results")){calls.push(url);return r.fulfill({json:state.value});}return r.fulfill({status:503,json:{error:"unavailable"}});});
    await page.goto(origin+"/shell/#results");
    await page.waitForFunction(()=>{const shell=document.querySelector("[data-nexo-shell]");return !shell.hasAttribute("data-session-pending")&&!shell.hasAttribute("data-profile-pending");});
    const form=page.locator("[data-results-filters]"),content=page.locator("[data-results-content]");
    const submit=async()=>{await form.locator('[name="project_id"]').selectOption(id);await form.getByRole("button",{name:"Ver resultados",exact:true}).click();await content.getByRole("heading",{name:"Grupo sintético",exact:true}).waitFor();};
    return {page,form,content,submit,errors,calls};
  }
  return {open,state};
}

test("Resultados comparables: ocho roles, 1280/390 y claro/oscuro; unidades, tablas y serie sin inventar huecos",{skip:!browserModule},async t=>{
  const {open}=await setup(t);
  for(const role of ["admin","management","studio","paid","accounts","agile","administration","client"])for(const width of [1280,390])for(const theme of ["light","dark"]){
    const {page,content,submit,errors,calls}=await open(role,width,theme);
    if(role==="administration"){
      assert.equal(await page.locator('[data-view="results"]').isVisible(),false);assert.equal(calls.length,0);
    }else{
      await submit();
      const kpis=content.locator(":scope > .nx-results-kpis");
      assert.deepEqual(await kpis.locator(".ox-kpi-n").allTextContents(),["198","64"]);
      assert.deepEqual(await kpis.locator(":is(.ox-delta, .nx-delta)").allTextContents(),["+12,5 %","-9,9 %"]);
      const graph=content.locator(".nx-results-series").first();
      assert.equal(await graph.locator("circle.nx-series-current").count(),4);
      assert.equal(await graph.locator("circle.nx-series-previous").count(),3);
      assert.equal(await graph.locator("polyline.nx-series-previous").count(),1,"no une a través de la lectura ausente");
      assert.match(await content.textContent(),/Lectura parcial/);assert.match(await content.textContent(),/desglose por comercial no está disponible/);
      assert.equal(calls.length,1);assert.deepEqual([...calls[0].searchParams.keys()].sort(),["compare_from","compare_to","from","granularity","project_id","to"].sort());
    }
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);await page.close();
  }
});

test("Sin periodo anterior no es 0 %; el cero leído y el dato ausente conservan su significado",{skip:!browserModule},async t=>{
  const {open,state}=await setup(t),{page,content,submit,errors}=await open();
  state.value.report.totals[0].table.total.total={current:20,previous:0};
  state.value.report.totals[1].table.total.total={current:null,previous:10};
  await submit();const kpis=content.locator(":scope > .nx-results-kpis");
  assert.deepEqual(await kpis.locator(".ox-kpi-n").allTextContents(),["20","Sin lectura"]);
  assert.deepEqual(await kpis.locator(":is(.ox-delta, .nx-delta)").allTextContents(),["Sin periodo anterior","Sin lectura"]);
  assert.equal(await kpis.locator(":is(.ox-delta, .nx-delta) svg").count(),0);assert.equal(await kpis.locator("small").first().textContent(),"Anterior: 0");
  state.value.report.totals[0].table.total.total.previous=null;await submit();
  assert.equal(await kpis.locator(":is(.ox-delta, .nx-delta)").first().textContent(),"Sin periodo anterior");assert.equal(await kpis.locator("small").first().textContent(),"Anterior: Sin lectura");
  const unit=content.locator(".nx-results-unit").first();await unit.getByText("Canales y Meta",{exact:true}).click();
  const channels=unit.locator("details").filter({has:page.getByText("Canales y Meta",{exact:true})});
  assert.match(await channels.textContent(),/web0[\s\S]*4[\s\S]*-100 %/);assert.match(await channels.textContent(),/MetaSin lectura/);
  await unit.getByText("Modelos",{exact:true}).click();assert.match(await unit.textContent(),/Modelo sintético/);
  await unit.getByText("Ver valores de la serie",{exact:true}).click();assert.match(await unit.textContent(),/Sin lectura/);assert.deepEqual(errors,[]);
});

test("Presets y fechas editables: comparación equivalente, límite inclusivo y ninguna consulta automática",{skip:!browserModule},async t=>{
  const {open}=await setup(t),{page,form,submit,calls,errors}=await open();
  const values=()=>form.evaluate(f=>Object.fromEntries(new FormData(f)));
  await form.getByRole("button",{name:"7 días",exact:true}).click();let range=await values();
  assert.equal(range.from,"2026-10-20");assert.equal(range.to,"2026-10-26");assert.equal(range.compare_from,"2026-10-13");assert.equal(range.compare_to,"2026-10-19");
  await form.getByRole("button",{name:"90 días",exact:true}).click();range=await values();assert.equal((Date.parse(range.to)-Date.parse(range.from))/86400_000+1,90);
  await form.locator('[name="from"]').fill("2024-03-01");await form.locator('[name="to"]').fill("2024-03-07");
  assert.equal(await form.locator('[data-results-preset][aria-pressed="true"]').count(),0);
  await form.getByRole("button",{name:"Usar periodo anterior equivalente",exact:true}).click();range=await values();
  assert.equal(range.compare_from,"2024-02-23");assert.equal(range.compare_to,"2024-02-29");assert.equal(calls.length,0);
  await form.locator('[name="from"]').fill("2026-01-01");await form.locator('[name="to"]').fill("2026-06-30");
  assert.equal(await form.locator('[name="to"]').evaluate(n=>n.validity.rangeOverflow),true);
  await form.locator('[name="to"]').fill("2026-06-29");assert.equal(await form.locator('[name="to"]').evaluate(n=>n.validity.valid),true);
  await form.getByRole("button",{name:"28 días",exact:true}).click();await submit();assert.equal(calls.length,1);assert.deepEqual(errors,[]);
});
