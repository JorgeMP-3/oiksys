import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "../test-support/build.mjs";
import { architectureModel, assertPublicArchitecture } from "../src/architecture.mjs";
import { architectureText, diagramWide } from "../src/render-architecture.mjs";
import { connectionsText } from "../src/render-help.mjs";
import { withNames } from "../src/product-name.mjs";
import { assertCspSafeHtml } from "../src/csp.mjs";
import { esc } from "../src/render.mjs";
import { installationText } from "../src/installation.mjs";
import { tempDir } from "../test-support/tmp.mjs";

// The content is read as the build reads it: with the name of the product and the addresses of the installation.
const readJson = async name => JSON.parse(installationText(withNames(await readFile(new URL(`../content/${name}`, import.meta.url), "utf8"))));
const apps = await readJson("apps.json"), map = await readJson(apps[0].architecture), site = JSON.parse(await readFile(new URL("../deploy/example/site.json", import.meta.url), "utf8"));
const catalog = [...apps, await readJson("incidencias.json")];

test("Architecture: each application has a node in the drawing and in the words, and a card with the link to its sheet", async t => {
  const out = await tempDir(t, "architecture-"); await build(out);
  const html = await readFile(join(out, "next/conexiones/index.html"), "utf8"), model = architectureModel(map, catalog, site);
  for (const app of model.apps) {
    assert.equal(html.split(`id="app-${app.id}"`).length - 1, 1, app.id);
    // The card says what only this page tells: where it is, its data and how it connects.
    const card = html.slice(html.indexOf(`id="app-${app.id}"`), html.indexOf("</article>", html.indexOf(`id="app-${app.id}"`)));
    assert.ok(card.includes(`href="/next/aplicaciones/#app-${app.id}"`), `${app.id}: leads to its sheet`);
    assert.ok(!card.includes(esc(app.what)), `${app.id}: the long description is on its sheet`);
    for (const source of app.data_sources) assert.ok(card.includes(esc(source)), `${app.id}: ${source}`);
    for (const method of app.connections) assert.ok(card.includes(esc(method)), `${app.id}: ${method}`);
  }
  const words = html.slice(html.indexOf('<div class="ok-dg-tall">'), html.indexOf("<figcaption"));
  for (const node of model.nodes) {
    assert.ok(html.includes(`data-architecture-node="${node.id}"`), node.id);
    assert.ok(words.includes(`<a href="#${node.target}" aria-label="Ver ${esc(node.name)}">`), `${node.id} in words`);
    assert.ok(html.includes(`id="${node.target}"`), `${node.id}: its link leads somewhere`);
  }
  assert.doesNotMatch(words, /<(?:svg|path|line|polyline)\b/);
  // The table of owners: on a phone each row is a card, and each fact carries the name of its column.
  const table = html.slice(html.indexOf("<table", html.indexOf('id="que-vive-donde"')), html.indexOf("</table>", html.indexOf('id="que-vive-donde"')));
  const columns = [...table.matchAll(/<th scope="col" role="columnheader">([^<]+)<\/th>/g)].map(m => m[1]);
  assert.ok(columns.length >= 3);
  for (const row of table.split('<tr role="row">').slice(2)) assert.deepEqual([...row.matchAll(/<td role="cell" data-ok-label="([^"]+)">/g)].map(m => m[1]), columns.slice(1));
  assertPublicArchitecture(map); assertPublicArchitecture(model);
  assertCspSafeHtml(html, "next/conexiones/index.html");
  const svg = diagramWide(model);
  for (const edge of model.edges) assert.ok(svg.includes(`data-architecture-edge="${edge.from}:${edge.to}"`));
  assert.match(svg, /data-architecture-engine="plane"/);
  assert.match(svg, /Trae los anuncios y sus métricas/);
  assert.match(svg, /marker-end=/);
});

test("Architecture in Ayuda: every part, every connection and every owner of the page of before, at the same addresses", async t => {
  const out = await tempDir(t, "architecture-help-"); await build(out);
  const text = installationText(withNames(await readFile(new URL("../content/what-lives-where.md", import.meta.url), "utf8")));
  const model = architectureModel(map, catalog, site), html = connectionsText({ model, text });
  const before = await readFile(join(out, "next/conexiones/index.html"), "utf8"), help = await readFile(join(out, "next/guias/index.html"), "utf8");
  for (const page of [before, help]) assert.doesNotMatch(page, /\bWebs\b|Vista sirve los archivos/);
  assert.ok(help.includes(`<template data-ok-connections>${html}</template>`));
  assertCspSafeHtml(help, "next/guias/index.html");
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length);
  for (const [, id] of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(id), `#${id} leads somewhere`);
  for (const node of model.nodes) {
    const own = html.slice(html.indexOf(`<li id="${node.target}"`), html.indexOf("\n", html.indexOf(`<li id="${node.target}"`)));
    for (const said of [node.name, node.sub, node.what]) assert.ok(own.includes(esc(said)), `${node.id}: ${said}`);
    assert.equal([...own.matchAll(/href="#/g)].length, model.edges.filter(edge => [edge.from, edge.to].includes(node.id)).length, node.id);
    const app = model.apps.find(one => one.id === node.app);
    for (const said of app ? [app.public_url, ...app.data_sources, ...app.connections.map(type => type === "sync" ? "sincronización" : type)] : []) assert.ok(own.includes(esc(said)), `${node.id}: ${said}`);
  }
  assert.doesNotMatch(html, /\bsync\b/, "what the team reads is in Spanish");
  // The owners: each cell of the table of before, with the name of its column.
  const where = html.slice(html.indexOf('id="que-vive-donde"')), cells = [...before.matchAll(/<td role="cell" data-ok-label="([^"]+)">([^<]+)<\/td>/g)];
  assert.ok(cells.length > 10);
  for (const [, column, said] of cells) assert.ok(where.includes(`<small>${column}</small><p>${said}</p>`), said);
  for (const [, said] of before.slice(before.indexOf('id="que-vive-donde"')).matchAll(/<p>([\s\S]*?)<\/p>/g)) assert.ok(where.includes(said), said.slice(0, 60));
});

test("Architecture: adding, removing or duplicating an app cannot leave the map incomplete", () => {
  const missing = structuredClone(map);missing.apps.pop();
  assert.throws(()=>architectureModel(missing,catalog,site));
  const duplicate = structuredClone(map);duplicate.apps.push(duplicate.apps[0]);
  assert.throws(()=>architectureModel(duplicate,catalog,site));
  assert.throws(()=>architectureModel(map,[...catalog,{id:"new-app"}],site));
  const invalid = structuredClone(map);invalid.apps[0].connections=["direct-db"];
  assert.throws(()=>architectureModel(invalid,catalog,site));
});

test("Architecture: rejects private IPs, ports and strings shaped like a credential", () => {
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


test("Architecture by layers: the ends exist, each app has a node and Plane contains its modules", () => {
  const model=architectureModel(map,catalog,site);
  assert.deepEqual(model.layers.map(l=>l.id),["personas","entradas","motor","fuera"]);
  assert.deepEqual(model.nodes.filter(n=>n.parent==="plane").map(n=>n.id),["piezas","recepcion"]);
  for(const edge of model.edges) for(const endpoint of [edge.from,edge.to]) assert.ok(model.nodes.some(n=>n.id===endpoint));
  for(const edit of [d=>d.edges[0].to="absent",d=>d.edges[0].from="absent",d=>d.edges.push(d.edges[0]),d=>d.nodes.push(d.nodes[0]),d=>d.nodes.find(n=>n.id==="piezas").app="plane",d=>d.nodes.find(n=>n.id==="piezas").parent="absent",d=>d.edges[0].label="Bearer example",d=>d.edges[0].type="direct-db",d=>d.nodes[0].row=NaN]) {
    const data=structuredClone(map);edit(data);assert.throws(()=>architectureModel(data,catalog,site));
  }
  assert.deepEqual(model.nodes.filter(n=>n.layer==="fuera").map(n=>n.id).sort(),["archivo-clickup","buzon","client-crm","gateway","github","meta"]);
  for(const id of ["correo","vault","anuncios","crm","tableros","administracion"]) assert.equal(model.nodes.find(n=>n.id===id).layer,"entradas");
  assert.ok(!model.edges.some(e=>e.from==="vault"));
  const pairs=model.edges.map(e=>`${e.from}:${e.to}`);
  for(const pair of ["nexo:mcp","mcp:plane","meta:gateway","gateway:anuncios","client-crm:crm","buzon:recepcion","claude:correo","correo:buzon","archivo-clickup:tableros","personas:vault","issues:github"]) assert.ok(pairs.includes(pair),pair);
  assert.ok(!pairs.includes("nexo:meta")&&!pairs.includes("nexo:client-crm")&&!pairs.includes("issues:plane"));
});
