// The two stand-in pages of the shell for a person who uses the new frame (oiksys-frame.v1, «The stand-in pages»):
// «no disponible» is a module-shaped page the bridge reaches, with the frame's sheet beside the v1 notice;
// «sin acceso» is today's document plus one script that does nothing without the mark.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { bff, ANA } from "../test-support/herramientas.mjs";
import { fakePage } from "../test-support/fake-page.mjs";
import { layout } from "../src/render.mjs";
import { forbiddenBody, unavailableBody } from "../src/rail.mjs";
import { forbiddenPage, unavailablePage } from "../src/render-stand-in.mjs";
import T from "../public/_frame/v1/es.js";

const TAG = '<script type="module" src="/_frame/v1/denied.js"></script>\n';
const scripts = (html) => [...html.matchAll(/<script[^>]*src="([^"?]+)/g)].map((m) => m[1]);

test("«no disponible»: página con forma de módulo, con la hoja del marco oculta junto al aviso v1", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true }), cookie = await f.sesion(ANA);
  const answer = await f.pedir("/_shell/no-disponible/ads/", cookie), html = await answer.text();
  assert.equal(answer.status, 200, "el código lo pone el proxy; el BFF sigue sirviendo la página");
  // The host of the rail with no rail in the markup: /_shell/v1/shell.js paints the v1 rail or calls the bridge.
  assert.match(html, /<body class="nx ox" data-oiksys-module="ads">\n<div class="ox-app" data-oiksys-shell>\n<div class="ox-main">\n<main class="ok ok-standin">/);
  assert.deepEqual(scripts(html), ["/_shell/v1/pre.js", "/_shell/v1/shell.js"]);
  assert.doesNotMatch(html, /data-chrome|class="ox-rail|\sstyle=|<style|\son[a-z]+=|\{marca\}|\{MARCA\}|\{name\}/i);
  for (const sheet of ["/styles.css", "/nexo-ui.css", "/_shell/v1/shell.css", "/paginas.css"]) assert.ok(html.includes(`href="${sheet}?v=`), sheet);
  // The frame's sheet (the v1 /paginas.css hides it, frame.css shows it): one sentence and the two ways out.
  const sheet = html.match(/<section class="ok-sheet" aria-labelledby="ok-standin-title">[\s\S]*?<\/section>/)?.[0] ?? "";
  assert.match(sheet, /<h1 class="ok-outside-title" id="ok-standin-title">Anuncios no está disponible ahora<\/h1>/);
  assert.match(sheet, /<a class="ok-btn is-primary" href="\/anuncios\/">Reintentar<\/a><a class="ok-btn" href="\/next\/">Volver a Inicio<\/a>/);
  assert.match(sheet, /<a class="ok-link" href="\/next\/incidencias\/">avísalo en Incidencias<\/a>/);
  assert.doesNotMatch(sheet, /ox-|class="btn|href="\/#home"|href="\/incidencias\//);
  // The v1 notice is the one of always, after the sheet, with its own addresses.
  const section = { id: "ads", label: "Anuncios", href: "/anuncios/" };
  const page = unavailablePage({ section, site: { issuesEnabled: true } });
  assert.ok(page.includes(`</section>\n${unavailableBody(section, { issuesEnabled: true })}\n</main>`));
  assert.match(html, /<h1 id="ox-down-title">Anuncios no está disponible ahora<\/h1>/);
  assert.match(html, /<a class="btn" href="\/anuncios\/">Reintentar<\/a><a class="btn btn-outline" href="\/#home">Ir a Inicio<\/a>/);
  // Without Incidencias in the installation neither notice offers it.
  assert.doesNotMatch(unavailablePage({ section, site: {} }), /incidencias/i);
  // A name is text, never markup.
  assert.doesNotMatch(unavailablePage({ section: { ...section, label: "<b>x</b>" }, site: {} }), /<b>x/);

  // The v1 stylesheet hides the sheet with less weight than frame.css shows it, whatever the order they load in;
  // and with frame.css the v1 notice goes, only inside `.ok.ok-standin`.
  assert.match(await readFile(join(f.dist, "paginas.css"), "utf8"), /\n\.ok-standin > \.ok-sheet \{ display: none; \}/);
  const css = await readFile(join(f.dist, "_frame/v1/bridge.all.css"), "utf8");
  assert.match(css, /\.ok\.ok-standin > \.ok-sheet \{ display: block; \}/);
  assert.match(css, /\.ok\.ok-standin > \.ox-down \{ display: none; \}/);
});

