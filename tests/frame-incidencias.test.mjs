// Incidencias as a page of the new frame: /next/incidencias/ (oiksys-frame.v1, #952). The document is the frame's
// and the built issues.js runs here on a fake page, with no browser: what is asked, what is sent and what is said
// are checked by executing it. Today's /incidencias/ and the API of the module `issues` do not change.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { bff, ANA } from "../test-support/herramientas.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import { issuesPage } from "../src/render-frame-issues.mjs";
import ES from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { accessOf, authorIn, blocks, canRead, failure, inbox, nameOf, pagerSteps, project, ref, said, shown, splitBody } from "../public/_frame/v1/issues-model.js";

const PLANE = "empresa-ejemplo/plane", PORTAL = "empresa-ejemplo/portal";
const TEXTS = { down: "No responde.", failed: "No se pudo." };

test("el modelo: fallos, frases, filtro, paginador, pie del cuerpo y Markdown como bloques", () => {
  assert.deepEqual([401, 403, 0, undefined, 500, 503, 400, 409, 422].map(failure), ["ended", "denied", "down", "down", "down", "down", "failed", "failed", "failed"]);
  // Only a sentence of the module is shown; a code or nothing gets the page's own text.
  assert.equal(said(422, { error: "El título es obligatorio." }, TEXTS), "El título es obligatorio.");
  assert.deepEqual([said(503, { error: "unavailable" }, TEXTS), said(0, {}, TEXTS), said(400, { error: "bad_request" }, TEXTS), said(400, { error: { code: "x y" } }, TEXTS), said(502, null, TEXTS)],
    ["No responde.", "No responde.", "No se pudo.", "No se pudo.", "No responde."]);
  const names = { [PLANE]: "Plane" };
  assert.deepEqual([project(PLANE, names), project("a/otro", names), project(undefined, names), project("toString", names), ref({ repo: PLANE, number: 10 }, names)], ["Plane", "otro", "", "", "Plane #10"]);
  const items = [{ number: 1, state: "open" }, { number: 2, state: "closed" }, { number: 3, state: "unavailable" }];
  assert.deepEqual([shown(items, "open").map((i) => i.number), shown(items, "all").map((i) => i.number), shown(undefined, "all")], [[1], [1, 2, 3], []]);
  assert.deepEqual([pagerSteps(0, null), pagerSteps(0, 20), pagerSteps(20, 40), pagerSteps(10, null), pagerSteps(0, undefined)], [[], [["next", 20]], [["previous", 0], ["next", 40]], [["previous", 0]], []]);
  assert.deepEqual(splitBody("Qué pasa\n\n---\nCreada desde https://x por Ana Ruiz · 00000000-0000-4000-8000-000000000001."), { text: "Qué pasa", author: "Ana Ruiz", authorId: "00000000-0000-4000-8000-000000000001" });
  assert.deepEqual(splitBody("Otra\n---\nCreada desde x por ana@example.com."), { text: "Otra", author: "ana@example.com", authorId: null });
  assert.deepEqual([splitBody("Sin pie"), splitBody(null)], [{ text: "Sin pie", author: null, authorId: null }, { text: "", author: null, authorId: null }]);
  assert.deepEqual(blocks("Hola\nmundo\n\n## Pasos\n1. uno\n2. dos\n- a\n```\n<b>x</b>\n```\nfin"),
    [{ type: "p", text: "Hola\nmundo" }, { type: "h", text: "Pasos" }, { type: "ol", items: ["uno", "dos", "a"] }, { type: "code", text: "<b>x</b>" }, { type: "p", text: "fin" }]);
});

