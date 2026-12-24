import {test} from 'node:test';
import { go, openProfile, closeProfile } from "../test-support/menu.mjs";
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {build} from '../test-support/build.mjs';
import {createPortalServer} from '../src/serve.mjs';
import {emptyProfile} from '../public/profile-model.js';
import { tempDir } from "../test-support/tmp.mjs";

test('R4: vacío visible y Jev no disponible conservan significado y preferencias explícitas', {skip:!process.env.PROFILE_BROWSER_MODULE},async t=>{
  const {chromium}=await import(process.env.PROFILE_BROWSER_MODULE),dir=await tempDir(t, 'nexo-r4-');
  await build(dir);const server=createPortalServer({dist:dir});server.listen(0,'127.0.0.1');await once(server,'listening');
  const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const origin=`http://127.0.0.1:${server.address().port}`;
  let profile={...emptyProfile(),status:'complete'},writes=0;
  const page=await browser.newPage();page.setDefaultTimeout(30_000);
  await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,workspace:{slug:'ejemplo'},csrf_token:'synthetic',user:{id:'00000000-0000-4000-8000-000000000001',display_name:'Persona sintética',role:'admin',projects:[]}}}));
  await page.route('**/api/profile',route=>{if(route.request().method()==='PUT'){writes++;profile=route.request().postDataJSON();}return route.fulfill({json:{profile,csrf_token:'synthetic'}});});
  await page.route('**/api/sections/*',route=>{const path=new URL(route.request().url()).pathname;
    const value=path.endsWith('paid')?{ready_to_publish:[],stats:[],alerts:{state:'unavailable',reason:'flag_disabled'},offer_alerts:[],next_cursor:{}}
      :path.endsWith('studio')?{schema_version:'nexo-estudio.v1',pending:[],to_review:[],performance:[],next_cursor:{}}
      :path.endsWith('inbox')?{schema_version:'nexo-recepcion.v1',items:[],total:0,next_cursor:{items:null}}:{today:{items:[],total:0,error:null}};
    return route.fulfill({json:value});
  });
  await page.goto(origin+'/shell/#paid');await page.locator('[data-profile-open]').waitFor({state:'visible'});
  await page.waitForFunction(()=>document.querySelector('[data-panel-block="alerts"]').dataset.state==='error');
  assert.equal(await page.locator('[data-panel-block="alerts"]').isVisible(),true);
  assert.equal(await page.locator('[data-panel-block="ready"]').isVisible(),true);
  assert.match(await page.locator('[data-panel-block="ready"]').textContent(),/No hay piezas/);
  assert.equal(await page.locator('[data-profile-status]').textContent(),'');assert.equal(writes,0);
  // Selecting the theme already active must not simulate a saving on coming in.
  await openProfile(page);await page.locator('[data-shell-theme]').selectOption('light');await page.evaluate(()=>new Promise(requestAnimationFrame));
  assert.equal(writes,0);
  await page.locator('[data-shell-theme]').selectOption('dark');await page.getByText('Preferencias guardadas.',{exact:true}).waitFor();
  // «Tu vista» guarda sin cerrar Mi perfil (#421).
  assert.equal(await page.locator('[data-profile-dialog]').isVisible(),true);await closeProfile(page);
  // The change of view arrives with hashchange: the view is waited for before reading the state.
  await go(page,'nav [data-section="studio"]');await page.waitForFunction(()=>!document.querySelector('[data-view="studio"]').hidden);assert.equal(await page.locator('[data-profile-status]').textContent(),'');
  await go(page,'nav [data-section="paid"]');
  profile={...profile,block_order:['today']};await page.reload();await page.locator('[data-profile-open]').waitFor({state:'visible'});
  assert.equal(await page.locator('[data-panel-block="alerts"]').isVisible(),false);
  // A workspace that differs from the build's: the links follow only the verified session.
  await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,workspace:{slug:'otro-espacio'},csrf_token:'synthetic',user:{id:'00000000-0000-4000-8000-000000000001',role:'admin',projects:[]}}}));
  await page.route('**/api/sections/today',route=>route.fulfill({json:{today:{items:[{name:'Pieza del espacio verificado',href:'/otro-espacio/browse/TEST-1/'},{name:'Pieza de otro espacio',href:'/ejemplo/browse/TEST-2/'}],total:2,error:null}}}));
  await page.goto(origin+'/shell/#home');await page.reload();await page.getByText('Pieza del espacio verificado',{exact:true}).waitFor();
  assert.equal(await page.getByRole('link',{name:'Pieza del espacio verificado',exact:true}).getAttribute('href'),'https://plane.oiksys.example/otro-espacio/browse/TEST-1/');
  assert.equal(await page.getByRole('link',{name:'Pieza de otro espacio',exact:true}).count(),0);
  await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,csrf_token:'synthetic',user:{role:'admin',projects:[]}}}));
  await page.reload();await page.getByText(/No podemos identificar tu espacio de Plane/).waitFor();
  assert.equal(await page.getByRole('link',{name:'Pieza del espacio verificado',exact:true}).count(),0);
  await page.route('**/api/sections/today',route=>route.fulfill({json:{today:{items:[],total:0,error:{code:'unavailable'}}}}));
  await page.reload();await page.waitForFunction(()=>document.querySelector('[data-panel-block="today"]').dataset.state==='error');
  assert.match(await page.locator('[data-panel-block="today"]').textContent(),/no está disponible/);
  // Inicio loads Estudio in advance for its notices: the 403 is put before loading, as the person would see it.
  await page.route('**/api/sections/studio',route=>route.fulfill({status:403,json:{error:{code:'insufficient_permission'}}}));
  await page.reload();await page.waitForFunction(()=>document.querySelector('[data-panel-block="today"]').dataset.state==='error');
  await go(page,'nav [data-section="studio"]');await page.getByText('Plane no te permite consultar esta sección. Pide acceso al responsable de tu proyecto.',{exact:true}).waitFor();


});

