// The entry and the pages of the portal (oiksys-frame.v1): /next/ is the sign-in without a session and Inicio with one,
// each page says what the build puts in it, and the menu is the one of the person's role.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { frameRoute } from "../src/frame-entry.mjs";
import { appsPage, departmentPage, framePage, guidesPage, installation, frameChrome, newsPage, plannerPage, profilePage, resultsPage, websPage } from "../src/render-frame.mjs";
import { BLOCKS, blockOf, rowOf, sectionFailure } from "../public/_frame/v1/dept-model.js";
import { COLUMNS } from "../public/_frame/v1/pieces-model.js";
import ES from "../public/_frame/v1/es.js";
import { reportFailure, reportRows } from "../public/_frame/v1/report-model.js";
import { periodPreset } from "../public/results-model.js";
import PAGES from "../public/_frame/v1/pages.js";
import WEBS_CLASSES from "../public/_frame/v1/webs-classes.js";
import { menuFor, pageOfFragment, sectionVisible } from "../public/_frame/v1/menu-model.js";
import { adsBlock, adsFailure } from "../public/_frame/v1/inicio-model.js";
import { sessionProblem, signedOut } from "../public/_frame/v1/session-model.js";
import { planeLink, workBlock } from "../public/_frame/v1/work-model.js";
import { INBOX_ANCHOR, noticesBlock } from "../public/_frame/v1/notices-model.js";
import { BLOCKS as VIEW_BLOCKS } from "../public/_frame/v1/views-model.js";
import { whatsappBlock } from "../public/_frame/v1/profile-model.js";
import { inboxBlock, notificationsBlock, receptionBlock } from "../public/_frame/v1/day-model.js";
import { bff, ANA, GUEST } from "../test-support/tools.mjs";
import { CSP } from "../src/serve.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const matrix = JSON.parse(await readFile(join(root, "content/roles.json"), "utf8"));

test("frameRoute: sign-in with no session and Inicio with one, and nothing else", () => {
  for (const path of ["/", "/nextel/", "/anuncios/", "/_frame/v1/frame.css", "/siguiente/next/"]) assert.equal(frameRoute(path, { live: true }), null, path);
  for (const live of [false, true]) {
    assert.deepEqual(frameRoute("/next", { live }), { location: "/next/" });
    for (const path of ["/next/entrada/", "/next/entrada/index.html", "/next/x", "/next/index.htm"]) assert.deepEqual(frameRoute(path, { live }), { status: 404 }, path);
  }
  for (const path of ["/next/", "/next/index.html"]) {
    assert.deepEqual(frameRoute(path, { live: false }), { file: "/next/entrada/index.html", session: false });
    assert.deepEqual(frameRoute(path, { live: true }), { file: "/next/index.html", session: true });
  }
});

// Two exceptions to the matrix. Administración follows who administers (can_manage_roles), not the role's row
// (tests/roles-what-each-sees.test.mjs). And without a role, Anuncios, CRM and Tableros open to whoever may read them
// (`readable`, tests/frame-menu-no-role.test.mjs): with a role, or for a guest, those grants change nothing.
test("the menu follows the role matrix for each role, with no role and for a guest", () => {
  const people = [...matrix.roles.map((r) => ({ role: r.id, is_guest: r.id === "client" })), { role: null, is_guest: false }, { role: undefined, is_guest: true }];
  const compared = matrix.sections.filter((section) => section.id !== "administration");
  const allowed = (user, { id, status }) => status !== "soon" && !(id === "webs" && user.is_guest)
    && (user.role ? ["full", "partial"].includes(matrix.roles.find((r) => r.id === user.role).access[id]) : ["home", "results", "studio", "paid", "webs"].includes(id));
  for (const user of people) {
    const mine = compared.filter((section) => allowed(user, section)).map((section) => section.id);
    assert.deepEqual(compared.filter((section) => sectionVisible(matrix, user, user.role, section.id)).map((section) => section.id), mine, String(user.role));
    if (user.role || user.is_guest) assert.deepEqual(compared.filter((section) => sectionVisible(matrix, user, user.role, section.id, new Set(["anuncios", "crm", "tableros"]))).map((section) => section.id), mine, `${user.role} with grants`);
    // Clientes is the frame's own entry (like Help), not a section of the matrix: for the team, never for a guest.
    const menu = menuFor({ matrix, user, issues: true, pages: { home: "/next/", clients: PAGES.clients } });
    const shown = [...menu.top, ...menu.areas.flatMap((area) => area.items), ...menu.foot].filter((i) => i.id !== "clients");
    assert.deepEqual(menu.foot, [], `without the word of the BFF, ${user.role} does not see Administración`);
    assert.deepEqual(menu.top.filter((i) => i.id === "clients").map((i) => i.href), user.is_guest ? [] : ["/next/clientes/"], `«Clientes» of ${user.role}`);
    assert.ok(!matrix.sections.some((s) => s.id === "clients"));
    assert.deepEqual(shown.map((i) => i.id).sort(), mine.sort(), `sections of ${user.role}`);
    assert.deepEqual(menu.help.map((i) => i.id), ["aplicaciones", "guias", "noticias", "incidencias", "conexiones"], `help of ${user.role}`);
    for (const item of shown.filter((i) => i.id !== "home")) {
      const section = matrix.sections.find((s) => s.id === item.id);
      assert.equal(item.href, section.status === "module" ? section.href : `/#${item.id}`);
    }
    assert.ok(menu.areas.every((area) => area.items.length), "an area with nothing in it is not there");
  }
  assert.deepEqual(menuFor({ matrix, user: { role: "paid" }, issues: false }).help.map((i) => i.id), ["aplicaciones", "guias", "noticias", "conexiones"]);
});

test("the tools have their group, with a guard on the path", () => {
  const tools = [{ nombre: "ejemplo", titulo: "Ejemplo", ruta: "/m/ejemplo/" }, { nombre: "x", titulo: "Mala", ruta: "/m/../admin/" }, { nombre: "y", ruta: "/m/sin-titulo/" }, null];
  assert.deepEqual(menuFor({ matrix, user: { role: "paid" }, tools }).tools, [{ id: "m:ejemplo", label: "Ejemplo", href: "/m/ejemplo/", icon: "apps" }]);
  assert.deepEqual(menuFor({ matrix, user: { role: "paid" }, tools: "no" }).tools, []);
});

test("the menu goes by areas: Inicio and Plan above, and each area with its applications and their names", () => {
  const labels = { ...ES.frame.entries, ...ES.frame.help };
  const menu = menuFor({ matrix, user: { role: "admin", can_manage_roles: true }, labels, pages: PAGES, plane: "https://plane.ejemplo.invalid/demo/" });
  const names = (items) => items.map((item) => item.label);
  // Clientes goes right after Inicio and Plan, with its own icon; without its page (pages.js), it is not there.
  assert.deepEqual(names(menu.top), ["Inicio", "Bandeja", "Plan", "Clientes"]);
  assert.deepEqual(menu.top.at(-1), { id: "clients", label: "Clientes", href: "/next/clientes/", icon: "clients" });
  assert.deepEqual(menuFor({ matrix, user: { role: "admin" }, labels }).top.map((item) => item.id), ["home", "plan"]);
  assert.deepEqual(menu.areas.map((area) => [ES.frame.groups[area.id], names(area.items)]), [
    ["Estudio", ["Piezas", "Webs", "Plane"]],
    ["Paid Media", ["Resumen", "Anuncios", "Tableros", "Resultados", "CRM"]],
  ]);
  assert.deepEqual(names(menu.foot), ["Administración"]);
  // Plane is outside the portal and is only offered if the installation has it; the ids are those of the matrix.
  assert.deepEqual(menu.areas[0].items.at(-1), { id: "plane", label: "Plane", href: "https://plane.ejemplo.invalid/demo/", icon: "out", out: true });
  assert.deepEqual(menuFor({ matrix, user: { role: "admin" }, labels }).areas[0].items.map((item) => item.id), ["studio", "webs"]);
  // A section that is in no area (a department that stops being «pronto») is not lost: it goes above.
  const later = { ...matrix, sections: matrix.sections.map((s) => (s.id === "accounts" ? { ...s, status: "ready" } : s)) };
  assert.deepEqual(menuFor({ matrix: later, user: { role: "admin" }, labels }).top.map((item) => item.id), ["home", "plan", "accounts"]);
  assert.deepEqual(menuFor({ matrix: later, user: { role: "admin" }, labels, pages: PAGES }).top.map((item) => item.id), ["home", "tray", "plan", "clients", "accounts"]);
  // An omitted Webs grant cannot expose an otherwise empty area or its Plane link.
  const none = { ...matrix, roles: [{ id: "solo", access: { home: "full", plan: "full" } }] };
  const plane = "https://plane.ejemplo.invalid/demo/";
  assert.deepEqual(menuFor({ matrix: none, user: { role: "solo" }, labels, plane }).areas.map((area) => [area.id, area.items.map((item) => item.id)]), []);
  assert.deepEqual(menuFor({ matrix: none, user: { role: "solo", is_guest: true }, labels, plane }).areas, []);
});

test("an old link to a section of the front page (/#plan) leads to its page; those of Inicio itself, no", async () => {
  const pages = (await import("../public/_frame/v1/pages.js")).default;
  assert.equal(pageOfFragment("#plan", pages), "/next/planificador/");
  assert.equal(pageOfFragment("#results", pages), "/next/resultados/");
  assert.equal(pageOfFragment("#perfil", pages), "/next/perfil/");
  // The parts of the previous interface whose page is another now: a card of its Inicio, and the client of /movil/.
  assert.deepEqual([pageOfFragment("#tus-incidencias", PAGES), pageOfFragment("#cliente", PAGES)], ["/next/incidencias/", "/next/clientes/"]);
  // Inicio itself, its own anchors, nothing, and names that are not pages (also inherited ones) stay on Inicio.
  for (const hash of ["", "#", "#home", "#por-clasificar", "#toString", "#__proto__", "#nada"]) assert.equal(pageOfFragment(hash, pages), null, hash);
  // The page asks before it starts anything: the jump replaces the address, so «back» does not return to the fragment.
  // The Inicio of an installation without projects (local-home.js) has the same rule.
  for (const name of ["frame", "local-home"]) {
    const script = await readFile(new URL(`../public/_frame/v1/${name}.js`, import.meta.url), "utf8");
    assert.match(script, /const moved = pageOfFragment\(location\.hash, PAGES\);\nif \(moved\) location\.replace\(moved\);\nconst session = moved \? null : await startFrame\(\);/, name);
  }
});

