import ES from "./_frame/v1/es.js";
import { mountAgentNotices } from "./agent-notices.js";
import { showWelcome } from "./welcome.js";
import {displayDate, dayGroup, displayRelativeDate} from "./display-dates.js";
import { mountFormatApprovals } from "./format-approvals.js";
import { mountWebs } from "./webs.js";
import { metricValue } from "./display-numbers.js";
const PLANE = "https://plane.oiksys.example"/*installation.plane*/; // Written by the build from content/site.json.
import { mountAdsSummary } from "./inicio-anuncios.js";
import { sectionVisible, welcomeVisible, revealActive } from "./chrome.js";
import {renderResults, mountResultsFilters} from "./results.js";
import { mountPlanner } from "./planner.js";
import { entrar } from "./movimiento.js";
// Restore the selection after login without sending it through the identity provider.
try {
  const fragment = sessionStorage.getItem("oiksys:login-fragment");
  sessionStorage.removeItem("oiksys:login-fragment");
  if (!location.hash && /^#(?:home|plan|results|studio|paid|webs|perfil|por-clasificar|tus-incidencias)$/.test(fragment ?? "")) history.replaceState(null, "", location.pathname + location.search + fragment);
} catch {}
const root = document.querySelector("[data-nexo-shell]");
const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
root.querySelector(".ox-mobile-profile")?.addEventListener("click", event => {
  const open = root.querySelector("[data-profile-open]:not([hidden])");
  if (open) { event.preventDefault(); open.click(); }
});
const el = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
// States of Inicio (#614): each block that waits for data goes in an .ox-load with its mould (render-shell.mjs). Its
// data-state says what is seen: loading (the mould), ready, empty or error. Empty and error go inside the card, with no
// box in the box: title, the sentence and its way out; the error, always with «Reintentar».
const loadState = (name, state) => { const n = $(`[data-load="${name}"]`); if (n) n.dataset.state = state; };
function retryButton(action, plainLink = false) {
  const b = el("button", "Reintentar", plainLink ? undefined : "ox-btn is-secondary is-sm"); b.type = "button"; b.addEventListener("click", action); return b;
}
function plain(tag, kind, title, text, action) {
  const box = el(tag, undefined, `ox-${kind} is-plain`);
  if (title) box.append(el("b", title));
  box.append(el("span", text));
  if (action instanceof Node) box.append(action); else if (action) box.append(retryButton(action));
  return box;
}
function planeHome() {
  const slug = session?.workspace?.slug;
  if (!slug) return null;
  const a = el("a", "Abrir Plane", "ox-btn is-secondary is-sm"); a.href = PLANE + "/" + encodeURIComponent(slug) + "/"; return a;
}
let session, matrix, preview = "self";
let webs, adsSummary, planner;
const cache = {}, queries = {}, requests = {};
let generation = 0;
const agentNotices = mountAgentNotices({ section: $("[data-agent-notices]"), list: $("[data-agent-notices-list]"), csrf: () => session?.csrf_token, text: ES.agentNotices });
const csrfHeaders = () => ({ "content-type": "application/json", "x-csrf-token": session.csrf_token });
async function get(path, options = {}) {
  const started = generation;
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(65_000), ...options });
  if (started !== generation) throw new Error("authentication_required");
  if (response.status === 401) { clearPersonal(); throw new Error("authentication_required"); }
  if (!response.ok) {
    const body=await response.json().catch(()=>null),error=new Error(response.status===409&&body?.error?.code==="read_limit"?"read_limit":"request_failed");error.status=response.status;error.code=body?.error?.code;throw error;
  }
  const value = await response.json();
  if (started !== generation) throw new Error("authentication_required");
  return value;
}
function clearPersonal() {
  generation++;noticesSettled=false; agentNotices.clear();
  session=null;
  showWelcome($("[data-welcome]"), null);
  $("[data-welcome-link]").hidden=true;
  webs?.hide();
  planner?.clear();
  adsSummary?.clear();
  root.dispatchEvent(new CustomEvent("nexo:session-ended"));
  for (const key of Object.keys(cache)) delete cache[key];
  root.nexoPanelValue = null;
  $$("[data-personal], [data-panel-content], [data-role-users]").forEach(n => n.replaceChildren());
  $$("[data-load]").forEach(n => { n.dataset.state = "loading"; });
  $$("[data-view]").forEach(n => n.hidden = true);
  $("[data-session-error]").hidden = false;
  $("[data-issues-card]")?.setAttribute("hidden", "");
  $("[data-home-eventos]")?.setAttribute("hidden", "");
  $("[data-plane-connect]")?.setAttribute("hidden", "");
  $("[data-user-name]").textContent = "Sesión cerrada";
  $("[data-role-label]").textContent="";
  $$("[data-section]").forEach(node=>node.hidden=true);
  $$("[data-projects]").forEach(n => n.replaceChildren());
  $("[data-view-as-control]").hidden = true;
}
function currentRole() { return preview === "self" ? session.user.role : preview; }
function visible(section) { return sectionVisible(matrix, session?.user, currentRole(), section); }
function planeLink(value) {
  const workspace=session?.workspace?.slug;
  if (!workspace || typeof value !== "string" || !value.startsWith("/" + encodeURIComponent(workspace) + "/") || value.includes("\\")) return null;
  const url = new URL(value, PLANE);
  return url.origin === PLANE && url.pathname.startsWith("/" + encodeURIComponent(workspace) + "/") ? url.href : null;
}
const lists = { studio: { pending: "pending", grapheus: "to_review", performance: "performance" }, paid: { ready: "ready_to_publish", stats: "stats", alerts: "alerts", offer_alerts: "offer_alerts" } };
const phases = {briefing:"Briefing",needs_information:"Falta información",ready_for_design:"Lista para diseñar",producing:"En producción",needs_attention:"Necesita atención"};
const verdicts = {bien:"Bien",vigilar:"Vigilar",mal:"Mal",sin_datos:"Sin datos"};
function nativeMetrics(value, metrics) {
  const list=el("dl",undefined,"shell-native-values");
  for(const [key,label] of [["spend","Inversión"],["impressions","Impresiones"],["ctr","CTR"],["leads","Leads"],["cpl","CPL"]]) {
    if(Object.hasOwn(metrics,key))list.append(el("dt",label),el("dd",metricValue(key,metrics[key],value.currency)));
  }
  const wrapper=el("div");
  if(value.period)wrapper.append(el("p",`${displayDate(value.period.from)} a ${displayDate(value.period.to)}`,"shell-small"));
  if(value.currency)wrapper.append(el("small",value.currency));
  wrapper.append(list);return wrapper;
}
function block(key, value) {
  const article=$(`[data-panel-block="${key}"]`), content=article?.querySelector("[data-panel-content]");
  if(!content)return;
  content.replaceChildren();article.hidden=false;
  // Hoy keeps the personal block of #1030; the departments use the lists of #1066.
  const items=Array.isArray(value)?value:value?.items,home=key==="today";
  const state=s=>{article.dataset.state=s;const cell=article.querySelector(":scope > .ox-load");if(cell)cell.dataset.state=s;};
  if(value?.error || value?.state === "unavailable" || !Array.isArray(items)) {state("error");content.append(home?plain("div","error","No se ha podido cargar","Este bloque no está disponible ahora.",()=>{state("loading");loadToday();}):el("p","Este bloque no está disponible ahora.","ox-error"));return;}
  state(items.length?"ready":"empty");
  const list=el("ul",undefined,"shell-items"), candidates=[];
  for(const item of items) {
    const row=el("li"),work=item.work_item,href=planeLink(item.href??work?.href),name=work?.name??item.ad?.name??item.creative?.name??item.project?.name??item.name??"Sin título";
    const link=el(href?"a":"span",name);if(href)link.href=href;row.append(link);
    if(item.project?.identifier||item.client?.name)row.append(el("small",item.project?.identifier??item.client.name));
    if(item.due_date??item.date){const date=item.due_date??item.date,time=el("time",displayDate(date));time.dateTime=date;row.append(time);}
    if(item.phase)row.append(el("small",phases[item.phase]??"Trabajo abierto"));
    if(item.kind)row.append(el("small",item.kind==="video"?"Vídeo":"Diseño"));
    if(item.what)row.append(el("small",{proposal:"Propuesta",final_package:"Paquete final",format:"Formato"}[item.what]??"Revisión"));
    if(item.assignees?.length)row.append(el("small",item.assignees.map(person=>person.display_name).join(", ")));
    if(item.reviewers?.length)row.append(el("small","Revisan: "+item.reviewers.map(person=>person.display_name).join(", ")));
    if(item.metrics)row.append(nativeMetrics(item,item.metrics));
    if(key==="stats")row.append(nativeMetrics(item,item));
    const verdict=typeof item.verdict==="string"?item.verdict:item.verdict?.state;
    if(verdict){const tag=el("small",verdicts[verdict]??"Sin datos","shell-verdict");tag.dataset.v=Object.hasOwn(verdicts,verdict)?verdict:"sin_datos";row.append(tag);}
    if(item.value!==undefined)row.append(el("small",String(item.value??"Sin lectura")));
    if(item.formats?.length)row.append(el("small",item.formats.join(" · ")));
    if(key==="offer_alerts") {
      row.append(el("strong",{vencida:"Oferta vencida",sin_fecha:"Sin fecha de validez"}[item.state]??"Validez no disponible"));
      if(item.valid_until) {
        const date=el("time",`Válida hasta ${displayDate(item.valid_until)}`);date.dateTime=item.valid_until;row.append(date);
      }
      row.append(el("small",Number.isInteger(item.active_ads)&&item.active_ads>=0
        ? `${item.active_ads} ${item.active_ads===1?"anuncio activo":"anuncios activos"}` : "Anuncios activos: sin lectura"));
      for(const ad of item.ads??[]) {
        const href=planeLink(ad.href),link=el(href?"a":"span",ad.name??"Anuncio");
        if(href)link.href=href;row.append(link);
      }
    }
    const delivery=planeLink(item.delivery?.href);
    if(delivery){const a=el("a","Ver entrega en Plane ↗");a.href=delivery;row.append(a);}
    candidates.push({item,row,name});list.append(row);
  }
  content.append(items.length?list:home?plain("div","empty","Nada para hoy","Las piezas que te asignen en Plane aparecen aquí.",planeHome()):el("p","No hay piezas en este bloque con los filtros elegidos.","ox-empty"));
  if(key==="grapheus") {
    const started=generation;
    mountFormatApprovals({content,candidates,session,isCurrent:()=>started===generation,
      send:body=>get("/api/sections/studio/format-approvals",{method:"POST",headers:csrfHeaders(),body:JSON.stringify(body)})});
  }
}
function profileBlock(value) {
  if(Array.isArray(value))return {items:value,total:null,error:null};
  return value?.items?value:{items:[],total:null,error:{code:"unavailable"}};
}
function emitPanel() {
  const value={today:cache.today,pending:profileBlock(cache.studio?.pending),review:profileBlock(cache.studio?.to_review),grapheus:profileBlock(cache.studio?.to_review),ready:profileBlock(cache.paid?.ready_to_publish),alerts:profileBlock(cache.paid?.alerts)};
  root.nexoPanelValue=value;root.dispatchEvent(new CustomEvent("nexo:panel",{detail:value}));
}
function emptyMessage(container,text){
  const box=el("p",text,"ox-empty shell-empty");
  container.replaceChildren(box);
}
// Notices of Inicio: the counters of /api/sections/notices (nexo-avisos.v1). The BFF removes those of departments the
// role does not see; «Ver como» hides them here too. Nothing is estimated or filled in.
const noun=(n,one,many)=>n===1?one:many;
const NOTICES=[["inbox","home","conversación por clasificar","conversaciones por clasificar","En Plane, Recepción","plane","#por-clasificar",false],
  ["to_review","studio","pieza en revisión","piezas en revisión","En Estudio","plane","#studio",false],
  ["alerts","paid","alerta de Jev","alertas de Jev","En Paid Media","analysis","#paid",true],
  ["offer_alerts","paid","oferta con anuncios activos","ofertas con anuncios activos","En Paid Media","analysis","#paid",true],
  ["ready_to_publish","paid","pieza lista para publicar","piezas listas para publicar","En Paid Media","analysis","#paid",false]];
