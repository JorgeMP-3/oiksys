// «Cómo se conecta todo»: the text of what lives where and the drawing of the map (src/render-frame-connect.mjs puts
// both in the page).
import { esc, renderMarkdown } from "./render.mjs";
import { assertPublicArchitecture } from "./architecture.mjs";

// On the phone each row is a card: data-label gives the name of its column and the roles keep the table.
const tableOf = (columns, rows) => `<div><table role="table"><thead><tr role="row">${columns.map(c=>`<th scope="col" role="columnheader">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr role="row">${row.map((c,i)=>i ? `<td role="cell" data-ok-label="${esc(columns[i])}">${esc(c)}</td>` : `<th scope="row" role="rowheader">${esc(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;

// The normative text is C's document; implementation references belong in the repository.
export function architectureText(source, { table = tableOf } = {}) {
  const text = source.split("\nReferencias de implementación:")[0];
  assertPublicArchitecture(text);
  return text.trim().split(/\n\s*\n/).map(block => {
    if (!block.startsWith("|")) return renderMarkdown(block).replaceAll("<h4>","<h2>").replaceAll("</h4>","</h2>");
    const cells = row => row.split("|").slice(1,-1).map(c => c.trim());
    const [heading, separator, ...rows] = block.split("\n");
    const columns = cells(heading);
    if (!cells(separator).every(c => /^:?-+:?$/.test(c)) || rows.some(row => cells(row).length !== columns.length)) throw new Error("Invalid ownership table");
    return table(columns, rows.map(cells));
  }).join("\n");
}

function dgNode(x, y, w, h, label, sub, cls = "") {
  const cx = x + w / 2;
  return `<g class="ok-dg-node${cls ? ` ${cls}` : ""}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10"/><text class="ok-dg-label" x="${cx}" y="${y + h / 2 - (sub ? 3 : -5)}">${esc(label)}</text>${sub ? `<text class="ok-dg-sub" x="${cx}" y="${y + h / 2 + 15}">${esc(sub)}</text>` : ""}</g>`;
}

function dgEdge(d, id, { both = false, dashed = false } = {}) {
  return `<path class="ok-dg-edge${dashed ? " ok-dg-dashed" : ""}" d="${d}" marker-end="url(#${id})"${both ? ` marker-start="url(#${id})"` : ""}/>`;
}

function dgMarker(id) {
  return `<defs><marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path class="ok-dg-head" d="M0 0L10 5L0 10z"/></marker></defs>`;
}

/** The map of the installation, drawn: numbered curves, and what each number means in a list under it. */
export function diagramWide(model) {
  const nodes=new Map(model.nodes.map(node=>[node.id,node]));
  const id="architecture-wide",width=1380,positions=new Map();
  for(const [column,layer] of model.layers.entries()) for(const node of model.nodes.filter(n=>n.layer===layer.id))
    positions.set(node.id,{node,column,x:[32,320,666,1050][column],y:90+node.row*90,w:[170,210,238,238][column],h:74});
  const plane=positions.get("plane"),children=[...positions.values()].filter(p=>p.node.parent==="plane");
  Object.assign(plane,{x:650,y:210,w:270,h:Math.max(...children.map(p=>p.y+p.h))+20-210});
  const centerY = p => p.node.id==="plane"?p.y+35:p.y+p.h/2;
  const height=Math.max(...[...positions.values()].map(p=>p.y+p.h+42));
  const edges=model.edges.map((edge,i)=>{
    const from=positions.get(edge.from),to=positions.get(edge.to),fy=centerY(from)+(edge.from==="claude"?(edge.to==="correo"?24:edge.to==="clickup"?-24:0):0),ty=centerY(to)+(edge.from==="mac"?24:0),key=`${edge.from}:${edge.to}`;
    // Keep number badges off crossings; tests/architecture-map-ui.test.mjs checks every foreign curve.
    const numberAt={"personas:nexo":.7,"personas:issues":.7,"personas:webs":.8,"personas:vault":.8,"claude:mcp":.8,"mac:mcp":.9,"mcp:plane":.7,"buzon:recepcion":.65,"claude:correo":.7,"claude:clickup":.7,"meta:gateway":.49,"gateway:anuncios":.3,"client-crm:crm":.61,"archivo-clickup:tableros":.46};
    let start,end,c1,c2,t=numberAt[key]??.5;
    if(from.column===to.column) {
      const left=from.column===3,x=left?from.x:from.x+from.w,outside=left?x-80:x+90;
      start=[x,fy];end=[left?to.x:to.x+to.w,ty];c1=[outside,fy];c2=[outside,ty];
    } else {
      const right=to.column>from.column,fx=right?from.x+from.w:from.x,tx=right?to.x:to.x+to.w,mx=(fx+tx)/2;
      start=[fx,fy];end=[tx,ty];c1=[mx,fy];c2=[mx,ty];
    }
    // The new connections go around the cards of Plane in the desktop diagram.
    const bends = { "gateway:anuncios": [[1030,454],[984,1034]], "client-crm:crm": [[982,613],[798,1143]], "archivo-clickup:tableros": [[988,171],[1032,1287]] };
    if (bends[key]) [c1,c2] = bends[key];
    const point = axis => (1-t)**3*start[axis]+3*(1-t)**2*t*c1[axis]+3*(1-t)*t*t*c2[axis]+t**3*end[axis];
    const x=point(0),y=point(1),d=`M${start.join(" ")}C${c1.join(" ")} ${c2.join(" ")} ${end.join(" ")}`;
    return `<g data-architecture-edge="${esc(key)}" data-edge-type="${esc(edge.type)}"><title>${esc(from.node.name)} → ${esc(to.node.name)}: ${esc(edge.label)} (${esc(edge.type)})</title>${dgEdge(d,id,{dashed:edge.type==="web"})}<g class="ok-dg-flow-number"><circle cx="${x}" cy="${y}" r="12"/><text x="${x}" y="${y+4}">${i+1}</text></g></g>`;
  }).join("");
  const nodeLink = p => {
    const {node,x,y,w,h}=p,engine=node.id==="plane";
    const shape=engine?`<rect class="ok-dg-core" x="${x}" y="${y}" width="${w}" height="${h}" rx="18"/><text class="ok-dg-core-label" x="${x+w/2}" y="${y+30}">${esc(node.name)}</text><text class="ok-dg-sub" x="${x+w/2}" y="${y+51}">${esc(node.sub)}</text>`:dgNode(x,y,w,h,node.name,node.sub,node.id==="nexo"?"ok-dg-center":"");
    return `<g data-architecture-node="${esc(node.id)}"${node.app?` data-architecture-app="${esc(node.app)}"`:""}><a href="#${esc(node.target)}" aria-label="Ver ${esc(node.name)}">${shape}</a></g>`;
  };
  const headings=model.layers.map((layer,i)=>`<text class="ok-dg-core-label ok-dg-start" x="${[32,320,650,1050][i]}" y="35">${esc(layer.name)}</text>`).join("");
  const legend=`<ol class="ok-dg-legend" aria-label="Conexiones del diagrama">${model.edges.map((edge,i)=>{
    const from=nodes.get(edge.from),to=nodes.get(edge.to);
    return `<li><span class="ok-dg-n" aria-hidden="true">${i+1}</span><span><a href="#${esc(from.target)}">${esc(from.name)}</a> → <a href="#${esc(to.target)}">${esc(to.name)}</a><br>${esc(edge.type)} · ${esc(edge.label)}</span></li>`;
  }).join("")}</ol>`;
  return `<div class="ok-dg-wide"><svg class="ok-dg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="${id}-title"><title id="${id}-title">Cómo se conecta todo: personas, entradas, Plane-v2 y fuentes externas</title><desc>Los números de las flechas corresponden a la leyenda inferior. Plane gestiona proyectos y encargos de diseño.</desc>${dgMarker(id)}${headings}${edges}<g data-architecture-engine="plane">${nodeLink(plane)}${children.map(nodeLink).join("")}</g>${[...positions.values()].filter(p=>p!==plane&&!p.node.parent).map(nodeLink).join("")}</svg>${legend}</div>`;
}