test("the installation comes from site.json; an unknown theme is oiksys", () => {
  assert.deepEqual(installation({ installation: { name: "Empresa Ejemplo", theme: "company", plane: "https://plane.oiksys.example" } }), { name: "Empresa Ejemplo", theme: "company", plane: "https://plane.oiksys.example", logo: "", newInterfaceUntil: "" });
  assert.deepEqual(installation({ installation: { name: "X", theme: "<script>" } }), { name: "X", theme: "oiksys", plane: "", logo: "", newInterfaceUntil: "" });
  assert.deepEqual(installation({}), { name: "", theme: "oiksys", plane: "", logo: "", newInterfaceUntil: "" });
  // The address of Plane is an https origin and nothing else.
  for (const plane of ["http://plane.example", "https://plane.example/", "https://plane.example/x", "javascript:alert(1)", "plane.example", 7]) assert.equal(installation({ installation: { plane } }).plane, "", String(plane));
});

// «Te toca hoy»: the plan of the day that the BFF already builds (nexo-plan.v1), .
const PLANE = { plane: "https://plane.example", workspace: "demo" };
const plan = (items, sources = { hoy: { state: "available" } }, extra = {}) => ({ schema_version: "nexo-plan.v1", state: "available", more: false, sources, items, ...extra });
const action = (section, extra = {}) => ({ title: `De ${section}`, reason: "Porque sí", href: "/demo/projects/p/issues/1", urgent: false, scope: "own", date: "2026-11-11", source: { section }, ...extra });

test("Te toca hoy: seven at most, in the order of the BFF; Jev and offers only for whoever sees Paid", () => {
  const now = new Date("2026-11-11T10:00:00Z");
  const items = [action("hoy", { urgent: true }), action("hoy-jev"), action("paid", { scope: "shared" }), action("recepcion", { date: "2026-11-10" }), ...Array.from({ length: 6 }, () => action("hoy"))];
  const paid = workBlock(plan(items), { ...PLANE, seesPaid: true, now });
  assert.deepEqual([paid.kind, paid.rows.length, paid.rows.map((r) => r.source).slice(0, 4)], ["ready", 7, ["hoy", "jev", "ofertas", "recepcion"]]);
  assert.deepEqual(paid.rows[0], { title: "De hoy", reason: "Porque sí", href: "https://plane.example/demo/projects/p/issues/1", urgent: true, source: "hoy", shared: false, date: { iso: "2026-11-11", text: "Hoy", full: "11 nov 2026" } });
  assert.deepEqual([paid.rows[2].shared, paid.rows[3].date.text], [true, "Ayer"]);
  const other = workBlock(plan(items), { ...PLANE, seesPaid: false, now });
  assert.deepEqual(other.rows.map((r) => r.source), ["hoy", "recepcion", "hoy", "hoy", "hoy", "hoy", "hoy"]);
});

test("Te toca hoy: down, up to date and sources that do not answer are different states", () => {
  for (const bad of [null, {}, { schema_version: "otro", items: [] }, plan("no"), plan([], {}, { state: "unavailable" })]) assert.deepEqual(workBlock(bad, { ...PLANE, seesPaid: true }), { kind: "down" });
  assert.deepEqual(workBlock(plan([]), { ...PLANE, seesPaid: true }), { kind: "ready", rows: [], groups: [], missing: [], partial: false, more: false });
  const sources = { hoy: { state: "available" }, ofertas: { state: "unavailable" }, recepcion: { state: "partial" } };
  assert.deepEqual(workBlock(plan([], sources, { more: true }), { ...PLANE, seesPaid: true }), { kind: "ready", rows: [], groups: [], missing: ["ofertas"], partial: true, more: true });
  // Jev's source is off in Plane: it is not announced as «Jev no responde ahora».
  assert.deepEqual(workBlock(plan([], { ...sources, jev: { state: "unavailable" } }), { ...PLANE, seesPaid: true }).missing, ["ofertas"]);
  // What this person does not see is not announced to them as down either.
  assert.deepEqual(workBlock(plan([], sources), { ...PLANE, seesPaid: false }).missing, []);
  // A text or a date that does not arrive well does not break the row: the frame puts its default text.
  const [row] = workBlock(plan([{ source: { section: "hoy" }, title: 7, href: "//evil.example/x", date: "ayer" }]), { ...PLANE, seesPaid: false }).rows;
  assert.deepEqual(row, { title: null, reason: null, href: null, urgent: false, source: "hoy", shared: false, date: null });
});

test("Te toca hoy: a link is only valid inside the person's workspace in the installation's Plane", () => {
  assert.equal(planeLink("/demo/projects/p/issues/1?x=1", PLANE), "https://plane.example/demo/projects/p/issues/1?x=1");
  for (const bad of ["/otro/projects/p", "//evil.example/demo/", "https://evil.example/demo/", "/demo/../otro/", "/demo\\x", "demo/x", "", null, 7]) assert.equal(planeLink(bad, PLANE), null, String(bad));
  assert.equal(planeLink("/demo/x", { plane: "", workspace: "demo" }), null);
  assert.equal(planeLink("/demo/x", { plane: "https://plane.example", workspace: "" }), null);
  assert.equal(planeLink("/mi%20espacio/x", { plane: "https://plane.example", workspace: "mi espacio" }), "https://plane.example/mi%20espacio/x");
});

// Inicio: the figures of Anuncios. What is missing is said; it never passes for a complete total.
const group = (currency, spend, leads) => ({ groups: [{ currency, definition_id: "d1", data_origin: "real", current: { spend, leads }, previous: { spend, leads }, change: { leads_percent: 0 } }] });
const ok = (value) => ({ status: "fulfilled", value }), ko = (status) => ({ status: "rejected", reason: Object.assign(new Error("http"), { status }) });
const A = { id: "a", name: "Cliente A" }, B = { id: "b", name: "Cliente B" };

test("Inicio: a client with no answer or in another currency is named and marks the figures as incomplete", () => {
  const whole = adsBlock([A, B], [ok(group("EUR", 100, 10)), ok(group("EUR", 50, 5))]);
  assert.deepEqual([whole.kind, whole.partial, whole.failed, whole.otherGroups, whole.summary.clients, whole.summary.leads], ["ready", false, [], 0, 2, 15]);
  const failed = adsBlock([A, B], [ok(group("EUR", 100, 10)), ko(503)]);
  assert.deepEqual([failed.kind, failed.partial, failed.failed, failed.summary.clients, failed.summary.leads, failed.asked], ["ready", true, ["Cliente B"], 1, 10, 2]);
  const currency = adsBlock([A, B], [ok(group("EUR", 100, 10)), ok(group("USD", 50, 5))]);
  assert.deepEqual([currency.kind, currency.partial, currency.failed, currency.otherGroups, currency.summary.clients], ["ready", true, [], 1, 1]);
  assert.deepEqual(adsBlock([A, B], [ok({ groups: [] }), ko(503)]), { kind: "empty", failed: ["Cliente B"] });
});

test("Inicio: Anuncios down, with no access or with 401 is not the end of the portal session", () => {
  assert.deepEqual(adsBlock([A, B], [ko(503), ko(401)]), { kind: "down" });
  assert.deepEqual(adsBlock([A, B], [ko(403), ko(403)]), { kind: "denied" });
  assert.deepEqual(adsBlock([A, B], [ko(403), ko(503)]), { kind: "down" });
  assert.deepEqual(adsBlock([A], [ko(undefined)]), { kind: "down" });
  assert.deepEqual([403, 401, 503, undefined].map((status) => adsFailure({ status }).kind), ["denied", "down", "down", "down"]);
});

test("the session only ends with a 401 of the BFF; signing out is only taken as done if the BFF says so", async () => {
  assert.deepEqual([401, 403, 500, 503, undefined].map((status) => sessionProblem({ status })), ["ended", "unavailable", "unavailable", "unavailable", "unavailable"]);
  assert.equal(sessionProblem(new TypeError("fetch failed")), "unavailable");
  assert.deepEqual([{ ok: true, status: 200 }, { ok: false, status: 401 }, { ok: false, status: 403 }, { ok: false, status: 503 }, null].map(signedOut), [true, true, false, false, false]);
  // The frame uses those two decisions and does not treat a failure of Anuncios or roles.json as the end of the
  // session.
  const frame = await readFile(join(root, "public/_frame/v1/shell.js"), "utf8"), homeScript = await readFile(join(root, "public/_frame/v1/inicio.js"), "utf8");
  assert.match(frame, /sessionProblem\(error\) === "ended" \? sessionEnded\(\) : unavailable\(\)/);
  assert.match(frame, /if \(!signedOut\(response\)\) return/);
  // Later it ends where every script asks (session.js, tests/frame-session.test.mjs), and nowhere else.
  assert.equal(frame.match(/sessionEnded\(\)/g).length, 2, "sessionEnded is only called after /auth/session");
  assert.match(frame, /openSession\(sessionEnded\)/);
  // In the page of a module the notice goes above its content, not in its place.
  assert.match(frame, /sheet\.hasAttribute\("data-ok-frame"\) \? sheet\.prepend\(notice\) : sheet\.replaceChildren\(notice\)/);
  assert.doesNotMatch(homeScript, /sessionEnd|401/);
});

