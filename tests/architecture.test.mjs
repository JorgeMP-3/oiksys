import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { architectureModel, assertPublicArchitecture } from "../src/architecture.mjs";
import { architectureText } from "../src/render-architecture.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";
import { diagramWide, diagramTall } from "../src/render.mjs";
import { tempDir } from "../test-support/tmp.mjs";

import { marcar } from "../src/marca.mjs";
import { installationText } from "../src/installation.mjs";

// El contenido lleva el nombre visible con marcadores; el build por defecto pone «Nexo» (oiksys#10). Las direcciones de
// la instalación, también (oiksys#612, fila 39): se leen como las lee el build.
const readJson = async name => JSON.parse(installationText(marcar(await readFile(new URL(`../content/${name}`,import.meta.url),"utf8"),"Nexo")));
const apps = await readJson("apps.json"), map = await readJson(apps[0].architecture), site = JSON.parse(await readFile(new URL("../deploy/example/site.json",import.meta.url),"utf8"));
const catalog = [...apps, await readJson("incidencias.json"), await readJson("webs.json")];

test("Arquitectura: cada app tiene ficha compacta y nodo en ambas versiones; menú, búsqueda y base conservan los enlaces", async t => {
  const out = await tempDir(t, "architecture-");  await build(out,{basePath:"/nexo/"});
  const html = await readFile(join(out,"conexiones/index.html"),"utf8");
  for (const app of architectureModel(map,catalog,site).apps) {
    assert.equal(html.split(`data-architecture-node="${app.id}"`).length-1,2,app.id);
    assert.equal(html.split(`id="app-${app.id}"`).length-1,1,app.id);
    // Ficha compacta: lo que solo cuenta esta página y el enlace a su ficha completa en Aplicaciones.
    const card = html.slice(html.indexOf(`id="app-${app.id}"`), html.indexOf("</article>", html.indexOf(`id="app-${app.id}"`)));
    assert.match(card, /^id="app-[a-z-]+" aria-labelledby/, app.id);
    assert.ok(card.includes(`href="/nexo/aplicaciones/#app-${app.id}"`), `${app.id}: lleva a su ficha`);
    assert.ok(!card.includes(app.what.replaceAll("&","&amp;")), `${app.id}: la descripción larga vive en Aplicaciones`);
    for (const source of app.data_sources) assert.ok(html.includes(source),`${app.id}: ${source}`);
    for (const method of app.connections) assert.ok(html.includes(method),`${app.id}: ${method}`);
  }
  assert.match(html, /href="\/nexo\/conexiones\/" aria-current="page"/);
  // La tabla de dueños: en el móvil cada fila es una tarjeta, y cada dato lleva el nombre de su columna.
  const table = html.slice(html.indexOf('<div class="nx-ownership">'), html.indexOf("</table>", html.indexOf('<div class="nx-ownership">')));
  const columns = [...table.matchAll(/<th scope="col" role="columnheader">([^<]+)<\/th>/g)].map(m => m[1]);
  assert.ok(columns.length >= 3);
  for (const row of table.split('<tr role="row">').slice(2)) assert.deepEqual([...row.matchAll(/<td role="cell" data-label="([^"]+)">/g)].map(m => m[1]), columns.slice(1));
  const index = JSON.parse(await readFile(join(out,"search-index.json"),"utf8"));
  assert.ok(index.some(row=>row.href==="/conexiones/"&&row.name==="Cómo se conecta todo"));
  const source = await readFile(new URL("../content/what-lives-where.md",import.meta.url),"utf8");
  assert.ok(html.includes(architectureText(marcar(source,"Nexo"))));
  assert.match(html, /MCP de Nexo/);
  assert.match(html, /<h3 id="app-mcp-t"><img[^>]+>MCP de Nexo<\/h3>/);
  assertPublicArchitecture(map);assertPublicArchitecture(architectureModel(map,catalog,site));
  assertCspSafeHtml(html,"conexiones/index.html");
  assert.doesNotMatch(html, /<script\b(?![^>]*\bsrc=)[^>]*>[\s\S]*?\S[\s\S]*?<\/script>/i);
  const model = architectureModel(map,catalog,site);
  for (const svg of [diagramWide(model),diagramTall(model)]) {
    for (const node of model.nodes) assert.ok(svg.includes(`data-architecture-node="${node.id}"`));
    for (const edge of model.edges) assert.ok(svg.includes(`data-architecture-edge="${edge.from}:${edge.to}"`));
    assert.match(svg,/data-architecture-engine="plane"/);

    assert.match(svg,/Trae los anuncios y sus métricas/);
  }
  assert.match(diagramWide(model),/marker-end=/);
  assert.match(diagramWide(model),/nx-edge-legend/);
  assert.doesNotMatch(diagramTall(model),/<(?:svg|path|line|polyline)\b/);
  assert.match(diagramTall(model),/→ MCP Nexo · API · Solicita lectores con OAuth/);
});

test("Arquitectura: añadir/quitar/duplicar una app no puede dejar el mapa incompleto", () => {
  const missing = structuredClone(map);missing.apps.pop();
  assert.throws(()=>architectureModel(missing,catalog,site));
  const duplicate = structuredClone(map);duplicate.apps.push(duplicate.apps[0]);
  assert.throws(()=>architectureModel(duplicate,catalog,site));
  assert.throws(()=>architectureModel(map,[...catalog,{id:"new-app"}],site));
  const invalid = structuredClone(map);invalid.apps[0].connections=["direct-db"];
  assert.throws(()=>architectureModel(invalid,catalog,site));
});

test("Arquitectura: rechaza IPs privadas, puertos y cadenas con forma de credencial", () => {
  for (const text of ["10.2.3.4","172.16.0.1","172.31.255.2","192.168.1.1","127.0.0.1","localhost","service:8096","Bearer demonstration","ghp_"+"a".repeat(36),"sk-"+"b".repeat(40),"x".repeat(43),"access_token=example",'"client_secret":"example"',"-----BEGIN PRIVATE KEY-----"]) {
    assert.throws(()=>assertPublicArchitecture(text),text);
    const data = structuredClone(map);data.apps[0].connection_text=text;
    assert.throws(()=>architectureModel(data,catalog,site),text);
  }
  for (const url of ["http://public.example/","https://person:example@public.example/","https://10.0.0.1/","https://%31%30.0.0.1/","https://public.example/?token=example"]) {
    const data = structuredClone(map);data.apps[0].public_url=url;
    assert.throws(()=>architectureModel(data,catalog,site),url);
  }
  assert.throws(()=>architectureText("# Texto\n\n10.2.3.4"));
  assert.throws(()=>assertPublicArchitecture({client_secret:"short-example"}));
  assert.match(architectureText("# Texto\n\n| Dueño | Dato |\n| --- | --- |\n| <script> | Seguro |"), /&lt;script&gt;/);
});


test("Arquitectura por capas: los extremos existen, cada app tiene un nodo y Plane contiene sus módulos", () => {
  const model=architectureModel(map,catalog,site);
  assert.deepEqual(model.layers.map(l=>l.id),["personas","entradas","motor","fuera"]);
  assert.deepEqual(model.nodes.filter(n=>n.parent==="plane").map(n=>n.id),["piezas","recepcion"]);
  for(const edge of model.edges) for(const endpoint of [edge.from,edge.to]) assert.ok(model.nodes.some(n=>n.id===endpoint));
  for(const edit of [d=>d.edges[0].to="absent",d=>d.edges[0].from="absent",d=>d.edges.push(d.edges[0]),d=>d.nodes.push(d.nodes[0]),d=>d.nodes.find(n=>n.id==="piezas").app="plane",d=>d.nodes.find(n=>n.id==="piezas").parent="absent",d=>d.edges[0].label="Bearer example",d=>d.edges[0].type="direct-db",d=>d.nodes[0].row=NaN]) {
    const data=structuredClone(map);edit(data);assert.throws(()=>architectureModel(data,catalog,site));
  }
  assert.deepEqual(model.nodes.filter(n=>n.layer==="fuera").map(n=>n.id).sort(),["archivo-clickup","buzon","gateway","github","meta","walcu"]);
  for(const id of ["correo","vault","anuncios","crm","tableros","administracion"]) assert.equal(model.nodes.find(n=>n.id===id).layer,"entradas");
  assert.ok(!model.edges.some(e=>e.from==="vault"));
  const pairs=model.edges.map(e=>`${e.from}:${e.to}`);
  for(const pair of ["nexo:mcp","mcp:plane","meta:gateway","gateway:anuncios","walcu:crm","buzon:recepcion","claude:correo","correo:buzon","archivo-clickup:tableros","personas:vault","issues:github"]) assert.ok(pairs.includes(pair),pair);
  assert.ok(!pairs.includes("nexo:meta")&&!pairs.includes("nexo:walcu")&&!pairs.includes("issues:plane"));
});