test("el modelo de quien administra: lectura, por compartir, acceso, nombres y a quién se comparte", () => {
  const grant = { repo: PLANE, number: 4 };
  assert.deepEqual([canRead({ admin: true, grants: [] }, grant), canRead({ admin: false, grants: [grant] }, grant), canRead({ admin: false, grants: [{ repo: PLANE, number: 5 }] }, grant), canRead(null, grant)], [true, true, false, false]);
  const admin = { users: [{ id: "a", label: "Ana", active: true, createRepos: [PLANE], grants: [{ repo: PLANE, number: 1 }] }, { id: "b", label: "Luis", active: true, createRepos: [], grants: [] }, { id: "c", label: "Eva", active: false, createRepos: [PLANE], grants: [] }],
    activity: [{ action: "issue.created", actor: "b", repo: PLANE, number: 3 }, { action: "issue.created", actor: "b", repo: PLANE, number: 3 }, { action: "issue.created", actor: "a", repo: PLANE, number: 1 },
      { action: "issue.created", actor: "fuera", repo: PLANE, number: 9 }, { action: "issue.grant", actor: "a", target: "b", repo: PLANE, number: 8 }] };
  // Once per author and incidence; not what its author already reads, nor of who is no longer there.
  assert.deepEqual(inbox(admin).map((entry) => [entry.actor, entry.number]), [["b", 3]]);
  assert.deepEqual(admin.users.map(accessOf), ["create", "read", "none"]);
  assert.deepEqual([nameOf("a", admin), nameOf("z", admin, [{ id: "z", display_name: "Zoe" }]), nameOf("nadie", admin), nameOf("a", null)], ["Ana", "Zoe", "nadie", "a"]);
  assert.deepEqual([authorIn(admin, { author: "Otra", authorId: "b" })?.id, authorIn(admin, { author: "Ana", authorId: null })?.id, authorIn(admin, { author: "Nadie", authorId: null }), authorIn(admin, { author: null }), authorIn(null, { author: "Ana" })], ["b", "a", null, null, null]);
});

test("el marcado: el documento del marco, sin estilos en línea ni el nombre a mano, con su guion", () => {
  const html = issuesPage({ site: { title: "x", issuesEnabled: true, issueProjects: { [PLANE]: "Plane" }, installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup: "<svg></svg>" });
  assert.match(html, /<body class="ok ok-work" data-ok-issues="1" data-ok-current="incidencias">\n<div class="ok-app">/);
  assert.match(html, /<h1 class="ok-h1">Incidencias<\/h1><p class="ok-lede">Pide algo en un proyecto y consulta las incidencias que te han compartido\.<\/p>/);
  assert.match(html, /<div data-ok-ix data-ok-projects="\{&quot;empresa-ejemplo\/plane&quot;:&quot;Plane&quot;\}" aria-busy="true"><div class="ok-state" role="status"><p>Comprobando tu acceso a Incidencias…<\/p>/);
  assert.equal(html.split("data-ok-ix").length - 1, 1);
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=|data-ix|class="[^"]*\b(?:ix|nx|ox)-/i);
  assert.ok(html.includes('src="/_frame/v1/issues.js"') && !html.includes("/incidencias.js") && !html.includes("/incidencias.css"));
});