test("«sin acceso»: el documento de hoy más una etiqueta de script, también para el invitado", async (t) => {
  const section = { id: "crm", label: "CRM", href: "/crm/" }, logo = "<svg></svg>", site = { title: "x" };
  const today = layout({ title: "CRM · Sin acceso · Empresa Ejemplo {MARCA}", body: forbiddenBody(section), logo, site, team: false });
  const page = forbiddenPage({ section, logo, site });
  assert.equal(page.split(TAG).length, 2, "la etiqueta, una vez");
  assert.equal(page.replace(TAG, ""), today, "nada más cambia en el documento");
  assert.ok(page.indexOf(TAG) < page.indexOf("</head>"));

  const f = await bff(t, { construir: true, newFrame: true });
  const html = await (await f.pedir("/_shell/sin-acceso/crm/", await f.sesion(ANA))).text();
  assert.match(html, /<title>CRM · Sin acceso · /, "de donde denied.js lee el nombre del módulo");
  assert.ok(scripts(html).includes("/_frame/v1/denied.js"));
  assert.doesNotMatch(html, /ok-standin|ok-sheet|data-oiksys-shell|_shell\/v1\/shell/);
  // The script is public (a guest and a person without a session get it) and is one file until the mark is found.
  const script = await f.pedir("/_frame/v1/denied.js");
  assert.equal(script.status, 200);
  const source = await script.text();
  assert.doesNotMatch(source, /^import\s/m, "sin importaciones estáticas: sin la marca no se pide nada más");
});

