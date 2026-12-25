// Real interface, BFF and database; identities, sites, keys and files, only synthetic.
import { go } from "../test-support/menu.mjs";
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
import { previewUrl } from "../public/webs.js";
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
    await context.route("**/*",async route=>{
      const request=route.request(),url=new URL(request.url());
      assert.ok([PUBLIC_ORIGIN,"https://vista.oiksys.example"].includes(url.origin),"no outside network");
      const headers={...await request.allHeaders(),host:url.host};delete headers[":authority"];
      const body=request.postDataBuffer();
      if(!["GET","HEAD"].includes(request.method()))writes.push({path:url.pathname,method:request.method(),headers,body});
      const response=await new Promise((resolve,reject)=>{
        const req=httpRequest({hostname:"127.0.0.1",port:server.address().port,path:url.pathname+url.search,method:request.method(),headers},res=>{const chunks=[];res.on("data",chunk=>chunks.push(chunk));res.on("end",()=>resolve({status:res.statusCode,headers:Object.fromEntries(Object.entries(res.headers).map(([k,v])=>[k,Array.isArray(v)?v.join("\n"):String(v)])),body:Buffer.concat(chunks)}));});req.on("error",reject);req.end(body);
      });
      await route.fulfill(response);
    });
    const page=await context.newPage();page.setDefaultTimeout(30_000);page.on("pageerror",error=>errors.push(error.message));
    await page.goto(PUBLIC_ORIGIN+"/shell/#webs");await page.getByRole("heading",{name:"Tus webs",exact:true}).waitFor();
    return {page,context,session,access_token,errors};
  }
  const source=join(directory,"source");await mkdir(source);
  await writeFile(join(source,"index.html"),'<!doctype html><html lang="es"><h1>Prototipo sintético</h1><p>Datos de ejemplo</p></html>');
  await writeFile(join(source,"contacto.html"),'<h1>Contacto sintético</h1>');
  const archive=gzipSync(execFileSync("tar",["--format=ustar","-cf","-","-C",source,"."]));
  return {server,pageFor,writes,archive,identities};
}

