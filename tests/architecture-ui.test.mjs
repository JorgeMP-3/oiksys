import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { createPortalServer } from "../src/serve.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test("Cómo se conecta todo: its own CSP, accessible map and cards and CLS 0 on desktop and phone", {skip:!browserModule}, async t => {
  const {chromium} = await import(browserModule), out = await tempDir(t, "architecture-ui-");
  await build(out);
  const server = createPortalServer({dist:out});server.listen(0,"127.0.0.1");await once(server,"listening");
  const browser = await chromium.launch({headless:true}), origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async()=>{await browser.close();server.closeAllConnections();await new Promise(r=>server.close(r));});
  for (const width of [1366,390]) {
    const scores = [];
    for (let run=0;run<3;run++) {
      const page = await browser.newPage({viewport:{width,height:900}}), errors = [], outside = [];
      page.on("pageerror",e=>errors.push(e.message));
      page.on("request",r=>{if(new URL(r.url()).origin!==origin)outside.push(r.url());});
      await page.addInitScript(()=>{
        window.shifts=[];
        new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.shifts.push(entry.value);}).observe({type:"layout-shift",buffered:true});
      });
      const response = await page.goto(origin+"/conexiones/");
      assert.equal(response.status(),200);
      assert.match(response.headers()["content-security-policy"],/script-src 'self';/);
      assert.doesNotMatch(response.headers()["content-security-policy"],/unsafe-inline/);
      await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(350);
      const cls = await page.evaluate(()=>window.shifts.reduce((a,b)=>a+b,0));scores.push(cls);
      assert.equal(cls,0,`${width}px cold run${run+1}`);
      assert.equal(await page.locator(".diagram-wide").isVisible(),width>720);
      assert.equal(await page.locator(".diagram-tall").isVisible(),width<=720);
      assert.equal(await page.locator(".nx-app-mini").count(),10);
      assert.equal(await page.locator(".nx-app").count(),0,"las fichas completas viven en Aplicaciones");
      if (run===0) t.diagnostic(`${width}px: ${await page.evaluate(()=>document.documentElement.scrollHeight)}px de página`);
      const diagram=page.locator(width>720 ? ".diagram-wide" : ".diagram-tall");
      assert.equal(await diagram.locator('[data-architecture-engine="plane"] [data-architecture-node]').count(),width>720?3:2);
      for(const box of await diagram.locator('a[href^="#"]').all()) {
        const href=await box.getAttribute("href");
        assert.equal(await page.locator(href).count(),1,href);
      }
      if(width<=720) {
        assert.equal(await diagram.locator("svg,path,line,polyline").count(),0);
        assert.equal(await diagram.locator('.nx-mobile-engine > [data-architecture-node="plane"]').count(),0);
      } else {
        assert.equal(await diagram.locator(".dg-flow-number").count(),16);
        assert.equal(await diagram.locator(".nx-edge-legend li").count(),16);
        const collision=await diagram.evaluate(root=>{
          const boxes=[...root.querySelectorAll('.dg-node rect, .dg-core')].map(rect=>({id:rect.closest('[data-architecture-node]').dataset.architectureNode,box:rect.getBBox()}));
          const planeChildren=new Set([...root.querySelectorAll('[data-architecture-engine="plane"] [data-architecture-node]')].map(n=>n.dataset.architectureNode));
          for(const path of root.querySelectorAll('path.dg-edge')) {
            const pair=path.closest('[data-architecture-edge]').dataset.architectureEdge,ends=pair.split(':');
            for(let i=1;i<100;i++) {
              const p=path.getPointAtLength(path.getTotalLength()*i/100);
              for(const {id,box:b} of boxes) if(!ends.includes(id)&&!(id==='plane'&&ends.some(end=>planeChildren.has(end)))&&p.x>b.x+2&&p.x<b.x+b.width-2&&p.y>b.y+2&&p.y<b.y+b.height-2)return `${pair} crosses ${id}`;
            }
          }
          const badges=[...root.querySelectorAll('.dg-flow-number circle')].map(c=>({x:c.cx.baseVal.value,y:c.cy.baseVal.value}));
          for(let i=0;i<badges.length;i++)for(let j=i+1;j<badges.length;j++)if(Math.hypot(badges[i].x-badges[j].x,badges[i].y-badges[j].y)<26)return `numbers ${i+1}/${j+1} overlap`;
          // Sample every two SVG units so an opaque badge cannot conceal a foreign arrow.
          const paths=[...root.querySelectorAll('path.dg-edge')];
          for(const [index,path] of paths.entries()) {
            const length=path.getTotalLength(),steps=Math.ceil(length/2);
            for(let step=0;step<=steps;step++) {
              const p=path.getPointAtLength(length*step/steps);
              for(const [number,badge] of badges.entries()) if(number!==index&&Math.hypot(p.x-badge.x,p.y-badge.y)<14)return `number ${number+1} overlaps arrow ${index+1}`;
            }
          }
          return null;
        });
        assert.equal(collision,null);
        for(const path of await diagram.locator("path.dg-edge").all()) {
          assert.match(await path.getAttribute("d"),/^M[^A-Za-z]+C[^A-Za-z]+$/);
        }
      }
      assert.equal(await diagram.locator('[data-architecture-edge="buzon:recepcion"]').count(),1);
      assert.equal(await diagram.locator('[data-architecture-edge="gateway:anuncios"]').count(),1);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      if (run===0) {
        const path = process.env.ARCHITECTURE_SCREENSHOTS;
        if(path){await mkdir(path,{recursive:true});await page.screenshot({path:join(path,`conexiones-${width}.png`)});await page.locator(".nx-architecture-map").screenshot({path:join(path,`mapa-${width}.png`)});}
        if(width<=720) {
          await diagram.locator('[data-architecture-edge="nexo:mcp"]').click();
          assert.equal(new URL(page.url()).hash,"#app-mcp");
          await diagram.getByRole("link",{name:"Ver Plane-v2",exact:true}).click();
        } else await diagram.getByRole("link",{name:"Ver Plane-v2",exact:true}).locator("rect").click({position:{x:12,y:12}});
        assert.equal(new URL(page.url()).hash,"#app-plane");
        await page.locator("#app-plane").waitFor({state:"visible"});
        assert.match(await page.locator("#app-plane").innerText(),/Dirección pública[\s\S]*De qué datos tira[\s\S]*Cómo se conecta/);
        if(path)await page.locator("#app-plane").screenshot({path:join(path,`ficha-${width}.png`)});
      }
      assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);await page.close();
    }
    t.diagnostic(`${width}px: CLS ${scores.join(", ")}`);
  }
});
