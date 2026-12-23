import {displayDate} from "./display-dates.js";
import {contarCifras} from "./movimiento.js";
import {reading, metricDelta, previousPeriod, periodPreset, shiftDate, comparisonSeries} from "./results-model.js";

const el = (tag,text,cls) => {const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;};
const svgEl = (tag,attrs) => {const node=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));return node;};
const unitName = unit => ({lead:"Leads",opportunity:"Oportunidades"}[unit] ?? unit ?? "Unidad");
const dateLabel = point => point?.date ? displayDate(point.date) : point?.period ? `${displayDate(point.period.from)} – ${displayDate(point.period.to)}` : "Sin fecha";

function delta(comparison) {
  // .ox-delta del sistema; sin lectura o sin base, texto suelto (no es un cambio).
  const value=metricDelta(comparison),node=el("span",undefined,value.tone==="missing"?"nx-delta is-missing":`ox-delta is-${value.tone}`);
  node.dataset.sentiment="higher-good";
  if(value.direction){
    const icon=svgEl("svg",{viewBox:"0 0 24 24",width:12,height:12,"aria-hidden":"true"});
    icon.append(svgEl("path",{d:{up:"M7 7h10v10M7 17 17 7",down:"m7 7 10 10M7 17h10V7",minus:"M5 12h14"}[value.direction]}));node.append(icon);
  }
  node.append(document.createTextNode(value.text));return node;
}
function kpi(segment) {
  const card=el("div",undefined,"ox-card ox-kpi nx-kpi"),comparison=segment.table?.total?.total;
  card.append(el("h4",unitName(segment.unit),"ox-kpi-l"),el("strong",reading(comparison?.current),"ox-kpi-n"),delta(comparison),el("small",`Anterior: ${reading(comparison?.previous)}`,"ox-kpi-s"));
  return card;
}
function comparisonTable(rows,caption,firstLabel) {
  const wrap=el("div",undefined,"ox-table-wrap nx-results-table"),table=el("table",undefined,"ox-table is-dense"),head=el("thead"),tr=el("tr");
  wrap.tabIndex=0;wrap.setAttribute("role","region");wrap.setAttribute("aria-label",caption);
  table.append(el("caption",caption));
  for(const [i,name] of [firstLabel,"Actual","Anterior","Variación"].entries()){const th=el("th",name,i?"num":undefined);th.scope="col";tr.append(th);}head.append(tr);table.append(head);
  const body=el("tbody");
  for(const {label,comparison} of rows){
    const row=el("tr"),name=el("th",label);name.scope="row";
    const change=el("td");change.append(delta(comparison));
    change.className="num";row.append(name,el("td",reading(comparison?.current),"num"),el("td",reading(comparison?.previous),"num"),change);body.append(row);
  }
  table.append(body);wrap.append(table);return wrap;
}
function seriesFigure(series,unit) {
  const figure=el("figure",undefined,"nx-results-series"),geometry=comparisonSeries(series),weekly=series.granularity==="week";
  const label=`Evolución · ${unitName(unit)} · ${weekly?"semanal":"diaria"}`;
  figure.append(el("figcaption",label));
  const legend=el("div",undefined,"nx-results-legend");legend.append(el("span","Actual","nx-series-current"),el("span","Anterior","nx-series-previous"));figure.append(legend);
  if(geometry.hasReadings){
    const svg=svgEl("svg",{viewBox:"0 0 640 218",role:"img","aria-label":`${label}. Escala compartida; los huecos indican falta de lectura.`});
    for(const value of [0,geometry.max/2,geometry.max]){
      const y=180-value/geometry.max*150;
      svg.append(svgEl("path",{d:`M48 ${y}H622`,class:"nx-series-grid"}));
      const text=svgEl("text",{x:40,y:y+4,"text-anchor":"end"});text.textContent=reading(value);svg.append(text);
    }
    for(const [index,segments] of geometry.lines.entries())for(const segment of segments){
      const cls=index===0?"nx-series-current":"nx-series-previous";
      if(segment.length>1)svg.append(svgEl("polyline",{points:segment.map(p=>`${p.x},${p.y}`).join(" "),class:cls}));
      for(const p of segment){
        const dot=svgEl("circle",{cx:p.x,cy:p.y,r:3,class:cls}),title=svgEl("title",{});
        title.textContent=`${index===0?"Actual":"Anterior"} · ${dateLabel(p.point)}: ${reading(p.value)}`;dot.append(title);svg.append(dot);
      }
    }
    for(const [slot,x,anchor] of [[1,48,"start"],...(geometry.slots>1?[[geometry.slots,622,"end"]]:[])]){
      const text=svgEl("text",{x,y:207,"text-anchor":anchor});text.textContent=`${weekly?"Semana":"Día"} ${slot}`;svg.append(text);
    }
    figure.append(svg);
  }else figure.append(el("p","No hay lecturas de serie disponibles.","shell-small"));
  figure.append(el("p","Posición dentro de cada periodo · escala compartida. Los huecos no son ceros.","shell-small"));
  const details=el("details");details.append(el("summary","Ver valores de la serie"));
  for(const [key,label] of [["current","Actual"],["previous","Anterior"]]){
    details.append(el("h5",label));const values=el("dl",undefined,"shell-native-values");
    for(const point of series[key]??[])values.append(el("dt",dateLabel(point)),el("dd",reading(point.metrics?.total)));
    details.append(values.children.length?values:el("p","Sin lectura","shell-small"));
  }
  figure.append(details);return figure;
}
function reportSegment(article,segment) {
  const section=el("section",undefined,"nx-results-unit");section.append(el("h4",unitName(segment.unit)));
  if(segment.status)section.append(el("p",({complete:"Lectura completa",partial:"Lectura parcial",unavailable:"Lectura no disponible"}[segment.status]??`Estado de lectura: ${segment.status}`),"shell-small"));
  if(segment.series)section.append(seriesFigure(segment.series,segment.unit));
  const rows=segment.table?.rows??[];
  if(rows.length)section.append(comparisonTable(rows.map(row=>({label:`${row.brand??"Sin marca"} · ${row.vehicle??"Sin clasificar"}`,comparison:row.channels?.total})),`Por marca · ${unitName(segment.unit)}`,"Marca · vehículo"));
  else section.append(el("p","No hay filas comparables en esta lectura.","shell-small"));
  const channels=[];
  for(const row of rows){
    const label=`${row.brand??"Sin marca"} · ${row.vehicle??"Sin clasificar"}`;
    for(const [name,comparison] of Object.entries(row.channels??{}))if(name!=="total")channels.push({label:`${label} · ${name}`,comparison});
    if(row.meta)channels.push({label:`${label} · Meta`,comparison:row.meta});
  }
  if(channels.length){const details=el("details",undefined,"nx-results-details");details.append(el("summary","Canales y Meta"),comparisonTable(channels,`Canales · ${unitName(segment.unit)}`,"Marca · vehículo · canal"));section.append(details);}
  if(segment.models?.rows?.length){
    const details=el("details",undefined,"nx-results-details");details.append(el("summary","Modelos"),comparisonTable(segment.models.rows.map(row=>({label:`${row.brand??"Sin marca"} · ${row.model??"Sin modelo"} · ${row.vehicle??"Sin clasificar"}`,comparison:row.channels?.total})),`Modelos · ${unitName(segment.unit)}`,"Marca · modelo · vehículo"));section.append(details);
  }
  article.append(section);
}
export function renderResults(content,value,query) {
  content.replaceChildren();const report=value.report;
  if(!report){content.append(el("div","No hay una lectura del informe para este proyecto y estos periodos. Prueba otro proyecto o pide a su responsable que revise la conexión del CRM.","ox-empty shell-empty"));return;}
  // El proyecto es un bloque de la página: por debajo del titular «Resultados» (#421).
  content.append(el("h2",report.project_name??"Informe","ox-h2 nx-results-project-name"));
  const dates=new URLSearchParams(query);
  if(["from","to","compare_from","compare_to"].every(key=>dates.get(key)))content.append(el("p",`${displayDate(dates.get("from"))} – ${displayDate(dates.get("to"))} · frente a ${displayDate(dates.get("compare_from"))} – ${displayDate(dates.get("compare_to"))}`,"shell-small"));
  if(report.totals?.length){
    const cards=el("div",undefined,"nx-results-kpis");cards.append(...report.totals.map(kpi));content.append(cards);
    const article=el("article",undefined,"ox-card shell-stat-card");article.append(el("h3","Grupo · "+(report.project_name??"Proyecto"),"ox-card-t"),el("p","Leads y oportunidades se presentan por separado. La variación solo se calcula con una lectura actual y una base anterior mayor que cero.","ox-card-s"));
    for(const total of report.totals)reportSegment(article,total);content.append(article);
  }
  if(!report.sources?.length)content.append(el("p","No hay una fuente CRM conectada para este proyecto.","ox-empty"));
  for(const source of report.sources??[]){
    const article=el("article",undefined,"ox-card shell-stat-card");article.append(el("h3",source.name??source.external_source_id??"Fuente CRM","ox-card-t"),el("p",source.provider??"CRM","ox-card-s"));
    if(source.tables?.length){const cards=el("div",undefined,"nx-results-kpis");cards.append(...source.tables.map(kpi));article.append(cards);}
    for(const segment of source.tables??[])reportSegment(article,segment);content.append(article);
  }
  contarCifras(content);
  if(value.unavailable?.some(v=>v.dimension==="comercial"))content.append(el("p","El desglose por comercial no está disponible en este informe. Puedes comparar los totales y los concesionarios con datos.","shell-small"));
}