test('R4: español, fechas, primer uso y edición en claro, oscuro y móvil', {skip:!process.env.PROFILE_BROWSER_MODULE},async t=>{
  const {chromium}=await import(process.env.PROFILE_BROWSER_MODULE),dir=await tempDir(t, 'nexo-r4-copy-');
  await build(dir);const server=createPortalServer({dist:dir});server.listen(0,'127.0.0.1');await once(server,'listening');
  const browser=await chromium.launch({headless:true});t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));});
  const origin=`http://127.0.0.1:${server.address().port}`,captures=process.env.PROFILE_SCREENSHOTS;
  if(captures)await mkdir(captures,{recursive:true});
  for(const [width,theme] of [[1280,'light'],[1280,'dark'],[390,'light'],[390,'dark']]){
    const page=await browser.newPage({viewport:{width,height:900},locale:'en-US',timezoneId:'America/Los_Angeles',colorScheme:theme});page.setDefaultTimeout(30_000);
    const errors=[];page.on('pageerror',error=>errors.push(error.message));let profile=null,writes=0;
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.route('**/auth/session',route=>route.fulfill({json:{authenticated:true,workspace:{slug:'ejemplo'},csrf_token:'synthetic',user:{id:'00000000-0000-4000-8000-000000000001',display_name:'Alex · Sintético',role:'admin',projects:[{id:'00000000-0000-4000-8000-000000000002',name:'Cliente sintético'}]}}}));
    await page.route('**/api/profile',route=>{if(route.request().method()==='PUT'){writes++;profile=route.request().postDataJSON();}return route.fulfill({json:{profile,csrf_token:'synthetic'}});});
    await page.route('**/api/sections/*',route=>{
      const path=new URL(route.request().url()).pathname;
      const value=path.endsWith('today')?{today:{items:[{name:'Pieza para hoy',date:'2026-10-21',href:'/ejemplo/browse/TEST-1/'}],total:1,error:null}}
        :path.endsWith('inbox')?{schema_version:'nexo-recepcion.v1',items:[{title:'Consulta de campaña',channel:'email',received_at:'2026-10-21T08:00:00Z',href:'/ejemplo/intake/'}],total:1,next_cursor:{items:null}}
        :path.endsWith('studio')?{schema_version:'nexo-estudio.v1',pending:[],to_review:[],performance:[],next_cursor:{}}
        :path.endsWith('paid')?{ready_to_publish:[],stats:[],alerts:{state:'unavailable'},offer_alerts:[],next_cursor:{}}:{report:null,unavailable:[{dimension:'comercial'}]};
      return route.fulfill({json:value});
    });
    await page.goto(origin+'/shell/');const editor=page.locator('[data-profile-editor]');await editor.waitFor({state:'visible'});
    assert.equal(await page.locator('html').getAttribute('lang'),'es');assert.equal(writes,0);
    assert.match(await editor.textContent(),/Departamento: el equipo en el que trabajas/);
    assert.match(await editor.textContent(),/Rol: la función que propones/);
    assert.equal(await page.locator('[data-profile-status]').textContent(),'');
    if(captures)await page.screenshot({path:join(captures,`r4-onboarding-${width}-${theme}.png`),fullPage:true});
    await page.getByLabel('Departamento propuesto').selectOption('studio');await page.getByRole('radio',{name:'Estudio',exact:true}).check();
    await editor.getByRole('button',{name:'Continuar',exact:true}).click();await editor.getByRole('button',{name:'Continuar',exact:true}).click();
    await editor.getByRole('checkbox',{name:'Resultados e informes',exact:true}).check();
    await editor.getByRole('button',{name:'Guardar mi perfil',exact:true}).click();await editor.waitFor({state:'hidden'});
    assert.equal(profile.proposed_role,'studio');assert.equal(profile.proposed_department,'studio');
    assert.equal(await page.locator('[data-role-label]').textContent(),'Administrador');
    const today=page.locator('[data-panel-block="today"] [data-panel-content] time'),inbox=page.locator('[data-panel-block="inbox"] [data-panel-content] time');
    assert.equal(await today.textContent(),'21 oct 2026');assert.equal(await today.getAttribute('datetime'),'2026-10-21');
    assert.match(await inbox.textContent(),/21 oct 2026.*01:00/);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await go(page,'[data-profile-open]');await editor.getByRole('heading',{name:'Editar tus preferencias',exact:true}).waitFor();
    assert.match(await editor.textContent(),/Conservamos tus elecciones/);assert.equal(await editor.getByRole('button',{name:'Saltar por ahora'}).count(),0);
    assert.equal(await editor.getByLabel('Departamento propuesto').inputValue(),'studio');assert.equal(await editor.getByRole('radio',{name:'Estudio',exact:true}).isChecked(),true);
    if(captures)await page.screenshot({path:join(captures,`r4-perfil-${width}-${theme}.png`),fullPage:true});
    await editor.getByRole('button',{name:'Cerrar',exact:true}).click();
    if(captures)await page.screenshot({path:join(captures,`r4-inicio-${width}-${theme}.png`),fullPage:true});
    await go(page,'nav [data-section="studio"]');await page.waitForFunction(()=>!document.querySelector('[data-view="studio"]').hidden&&document.querySelector('[data-panel-block="pending"]').dataset.state==='empty');
    for(const key of ['pending','grapheus','performance'])assert.equal(await page.locator(`[data-panel-block="${key}"]`).isVisible(),true);
    await go(page,'nav [data-section="paid"]');await page.waitForFunction(()=>!document.querySelector('[data-view="paid"]').hidden&&document.querySelector('[data-panel-block="alerts"]').dataset.state==='error');
    assert.equal(await page.locator('[data-panel-block="alerts"]').isVisible(),true);assert.equal(await page.locator('[data-panel-block="ready"]').isVisible(),true);
    assert.equal(await page.locator('[data-profile-status]').textContent(),'');
    if(captures)await page.screenshot({path:join(captures,`r4-paid-${width}-${theme}.png`),fullPage:true});
    await go(page,'nav [data-section="results"]');
    const form=page.locator('[data-results-filters]');await form.locator('[name="project_id"]').selectOption('00000000-0000-4000-8000-000000000002');await form.getByRole('button',{name:'Ver resultados',exact:true}).click();
    await page.getByText(/No hay una lectura del informe/).waitFor();
    if(captures)await page.screenshot({path:join(captures,`r4-resultados-${width}-${theme}.png`),fullPage:true});
    assert.ok(!(await page.locator('body').textContent()).includes('Vistas pendientes:'));
    const crm=page.locator('.recommendation').filter({has:page.getByRole('heading',{name:'Informe CRM',exact:true})});
    assert.match(await crm.textContent(),/El informe de CRM estará disponible cuando el módulo se abra al equipo/);assert.equal(await crm.locator('a').count(),0);
    assert.deepEqual(errors,[]);await page.close();
  }
});