test("Webs, the real one: adding, tar.gz, viewers, comparison, conflict and an audited decision",{skip:!browserModule},async t=>{
  const f=await fixture(t),{page,session,errors}=await f.pageFor();const ui=page.locator("[data-webs]");
  await ui.getByRole("button",{name:"Añadir web",exact:true}).click();
  await ui.getByLabel("Nombre",{exact:true}).fill('<img src=x onerror="throw 1"> Web sintética');
  await ui.getByLabel("Identificador del enlace",{exact:true}).fill("demo");
  await ui.getByLabel("Origen",{exact:true}).selectOption("upload");
  await ui.getByRole("button",{name:"Crear web",exact:true}).click();
  const secret=ui.locator("[data-webs-secret]");await secret.waitFor();assert.equal(await secret.getAttribute("type"),"password");
  const secretHandle=await secret.elementHandle();
  await ui.getByRole("button",{name:"Ya la he guardado",exact:true}).click();
  await ui.getByText("Aún no hay versiones.",{exact:false}).waitFor();assert.equal(await secretHandle.evaluate(input=>input.value),"");
  assert.equal(await ui.locator("img").count(),0,"a hostile name is shown as text");
  for(const label of ["v1","v2"]){
    await ui.getByRole("button",{name:"Publicar versión",exact:true}).click();
    await ui.getByLabel("Etiqueta inmutable",{exact:true}).fill(label);
    await ui.getByLabel("Archivo tar.gz",{exact:true}).setInputFiles({name:"site.tar.gz",mimeType:"application/gzip",buffer:f.archive});
    await ui.getByRole("button",{name:"Publicar versión",exact:true}).click();
    await ui.getByRole("heading",{name:label,exact:true}).waitFor();
  }
  for(const label of ["v1","v2"])await ui.getByRole("checkbox",{name:"Comparar "+label,exact:true}).check();
  await ui.getByRole("button",{name:"Comparar dos versiones",exact:true}).click();
  for(const frame of await ui.locator("iframe").all())await frame.contentFrame().getByRole("heading",{name:"Prototipo sintético",exact:true}).waitFor();
  assert.equal(await ui.locator("iframe").count(),2);
  if(process.env.WEBS_SCREENSHOTS)await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,"webs-comparador-1440-light.png"),fullPage:true});
  await ui.getByLabel("Vista",{exact:true}).selectOption("mobile");await ui.getByLabel("Página dentro de esta versión",{exact:true}).fill("contacto");
  await ui.getByRole("button",{name:"Ver página",exact:true}).click();
  for(const frame of await ui.locator("iframe").all()){await frame.contentFrame().getByRole("heading",{name:"Contacto sintético",exact:true}).waitFor();assert.equal(await frame.getAttribute("width"),"375");}
  await ui.getByRole("button",{name:"Ver y decidir v1",exact:true}).click();
  await ui.getByRole("heading",{name:"Aprobar o descartar",exact:true}).waitFor();
  for(const width of [1536,1280])await t.test(`a single viewer adjusted to ${width}×720`,async()=>{
    await page.setViewportSize({width,height:720});
    await ui.locator("iframe").contentFrame().getByRole("heading",{name:"Prototipo sintético",exact:true}).waitFor();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const bounds=await ui.evaluate(host=>{
      const area=host.getBoundingClientRect();
      return {pageWidth:document.documentElement.scrollWidth,viewport:innerWidth,area:{left:area.left,right:area.right},elements:
        [...host.querySelectorAll(".webs-toolbar,.webs-viewer,.webs-viewport,iframe,.webs-toolbar select,.webs-toolbar input,.webs-toolbar button,.webs-viewer button")].map(el=>{
          const rect=el.getBoundingClientRect();return {name:el.className||el.tagName,left:rect.left,right:rect.right,width:rect.width};
        })};
    });
    assert.ok(bounds.pageWidth<=width,JSON.stringify(bounds));
    for(const box of bounds.elements){
      assert.ok(box.width>0&&box.left>=bounds.area.left-1&&box.right<=bounds.area.right+1&&box.right<=width,JSON.stringify({viewport:width,...box,area:bounds.area}));
    }
    assert.equal(await ui.locator("iframe").contentFrame().locator("html").evaluate(()=>innerWidth),1440,"the prototype keeps its desktop viewport");
    if(process.env.WEBS_SCREENSHOTS)await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,`webs-visor-${width}x720.png`),fullPage:true});
    await ui.getByLabel("Vista",{exact:true}).selectOption("mobile");
    await ui.getByRole("button",{name:"Ver página",exact:true}).click();
    await ui.locator("iframe").contentFrame().getByRole("heading",{name:"Prototipo sintético",exact:true}).waitFor();
    assert.equal(await ui.locator("iframe").getAttribute("width"),"375");
    await ui.getByLabel("Vista",{exact:true}).selectOption("desktop");
    await ui.getByRole("button",{name:"Ver página",exact:true}).click();
  });
  await page.setViewportSize({width:1440,height:900});
  await ui.getByRole("button",{name:"Confirmar decisión",exact:true}).click();
  assert.equal((await f.server.websStore.decisions(await f.server.websStore.version(await f.server.websStore.get("demo"),"v1"))).length,0);
  await ui.getByLabel("Comentario obligatorio",{exact:true}).fill("Comentario UI <script>throw 1</script>");
  await f.server.websStore.decide(await f.server.websStore.get("demo"),"v1",{state:"aprobada",expected_state:"propuesta",comment:"Otra revisión sintética"},owner);
  await ui.getByRole("button",{name:"Confirmar decisión",exact:true}).click();
  await ui.getByText("Otra persona cambió el estado.",{exact:false}).waitFor();
  assert.equal(await ui.getByLabel("Comentario obligatorio",{exact:true}).inputValue(),"Comentario UI <script>throw 1</script>");
  assert.equal(await ui.getByLabel("Decisión",{exact:true}).inputValue(),"descartada");
  await ui.getByRole("button",{name:"Confirmar decisión",exact:true}).click();await ui.getByText("Decisión registrada.",{exact:true}).waitFor();
  const v=await f.server.websStore.version(await f.server.websStore.get("demo"),"v1");assert.equal(v.state,"descartada");assert.equal((await f.server.websStore.decisions(v)).length,2);
  assert.equal(await ui.locator("script").count(),0);assert.deepEqual(errors,[]);
  if(process.env.WEBS_SCREENSHOTS)await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,"webs-decision-1440-light.png"),fullPage:true});
  const upload=f.writes.find(r=>r.path.endsWith("/ingest"));assert.equal(upload.headers["content-type"],"application/gzip");assert.equal(upload.headers["x-csrf-token"],session.csrf);assert.equal(upload.headers.origin,PUBLIC_ORIGIN);
  const decision=f.writes.findLast(r=>r.path.endsWith("/decisions"));assert.deepEqual(JSON.parse(decision.body),{state:"descartada",expected_state:"aprobada",comment:"Comentario UI <script>throw 1</script>"});
});

