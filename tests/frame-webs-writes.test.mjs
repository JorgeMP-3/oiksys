// Webs in the frame (/next/webs/): the built adapter (/_frame/v1/webs.js) mounting the built screen
// (/webs.js) on a fake page, without a browser. What it proves: the write controls follow the capabilities, every
// write leaves through the adapter with the CSRF token of the session, and a 401 takes the screen away for good.
// Synthetic people, sites, keys and files only.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { cp, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { fakePage, later } from "../test-support/fake-page.mjs";

const CSRF = "synthetic-csrf-token", KEY = "synthetic-publish-key";
const SESSION = { user: { id: "00000000-0000-4000-8000-000000000002", display_name: "Persona Sintética", role: "paid", is_guest: false, projects: [] }, csrf_token: CSRF, capabilities: {}, workspace: { slug: "demo" } };
const MATRIX = { sections: [{ id: "home", label: "Inicio", icon: "home" }], roles: [{ id: "paid", label: "Paid Media", access: { home: "full" } }] };
const WEB = { slug: "demo", name: "Sitio sintético", project_id: null, source: { type: "upload" } };
const VERSION = { label: "v1", state: "propuesta", created_at: "2026-11-01T10:00:00Z", source: { type: "upload", ref: "" }, size_bytes: 100, preview_url: "https://vista.oiksys.example/demo/v1/" };
const PERMISSIONS = Object.fromEntries(["read", "create", "publish", "decide"].map((action) => [action, { all_internal: action === "read", roles: ["studio"], user_ids: [] }]));
const READER = { can_read: true };
const OWNER = { can_read: true, can_add: true, can_admin: true, can_upload: true, can_publish: true, can_decide: true };
// The write controls of the screen, by the text the person sees (tests/webs-ui.test.mjs uses the same names).
const WRITE_CONTROLS = ["Añadir web", "Administrar Webs", "Publicar versión", "Gestionar clave de publicación", "Confirmar decisión", "Crear web", "Generar clave e invalidar la anterior", "Revocar clave actual", "Guardar permisos y aviso"];

// The Webs API as the screen reads it, for a person with these capabilities. `override` answers first when it
// returns something: a 401, or a promise the test resolves later.
function backend(capabilities) {
  // The portal's 401 is a session that has ended, and it says so when asked.
  let over = false;
  const api = { override: () => undefined, answer(request) {
    const [path] = request.path.split("?"), route = `${request.method} ${path}`;
    const known = {
      "GET /auth/session": SESSION, "GET /roles.json": MATRIX,
      "GET /api/webs": { webs: [WEB], capabilities },
      "GET /api/webs/demo": { web: WEB, versions: [VERSION], capabilities },
      "GET /api/webs/demo/versions/v1": { version: VERSION, decisions: [], capabilities },
      "GET /api/webs/admin": { revision: 7, permissions: PERMISSIONS, storage_warning_bytes: 5_000_000_000, storage: { used_bytes: 100, warning_bytes: 5_000_000_000, warning: false }, audit: [], capabilities },
      "POST /api/webs": { web: WEB, publish_token: KEY },
      "POST /api/webs/demo/ingest": {},
      "POST /api/webs/demo/publish-token": { publish_token: KEY },
      "DELETE /api/webs/demo/publish-token": {},
      "POST /api/webs/demo/versions/v1/decisions": {},
      "PUT /api/webs/admin": {},
    }[route];
    if (over && path === "/auth/session") return { status: 401 };
    const answer = api.override(request) ?? (known ? { body: known } : { status: 404, body: { error: { code: "not_found" } } });
    Promise.resolve(answer).then(({ status }) => { over ||= status === 401; });
    return answer;
  } };
  return api;
}

