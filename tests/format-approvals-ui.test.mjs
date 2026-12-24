import {test} from "node:test";
import assert from "node:assert/strict";
import {once} from "node:events";
import {closeFirstProfile} from "../test-support/menu.mjs";
import {build} from "../test-support/build.mjs";
import {createPortalServer} from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";
const browserModule=process.env.PROFILE_BROWSER_MODULE;
const uuid=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const approval=n=>({project_id:uuid(1),work_item_id:uuid(n+100),execution_id:uuid(n),expected_review_version:0,expected_issue_revision:"2026-10-21T00:00:00Z",artifact_sha256:"a".repeat(64)});
test("Estudio confirms only explicit formats, caps selection at 20 and renders partial results",{skip:!browserModule},async t=>{
  const {chromium}=await import(browserModule),dir=await tempDir(t, "nexo-approval-ui-");
  await build(dir);const server=createPortalServer({dist:dir}),browser=await chromium.launch({headless:true});
  server.listen(0,"127.0.0.1");await once(server,"listening");
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const page=await browser.newPage(),errors=[],posts=[];let enabled=false,unknown=false,expire=false;
  page.on("pageerror",error=>errors.push(error.message));page.setDefaultTimeout(30_000);
  await page.route("**/auth/session",r=>r.fulfill({json:{authenticated:true,workspace:{slug:"ejemplo"},csrf_token:"synthetic-csrf",capabilities:{format_approvals:enabled},user:{id:uuid(1),role:"studio",display_name:"Reviewer",projects:[]}}}));
  await page.route("**/api/profile",r=>r.fulfill({json:{profile:null,csrf_token:"synthetic-csrf"}}));
  await page.route("**/api/sections/studio",r=>r.fulfill({json:{schema_version:"nexo-estudio.v1",pending:[],performance:[],to_review:[
    ...Array.from({length:21},(_,i)=>({what:"format",work_item:{name:`Formato ${i+1}`},approval:approval(i+1)})),
    {what:"proposal",work_item:{name:"Propuesta"},approval:approval(50)},
    {what:"format",work_item:{name:"Sin candidatura"}}]}}));
  await page.route("**/api/sections/studio/format-approvals",async r=>{
    const request=r.request(),body=request.postDataJSON();posts.push(body);
    assert.equal(request.headers()["x-csrf-token"],"synthetic-csrf");assert.equal(request.method(),"POST");
    if(expire)return r.fulfill({status:401,json:{error:{code:"invalid_token"}}});
    if(unknown)return r.fulfill({status:503,json:{error:{code:"approval_unavailable"}}});
    return r.fulfill({json:{schema_version:"nexo-format-approvals.v1",request_id:body.request_id,results:body.items.map((item,i)=>i?{execution_id:item.execution_id,status:"failed",error:{code:"author_cannot_approve",status:403}}:{execution_id:item.execution_id,status:"approved",review_version:1})}});
  });
  const url=`http://127.0.0.1:${server.address().port}/shell/#studio`;
  await page.goto(url);await page.getByText("Formato 1",{exact:true}).waitFor();
  assert.equal(await page.getByRole("button",{name:"Aprobar formatos",exact:true}).count(),0);
  enabled=true;await page.reload();await closeFirstProfile(page);const button=page.getByRole("button",{name:"Aprobar formatos",exact:true});await button.waitFor();
  const choices=page.locator('[data-format-choice]');assert.equal(await choices.count(),21);
  await choices.nth(0).check();await choices.nth(1).check();await button.click();
  const dialog=page.getByRole("dialog",{name:"Confirmar aprobación de formatos"});await dialog.waitFor();
  assert.equal(posts.length,0);assert.match(await dialog.textContent(),/Formato 1/);assert.match(await dialog.textContent(),/Formato 2/);
  await dialog.getByRole("button",{name:"Cancelar",exact:true}).click();assert.equal(posts.length,0);
  await button.click();await dialog.getByRole("button",{name:"Confirmar aprobación",exact:true}).click();
  await page.getByText("Aprobado · revisión 1",{exact:true}).waitFor();await page.getByText(/No puedes aprobar un formato de tu autoría/).waitFor();
  assert.match(posts[0].request_id,/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.deepEqual(posts[0].items,[approval(1),approval(2)]);assert.deepEqual(Object.keys(posts[0]).sort(),["items","request_id"]);
  await page.reload();await closeFirstProfile(page);await button.waitFor();for(let i=0;i<20;i++)await choices.nth(i).check();
  assert.equal(await choices.nth(20).isDisabled(),true);await choices.nth(0).uncheck();assert.equal(await choices.nth(20).isDisabled(),false);
  await choices.nth(20).check();unknown=true;await button.click();await dialog.getByRole("button",{name:"Confirmar aprobación",exact:true}).click();
  await page.getByText(/Resultado desconocido/).first().waitFor();assert.equal(posts.length,2);assert.equal(posts[1].items.length,20);assert.notEqual(posts[1].request_id,posts[0].request_id);
  await page.waitForTimeout(100);assert.equal(posts.length,2);
  await page.reload();await closeFirstProfile(page);await button.waitFor();await choices.nth(0).check();expire=true;
  await button.click();await dialog.getByRole("button",{name:"Confirmar aprobación",exact:true}).click();await page.locator('[data-session-error]').waitFor({state:"visible"});
  assert.equal(await page.locator('[data-panel-block="grapheus"] [data-panel-content]').textContent(),"");assert.deepEqual(errors,[]);
});