let noticesSettled=false;
function homeNotices() {
  const section=$("[data-home-notices]"),list=$("[data-notice-list]");if(!section||!session||!noticesSettled)return;
  section.removeAttribute("aria-busy");
  const value=cache.notices,tiles=[];
  for(const [key,view,one,many,where,icon,href,hot] of NOTICES){
    const c=value?.[key];
    if(!visible(view)||!Number.isInteger(c?.count)||c.count<1)continue;
    tiles.push([String(c.count)+(c.more?"+":""),noun(c.count,one,many),where,icon,href,hot]);
  }
  const departments=tiles.length,issues=cache.issues,open=issues&&!issues.admin?issues.items.filter(i=>i.state==="open").length:0;
  if(open)tiles.push([String(open)+(issues.more?"+":""),noun(open,"incidencia abierta","incidencias abiertas"),"En Incidencias","issues","#tus-incidencias",false]);
  list.replaceChildren(...tiles.map(([n,what,where,icon,href,hot])=>{
    const li=el("li"),a=el("a",undefined,"nx-notice"+(hot?" is-hot":""));a.href=href;
    const img=el("img");img.src=new URL(`brand/apps/${icon}.svg`,base).href;img.alt="";img.width=18;img.height=18;
    const place=el("span",undefined,"nx-notice-where");place.append(img,where);
    a.append(el("span",n,"nx-notice-num"),el("span",what,"nx-notice-what"),place);li.append(a);return li;
  }));
  if(!tiles.length)list.replaceChildren(value?plain("li","empty","Sin avisos","No hay nada pendiente en tus departamentos."):plain("li","error","No se ha podido cargar","Los avisos no están disponibles ahora.",()=>{loadState("avisos","loading");loadNotices();}));
  loadState("avisos",tiles.length?"ready":value?"empty":"error");
  const today=cache.today,pieces=Number.isInteger(today?.total)?today.total:Array.isArray(today?.items)?today.items.length:null;
  const parts=[pieces===null?null:pieces===0?"Nada asignado para hoy":`${pieces} ${pieces===1?"pieza":"piezas"} para hoy`,departments?`${departments} ${departments===1?"aviso":"avisos"} en tus departamentos`:null].filter(Boolean);
  $("[data-home-summary]").textContent=parts.length?parts.join(" y ")+".":"";
  if(parts.length){const fresh=$("[data-home-fresh]");fresh.classList.remove("is-waiting");fresh.lastElementChild.textContent="Actualizado a las "+new Intl.DateTimeFormat("es",{hour:"2-digit",minute:"2-digit"}).format(new Date());}
}
async function loadNotices() {
  try {const value=await get("/api/sections/notices");if(value?.schema_version!=="nexo-avisos.v1")throw new Error("request_failed");cache.notices=value;}
  catch(e){if(e.message==="authentication_required")return;cache.notices=null;}
  noticesSettled=true;homeNotices();
}
// Notices of Eventos (#672): only if the session offers them (OIKSYS_BFF_EVENTOS=1). The BFF already filters them by
// the clients this person may read, checked when asking for them. With no notices, in «Ver como» or if it does not
// answer, the block does not appear.
const EVENTO_APP={crm:"CRM",anuncios:"Anuncios"};
function homeEventos(){
  const card=$("[data-home-eventos]"),list=$("[data-eventos-list]");if(!card||!list)return;
  const value=cache.eventos,avisos=value?.schema_version==="oiksys.bff.avisos.v1"&&Array.isArray(value.avisos)?value.avisos.filter(a=>EVENTO_APP[a?.app]&&/^\/[a-z]/.test(a.enlace??"")):[];
  const now=new Date();
  list.replaceChildren(...avisos.map(aviso=>{
    const li=el("li"),a=el("a",undefined,"nx-notif");a.href=aviso.enlace;
    const icon=el("span",undefined,"nx-notif-avatar");icon.setAttribute("aria-hidden","true");
    const img=el("img");img.src=new URL(`brand/apps/${aviso.app}.svg`,base).href;img.alt="";img.width=18;img.height=18;icon.append(img);
    const text=el("span",undefined,"nx-notif-text");
    text.append(el("b",String(aviso.cliente?.nombre??"")),` · ${aviso.titulo}`);
    if(Number.isInteger(aviso.cuantos)&&aviso.cuantos>1)text.append(` (${aviso.cuantos})`);
    if(aviso.app==="anuncios"&&aviso.detalle?.con_encargo===false)text.append(", sin pieza vinculada");
    const meta=el("small",`En ${EVENTO_APP[aviso.app]}`),absolute=displayDate(aviso.ultimo_en);
    if(absolute){const when=el("time",displayRelativeDate(aviso.ultimo_en,{now}));when.dateTime=aviso.ultimo_en;when.title=absolute;when.setAttribute("aria-label",absolute);meta.append(" · ",when);}
    text.append(meta);a.append(icon,text);li.append(a);return li;
  }));
  card.hidden=!avisos.length||preview!=="self";
}
async function loadEventos() {
  if(!session?.capabilities?.eventos_avisos){cache.eventos=null;return homeEventos();}
  try {cache.eventos=await get("/api/inicio/avisos");}
  catch(e){if(e.message==="authentication_required")return;cache.eventos=null;}
  homeEventos();
}
// Incidencias: the app /issues/ of this same site, read by the browser with the person's session of Issues and their
// read permissions (each issue, only if it was shared with them). Without that session, or if it does not answer,
// nothing is painted: Nexo's BFF takes no part.
const ISSUE_STATES={open:"Abierta",closed:"Cerrada",unavailable:"No disponible"},REPO=/^[\w.-]+\/[\w.-]+$/;
async function issuesGet(path) {
  const response=await fetch(path,{credentials:"same-origin",cache:"no-store",signal:AbortSignal.timeout(20_000)});
  if(!response.ok||!/^application\/json\b/.test(response.headers.get("content-type")??""))throw new Error("unavailable");
  return response.json();
}
async function loadIssues() {
  const started=generation;let value=null;
  try {
    const me=await issuesGet("/api/issues/me");
    if(typeof me?.admin!=="boolean"||!Array.isArray(me.grants)||!Array.isArray(me.createRepos))throw new Error("unavailable");
    const page=me.grants.length?await issuesGet("/api/issues/issues"):{items:[],total:0,nextOffset:null};
    if(!Array.isArray(page?.items)||!Number.isInteger(page.total))throw new Error("unavailable");
    value={admin:me.admin,canCreate:me.admin||me.createRepos.length>0,items:page.items,more:page.nextOffset!=null};
  } catch { value=null; }
  if(started!==generation)return;
  cache.issues=value;issuesCard();homeNotices();
}
function issuesCard() {
  const card=$("[data-issues-card]"),value=cache.issues;if(!card)return;
  card.hidden=!value;if(!value)return;
  const open=value.items.filter(i=>i.state==="open"),list=$("[data-issues-list]");
  $("[data-issues-count]").textContent=open.length?`${open.length}${value.more?"+":""} ${open.length===1?"abierta":"abiertas"}`:"";
  $("[data-issues-create]").hidden=!value.canCreate;
  if(!value.items.length){list.replaceChildren(value.admin?plain("li","empty","Sin incidencias aquí","Administras Incidencias: allí revisas y compartes cada issue."):plain("li","empty","Sin incidencias compartidas","Todavía no te han compartido ninguna. Las que crees aparecen aquí cuando te las habiliten."));return;}
  list.replaceChildren(...[...open,...value.items.filter(i=>i.state!=="open")].slice(0,5).map(item=>{
    const link=REPO.test(item.repo??"")&&Number.isInteger(item.number)&&item.number>0,li=el("li"),row=el(link?"a":"div",undefined,"nx-issue");
    if(link)row.href=`/incidencias/#ver=${item.repo}/${item.number}`;
    const text=el("span",undefined,"nx-issue-text");text.append(el("small",`${String(item.repo??"").split("/")[1]??""} #${item.number}`),el("b",item.title??"Issue"));
    row.append(text,el("span",ISSUE_STATES[item.state]??ISSUE_STATES.unavailable,"nx-issue-state"+(item.state==="open"?" is-open":"")));li.append(row);return li;
  }));
}
// Notifications of Plane (nexo-notificaciones.v1): read-only; they are marked as read in Plane.
const CHANGES={mention:"te ha mencionado en",state:"ha cambiado el estado de",priority:"ha cambiado la prioridad de",
  assignees:"ha cambiado los asignados de",comment:"ha comentado en",dates:"ha cambiado las fechas de",created:"ha creado",
  name:"ha cambiado el título de",description:"ha editado la descripción de",labels:"ha cambiado las etiquetas de",
  parent:"ha cambiado la pieza madre de",cycle:"ha cambiado el ciclo de",module:"ha cambiado el módulo de",
  attachment:"ha cambiado los adjuntos de",link:"ha cambiado los enlaces de",estimate:"ha cambiado la estimación de",other:"ha actualizado"};
