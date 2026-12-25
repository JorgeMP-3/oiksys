#!/usr/bin/env node
// Run from the host. One browser at a time, in the container's existing queue.
// node inspect.mjs http://127.0.0.1:4518 --scope=proposal --out=agency
// Also accepts $SHOTS inside the container (look.sh, 240 s per invocation).
// No shell interpolation of arguments, external pages, trace files, request data or session snapshots.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";
import { Worker, workerData, parentPort } from "node:worker_threads";
import { createServer } from "node:http";
import { createConnection } from "node:net";
import { once } from "node:events";
import { createInterface } from "node:readline";

const script = fileURLToPath(import.meta.url), here = dirname(script);
const [address, ...args] = workerData?.relay?[workerData.origin]:process.argv.slice(2);
const help = `node inspect.mjs http://127.0.0.1:4518 [options]
--out=NAME             Save report.md, results.json and images under inspect/NAME (default port-TIME)
--scope=all            all | joint (new screens) | proposal | pieces | results | plan | webs | admin | help
--roles=admin,studio   Default all roles of the company, including guest
--reference=NAME       Compare positions, labels and type with a previous --out in inspect/
--engines=chromium,webkit --widths=390,1440,1024 --modes=light,dark
--paths=/next/,...     Specific internal paths instead of discovery
--details=all          all | sample (default, one detail per list) | none
--sweep                Switch themes in place, also check 1024 from 1440. Measure CLS on fresh loads
--tabs=2               Two independent roles in the same browser, otherwise one
--axe-sample           Run axe-core for admin and guests, geometry for everyone
--main                 Only primary destinations from the menu, skip secondary tabs and legacy pages
--read-only            Only test slow reads, search and keyboard. No save or sign-out
--journeys             Exercise failures, account changes, keyboard and completion + undo.
                       Only on a disposable private copy of the demo.
--journeys-only        Run just the journeys on the 390 and 1440 widths
--no-axe               Skip axe-core. Otherwise uses local axe-core only
--revision=SHA         Label the measurements with the source revision
--resume               Continue the same revision, flags and output after interruption
--report               Rebuild from measurements already copied under --out
Without --journeys the inspection only navigates, signs in to sample accounts and scrolls.
Use a localhost demo or this host's private HTTPS preview (8445–8447). The latter is read-only.
Run from the host with Incus. No installation in the worktree.`;
if (!address || address === "--help") { console.log(help); process.exit(address ? 0 : 1); }
const opt = Object.fromEntries(args.map(a => a.replace(/^--/, "").split(/=(.*)/s)).map(([k,v])=>[k,v??true]));
const list = (name, fallback) => opt[name] ? opt[name].split(",") : fallback;
const url = new URL(/^\d+$/.test(address) ? "http://127.0.0.1:" + address : address);
const preview=url.protocol==="https:"&&[8445,8446,8447].includes(Number(url.port))&&url.hostname.endsWith(".ts.net");
if ((!preview&&(!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.protocol !== "http:")) || url.username || url.password)
  throw Error("Use a local demo or the private preview of this machine");
