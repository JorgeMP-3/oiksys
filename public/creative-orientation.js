import { displayDate } from "./display-dates.js";

// Plane-v2/docs/contracts/grapheus-orientation-metrics-v1.md, vocabularios de v1.
export const ORIENTATION_STATES = {ok:"Disponible",sin_datos:"Aún sin datos suficientes",unavailable:"No disponible ahora"};
export const ORIENTATION_REASONS = {
  no_observations:"Sin observaciones todavía.",insufficient_sample:"Aún sin datos suficientes.",
  source_not_instrumented:"Todavía no se mide.",analysis_not_available:"Las métricas no están disponibles para estos proyectos.",
  source_unavailable:"La fuente no responde ahora.",source_invalid:"La fuente no ha devuelto una lectura válida.",
  read_limit:"La muestra supera el límite de lectura. Acota el periodo o los proyectos."
};
export const ORIENTATION_UNITS = {
  piece:"piezas",review_cycle:"ciclos de revisión",round:"rondas",rounds_per_review_cycle:"rondas por ciclo de revisión",
  operation:"operaciones",attempt:"intentos",candidate:"candidatas",ad:"anuncios",finding:"hallazgos",second:"segundos",ratio:"proporción"
};
const TYPES={vn:"VN",vo:"VO",video:"Vídeo",desconocido:"Tipo desconocido"};
const ORIGINS={mac:"Mac · candidata externa",nivel0:"Nivel 0",nivel1:"Nivel 1",servidor:"Servidor",desconocido:"Origen desconocido"};
const SINGULAR={piece:"pieza",review_cycle:"ciclo de revisión",round:"ronda",rounds_per_review_cycle:"ronda por ciclo de revisión",operation:"operación",attempt:"intento",candidate:"candidata",ad:"anuncio",finding:"hallazgo",second:"segundo"};
const COVERAGE={piezas:"Piezas distintas",con_candidato:"Con candidata",sin_candidato:"Sin candidata",sin_tipo:"Sin tipo",sin_linaje:"Sin linaje acreditado"};
const FLOW={piezas:"Piezas distintas",operaciones:"Operaciones",intentos:"Intentos",candidatos_generados:"Candidatas generadas",aprobados:"Candidatas aprobadas",sin_decidir:"Sin decidir",obsoletos:"Obsoletas",fallidos:"Intentos fallidos",en_preparacion:"Intentos en preparación",sin_cambios:"Sin cambios",escalados:"Escalados",sin_motivo:"Sin motivo registrado"};
const REVIEW={piezas:"Piezas distintas",ciclos:"Ciclos",revisados:"Ciclos revisados",aprobados:"Ciclos aprobados",aprobados_primera:"Aprobados a la primera",con_cambios:"Con cambios",sin_decidir:"Sin decidir",obsoletos:"Obsoletos",rondas_total:"Rondas totales",primera_aprobacion:"Aprobación a la primera",rondas_media:"Rondas por ciclo revisado"};
const DURATION={n:"Piezas observadas",sin_inicio:"Sin inicio acreditado",sin_fin:"Sin fin acreditado",invalidos:"Intervalos inválidos",mediana_segundos:"Mediana",media_segundos:"Media"};
const JEV={piezas:"Piezas distintas",con_enlace:"Con enlace",sin_enlace:"Sin enlace",anuncios:"Anuncios enlazados",maduros:"Con 14 días",pendientes:"Aún sin 14 días",bien:"Bien",vigilar:"Vigilar",mal:"Mal",sin_datos:"Sin lectura",piezas_con_veredicto:"Piezas con veredicto"};
const QA={piezas:"Piezas distintas",candidatos:"Candidatas",evaluados:"Candidatas evaluadas",sin_evaluar:"Sin evaluar",hallazgos:"Hallazgos",utiles:"Valorados como útiles",no_utiles:"Valorados como no útiles",sin_valorar:"Sin valorar",piezas_con_respuesta:"Piezas con respuesta",tasa_utilidad:"Utilidad de los hallazgos valorados"};
const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const number=new Intl.NumberFormat("es",{maximumFractionDigits:2});
const percent=new Intl.NumberFormat("es",{style:"percent",maximumFractionDigits:1});
const valid=part=>part&&Object.hasOwn(ORIENTATION_STATES,part.state)&&Object.hasOwn(ORIENTATION_UNITS,part.unit)
  &&(part.state==="ok"?part.reason===null:Object.hasOwn(ORIENTATION_REASONS,part.reason));