test("Webs, the real one: owner's permissions, notice that can be set, tokens and cleaning after a 401",{skip:!browserModule},async t=>{
  const f=await fixture(t);await f.server.websStore.create({slug:"demo",name:"Sitio sintético",source:{type:"upload"}},owner);
  await f.server.websStore.addVersion(await f.server.websStore.get("demo"),"seed",{type:"upload",ref:""},{size:100,sha256:"0".repeat(64)});
  const {page,errors,access_token}=await f.pageFor(),ui=page.locator("[data-webs]");
  await ui.getByRole("button",{name:"Administrar Webs",exact:true}).click();
  const limit=ui.getByLabel("Avisar al superar",{exact:false});await limit.waitFor();
  const settings=await f.server.websStore.administration(owner);
  await f.server.websStore.configure({expected_revision:settings.revision,permissions:settings.permissions,storage_warning_bytes:1,comment:"Umbral externo sintético"},owner);
  await limit.fill("6.5");await ui.getByLabel("Comentario obligatorio del cambio",{exact:true}).fill("Cambio concurrente desde UI");
  await ui.getByRole("button",{name:"Guardar permisos y aviso",exact:true}).click();await ui.getByText("Otra persona cambió la configuración.",{exact:false}).waitFor();
  assert.equal((await f.server.websStore.administration(owner)).storage_warning_bytes,1);
  await ui.getByText("Se ha superado el aviso de almacenamiento.",{exact:false}).waitFor();
  await limit.fill("6.5");await ui.getByLabel("Comentario obligatorio del cambio",{exact:true}).fill("Ajuste sintético del aviso");
  await ui.getByRole("button",{name:"Guardar permisos y aviso",exact:true}).click();await ui.getByText("Permisos y aviso guardados.",{exact:false}).waitFor();
  assert.equal((await f.server.websStore.administration(owner)).storage_warning_bytes,6500000000);
  assert.equal((await f.server.websStore.administration(owner)).audit[0].comment,"Ajuste sintético del aviso");
  if(process.env.WEBS_SCREENSHOTS)await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,"webs-admin-1440-light.png"),fullPage:true});
  await ui.getByRole("button",{name:"← Volver",exact:true}).click();await ui.getByRole("button",{name:"Ver versiones",exact:true}).click();
  await ui.getByRole("button",{name:"Gestionar clave de publicación",exact:true}).click();await ui.getByRole("button",{name:"Generar clave e invalidar la anterior",exact:true}).click();
  const secret=ui.locator("[data-webs-secret]");await secret.waitFor();const handle=await secret.elementHandle();
  f.identities.delete(access_token);await ui.getByRole("button",{name:"Ya la he guardado",exact:true}).click();
  await page.locator("[data-session-error]").waitFor({state:"visible"});assert.equal(await handle.evaluate(input=>input.value),"");assert.equal(await ui.locator("iframe, input, textarea").count(),0);
  assert.deepEqual(errors,[]);
  const member=await f.pageFor(MEMBER,15);const read=member.page.locator("[data-webs]");
  await read.getByRole("button",{name:"Ver versiones",exact:true}).waitFor();
  for(const name of ["Administrar Webs","Añadir web","Publicar versión"])assert.equal(await read.getByRole("button",{name,exact:true}).count(),0);
  const workspaceAdmin=await f.pageFor(MEMBER,20),manager=workspaceAdmin.page.locator("[data-webs]");
  await manager.getByRole("button",{name:"Añadir web",exact:true}).waitFor();assert.equal(await manager.getByRole("button",{name:"Administrar Webs",exact:true}).count(),0);
});

test("Webs, the real one: light/dark, phone/computer and cleaning on leaving",{skip:!browserModule},async t=>{
  const f=await fixture(t);await f.server.websStore.create({slug:"demo",name:"Sitio sintético",source:{type:"upload"}},owner);
  for(const width of [1440,375])for(const theme of ["light","dark"]){
    const {page,context,errors}=await f.pageFor(OWNER,20,width,theme),ui=page.locator("[data-webs]");
    await ui.getByRole("button",{name:"Ver versiones",exact:true}).click();await ui.getByRole("button",{name:"Publicar versión",exact:true}).click();
    await ui.getByLabel("Archivo tar.gz",{exact:true}).waitFor();
    await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    if(process.env.WEBS_SCREENSHOTS){await mkdir(process.env.WEBS_SCREENSHOTS,{recursive:true});await page.screenshot({path:join(process.env.WEBS_SCREENSHOTS,`webs-publicar-${width}-${theme}.png`),fullPage:true});}
    await go(page,'nav [data-section="studio"]');await page.locator('[data-view="studio"]').waitFor({state:"visible"});assert.equal(await ui.locator("input,textarea").count(),0);assert.deepEqual(errors,[]);await context.close();
  }
});