test("/next/incidencias/ existe solo con el marco encendido y con sesión; /incidencias/ no cambia", async (t) => {
  assert.equal(PAGES.incidencias, "/next/incidencias/");
  const on = await bff(t, { construir: true, newFrame: true }), off = await bff(t, { construir: true });
  const cookie = await on.sesion(ANA);
  assert.equal((await off.pedir("/next/incidencias/", await off.sesion(ANA))).status, 404, "con el marco apagado no existe");
  const noSession = await on.pedir("/next/incidencias/", undefined, { redirect: "manual" });
  assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?next=%2Fnext%2Fincidencias%2F"]);
  const served = await on.pedir("/next/incidencias/", cookie);
  assert.equal(served.status, 200);
  const html = await served.text(), canonical = await (await on.pedir("/incidencias/", cookie)).text();
  // A page of the frame: its document and its own versioned script, nothing of today's page.
  assert.match(html, /<body class="ok ok-work" data-ok-issues="1" data-ok-current="incidencias">/);
  assert.doesNotMatch(html, /\{marca\}|\{MARCA\}|data-oiksys-shell|_shell\/v1|incidencias\.(?:js|css)|\sstyle=|<style/i);
  const src = /<script type="module" src="(\/_frame\/v1\/issues\.js\?v=[0-9a-f]{16})"/.exec(html)?.[1];
  assert.ok(src, "la página no carga issues.js versionado");
  const script = await (await on.pedir(src, cookie)).text();
  for (const path of ["./page.js", "./es.js", "./dom.js", "./issues-model.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  assert.equal((await on.pedir("/_frame/v1/issues-model.js", cookie)).status, 200);
  assert.doesNotMatch(script, /innerHTML|insertAdjacentHTML|outerHTML/, "el texto entra como texto");
  // Today's page is today's page: its rail in the markup, its script and its own addresses.
  assert.match(canonical, /data-chrome/);
  assert.ok(canonical.includes('href="/?next=%2Fincidencias%2F"') && canonical.includes('href="/#home"') && canonical.includes("/incidencias.js"));
});

// ── The built script on a fake page ─────────────────────────────────────────────────────────────────────────
const T = JSON.parse(JSON.stringify(ES.issues).replaceAll("{marca}", "OikSys").replaceAll("{MARCA}", "OIKSYS")), SENT = ES.issues.create.sent;
const CSRF = "csrf-de-la-sesion", session = { user: { id: "1", role: "paid", display_name: "Ana Nueva", is_guest: false }, capabilities: {}, csrf_token: CSRF };
const ME = { id: "1", label: "Ana Nueva", admin: false, createRepos: [PLANE, PORTAL], grants: [{ repo: PLANE, number: 12 }, { repo: PORTAL, number: 7 }] };
const ITEMS = [{ repo: PLANE, number: 12, title: "El tablero <b>no</b> guarda", state: "open" }, { repo: PORTAL, number: 7, title: "Falta exportar", state: "closed" }];

test("Incidencias en una página: la lista, enviar con CSRF, cada fallo, la sesión terminada y el doble envío", async (t) => {
  const dist = await tempDir(t, "frame-issues-dist-");
  await build(dist, { marca: "OikSys" });
  assert.ok((await readFile(join(dist, "next/incidencias/index.html"), "utf8")).includes("data-ok-ix"), "la página construida trae el sitio del guion");
  const before = globalThis.setInterval;
  t.after(() => { globalThis.setInterval = before; for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });

  // The page with its script started; `me` and `list` are what the first reads answer ([status, body]).
  async function opened({ me = [200, ME], list = [200, { items: ITEMS, nextOffset: null }] } = {}) {
    const copy = await tempDir(t, "frame-issues-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    // The 30 s refresh is kept for the test to run by hand; a dialog opens and closes as a browser's does.
    globalThis.setInterval = (fn) => { page.tick = fn; return 0; };
    const create = document.createElement;
    document.createElement = (tag) => Object.assign(create(tag), tag === "dialog" ? { open: false, showModal() { this.open = true; }, close() { this.open = false; this.fire("close"); } } : {});
    page.host = document.querySelector("[data-ok-ix]");
    // The names of the projects are the installation's: the page carries them (site.issueProjects).
    page.host.dataset.okProjects = JSON.stringify({ [PLANE]: "Plane", [PORTAL]: "OIKSYS" });
    page.calls = (path = "") => page.asked.filter((request) => request.url.startsWith("/api/issues/" + path));
    page.posts = () => page.calls().filter((request) => request.options.method === "POST");
    page.find = (is) => all(page.host, is).filter((node) => !hiddenUp(node, page.host));
    page.tags = (tag) => page.find((node) => node.tagName === tag);
    page.text = () => page.find((node) => node.children.length === 0).map((node) => node.textContent).filter(Boolean).join(" | ");
    page.alerts = () => page.find((node) => ["alert", "status"].includes(node.getAttribute("role"))).map((node) => node.textContent).filter(Boolean);
    page.button = (text) => page.tags("BUTTON").find((node) => node.textContent === text);
    page.control = (id) => all(page.host, (node) => node.id === id)[0];
    page.rows = () => page.find((node) => node.classes.has("ok-item")).map((node) => all(node, (inner) => inner.tagName === "B")[0]?.textContent);
    page.write = (title, body) => { page.control("ok-ix-title").value = title; page.control("ok-ix-body").value = body; return page.tags("FORM")[0].fire("submit"); };
    // A path that starts with «/» is a full address (who administers); the rest are under /api/issues/.
    page.answer = async (path, status, body) => { const request = (path.startsWith("/") ? page.asked.filter((one) => one.url === path) : page.calls(path)).findLast((one) => !one.done); assert.ok(request, `nadie ha pedido ${path}`); request.done = true; request.answer(status, body); await settled(); };
    await import(pathToFileURL(join(copy, "_frame/v1/issues.js")).href);
    await settled();
    assert.deepEqual(page.calls().map((request) => [request.url, request.options.credentials, request.options.method]), [["/api/issues/me", "same-origin", undefined]]);
    await page.answer("me", ...me);
    if (me[0] === 200 && me[1].grants.length && !me[1].admin) await page.answer("issues", ...list);
    return page;
  }
  const hiddenUp = (node, top) => { for (let at = node; at && at !== top; at = at.parent) if (at.hidden || (at.tagName === "DIALOG" && !at.open)) return true; return false; };

  await t.test("la lista: solo las abiertas, «Todas» las enseña todas, el texto entra como texto", async () => {
    const page = await opened();
    assert.equal(page.host.hasAttribute("aria-busy"), false);
    assert.deepEqual(page.calls("issues").map((request) => request.url), ["/api/issues/issues?offset=0"]);
    assert.deepEqual(page.rows(), ["El tablero <b>no</b> guarda"]);
    assert.match(page.text(), /^  \| 1 \| Abiertas \| Todas \| Plane #12  \| Abierta \| El tablero <b>no<\/b> guarda \| Ver/);
    page.button(T.filters.all).fire("click");
    await page.answer("issues", 200, { items: ITEMS, nextOffset: 20 });
    assert.deepEqual(page.rows(), ["El tablero <b>no</b> guarda", "Falta exportar"]);
    assert.match(page.text(), /OIKSYS #7  \| Cerrada \| Falta exportar/);
    assert.equal(page.button(T.filters.all).getAttribute("aria-pressed"), "true");
    // The pager asks the next 20; a list that fails says so and the form stays.
    page.button(T.pager.next).fire("click");
    assert.equal(page.calls("issues").at(-1).url, "/api/issues/issues?offset=20");
    await page.answer("issues", 502, { error: "unavailable" });
    assert.deepEqual([page.rows(), page.alerts()], [[], [T.listFailed]]);
    assert.ok(page.button(T.create.send), "el formulario sigue");
    assert.equal(page.text().includes("Incidencias de Ana Nueva"), true);
  });

  await t.test("vacío: sin nada compartido no se pide la lista y se dice; sin proyectos, no hay formulario", async () => {
    const page = await opened({ me: [200, { ...ME, grants: [], createRepos: [] }] });
    assert.deepEqual([page.calls("issues").length, page.rows()], [0, []]);
    assert.ok(page.text().includes(`${T.none[0]} | ${T.none[1]}`));
    assert.deepEqual([page.tags("FORM").length, page.text().includes(T.create.off), page.button(T.filters.all)], [0, true, undefined]);
  });

  await t.test("enviar: un POST con el CSRF y lo escrito; dos clics envían una vez; se dice la referencia y el formulario se vacía", async () => {
    const page = await opened();
    assert.equal(page.control("ok-ix-repo").value, PLANE);
    page.control("ok-ix-repo").value = PORTAL;
    page.write("Nueva sintética", "Qué ocurre");
    page.write("Nueva sintética", "Qué ocurre");
    await settled();
    const send = page.tags("BUTTON").find((node) => node.getAttribute("type") === "submit");
    assert.deepEqual([page.posts().length, send.disabled, send.textContent, page.tags("FORM")[0].getAttribute("aria-busy")], [1, true, T.create.sending, "true"]);
    const [post] = page.posts(), { requestId, ...written } = JSON.parse(post.options.body);
    assert.deepEqual([post.url, post.options.credentials, post.options.cache, post.options.headers], ["/api/issues/create", "same-origin", "no-store", { "Content-Type": "application/json", "X-CSRF-Token": CSRF }]);
    assert.deepEqual(written, { repo: PORTAL, title: "Nueva sintética", body: "Qué ocurre" });
    assert.match(requestId, /^[0-9a-f-]{36}$/);
    await page.answer("create", 200, { repo: PORTAL, number: 10 });
    assert.deepEqual(page.alerts(), [SENT("OIKSYS #10")]);
    assert.deepEqual([page.control("ok-ix-title").value, page.control("ok-ix-body").value, send.disabled, send.textContent, page.tags("FORM")[0].hasAttribute("aria-busy")], ["", "", false, T.create.send, false]);
    // The next one is another request.
    page.write("Otra", "");
    assert.notEqual(JSON.parse(page.posts()[1].options.body).requestId, requestId);
  });

  await t.test("fallo al enviar: se dice con la frase del módulo o la propia, lo escrito sigue y reintentar repite la misma petición", async () => {
    const page = await opened();
    page.write("No se pierde", "Ni esto");
    await page.answer("create", 502, { error: "GitHub no ha respondido. Vuelve a intentarlo." });
    assert.deepEqual(page.alerts(), [`GitHub no ha respondido. Vuelve a intentarlo.${T.create.kept}${ES.frame.retry}`]);
    const send = page.button(T.create.send);
    assert.deepEqual([page.control("ok-ix-title").value, page.control("ok-ix-body").value, send.disabled], ["No se pierde", "Ni esto", false]);
    assert.ok(page.tags("BUTTON").some((node) => node.textContent === ES.frame.retry && node.getAttribute("type") === "submit"), "un botón para reintentar dentro del formulario");
    assert.doesNotMatch(page.text(), /Tu sesión ha terminado/);
    // A code, not a sentence: never shown as it is. The retry carries the same request id.
    page.tags("FORM")[0].fire("submit");
    await page.answer("create", 503, { error: "unavailable" });
    assert.deepEqual(page.alerts(), [`${T.notAnswering}${T.create.kept}${ES.frame.retry}`]);
    page.tags("FORM")[0].fire("submit");
    page.calls("create").at(-1).fail();
    await settled();
    assert.deepEqual(page.alerts(), [`${T.notAnswering}${T.create.kept}${ES.frame.retry}`]);
    page.tags("FORM")[0].fire("submit");
    await page.answer("create", 400, { error: "bad_request" });
    assert.deepEqual(page.alerts(), [`${T.refused}${T.create.kept}${ES.frame.retry}`]);
    const sent = page.posts().map((request) => JSON.parse(request.options.body));
    assert.deepEqual([sent.length, new Set(sent.map((one) => one.requestId)).size, sent.at(-1).title], [4, 1, "No se pierde"]);
  });

  await t.test("la sesión termina al enviar: se dice, no queda nada que usar y nada se vuelve a pedir", async () => {
    const page = await opened();
    const form = page.tags("FORM")[0];
    page.write("Algo", "");
    await page.answer("create", 401, {});
    assert.equal(page.text(), `${ES.frame.noSession} | ${ES.frame.again}`);
    assert.deepEqual(page.tags("A").map((node) => node.getAttribute("href")), [location.pathname]);
    assert.deepEqual([page.tags("FORM").length, page.tags("BUTTON").length], [0, 0]);
    const asked = page.asked.length;
    form.fire("submit");
    page.tick();
    await settled();
    assert.equal(page.asked.length, asked);
  });

  await t.test("la lectura: 401 es la sesión terminada, 403 dice por qué, sin respuesta se puede reintentar; el refresco no repite la lista si nada cambió", async () => {
    const ended = await opened({ me: [401, {}] });
    assert.equal(ended.text(), `${ES.frame.noSession} | ${ES.frame.again}`);
    // Without names (an older BFF answers 404), the module's own sentence stays.
    const denied = await opened({ me: [403, { error: "Tu cuenta no tiene acceso. Pídelo." }] });
    await denied.answer("/api/bff/v1/administrators", 404, { error: { code: "not_found" } });
    assert.equal(denied.text(), `${T.denied[0]} | Tu cuenta no tiene acceso. Pídelo.`);
    const down = await opened({ me: [503, { error: "unavailable" }] });
    assert.equal(down.text(), `${T.down[0]} | ${T.down[1]} | ${ES.frame.retry}`);
    down.button(ES.frame.retry).fire("click");
    assert.equal(down.host.getAttribute("aria-busy"), "true");
    await down.answer("me", 200, ME);
    await down.answer("issues", 200, { items: ITEMS, nextOffset: null });
    assert.deepEqual(down.rows(), ["El tablero <b>no</b> guarda"]);
    // The 30 s refresh reads `me` again; the list only when what is shared changed.
    down.tick();
    await settled();
    await down.answer("me", 200, ME);
    assert.equal(down.calls("issues").length, 1);
    down.tick();
    await settled();
    await down.answer("me", 200, { ...ME, grants: [ME.grants[0]] });
    assert.equal(down.calls("issues").length, 2);
  });

  await t.test("sin acceso: nombra a quien administra, una sola vez; el refresco no repite el aviso", async () => {
    const page = await opened({ me: [403, { error: "Tu cuenta no tiene acceso a Incidencias. Contacta con el administrador." }] });
    // The names are read before the state is painted: until they come, nothing is said.
    assert.deepEqual(page.alerts(), []);
    await page.answer("/api/bff/v1/administrators", 200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana" }, { name: "Luis" }] });
    assert.deepEqual(page.alerts(), [`${T.denied[0]}Pide acceso a Ana o Luis.`]);
    const shownNow = page.host.children[0];
    // The 30 s refresh is denied again: the same alert stays (nothing announced again) and the names are not asked again.
    page.tick();
    await settled();
    await page.answer("me", 403, { error: "Tu cuenta no tiene acceso a Incidencias. Contacta con el administrador." });
    assert.equal(page.host.children[0], shownNow);
    assert.equal(page.asked.filter((request) => request.url === "/api/bff/v1/administrators").length, 1);
    // Access given meanwhile: the page itself replaces the alert.
    page.tick();
    await settled();
    await page.answer("me", 200, ME);
    await page.answer("issues", 200, { items: ITEMS, nextOffset: null });
    assert.deepEqual(page.rows(), ["El tablero <b>no</b> guarda"]);
  });

  await t.test("sin servicio: el refresco no repite el aviso; «Reintentar» que vuelve a fallar responde una vez y deja el foco en el botón", async () => {
    const page = await opened({ me: [503, { error: "unavailable" }] });
    const first = page.host.children[0];
    page.tick();
    await settled();
    await page.answer("me", 503, { error: "unavailable" });
    assert.equal(page.host.children[0], first, "el refresco deja el mismo aviso");
    page.button(ES.frame.retry).fire("click");
    await settled();
    await page.answer("me", 503, { error: "unavailable" });
    assert.notEqual(page.host.children[0], first, "el reintento responde con un aviso nuevo");
    assert.equal(page.active, page.button(ES.frame.retry), "el foco sigue en «Reintentar»");
    assert.equal(page.host.getAttribute("aria-busy"), null);
  });

  await t.test("el detalle: se pide esa incidencia, el Markdown entra como texto y un fallo se dice en la página", async () => {
    const page = await opened();
    page.button(T.see).fire("click");
    assert.equal(page.calls("issue?").at(-1).url, `/api/issues/issue?repo=${encodeURIComponent(PLANE)}&number=12`);
    await page.answer("issue?", 200, { title: "Título <i>x</i>", state: "open", body: "Hola <script>\n\n- uno\n\n---\nCreada desde x por Ana Ruiz." });
    const dialog = page.tags("DIALOG").find((node) => node.open);
    assert.ok(dialog, "el detalle está abierto");
    assert.match(dialog.textContent, /^Plane #12Título <i>x<\/i>.*Abierta · Enviada desde OikSys por Ana RuizHola <script>uno$/);
    page.button(T.see).fire("click");
    await page.answer("issue?", 404, { error: "Esa incidencia ya no existe." });
    assert.deepEqual([page.tags("DIALOG").some((node) => node.open), page.alerts()], [false, ["Esa incidencia ya no existe."]]);
  });
});