test("Avisos: a counter for what waits in a department the person sees; nothing at zero or estimated", () => {
  const value = { schema_version: "nexo-avisos.v1", inbox: { count: 2, more: false }, to_review: { count: 4, more: true }, alerts: { count: 3, more: false }, offer_alerts: { count: 0, more: false }, ready_to_publish: { count: 1 } };
  const all = noticesBlock(value, () => true);
  // By importance: the alerts first, what has come in last.
  assert.deepEqual(all.tiles.map((t) => [t.key, t.count, t.more, t.hot, t.href]), [["alerts", 3, false, true, "/#paid"], ["to_review", 4, true, false, "/#studio"], ["ready_to_publish", 1, false, false, "/#paid"], ["inbox", 2, false, false, "#por-clasificar"]]);
  // A counter leads to its page.
  assert.deepEqual(noticesBlock(value, () => true, { paid: "/next/paid-media/" }).tiles.map((t) => t.href), ["/next/paid-media/", "/#studio", "/next/paid-media/", "#por-clasificar"]);
  // Whoever does not see Paid Media does not receive its notices even if they arrive in the answer.
  assert.deepEqual(noticesBlock(value, (section) => section !== "paid").tiles.map((t) => t.key), ["to_review", "inbox"]);
  assert.deepEqual(noticesBlock({ schema_version: "nexo-avisos.v1" }, () => true), { kind: "ready", tiles: [] });
  assert.deepEqual(noticesBlock({ schema_version: "nexo-avisos.v1", inbox: { count: "3" }, alerts: { count: 1.5 }, to_review: null }, () => true).tiles, []);
  for (const bad of [null, {}, { schema_version: "otro", inbox: { count: 1 } }]) assert.deepEqual(noticesBlock(bad, () => true), { kind: "down" });
});

test("Notificaciones: by days, who did what and what it changed to; it only links inside the person's workspace", () => {
  const now = new Date("2026-11-11T12:00:00+01:00"), link = (href) => planeLink(href, PLANE), labels = ES.inicio.notifications.labels;
  const block = notificationsBlock({ schema_version: "nexo-notificaciones.v1", href: "/demo/notifications/", unread: { total: 2, mentions: 1 }, items: [
    { created_at: "2026-11-11T09:00:00+01:00", read: false, kind: "mention", actor: { display_name: " Ana " }, work_item: { key: "DEMO-12", name: "Carrusel", href: "/demo/projects/p/issues/12/" }, project: { name: "Cliente" } },
    { created_at: "2026-11-11T08:00:00+01:00", read: false, kind: "state", value: "En revisión", actor: { display_name: "Luis" }, work_item: { key: "DEMO-9", name: "Vídeo" }, project: { identifier: "CLI" } },
    { created_at: "2026-11-10T08:00:00+01:00", read: true, kind: "priority", value: "urgent", actor: {}, work_item: { key: "X-1", name: "Otra", href: "/otro/projects/p/issues/1/" } },
    { created_at: "2026-11-10T07:00:00+01:00", read: true, kind: "desconocido", actor: { display_name: "Marta" }, work_item: {} }] }, { link, labels, now });
  assert.equal(block.kind, "ready");
  assert.equal(block.unread, 3);
  assert.equal(block.href, "https://plane.example/demo/notifications/");
  assert.deepEqual(block.groups.map((g) => [g.title, g.items.length]), [["Hoy", 2], ["Ayer", 2]]);
  const [mention, state] = block.groups[0].items, [priority, other] = block.groups[1].items;
  assert.deepEqual([mention.who, mention.initial, mention.verb, mention.piece, mention.to, mention.where, mention.unread, mention.href],
    ["Ana", "A", labels.changes.mention, "DEMO-12 Carrusel", "", "Cliente", true, "https://plane.example/demo/projects/p/issues/12/"]);
  assert.deepEqual([state.to, state.where, state.href, state.type], [labels.toState("En revisión"), "CLI", null, labels.types.state ?? labels.activity]);
  // With no author, the initial is Plane's; a link to another workspace is not painted; an unknown kind is «ha
  // actualizado».
  assert.deepEqual([priority.who, priority.initial, priority.to, priority.where, priority.href, priority.unread], ["", "P", labels.toPriority(labels.priority.urgent), "Plane", null, false]);
  assert.deepEqual([other.verb, other.piece, other.type], [labels.changes.other, "", labels.activity]);
  assert.match(mention.when.text, /^Hoy, /);
  // Another shape of answer is not «sin novedades».
  assert.deepEqual(notificationsBlock({ items: [] }, { link, labels, now }), { kind: "down" });
  assert.deepEqual(notificationsBlock({ schema_version: "nexo-notificaciones.v1", items: [] }, { link, labels, now }), { kind: "ready", unread: 0, href: null, groups: [] });
});

test("Por clasificar: the channel, who from, where it is and the next page; with no invented total", () => {
  const link = (href) => planeLink(href, PLANE), labels = ES.inicio.inbox.labels;
  const block = inboxBlock({ schema_version: "nexo-recepcion.v1", total: 3, next_cursor: { items: "c2" }, items: [
    { channel: "whatsapp", received_at: "2026-11-10T09:00:00+00:00", last_message_at: "2026-11-10T09:30:00+00:00", title: "Conversación", summary: "Quiero la oferta", sender: "Perfil · •••123", forwarded: true, project: { name: "Recepción" }, unassigned: true, href: "/demo/projects/p/intake/" },
    { channel: "fax", received_at: "2026-11-09T09:00:00+00:00", title: "", project: { identifier: "CLI" }, unassigned: false, href: "/otro/projects/p/intake/" },
    { channel: "email", title: "Sin fecha", project: {}, unassigned: false }] }, { link, labels });
  assert.deepEqual([block.kind, block.total, block.next], ["ready", 3, "c2"]);
  const [first, second, third] = block.items;
  assert.deepEqual([first.channel, first.title, first.summary, first.from, first.place, first.unassigned, first.href, first.when.iso],
    [labels.channels.whatsapp, "Conversación", "Quiero la oferta", `Perfil · •••123 · ${labels.forwarded}`, labels.noClient, true, "https://plane.example/demo/projects/p/intake/", "2026-11-10T09:30:00+00:00"]);
  assert.deepEqual([second.channel, second.title, second.from, second.place, second.href], [labels.reception, labels.noSubject, "", labels.inTray("CLI"), null]);
  assert.deepEqual([third.when, third.place], [null, labels.inTray(labels.itsProject)]);
  assert.deepEqual(inboxBlock({ schema_version: "nexo-recepcion.v1", items: [] }, { link, labels }), { kind: "ready", total: null, next: null, items: [] });
  assert.deepEqual(inboxBlock({ schema_version: "otra", items: [] }, { link, labels }), { kind: "down" });
});

test("Por clasificar from the module Recepción: proposal, link only to /reception/#rcp_… in the same tab", () => {
  const labels = ES.inicio.inbox.labels, id = "rcp_" + "a".repeat(26);
  const block = receptionBlock({ schema_version: "oiksys.reception.summary.v1", pending_total: 2, next_cursor: "c2", items: [
    { id, channel: "mail", last_message_at: "2026-11-10T09:30:00+00:00", title: "Oferta", sender_display: "Ventas", forwarded: true, client_name: "Óptica Norte", unassigned: false, href: `/reception/#${id}` },
    { id, channel: "whatsapp", title: "", sender_display: "", forwarded: false, client_name: null, unassigned: true, href: "https://evil.example/reception/#x" }] }, { labels });
  assert.deepEqual([block.kind, block.total, block.next], ["ready", 2, "c2"]);
  const [first, second] = block.items;
  assert.deepEqual([first.channel, first.title, first.from, first.place, first.unassigned, first.href, first.local, first.when.iso],
    [labels.channels.mail, "Oferta", `Ventas · ${labels.forwarded}`, labels.proposed("Óptica Norte"), false, `/reception/#${id}`, true, "2026-11-10T09:30:00+00:00"]);
  assert.deepEqual([second.channel, second.title, second.from, second.place, second.unassigned, second.href, second.when], [labels.channels.whatsapp, labels.noSubject, "", labels.noClient, true, null, null]);
  assert.deepEqual(receptionBlock({ schema_version: "oiksys.reception.summary.v1", items: [], next_cursor: null }, { labels }), { kind: "ready", total: null, next: null, items: [] });
  assert.deepEqual(receptionBlock({ schema_version: "nexo-recepcion.v1", items: [] }, { labels }), { kind: "down" });
  // A channel named like a property of every object is still an unknown channel, in both feeds.
  for (const channel of ["constructor", "toString", "__proto__"]) {
    assert.equal(receptionBlock({ schema_version: "oiksys.reception.summary.v1", items: [{ channel }] }, { labels }).items[0].channel, labels.reception, channel);
    assert.equal(inboxBlock({ schema_version: "nexo-recepcion.v1", items: [{ channel }] }, { link: () => null, labels }).items[0].channel, labels.reception, channel);
  }
});