function stateText(part){
  if(!valid(part))return "Lectura no válida.";
  return part.state==="ok"?ORIENTATION_STATES.ok:ORIENTATION_REASONS[part.reason];
}
export function orientationMetric(metric){
  if(!valid(metric))return "Lectura no válida.";
  if(metric.state!=="ok")return `${stateText(metric)} Unidad: ${ORIENTATION_UNITS[metric.unit]}.`;
  if(typeof metric.value!=="number"||!Number.isFinite(metric.value)||metric.value<0||metric.unit==="ratio"&&metric.value>1)return "Sin lectura válida.";
  return metric.unit==="ratio"?percent.format(metric.value):`${number.format(metric.value)} ${metric.value===1?SINGULAR[metric.unit]:ORIENTATION_UNITS[metric.unit]}`;
}
function fields(container,value,labels){
  const list=node("dl",undefined,"nx-orientation-metrics");
  for(const [key,label] of Object.entries(labels))if(value?.[key]!==undefined)list.append(node("dt",label),node("dd",orientationMetric(value[key])));
  if(list.children.length)container.append(list);
}
function group(parent,title,part,labels={}){
  const box=node("section",undefined,"nx-orientation-part");box.append(node("h3",title));
  box.append(node("p",`${stateText(part)}${valid(part)?` · Unidad: ${ORIENTATION_UNITS[part.unit]}`:""}`,"shell-small"));parent.append(box);
  if(!valid(part)||part.state==="unavailable")return null;
  fields(box,part,labels);return box;
}
function cohorts(parent,part,labels,extra=()=>{}){
  if(!parent)return;
  for(const row of part?.cohortes??[]){
    const origin=row.origen_tecnico??row.origen_base;
    const title=[TYPES[row.piece_type]??"Tipo desconocido",origin?`${row.origen_tecnico?"Origen técnico":"Origen base"}: ${ORIGINS[origin]??ORIGINS.desconocido}`:null].filter(Boolean).join(" · ");
    const box=group(parent,title,row,labels);if(box)extra(box,row);
  }
}
function render(content,value,planeLink){
  content.replaceChildren();
  const w=value.window;
  if(displayDate(w?.from)&&displayDate(w?.to))content.append(node("p",`Piezas creadas del ${displayDate(w.from)} al ${displayDate(w.to)}; seguimiento hasta la lectura actual.`,"shell-small"));
  content.append(node("p",stateText(value),"nx-orientation-reading"));
  content.append(node("p",`Lectura descriptiva, sin conclusión causal. Tasas, medias y medianas requieren al menos ${value.min_muestra} observaciones de su unidad.`,"shell-small"));
  const href=planeLink(value.href);if(href){const link=node("a","Abrir Grapheus ↗","more");link.href=href;content.append(link);}
  const coverage=group(content,"Cobertura de piezas",value.cobertura,COVERAGE);
  cohorts(coverage,value.cobertura,{piezas:"Piezas distintas"});
  if(coverage){
    const video=group(coverage,"Vídeo nativo · cobertura incompleta",value.cobertura.video_nativo,{piezas:"Piezas distintas",con_revision:"Con revisión",sin_revision:"Sin revisión"});
    video?.append(node("p","La revisión de vídeo nativo no acredita origen Mac ni ciclos comparables de Grapheus.","shell-small"));
  }
  // The global state does not replace that of each source or that of each metric.
  const candidates=group(content,"Flujo de candidatas",value.candidatas)??content;
  for(const [key,label] of Object.entries(ORIGINS)){
    const part=value.candidatas?.[key];if(!part)continue;
    const box=group(candidates,label,part);
    cohorts(box,part,FLOW,(box,row)=>{
      for(const reason of row.motivos??[]){
        const detail=group(box,`Escalado · nivel requerido ${reason.required_level??"sin especificar"}`,reason,{n:"Operaciones"});
        if(detail&&typeof reason.code==="string")detail.append(node("p",`Código de diagnóstico: ${reason.code}`,"shell-small"));
      }
    });
  }
  const review=group(content,"Revisión por ciclo",value.revision);
  review?.append(node("p","Los ciclos pendientes no son rechazos. Una pieza puede tener varios ciclos.","shell-small"));
  cohorts(review,value.revision,REVIEW);
  const times=group(content,"Tiempos por pieza",value.tiempos);
  times?.append(node("p","Segundos de calendario; no tiempo de trabajo humano ni ahorro. En piezas mensuales con ficha copiada, el inicio es su primera confirmación.","shell-small"));
  cohorts(times,value.tiempos,{piezas:"Piezas distintas"},(box,row)=>{
    group(box,"Inicio acreditado",row.inicio,{alta:"Desde el alta",confirmacion_ficha:"Desde la primera confirmación de ficha",sin_confirmacion:"Ficha aún sin confirmar"});
    for(const [key,label] of [["aprobacion","Primera aprobación"],["entrega","Primera entrega completa"],["aprobacion_final","Aprobación final"]])group(box,label,row[key],DURATION);
  });
  const jev=group(content,"Jev a 14 días",value.jev_14d);
  jev?.append(node("p","14 días desde la primera observación del anuncio. El enlace acredita la pieza, no la versión servida ni su fecha de publicación.","shell-small"));
  cohorts(jev,value.jev_14d,JEV,(box,row)=>group(box,"Distribución de veredictos",row.distribucion,{bien:"Bien",vigilar:"Vigilar",mal:"Mal"}));
  const qa=group(content,"Respuesta humana a la QA",value.qa_humana);
  qa?.append(node("p","Útil no prueba corrección; no útil no certifica un falso positivo. Sin valorar no equivale a no útil.","shell-small"));
  cohorts(qa,value.qa_humana,QA);
}