const PRIORITY={urgent:"urgente",high:"alta",medium:"media",low:"baja",none:"ninguna"};
const NOTIF_TYPES={mention:"Mención",state:"Estado",priority:"Prioridad",comment:"Comentario"};
function notifications(value) {
  const card=$("[data-notifs]");if(!card)return;
  const list=$("[data-notif-list]",card),count=$("[data-notif-count]",card),all=$("[data-notif-all]",card);
  card.removeAttribute("aria-busy");
  if(value?.schema_version!=="nexo-notificaciones.v1"||!Array.isArray(value.items)){list.replaceChildren(plain("li","error","No se ha podido cargar","Las notificaciones no están disponibles ahora.",()=>{loadState("notificaciones","loading");loadNotifications();}));count.textContent="";loadState("notificaciones","error");return;}
  const unread=(value.unread?.total??0)+(value.unread?.mentions??0);
  count.textContent=unread?`${unread} sin leer`:"Al día";
  const href=planeLink(value.href);if(href){all.href=href;all.hidden=false;}
  if(!value.items.length){list.replaceChildren(plain("li","empty",null,"Nada nuevo. Lo que pase en tus piezas aparecerá aquí."));loadState("notificaciones","empty");return;}
  loadState("notificaciones","ready");
  const groups=new Map(),now=new Date();
  list.replaceChildren();
  for(const item of value.items){
    const group=dayGroup(item.created_at,{now});
    if(!groups.has(group)){
      const section=el("li",undefined,"nx-notif-group"),entries=el("ul",undefined,"nx-notif-entries");
      entries.setAttribute("role","list");
      section.append(el("h3",group),entries);list.append(section);groups.set(group,entries);
    }
    const li=el("li"),href=planeLink(item.work_item?.href),row=el(href?"a":"div",undefined,"nx-notif"+(item.read?"":" is-unread"));if(href)row.href=href;
    const avatar=el("span",[...(item.actor?.display_name?.trim()||"Plane")][0].toUpperCase(),"nx-notif-avatar");avatar.setAttribute("aria-hidden","true");
    const text=el("span",undefined,"nx-notif-text");
    if(item.actor?.display_name)text.append(el("b",item.actor.display_name)," ");
    text.append(CHANGES[item.kind]??CHANGES.other," ",el("b",`${item.work_item?.key??""} ${item.work_item?.name??""}`.trim()));
    if(item.kind==="state"&&item.value)text.append(` a «${item.value}»`);
    if(item.kind==="priority"&&PRIORITY[item.value])text.append(` a ${PRIORITY[item.value]}`);
    const meta=el("small");meta.append(item.project?.name??item.project?.identifier??"Plane"," · ",NOTIF_TYPES[item.kind]??"Actividad");
    const absolute=displayDate(item.created_at);
    if(absolute){const when=el("time",displayRelativeDate(item.created_at,{now}));when.dateTime=item.created_at;when.title=absolute;when.setAttribute("aria-label",absolute);meta.append(" · ",when);}
    text.append(meta);
    const dot=el("span",undefined,"nx-unread-dot");if(item.read)dot.hidden=true;else dot.append(el("span","Sin leer","nx-sr"));
    row.append(avatar,text,dot);li.append(row);groups.get(group).append(li);
  }
}
async function loadNotifications() {
  try {cache.notifications=await get("/api/sections/notifications");notifications(cache.notifications);}
  catch(e){if(e.message==="authentication_required")return;cache.notifications=null;if(e.status===403){$("[data-notifs]")?.setAttribute("hidden","");return;}notifications(null);}
}
const PLAN_NAMES={hoy:"Tus piezas",jev:"Jev",ofertas:"Ofertas",recepcion:"Recepción"};
function dailyPlan(value) {
  const card=$("[data-daily-plan]");if(!card)return;
  card.removeAttribute("aria-busy");
  const status=$("[data-plan-status]"),msg=$("[data-plan-msg]"),list=$("[data-plan-list]"),more=$("[data-plan-more]");
  status.className="shell-small nx-plan-status";msg.replaceChildren();
  if(value?.schema_version!=="nexo-plan.v1"||!Array.isArray(value.items)||value.state==="unavailable") {
    // With actions in view (an «Actualizar» that fails), they stay: the error goes in the status line.
    if(list.children.length){status.classList.add("ox-error","is-line");status.replaceChildren(el("span","No se ha podido actualizar: ves lo último que llegó."),retryButton(loadPlan,true));return;}
    status.textContent="";more.textContent="";
    msg.append(plain("div","error","No se ha podido cargar","Tus próximas acciones no están disponibles ahora. Puedes seguir trabajando en Plane.",loadPlan));loadState("plan","error");return;
  }
  list.replaceChildren();more.textContent="";
  const allowed=area=>!["jev","ofertas"].includes(area)||visible("paid");
  const areas={hoy:"hoy","hoy-jev":"jev",paid:"ofertas",recepcion:"recepcion"};
  const missing=Object.entries(value.sources??{}).filter(([area,part])=>allowed(area)&&part.state==="unavailable").map(([area])=>PLAN_NAMES[area]??area);
  const partial=Object.entries(value.sources??{}).some(([area,part])=>allowed(area)&&part.state==="partial");
  const rows=value.items.filter(item=>allowed(areas[item.source?.section])).slice(0,7);
  status.textContent=missing.length?`${missing.join(", ")} no disponible. Estas son las acciones de las demás fuentes.`:
    partial?"Estas son las acciones disponibles. Hay señales que no se han podido incluir.":
    rows.length?"Por orden de prioridad. Abre cada acción para trabajar en Plane.":"";
  if(!status.textContent)msg.append(plain("div","empty","Todo al día","No hay acciones pendientes en las fuentes consultadas.",planeHome()));
  loadState("plan",rows.length?"ready":status.textContent?"ready":"empty");
  const now=new Date();
  for(const [index,item] of rows.entries()) {
    const row=el("li",undefined,"nx-plan-item"+(item.urgent?" is-urgent":"")),body=el("div",undefined,"nx-plan-body"),href=planeLink(item.href),title=el(href?"a":"span",item.title??"Revisa en Plane","nx-plan-title");
    if(href)title.href=href;
    const step=el("span",index+1,"nx-plan-step");step.setAttribute("aria-hidden","true");
    body.append(title,el("p",item.reason??"Consulta la fuente en Plane.","nx-plan-reason"));
    const area=areas[item.source?.section],meta=el("div",undefined,"nx-plan-meta");
    if(item.urgent)meta.append(el("span","Urgente","nx-plan-urgent"));
    meta.append(el("span",PLAN_NAMES[area]??"Plane"),el("span",item.scope==="shared"?"Del proyecto":"Asignado a ti"));
    const absolute=displayDate(item.date);
    if(absolute){const stamp=el("time",displayRelativeDate(item.date,{now}));stamp.dateTime=item.date;stamp.title=absolute;stamp.setAttribute("aria-label",absolute);meta.append(stamp);}
    body.append(meta);row.append(step,body);
    if(href){const arrow=el("span","↗","nx-plan-go");arrow.setAttribute("aria-hidden","true");row.append(arrow);}
    list.append(row);
  }
  if(value.more)more.textContent="Hay más acciones o señales en las fuentes. Abre Plane para continuar.";
}
async function loadPlan() {
  $("[data-daily-plan]")?.setAttribute("aria-busy","true");
  try {cache.plan=await get("/api/sections/plan");dailyPlan(cache.plan);}
  catch(e){if(e.message==="authentication_required")return;cache.plan=null;dailyPlan(null);}
}
$("[data-plan-refresh]")?.addEventListener("click",loadPlan);
const base=new URL("./",import.meta.url);
async function loadSection(section, query = "") {
  const id=(requests[section]??0)+1;requests[section]=id;
  const errorRoot = section === "results" ? $("[data-results-content]") : $(`[data-view="${section}"]`);
  errorRoot.querySelector(".shell-load-error")?.remove();
  if(section==="results")emptyMessage(errorRoot,"Cargando informe…");
  if(section!=="results") {
    for(const card of errorRoot.querySelectorAll("[data-panel-block]")){card.dataset.state="loading";card.querySelector("[data-panel-content]").replaceChildren(el("p","Cargando…","shell-small"));}
    if(section!=="studio"||cache.studio?.schema_version!=="nexo-estudio.v2"){
      errorRoot.querySelector("[data-personal]")?.replaceChildren();
    }
  }
  for(const next of errorRoot.querySelectorAll("[data-next-list]")){next.hidden=true;next.disabled=true;}
  try {
    let value,weekly=false;
    try {value=await get(`/api/sections/${section}${query ? "?"+query : ""}`);}
    catch(error){
      if(section!=="results"||error.message!=="read_limit")throw error;
      const reduced=new URLSearchParams(query);reduced.set("granularity","week");
      value=await get("/api/sections/results?"+reduced);query=reduced.toString();weekly=true;
    }
    if(requests[section]!==id)return;
    if(section==="studio"&&!["nexo-estudio.v1","nexo-estudio.v2"].includes(value.schema_version))throw new Error("request_failed");
    cache[section] = value;queries[section]=query;
    if(lists[section]) {
      for(const [key,field] of Object.entries(lists[section]))block(key,value[field]);
      emitPanel();
    }
    if (section === "results") {renderResults(errorRoot,value,query);if(weekly)$("[data-results-content]").prepend(el("p","Mostramos la serie semanal para ajustar el tamaño del informe.","shell-small"));}
    for(const next of errorRoot.querySelectorAll("[data-next-list]")){next.hidden=!value.next_cursor?.[lists[section][next.dataset.nextList]];next.disabled=false;}
  } catch (e) {
    if (e.message === "authentication_required" || requests[section]!==id) return;
    const note = el("div", undefined, "ox-error shell-load-error"); note.setAttribute("role","alert");
    for(const card of errorRoot.querySelectorAll("[data-panel-block]")){card.dataset.state="error";card.querySelector("[data-panel-content]").replaceChildren(el("p",e.status===403?"Sin acceso a estos datos.":"No hemos podido cargar este bloque.","ox-error"));}
    note.append(el("p",e.status===403?"Plane no te permite consultar esta sección. Pide acceso al responsable de tu proyecto.":e.message==="read_limit"?"El informe es demasiado grande incluso por semanas. Acota el rango de fechas y vuelve a comparar.":"No hemos podido cargar esta sección. Puedes volver a intentarlo."));
    const retry = el("button","Volver a intentar","ox-btn is-secondary is-sm"); retry.type="button"; retry.addEventListener("click",()=>loadSection(section,query)); note.append(retry); errorRoot.append(note);
  }
}
async function adminRoles(again=false) {
  const rootList=$("[data-role-users]");
  if(!again){loadState("roles","loading");rootList.replaceChildren(el("p","Cargando las propuestas…","nx-sr"));$("[data-role-status]").textContent="";}
  try {
    const value=await get("/api/admin/roles");
    rootList.replaceChildren();
    if(!value.users?.length){rootList.append(plain("div","empty","Nadie por confirmar","Cuando alguien entre por primera vez, aparece aquí para confirmar su rol."));loadState("roles","empty");return;}
    for (const user of value.users) {
      const row=el("div",undefined,"shell-role-row"); row.append(el("strong",user.display_name || user.id));
      if (user.proposal?.proposed_role) row.append(el("small",`Propuesta: ${matrix.roles.find(r=>r.id===user.proposal.proposed_role)?.label ?? "Sin rol"} · ${user.proposal.proposed_department ?? "Sin departamento"}`));
      const select=el("select"); select.setAttribute("aria-label",`Rol de ${user.display_name || user.id}`);
      select.append(new Option("Sin confirmar","")); for (const role of matrix.roles) select.append(new Option(role.label,role.id)); select.value=user.role ?? "";
      select.disabled=user.is_guest || (user.is_owner && !session.user.is_owner);
      const save=el("button",user.is_guest ? "Cliente automático" : "Confirmar","ox-btn is-secondary is-sm"); save.type="button"; save.disabled=select.disabled;
      save.addEventListener("click",async()=>{save.disabled=true; try { await get("/api/admin/roles",{method:"PUT",headers:csrfHeaders(),body:JSON.stringify({user_id:user.id,role:select.value})}); $("[data-role-status]").textContent="Rol confirmado y registrado."; await adminRoles(true); } catch { $("[data-role-status]").textContent="No se pudo confirmar el rol."; save.disabled=false; }});
      row.append(select,save); rootList.append(row);
    }
    loadState("roles","ready");
  } catch(e) { if(e.message==="authentication_required")return; rootList.replaceChildren(plain("div","error","No se ha podido cargar","No se pudieron cargar las propuestas.",()=>adminRoles())); loadState("roles","error"); }
}
const channels={email:"Correo",whatsapp:"WhatsApp"};
function inboxTime(iso){return displayDate(iso);}
async function loadInbox(cursor) {
  const article=$('[data-panel-block="inbox"]'),content=article.querySelector("[data-panel-content]"),next=$("[data-inbox-next]");
  const state=s=>{article.dataset.state=s;loadState("recepcion",s);};
  // «Más antiguos» leaves the list in view while the next page arrives; the first load shows the mould.
  const paging=Boolean(cursor)&&article.dataset.state==="ready";
  article.querySelector(".shell-inbox-error")?.remove();
  if(paging){next.disabled=true;article.setAttribute("aria-busy","true");}
  else {next.hidden=true;state("loading");content.replaceChildren(el("p","Cargando…","shell-small"));}
  try {
    const value=await get("/api/sections/inbox"+(cursor?"?"+new URLSearchParams({cursor_items:cursor}):""));
    if(value?.schema_version!=="nexo-recepcion.v1"||!Array.isArray(value.items))throw new Error("request_failed");
    cache.inbox=value;content.replaceChildren();next.hidden=true;
    $("[data-inbox-total]").textContent=Number.isInteger(value.total)?String(value.total):"";
    state(value.items.length?"ready":"empty");
    if(!value.items.length){content.append(plain("div","empty","Nada por clasificar","Todo lo que ha entrado ya tiene sitio."));return;}
    const list=el("ul",undefined,"shell-items shell-inbox");
    for(const item of value.items){
      const row=el("li"),head=el("div",undefined,"shell-inbox-head"),href=planeLink(item.href);
      head.append(el("span",channels[item.channel]??"Recepción","shell-channel"));
      const time=el("time",inboxTime(item.last_message_at??item.received_at));time.dateTime=item.last_message_at??item.received_at??"";head.append(time);
      row.append(head,el("strong",item.title||"Sin asunto"));
      if(item.summary)row.append(el("p",item.summary,"shell-summary"));
      const meta=[item.sender,item.forwarded?"Reenviado por el equipo":null].filter(Boolean).join(" · ");
      if(meta)row.append(el("small",meta));
      row.append(el("small",item.unassigned?"Sin cliente":`En la bandeja de ${item.project?.name||item.project?.identifier||"su proyecto"}`,item.unassigned?"shell-unassigned":undefined));
      if(href){const link=el("a","Llevar a proyecto en Plane ↗");link.href=href;row.append(link);}
      list.append(row);
    }
    content.append(list);
    if(value.next_cursor?.items){next.hidden=false;next.onclick=()=>loadInbox(value.next_cursor.items);}
  } catch(e) {
    if(e.message==="authentication_required")return;
    if(e.status===403){article.hidden=true;return;}
    // One more page that fails does not remove the one that is seen: the error goes in the place of the button.
    if(paging){const line=el("p",undefined,"ox-error is-line shell-inbox-error");line.setAttribute("role","status");line.append(el("span","No se han podido traer los más antiguos."),retryButton(()=>loadInbox(cursor),true));next.hidden=true;next.after(line);return;}
    state("error");content.replaceChildren(plain("div","error","No se ha podido cargar","Este bloque no está disponible ahora.",()=>loadInbox(cursor)));
  } finally { if(paging){next.disabled=false;article.removeAttribute("aria-busy");} }
}
async function loadToday() {
  try {const value=await get("/api/sections/today");cache.today=value.today;block("today",value.today);emitPanel();homeNotices();}
  catch(e){if(e.message!=="authentication_required")block("today",null);}
}
let shownSection=null;
function showView() {
  if(!session?.user)return;
  let section=location.hash.slice(1) || (session.user.is_guest ? "results" : "home");
  if (!matrix.sections.some(s=>s.id===section) || !visible(section)) section=matrix.sections.find(s=>visible(s.id))?.id ?? "home";
  $$("[data-view]").forEach(n=>n.hidden=n.dataset.view!==section);
  $$("[data-section]").forEach(n=>{n.hidden=!visible(n.dataset.section); if(n.dataset.section===section)n.setAttribute("aria-current","page");else n.removeAttribute("aria-current");});
  $$("[data-department]").forEach(n=>n.hidden=!visible(n.dataset.department));
  // The first paint of the next visit draws the card of Anuncios only for whoever sees it (nexo-pre.js, #614).
  if(preview==="self")try{localStorage.setItem("oiksys:inicio-anuncios",visible("ads")?"si":"no");}catch{}
  // On changing section, its blocks come in staggered (movimiento.js). Inicio, on opening, was already drawn by its
  // first paint: it does not come in again.
  if(section!==shownSection){const first=shownSection===null;shownSection=section;if(!(first&&section==="home"))entrar($(`[data-view="${section}"]`));revealActive();}
  $("[data-section-label]").textContent=matrix.sections.find(s=>s.id===section)?.label ?? "Inicio";
  planner?.setActive(section==="plan");
  $("[data-view-notice]").hidden=preview==="self";
  $("[data-view-notice]").textContent=`Vista de ${matrix.roles.find(r=>r.id===preview)?.label ?? "tu cuenta"}. Sigues usando tu identidad y tus permisos de Plane.`;
  $("[data-admin-roles]").hidden=!session.user.can_manage_roles || preview!=="self";
  if(section==="home"&&!$("[data-admin-roles]").hidden) adminRoles();
  if(section==="home"&&!cache.today)loadToday();
  if(section==="home"&&!cache.inbox)loadInbox();
  if(section==="home")agentNotices.load();
  if(section==="home"&&!("notices" in cache))loadNotices();
  if(section==="home"&&!("notifications" in cache))loadNotifications();
  if(section==="home"&&!("plan" in cache))loadPlan();
  else if(section==="home")dailyPlan(cache.plan);
  if(section==="home"&&!("issues" in cache))loadIssues();
  if(section==="home"&&!("eventos" in cache))loadEventos();
  else if(section==="home")homeEventos();
  if(section==="home")homeNotices();
  if(section==="home")adsSummary?.load();
  showWelcome($("[data-welcome]"), session.user, currentRole());
  $("[data-welcome-link]").hidden=!welcomeVisible(session.user,currentRole());

  if(["studio","paid"].includes(section)&&!cache[section]) loadSection(section);
  if(section==="results"&&!cache.results) emptyMessage($("[data-results-content]"),"Elige un proyecto y los periodos que quieres comparar.");
  if(section==="webs")webs?.show();else webs?.hide();
}
// Own login (#153): with an OIDC session without Plane, a card leads to connecting it and returns to this page.
function showPlaneConnect(session,doc=document,path=location.pathname) {
  const card=doc.querySelector("[data-plane-connect]");
  if(!card)return;
  card.hidden=!(session.plane_connected===false&&session.plane_connectable===true);
  const link=card.querySelector("[data-plane-connect-link]");
  if(session.plane_autolink_attempted && card) {
    card.querySelector("[data-plane-connect-title]").textContent="No se ha podido conectar Plane";
    card.querySelector("[data-plane-connect-text]").textContent="Has entrado en {marca}, pero no se ha podido conectar Plane. Puedes intentarlo de nuevo.";
  }

  if(link&&/^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/.test(path)&&!/^\/shell\/?$/.test(path))link.href="/auth/plane/connect?"+new URLSearchParams({next:path});
}
async function initialize() {
  try {
    try { const theme=localStorage.getItem("theme"); if(["light","dark"].includes(theme))document.documentElement.dataset.theme=theme; } catch {}
    [session,matrix]=await Promise.all([get("/auth/session"),get("/roles.json")]);
    // Whoever has already signed in does not see the animated entrance of the front page again (nexo-pre.js).
    try { localStorage.setItem("oiksys:ha-entrado","1"); } catch {}
    if(!session.workspace?.slug) {
      const note=el("p","No podemos identificar tu espacio de Plane. Vuelve a entrar; si continúa, avisa a la persona responsable de {marca}.","shell-load-error");
      note.setAttribute("role","alert");$(".shell-content").prepend(note);
    }
    if(session.workspace?.slug)for(const link of $$("[data-plane-workspace]"))link.href=PLANE+"/"+encodeURIComponent(session.workspace.slug)+"/";
    $("[data-user-name]").textContent=session.user.display_name || "Tu {marca}";
    const name=(session.user.display_name||"").trim(),hour=new Date().getHours(),hello=hour<14?"Buen día":hour<21?"Buenas tardes":"Buenas noches";
    $("[data-greeting]").textContent=name?`${hello}, ${name.split(/\s+/)[0]}.`:`${hello}.`;
    $("[data-user-initial]").textContent=(name[0]??"N").toUpperCase();
    const date=new Intl.DateTimeFormat("es",{weekday:"long",day:"numeric",month:"long"}).format(new Date());$("[data-today-date]").textContent=date[0].toUpperCase()+date.slice(1);
    $("[data-role-label]").textContent=matrix.roles.find(r=>r.id===session.user.role)?.label ?? "Rol pendiente de confirmar";
    $("[data-view-as-control]").hidden=!session.user.can_manage_roles;
    $("[data-segundo-factor]").hidden=session.login_propio!==true;
    showPlaneConnect(session);
    if(session.capabilities?.herramientas)import("./herramientas/menu.js").then(m=>m.herramientasEnMenu(document.querySelector("[data-chrome]"))).catch(()=>{});
    webs=mountWebs({host:$("[data-webs]"),request:get,csrfHeaders,getSession:()=>session});
    planner=mountPlanner({host:$("[data-planner]"),request:get,planeLink});
    adsSummary=mountAdsSummary({host:$("[data-ads-summary]")});
    for(const select of $$("[data-projects]"))for(const p of session.user.projects??[])select.append(new Option(p.name || p.identifier,p.id));
    for(const form of $$("[data-piece-filters]"))form.addEventListener("submit",event=>{event.preventDefault();const params=new URLSearchParams([...new FormData(form)].filter(([,value])=>value!==""));loadSection(form.dataset.pieceFilters,params.toString());});

    for(const button of $$("[data-next-list]"))button.addEventListener("click",()=>{
      const section=button.closest("[data-view]")?.dataset.view,field=lists[section]?.[button.dataset.nextList],cursor=cache[section]?.next_cursor?.[field];
      if(!cursor)return;const params=new URLSearchParams(queries[section]);params.set("cursor_"+field,cursor);loadSection(section,params.toString());
    });
    mountResultsFilters($("[data-results-filters]"),query=>loadSection("results",query));
    $("[data-view-as]").addEventListener("change",event=>{preview=event.target.value;showView();});
    const theme=$("[data-shell-theme]"),background=$("[data-shell-background]");
    theme.value=document.documentElement.dataset.theme ?? "light"; background.value=document.documentElement.dataset.background ?? "neutral";
    const appearance=()=>{document.documentElement.dataset.theme=theme.value;document.documentElement.dataset.background=background.value;document.dispatchEvent(new CustomEvent("nexo:appearance",{detail:{theme:theme.value,background:background.value}}));};
    theme.addEventListener("change",appearance);background.addEventListener("change",appearance);
    $("[data-logout]").hidden=false;
    $("[data-logout]").addEventListener("click",async()=>{try {await get("/auth/logout",{method:"POST",headers:csrfHeaders()});clearPersonal();location.replace("/");}catch {$("[data-profile-status]").textContent="No se pudo completar la salida. Vuelve a intentarlo.";}});
    window.addEventListener("hashchange",showView);showView();
  } catch { clearPersonal(); }
  finally {
    root.removeAttribute("data-session-pending");
    if (!root.hasAttribute("data-profile-pending")) {
      $(".shell-content").setAttribute("aria-busy", "false");
      $("[data-profile-editor]:not([hidden]) h2")?.focus();
    }
  }
}
// The first paint (#614) is not needed once the door opens (session and profile): it leaves the DOM. If it was already
// open (the valve of nexo-pre.js), it leaves now.
if(root){
  const open=()=>{if(root.hasAttribute("data-session-pending")||root.hasAttribute("data-profile-pending"))return false;root.querySelector(".nx-shell-loading")?.remove();return true;};
  if(!open())new MutationObserver((_,observer)=>{if(open())observer.disconnect();}).observe(root,{attributes:true,attributeFilter:["data-session-pending","data-profile-pending"]});
}
if(root) initialize();