test("Inicio is the panel: the notices above, the day and the notifications, the organization, and the clients with Recepción beside them", async () => {
  const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));
  const html = framePage({ site, lockup: "<svg></svg>" });
  const at = (mark) => { const i = html.indexOf(mark); assert.notEqual(i, -1, mark); return i; };
  const order = ["data-ok-notices aria", 'class="ok-cols"', "data-ok-work", "data-ok-notifications-section", "data-ok-org-section", "data-ok-org aria", "data-ok-clients", "data-ok-inbox-section"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  // A strip of notices above, two rows of two columns and the organization in the middle; there are no longer cards by
  // area.
  assert.equal(html.split('class="ok-cols"').length - 1, 2);
  assert.ok(at("data-ok-org-section") < html.lastIndexOf('class="ok-cols"'));
  assert.doesNotMatch(html, /data-ok-areas|ok-s-areas/);
  // The blocks of the page, in their order, are those of the frame's catalogue.
  assert.deepEqual([...html.matchAll(/data-ok-block="([^"]+)"/g)].map((m) => m[1]), Object.keys(VIEW_BLOCKS));
  // «Accesos rápidos» is a block of its own under the notices, with its title, and is born hidden until the menu is
  // known.
  assert.match(html, /<\/section>\n<section class="ok-section" aria-labelledby="ok-s-quick" data-ok-block="quick\.access" data-ok-quick-section hidden>\n<h2 class="ok-h2" id="ok-s-quick">Accesos rápidos <span class="ok-meta">[^<]+<\/span><\/h2>\n<nav class="ok-app-actions" data-ok-quick aria-labelledby="ok-s-quick"><\/nav>\n<\/section>/);
  assert.doesNotMatch(html, /ok-quick"/);
  // «Mi organización» leads to «Piezas».
  assert.match(html, new RegExp(`id="ok-s-org">[^<]*<span class="ok-meta">[^<]*</span></h2><a class="ok-link" href="${PAGES.studio}">`));
  // The counter of Recepción still points to this block.
  assert.match(html, new RegExp(`<section class="ok-section" id="${INBOX_ANCHOR}"[^>]* data-ok-inbox-section>`));
  for (const hook of ["data-ok-notifications", "data-ok-notifications-count", "data-ok-notifications-all hidden", "data-ok-inbox", "data-ok-inbox-count"]) at(hook);
  assert.doesNotMatch(html, /style=|<script(?![^>]* src=)/);
});

test("the BFF: sign-in with no session, frame with a session, and nothing else under /next/", async (t) => {
  const f = await bff(t, { buildPages: true });
  const entry = await f.request("/next/");
  assert.equal(entry.status, 200);
  const entryHtml = await entry.text();
  assert.match(entryHtml, /data-ok-login-plane/);
  assert.doesNotMatch(entryHtml, /data-ok-menu|class="ok-menu|id="ok-data"|\sstyle=|<style/);
  assert.match(entryHtml, /data-ok-theme-default="oiksys"/);
  assert.equal((await f.request("/next")).headers.get("location"), "/next/");
  const wholeTray = "/next/bandeja/?ver=todo";
  const entryToWholeTray = "/next/?" + new URLSearchParams({ next: wholeTray });
  for (const path of [wholeTray, "/next/bandeja/index.html?ver=todo", wholeTray + "&unrelated=value"]) {
    assert.equal((await f.request(path)).headers.get("location"), entryToWholeTray, path);
  }
  const viewer = await f.signIn(ANA);
  for (const session of [undefined, viewer]) {
    assert.equal((await f.request("/next/bandeja?ver=todo", session)).headers.get("location"), wholeTray);
  }
  assert.equal((await f.request(wholeTray, viewer)).status, 200);
  assert.equal((await f.request("/next/bandeja?ver=otro", viewer)).headers.get("location"), "/next/bandeja/");
  assert.equal((await f.request("/next/noticias?ver=todo", viewer)).headers.get("location"), "/next/guias/?ver=novedades");
  for (const path of ["/next/entrada/", "/next/entrada/index.html", "/next/otra/"]) assert.equal((await f.request(path)).status, 404, path);
  // What the entry links is served with no session.
  for (const asset of [...entryHtml.matchAll(/(?:href|src)="(\/_frame\/v1\/[^"]+)"/g)].map((m) => m[1])) assert.equal((await f.request(asset)).status, 200, asset);

  const frame = await f.request("/next/", await f.signIn(ANA));
  assert.equal(frame.status, 200);
  const frameHtml = await frame.text();
  // The menu and the name are of who asks, so nobody else may keep the answer.
  assert.match(frameHtml, /<nav class="ok-menu"[^>]*><ul><li><a href="\/next\/"[^>]* aria-current="page">/);
  assert.match(frameHtml, /<script type="application\/json" id="ok-data">/);
  assert.equal(frame.headers.get("cache-control"), "private, no-store");
  assert.doesNotMatch(frameHtml, /data-ok-login-plane|\sstyle=|<style|<!--ok:/);
  // The entry and the frame carry the shell's policy, whole, and say where to report what breaks it.
  for (const page of [entry, frame, await f.request(PAGES.plan, await f.signIn(ANA))]) {
    assert.equal(page.headers.get("content-security-policy"), CSP);
    assert.match(CSP, /^default-src 'self'; script-src 'self'; style-src 'self'; .*; report-uri \/api\/bff\/v1\/csp-informes; report-to csp$/);
    assert.equal(page.headers.get("reporting-endpoints"), 'csp="/api/bff/v1/csp-informes"');
  }
  // Each import of the frame carries the version of what it loads.
  const script = await (await f.request(frameHtml.match(/src="(\/_frame\/v1\/home\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const name of ["work-frame", "home-view"]) assert.match(script, new RegExp(`from "\\./${name}\\.js\\?v=[0-9a-f]{16}"`));
  const shell = await (await f.request("/_frame/v1/shell.js")).text();
  for (const name of ["es", "icons", "pages", "menu-model", "dom", "session-model"]) assert.match(shell, new RegExp(`from "\\./${name}\\.js\\?v=[0-9a-f]{16}"`));
  assert.match(frameHtml, /<body class="ok ok-work" data-ok-issues="[01]" data-ok-current="home">/);

  // A page of a module receives the same frame by frame.json and mounts it with mount.js (oiksys-frame.v1). It asks
  // for a session: without it there is no frame to mount.
  assert.notEqual((await f.request("/_frame/v1/frame.json")).status, 200);
  const manifest = await (await f.request("/_frame/v1/frame.json", await f.signIn(ANA))).json();
  assert.deepEqual(Object.keys(manifest).sort(), ["issues", "rail", "theme", "top", "version"]);
  assert.deepEqual([manifest.version, manifest.theme], [1, "oiksys"]);
  assert.match(manifest.top, /data-ok-rail-open/);
  assert.doesNotMatch(manifest.rail + manifest.top, /\sstyle=|<style|<script|\son[a-z]+=|\{marca\}/i);
  const mount = await (await f.request("/_frame/v1/mount.js")).text();
  assert.match(mount, /from "\.\/shell\.js\?v=[0-9a-f]{16}"/);
  // The default theme of the installation travels in pre.js: a page that the build does not paint does not flicker with
  // the other one.
  assert.match(await (await f.request("/_frame/v1/pre.js")).text(), /^document\.documentElement\.dataset\.okThemeDefault \|\|= "oiksys";\n/);
  // A guest gets their own page, whatever they ask for.
  const guest = await (await f.request("/next/", await f.signIn(GUEST))).text();
  assert.doesNotMatch(guest, /data-ok-menu|id="ok-data"/);
});

// --- The pages of the portal ---------------------------------------------------------------------------------

test("frameRoute: a page asks for a session, and without it the sign-in returns the person to that page", () => {
  assert.deepEqual(PAGES, { home: "/next/", all: "/next/todo/", plan: "/next/planificador/", results: "/next/resultados/", studio: "/next/estudio/", paid: "/next/paid-media/", webs: "/next/webs/", noticias: "/next/noticias/", guias: "/next/guias/", aplicaciones: "/next/aplicaciones/", perfil: "/next/perfil/",
    conexiones: "/next/conexiones/", conectar: "/next/conectar/", "conectar-plane": "/next/conectar/plane/", "conectar-correo": "/next/conectar/correo/", "conectar-clickup": "/next/conectar/clickup/", incidencias: "/next/incidencias/",
    clients: "/next/clientes/", tray: "/next/bandeja/", tools: "/next/herramientas/",
    // The sheet of each application and the two written guides (tests/frame-sheets.test.mjs).
    "app-plane": "/next/apps/plane/", "app-anuncios": "/next/apps/anuncios/", "app-crm": "/next/apps/crm/", "app-tableros": "/next/apps/tableros/", "app-administracion": "/next/apps/administracion/",
    "app-mcp": "/next/apps/mcp/", "app-correo": "/next/apps/correo/", "app-vault": "/next/apps/vault/", "app-webs": "/next/apps/webs/", "guia-webs": "/next/guias/webs/", "guia-movil": "/next/guias/movil/" });
  for (const path of ["/next/noticias/", "/next/noticias/index.html"]) {
    // Without a session the sign in keeps the address that was asked for; with one, it is a view of Ayuda.
    assert.deepEqual(frameRoute(path, { live: true }), { location: "/next/guias/?ver=novedades" }, path);
    assert.deepEqual(frameRoute(path, { live: false }), { location: "/next/?next=%2Fnext%2Fnoticias%2F" }, path);
  }
  for (const live of [false, true]) {
    assert.deepEqual(frameRoute("/next/noticias", { live }), { location: live ? "/next/guias/?ver=novedades" : "/next/noticias/" });
    for (const path of ["/next/noticias/x", "/next/noticias/index.htm", "/next/no-portada/", "/next/noticias/entrada/", "/next/conectar/otra/"]) assert.deepEqual(frameRoute(path, { live }), { status: 404 }, path);
  }
  // The entry accepts that way back: the same rule that entry.js writes.
  assert.match("/next/noticias/", /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/);
});

test("the menu leads to the page of each entry", () => {
  const menu = menuFor({ matrix, user: { role: "paid" }, issues: true, pages: PAGES });
  assert.deepEqual(Object.fromEntries(menu.help.map((item) => [item.id, item.href])),
    { aplicaciones: "/next/aplicaciones/", guias: "/next/guias/", noticias: "/next/noticias/", incidencias: "/next/incidencias/", conexiones: "/next/conexiones/" });
});

test("Noticias: by months, the most recent first, with a filter only if there are several kinds", () => {
  const site = { installation: { name: "Empresa Ejemplo", theme: "company" } }, apps = [{ id: "plane", name: "Plane" }];
  const page = (news) => newsPage({ site, lockup: "<svg></svg>", news, apps });
  const html = page({ items: [
    { app: null, title: "Aviso <b>uno</b>", date: "2026-10-14T09:00:00Z", body: "Texto con **negrita** y [enlace](https://ejemplo.invalid/a).\n\n- punto" },
    { app: "plane", title: "Novedad de noviembre", date: "2026-11-02T10:00:00Z", body: "" },
    { app: "plane", title: "Novedad de octubre", date: "2026-10-20T10:00:00Z", body: "<script>alert(1)</script>" },
  ] });
  assert.match(html, /<body class="ok ok-work" data-ok-issues="0" data-ok-current="noticias">/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/page\.js"><\/script>/);
  assert.deepEqual([...html.matchAll(/<h2 class="ok-h2" id="ok-n-([0-9-]+)">([^<]+)</g)].map((m) => [m[1], m[2]]), [["2026-11", "Noviembre de 2026"], ["2026-10", "Octubre de 2026"]]);
  assert.deepEqual([...html.matchAll(/<h3 class="ok-item-title">([^<]+)/g)].map((m) => m[1]), ["Novedad de noviembre", "Novedad de octubre", "Aviso &lt;b&gt;uno&lt;/b&gt;"]);
  assert.deepEqual([...html.matchAll(/data-ok-filter-value="([^"]+)" aria-pressed="(true|false)">([^<]+)/g)].map((m) => m.slice(1)), [["all", "true", "Todas"], ["plane", "false", "Plane"], ["house", "false", "Avisos de la casa"]]);
  assert.deepEqual([...html.matchAll(/data-ok-kind="([^"]+)"/g)].map((m) => m[1]), ["plane", "plane", "house"]);
  assert.match(html, /<div class="ok-prose"><p>Texto con <strong>negrita<\/strong> y <a href="https:\/\/ejemplo\.invalid\/a" rel="noopener">enlace<\/a>\.<\/p>\n<ul><li>punto<\/li><\/ul><\/div>/);
  assert.doesNotMatch(html, /<script>alert|\sstyle=|<style/);
  // A single kind of news: no filter. The example ones are never shown.
  assert.doesNotMatch(page({ items: [{ app: "plane", title: "Una", date: "2026-11-02T10:00:00Z" }] }), /data-ok-filter-value/);
  const empty = page({ example: true, items: [{ app: "plane", title: "De ejemplo", date: "2026-11-02T10:00:00Z" }] });
  assert.match(empty, /Todavía no hay noticias publicadas/);
  assert.doesNotMatch(empty, /De ejemplo|data-ok-filter-value/);
});

test("the BFF serves Ayuda, with the news in it, only with a team session", async (t) => {
  const f = await bff(t, { buildPages: true });
  const without = await f.request("/next/noticias/");
  assert.deepEqual([without.status, without.headers.get("location")], [302, "/next/?next=%2Fnext%2Fnoticias%2F"]);
  assert.equal((await f.request("/next/noticias", await f.signIn(ANA))).headers.get("location"), "/next/guias/?ver=novedades");
  const page = await f.request("/next/guias/", await f.signIn(ANA));
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /data-ok-current="help"/);
  assert.match(html, /data-ok-news-list="/);
  assert.match(html, /<nav class="ok-menu"[^>]*><ul>/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/help\.js\?v=[0-9a-f]{16})"/)[1])).text();
  assert.match(script, /from "\.\/work-frame\.js\?v=[0-9a-f]{16}"/);
  assert.doesNotMatch(await (await f.request("/next/guias/", await f.signIn(GUEST))).text(), /data-ok-menu|id="ok-data"/);
});

test("Guías: a main video, a group per tool, the written ones and the player", async () => {
  const guides = JSON.parse(await readFile(join(root, "content/guides.json"), "utf8"));
  const html = guidesPage({ site: { installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup: "<svg></svg>", guides });
  assert.match(html, /<body class="ok ok-work" data-ok-issues="0" data-ok-current="guias">/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/guides\.js"><\/script>/);
  // All the guides are there, each one once, with the tool it is filtered by.
  const cards = [...html.matchAll(/<article class="ok-video( is-featured)?" id="v-([a-z0-9-]+)" data-ok-kind="([a-z]+)"/g)].map((m) => [m[2], m[3], Boolean(m[1])]);
  assert.deepEqual(cards.map(([id]) => id).sort(), guides.guides.map((g) => g.id).sort());
  assert.deepEqual(cards.filter(([, , featured]) => featured).map(([id]) => id), [guides.guides[0].id]);
  for (const [id, kind] of cards) assert.equal(kind, guides.guides.find((g) => g.id === id).tool, id);
  // A video opens with a named button; the one that is not recorded offers nothing to press.
  const playable = guides.guides.filter((g) => g.video), soon = guides.guides.filter((g) => !g.video);
  assert.equal([...html.matchAll(/<button class="ok-video-poster" type="button" data-ok-play="([a-z0-9-]+)" aria-label="Ver el vídeo «[^"]+», \d+:\d\d">/g)].length, playable.length);
  assert.equal([...html.matchAll(/<div class="ok-video-poster is-soon">/g)].length, soon.length);
  for (const g of soon) assert.doesNotMatch(html, new RegExp(`data-ok-play="${g.id}"`));
  // The filter offers only tools with guides, and each group is of one.
  const options = [...html.matchAll(/data-ok-filter-value="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(options, ["all", ...Object.keys(guides.tools).filter((tool) => guides.guides.some((g) => g.tool === tool))]);
  // The written guides, and the player loads nothing until it is pressed.
  for (const href of ["/next/guias/webs/", "/next/conectar/plane/", "/next/conectar/correo/", "/next/conectar/clickup/", "/next/guias/movil/"]) assert.ok(html.includes(`<a class="ok-item-title" href="${href}">`), href);
  assert.match(html, /<dialog class="ok-dialog ok-player" aria-labelledby="ok-player-title" data-ok-player>/);
  assert.match(html, /<video controls playsinline preload="none"><\/video>/);
  assert.doesNotMatch(html, /\sstyle=|<style|\.mp4/);
});

test("the BFF serves Ayuda, with its versioned script and the guides in it", async (t) => {
  const f = await bff(t, { buildPages: true });
  assert.equal((await f.request("/next/guias/")).headers.get("location"), "/next/?next=%2Fnext%2Fguias%2F");
  const html = await (await f.request("/next/guias/", await f.signIn(ANA))).text();
  assert.match(html, /data-ok-current="help"/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/help\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const name of ["work-frame"]) assert.match(script, new RegExp(`from "\\./${name}\\.js\\?v=[0-9a-f]{16}"`));
  // The list of videos asks for a session.
  assert.notEqual((await f.request("/guias/videos.json")).status, 200);
  const videos = await (await f.request("/guias/videos.json", await f.signIn(ANA))).json();
  assert.ok(Object.values(videos).every((one) => one.src));
  // The titles the search box finds: every guide of the page, recorded or only in writing, and only with a session.
  assert.notEqual((await f.request("/guias/titles.json")).status, 200);
  const titles = await (await f.request("/guias/titles.json", await f.signIn(ANA))).json();
  const written = JSON.parse(/data-ok-help="([^"]*)"/.exec(html)[1].replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&#39;", "'").replaceAll("&amp;", "&")).guides.map((one) => one.id);
  assert.ok(Object.values(titles).some((one) => !one.video), "the example has guides without a recording");
  assert.deepEqual(Object.keys(videos).filter((id) => !written.includes(id)), ["nexo", "incidencias"], "every recorded guide is in Ayuda, but the two that an answer replaced");
  assert.deepEqual(Object.keys(titles).filter((id) => !written.includes(id)), [], "and nothing is found that is not there");
  for (const [id, { title, video }] of Object.entries(titles)) assert.deepEqual([Boolean(title.trim()), video], [true, Object.hasOwn(videos, id)], id);
  assert.doesNotMatch(await (await f.request("/next/guias/", await f.signIn(GUEST))).text(), /data-ok-menu|id="ok-data"/);
});

test("Aplicaciones: one card per application, in its groups, with its entry and its guide", async (t) => {
  const read = async (file) => JSON.parse(await readFile(join(root, "content", file), "utf8"));
  const [apps, guides] = await Promise.all([read("apps.json"), read("guides.json")]);
  const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));
  const html = appsPage({ site, lockup: "<svg></svg>", apps, guides });
  assert.match(html, /data-ok-current="aplicaciones">/);
  assert.deepEqual([...html.matchAll(/<article class="ok-card ok-app-card" id="app-([a-z]+)"/g)].map((m) => m[1]).sort(), apps.map((a) => a.id).sort());
  // Each card opens its application at its address, and links its complete card.
  for (const a of apps) assert.ok(html.includes(`<a class="ok-link" href="${PAGES[`app-${a.id}`] ?? `/apps/${a.id}/`}">Ficha completa</a>`), a.id);
  assert.match(html, /<a class="ok-btn is-primary is-sm" href="\/anuncios\/">Abrir<\/a>/);
  // The usual address of a page, also one with a fragment, is written as the page itself.
  for (const [url, page] of [["/#webs", PAGES.webs], ["/incidencias/", PAGES.incidencias]])
    assert.ok(appsPage({ site, lockup: "<svg></svg>", apps: [{ ...apps[0], url }], guides }).includes(`<a class="ok-btn is-primary is-sm" href="${page}">`), url);
  assert.doesNotMatch(html, /\{planeUrl\}|\{workspace\}|\{vaultUrl\}|\{correoUrl\}|\sstyle=|<style/);
  // The guide of an application is that of the page Guías.
  assert.match(html, /href="\/next\/guias\/#v-plane">Ver el vídeo</);
  const titles = [...html.matchAll(/<h2 class="ok-h2" id="ok-a-([a-z]+)">/g)].map((m) => m[1]);
  assert.deepEqual(titles, [...new Set(apps.map((a) => a.group))]);
});

test("Mi perfil: the theme and the mode are chosen in Aspecto, not in the bar of a module's page", async (t) => {
  const site = { installation: { name: "Empresa Ejemplo", theme: "company" } };
  // The bar leads to Mi perfil and to signing out, and nothing of appearance: neither in the pages of the shell nor in
  // those of the modules.
  const { rail } = frameChrome({ site, lockup: "<svg></svg>" });
  assert.doesNotMatch(rail, /data-ok-(theme|mode)-set/);
  assert.match(rail, /<a class="ok-me" href="\/next\/perfil\/" title="Mi perfil" data-ok-me>/);
  assert.doesNotMatch(rail, /data-ok-logout/);
  // «Saltar al contenido» is the first thing the keyboard reaches, before the brand, and <main> can take the focus.
  assert.match(rail, /^<aside class="ok-rail" id="ok-rail" aria-label="[^"]+">\n<a class="ok-skip ok-btn is-primary is-sm" href="#ok-main" data-ok-skip>Saltar al contenido<\/a>\n<a class="ok-brand"/);
  const html = profilePage({ site, lockup: "<svg></svg>" });
  assert.match(html, /<main class="ok-sheet" id="ok-main" tabindex="-1">/);
  const shellSource = await readFile(join(root, "public/_frame/v1/shell.js"), "utf8");
  assert.match(shellSource, /rail\.querySelector\("a\[href\]:not\(\[data-ok-skip\]\), button"\)/);
  assert.match(shellSource, /\[data-ok-skip\]"\)\?\.addEventListener\("click"[\s\S]{0,200}document\.querySelector\("main"\)[\s\S]{0,200}target\.focus\(\)/);
  assert.match(html, /data-ok-current="perfil">/);
  assert.match(html, /<h2 class="ok-h2" id="ok-s-look">Aspecto<\/h2>/);
  assert.deepEqual([...html.matchAll(/data-ok-theme-set="([a-z]+)"/g)].map((m) => m[1]), ["oiksys", "company"]);
  // Light and dark are also in the menu of the person, on the computer and on the phone.
  const look = html.slice(html.indexOf('id="ok-s-look"'), html.indexOf('id="mi-vista"'));
  assert.deepEqual([...look.matchAll(/data-ok-mode-set="([a-z]+)"/g)].map((m) => m[1]), ["light", "dark"]);
  assert.equal(html.split("data-ok-mode-set").length - 1, 6);
  // What a person chooses is on this page: nothing leads to another one of preferences.
  assert.doesNotMatch(html, /#perfil|ok-s-prefs/);
  assert.match(html, /<section class="ok-section" id="mi-vista" aria-labelledby="ok-s-views" data-ok-views-section hidden>/);
  // Mi agente is the first one: the written guides, and the place of the WhatsApp agent, hidden until it is known.
  const order = ['id="ok-s-agent">Mi agente<', "Conecta tu asistente", "data-ok-whatsapp hidden", 'id="ok-s-role"', 'id="ok-s-look"', 'id="ok-s-second"', 'id="ok-s-session"'].map((mark) => html.indexOf(mark));
  assert.ok(order.every((at, i) => at !== -1 && (i === 0 || at > order[i - 1])), String(order));
  const agent = html.slice(order[0], order[3]);
  assert.deepEqual([...agent.matchAll(/<a class="ok-item-title" href="([^"]+)">/g)].map((m) => m[1]), [PAGES.conectar, PAGES["conectar-plane"], PAGES["conectar-correo"], PAGES["conectar-clickup"]]);
  assert.match(agent, /nada más\./);
  assert.doesNotMatch(html, /agente de WhatsApp siguen/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/profile\.js/);
  assert.match(html, /<button class="ok-btn" type="button" data-ok-logout disabled>Salir<\/button>/);
  assert.doesNotMatch(html, /\sstyle=|<style/);
  // The BFF serves it only with a session, like the other pages.
  const f = await bff(t, { buildPages: true });
  assert.equal((await f.request("/next/perfil/")).headers.get("location"), "/next/?next=%2Fnext%2Fperfil%2F");
  const page = await f.request("/next/perfil/", await f.signIn(ANA));
  assert.equal(page.status, 200);
  const served = await page.text();
  assert.match(served, /data-ok-theme-set="company"/);
  assert.doesNotMatch(served.slice(served.indexOf('<aside class="ok-rail"'), served.indexOf("</aside>")), /data-ok-(theme|mode)-set/);
  // Its script is versioned, with each import fixed to what it loads, and brings the model of the WhatsApp agent.
  const src = served.match(/<script type="module" src="(\/_frame\/v1\/profile\.js\?v=[0-9a-f]{16})"/)?.[1];
  assert.ok(src, "«Mi perfil» does not load a versioned profile.js");
  const script = await (await f.request(src, await f.signIn(ANA))).text();
  for (const path of ["./page.js", "./es.js", "./dom.js", "./profile-model.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  assert.match(script, /"X-CSRF-Token": session\.csrf_token/);
  assert.equal((await f.request("/_frame/v1/profile-model.js", await f.signIn(ANA))).status, 200);
});

test("WhatsApp agent: only with a verified or accepted number; accepting or revoking carries the link and its version", () => {
  const binding = { state: "verified", last_four: "4821", binding_id: "33333333-3333-4333-8333-333333333333", version: 2 };
  assert.deepEqual(whatsappBlock(binding), { action: "opt_in", lastFour: "4821", invite: true, request: { action: "opt_in", binding_id: binding.binding_id, version: 2 } });
  assert.deepEqual(whatsappBlock({ ...binding, state: "opted_in" }), { action: "revoke", lastFour: "4821", invite: false, request: { action: "revoke", binding_id: binding.binding_id, version: 2 } });
  // With nothing to show, the part is not painted: with no link, pending, revoked or an answer that is not a link.
  for (const nothing of [null, undefined, {}, { state: "none" }, { state: "pending", last_four: "4821" }, { state: "revoked" }, { error: { code: "not_found" } }]) assert.equal(whatsappBlock(nothing), null);
});

test("Resultados: its form, and the menu leads to it", () => {
  const html = resultsPage({ site: { installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup: "<svg></svg>" });
  assert.match(html, /data-ok-current="results">/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/report\.js"><\/script>/);
  // The same fields that GET /api/sections/results asks for, all required and with their label.
  for (const name of ["from", "to", "compare_from", "compare_to"]) assert.match(html, new RegExp(`<label for="ok-r-${name}">(Desde|Hasta)</label><input class="ok-input" id="ok-r-${name}" name="${name}" type="date" required>`));
  assert.match(html, /<label for="ok-r-project">Proyecto<\/label><span class="ok-select"><select id="ok-r-project" name="project_id" required>/);
  assert.deepEqual([...html.matchAll(/data-ok-preset="(\d+)" aria-pressed="(true|false)"/g)].map((m) => [m[1], m[2]]), [["7", "true"], ["28", "false"], ["90", "false"]]);
  assert.doesNotMatch(html, /\sstyle=|<style/);
  const menu = menuFor({ matrix, user: { role: "paid" }, pages: PAGES });
  const entry = (id, m = menu) => [...m.top, ...m.areas.flatMap((area) => area.items)].find((item) => item.id === id);
  assert.equal(entry("results").href, "/next/resultados/");
  // A section with no page of its own opens its usual address.
  assert.equal(entry("webs", menuFor({ matrix, user: { role: "paid" }, pages: { ...PAGES, webs: undefined } })).href, "/#webs");
});

test("the report: why it could not be read and how its rows are named", () => {
  assert.equal(reportFailure({ status: 403 }), "denied");
  assert.equal(reportFailure({ status: 409, code: "read_limit" }), "too-big");
  // A 409 for another reason, a network failure or a 5xx are not «too large»: it is not retried by weeks.
  for (const error of [{ status: 409 }, { status: 409, code: "conflict" }, { status: 503 }, new TypeError("fetch failed"), undefined]) assert.equal(reportFailure(error), "down");
  const labels = { noBrand: "Sin marca", noVehicle: "Sin clasificar", noModel: "Sin producto" };
  const total = { current: 10, previous: 8 }, web = { current: 6, previous: 5 }, meta = { current: 4, previous: 3 };
  const rows = reportRows({ table: { rows: [{ brand: "Eluna", vehicle: "Nuevo", channels: { total, web }, meta }, { brand: null, vehicle: null, channels: { total } }] },
    models: { rows: [{ brand: "Eluna", model: null, vehicle: "Nuevo", channels: { total } }] } }, labels);
  assert.deepEqual(rows.brands, [{ label: "Eluna · Nuevo", comparison: total }, { label: "Sin marca · Sin clasificar", comparison: total }]);
  // The total is not repeated as a channel, and Meta goes with the channels of its row.
  assert.deepEqual(rows.channels, [{ label: "Eluna · Nuevo · web", comparison: web }, { label: "Eluna · Nuevo · Meta", comparison: meta }]);
  assert.deepEqual(rows.models, [{ label: "Eluna · Sin producto · Nuevo", comparison: total }]);
  // A reading with no table does not break the page.
  for (const segment of [undefined, {}, { table: {} }, { table: { rows: "x" }, models: { rows: null } }]) assert.deepEqual(reportRows(segment, labels), { brands: [], channels: [], models: [] });
});

test("Results serves the seven-day default and reads that comparison through the BFF", async (t) => {
  const data = { schema_version: "nexo-resultados.v1", report: { project_name: "Test group", sources: [] } };
  const expected = { workspace: "demo", project_id: ANA, from: "2026-11-13", to: "2026-11-19", compare_from: "2026-11-06", compare_to: "2026-11-12" };
  const f = await bff(t, { buildPages: true, planeFetch: (url) => {
    const params = new URL(url).searchParams;
    if (params.has("granularity") || Object.entries(expected).some(([key, value]) => params.get(key) !== value))
      return Response.json({ error: { code: "read_limit" } }, { status: 409 });
    return Response.json(data);
  } });
  assert.equal((await f.request("/next/resultados/")).headers.get("location"), "/next/?next=%2Fnext%2Fresultados%2F");
  const cookie = await f.signIn(ANA);
  const html = await (await f.request("/next/resultados/", cookie)).text();
  assert.match(html, /data-ok-current="results"/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/report\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const path of ["./page.js", "./es.js", "./dom.js", "./report-model.js", "../../results-model.js", "../../display-dates.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  // The report is still for whoever has a session, and without its four dates the API rejects it.
  assert.equal((await f.request("/api/sections/results")).status, 401);
  const bad = await f.request("/api/sections/results?project_id=x", cookie);
  assert.equal(bad.status, 400);
  const preset = Number(html.match(/data-ok-preset="(\d+)" aria-pressed="true"/)?.[1]);
  const query = new URLSearchParams({ project_id: ANA, ...periodPreset(preset, expected.to) });
  const result = await f.request("/api/sections/results?" + query, cookie);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), data);
  assert.doesNotMatch(await (await f.request("/next/resultados/", await f.signIn(GUEST))).text(), /data-ok-menu|id="ok-data"/);
});

test("Planificador: the empty board that plan.js fills in, with the installation's Plane", async () => {
  const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));
  const html = plannerPage({ site, lockup: "<svg></svg>" });
  assert.match(html, /data-ok-current="plan">/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/plan\.js"><\/script>/);
  assert.match(html, /<div data-ok-plan data-ok-plane="https:\/\/plane\.oiksys\.example">/);
  // Each gap that the script fills exists once.
  for (const part of ["lede", "months", "refresh", "type", "dealer", "shows", "kpis", "cycles", "brands", "models", "status", "board"]) assert.equal(html.split(`data-ok-plan-${part}`).length, 2, part);
  assert.match(html, /<label for="ok-plan-dealer">Cliente<\/label><span class="ok-select"><select id="ok-plan-dealer" data-ok-plan-dealer>/);
  assert.doesNotMatch(html, /\sstyle=|<style/);
  // With no address of Plane in the installation, the pieces stay as text: none is invented.
  assert.match(plannerPage({ site: { installation: { plane: "http://plane.example" } }, lockup: "" }), /data-ok-plane=""/);
  assert.equal(menuFor({ matrix, user: { role: "paid" }, pages: PAGES }).top.find((item) => item.id === "plan").href, "/next/planificador/");
});

test("the BFF serves the Planificador, with its script and its model", async (t) => {
  const f = await bff(t, { buildPages: true });
  assert.equal((await f.request("/next/planificador/")).headers.get("location"), "/next/?next=%2Fnext%2Fplanificador%2F");
  const html = await (await f.request("/next/planificador/", await f.signIn(ANA))).text();
  assert.match(html, /data-ok-current="plan"/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/plan\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const path of ["./page.js", "./es.js", "./dom.js", "./work-model.js", "../../planner-model.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  // The model that groups and adds up is the one the BFF also uses, served as it is.
  assert.equal((await f.request("/planner-model.js", await f.signIn(ANA))).status, 200);
  assert.doesNotMatch(await (await f.request("/next/planificador/", await f.signIn(GUEST))).text(), /data-ok-menu|id="ok-data"/);
});

test("Paid Media: its filters and one card per list", async () => {
  const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));
  const html = departmentPage({ site, lockup: "<svg></svg>", section: "paid" });
  assert.match(html, /data-ok-current="paid">/);
  assert.match(html, /<div class="ok-grid is-pairs" data-ok-dept="paid" data-ok-plane="https:\/\/plane\.oiksys\.example">/);
  // One card per list of the answer, with its gap and its «Siguiente página».
  assert.deepEqual([...html.matchAll(/data-ok-block="([a-z_]+)"/g)].map((m) => m[1]), Object.keys(BLOCKS.paid));
  assert.deepEqual([...html.matchAll(/data-ok-next="([a-z_]+)" hidden/g)].map((m) => m[1]), Object.keys(BLOCKS.paid));
  // The fields admitted by GET /api/sections/paid; «Tipo» is only of Estudio.
  const fields = (page) => [...page.slice(page.indexOf("<form")).matchAll(/ name="([a-z_]+)"/g)].map((m) => m[1]);
  assert.deepEqual(fields(html), ["project_id", "mine", "from", "to"]);
  assert.deepEqual(fields(departmentPage({ site, lockup: "", section: "studio" })), ["project_id", "mine", "kind", "from", "to"]);
  assert.doesNotMatch(html, /\sstyle=|<style/);
  assert.equal(menuFor({ matrix, user: { role: "paid" }, pages: PAGES }).areas.find((area) => area.id === "paid").items[0].href, "/next/paid-media/");
});

test("the lists of a department: what is missing is not empty, and each row says what it brings", () => {
  // A list that did not arrive, with an error or not available, is not shown as empty.
  for (const value of [undefined, null, {}, { error: { code: "x" }, items: [] }, { state: "unavailable", items: [] }, { items: "x" }]) assert.deepEqual(blockOf(value), { kind: "down" });
  assert.deepEqual(blockOf([]), { kind: "ready", items: [] });
  assert.deepEqual(blockOf({ items: [{ name: "a" }], total: 1 }), { kind: "ready", items: [{ name: "a" }] });
  for (const [status, kind] of [[403, "denied"], [500, "down"], [undefined, "down"]]) assert.equal(sectionFailure({ status }), kind);

  const labels = ES.dept.labels, link = (href) => (typeof href === "string" && href.startsWith("/demo/") ? "https://plane.example" + href : null);
  const piece = rowOf("ready", { work_item: { name: "Escapada Salina", href: "/demo/browse/A-1/" }, project: { identifier: "PRU" }, due_date: "2026-11-14", phase: "producing", kind: "video",
    assignees: [{ display_name: "Ana" }, { display_name: "Bea" }], reviewers: [{ display_name: "Carlos" }], delivery: { href: "/demo/browse/A-1/entrega" } }, link, labels);
  assert.equal(piece.name, "Escapada Salina");
  assert.equal(piece.href, "https://plane.example/demo/browse/A-1/");
  assert.equal(piece.date.iso, "2026-11-14");
  assert.deepEqual(piece.facts, ["PRU", "En producción", "Vídeo", "Ana, Bea", "Revisan: Carlos"]);
  assert.equal(piece.delivery, "https://plane.example/demo/browse/A-1/entrega");
  assert.deepEqual([piece.verdict, piece.metrics, piece.offer], [null, [], null]);
  // A link that is not of the installation's Plane is not linked, and with no name it is said.
  const loose = rowOf("pending", { href: "https://otro.example/x", phase: "desconocida", what: "otra" }, link, labels);
  assert.deepEqual([loose.name, loose.href, loose.facts], ["Sin título", null, ["Trabajo abierto", "Revisión"]]);

  // The figures of a statistic go with their period and their currency; with no reading it is said, it is not zero.
  const stat = rowOf("stats", { project: { name: "Prueba", identifier: "PRU" }, period: { from: "2026-10-01", to: "2026-10-31" }, currency: "EUR", spend: "1174.00", impressions: 108008, ctr: null, leads: 0 }, link, labels);
  assert.equal(stat.name, "Prueba");
  assert.equal(stat.metrics.length, 1);
  assert.equal(stat.metrics[0].currency, "EUR");
  assert.deepEqual(stat.metrics[0].values.map(([label]) => label), ["Inversión", "Impresiones", "CTR", "Leads"]);
  assert.equal(stat.metrics[0].values[2][1], "Sin lectura");
  assert.equal(stat.metrics[0].values[3][1], "0");
  assert.match(stat.metrics[0].period, /2026 – .*2026/);

  // An unknown verdict is «Sin datos», with no colour of good or bad.
  assert.deepEqual(rowOf("alerts", { ad: { name: "Anuncio 1" }, verdict: { state: "mal" }, value: null }, link, labels).verdict, { text: "Mal", tone: "bad" });
  assert.deepEqual(rowOf("performance", { creative: { name: "C" }, verdict: "raro" }, link, labels).verdict, { text: "Sin datos", tone: "" });
  assert.deepEqual(rowOf("alerts", { ad: { name: "Anuncio 1" }, value: null }, link, labels).facts, ["Sin lectura"]);

  // An offer with active ads: its state, until when it was valid, how many ads and which.
  const offer = rowOf("offer_alerts", { work_item: { name: "Oferta Faro" }, state: "vencida", valid_until: "2026-10-31", active_ads: 1, ads: [{ name: "Faro A", href: "/demo/x" }, { href: "//evil" }] }, link, labels).offer;
  assert.equal(offer.state, "Oferta vencida");
  assert.equal(offer.until.iso, "2026-10-31");
  assert.match(offer.until.text, /^Válida hasta 31 oct/);
  assert.equal(offer.ads, "1 anuncio activo");
  assert.deepEqual(offer.links, [{ name: "Faro A", href: "https://plane.example/demo/x" }, { name: "Anuncio", href: null }]);
  const unknown = rowOf("offer_alerts", { state: "otra", active_ads: -1 }, link, labels).offer;
  assert.deepEqual([unknown.state, unknown.until, unknown.ads, unknown.links], ["Validez no disponible", null, "Anuncios activos: sin lectura", []]);
});

test("the BFF serves Paid Media and Estudio", async (t) => {
  const f = await bff(t, { buildPages: true });
  assert.equal((await f.request("/next/paid-media/")).headers.get("location"), "/next/?next=%2Fnext%2Fpaid-media%2F");
  const html = await (await f.request("/next/paid-media/", await f.signIn(ANA))).text();
  assert.match(html, /data-ok-current="paid"/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/dept\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const path of ["./page.js", "./es.js", "./dom.js", "./work-model.js", "./dept-model.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  const model = await (await f.request(script.match(/from "\.(\/dept-model\.js\?v=[0-9a-f]{16})"/)[1].replace(/^/, "/_frame/v1"))).text();
  for (const path of ["../../display-dates.js", "../../display-numbers.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(model), path);
  const studio = await (await f.request("/next/estudio/", await f.signIn(ANA))).text();
  assert.match(studio, /data-ok-current="studio"/);
  assert.match(studio, /<div class="ok-grid" data-ok-dept="studio"/);
  // Estudio › Piezas is the flow of a piece: its own script, with its model and the approval of formats.
  const pieces = await (await f.request(studio.match(/src="(\/_frame\/v1\/pieces\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const path of ["./page.js", "./shell.js", "./menu-model.js", "./dept-model.js", "./pieces-model.js", "../../format-approvals.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(pieces), path);
  const piecesModel = await (await f.request(pieces.match(/from "\.(\/pieces-model\.js\?v=[0-9a-f]{16})"/)[1].replace(/^/, "/_frame/v1"))).text();
  for (const path of ["../../display-dates.js", "./dept-model.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(piecesModel), path);
  // The columns in the order of the flow, then the second view; the last column and that view wait hidden.
  assert.deepEqual([...studio.matchAll(/data-ok-block="([a-z_]+)"/g)].map((m) => m[1]), [...COLUMNS, "performance"]);
  assert.deepEqual([...studio.matchAll(/data-ok-block="([a-z_]+)" aria-labelledby="ok-b-[a-z]+" hidden/g)].map((m) => m[1]), ["approved", "performance"]);
  // Approving formats does not change with the page: without the function on in the BFF the route does not exist, with
  // or without a session.
  for (const cookie of [null, await f.signIn(ANA)]) assert.equal((await f.request("/api/sections/studio/format-approvals", cookie, { method: "POST", body: "{}" })).status, 404);
  assert.doesNotMatch(await (await f.request("/next/paid-media/", await f.signIn(GUEST))).text(), /data-ok-menu|id="ok-data"/);
});

// --- «Cómo se conecta» and the connector guides --------------------------------------------------------------

test("the BFF serves «Cómo se conecta» and the guides of the connectors", async (t) => {
  const f = await bff(t, { buildPages: true }), cookie = await f.signIn(ANA), guest = await f.signIn(GUEST);
  const pages = { "/next/conexiones/": "conexiones", "/next/conectar/": "guias", "/next/conectar/plane/": "guias", "/next/conectar/correo/": "guias", "/next/conectar/clickup/": "guias" };
  for (const [next, current] of Object.entries(pages)) {
    const noSession = await f.request(next);
    assert.deepEqual([noSession.status, noSession.headers.get("location")], [302, "/next/?" + new URLSearchParams({ next })], next);
    const page = await f.request(next, cookie), html = await page.text();
    assert.equal(page.status, 200, next);
    assert.ok(html.includes(`data-ok-current="${current}"`), next);
    assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=|<script(?![^>]*\ssrc=)(?! type="application\/json" id="ok-data">)|\{marca\}|\{MARCA\}/i, next);
    // Every class of the page is the frame's.
    const classes = [...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/));
    assert.deepEqual(classes.filter((name) => !/^(ok(-[a-z0-9-]+)?|is-[a-z-]+)$/.test(name)), [], next);
    assert.doesNotMatch(await (await f.request(next, guest)).text(), /data-ok-menu|id="ok-data"/, next);
  }
  // The map (its drawing: tests/architecture.test.mjs) and a card for each application, which leads to the one of Aplicaciones.
  const html = await (await f.request("/next/conexiones/", cookie)).text();
  for (const mark of ["data-architecture-edge", "data-architecture-node"]) {
    const drawing = html.slice(html.indexOf('class="ok-dg-wide"'));
    assert.ok([...drawing.slice(0, drawing.indexOf("</svg>")).matchAll(new RegExp(`${mark}="([^"]+)"`, "g"))].length > 5, mark);
  }
  const catalogue = JSON.parse(await readFile(join(root, "content/apps.json"), "utf8")).map((app) => `app-${app.id}`);
  const apps = [...html.matchAll(/<article class="ok-card ok-app-card" id="(app-[a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...apps].sort(), [...catalogue, "app-issues", "app-webs"].sort());
  for (const id of apps) assert.ok(html.includes(`href="/next/aplicaciones/#${id}"`), id);
  assert.match(html, /<section class="ok-section ok-doc" id="que-vive-donde">\s*<h2 class="ok-h2" id="ok-c-where-0">Qué vive dónde<\/h2>/);
  assert.equal([...html.matchAll(/<table class="ok-table is-rows is-text" role="table" aria-labelledby="ok-c-where-\d+">/g)].length, 1);
  // Its phone form: each cell names its column.
  assert.match(html, /<td role="cell" data-ok-label="[^"]+">/);
  // Each guide leads to the others, and the address to copy has its button and its script.
  const hub = await (await f.request("/next/conectar/", cookie)).text();
  for (const href of ["/next/conectar/plane/", "/next/conectar/correo/", "/next/conectar/clickup/"]) assert.ok(hub.includes(`<a class="ok-btn is-sm" href="${href}">Ver la guía</a>`), href);
  const [plane, mail, clickup] = await Promise.all(["plane", "correo", "clickup"].map(async (id) => (await f.request(`/next/conectar/${id}/`, cookie)).text()));
  assert.match(plane, /<ol class="ok-crumbs"><li><a href="\/next\/guias\/">Guías<\/a><\/li><li><a href="\/next\/conectar\/">Guías de IA<\/a><\/li><li aria-current="page">MCP de [A-Za-z]+<\/li><\/ol>/);
  assert.match(plane, /<code id="ok-mcp-url">https:\/\/[a-z.]+\/mcp<\/code><button class="ok-btn is-sm" type="button" data-ok-copy="ok-mcp-url">Copiar<\/button>/);
  assert.match(mail, /<code>https:\/\/[a-z.]+\/mcp\/…<\/code> \(la tuya, la que copiaste\)/);
  // What each guide has to warn of, in both programs.
  assert.match(clickup, /Solo para consultar/, "the connector of ClickUp also writes");
  assert.match(clickup, /Team y Enterprise/, "in Team or Enterprise an administrator turns it on");
  for (const page of [plane, mail, clickup]) {
    for (const text of ["claude.ai", "chatgpt.com", "Add custom MCP server", "Connection → Server URL", "Aún no se han probado con una cuenta real"]) assert.ok(page.includes(text), text);
    assert.ok(!page.includes("Modo desarrollador"), "the way of OpenAI today does not ask for the developer mode");
  }
  for (const page of [plane, mail]) for (const text of ["Customize → Connectors", "Add custom connector", "23 oct 2026"]) assert.ok(page.includes(text), text);
  const script = await (await f.request(plane.match(/src="(\/_frame\/v1\/connect\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const name of ["page", "es"]) assert.match(script, new RegExp(`from "\\./${name}\\.js\\?v=[0-9a-f]{16}"`));
  assert.ok((await (await f.request("/next/aplicaciones/", cookie)).text()).includes('<a class="ok-link" href="/next/conexiones/">'));
});

test("Webs: its place, its sheet and the classes of the frame", async () => {
  const site = JSON.parse(await readFile(join(root, "deploy/example/site.json"), "utf8"));
  const html = websPage({ site, lockup: "<svg></svg>" });
  assert.match(html, /data-ok-current="webs"/);
  assert.match(html, /<div class="ok-webs" data-ok-webs aria-busy="true"><\/div>/);
  assert.match(html, /<link rel="stylesheet" href="\/_frame\/v1\/webs\.css">/);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/webs\.js"><\/script>/);
  assert.doesNotMatch(html, /style=|<script(?![^>]* src=)/);
  assert.deepEqual(frameRoute("/next/webs/", { live: false }), { location: "/next/?next=%2Fnext%2Fwebs%2F" });
  assert.equal(menuFor({ matrix, user: { role: "studio" }, pages: PAGES }).areas.find((area) => area.id === "studio").items.find((item) => item.id === "webs").href, "/next/webs/");

  // /webs.js keeps its markup and its class names; the frame dresses each one. A class it writes and the map does
  // not know would arrive without style, so every one is listed, and what the map names exists in a stylesheet.
  const source = await readFile(join(root, "public/webs.js"), "utf8");
  const written = new Set([...source.matchAll(/(?<![a-z-])(?:ox|shell|webs)-[a-z0-9-]+/g)].map((m) => m[0]).concat(["chip", "is-secondary", "is-ghost"]));
  assert.ok(written.size > 20, `only ${written.size} classes`);
  assert.deepEqual([...written].filter((name) => !Object.hasOwn(WEBS_CLASSES, name)), []);
  const sheets = (await Promise.all(["frame.css", "webs.css"].map((name) => readFile(join(root, "public/_frame/v1", name), "utf8")))).join("\n");
  const named = new Set(Object.values(WEBS_CLASSES).flatMap((value) => value.split(" ").filter(Boolean)));
  assert.deepEqual([...named].filter((name) => !sheets.includes(`.${name}`)), []);
  // The module itself: without the map every class is its own; an inherited name is not a class.
  assert.match(source, /Object\.hasOwn\(UI, name\) \? UI\[name\] : name/);
  assert.match(source, /export function mountWebs\(\{ host, request, csrfHeaders, getSession, ui = \{\}, guide = "\/guias\/webs\/" \}\)/);
  // The written guide: its usual address unless the page names its own.
  assert.equal(source.match(/link\("Guía[^"]*", guide\)/g)?.length, 2);
  assert.doesNotMatch(source.replace(/guide = "\/guias\/webs\/"/, ""), /"\/guias\/webs\/"/);
  assert.match(await readFile(join(root, "public/_frame/v1/webs.js"), "utf8"), /guide: PAGES\["guia-webs"\]/);
});

test("the BFF serves Webs, with its module versioned; the API of Webs does not change", async (t) => {
  const f = await bff(t, { buildPages: true });
  assert.equal((await f.request("/next/webs/")).headers.get("location"), "/next/?next=%2Fnext%2Fwebs%2F");
  assert.equal((await f.request("/next/webs")).headers.get("location"), "/next/webs/");
  const cookie = await f.signIn(ANA), html = await (await f.request("/next/webs/", cookie)).text();
  assert.match(html, /data-ok-current="webs"/);
  const sheet = await f.request(html.match(/href="(\/_frame\/v1\/webs\.css\?v=[0-9a-f]{16})"/)[1]);
  assert.equal(sheet.status, 200);
  assert.match(sheet.headers.get("content-type"), /^text\/css/);
  const script = await (await f.request(html.match(/src="(\/_frame\/v1\/webs\.js\?v=[0-9a-f]{16})"/)[1])).text();
  for (const path of ["./page.js", "./session.js", "./webs-classes.js", "../../webs.js"]) assert.ok(new RegExp(`from "${path.replaceAll(".", "\\.")}\\?v=[0-9a-f]{16}"`).test(script), path);
  const module = await f.request(script.match(/from "\.\.\/\.\.(\/webs\.js\?v=[0-9a-f]{16})"/)[1]);
  assert.equal(module.status, 200);
  assert.match(await module.text(), /export function mountWebs/);
  // The page brings no data: Webs answers the person through its own API.
  const list = await f.request("/api/webs", cookie);
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).webs, []);
  assert.equal((await f.request("/api/webs")).status, 401);
  assert.doesNotMatch(await (await f.request("/next/webs/", await f.signIn(GUEST))).text(), /data-ok-webs/);
});
