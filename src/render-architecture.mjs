import { layout, esc, hostOf, diagramWide, diagramTall, renderMarkdown } from "./render.mjs";
import { arts } from "./art/index.mjs";
import { vignettes } from "./vignettes.mjs";
import { assertPublicArchitecture } from "./architecture.mjs";

// The normative text is C's document; implementation references belong in the repository.
export function architectureText(source) {
  const text = source.split("\nReferencias de implementación:")[0];
  assertPublicArchitecture(text);
  return text.trim().split(/\n\s*\n/).map(block => {
    if (!block.startsWith("|")) return renderMarkdown(block).replaceAll("<h4>","<h2>").replaceAll("</h4>","</h2>");
    const cells = row => row.split("|").slice(1,-1).map(c => c.trim());
    const [heading, separator, ...rows] = block.split("\n");
    const columns = cells(heading);
    if (!cells(separator).every(c => /^:?-+:?$/.test(c)) || rows.some(row => cells(row).length !== columns.length)) throw new Error("Invalid ownership table");
    // On the phone each row is a card: data-label gives the name of its column and the roles keep the table.
    return `<div class="nx-ownership"><table role="table"><thead><tr role="row">${columns.map(c=>`<th scope="col" role="columnheader">${esc(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr role="row">${cells(row).map((c,i)=>i ? `<td role="cell" data-label="${esc(columns[i])}">${esc(c)}</td>` : `<th scope="row" role="rowheader">${esc(c)}</th>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }).join("\n");
}

// A compact card: what only this page tells (where it is, which data it draws on and how it is connected), with its
// small illustration. The rest about the app is in its card in Aplicaciones.
const miniApp = (app) => `<article class="nx-app-mini" id="app-${esc(app.id)}" aria-labelledby="app-${esc(app.id)}-t">
<div class="nx-app-mini-art"${arts[app.id] ? ` data-art data-art-src="/art/${esc(app.id)}.js"` : ""}>${arts[app.id] ?? vignettes[app.id] ?? ""}</div>
<h3 id="app-${esc(app.id)}-t"><img src="/brand/apps/${esc(app.id)}.svg" alt="" width="28" height="28">${esc(app.name)}</h3>
<dl><dt>Dirección pública</dt><dd><a href="${esc(app.public_url)}">${esc(hostOf(app.public_url) || app.public_url)}</a></dd><dt>De qué datos tira</dt><dd>${app.data_sources.map(esc).join(" · ")}</dd><dt>Cómo se conecta</dt><dd>${app.connections.map(esc).join(" · ")}</dd></dl>
<a class="more" href="/aplicaciones/#app-${esc(app.id)}">Ficha en Aplicaciones</a>
</article>`;

export function architecturePage({ model, text, apps, site, logo }) {
  const body = `<section class="nx-page-head"><div class="wrap"><h1>Cómo se conecta todo</h1><p class="lead">${esc(model.intro)}</p><a class="more" href="#que-vive-donde">Qué vive dónde</a></div></section>
<section class="section soft nx-architecture-section" aria-label="Mapa de {MARCA}"><div class="wrap">
<figure class="map nx-architecture-map">${diagramWide(model)}${diagramTall(model)}<figcaption>En escritorio, las flechas numeradas se explican en la leyenda; las líneas discontinuas son accesos web. En móvil, las conexiones aparecen bajo cada caja, como enlaces de texto. Pulsa una caja para ver su ficha. Plane gestiona el trabajo de diseño; los módulos conservan sus propios datos y despliegue.</figcaption></figure>
</div></section>
<section class="nx-group" aria-labelledby="architecture-apps"><div class="wrap"><header class="nx-group-head"><h2 id="architecture-apps">Las herramientas y sus conexiones</h2></header>
<div class="nx-app-mini-grid">${model.apps.map(miniApp).join("\n")}</div>
</div></section>
<section class="section" aria-labelledby="architecture-components"><div class="wrap"><h2 id="architecture-components">Personas, módulos y fuentes</h2><div class="nx-component-grid">${model.nodes.filter(n=>!n.app).map(node=>`<article class="nx-component" id="${esc(node.target)}" aria-labelledby="${esc(node.target)}-t"><h3 id="${esc(node.target)}-t">${esc(node.name)}</h3><p>${esc(node.what)}</p></article>`).join("")}</div></div></section>
<section class="section soft" id="que-vive-donde"><div class="wrap nx-architecture-text">${architectureText(text)}</div></section>`;
  // The compact cards carry their illustration: its styles and what animates it, as in Aplicaciones.
  return layout({ title:`Cómo se conecta todo · ${site.title}`, body:`<div data-art-runner="/art.js">${body}</div>`, logo, apps, site, active:"conexiones", head:'<link rel="stylesheet" href="/art.css">' });
}