// One build for the whole file, in a folder that the file's own after removes (tempDir, as every test folder).
const buildRoot = await tempDir({ after }, "frame-webs-build-");
let built;
async function buildOnce() {
  await build(join(buildRoot, "dist"));
  return join(buildRoot, "dist");
}
// The page /next/webs/ as far as the frame and the adapter need it, running its own copy of the built scripts
// (modules are cached by address). The screen is the built one; a thin module in front of it only hands the test
// what the adapter gave to mountWebs (`adapter`) and what mountWebs returned (`adapter.screen`).
async function websPage(t, capabilities, search = "") {
  const dist = await (built ??= buildOnce());
  const copy = await tempDir(t, "frame-webs-");
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  for (const file of ["webs.js", "display-dates.js", "es.js"]) await cp(join(dist, file), join(copy, file));
  await rename(join(copy, "webs.js"), join(copy, "webs-screen.js"));
  await writeFile(join(copy, "webs.js"), 'import { mountWebs as mount } from "./webs-screen.js";\nexport function mountWebs(options) { const screen = mount(options); globalThis.websMounted({ ...options, screen }); return screen; }\n');

  const api = backend(capabilities), page = fakePage(t, { path: "/next/webs/", respond: (request) => api.answer(request) });
  location.search = search;
  const host = page.create("div", { class: "ok-webs", "data-ok-webs": "", "aria-busy": "true" });
  page.body.setAttribute("data-ok-current", "webs");
  page.body.append(
    page.create("aside", { id: "ok-rail" }, page.create("div", { "data-ok-menu": "", "aria-busy": "true" }), page.create("div", { "data-ok-menu-foot": "" }),
      page.create("a", { "data-ok-me": "", href: "/next/perfil/" }, page.create("span", { "data-ok-initials": "" }), page.create("span", { "data-ok-name": "" }), page.create("span", { "data-ok-role": "" }))),
    page.create("div", { class: "ok-scrim" }),
    page.create("div", { class: "ok-main" }, page.create("button", { "data-ok-rail-open": "" }), page.create("main", { id: "ok-main" }, host)));
  let adapter = null;
  globalThis.websMounted = (mounted) => { adapter = mounted; };
  t.after(() => { delete globalThis.websMounted; });
  await import(pathToFileURL(join(copy, "_frame/v1/webs.js")).href);
  await page.settle();
  assert.ok(adapter, "the adapter has mounted the screen");
  const texts = (tag) => host.querySelectorAll(tag).map((node) => node.textContent);
  return { ...page, api, host, adapter, settle: page.settle, texts,
    writes: () => page.requests.filter((request) => request.method !== "GET"),
    control: (label) => host.descendants().find((node) => node.getAttribute("aria-label") === label) ?? assert.fail(`there is no field «${label}»: ${texts("label")}`),
    // Presses the button with this text and lets the screen settle.
    async press(text) {
      const button = host.querySelectorAll("button").findLast((node) => node.textContent === text) ?? assert.fail(`there is no button «${text}»: ${texts("button")}`);
      button.click();
      await page.settle();
    } };
}
const heading = (page) => page.host.querySelector("h2")?.textContent;
// The screen is gone and the notice of the frame is in its place: nothing to press, nothing to type in, no prototype.
function assertEnded(page, why) {
  const sheet = page.document.querySelector("#ok-main"), [alert, ...rest] = sheet.children;
  assert.deepEqual([rest.length, alert?.getAttribute("role"), alert?.className, alert?.textContent], [0, "alert", "ok-state is-center", "Tu sesión ha terminado.Entrar de nuevo"], why);
  assert.equal(alert.querySelector("a").getAttribute("href"), "/next/webs/", why);
  assert.equal(sheet.querySelectorAll("button, input, select, textarea, form, iframe").length, 0, why + ": no controls");
  assert.equal(page.host.isConnected, false, why + ": the screen is not on the page");
  return alert;
}
// What is asked once the session has ended never settles. `settled()` says whether it did, after letting answers land.
function unanswered(page, promise) {
  let settled = false;
  promise.then(() => { settled = true; }, () => { settled = true; });
  return async () => { await page.settle(); return settled; };
}

test("Webs in the frame: the write controls come out only with their capability", async (t) => {
  const reader = await websPage(t, READER), seen = [];
  assert.equal(heading(reader), "Tus webs");
  assert.deepEqual(reader.texts("button"), ["Ver versiones"]);
  seen.push(...reader.texts("button"));
  await reader.press("Ver versiones");
  assert.deepEqual(reader.texts("button"), ["← Volver", "Comparar dos versiones", "Abrir versión"]);
  seen.push(...reader.texts("button"));
  await reader.press("Abrir versión");
  assert.equal(heading(reader), "Revisa la propuesta");
  assert.ok(reader.texts("p").includes("Puedes revisar esta versión. Tu cuenta no tiene permiso para decidir."));
  seen.push(...reader.texts("button"));
  assert.deepEqual(seen.filter((text) => WRITE_CONTROLS.includes(text)), [], "no write control without a capability");
  assert.deepEqual(reader.host.querySelectorAll("textarea, input[data-webs-secret]"), [], "neither a decision nor a key");
  assert.deepEqual(reader.writes(), []);

  const owner = await websPage(t, OWNER);
  assert.deepEqual(owner.texts("button"), ["Añadir web", "Administrar Webs", "Ver versiones"]);
  await owner.press("Añadir web");
  assert.deepEqual([heading(owner), owner.texts("button")], ["Añadir web", ["← Volver", "Crear web"]]);
  await owner.press("← Volver");
  await owner.press("Administrar Webs");
  assert.deepEqual([heading(owner), owner.texts("button")], ["Administrar Webs", ["← Volver", "Guardar permisos y aviso"]]);
  await owner.press("← Volver");
  await owner.press("Ver versiones");
  assert.deepEqual(owner.texts("button"), ["← Volver", "Publicar versión", "Comparar dos versiones", "Gestionar clave de publicación", "Abrir versión"]);
  await owner.press("Publicar versión");
  assert.deepEqual([heading(owner), owner.control("Archivo tar.gz").type, owner.texts("button")], ["Publicar versión", "file", ["← Volver", "Publicar versión"]]);
  await owner.press("← Volver");
  await owner.press("Gestionar clave de publicación");
  assert.deepEqual(owner.texts("button"), ["← Volver", "Generar clave e invalidar la anterior", "Revocar clave actual"]);
  await owner.press("← Volver");
  await owner.press("Abrir versión");
  assert.ok(owner.texts("h2").includes("Aprobar o descartar"));
  assert.deepEqual([owner.control("Decisión").value, owner.texts("button").at(-1)], ["aprobada", "Confirmar decisión"]);
  assert.deepEqual(owner.writes(), [], "looking at the controls writes nothing");
});