export function mountCreativeOrientation({host,request,planeLink}){
  const content=host.querySelector("[data-orientation-content]");
  let query="",active=false,loaded=false,pending=false,sequence=0;
  const message=text=>{const p=node("p",text);p.setAttribute("role","status");content.replaceChildren(p);};
  async function load(){
    if(!active||!host.open||loaded||pending)return;
    const id=++sequence;pending=true;content.setAttribute("aria-busy","true");message("Cargando orientación creativa…");
    try{
      const response=await request("/api/sections/studio-orientation"+(query?"?"+query:""));
      if(id!==sequence||!active)return;
      const value=response?.orientacion_creativa;
      if(response.schema_version!=="nexo-estudio-orientacion.v1"||value?.schema_version!=="grapheus.orientation-metrics.v1"||!valid(value)||!Number.isInteger(value.min_muestra)||value.min_muestra<1)throw new Error("invalid_response");
      render(content,value,planeLink);loaded=true;
    }catch(error){
      if(id!==sequence||error.message==="authentication_required")return;
      message(error.status===403?"No tienes acceso a estos datos.":error.message==="read_limit"?ORIENTATION_REASONS.read_limit:"No se pudo cargar la orientación creativa.");
      const retry=node("button","Volver a intentar","btn btn-outline");retry.type="button";retry.addEventListener("click",load);content.append(retry);
    }finally{if(id===sequence){pending=false;content.setAttribute("aria-busy","false");}}
  }
  host.addEventListener("toggle",()=>{if(host.open)load();});
  return {
    setQuery(value){
      const params=new URLSearchParams(value);for(const key of [...params.keys()])if(key.startsWith("cursor_"))params.delete(key);params.sort();
      const next=params.toString();if(query===next)return;
      query=next;sequence++;pending=false;loaded=false;content.setAttribute("aria-busy","false");message("Abre el bloque para consultar los datos.");load();
    },
    setActive(value){active=value;if(active)load();else if(pending){sequence++;pending=false;loaded=false;content.setAttribute("aria-busy","false");message("Abre el bloque para consultar los datos.");}},
    clear(){sequence++;pending=false;loaded=false;active=false;query="";host.open=false;content.replaceChildren();content.setAttribute("aria-busy","false");}
  };
}