export function mountResultsFilters(form,submit) {
  const now=new Date(),today=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
  const presets=[...form.querySelectorAll("[data-results-preset]")],status=form.querySelector("[data-results-period-status]");
  const constrain=()=>{
    for(const [start,end] of [["from","to"],["compare_from","compare_to"]]){
      const from=form.elements[start],to=form.elements[end];to.min=from.value;to.max=from.value?shiftDate(from.value,179):"";
    }
  };
  const preset=days=>{
    for(const [key,value] of Object.entries(periodPreset(days,today)))form.elements[key].value=value;
    for(const button of presets)button.setAttribute("aria-pressed",String(Number(button.dataset.resultsPreset)===days));
    status.textContent="Comparación con el periodo anterior del mismo tamaño.";constrain();
  };
  for(const button of presets)button.addEventListener("click",()=>preset(Number(button.dataset.resultsPreset)));
  form.addEventListener("input",event=>{constrain();if(["from","to","compare_from","compare_to"].includes(event.target.name)){presets.forEach(button=>button.setAttribute("aria-pressed","false"));status.textContent="Fechas personalizadas.";}});
  form.querySelector("[data-results-previous]").addEventListener("click",()=>{
    const range=previousPeriod(form.elements.from.value,form.elements.to.value);
    if(!range){status.textContent="Elige un periodo actual válido de hasta 180 días.";return;}
    for(const [key,value] of Object.entries(range))form.elements[key].value=value;
    status.textContent="Comparación con el periodo anterior del mismo tamaño.";constrain();
  });
  form.addEventListener("submit",event=>{event.preventDefault();constrain();if(form.reportValidity())submit(new URLSearchParams(new FormData(form)).toString());});
  preset(28);
}