test("Webs in the frame: every write leaves through the adapter with the CSRF token of the session", async (t) => {
  const page = await websPage(t, OWNER), archive = { name: "site.tar.gz", size: 2048, synthetic: true };

  await page.press("Añadir web");
  page.control("Nombre").fill(" Web sintética ");
  page.control("Identificador del enlace").fill("demo");
  page.control("Origen").fill("upload");
  await page.press("Crear web");
  assert.deepEqual([heading(page), page.host.querySelector("[data-webs-secret]").value], ["Guarda la clave de publicación", KEY]);
  await page.press("Ya la he guardado");

  await page.press("Publicar versión");
  page.control("Etiqueta inmutable").fill("v2");
  page.control("Archivo tar.gz").files = [archive];
  await page.press("Publicar versión");
  assert.equal(heading(page), "Versiones");

  await page.press("Gestionar clave de publicación");
  await page.press("Generar clave e invalidar la anterior");
  assert.equal(page.host.querySelector("[data-webs-secret]").value, KEY);
  await page.press("Ya la he guardado");
  await page.press("Gestionar clave de publicación");
  await page.press("Revocar clave actual");
  assert.equal(page.host.querySelector("[data-webs-status]").textContent, "Clave revocada. Las versiones se conservan.");

  await page.press("← Volver");
  await page.press("Abrir versión");
  page.control("Comentario obligatorio").fill(" Comentario sintético ");
  await page.press("Confirmar decisión");
  assert.equal(page.host.querySelector("[data-webs-status]").textContent, "Decisión registrada.");

  await page.press("← Volver");
  await page.press("← Volver");
  await page.press("Administrar Webs");
  page.control("Avisar al superar (GB, 1 GB = 1.000.000.000 bytes)").fill("6.5");
  page.control("Comentario obligatorio del cambio").fill("Ajuste sintético del aviso");
  await page.press("Guardar permisos y aviso");
  assert.equal(page.host.querySelector("[data-webs-status]").textContent, "Permisos y aviso guardados. Si cambió publicación, las claves anteriores están revocadas.");

  const writes = page.writes(), json = { "content-type": "application/json", "x-csrf-token": CSRF };
  assert.deepEqual(writes.map((request) => `${request.method} ${request.path}`), [
    "POST /api/webs",
    "POST /api/webs/demo/ingest?label=v2&source_type=upload",
    "POST /api/webs/demo/publish-token",
    "DELETE /api/webs/demo/publish-token",
    "POST /api/webs/demo/versions/v1/decisions",
    "PUT /api/webs/admin",
  ]);
  for (const request of page.requests) assert.equal(request.credentials, "same-origin", request.path);
  for (const request of writes) assert.equal(request.headers["x-csrf-token"], CSRF, `${request.method} ${request.path} carries the token of the session`);
  const [created, uploaded, generated, revoked, decided, configured] = writes;
  assert.deepEqual([created.headers, JSON.parse(created.body)], [json, { slug: "demo", name: "Web sintética", project_id: null, source: { type: "upload" } }]);
  assert.deepEqual(uploaded.headers, { "content-type": "application/gzip", "x-csrf-token": CSRF });
  assert.equal(uploaded.body, archive, "the file goes as it is, with no wrapping");
  assert.deepEqual([generated.headers, JSON.parse(generated.body)], [json, {}]);
  assert.deepEqual([revoked.headers, revoked.body], [json, undefined]);
  assert.deepEqual([decided.headers, JSON.parse(decided.body)], [json, { state: "aprobada", comment: "Comentario sintético", expected_state: "propuesta" }]);
  assert.deepEqual([configured.headers, JSON.parse(configured.body)], [json, { expected_revision: 7, permissions: PERMISSIONS, storage_warning_bytes: 6_500_000_000, comment: "Ajuste sintético del aviso" }]);
});

