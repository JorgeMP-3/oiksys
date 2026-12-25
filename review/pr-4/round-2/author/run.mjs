import { readFileSync as read, writeFileSync as write } from "node:fs";
import assert from "node:assert/strict";
import { chromium, webkit, ctx, BASE, PHONE } from "/srv/oiksys/review/pr-4/lib.mjs";
const bn = process.argv[2], engine = {chromium, webkit}[bn];
assert(engine);
const mode=process.argv[3] || "light";
const review=read("/srv/oiksys/review/pr-4/tray-check.mjs","utf8");
const focusReader=review.slice(review.indexOf("const active ="),review.indexOf("for (const [bn"));
const locators=review.slice(review.indexOf("    const T ="),review.indexOf("    await p.goto"));
const checks=review.slice(review.indexOf("    await check("),review.indexOf('    if (bn === "chromium")'));
assert.equal(checks.match(/await check\(/g).length,11);
// Keep the review's checks unchanged. Report the logical active descendant separately.
write("assertions.mjs",focusReader+"\nexport async function verify(p, check) {\n"+locators+checks+"\n}\n");
const { verify } = await import("./assertions.mjs");
const source = path => read("prepared/"+path);
const assets = ["basecoat.min.js","dropdown-menu.min.js","basecoat.cdn.min.css","map.css","local.css","split.css","raw-native.js","raw-menu.js","raw-api.js","position.css","position.js"];
async function install(page, stock, adjust = false,kit=null) {
  if(kit) {
    await page.route(/\/_frame\/v1\/clients\.js/,route=>route.fulfill({ contentType:"text/javascript", body:'import "./page.js"; for (const h of ["/probe/app.css","/probe/extras.css"]) document.head.append(Object.assign(document.createElement("link"),{rel:"stylesheet",href:h}));import "/probe/app.js";' }));
    await page.route(/\/probe\//,route=>{
      const file=new URL(route.request().url()).pathname.split("/").pop();
      assert(["app.js","app.css","extras.css"].includes(file));
      return route.fulfill({contentType:file==="app.js"?"text/javascript":"text/css",body:source(kit+"/"+file)});
    });
    return;
  }
  const links = (stock ? ["basecoat.cdn.min.css","map.css"] : ["local.css","map.css"]).concat("split.css",adjust?["position.css"]:[]).map(n=>'<link rel="stylesheet" href="/probe/'+n+'">').join("");
  const scripts = ["basecoat.min.js","dropdown-menu.min.js"].concat(adjust?["position.js"]:[]).map(n=>'<script defer src="/probe/'+n+'"></script>').join("");
  await page.route(/\/_frame\/v1\/clients\.js/,route=>route.fulfill({ contentType:"text/javascript", body:'import "./page.js"; import "/probe/raw-native.js";' }));
  await page.route(/\/probe\//,route=>{
    const file = new URL(route.request().url()).pathname.split("/").pop();
    assert(assets.includes(file));
    return route.fulfill({ contentType:file.endsWith(".css")?"text/css":"text/javascript",body:source(file) });
  });
  await page.route("**/next/clientes/",async route=>{
    const response = await route.fetch({maxRedirects:0});
    if(response.status()!==200)return route.fulfill({response});
    return route.fulfill({response,body:(await response.text()).replace("</head>",links+scripts+"</head>")});
  });
}
async function inspect(p) {
 const key = name => p.keyboard.press(name);
 const trigger = n => p.getByRole("button",{name:"Más acciones de Tarea inventada "+n});
 await p.fill("#f","");
 await trigger(2).focus(); await key("ArrowDown");
 await p.getByRole("menu").waitFor();
 const chosen = () => p.evaluate(()=>{
   const menu=document.activeElement, item=document.getElementById(menu.getAttribute("aria-activedescendant") || "-");
   return [menu.getAttribute("role"),item?.textContent,item?.classList.contains("active"),item?.closest('[role=menu]')===menu];
 });
 const first=await chosen(); await key("End"); const last=await chosen();
 await key("Enter"); await p.getByRole("complementary",{name:"Detalle"}).getByText("Tarea inventada 2").waitFor();
 const activated=await p.getByRole("menu").count()===0;
 await key("Escape");
 await trigger(2).focus(); await key("ArrowDown"); await key("Escape");
 const restored=await trigger(2).evaluate(el=>el===document.activeElement);
 const styled=await p.evaluate(()=>{
   const name=document.querySelector(".tray-menu");
   const button=name.querySelector("button");
   const item=name.querySelector("[role=menuitem]");
   const panel=name.querySelector("[data-popover]");
   return [Math.round(button.getBoundingClientRect().height),Math.round(item.getBoundingClientRect().height),getComputedStyle(panel).backgroundColor,getComputedStyle(item).color];
 });
 const ready=await p.evaluate(()=>document.querySelectorAll(".tray-menu[data-dropdown-menu-initialized]").length);
 return {first,last,activated,restored,styled,ready};
}
async function cssEffect(p){
  return p.evaluate(async()=>{
    const sheet=Array.from(document.styleSheets).find(s=>s.href?.endsWith("/basecoat.cdn.min.css"));
    if(!sheet)return null;
    const elements={html:document.documentElement,body:document.body,rail:document.querySelector("#ok-rail"),title:document.querySelector("h1"),filter:document.querySelector("#f"),row:document.querySelector('ul[aria-label="Bandeja"] > li'),button:document.querySelector(".tray-menu > button"),table:document.querySelector("table")};
    const values=()=>Object.fromEntries(Object.entries(elements).flatMap(([name,el])=>{
      if(!el)return [];
      const c=getComputedStyle(el);
      return ["color","backgroundColor","fontFamily","fontSize","height","width","scrollBehavior","overscrollBehavior","lineHeight","padding","borderRadius","boxSizing"].map(prop=>[name+"."+prop,c[prop]]);
    }));
    const current=values();
    sheet.disabled=true;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const bare=values();
    sheet.disabled=false;
    const changed=Object.keys(bare).filter(k=>current[k]!==bare[k]);
    return [changed,changed.filter(k=>/Behavior$/.test(k)).map(k=>[k,bare[k],current[k]])];
  });
}
const browser=await engine.launch();
console.log(bn,browser.version(),mode);
try {
 for(const scenario of (process.argv[4]||"frame,local,tool").split(",")){
  for(const [width,opts] of [[1440,{viewport:{width:1440,height:900}}],[390,PHONE]]) {
    let phase="start";
    const context=await ctx(browser,opts,{theme:"oiksys",mode});
    const page=await context.newPage();page.setDefaultTimeout(4500);
    const errors=[],passed=[],failed=[];
    const requests=new Set();
    context.on("request",r=>{if(assets.some(name=>r.url().endsWith("/"+name)))requests.add(r.url().split("/").pop())});
    await context.route("**/*",route=>new URL(route.request().url()).origin===new URL(BASE).origin ? route.continue() : (errors.push("external"),route.abort()));
    page.on("pageerror",e=>errors.push(e.name));
    page.on("console",m=>{if(m.type()==="error"&&!/404/.test(m.text())) errors.push(/content security policy|directive|CSP/i.test(m.text())?"CSP":"console")});
    const check = async(what,attempt) => {
      let got; try{got=await attempt()}catch(e){got=e.name}
      const which=passed.length+failed.length+1;
      if(got===true)passed.push(which);else failed.push([which,typeof got==="string"&&/^(TimeoutError|Error|[0-9]{5,8}|Más|Abrir|Tarea inventada|\{"x")/.test(got)?got.slice(0,55):"mismatch"]);
    };
    try {
      let p=page;
      const tool=scenario==="tool",kit=scenario.startsWith("kit-")?scenario:null;
      phase="open";
      if(!tool){await page.goto(BASE+"/next/",{waitUntil:"domcontentloaded",timeout:20000}); await install(page,scenario!=="local",scenario==="position",kit);}
      await page.goto(BASE+(tool?"/m/ejemplo/":"/next/clientes/"),{waitUntil:"domcontentloaded",timeout:20000});
      phase="ready";
      if(tool){
        const iframe=page.locator("main iframe");
        assert.equal(await iframe.getAttribute("sandbox"),"allow-scripts");
        await page.frameLocator("main iframe").locator('tbody tr').nth(2).getByText("contactos").first().waitFor({timeout:15000});
        p=await (await iframe.elementHandle()).contentFrame();
        assert.equal(await p.evaluate(()=>self.origin),"null");
        p.keyboard=page.keyboard;
        p.viewportSize=()=>page.viewportSize();
      }
      await p.getByRole("button",{name:"Tarea inventada 1",exact:true}).waitFor({timeout:10000});
      await p.waitForLoadState("networkidle");
      const initialized=await p.evaluate(()=>document.querySelectorAll(".tray-menu[data-dropdown-menu-initialized]").length);
      if(!kit)assert.equal(initialized,8);
      phase="original";
      await verify(p,check);
      phase="extra";
      const result=kit?null:await inspect(p);
      const changes=await cssEffect(p);
      console.log(scenario,width,passed.length+"/11",JSON.stringify({failed,result,errors,assets:requests.size,changes}));
    }catch(e){console.log("FAILED",scenario,width,phase,e.name,JSON.stringify({errors,passed,failed,assets:[...requests]})); process.exitCode=1}
    finally{await context.close()}
  }
 }
}finally{await browser.close()}