test("denied.js: sin la marca no pide ni toca nada; con ella, solo una persona del equipo llega al puente", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true });
  // denied.js has no import or export of its own: outside a package Node would take it for CommonJS and run it once.
  await writeFile(join(f.dist, "package.json"), '{ "type": "module" }');
  const script = pathToFileURL(join(f.dist, "_frame/v1/denied.js")).href;
  const built = (await import(pathToFileURL(join(f.dist, "_frame/v1/es.js")).href)).default.standIn;
  assert.match(await readFile(join(f.dist, "_frame/v1/shell.js"), "utf8"), /export const FRAME_MARK = "ok:frame";/);
  const dump = (node) => (typeof node === "string" ? node : [node.tag, Object.fromEntries(node.attrs), node.nodes.map(dump)]);
  let run = 0;
  async function open({ mark, frame = 200, user = { id: "1", is_guest: false }, session = 200, title = "CRM · Sin acceso · Empresa Ejemplo OIKSYS", header = true }) {
    let during = null;
    const page = fakePage(t, { path: "/_shell/sin-acceso/crm/", respond: (request) => {
      if (request.path === "/next/") return frame === "red" ? Promise.reject(new TypeError("fetch failed")) : { status: frame };
      if (request.path === "/auth/session") return { status: session, body: { user } };
      // The bridge's own first question: by now the page has the shape the bridge needs. It is told «no».
      if (request.path.endsWith("/frame.json")) { during = dump(page.document.documentElement); return { status: 404 }; }
      throw new Error("unexpected request " + request.path);
    } });
    const head = page.create("head");
    page.document.documentElement.prepend(head);
    Object.assign(page.document, { head, title });
    page.body.className = "nx";
    if (header) page.body.append(page.create("header", { class: "top" }, page.create("a", { href: "/" })));
    page.body.append(page.create("main", {}, page.create("section", { class: "ox-down" }, page.create("h1", {}, "CRM es solo para el equipo"))), page.create("div", { class: "nx-toasts" }));
    const before = dump(page.document.documentElement);
    const storage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (key) => { if (mark === "blocked") throw new Error("blocked"); return key === "ok:frame" ? mark : null; }, setItem() {}, removeItem() {} } });
    try { await import(script + "?run=" + ++run); await page.settle(); await page.settle(); }
    finally { if (storage) Object.defineProperty(globalThis, "localStorage", storage); else delete globalThis.localStorage; }
    assert.deepEqual(dump(page.document.documentElement), before, "la página queda como estaba");
    return { asked: page.requests.map((r) => r.method + " " + r.path.replace(/^.*\/_frame\/v1\//, "")), during };
  }
  // No mark (a guest, or a person of the team on the v1 frame): not one request, not one change.
  assert.deepEqual(await open({ mark: null }), { asked: [], during: null });
  assert.deepEqual(await open({ mark: "blocked" }), { asked: [], during: null });
  // A stale mark, the frame not answering, no session, a guest: asked in that order, and the page is not touched.
  assert.deepEqual(await open({ mark: "next", frame: 404 }), { asked: ["HEAD /next/"], during: null });
  assert.deepEqual(await open({ mark: "next", frame: "red" }), { asked: ["HEAD /next/"], during: null });
  assert.deepEqual(await open({ mark: "next", session: 401 }), { asked: ["HEAD /next/", "GET /auth/session"], during: null });
  assert.deepEqual(await open({ mark: "next", user: { id: "2", is_guest: true } }), { asked: ["HEAD /next/", "GET /auth/session"], during: null });
  assert.deepEqual(await open({ mark: "next", user: null }), { asked: ["HEAD /next/", "GET /auth/session"], during: null });

  // A person of the team with the mark: the page takes the shape of a module page and the bridge is called. Here
  // the bridge cannot put the rail, so everything is taken back (checked inside open()).
  const team = await open({ mark: "next" });
  assert.deepEqual(team.asked.slice(0, 2), ["HEAD /next/", "GET /auth/session"]);
  assert.deepEqual(team.asked.slice(2).sort(), ["GET /auth/session", "GET frame.json"], "lo que pregunta el puente");
  const [, , [head, body]] = team.during;
  assert.deepEqual(head, ["head", {}, [["link", { rel: "stylesheet", href: "/_shell/v1/shell.css" }, []]]]);
  assert.equal(body[1].class, "nx ox");
  const [host, toasts] = body[2];
  assert.equal(body[2].length, 2, "la cabecera pública se quita");
  assert.deepEqual([host[0], host[1], toasts[1]], ["div", { class: "ox-app", "data-oiksys-shell": "" }, { class: "nx-toasts" }]);
  const [column] = host[2], [main] = column[2], [sheet, notice] = main[2];
  assert.deepEqual([column[1], main[0], main[1]], [{ class: "ox-main" }, "main", { class: "ok ok-standin" }]);
  assert.equal(notice[1].class, "ox-down", "el aviso v1 sigue en el documento: frame.css lo oculta");
  assert.deepEqual(sheet.slice(0, 2), ["section", { class: "ok-sheet", "aria-labelledby": "ok-standin-title", hidden: "" }]);
  const [state] = sheet[2], [title, text, actions] = state[2];
  assert.deepEqual(title, ["h1", { class: "ok-outside-title", id: "ok-standin-title" }, ["No tienes permiso para entrar en CRM"]]);
  assert.deepEqual(text, ["p", {}, [built.denied.text[0]]]);
  assert.doesNotMatch(built.denied.text[0], /\{marca\}/);
  assert.deepEqual(actions[2], [["a", { class: "ok-btn is-primary", href: "/next/" }, ["Volver a Inicio"]]]);
  assert.equal(T.standIn.denied.text.length, 1);

  // A title that is not the build's: the sentence without a name. And a page with no public header is not broken.
  const other = await open({ mark: "next", title: "Otra cosa", header: false });
  assert.equal(other.during[2][1][2][0][2][0][2][0][2][0][2][0][2][0][2][0], "No tienes permiso para entrar aquí");
});