test("Webs in the frame: a 401 on writing takes the screen away, empties the key and lets nothing more be asked", async (t) => {
  // A decision answered 401: the form, the viewer and every button go, and the notice takes their place.
  const page = await websPage(t, OWNER);
  await page.press("Ver versiones");
  await page.press("Abrir versión");
  page.control("Comentario obligatorio").fill("Comentario sintético");
  page.api.override = (request) => (request.method === "GET" ? undefined : { status: 401, body: { error: { code: "authentication_required" } } });
  await page.press("Confirmar decisión");
  assert.equal(page.writes().length, 1);
  const alert = assertEnded(page, "after the 401");

  // Nothing leaves any more: a further request, read or write, does not reach the network and gets no answer.
  page.api.override = () => undefined;
  const sent = page.requests.length;
  const read = unanswered(page, page.adapter.request("/api/webs"));
  const write = unanswered(page, page.adapter.request("/api/webs/admin", { method: "PUT", headers: page.adapter.csrfHeaders(), body: "{}" }));
  assert.deepEqual([await read(), await write()], [false, false]);
  assert.equal(page.requests.length, sent, "no request after the 401");
  assert.ok(assertEnded(page, "after insisting") === alert, "the notice is put only once");

  // The publish key on screen when a write is answered 401: the field is emptied before it leaves the page.
  const keyed = await websPage(t, OWNER);
  await keyed.press("Ver versiones");
  await keyed.press("Gestionar clave de publicación");
  await keyed.press("Generar clave e invalidar la anterior");
  const field = keyed.host.querySelector("[data-webs-secret]");
  assert.deepEqual([field.value, field.type], [KEY, "password"]);
  keyed.api.override = () => ({ status: 401 });
  const revoking = unanswered(keyed, keyed.adapter.request("/api/webs/demo/publish-token", { method: "DELETE", headers: keyed.adapter.csrfHeaders() }));
  assert.equal(await revoking(), false);
  assert.deepEqual([field.value, field.isConnected], ["", false], "the key does not stay in the field");
  assertEnded(keyed, "with the key on screen");
});

test("Webs in the frame: an answer that arrives after the 401 brings back neither controls nor views", async (t) => {
  // A key being generated (pending) when another request is answered 401; the key arrives afterwards with 200.
  const page = await websPage(t, OWNER), generating = later();
  await page.press("Ver versiones");
  await page.press("Gestionar clave de publicación");
  page.api.override = (request) => (request.method === "POST" ? generating.promise : { status: 401 });
  await page.press("Generar clave e invalidar la anterior");
  assert.equal(page.host.querySelector("[data-webs-status]").textContent, "Guardando…");
  await page.press("← Volver");
  const alert = assertEnded(page, "after the 401");
  generating.answer({ body: { publish_token: KEY } });
  await page.settle();
  assert.ok(assertEnded(page, "after the late answer") === alert, "the same notice");
  assert.ok(!page.host.querySelector("[data-webs-secret]"), "the late key is not shown");

  // Two reads pending at once: one is answered 401, then the other 200 and then a second 401.
  const reading = await websPage(t, OWNER), versions = later(), admin = later(), again = later();
  reading.api.override = (request) => ({ "/api/webs/demo": versions, "/api/webs/admin": admin, "/api/webs/demo/versions/v1": again })[request.path]?.promise;
  const first = unanswered(reading, reading.adapter.request("/api/webs/admin")), last = unanswered(reading, reading.adapter.request("/api/webs/demo/versions/v1"));
  await reading.press("Ver versiones");
  assert.deepEqual([heading(reading), reading.host.getAttribute("aria-busy")], ["Versiones", "true"]);
  admin.answer({ status: 401 });
  assert.equal(await first(), false);
  const notice = assertEnded(reading, "after the 401");
  versions.answer({ body: { web: WEB, versions: [VERSION], capabilities: OWNER } });
  again.answer({ status: 401 });
  assert.equal(await last(), false);
  assert.ok(assertEnded(reading, "after the late answers") === notice, "the notice is not repeated");
  assert.equal(reading.host.hasAttribute("aria-busy"), false);
});


test("a client-page Webs link opens that web's versions; malformed slugs stay in the catalog", async t => {
  const linked = await websPage(t, READER, "?web=demo");
  assert.ok(linked.requests.some(r => r.path === "/api/webs/demo"));
  assert.ok(linked.host.textContent.includes(WEB.name));
  assert.equal(linked.writes().length, 0);
  const malformed = await websPage(t, READER, "?web=../other");
  assert.ok(!malformed.requests.some(r => r.path === "/api/webs/../other"));
});