if(preview&&(opt.journeys||opt["journeys-only"]))throw Error("Only read-only inspection is available on shared previews");
const base = url.origin;
const engines = list("engines", ["chromium","webkit"]), widths = list("widths", [390,1440,1024]).map(Number);
const modes = list("modes", ["light","dark"]), scope = opt.scope ?? "all";
const sections = {joint:/^\/(next\/|citas\/|equipo\/|m\/|crm\/|anuncios\/|tableros\/|demo\/)/,proposal:/^\/next\/(clientes\/|todo\/)?$/, pieces:/^\/next\/(estudio|piezas)\//,
 results:/^\/next\/(resultados|resumen)\//, plan:/^\/next\/(planificador|plan)\//,
 webs:/^\/next\/(webs|web)\//, admin:/^\/(equipo|next\/(equipo|administracion|perfil))\//,
 help:/^\/next\/(guias|ayuda|noticias|incidencias|conexiones|aplicaciones|herramientas|todo)\// };
if (!(scope === "all" || Object.hasOwn(sections,scope)) || !engines.every(e=>["chromium","webkit"].includes(e))
 || !modes.every(m=>["light","dark"].includes(m)) || !widths.every(w=>Number.isInteger(w) && w>=280 && w<=2560)) throw Error(help);
const out = opt.out ?? (url.port+"-"+Date.now());
if (![out,opt.reference??out].every(v=>/^[\w][\w-]{0,80}$/.test(v))) throw Error("Invalid output name");
const host = !process.env.SHOTS;
const directory = join(process.env.SHOTS ?? join(homedir(), "oiksys/notes/interface-screens/inspect"), out);
if(!workerData?.relay&&!opt["preview-socket"])mkdirSync(directory, { recursive:true });
const read = f=>readFileSync(f,"utf8"), json = f=>JSON.parse(read(f));
const write = (f,s) => writeFileSync(join(directory, f), s);
const repeated = opt.sweep&&widths.includes(1440)&&widths.includes(1024);
const groups = widths.filter(w=>!(repeated&&w===1024)).flatMap(width=>engines.map(engine=>({engine,width})));
const file = (engine,width) => engine+"-"+width+".json";
const clean = s=>String(s??"").replace(/\s+/g," ").trim().slice(0,125);
const slug = s=>s.replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"").slice(0,100);
const uniq = a=>[...new Set(a)];
const local = path=>{const target=new URL(path,base); if (target.origin!==base || !/^\/(next|m|equipo|anuncios|tableros|crm|citas|demo|herramientas|auth)(\/|$)/.test(target.pathname)) return null;
  if (/\/(logout|restart|salir|login)(\/|$)/.test(target.pathname)) return null;
  const query = new URLSearchParams([...target.searchParams].filter(([key])=>/^(cliente|abre|abrir|ver|web|vista|mes|month|grupo|seccion|tipo|tab|id|paso|persona|proyecto|show|periodo|desde|hasta|antes_desde|antes_hasta|dato|fuente|por|serie|guardar|rol)$/.test(key)));
  return target.pathname+(query.size?"?"+query:"")+(/^#[\w-]+$/.test(target.hash)?target.hash:""); };
const allRoles = { agency:["admin","management","studio","paid","accounts","agile","administration","sin","client"], workshop:["admin","carpentry","client","pendiente"], clinic:["admin","vet","assistant","reception","hugo"] };
// Daily order from docs/interface-plan.md section 2. Applies only to these two example installations.
const menus={
  admin:"home clients studio results plan webs",management:"home clients results studio plan webs",
  studio:"home studio plan clients webs boards",paid:"home results ads studio clients boards",
  accounts:"home clients plan studio results crm",agile:"home clients results crm webs",administration:"home clients crm webs",
  workshop:"home clients cuts"
};
const pages={home:"/next/",clients:"/next/clientes/",studio:"/next/estudio/",results:"/next/resultados/",plan:"/next/planificador/",webs:"/next/webs/",boards:"/tableros/",ads:"/anuncios/",crm:"/crm/",cuts:"/m/cortes/"};
function menuChecks(row,site){
  if(row.path!=="/next/"||!row.first||["client","pendiente"].includes(row.role))return [];
  const order=site==="clinic"?["vet","hugo"].includes(row.role)?["/next/","/citas/","/next/clientes/"]:row.role==="reception"?["/citas/","/next/","/next/clientes/"]:["/next/","/next/clientes/","/citas/"]:menus[site==="workshop"?"workshop":row.role]?.split(" ").map(p=>pages[p]);
  const problems=[];
  if(order&&order.join()!==row.menu.join())problems.push({level:2,key:"orden",part:"Marco",detail:"Se esperaba "+order.join(" · ")+" y aparece "+row.menu.join(" · ")+". Revisar permisos y orden."});
  if(row.first.admin!==["admin","management","administration"].includes(row.role)&&row.first.bar&&row.first.menu)
    problems.push({level:1,key:"administración",part:"Marco",detail:"La presencia de Administración no corresponde al puesto del ejemplo."});
  return problems;
}
const severity = ["Crítico","Alto","Medio","Revisar"];
const language = {light:"claro",dark:"oscuro"};
function run(command, argv, options={}) {
  const result = spawnSync(command,argv,{stdio:"inherit",...options});
  if (result.status !== 0) throw Error(command+" failed ("+(result.status??result.error)+")");
  return result.stdout;
}
function onHost() {
  const box="oiksys-interface-screens-20261225", remote="/tmp/run-inspect-screens/"+out, dest="/tmp/inspect-results";
  const exec = (...command)=>run("incus",["exec",box,"--",...command]);
  exec("mkdir","-p",remote,dest+"/"+out);
  run("incus",["file","push","-q",script,box+remote+"/inspect.mjs"]);
  for(const {engine,width} of groups) {
    // Release the place between device sizes. No second process can claim this slot during a browser run.
    run("incus",["exec",box,"--env","PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright","--env","SHOTS="+dest,
      "--","sh","/srv/tools/place.sh","node",remote+"/inspect.mjs",address,...args,"--out="+out,"--engines="+engine,"--widths="+width+"",...(repeated&&width===1440?["--plus1024"]:[]),"--batch"]);
    const tar = run("incus",["exec",box,"--","tar","-cf","-","-C",dest+"/"+out,file(engine,width),engine+"-"+width],{stdio:["ignore","pipe","inherit"],maxBuffer:256*1024*1024});
    run("tar",["-xf","-","-C",directory,"--no-same-owner"],{input:tar,stdio:["pipe","inherit","inherit"]});
    summarize();
  }
}

// Start before any application code. CLS uses the largest session window, not a lifetime sum.
function observe() {
  const q = s=>document.querySelector(s), count=s=>document.querySelectorAll(s).length;
  const state=window.__inspection={shifts:[], supported:PerformanceObserver.supportedEntryTypes?.includes("layout-shift")??false,first:null,back:[]};
  if(state.supported) new PerformanceObserver(rows=>{
    for(const x of rows.getEntries()) if(!x.hadRecentInput) state.shifts.push([x.startTime,x.value,(x.sources??[]).map(s=>s.node?.classList?.[0]??s.node?.nodeName??"?").join(", ")]);
  }).observe({type:"layout-shift",buffered:true});
  const snapshot=()=>({time:Math.round(performance.now()), menu:count(".ok-menu a"),bar:count(".ok-bar a"),
    search:!!q(".ok-search-box"), who:q(".ok-who-name b")?.textContent?.trim()??"",admin:!!q(".ok-menu a[href='/equipo/']")});
  function frame() {
    if(!document.body?.getClientRects().length || !document.body.innerText.trim()) return requestAnimationFrame(frame);
    state.first=snapshot();
  }
  requestAnimationFrame(frame);
  addEventListener("pageshow",e=>{if(e.persisted) requestAnimationFrame(()=>{if(document.body?.getClientRects().length)state.back.push(snapshot());});});
}
function discover() {
  const links=s=>[...document.querySelectorAll(s)].map(a=>a.href).filter(Boolean);
  return { current:document.body.dataset.okCurrent, role:document.querySelector(".pr-strip [data-role]")?.value, explicit:!!document.querySelector(".pr-strip [data-role] option[selected]"),
    clinic:!!document.querySelector('[data-role] option[value="vet"]')||/Tres Sauces/i.test(document.title),
    workshop:!!document.querySelector('[data-role] option[value="carpentry"]') || /Taller Veta/i.test(document.title),
    menu:links(".ok-menu a,.ok-bar a,.ok-who-menu a"), all:links(".ok-all a"), tabs:links(".ok-views a"),
    details:links(".ok-row-main"), secondary:links("main nav a,main [role=tablist] a"),
    old:!!document.querySelector(".ok-old-note") || document.body.innerText.includes("Esta pantalla aún no ha cambiado") };
}
function inspectDom({phone, workshop, mode}) {
  const q=(s,n=document)=>n.querySelector(s), all=(s,n=document)=>[...n.querySelectorAll(s)], r=e=>e.getBoundingClientRect();
  const css=e=>getComputedStyle(e), round=Math.round, brief=str=>(str??"").replace(/\s+/g," ").trim().slice(0,82);
  const info=e=>brief(e?.getAttribute("aria-label")||e?.getAttribute("title")||e?.getAttribute("placeholder")||e?.textContent);
  const visible=e=>!!e && r(e).width>1 && r(e).height>1 && css(e).visibility==="visible" && !e.closest(".pr-strip,.ok-sr,.ok-skip,[hidden],script,style,svg,.sr-only") &&
    (!e.checkVisibility || e.checkVisibility({opacityProperty:true,checkOpacity:true,visibilityProperty:true}));
  const coords=e=>[r(e).x,r(e).y,r(e).width,r(e).height].map(round);
  const tag=e=>!e?"":e.id&&!/\d{4}/.test(e.id)?"#"+e.id:e.localName+(e.classList.length?"."+[...e.classList].slice(0,2).join("."):"");
  const selector=e=>e?[e.parentElement && tag(e.parentElement), tag(e)].filter(Boolean).join(" > "):"";
  const root=q(".ok-frame")||document.body, stage=q(".ok-stage")||q("main")||root, band=q(".ok-band"), bar=q(".ok-bar");
  // A native dialog lives outside .ok-frame. Its inert backdrop is not another target.
  const dialog=all("dialog[open]").filter(visible).at(-1);
  const items=all("*",dialog||root).filter(visible), inBody=e=>dialog?dialog.contains(e):stage.contains(e), issues=[], targets=[], unique=new Set();
  const add=(level,key,e,detail,part="")=>{
    const loc=selector(e), id=key+" "+loc;
    if(unique.has(id)){const issue=issues.find(x=>x.key===key&&x.loc===loc);if(issue)issue.instances=(issue.instances??1)+1;return;}
    unique.add(id);
    issues.push({level,key,loc,at:e?coords(e):null,what:info(e),detail,part:part||(e&&!inBody(e)&&root!==document.body?"Marco":"")});
    targets.push(e);
  };
  window.__targets=targets;
  const text=items.filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())||e.matches("input:not([type=hidden],[type=checkbox],[type=radio]),select,textarea"));
  const sizes={}, weights={}, colors={}, samples={}, buttons=[], rows={}, words={};
  const inc=(o,k)=>o[k]=(o[k]??0)+1;
  const x = window.__inspection;
  let cls=0,start=-Infinity,last=-Infinity,sum=0;
  for(const [t,value] of x.shifts) {
    if(t-last>=1000||t-start>=5000){sum=0;start=t;}
    last=t;sum+=value;cls=Math.max(cls,sum);
  }
  const first=x.first,strip=q(".pr-strip")?.getBoundingClientRect().height||0;
  const title=q(".ok-band-title"),action=q(".ok-band-action");
  const reference={title:visible(title)?[round(r(title).left),round(r(title).top-strip)]:null,
    action:visible(action)?[round(innerWidth-r(action).right),round(r(action).top-strip)]:null,
    height:visible(band)?round(r(band).height):null};
  if(document.documentElement.scrollWidth>innerWidth+1){
    const far=items.find(e=>r(e).right>innerWidth+1);
    add(1,"ancho",far,"La página sobresale "+(document.documentElement.scrollWidth-innerWidth)+" px por la derecha.");
  }
  if(cls>.1)add(1,"salto",null,"CLS "+cls.toFixed(3)+" > 0,1. Se movió "+brief(x.shifts.sort((a,b)=>b[1]-a[1])[0][2])+".");
  if(band&&first) {
    if(!first.menu || !first.bar || !first.who || !first.search && q(".ok-search-box"))add(3,"primer-dibujo",band,"Faltaba en el primer cuadro de animación "+[!first.menu&&"menú",!first.bar&&"barra",!first.who&&"nombre",!first.search&&"búsqueda"].filter(Boolean).join(", ")+".");
    if(first.who && first.who!==q(".ok-who-name b")?.textContent.trim())add(0,"cuenta",q(".ok-who-name"),"Cambia la persona después de dibujar el marco.");
    if(document.documentElement.dataset.okMode!==mode)add(1,"modo",band,"Se pidió "+mode+" y llegó "+document.documentElement.dataset.okMode+".");
  }
  if(workshop&&q(".ok-panel.is-client")&&q(".ok-menu a[href='/m/cortes/']")&&!q("[data-block='tool:cortes']"))
    add(1,"falta-herramienta",q(".ok-panel.is-client"),"Lista de cortes figura en el menú, pero falta en la ficha del cliente.");
  const forbidden=/\b(Plane|Anuncios|CRM|Paid Media|Tableros)\b/i;
  if(workshop)for(const e of text)if(forbidden.test(e.innerText))add(1,"taller",e,"Se nombra una aplicación que el taller no tiene.");
  const palette=new Set(["fg","fg-2","fg-3","surface","surface-2","line","link","good","bad","warn","action","accent","on-action","info","on-accent-soft","on-accent","bg"].map(n=>css(root).getPropertyValue("--ok-"+n).trim().toLowerCase()));
  function hex(value) {
    const m=/^rgb\((\d+), (\d+), (\d+)\)$/.exec(value);
    return m?"#"+m.slice(1).map(n=>Number(n).toString(16).padStart(2,"0")).join(""):value;
  }
  // Opaque surfaces only. Leave backgrounds with imagery or compositing to visual review.
  function placeholderContrast(e) {
    const pseudo=getComputedStyle(e,"::placeholder");
    const rgba=value=>/^rgba?\(/.test(value)?value.match(/[0-9.]+/g).map(Number):null;
    const fg=rgba(pseudo.color);
    if(!fg)return;
    for(let n=e;n;n=n.parentElement){
      const s=css(n),bg=rgba(s.backgroundColor);
      if(!bg||s.backgroundImage!=="none"||+s.opacity!==1)return;
      if(bg[3]===0)continue;
      if(bg[3]!=null&&bg[3]!==1)return;
      const luminance=c=>[.2126,.7152,.0722].reduce((sum,factor,i)=>{
        const v=c[i]/255;
        return sum+factor*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
      },0);
      const alpha=(fg[3]??1)*Number(pseudo.opacity||1);
      const a=luminance(fg.map((value,i)=>value*alpha+bg[i]*(1-alpha))),b=luminance(bg);
      const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      const minimum=parseFloat(pseudo.fontSize)>=24||(+pseudo.fontWeight>=700&&parseFloat(pseudo.fontSize)>=18.67)?3:4.5;
      if(ratio<minimum)add(2,"contraste-pista",e,"La indicación del campo contrasta "+ratio.toFixed(2)+" a 1. Se esperan "+minimum+" a 1. Color "+hex(pseudo.color)+" sobre "+hex(s.backgroundColor)+".");
      return;
    }
  }
  const allowed=phone?[11,13,14,16,22]:[12,13,14,18,24];
  const status=["bad","warn","good"].map(n=>css(root).getPropertyValue("--ok-"+n).trim());
  for(const e of text){
    const s=css(e), size=parseFloat(s.fontSize), weight=s.fontWeight, c=hex(s.color), label=info(e);
    inc(sizes,size);inc(weights,weight);inc(colors,c);
    const brand=e.closest(".ok-brand,.ok-brandset"),application=inBody(e);
    if(!brand){
      if(!allowed.includes(size) || size===11&&!e.closest(".ok-bar") || size===24&&!/\d/.test(label))
        add(3,"tamaño",e,"Texto de "+size+" px fuera de la escala "+allowed.join(", ")+".");
      if(![400,500,650].includes(+weight))add(3,"peso",e,"Peso "+weight+" fuera de 400, 500 y 650.");
      if(e===title&&size!==(phone?22:18))add(2,"título",e,"Título de "+size+" px. Se esperan "+(phone?22:18)+".");
      if(phone&&e.matches('input:not([type=checkbox],[type=radio]),select,textarea')&&size<16)
        add(2,"zoom",e,"Campo a "+size+" px. Al editarlo, Safari puede ampliar la página.");
      if(phone&&e.closest(".ok-bar")&&size!==11)add(3,"barra",e,"Rótulo de la barra a "+size+" px en vez de 11.");
      if((s.textTransform==="uppercase"||/Mono/i.test(s.fontFamily))&&e.closest("h1,h2,h3,h4,label,th,button,nav")&&!e.closest("kbd,code,pre"))
        add(3,"tipografía",e,"Rótulo en mayúsculas o monoespaciado.");
      if(e.matches("td,dd,.ok-client-n") && /^\s*[-+−]?\s*[\d.,]+/.test(label)){
        if(s.fontVariantNumeric.indexOf("tabular-nums")<0)add(3,"cifras",e,"Números sin ancho uniforme.");
        if(e.matches("td")&&!["end","right"].includes(s.textAlign))add(2,"columna",e,"Cifra sin alinear a la derecha.");
      }
      if(application&&status.includes(c)&&!/[a-zá-úñ]{2,}/i.test(label)&&!e.closest("[aria-label]"))add(3,"estado",e,"Color de estado sin palabra visible.");
    }
    if(application) samples[size]??={loc:selector(e),what:label};
    if(e.matches("input[placeholder],textarea[placeholder]")&&!e.value&&e.clientWidth>1){
      placeholderContrast(e);
      const ctx=document.createElement("canvas").getContext("2d");
      ctx.font=s.fontWeight+" "+s.fontSize+" "+s.fontFamily;
      const used=ctx.measureText(e.getAttribute("placeholder")).width;
      const room=e.clientWidth-parseFloat(s.paddingRight)-parseFloat(s.paddingLeft);
      if(used>room+3)add(2,"pista",e,"La indicación del campo necesita "+round(used)+" px y dispone de "+round(room)+".");
    }
    if(e.clientWidth>1 && ((["hidden","clip"].includes(s.overflowX)&&e.scrollWidth>e.clientWidth+1)||
       (["hidden","clip"].includes(s.overflowY)&&e.scrollHeight>e.clientHeight+2))){
      const key=e.closest(".ok-row-context,small")?"contexto":"corte";
      add(key==="contexto"?2:1,key,e,"Se recorta texto en "+e.clientWidth+" × "+e.clientHeight+" px. Necesita "+e.scrollWidth+" × "+e.scrollHeight+".");
    }
  }
  if(Object.keys(sizes).length>5)add(2,"escala",null,"Hay "+Object.keys(sizes).length+" tamaños, máximo 5. Se usan "+Object.keys(sizes).join(", ")+" px.");
  if(Object.keys(weights).length>3)add(2,"pesos",null,"Hay "+Object.keys(weights).length+" pesos, máximo 3. Se usan "+Object.keys(weights).join(", ")+".");
  for(const [size,n] of Object.entries(sizes))if(n===1 && samples[size] && !allowed.includes(+size))
    add(3,"tamaño-único",text.find(e=>parseFloat(css(e).fontSize)===+size),"Sólo aquí se usan "+size+" px.");
  for(const [color,n] of Object.entries(colors))if(n===1&&!palette.has(color))
    add(3,"color-único",text.find(e=>hex(css(e).color)===color),"Sólo aquí se usa "+color+", fuera de la paleta.");
  const controls=items.filter(e=>e.matches("a[href],button,input,textarea,select,summary,[role=button],[role=tab],[role=checkbox]")&&!e.matches(":disabled"));
  const hit=e=>{
    const after=getComputedStyle(e,"::after");
    if(after.content!=="none" && after.position==="absolute" && parseFloat(after.top)===0 && parseFloat(after.bottom)===0 && e.offsetParent && e.offsetParent.contains(e))return e.offsetParent;
    return e.labels?.[0]&&visible(e.labels[0])&&e.labels[0].contains(e)&&r(e.labels[0]).height>=r(e).height?e.labels[0]:e;
  };
  for(const e of controls){
    const target=hit(e), box=r(target), name=info(e);
    if(phone && (box.width<43.5 || box.height<43.5) && !e.closest("p a:not(.ok-btn)") && !e.matches("input[type=hidden]"))
      add(Math.min(box.width,box.height)<24?1:2,"dedo",e,"Zona táctil de "+round(box.width)+" × "+round(box.height)+" px. Faltan "+(44-round(Math.min(box.width,box.height)))+" px para llegar a 44.");
    if(name&&name.length<55&&e.matches("button,.ok-btn,summary,[role=button]")){
      const key=e.dataset.action||e.dataset.okAction||e.getAttribute("name")||e.getAttribute("data-command");
      buttons.push({name,loc:selector(e),key,at:coords(e)});
    }
  }
  const rowList=items.filter(e=>inBody(e)&&e.matches(".ok-row,.ok-client,.ok-all li,.ok-todos li,tbody tr,[role=row],li[data-key],li[class$='-row'],div[class$='-row']"));
  function lineCount(e){
    const points=[];
    for(const t of all("b,small,span,em,td,th,a,h3,h4,p",e).filter(visible)){
      if(t.closest("button,.ok-btn,.ok-row-do"))continue;
      for(const node of t.childNodes)if(node.nodeType===3&&node.textContent.trim()){
        const range=document.createRange();range.selectNode(node);
        for(const z of range.getClientRects())if(z.width>1&&z.height>1&&z.top<r(t).bottom&&z.bottom>r(t).top)points.push(z.y+z.height/2);
      }
    }
    return points.sort((a,b)=>a-b).reduce((a,p)=>!a.length||p-a.at(-1)>9?[...a,p]:a,[]).length||1;
  }
  for(const e of rowList){
    const lines=lineCount(e), h=round(r(e).height), expected=phone?lines===1?48:60:lines===1?40:56;
    inc(rows,lines+"×"+h);
    if(lines<=2 && (phone?h<expected:h<expected-1||h>expected+1))add(h<expected-1?2:3,"filas",e,"Fila con "+lines+" línea(s) de "+h+" px. La pauta indica "+(phone?"al menos ":"")+expected+" px.");
    const signals=new Set(all("*",e).filter(visible).map(n=>hex(css(n).color)).filter(c=>status.includes(c)));
    if(signals.size>1)add(3,"señales",e,"Más de un color de estado en la misma fila.");
  }
  const firstRow=rowList[0];
  if(phone&&firstRow){
    const button=all(".ok-row-do button,.ok-row-do a,button,.ok-btn",firstRow).find(visible)||firstRow;
    if(r(button).bottom>(visible(bar)?r(bar).top:innerHeight)+1 || r(button).right>innerWidth+1)
      add(1,"primera-fila",button,"La primera fila o su acción no cabe antes de la barra sin desplazar.");
  }

  for(const image of items.filter(e=>e.matches("img")&&r(e).top<innerHeight&&r(e).bottom>0)){
    if(!image.complete||!image.naturalWidth)add(1,"imagen",image,image.complete?"La imagen visible no se pudo abrir.":"La imagen visible sigue vacía tras 2,5 s.");
  }
  for(const nav of all(".ok-views").filter(visible)){
    const hidden=all("a,button",nav).filter(visible).filter(e=>r(e).left>=r(nav).right || r(e).right<=r(nav).left);
    if(hidden.length) add(2,"pestañas",nav,"Quedan fuera de la vista "+hidden.map(e=>"«"+info(e)+"»").join(", ")+". Revisar si hay una pista para deslizar.");
  }
  for(const area of all(".ok-panel-do").filter(visible)){
    const actions=all("a,button",area).filter(visible);
    if(actions.length===1 && !actions[0].innerText.trim() && r(actions[0]).width>innerWidth*.7)
      add(2,"acción-sin-texto",actions[0],"Un único botón de "+round(r(actions[0]).width)+" px sin texto visible. Mostrar directamente el nombre de la acción.");
  }
  const cards=[];
  for(const e of items.filter(inBody)){
    const s=css(e), z=r(e);
    const panel=z.width>130&&z.height>62&&e.matches("section,article,aside,fieldset,div,li,details,figure");
    if(panel){
      if(["Top","Bottom","Left","Right"].every(edge=>parseFloat(s["border"+edge+"Width"])>0 && s["border"+edge+"Style"]!=="none") ||
        s.boxShadow!=="none"&&!s.boxShadow.startsWith("inset")&&!s.boxShadow.includes("0, 0, 0, 0)")){
        const parent=cards.find(n=>n.contains(e));if(parent)add(3,"cajas",e,"Caja enmarcada dentro de "+selector(parent)+".");
        cards.push(e);
      }
      if(parseFloat(s.borderRadius)>4)add(3,"esquinas",e,"Radio de "+s.borderRadius+" en una caja de contenido.");
      if(status.some(c=>c===hex(s.backgroundColor))&&/\d/.test(info(e)))add(2,"fondo",e,"El color de estado cubre toda la caja con la cifra.");
    }
    if(z.width>180 && e.scrollWidth>e.clientWidth+3 && ["auto","scroll"].includes(s.overflowX))
      add(3,"desplazamiento",e,"Hay "+(e.scrollWidth-e.clientWidth)+" px tras el borde de un área con desplazamiento horizontal.");
    if(e.matches("main,section,article,ul,form,.ok-app-root,div[class]") && z.height>80){
      const children=[...e.children].filter(n=>visible(n)&&r(n).width>55&&!["fixed","absolute"].includes(css(n).position));
      for(let i=1;i<children.length;i++){
        const a=children[i-1],b=children[i],ra=r(a),rb=r(b),delta=rb.left-ra.left;
        if(rb.top<ra.bottom-1)continue;
        if(Math.abs(delta)>=1.25&&Math.abs(delta)<5 && Math.abs(ra.width-rb.width)<12)
          add(3,"alineación",b,"Borde izquierdo a "+round(rb.left)+" px. El anterior, "+tag(a)+", empieza en "+round(ra.left)+".");
        if(rb.top-ra.bottom>Math.max(108,innerHeight*.17))
          add(3,"hueco",b,"Quedan "+round(rb.top-ra.bottom)+" px vacíos tras "+tag(a)+".");
      }
    }
    if(e.matches("h1 + p,h2 + p")&&info(e).length>45)add(3,"subtítulo",e,"Frase explicativa inmediatamente bajo el título.");
    if(s.animationName!=="none"&&s.animationDuration!=="0s"&&s.animationIterationCount!=="infinite")
      add(3,"entrada",e,"Animación "+s.animationName+" al entrar.");
    if(s.transitionDuration.split(",").some(d=>parseFloat(d)>0&&(parseFloat(d)<.12||parseFloat(d)>.2)))add(3,"duración",e,"Transición de "+s.transitionDuration+" fuera de 120–200 ms.");
  }
  const mainText=text.filter(inBody), bottom=Math.max(0,...mainText.map(e=>r(e).bottom));
  if(mainText.length>0&&bottom<innerHeight*.43&&!q(".ok-none,.ok-problem",stage))
    add(3,"espacio",mainText.at(-1),"Sólo hay contenido hasta y="+round(bottom)+" de "+innerHeight+" px. Comprobar si falta información.");
  if(!stage.innerText.trim()&&!stage.querySelector("iframe,canvas,video,img"))add(1,"vacío",stage,"El espacio de trabajo no tiene contenido visible.");
  const tabs=all(".ok-bar a").map(e=>e.pathname), menu=all(".ok-menu:not(.is-foot) a").map(e=>e.pathname);
  if(band&&tabs.join()!==[...menu.slice(0,4),"/next/todo/"].join())add(2,"menú",bar,"La barra no repite las cuatro primeras entradas y Todo.");
  if(band&&!phone&&!q(".ok-menu a[aria-current]"))add(2,"ubicación",title,"Ninguna entrada del menú indica dónde está la persona.","Marco");
  if(band&&phone&&visible(bar)&&!q(".ok-bar a[aria-current]"))add(2,"ubicación",bar,"Ninguna entrada de la barra indica la página activa.","Marco");
  if(menu.length>6)add(2,"menú-largo",q(".ok-menu"),"Se ofrecen más de seis entradas diarias.");
  if(q(".ok-all")){
    const aliases=new Map();
    for(const a of all(".ok-menu a,.ok-who-menu a,.ok-all a")){
      const name=brief(q("b",a)?.textContent||a.textContent), match=aliases.get(a.href);
      if(match&&match!==name&&a.closest(".ok-all"))add(2,"nombre-"+a.pathname.split("/").filter(Boolean).at(-1),q("b",a)||a,"El mismo destino "+a.pathname+" se llama «"+match+"» y «"+name+"».","Todo");
      aliases.set(a.href,name);
    }
    for(const a of all(".ok-menu a,.ok-who-menu a"))if(a.pathname!=="/next/todo/"&&!all(".ok-all a").some(link=>link.pathname===a.pathname))
      add(1,"falta-en-todo",a,"El menú ofrece "+info(a)+" y Todo no lo incluye.","Todo");
    for(const group of all(".ok-all ul"))if(!q("h2,h3,[role=heading]",group.parentElement))add(2,"grupo",group,"Grupo de Todo sin título.");
  }
  if(phone&&visible(bar)&&!dialog) {
    // At maximum scroll an item under the bar cannot be uncovered by swiping further.
    window.__bottom = ()=> {
      const covered=[];
      for(const e of [...controls,...text].filter(inBody)){
        const box=r(e);
        if(box.bottom<=r(bar).top+1||box.top>=innerHeight||box.bottom>innerHeight+1||box.width>innerWidth)continue;
        const x=Math.min(innerWidth-1,Math.max(0,box.left+box.width/2)),y=Math.min(innerHeight-1,box.bottom-1);
        const stack=document.elementsFromPoint(x,y);
        if(stack[0]?.closest(".ok-bar")&&stack.includes(e))covered.push({level:1,key:"tapado",loc:selector(e),what:info(e),at:coords(e),detail:"Al final del recorrido quedan "+round(box.bottom-r(bar).top)+" px bajo la barra."});
      }
      return covered;
    };
  }
  const clients=q("[data-ok-clients]")&&!location.search?all(".ok-client[data-key]").length:null;
  return {issues,buttons,sizes,weights,colors,rows,reference,menu,tabs,clients,cls:x.supported?Number(cls.toFixed(5)):null,first:first&&{...first,who:!!first.who},
    title:info(title||q("h1")), armed:!!window.__bottom, current:document.body.dataset.okCurrent??"standalone", lang:document.documentElement.lang};
}
async function settle(page) {
  await page.waitForFunction(()=> document.readyState!=="loading"&&!!document.body&&
    !document.querySelector(".ok-stage [aria-busy=true],.ok-wait,.ok-block-wait,.ok-stage[aria-busy=true]")&&
    (!document.querySelector(".ok-app-root")||document.querySelector(".ok-app-root")?.childElementCount>0),null,{timeout:6500});
  await page.evaluate(async()=>{
    await document.fonts.ready;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await new Promise(resolve=>{
      let timer;
      const done=()=>{clearTimeout(timer);clearTimeout(limit);obs.disconnect();resolve();};
      const ready=()=>{clearTimeout(timer);timer=setTimeout(done,90);};
      const obs=new MutationObserver(ready),limit=setTimeout(done,1200);
      obs.observe(document.body,{subtree:true,childList:true,characterData:true});ready();
    });
    await document.fonts.ready;
    const shown=[...document.images].filter(e=>{const b=e.getBoundingClientRect();return b.width&&b.height&&b.bottom>0&&b.top<innerHeight;});
    if(shown.length)await Promise.race([Promise.all(shown.map(e=>e.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,2500))]);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
  });
}
async function audit(page,axe){
  if(!axe)return {issues:[],incomplete:[]};
  await page.evaluate(axe);
  return page.evaluate(async()=>{
    const result=await axe.run({exclude:[[".pr-strip"]]},{
      runOnly:["wcag2a","wcag2aa","wcag21a","wcag21aa","wcag22aa","best-practice"],
      resultTypes:["violations","incomplete"]
    });
    const issues=[];
    for(const v of result.violations){
      const node=v.nodes[0], loc=node.target.join(" "), e=document.querySelector(node.target[0]);
      const z=e?.getBoundingClientRect();
      issues.push({level:["critical","serious"].includes(v.impact)?1:2,key:"axe-"+v.id,loc,at:z?[z.x,z.y,z.width,z.height].map(Math.round):null,
        detail:v.help+" × "+v.nodes.length+". "+(node.any[0]?.message??node.all[0]?.message??node.none[0]?.message??"").slice(0,200),
        what:e?.textContent?.trim().replace(/\s+/g," ").slice(0,55),idx:window.__targets.push(e)-1});
    }
    return {issues,incomplete:result.incomplete.map(x=>x.id)};
  });
}
function loadAxe(){
  if(opt["no-axe"])return null;
  const require=createRequire("/opt/browsers/");
  for(const path of [join(here,"axe.min.js"),"/tmp/run-inspect-screens/axe.min.js","/opt/browsers/node_modules/axe-core/axe.min.js"])if(existsSync(path))return read(path);
  try{return read(require.resolve("axe-core/axe.min.js"));}catch{return null;}
}

async function inspectGroup(engine,width) {
  const { chromium,webkit }=createRequire("/opt/browsers/")("playwright-core");
  const proxy=preview?{server:opt.connection}:{server:"http://127.0.0.1:1",bypass:"localhost,127.0.0.1,[::1]"};
  const browser=await ({chromium,webkit})[engine].launch({proxy});
  const phone=width<720, height=phone?844:900, group=engine+"-"+width, axe=loadAxe();
  const data={base,revision:opt.revision,scope,engine,version:browser.version(),width,height,axe:!!axe,rows:[],skipped:[],journeys:[],menus:[],failures:[],completed:[]};
  if(!axe&&!opt["no-axe"]&&!opt["journeys-only"]&&!opt["read-only"])console.warn("No local axe-core copy. Visual checks will still run.");
  const saved=join(directory,file(engine,width));
  if(opt.resume&&existsSync(saved)) {
    const prior=json(saved);
    if(prior.revision!==data.revision||prior.base!==data.base||prior.scope!==scope)throw Error("Cannot resume a different inspection");
    Object.assign(data,prior);
  }
  const flush=()=>write(file(engine,width),JSON.stringify(data));
  mkdirSync(join(directory,group),{recursive:true});
  const started=Date.now();
  const contextFor=async mode=>{
    const context=await browser.newContext({viewport:{width,height},colorScheme:mode,hasTouch:phone,isMobile:phone,
      deviceScaleFactor:phone?2:1,locale:"es-ES",timezoneId:"Europe/Madrid",serviceWorkers:"block"});
    await context.addInitScript(observe);
    context.setDefaultTimeout(7500); context.setDefaultNavigationTimeout(16000);
    return context;
  };
  const roles=list("roles",["admin"]), images=new Set();
  try {
    const scout=await contextFor(modes[0]), p=await scout.newPage();
    await p.goto(base+"/next/?rol=admin");
    const site=await p.evaluate(discover);
    if(!site.role)throw Error("Expected an OikSys demo with a role picker");
    data.company=site.clinic?"clinic":site.workshop?"workshop":"agency";
    if(!opt.roles)roles.splice(0,roles.length,...allRoles[data.company]);
    await scout.close();
    if(roles.some(role=>!allRoles[data.company].includes(role)))throw Error("Unrecognised role for "+data.company);
    async function inspectRole(firstMode,role) {
      let mode=firstMode, measuredWidth=width;
      const task=role+"-"+firstMode;
      if(opt.resume&&data.completed.includes(task))return;
      if(opt.resume)for(const key of ["menus","rows","skipped","failures"])
        data[key]=data[key].filter(r=>r.role!==role||(!opt.sweep&&r.mode!==firstMode));
      const guest=["client","pendiente"].includes(role);
      if(guest&&!["proposal","webs","all","joint"].includes(scope))return;
      const ctx=await contextFor(mode), page=await ctx.newPage(), errors=[];
      page.on("framenavigated",frame=>{if(frame===page.mainFrame())errors.length=0;});
      page.on("pageerror",err=>errors.push("JS "+err.name+" "+clean(err.message.replace(/[\w-]{25,}/g,"…"))));
      page.on("response",response=>{if(response.status()>=500)errors.push(response.status()+" "+new URL(response.url()).pathname);});
      const visited=new Set(),pending=[],observed=[];
      const prefix=()=>group+"/"+role+"-"+mode+"-"+(width===measuredWidth?"":measuredWidth+"-");
      const shot=async name=>{
        const path=prefix()+name+".png";
        await page.screenshot({path:join(directory,path),scale:"css",timeout:8000});
        return path;
      };
      const saveFailure=async(path,detail)=>{
        const screenshot=await shot("failure-"+slug(path)).catch(()=>null);
        data.failures.push({role,mode,path,detail,shot:screenshot});
        console.log("! "+group+" "+role+" "+mode+" "+path+" "+detail);
      };
      const selected=path=>{
        const route=new URL(path,base).pathname;
        if(opt.main&&(route==="/demo/"||/^\/next\/(bandeja|paid-media|aplicaciones|conexiones|herramientas)\//.test(route)))return false;
        return scope==="all"||sections[scope].test(route);
      };
      const queue=path=>{if(!path||visited.has(path)||pending.includes(path))return;pending.push(path);};
      const links=hrefs=>uniq(hrefs.map(local).filter(Boolean));
      async function visit(path,entry=false) {
        visited.add(path);errors.length=0;
        if(entry&&role==="hugo")await page.goto(base+"/__entrar?quien=hugo");
        const answer=await page.goto(base+path+(entry&&role!=="hugo"?"?rol="+role:""),{waitUntil:"load"});
        const status=answer?.status();
        const actual=local(page.url());
        if(!actual)throw Error("Unexpected destination");
        const meta=await page.evaluate(discover);
        if(!guest && entry && meta.role!==(role==="hugo"?"vet":role))throw Error("Wrong role on arrival");
        if(entry&&!guest){
          if(opt.paths)list("paths",[]).map(local).forEach(queue);
          else if(path!=="/next/todo/")queue("/next/todo/");
        }
        if(!opt.paths&&path==="/next/todo/"){
          const found=links([...meta.menu,...meta.all]);
          data.menus.push({role,mode,links:found});
          for(const link of found) if(selected(link)&&(!opt.main||!/[?#]/.test(link)))queue(link);
        }
        if(status>=400){await saveFailure(path,"HTTP "+status);return;}
        if(!guest&&(!opt.paths?!selected(path):!list("paths",[]).includes(path)))return;
        if(meta.old&&scope!=="all"){data.skipped.push({role,mode,path,why:"legacy"});return;}
        if(guest && (meta.role || await page.locator(".ok-menu a,.ok-client,.ok-row").count()))await saveFailure(path,"Cuenta sin acceso con entradas o información del equipo.");
        if(scope==="proposal"&&guest){data.skipped.push({role,mode,path,why:"guest"});return;}
        const timedOut=await settle(page).then(()=>false,()=>true);
        const info=await page.evaluate(discover);
        if(!opt.paths&&!guest&&!path.includes("?")&&!path.includes("#")){
          if(!opt.main)for(const next of links([...info.tabs,...info.secondary]))if(selected(next)&&new URL(next,base).pathname===new URL(path,base).pathname)queue(next);
          if(opt.details!=="none" && (!opt.main || ["home","clients"].includes(info.current))){
            const detail=links(info.details).filter(p=>selected(p)&&/[?#]/.test(p)&&new URL(p,base).pathname===new URL(path,base).pathname);
            for(const link of opt.details==="all"?detail:detail.slice(0,1))queue(link);
          }
        }
        const passes=opt.sweep?[width,...(width===1440&&(opt.plus1024||repeated)?[1024]:[])].flatMap(w=>modes.map(m=>[w,m])):[[width,firstMode]];
        for(const [w,m] of passes){
        const fresh=w===width&&m===firstMode;
        if(!fresh) {
          if(w!==measuredWidth)await page.setViewportSize({width:w,height});
          if(m!==mode)await page.emulateMedia({colorScheme:m});
          await page.evaluate(()=>{window.scrollTo(0,0);for(const n of document.querySelectorAll(".ok-stage,.ok-list-area,.ok-panel"))n.scrollTop=0;});
          await page.waitForTimeout(220);
        }
        mode=m;measuredWidth=w;
        const measured=await page.evaluate(inspectDom,{phone,workshop:site.workshop,mode});
        if(!fresh){
          measured.first=null;measured.cls=null;
          measured.issues=measured.issues.map((v,i)=>({...v,idx:i})).filter(v=>!["primer-dibujo","salto"].includes(v.key));
        }
        const name=(slug(path)||"inicio")+(path.length>100?"-"+visited.size:"");
        const row={role,mode,path,actual,status,recordedAt:new Date().toISOString(),...measured,width:measuredWidth,fresh};
        row.issues.forEach((v,i)=>v.idx??=i);
        const expected={agency:{sin:1},workshop:{admin:3,carpentry:1},clinic:{admin:8,vet:5,hugo:4,assistant:3,reception:8}}[data.company]?.[role];
        if(row.clients!=null&&expected!=null&&row.clients!==expected)
          row.issues.push({level:1,key:"alcance",detail:"Se ven "+row.clients+" fichas. El ejemplo de este puesto parte de "+expected+". Confirmar si han cambiado los datos o los permisos."});
        if(timedOut)row.issues.push({level:1,key:"espera",detail:"La pantalla sigue cargando tras 6,5 s."});
        if(errors.length)row.issues.push({level:1,key:"errores",detail:uniq(errors).join(" · ").slice(0,200)});
        if(!guest && info.explicit && info.role && info.role!==(role==="hugo"?"vet":role))row.issues.push({level:0,key:"puesto",detail:"La sesión muestra un puesto distinto del elegido."});
        if(!guest&&path!=="/next/" && actual==="/next/")row.issues.push({level:1,key:"destino",detail:"El enlace devuelve a Inicio."});
        if(!guest&&await page.locator("body").evaluate(e=>/^(No existe|No tienes acceso|404|Página no encontrada)/im.test(e.innerText)))row.issues.push({level:1,key:"denegado",detail:"El menú lleva a una página que deniega el acceso o no existe."});
        const includeAxe=axe&&(!opt["axe-sample"]||role==="admin"||guest);
        const a11y=await audit(page,includeAxe?axe:null).catch(err=>({issues:[],incomplete:[],error:clean(err.message)}));
        if(a11y.error)data.failures.push({role,mode,path,detail:"axe-core "+a11y.error});
        row.axe=!!includeAxe&&!a11y.error;row.incomplete=a11y.incomplete;row.issues.push(...a11y.issues);
        row.shot=await shot(name);
        if(row.armed){
          const below=await page.evaluate(async()=>{
            window.scrollTo(0,document.documentElement.scrollHeight);
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            return window.__bottom();
          });
          if(below.length){
            const bottomShot=await shot(name+"-end");
            for(const issue of below.slice(0,5))row.issues.push({...issue,shot:bottomShot});
          }
          await page.evaluate(()=>window.scrollTo(0,0));
        }
        for(const issue of row.issues){
          const id=measuredWidth+" "+path+" "+issue.key+" "+issue.loc;
          if(issue.level===3||issue.shot||!issue.at||issue.idx==null||images.has(id)||issue.at[1]+issue.at[3]<height-(phone?57:0)&&issue.at[1]>0)continue;
          images.add(id);
          if(await page.evaluate(async i=>{
            const e=window.__targets[i];if(!e?.isConnected)return false;
            e.scrollIntoView({block:"center",inline:"nearest",behavior:"instant"});
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return true;
          },issue.idx))issue.shot=await shot(name+"-item-"+issue.idx);
        }
        data.rows.push(row);observed.push(row);
        }
        if(mode!==firstMode){mode=firstMode;await page.emulateMedia({colorScheme:mode});}
        if(measuredWidth!==width){measuredWidth=width;await page.setViewportSize({width,height});}
      }
      try {
        const firstPath=!guest&&!opt.paths&&!["proposal","all","joint"].includes(scope)?"/next/todo/":"/next/";
        try{await visit(firstPath,true);}catch(err){await saveFailure(firstPath,clean(err.message));}
        while(pending.length){
          const path=pending.shift();
          try{await visit(path);}catch(err){await saveFailure(path,clean(err.message));}
        }
        data.completed.push(task);
        console.log([group,mode,role,observed.length+" screens",observed.reduce((n,r)=>n+r.issues.length,0)+" signals",Math.round((Date.now()-started)/1000)+"s"].join(" "));
      } finally {await ctx.close();flush();}
    }
    if(!opt["journeys-only"]&&!opt["read-only"])for(const firstMode of opt.sweep?modes.slice(0,1):modes){
      const pending=[...roles];
      await Promise.all(Array.from({length:opt.tabs==="2"?2:1},async()=>{
        for(let role; (role=pending.shift());)await inspectRole(firstMode,role);
      }));
    }
    if((opt.journeys||opt["journeys-only"]||opt["read-only"])&&[390,1440].includes(width))await journeys({contextFor,data,group,flush});
  }finally{flush();await browser.close();}
}

function summarize(){
  const summary=groups.filter(({engine,width})=>existsSync(join(directory,file(engine,width)))).map(({engine,width})=>json(join(directory,file(engine,width))));
  const rows=summary.flatMap(g=>g.rows.map(r=>({...r,engine:g.engine,width:r.width??g.width,height:g.height})));
  const errors=summary.flatMap(g=>g.failures.map(r=>({...r,engine:g.engine,width:r.width??g.width,height:g.height})));
  const journeys=summary.flatMap(g=>g.journeys.map(r=>({...r,engine:g.engine,width:r.width??g.width,height:g.height})));
  const findings=[],map=new Map(), baseline=new Map(),buttons=new Map();
  const earlier=opt.reference?groups.flatMap(({engine,width})=>{
    const f=join(dirname(directory),opt.reference,file(engine,width));
    if(!existsSync(f))return [];
    return json(f).rows.filter(r=>["/next/","/next/clientes/"].includes(r.path)).map(r=>({...r,engine,width:r.width??width}));
  }):[];
  if(opt.reference&&!earlier.length&&!opt.batch)throw Error("No matching reference measurements");
  for(const row of earlier)for(const button of row.buttons) if(button.key)buttons.set(button.key,{name:button.name,path:row.path});
  const part=(row)=>row.title || row.current || row.path;
  const add=(row,issue)=>{
    const screen=issue.part||part(row), id=[screen,issue.key,issue.key==="tamaño"||issue.key==="peso"?issue.detail:issue.loc||""].join("|");
    if(map.has(id)){
      const item=map.get(id); item.count++;
      if(!item.roles.includes(row.role))item.roles.push(row.role);
      if(!item.widths.includes(row.width))item.widths.push(row.width);
      if(issue.level<item.level||issue.level===item.level&&(issue.shot&&!item.hasDetail || issue.key==="salto"&&row.cls>(item.row.cls??0)))Object.assign(item,issue,{hasDetail:!!issue.shot},{row:{role:row.role,mode:row.mode,engine:row.engine,width:row.width,height:row.height,path:row.path,cls:row.cls},shot:issue.shot||row.shot});
      return;
    }
    const {role,mode,engine,width,height,path}=row;
    const result={...issue,screen,count:1,roles:[role],widths:[width],row:{role,mode,engine,width,height,path,cls:row.cls},hasDetail:!!issue.shot,shot:issue.shot||row.shot};
    map.set(id,result);findings.push(result);
  };
  for(const row of [...rows,...earlier].filter(r=>["/next/","/next/clientes/"].includes(r.path)&&r.role==="admin")){
    for(const [key,value] of Object.entries(row.reference))if(value)baseline.set([row.engine,row.width,row.mode,key].join(),value);
  }
  for(const row of rows){
    for(const issue of [...row.issues,...menuChecks(row,summary[0]?.company)]){
      // These sample launchers do not populate the proposal-only role selector.
      if(issue.key==="puesto"&&["/crm/","/tableros/","/anuncios/"].includes(row.path))continue;
      if(issue.key==="errores"&&/^JS SecurityError .*Service Worker is disabled/i.test(issue.detail)&&!issue.detail.includes(" · "))
        add(row,{...issue,level:3,key:"entorno",detail:"El contexto de prueba desactiva Service Worker. Verificar en un navegador sin esa limitación."});
      else add(row,issue);
    }
    const comparable=(earlier.length?earlier:rows).filter(r=>["/next/","/next/clientes/"].includes(r.path)&&r.engine===row.engine&&r.width===row.width&&r.mode===row.mode);
    if(comparable.length){
      for(const [k,name] of [["sizes","tamaños"],["weights","pesos"],["colors","colores"]]){
        const known=new Set(comparable.flatMap(r=>Object.keys(r[k])));
        const extra=Object.keys(row[k]).filter(n=>!known.has(n));
        if(extra.length)add(row,{level:3,key:"otros-"+name,detail:"En Inicio y Clientes no se usan estos "+name+". "+extra.join(", ")+". Revisar su función."});
      }
    }
    for(const [key,value] of Object.entries(row.reference)){
      const target=baseline.get([row.engine,row.width,row.mode,key].join());
      if(value&&target&&JSON.stringify(target)!==JSON.stringify(value))
        add(row,{level:2,key:"posición-"+key,detail:key+" "+value+" frente a "+target+" en Inicio o Clientes. Coordenadas relativas al marco."});
    }
    for(const button of row.buttons){
      const k=button.key || button.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]/g,"");
      const old=buttons.get(k);
      if(old&&old.name!==button.name)add(row,{...button,level:3,key:"verbo",detail:"Se lee «"+button.name+"» y en "+old.path+" «"+old.name+"»."});
      else buttons.set(k,{name:button.name,path:row.path});
    }
  }
  for(const row of errors)add(row,{level:1,key:"medición",detail:row.detail});
  for(const row of journeys.filter(r=>!r.ok))add(row,{level:1,key:row.test,detail:row.detail});
  findings.sort((a,b)=>a.level-b.level||b.count-a.count);
  const cap=Object.create(null),selected=findings.filter(f=>(cap[f.screen]=(cap[f.screen]??0)+1)<=15);
  const dimensions=uniq(rows.map(r=>r.engine+" "+r.width)).length;
  const lines=["# Inspección de "+(summary[0]?.company==="clinic"?"clínica":summary[0]?.company==="workshop"?"taller":"agencia"),"",
    (rows.length?rows.length+" vistas en "+dimensions+" combinaciones de navegador y ancho. ":journeys.length+" comprobaciones interactivas. ")+summary.reduce((n,g)=>n+g.skipped.length,0)+" visitas excluidas. "+errors.length+" errores de medición.",
    "",...(rows.length?[rows.filter(r=>r.axe).length+" vistas con axe-core, "+rows.filter(r=>r.incomplete?.includes("color-contrast")).length+" con contraste pendiente de revisar. "+rows.filter(r=>r.cls!=null).length+" con desplazamiento acumulado del diseño (CLS) medido en Chromium. WebKit no proporciona esa métrica."]:[]),
    "", "Se agrupan observaciones del mismo componente y se muestran hasta 15 por pantalla. Las propuestas marcadas «Revisar» requieren criterio visual. Las coordenadas están en píxeles CSS. La franja Probar queda fuera.", "",
    "## Hallazgos por gravedad",""];
  if(!selected.length)lines.push("Sin avisos en las comprobaciones realizadas.","");
  const recommendations={
    salto:"Reservar el espacio de cada bloque al cargar y evitar insertar filas sobre una acción ya visible.",
    dedo:"Ampliar la zona pulsable hasta 44 × 44 sin solapar los controles cercanos.",
    tapado:"Reservar en el área desplazable el alto de la barra y el margen seguro del teléfono.",
    ancho:"Comprobar el ancho mínimo del contenedor y permitir el salto de línea.",
    corte:"Dar más espacio al texto de la acción o dejarlo pasar a dos líneas.",
    contexto:"Comprobar a ojo si queda fuera el dato que permite actuar antes de acortar el texto.",
    zoom:"Usar 16 px para los campos del teléfono.",
    "primera-fila":"Comprobar también cuánto ocupa la franja de prueba. Acercar la primera acción al título.",
    "menú":"Derivar las entradas de la barra del mismo orden que el menú diario.",
    "pista":"Acortar la indicación visible del campo.",
    "contraste-pista":"Aplicar al placeholder el mismo color secundario de la búsqueda y verificar ambos modos.",
    "filas":"Ajustar la altura mínima y el espaciado a las filas del mismo tipo en Inicio.",
    "cajas":"Separar la información con líneas en vez de añadir un segundo marco."
  };
  const escape=s=>String(s??"").replaceAll("|","\\|").replace(/\s+/g," ").trim();
  for(const [i,f] of selected.entries()){
    const r=f.row;
    lines.push((i+1)+". **"+severity[f.level]+" · "+escape(f.screen)+" · "+f.key+"**. "+escape(f.detail)+" "+(recommendations[f.key]?recommendations[f.key]+" ":"")+(f.what?"«"+escape(f.what)+"» ":"")+(f.loc?"\u0060"+escape(f.loc)+"\u0060 ":"")+(f.at?"["+f.at.join(", ")+"]. ":"")+
      "\u0060"+r.path+"\u0060 · "+r.role+" · "+r.engine+" · "+r.width+" × "+r.height+" · "+language[r.mode]+". "+(f.shot?"[Imagen]("+f.shot+")":"Sin captura")+". "+f.count+(f.count===1?" caso.":" casos."));
  }
  if(journeys.length)lines.push("","## Recorridos","",...journeys.map(r=>"- "+(r.ok?"Pasa":"Revisar")+" · "+r.test+" · "+r.engine+" · "+r.width+" · "+r.detail+(r.shot?" [Imagen]("+r.shot+")":"")));
  const singles=(o,unit="")=>Object.entries(o).filter(([,n])=>n===1).map(([v])=>v+unit);
  if(rows.length)lines.push("","## Cobertura","","Los tamaños y colores con una única aparición se anotan incluso si están en la escala. El título, por ejemplo, puede ser único a propósito.","","| Navegador | Ancho | Modo | Puesto | Ruta | Tamaños | Pesos | CLS | Una aparición |","|---|---|---|---|---|---|---|---|---|",
    ...rows.map(r=>"| "+[r.engine,r.width,language[r.mode],r.role,"["+r.path+"]("+r.shot+")",Object.keys(r.sizes).join(", "),Object.keys(r.weights).join(", "),r.cls??"—",[...singles(r.sizes," px"),...singles(r.colors)].join(", ")||"—"].join(" | ")+" |"));
  write("report.md",lines.join("\n")+"\n");write("results.json",JSON.stringify({findings,journeys,errors},null,2));
  console.log(directory+"/report.md · "+rows.length+" views · "+journeys.length+" journeys · "+errors.length+" measurement errors");
}
if(opt["preview-socket"])previewSocket();
else if(workerData?.relay)startPreviewConnection();
else if(opt.report)summarize();
else if(host&&preview)await inspectPreview();
else if(host)onHost();
else {
  for(const group of groups)await inspectGroup(group.engine,group.width);
  if(!opt.batch)summarize();
}

async function journeys({contextFor,data,group,flush}) {
  const role="admin", mode=modes[0], context=await contextFor(mode), page=await context.newPage();
  const go=async path=>{await page.goto(base+path);await settle(page);};
  const action=()=>page.getByRole("button",{name:/^Hech[oa]/}).first();
  const keys=()=>page.locator(".ok-row").evaluateAll(rows=>rows.map(e=>e.dataset.key));
  const active=()=>page.evaluate(()=>document.activeElement?.closest("[data-key]")?.dataset.key??"");
  const press=key=>page.keyboard.press(key);
  const check=async(test,fn)=>{
    const row={role,mode,test,ok:false};
    try{
      const answer=await fn();row.ok=answer.ok;row.detail=answer.detail;
    } catch(e){row.detail="No se pudo completar. "+clean(e.message);}
    row.path=local(page.url())||"/next/";
    row.shot=group+"/journey-"+slug(test)+".png";
    await page.screenshot({path:join(directory,row.shot),scale:"css"}).catch(()=>row.shot=null);
    console.log(group+" "+test+" "+row.ok+" "+row.detail);
    data.journeys.push(row);flush();
  };
  try{
    await go("/next/?rol=admin");
    if(data.company==="agency"&&data.width===390)await check("imagen-de-pieza",async()=>{
      await go("/next/?rol=studio");
      const address=await page.locator(".ok-row-main[href*='pieces']").first().getAttribute("href");
      if(!local(new URL(address,page.url()).href))throw Error("Non-local piece");
      let release; const wait=new Promise(resolve=>release=resolve);
      await page.route("**/pieces/*.webp",async r=>{await wait;await r.continue();});
      const position=()=>page.locator(".ok-shot figcaption").evaluate(e=>Math.round(e.getBoundingClientRect().top));
      try {
        await page.goto(new URL(address,page.url()).href,{waitUntil:"domcontentloaded"});
        await page.locator(".ok-shot figcaption").waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const before=await position();
        await page.screenshot({path:join(directory,group+"/preview-before.png"),scale:"css"});
        release();
        await settle(page);
        const after=await position();
        return {ok:Math.abs(before-after)<4,detail:"Se retrasó la imagen para medir el pie. Pasa de y="+before+" a y="+after+" px."};
      } finally {release();await page.unroute("**/pieces/*.webp");}
    });
    await go("/next/?rol=admin");
    if(data.company==="agency"&&data.width===390){
      // A slow source joins an already visible list. Hold its *read* only
      // until the first screenshot, then measure the movement of stable rows.
      for(const [name,route,path,anchors] of [
        ["inicio","**/api/sections/plan","/next/",".ok-row[data-key]"],
        ["cliente","**/api/anuncios/v1/clients/*/crm?*","/next/clientes/?cliente=cl_040g2081040g2081040g208104",".ok-block-of[data-block]"]
      ])await check("espera-"+name,async()=>{
        let release,seen=false;
        const wait=new Promise(resolve=>release=resolve);
        await page.route(route,async request=>{seen=true;await wait;await request.continue();});
        const positions=()=>page.locator(anchors).evaluateAll(list=>Object.fromEntries(list.map(e=>[e.dataset.key||e.dataset.block,Math.round(e.getBoundingClientRect().top)])));
        try{
          await page.goto(base+path,{waitUntil:"domcontentloaded"});
          await page.locator(anchors).first().waitFor({timeout:3000});
          await page.evaluate(()=>document.fonts.ready);
          // Allow all other sources and the font to reach the screen.
          await page.waitForTimeout(850);
          let before=await positions();
          for(let index=0;index<4;index++){
            await page.waitForTimeout(180);
            const next=await positions();
            if(JSON.stringify(next)===JSON.stringify(before))break;
            before=next;
          }
          await page.screenshot({path:join(directory,group+"/espera-"+name+"-antes.png"),scale:"css"});
          release();
          await page.waitForTimeout(680);await settle(page);
          const after=await positions();
          const moves=Object.entries(before).filter(([id,y])=>id in after && y>0 && y<787)
            .map(([id,y])=>[id,y,after[id]]).sort((a,b)=>Math.abs(b[2]-b[1])-Math.abs(a[2]-a[1]));
          const [id,from,to]=moves[0]??[];
          const metric=await page.evaluate(()=>window.__inspection.supported?
            window.__inspection.shifts.reduce((a,x)=>a+x[1],0).toFixed(3):null);
          return {ok:seen&&!!id&&Math.abs(to-from)<=4,detail:!seen?"No se pidió esa fuente en esta versión.":!id?"Sin filas para comparar.":
            "Con una lectura retrasada, "+id+" pasa de y="+from+" a y="+to+" px."+(metric?" Suma de desplazamientos "+metric+".":"")};
        } finally {release();await page.unroute(route);}
      });
    }
    await go("/next/");
    await check("buscar",async()=>{
      await press("Control+k");
      await page.locator(".ok-search-input:focus").waitFor();
      await page.keyboard.type(data.company==="clinic"?"Pacientes":data.company==="workshop"?"Obras":"Clientes");
      await page.locator(".ok-search-list [role=option]").first().waitFor();
      await press("ArrowDown");await press("Escape");await page.waitForTimeout(100);
      const closed=await page.locator(".ok-search-panel").isHidden();
      return {ok:closed,detail:closed?"Ctrl K abre la búsqueda, aparecen opciones y Escape las cierra.":"Escape deja las opciones abiertas."};
    });
    await check("encontrar-ayuda",async()=>{
      await go("/next/todo/");
      const help=await page.locator(".ok-menu.is-foot a").filter({hasText:"Ayuda"}).first().getAttribute("href");
      await page.locator(".ok-all-filter input").fill("Ayuda");
      const shown=await page.locator(".ok-all li:visible a").evaluateAll(all=>all.map(a=>a.getAttribute("href")));
      return {ok:shown.includes(help),detail:"Al filtrar Todo por «Ayuda», "+(shown.includes(help)?"aparece":"no aparece")+" el destino "+help+" del menú."};
    });
    await check("teclado",async()=>{
      await go("/next/");
      const before=await keys();
      let tabs=0;
      while(tabs<50 && !await active()){await press("Tab");tabs++;}
      if(!await active())return {ok:false,detail:"Tab no alcanza la primera fila tras 50 pulsaciones."};
      if(before.length>1)await press("ArrowDown");
      const expected=before[Math.min(1,before.length-1)], initial=await active();
      if(preview&&!await page.evaluate(()=>document.activeElement?.matches("a.ok-row-main[href*='abre=']")))
        return {ok:false,detail:"Se detuvo antes de pulsar Intro al no tener el foco un enlace de apertura."};
      await press("Enter");await page.locator(".ok-panel").first().waitFor();
      const opened=await page.evaluate(()=>!!document.activeElement.closest(".ok-panel"));
      await press("Escape");await page.locator(".ok-panel").first().waitFor({state:"hidden",timeout:2200});
      const returned=await active()===expected;
      return {ok:opened&&initial===expected&&returned,detail:"Tab × "+tabs+". Flecha a la fila siguiente "+(initial===expected?"sí":"no")+". Foco al entrar "+(opened?"sí":"no")+" y al volver "+(returned?"sí":"no")+"."};
    });
    if(preview||opt["read-only"])return;
    // The failed writes are simulated by the example server's own per-browser switch.
    for(const [code,expected] of [["403",/permiso/i],["409",/cambiado/i],["503",/guardado|responde/i],["perdido",/no se sabe/i]])await check("guardar-"+code,async()=>{
      await go("/next/?guardar="+code);
      const before=await keys(), button=action(),key=await button.evaluate(e=>e.closest(".ok-row").dataset.key);
      await button.press("Enter");
      const error=page.locator(".ok-row .ok-problem").first();
      await error.waitFor();
      const same=await error.evaluate(e=>e.closest(".ok-row").dataset.key)===key && (code==="409" || (await keys()).indexOf(key)===before.indexOf(key));
      const msg=clean(await error.innerText());
      const rect=await error.locator("button").first().boundingBox({timeout:300}).catch(()=>null);
      return {ok:same&&expected.test(msg),detail:msg+(same?" La fila se conserva.":" Ha cambiado de fila.")+(rect?" Botón de "+Math.round(rect.width)+" × "+Math.round(rect.height)+" px.":"")};
    });
    await check("foco-y-deshacer",async()=>{
      await go("/next/?guardar=ok");
      const before=await keys(), button=action(),key=await button.evaluate(e=>e.closest(".ok-row").dataset.key);
      const next=before[before.indexOf(key)+1]??before[before.indexOf(key)-1]??"";
      await button.press("Enter");await page.locator(".ok-done").waitFor();
      const focused=(await active())===next, gone=!(await keys()).includes(key);
      await page.getByRole("button",{name:"Deshacer"}).press("Enter");
      await page.locator(".ok-done").waitFor({state:"detached"});
      const restored=(await keys()).includes(key),back=await active()===key;
      return {ok:focused&&gone&&restored&&back,detail:"Foco en la fila siguiente "+(focused?"sí":"no")+". Deshacer restaura la fila "+(restored?"sí":"no")+" y el foco "+(back?"sí":"no")+"."};
    });
    await check("sin-permiso",async()=>{
      // A refused read is confined to this context. No grants of a shared account are edited.
      await page.route("**/api/bff/v1/my-clients*",r=>r.fulfill({status:403,json:{error:{code:"forbidden"}}}));
      try{
        await go("/next/clientes/");
        const message=clean(await page.locator(".ok-stage").innerText());
        return {ok:/permiso|acceso|equipo/i.test(message)&&await page.locator(".ok-client").count()===0,detail:"Lectura 403 simulada. "+message};
      }finally{await page.unroute("**/api/bff/v1/my-clients*");}
    });
    await check("cambio-de-cuenta",async()=>{
      await go("/next/clientes/?rol=admin");
      const old=await page.locator(".ok-who-name b").first().textContent();
      const previous=await page.locator(".ok-client b").allTextContents();
      const next=data.company==="agency"?"sin":data.company==="clinic"?"vet":"carpentry";
      await go("/next/?rol="+next);
      await page.goBack();await settle(page);
      const now=await page.evaluate(()=>({name:document.querySelector(".ok-who-name b")?.textContent,
        first:window.__inspection.first,back:window.__inspection.back,admin:!!document.querySelector(".ok-menu a[href='/equipo/']")}));
      const items=await page.locator(".ok-client b").allTextContents();
      const wrong=now.name===old || now.first?.who===old || now.admin || now.first?.admin || now.back.some(x=>x.who===old||x.admin);
      return {ok:!!now.name&&!!now.first&&!wrong&&items.length===(data.company==="clinic"?5:1),detail:"Atrás tras entrar como "+next+". Clientes visibles "+previous.length+" → "+items.length+". "+(wrong?"Quedan datos de Administración.":"Sin rastro del nombre o del menú anterior en los cuadros medidos.")};
    });
    await check("salir-y-volver",async()=>{
      await go("/next/clientes/?rol=admin");
      await page.locator(".ok-who:visible summary").first().click();
      await Promise.all([page.waitForNavigation(),page.locator("[data-ok-logout]:visible").first().click()]);
      await page.goBack();await settle(page);
      const leaked=await page.evaluate(()=>!!document.querySelector(".ok-who-name b,.ok-menu a,.ok-client")||!!window.__inspection.first?.who||window.__inspection.back.some(x=>x.who||x.menu));
      return {ok:!leaked,detail:leaked?"Reaparece contenido de la cuenta al volver.":"Tras Salir y Atrás no se ven el nombre, las entradas ni las filas anteriores."};
    });
  }finally{await context.close();}
}

// The preview runs on this host's private network. Keep the browser in the shared
// container. Only the container can reach this ephemeral connection to the same
// machine and single demo port. TLS, validation and the origin stay in the browser.
async function inspectPreview(){
  const localHost=JSON.parse(run("tailscale",["status","--json"],{encoding:"utf8",stdio:["ignore","pipe","inherit"]})).Self;
  if(url.hostname!==localHost.DNSName.replace(/\.$/,""))throw Error("Expected this machine's private preview");
  const ip=localHost.TailscaleIPs.find(x=>x.includes("."));
  const box="oiksys-interface-screens-20261225", remote="/tmp/run-inspect-screens/"+out;
  run("incus",["exec",box,"--","mkdir","-p",remote]);
  run("incus",["file","push","-q",script,box+remote+"/inspect.mjs"]);
  const connection=new Worker(new URL(import.meta.url),{workerData:{relay:true,origin:base,ip,box,remote}});
  try{
    const [port]=await once(connection,"message");
    if(!Number.isInteger(port))throw Error("Could not attach the demo to the browser");
    args.push("--connection=http://127.0.0.1:"+port);onHost();
  }finally{connection.postMessage("stop");await once(connection,"exit");}
}
// The container has no route to this machine. Attach only this preview, over
// the standard input/output of incus exec. No host listener or network changes.
// The bytes below are TLS records. Neither end sees any application data.
function channels(from,to,onMessage){
  const sockets=new Map(), send=(id,b)=>to.write(id+" "+b+"\n");
  const attach=(id,socket)=>{
    sockets.set(id,socket);
    socket.on("data",b=>send(id,b.toString("base64")));
    socket.on("error",()=>socket.destroy());
    socket.on("close",()=>{if(sockets.delete(id))send(id,"-");});
  };
  createInterface({input:from,crlfDelay:Infinity}).on("line",line=>{
    const [id,data]=line.split(" ");
    if(data==="+"||id==="port")return onMessage(id,data);
    const socket=sockets.get(id);
    if(data==="-"){sockets.delete(id);socket?.destroy();}
    else if(socket)socket.write(Buffer.from(data,"base64"));
  });
  return {send,attach};
}
function startPreviewConnection(){
  const {ip,box,remote}=workerData;
  const processInBox=spawn("incus",["exec",box,"-T","--","node",remote+"/inspect.mjs",base,"--preview-socket"],{stdio:["pipe","pipe","inherit"]});
  const pipe=channels(processInBox.stdout,processInBox.stdin,(id,data)=>{
    if(id==="port")return parentPort.postMessage(Number(data));
    if(/^\d+$/.test(id))pipe.attach(id,createConnection({host:ip,port:Number(url.port)}));
  });
  processInBox.on("exit",()=>process.exit(0));
  parentPort.on("message",()=>processInBox.stdin.end());
}
function previewSocket(){
  let sequence=0;
  const pipe=channels(process.stdin,process.stdout,()=>{});
  const server=createServer((_,response)=>response.writeHead(403).end());
  server.on("connect",(req,socket,head)=>{
    if(req.url!==url.host)return socket.destroy();
    const id=String(++sequence);
    pipe.send(id,"+");pipe.attach(id,socket);
    socket.write("HTTP/1.1 200 Connection established\r\n\r\n");
    if(head.length)pipe.send(id,head.toString("base64"));
  });
  server.listen(0,"127.0.0.1",()=>pipe.send("port",server.address().port));
  process.stdin.on("end",()=>process.exit(0));
}
