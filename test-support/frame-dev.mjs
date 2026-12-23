// The new frame on a real BFF with the flag on, for looking at it (#946): node test-support/frame-dev.mjs [port]
// Postgres in WASM, a synthetic person and synthetic Anuncios answers. http://localhost:<port>/next/ is the entry
// page; /__entrar signs the synthetic person in (/__entrar?quien=dueno, the owner); ?anuncios=403|503|vacio|parcial|moneda|ok changes what Anuncios answers; ?lote=si|no, whether Anuncios has the batch read of the totals (no: 405, as an older image, and Inicio reads client by client); ?muro=ok|vacio|503, the wall of /anuncios/; ?equipo=ok|vacio|plane|503 and ?crm=ok|vacio|403|503, the module reads of /equipo/ and /crm/;
// ?buscador=ok|no|vacio|parcial|503|401|429|429-una|lento|bff does it for the search of the top bar (no: search off, the box is not shown; bff: the real BFF answers);
// ?noticias=ok|muchas|aviso|vacio puts synthetic news in /next/noticias/ (ok: seven over three months; muchas: forty over eight; aviso: the house notice of the new interface as written in docs/avisos/, then the ones of ok; vacio: the build's page, which has none; frame-dev-news.mjs);
// ?marco=defecto|previa says in the session whether the frame is the default one (frame_default: true: no preview line, nothing that leads to today's pages);
// ?rol=sin|si takes the confirmed role out of the session (the person then proposes one in Mi perfil → Tu rol and Inicio says so); ?perfil=ok|503|401|falla|sin-patch changes what /api/profile answers (falla: it reads, and the save fails; sin-patch: PATCH answers 405, as an older image); ?permisos=ok|lectura|ninguno|sin-nombres|503|401|403|bff, the permissions of Mi perfil and of the menu without a role (lectura: only reading Anuncios, CRM and Tableros; bff: the real BFF answers) and ?mias=ok|vacio|no|503, its tools (no: tools off, 404);
// ?vistas=no|si: the person's views (oiksys-views.v1). no (the default): /api/views/v1/* answers 404, as with the flag off; si: the real BFF answers, with Views on;
// ?incidencias=ok|vacio|admin|403|503|401|falla changes what the module `issues` answers at /api/issues/* (vacio: nothing shared; admin: who administers; falla: it reads, and sending fails);
// ?administradores=ok|uno|muchos|vacio|404|503|bff says who administers (GET /api/bff/v1/administrators: two names, one, five, none, an older BFF, a failure; bff: the real BFF answers), for «sin acceso» and Mi perfil → Tu rol;
// ?vinculo=ok|falta|falta-admin says whether the person's account has its Plane link: without it the session has no projects and says so (plane_connected: false), and every GET /api/sections/* answers 409 plane_link_required (falta: with the address where the person connects it; falta-admin: without it, as an installation with no connection route of its own or an emergency session);
// ?proyectos=si|ninguno|503 controls the linked person's project list: ninguno also empties Piezas; 503 retains the connection but /me could not confirm the list.
// ?clientes=ok|vacio|uno|muchos|sin-plane|503|404|403 is what GET /api/bff/v1/my-clients answers for «Clientes» (/next/clientes/): ok, the four clients of Anuncios, two of them with
// a Plane project of the person, Motor Levante without one, and one more Anuncios does not read; uno, only Grupo Sur Motor; muchos, sixteen (the list gets its filter box);
// sin-plane, the same list without the clients seen only through Plane (plane_membership_known: false: with ?vinculo=falta the line of the missing link, else «Plane no responde»); 404, an older BFF without the read; ?crm-cliente=ok|unlinked|no_window|not_in_crm|404|503, what Anuncios answers to /clients/<id>/crm (oiksys-ads.crm.v1);
// with ?planificador= and ?departamento= the client page's Plan del mes and Piezas abiertas fail the same way (each limited to the client's project);
// ?plan=, ?avisos=, ?notificaciones=, ?recepcion=, ?planificador=, ?departamento=, ?resultados=, ?whatsapp= and ?entrada= do the same for the daily plan, the notices, the report of Resultados, the WhatsApp binding of Mi perfil and the logins the entry offers.
// ?datos=ok|vacio|muchos sets every source of data at once (the walk of a role with nothing and with a lot): `muchos`
// is twenty-four things to do, sixteen clients (one with a very long name), long lists in Estudio and Paid Media, a
// full Planificador and feeds as full as Plane gives them (ten notifications, fifty conversations); each source also takes `muchos` on its own (?plan=muchos, ?anuncios=muchos…).
// ?rol=<id> gives the session any role of roles.json (admin, studio, accounts…); /__entrar?quien=invitado signs the guest in.
import { createServer } from "node:http";
import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { bff, manifiesto, publicar, ANA, OWNER, GUEST } from "./herramientas.mjs";
import { withNews } from "./frame-dev-news.mjs";

const closers = [], t = { after: (fn) => closers.push(fn) };
// The visible name is the product's (OikSys), as in production; the build's default is the retired provisional one.
// The team's tools (/m/<name>/), served by the real BFF with tools on: the page of the shell with the tool in its
// sandboxed frame, its CSP and the permission of who looks. ?herramientas=ok|ninguna|403: ok, the person may use
// them; 403, the panel does not let them; ninguna, there is none for them. The last two give the same answers, as in
// production: the BFF does not tell a tool the person may not use from one that is not there (404, and a menu with
// no tools). /m/ejemplo/ is the example tool of the repository (ejemplo/dist/, which is not in git:
// `pnpm install --frozen-lockfile && pnpm build` in ejemplo/); without that build it is the stand-in. /m/muestra/ is
// always the stand-in (test-support/frame-tool/): buttons, filters, a form, a table and the empty and failing states.
let publishedMode = "ok";
const toolCatalogue = JSON.parse(await readFile(new URL("../devkit/catalogo/capacidades.openapi.json", import.meta.url), "utf8"));
const f = await bff(t, { construir: true, newFrame: true, buscador: true, views: true, marca: "OikSys", permiso: () => publishedMode === "ok", catalogo: () => ({ oiksys_sha: "0".repeat(40), catalogo: toolCatalogue }) });
async function bundle(folder, at = "") {
  const files = {};
  for (const entry of await readdir(new URL(at, folder), { withFileTypes: true })) {
    if (entry.isDirectory()) Object.assign(files, await bundle(folder, `${at}${entry.name}/`));
    else files[at + entry.name] = await readFile(new URL(at + entry.name, folder));
  }
  return files;
}
const standIn = await bundle(new URL("./frame-tool/", import.meta.url)), example = await bundle(new URL("../ejemplo/dist/", import.meta.url)).catch(() => null);
await publicar(f.raiz, manifiesto("muestra", { titulo: "Muestra", capacidades: [], permisos: [] }), standIn);
await publicar(f.raiz, example ? JSON.parse(await readFile(new URL("../ejemplo/oiksys-modulo.json", import.meta.url), "utf8")) : manifiesto("ejemplo", { titulo: "Ejemplo", capacidades: [], permisos: [] }), example ?? standIn);
const cookie = await f.sesion(ANA), ownerCookie = await f.sesion(OWNER);
// Webs (/next/webs/) runs on the real BFF. One web with two versions is there from the start, created as the
// owner would; /__entrar?quien=dueno signs the owner in, who can add, publish, decide and administer.
function tar(entries) {
  const blocks = [];
  for (const [name, data = "", type = "0"] of entries) {
    const bytes = Buffer.from(data), h = Buffer.alloc(512);
    h.write(name, 0, 100); h.write("0000644\0", 100); h.write("0000000\0", 108); h.write("0000000\0", 116);
    h.write(bytes.length.toString(8).padStart(11, "0") + "\0", 124); h.write("00000000000\0", 136); h.fill(32, 148, 156); h.write(type, 156); h.write("ustar\0", 257); h.write("00", 263);
    h.write(h.reduce((a, b) => a + b, 0).toString(8).padStart(6, "0") + "\0 ", 148);
    blocks.push(h, bytes, Buffer.alloc((512 - bytes.length % 512) % 512));
  }
  return Buffer.concat([...blocks, Buffer.alloc(1024)]);
}
{
  const mine = { cookie: `__Host-nexo=${ownerCookie}` }, { csrf_token: csrf } = await (await fetch(f.base + "/auth/session", { headers: mine })).json();
  const created = await (await fetch(f.base + "/api/webs", { method: "POST", headers: { ...mine, origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json" },
    body: JSON.stringify({ slug: "ejemplo-marco", name: "Web de ejemplo", project_id: null, source: { type: "upload" } }) })).json();
  for (const label of ["propuesta-uno", "propuesta-dos"]) await fetch(`${f.base}/api/webs/ejemplo-marco/ingest?label=${label}&source_type=upload`, { method: "POST",
    headers: { authorization: "Bearer " + created.publish_token, "content-type": "application/gzip" }, body: gzipSync(tar([["./", "", "5"], ["./index.html", `<h1>${label}</h1>`]])) });
}
let mode = "ok", planMode = "ok", noticesMode = "ok", feedMode = "ok", inboxMode = "ok", resultsMode = "ok", plannerMode = "ok", deptMode = "ok", whatsappMode = "verified", entryMode = "propio";
// The lists of a department (GET /api/sections/paid and /studio). ?departamento=ok|vacio|parcial|403|503;
// ?aprobar=ok|503|401|sin changes what approving formats answers (sin: the person cannot approve).
// Rows repeated up to `n`, each with its own id and name (one of them long), for ?…=muchos.
const LONG = "Automóviles y Vehículos Industriales del Mediterráneo Oriental";
function swell(rows, n) {
  if (!Array.isArray(rows) || !rows.length) return rows;
  return Array.from({ length: n }, (_, i) => {
    const row = structuredClone(rows[i % rows.length]);
    if (i >= rows.length && row.work_item) { row.work_item.id = `${row.work_item.id}-${i}`; row.work_item.name = `${row.work_item.name} · ${i + 1}`; delete row.approval; }
    if (i === 3 && row.work_item) row.work_item.name = `Carrusel de la campaña de invierno con las cuatro ofertas de financiación, renting y entrega inmediata de ${LONG}`;
    if (i === 3 && row.ad) row.ad.name = `Entrega inmediata · carrusel de las cuatro ofertas de ${LONG}`;
    if (i === 5 && row.project) row.project.name = LONG;
    if (i === 5 && row.client) row.client.name = LONG;
    return row;
  });
}
function department(section, query) {
  const [status, body] = departmentOnce(section, query);
  if (deptMode !== "muchos" || status !== 200) return [status, body];
  for (const key of ["ready_to_publish", "stats", "alerts", "offer_alerts"]) if (body[key]?.items) body[key].items = swell(body[key].items, key === "stats" ? 16 : 24);
  for (const key of ["pending", "to_review", "performance"]) if (Array.isArray(body[key])) body[key] = swell(body[key], 24);
  return [status, body];
}
function departmentOnce(section, query) {
  if (deptMode === "403") return [403, { error: { code: "forbidden" } }];
  if (deptMode === "503") return [503, { error: { code: "request_failed" } }];
  const empty = deptMode === "vacio" || projectsMode === "ninguno", person = (display_name) => ({ id: `00000000-0000-4000-8000-${String([...display_name].reduce((sum, c) => sum + c.charCodeAt(0), 0)).padStart(12, "0")}`, display_name });
  const piece = (n, name, extra = {}) => ({ work_item: { id: String(n), name, href: `/demo/browse/SUR-${n}/` }, project: { identifier: "SUR", name: "Grupo Sur Motor" }, ...extra });
  const page2 = query.has("cursor_ready_to_publish");
  if (section === "paid") return [200, { schema_version: "nexo-paid.v1",
    ready_to_publish: { items: empty ? [] : page2 ? [piece(31, "VN Tiguan 329 € noviembre", { due_date: "2026-11-20", kind: "design", approved_at: "2026-11-15T16:20:00+00:00", formats: ["1080x1080"], linked_ads: 0 })]
      : [piece(12, "VN Polo R-Line 239 € noviembre", { due_date: "2026-11-14", kind: "design", assignees: [person("Marta Gil")], delivery: { href: "/demo/browse/SUR-12/" }, approved_at: "2026-11-12T10:05:00+00:00", formats: ["1080x1080", "1080x1920"], linked_ads: 0 }),
        piece(15, "Vídeo Golf entrega inmediata", { due_date: "2026-11-16", kind: "video", assignees: [person("Luis Pardo"), person("Marta Gil")], approved_at: "2026-11-14T09:30:00+00:00", formats: ["1080x1920"], linked_ads: 0 })] },
    stats: deptMode === "parcial" ? { state: "unavailable" } : { items: empty ? [] : [{ project: { identifier: "SUR", name: "Grupo Sur Motor" }, period: { from: "2026-10-12", to: "2026-11-10" }, currency: "EUR", spend: "4212.40", impressions: 318402, ctr: "2.11", leads: 318, cpl: "13.25" },
      { project: { identifier: "NOR", name: "Concesionario Norte" }, period: { from: "2026-10-12", to: "2026-11-10" }, currency: "EUR", spend: "3640.00", impressions: 251007, ctr: null, leads: 241, cpl: "15.10" }] },
    alerts: { items: empty ? [] : [{ ad: { name: "Entrega inmediata · carrusel" }, client: { name: "Grupo Sur Motor" }, verdict: { state: "mal" }, value: "Fatiga: frecuencia 4,2", href: "/demo/browse/SUR-9/" }, { ad: { name: "Financiación 0 %" }, client: { name: "Concesionario Norte" }, verdict: "vigilar", value: null }] },
    offer_alerts: { items: empty ? [] : [piece(7, "Oferta Kia Sportage octubre", { state: "vencida", valid_until: "2026-10-27", active_ads: 3, ads: [{ name: "Sportage · imagen 1", href: "/demo/browse/SUR-7/" }, { name: "Sportage · vídeo" }] }), piece(8, "Oferta Golf sin fecha", { state: "sin_fecha", active_ads: 1 })] },
    next_cursor: empty || page2 ? {} : { ready_to_publish: "c2" } }];
  // Estudio: three formats that can be approved (the second fails in Plane), a proposal and a format without approval data.
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const approval = (n) => ({ project_id: uuid(1), work_item_id: uuid(n + 100), execution_id: uuid(n), expected_review_version: 0, expected_issue_revision: "2026-11-10T00:00:00Z", artifact_sha256: "a".repeat(64) });
  // Limited to one project (the page of a client): the second synthetic project has nothing open.
  if (query.get("project_id") === "22222222-2222-4222-8222-222222222222") return [200, { schema_version: "nexo-estudio.v1", pending: [], to_review: [], performance: [], next_cursor: {} }];
  return [200, { schema_version: "nexo-estudio.v1",
    pending: empty ? [] : [piece(21, "Carrusel Sportage noviembre", { due_date: "2026-11-13", phase: "producing", kind: "design", assignees: [person("Marta Gil")] }), piece(22, "Vídeo entrega inmediata", { due_date: "2026-11-18", phase: "needs_information", kind: "video", assignees: [] }),
      // The flow of a piece (#1236): every phase `pending` gives, a late piece, one with no date and nobody, and the
      // piece of the proposal in review (50), which Plane also gives here as «producing».
      ...(query.has("project_id") ? [] : [piece(23, "Story Black Friday seminuevos", { due_date: null, phase: "briefing", kind: "design", assignees: [] }), piece(24, "Carrusel renting Stonic diciembre", { due_date: "2099-12-04", phase: "ready_for_design", kind: "design", assignees: [person("Luis Pardo")] }),
        piece(25, "Vídeo testimonio taller", { due_date: "2026-11-09", phase: "needs_attention", kind: "video", assignees: [person("Marta Gil"), person("Luis Pardo")] }), piece(50, "Propuesta campaña diciembre", { due_date: "2099-12-01", phase: "producing", kind: "design", assignees: [person("Marta Gil")] })]),
      ...(query.has("project_id") ? ["Banner taller invierno", "Story EV3 prueba", "Carrusel Stonic renting", "Post neumáticos 4x3", "Vídeo Picanto financiación"].map((name, i) => piece(60 + i, name, { kind: "design" })) : [])],
    to_review: empty ? [] : [...[1, 2, 3].map((n) => piece(40 + n, `Formato ${n} · 1080×1350`, { what: "format", approval: approval(n), reviewers: [person("Luis Pardo")] })),
      piece(50, "Propuesta campaña diciembre", { what: "proposal", approval: approval(50), since: "2026-11-11T08:00:00+00:00", reviewers: [person("Luis Pardo")] }), piece(51, "Formato sin datos de aprobación", { what: "format" })],
    performance: deptMode === "parcial" ? { state: "unavailable" } : empty ? [] : [{ creative: { name: "Carrusel Polo R-Line" }, client: { name: "Grupo Sur Motor" }, verdict: "bien", metrics: { spend: "812.30", leads: 41, cpl: "19.81" }, currency: "EUR", period: { from: "2026-10-01", to: "2026-10-31" } }],
    next_cursor: {} }];
}
// What Plane answers to an approval: the first format is approved, the rest fail. ?aprobar=ok|503|401.
let approveMode = "ok";
function approve(body) {
  if (approveMode === "401") return [401, { error: { code: "invalid_token" } }];
  if (approveMode === "503") return [503, { error: { code: "approval_unavailable" } }];
  return [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map((item, i) => (i ? { execution_id: item.execution_id, status: "failed", error: { code: "author_cannot_approve", status: 403 } } : { execution_id: item.execution_id, status: "approved", review_version: 1 })) }];
}
// The board of the Planificador (GET /api/sections/planner): the fixture of its tests, in the workspace of the
// synthetic person. ?planificador=ok|vacio|403|404|grande|503.
const PLANNER = JSON.parse((await readFile(new URL("../tests/fixtures/planificador/noviembre.json", import.meta.url), "utf8")).replaceAll('"/ejemplo/', '"/demo/'));
function planner(query) {
  const failure = { 403: [403, "forbidden"], 404: [404, "not_found"], grande: [409, "read_limit"], 503: [503, "request_failed"] }[plannerMode];
  if (failure) return [failure[0], { error: { code: failure[1] } }];
  const month = query.get("month") ?? PLANNER.month;
  // Limited to one project (the page of a client): the fixture's rows of the project that stands for it.
  if (query.has("project_id")) {
    const own = { [PROJECTS[0].id]: "00000000-0000-4000-8000-0000000000a1", [PROJECTS[1].id]: "00000000-0000-4000-8000-0000000000a2" }[query.get("project_id")];
    const only = (rows) => (own && plannerMode !== "vacio" && month === PLANNER.month ? rows.filter((row) => row.project_id === own) : []);
    return [200, { ...PLANNER, month, projects: PLANNER.projects.filter((entry) => entry.project.id === own), current: only(PLANNER.current), previous: only(PLANNER.previous), next_cursor: {} }];
  }
  if (plannerMode === "muchos" && month === PLANNER.month) {
    const more = (rows) => Array.from({ length: rows.length * 8 }, (_, i) => { const row = structuredClone(rows[i % rows.length]), n = Math.floor(i / rows.length);
      if (n) { row.work_item.id = row.work_item.id.slice(0, -4) + String(1000 + i); row.work_item.key = `${row.work_item.key}-${n}`; row.work_item.name = `${row.work_item.name} · ${n + 1}`; }
      return row; });
    return [200, { ...PLANNER, current: more(PLANNER.current), previous: more(PLANNER.previous) }];
  }
  return [200, plannerMode === "vacio" || month !== PLANNER.month ? { ...PLANNER, month, previous_month: new Date(Date.parse(month + "-01T00:00:00Z") - 86400_000).toISOString().slice(0, 7), current: [], previous: [], next_cursor: {} } : PLANNER];
}
// The projects of the synthetic person and a report (GET /api/sections/results). ?resultados=ok|vacio|403|grande|503.
const PROJECTS = [{ id: "11111111-1111-4111-8111-111111111111", name: "Grupo Sur Motor", identifier: "SUR" }, { id: "22222222-2222-4222-8222-222222222222", name: "Concesionario Norte", identifier: "NOR" }];
function results(query) {
  if (resultsMode === "403") return [403, { error: { code: "forbidden" } }];
  if (resultsMode === "503") return [503, { error: { code: "request_failed" } }];
  if (resultsMode === "grande" || (resultsMode === "semanal" && query.get("granularity") !== "week")) return [409, { error: { code: "read_limit" } }];
  if (resultsMode === "vacio") return [200, { report: null }];
  const weekly = query.get("granularity") === "week", n = weekly ? 4 : 28;
  const points = (base, gap) => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.parse(query.get(base)) + i * (weekly ? 7 : 1) * 86400_000).toISOString().slice(0, 10), metrics: { total: i === gap ? null : Math.round(8 + 6 * Math.sin(i / 3 + (base === "from" ? 0 : 1)) + i / 4) } }));
  const cmp = (current, previous) => ({ current, previous });
  const segment = (unit, k) => ({ unit, status: unit === "lead" ? "complete" : "partial", series: { granularity: weekly ? "week" : "day", current: points("from", 9), previous: points("compare_from", -1) },
    table: { total: { total: cmp(318 * k, 287 * k) }, rows: [
      { brand: "Kia", vehicle: "Nuevo", channels: { total: cmp(180 * k, 150 * k), web: cmp(100 * k, 90 * k), teléfono: cmp(80 * k, 60 * k) }, meta: cmp(64 * k, 71 * k) },
      { brand: "Kia", vehicle: "Ocasión", channels: { total: cmp(98 * k, 104 * k) } },
      { brand: null, vehicle: null, channels: { total: cmp(40 * k, 0) } }] },
    models: { rows: [{ brand: "Kia", model: "Sportage", vehicle: "Nuevo", channels: { total: cmp(74 * k, 61 * k) } }, { brand: "Kia", model: null, vehicle: "Nuevo", channels: { total: cmp(null, 12) } }] } });
  const tables = [segment("lead", 1), segment("opportunity", 0.25)];
  return [200, { report: { project_name: PROJECTS.find((project) => project.id === query.get("project_id"))?.name ?? "Proyecto", totals: tables, sources: [{ name: "CRM del concesionario", provider: "Sintético", tables: [segment("lead", 0.5)] }] }, unavailable: [{ dimension: "comercial" }] }];
}
// The daily plan of the person (nexo-plan.v1), as /api/sections/plan answers it. ?plan=ok|vacio|parcial|503.
function plan() {
  if (planMode === "503") return [503, { error: "request_failed" }];
  const item = (section, title, reason, extra = {}) => ({ title, reason, href: "/demo/projects/pln/issues/1", urgent: false, scope: "own", date: new Date().toISOString().slice(0, 10), source: { section }, ...extra });
  const items = planMode === "vacio" ? [] : [
    item("hoy", "Subir a Meta las piezas aprobadas de Grupo Sur Motor", "Estudio las aprobó ayer; la campaña empieza el lunes.", { urgent: true }),
    item("paid", "Cambiar la oferta de octubre de Kia Sportage", "Venció el 27-10 y 3 anuncios activos la siguen enseñando.", { urgent: true, scope: "shared" }),
    item("hoy-jev", "Revisar el anuncio «Entrega inmediata»", "Jev lo marca como fatigado desde hace 4 días."),
    item("hoy", "Revisar el presupuesto de diciembre con Cuentas", "Concesionario Norte lleva el 65 % de noviembre en 11 días.", { date: "2026-11-12" }),
    // One for each group of «Te toca hoy» (#1234): this week and later.
    item("hoy", "Entregar el carrusel de Stonic renting", "Vence esta semana.", { date: new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10) }),
    item("hoy", "Empezar el vídeo de entrega inmediata", "Vence dentro de un mes.", { date: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10) }),
  ];
  if (planMode === "muchos") for (let i = 0; i < 20; i++) items.push(item(["hoy", "paid", "hoy-jev"][i % 3],
    i === 2 ? `Preparar el informe mensual de resultados, con el detalle por marca, modelo y canal, para la reunión con ${LONG}` : `Revisar la pieza ${i + 1} de la campaña de noviembre`,
    i === 4 ? "Lleva nueve días sin cambios, el cliente ha escrito dos veces por WhatsApp y la oferta que anuncia vence este viernes; hay que decidir hoy si se cambia o se pausa." : "Espera tu visto bueno.",
    { urgent: i % 7 === 0, ...(i % 5 === 0 ? { scope: "shared" } : {}) }));
  const sources = { hoy: { state: "available" }, jev: { state: planMode === "parcial" ? "unavailable" : "available" }, ofertas: { state: "available" }, recepcion: { state: "available" } };
  return [200, { schema_version: "nexo-plan.v1", state: planMode === "parcial" ? "partial" : "available", more: planMode === "ok", sources, items }];
}

const CLIENTS = [["cl_sur", "Grupo Sur Motor", 4212.4, 318, 3890, 287], ["cl_norte", "Concesionario Norte", 3640, 241, 3410, 252], ["cl_levante", "Motor Levante", 2318.5, 187, 2400, 179], ["cl_centro", "Talleres del Centro", 1402.2, 76, 1310, 93]];
// The wall of Anuncios (/anuncios/ reads /clients/<id>/ads, /series, /readings, /heatmap and /breakdown), shaped as
// the module's API answers them (modulos/anuncios/web/muro.js paints exactly these fields). ?muro=ok|vacio|503:
// vacio is a client with no ads and no figures; 503 fails the three reads of the wall. Figures are synthetic and
// the same on every load. The detail of an ad (/ads/<id> and its /series) is the ad of the wall with its technical
// ids; an id that is not on the wall is a 404. Aciertos and the CRM block are not here: they say «no se puede leer».
let wallMode = "ok";
const WALL_ADS = [
  ["Sportage · oferta de noviembre", "good", "ACTIVE", "single", "Kia", "Vehículo nuevo", 412.4, 31, 2.4],
  ["Ocasión certificada · carrusel", "warn", "ACTIVE", "carousel", "Kia", "Vehículo de ocasión", 388.1, 14, 1.6],
  ["Taller · revisión de invierno", "bad", "ACTIVE", "video", "Kia", "Posventa", 301.75, 4, 0.7],
  ["EV3 · prueba de conducción", "insufficient", "ACTIVE", "single", "Kia", "Vehículo nuevo", 96.3, 2, 1.1],
  ["Stonic · renting particulares", "good", "ACTIVE", "dynamic", "Kia", "Renting", 254.9, 19, 2.1],
  ["Campaña de marca · vídeo largo", "unknown", "ACTIVE", "video", null, null, 143.2, 0, 0.4],
  ["Picanto · financiación", "warn", "CAMPAIGN_PAUSED", "single", "Kia", "Vehículo nuevo", 77.05, 3, 1.3],
  // A short name: its link is narrower than a finger unless the styles give it room.
  ["4x3", "good", "ACTIVE", "carousel", "Kia", "Posventa", 188.6, 16, 2.9],
];
function wall([id, , spend, leads, prevSpend, prevLeads], what) {
  if (wallMode === "503" && what !== "heatmap" && what !== "breakdown") return [503, { error: "unavailable" }];
  const empty = wallMode === "vacio", seed = id.length, wave = (i, k) => 0.55 + 0.45 * Math.sin((i + seed) * k) ** 2;
  const group = { currency: "EUR", definition_id: "leads", data_origin: "synthetic" }, round = (n) => Math.round(n * 100) / 100;
  if (what === "series") {
    const day = (i) => new Date(Date.UTC(2026, 9, 14 + i)).toISOString().slice(0, 10);
    return [200, { step_days: 1, groups: empty ? [] : [{ ...group, points: Array.from({ length: 30 }, (_, i) => {
      const s = round(spend / 30 * wave(i, 0.7) * 1.4), l = i === 11 ? null : Math.round(leads / 30 * wave(i, 1.3) * 1.5);
      return { date: day(i), spend: i === 11 ? null : s, leads: l, cpl: l ? round(s / l) : null };
    }) }] }];
  }
  if (what === "heatmap") return [200, { groups: empty ? [] : [{ ...group, timezone: "Europe/Madrid", cells: Array.from({ length: 168 }, (_, i) => {
    const hour = i % 24, on = hour >= 7 && hour <= 23;
    return { weekday: Math.floor(i / 24), hour, spend: on ? round(spend / 120 * wave(i, 0.31) * (hour > 17 ? 1.8 : 1)) : null, ctr: on ? round(0.6 + 2 * wave(i, 0.9)) : null };
  }) }] }];
  if (what === "breakdown") return [200, { groups: empty ? [] : [{ ...group, timezone: "Europe/Madrid", leads_status: "ok", values: [["instagram", 0.58], ["facebook", 0.34], ["audience_network", 0.08]].map(([value, share]) => {
    const l = Math.round(leads * share);
    return { value, spend: round(spend * share), leads: l, cpl: l ? round(spend * share / l) : null };
  }) }] }];
  const ads = empty ? [] : WALL_ADS.map(([name, cls, status, format, brand, activity, adSpend, adLeads, ctr], i) => ({
    id: `00000000-0000-4000-8000-${String(seed * 100 + i).padStart(12, "0")}`, name, effective_status: status, creative: { format }, thumbnail: null,
    verdict: cls === "unknown" ? { class: "unknown", source: "none", missing_reason: "not_in_run" } : { class: cls, source: "jev", confidence: 0.55 + i * 0.05, uncertain: i === 1, age_seconds: 3600 * (2 + i) },
    business_line: brand ? { status: "classified", brand: { id: "kia", name: brand }, activity: { id: "a", name: activity } } : { status: "unclassified" },
    metrics: [{ ...group, current: { spend: adSpend, leads: adLeads, cpl: adLeads ? round(adSpend / adLeads) : null, ctr } }],
    advice: i % 3 === 2 ? [{ reader: "claude", model: "synthetic", reason: "CPL tres veces sobre el objetivo.", action: "Pausar y mover el presupuesto al anuncio de oferta." }, { reader: "codex", model: "synthetic", reason: "Pocas impresiones.", action: "Cambiar la primera imagen." }] : [],
  }));
  if (what === "readings") return [200, { jev: empty ? null : { missing_reason: null },
    review: { count: empty ? 0 : 3, items: ads.filter((ad) => ["bad", "warn"].includes(ad.verdict.class)).map((ad) => ({ name: ad.name, class: ad.verdict.class, confidence: ad.verdict.confidence, uncertain: ad.verdict.uncertain, spend: ad.metrics[0].current.spend, cpl: ad.metrics[0].current.cpl, currency: "EUR" })) },
    readers: empty ? [] : [
      { reader: "claude", model: "synthetic", read_at: "2026-11-12T07:10:00Z", stale: false, plan: [{ action: "Pausar «Taller · revisión de invierno».", why: "Gasta 301,75 € con 4 leads." }, { action: "Subir un 20 % el presupuesto de «Sportage · oferta de noviembre».", why: "CPL más bajo de la cuenta." }] },
      { reader: "codex", model: "synthetic", read_at: "2026-11-11T07:12:00Z", stale: true, plan: [] },
    ] }];
  const cpl = round(spend / leads), prevCpl = round(prevSpend / prevLeads), pct = (now, before) => round((now - before) / before * 100);
  const by = (cls) => ads.filter((ad) => ad.verdict.class === cls).length;
  return [200, { count: ads.length, results: ads, next_cursor: null,
    cohort_counts: { delivering: ads.length, not_delivering: empty ? 0 : 5, rejected: empty ? 0 : 1 },
    kpis: { ads: ads.length, by_verdict: Object.fromEntries(["bad", "warn", "insufficient", "good", "unknown"].map((cls) => [cls, by(cls)])) },
    facets: { brands: empty ? [] : [{ value: "kia", name: "Kia", count: 7 }, { value: "none", name: "Sin marca", count: 1 }] },
    totals: empty ? [] : [{ ...group, period: { from: "2026-10-14", to: "2026-11-12" }, coverage: { requested_days: 30, days_with_rows: 29, failed_days: 1 },
      current: { spend, leads, cpl, ctr: 1.9 }, previous: { spend: prevSpend, leads: prevLeads, cpl: prevCpl }, change: { spend_percent: pct(spend, prevSpend), leads_percent: pct(leads, prevLeads), cpl_percent: pct(cpl, prevCpl) } }] }];
}
// The module reads of Administración (/equipo/) and of the CRM (/crm/), shaped as their APIs answer them. The rest of
// what /equipo/ reads (/api/admin/*: roles, permissions, settings, access, audit) is the real BFF of this harness.
// ?equipo=ok|vacio|plane|503: Plane's side of Personas (oiksys-team.personas.v1) crossed with the people of the BFF:
// ok has one person who matches, one deactivated in Plane and one only in Plane; vacio, nobody in Plane; plane, Plane
// down (424 plane_unavailable: only the BFF's people show); 503, the module down. Bajas (oiksys-team.bajas.v1): none.
// ?crm=ok|vacio|403|503: GET /api/crm/v1/clients (oiksys-crm.sources.v1): ok has a client with two sources and one
// without data yet, an archived one, one with no source and two the person cannot see; vacio, no client.
let equipoMode = "ok", crmMode = "ok";
async function equipo(path, cookie) {
  if (equipoMode === "503") return [503, { error: { code: "module_unavailable" } }];
  if (path === "/bajas") return [200, { schema_version: "oiksys-team.bajas.v1", bajas: [] }];
  if (path !== "/personas") return [404, { error: { code: "not_found" } }];
  if (equipoMode === "plane") return [424, { error: { code: "plane_unavailable" } }];
  const ours = equipoMode === "vacio" ? [] : (await (await fetch(f.base + "/api/admin/people", { headers: { cookie } })).json()).users ?? [];
  const people = ours.map((user, i) => ({ id: user.id, display_name: user.display_name, first_name: "", last_name: "", role: i === 0 ? "admin" : "member", active: i !== 1 }));
  if (ours.length) people.push({ id: "00000000-0000-4000-8000-0000000000aa", display_name: "", first_name: "Solo", last_name: "en Plane", role: "member", active: true },
    { id: "00000000-0000-4000-8000-0000000000ab", display_name: "Cliente invitado", first_name: "", last_name: "", role: "guest", active: true });
  return [200, { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people } }];
}
function crm() {
  if (crmMode === "403") return [403, { error: { code: "forbidden" } }];
  if (crmMode === "503") return [503, { error: { code: "module_unavailable" } }];
  const id = (n) => `cl_0000000000000000000000000${n}`;
  const source = (n, client_name, client_state, provider, source_name, hours, leads, appointments, sales) => ({ source_id: `src-${n}-${provider}`, client_id: id(n), client_name, client_state, provider, source_name,
    observed_at: new Date(Date.UTC(2026, 10, 12, 6) - hours * 3600e3).toISOString(), leads_observed: leads, appointments_observed: appointments, appointments_provisional: Math.round(appointments / 8), sales_observed: sales, sales_provisional: sales > 5 ? 1 : 0 });
  const client = (n, client_name, client_state, sources_total, sources_without_data = []) => ({ client_id: id(n), client_name, client_state, sources_total, sources_without_data });
  if (crmMode === "vacio") return [200, { schema: "oiksys-crm.sources.v1", sources: [], clients: [], denied_clients: 0 }];
  return [200, { schema: "oiksys-crm.sources.v1", denied_clients: 2,
    sources: [source(1, "Concesionario Norte", "active", "walcu", "Walcu Norte", 2, 120, 30, 9), source(1, "Concesionario Norte", "active", "motorflash", "Motorflash", 30, 44, 12, 3),
      source(2, "Grupo Sur Motor", "active", "hubspot", null, 5, 310, 81, 22), source(3, "Autos Centro", "archived", "walcu", "Walcu Centro", 400, 18, 2, 0)],
    clients: [client(1, "Concesionario Norte", "active", 3, [{ source_id: "src-1-hubspot", provider: "hubspot", source_name: null }]), client(2, "Grupo Sur Motor", "active", 1),
      client(3, "Autos Centro", "archived", 1), client(4, "Talleres Levante", "active", 0)] }];
}
let batchMode = "si";
// The CRM results of a client as Anuncios reads them (GET /clients/<id>/crm, oiksys-ads.crm.v1). ?crm-cliente=ok|unlinked|no_window|not_in_crm|404|503:
// ok has two sources, one without sales yet; Talleres del Centro is never in the CRM.
let crmClientMode = "ok";
function crmOfClient(id) {
  if (!adsClients().some(([own]) => own === id)) return [404, { error: "not_found" }];
  if (crmClientMode === "404" || crmClientMode === "503") return [Number(crmClientMode), { error: crmClientMode === "404" ? "not_found" : "unavailable" }];
  const status = id === "cl_centro" ? "not_in_crm" : crmClientMode;
  const source = (provider, source_name, leads, appointments, sales, complete = true) => ({ source_id: `src-${provider}`, provider, source_name, timezone_name: "Europe/Madrid", complete,
    counts: { leads_total: leads, appointments_total: appointments, sales_total: sales }, null_reasons: sales == null ? { sales_total: ["provisional"] } : {} });
  return [200, { schema: "oiksys-ads.crm.v1", client_id: id, status, from: "2026-10-13", to: "2026-11-11", spend: { currency: "EUR", amount: "1200.00", reason: null },
    sources: status === "ok" ? [source("walcu", null, 214, 61, 9), source("hubspot", "Formulario web", 88, 20, null, false)] : [] }];
}
const MANY = ["Alba", "Brisa", "Cardelta", "Duero", "Ebro", "Faro", "Gredos", "Hispalis", "Ibérica", "Júcar", "Lumbre", "Miño"]
  .map((name, i) => [`cl_extra${i + 1}`, i === 2 ? LONG : `Concesionario ${name}`, 900 + 317.35 * i, 40 + 23 * i, 1000 + 290 * i, 38 + 25 * i]);
const adsClients = () => (mode === "muchos" ? [...CLIENTS, ...MANY] : CLIENTS);
function anuncios(path) {
  if (mode === "403") return [403, { error: "forbidden" }];
  if (mode === "503") return [503, { error: "unavailable" }];
  if (path === "/clients") return [200, { clients: mode === "vacio" ? [] : adsClients().map(([id, name]) => ({ id, name, wall_enabled: true })) }];
  const read = path.match(/^\/clients\/([^/]+)\/(ads|series|readings|heatmap|breakdown)$/), client = read && adsClients().find(([id]) => id === read[1]);
  if (client) return wall(client, read[2]);
  const one = path.match(/^\/clients\/([^/]+)\/ads\/([^/]+)(\/series)?$/), owner = one && adsClients().find(([id]) => id === one[1]);
  if (owner) {
    const [status, body] = wall(owner, "ads");
    if (status !== 200) return [status, body];
    const ad = body.results.find((item) => item.id === one[2]);
    if (!ad) return [404, { error: "not_found" }];
    if (one[3]) return wall(owner, "series");
    return [200, { ad: { ...ad, external_ad_id: "120210000000000001", campaign_id: "120210000000000002", adset_id: "120210000000000003", created_time: "2026-10-02T08:00:00+0000" },
      account: { name: "Cuenta sintética", external_account_id: "act_000000000000001" } }];
  }
  // The batch read (oiksys-ads.clients-totals.v1): each client's own answer, or its error. ?lote=no: an image without it.
  if (path === "/clients/totals") {
    if (batchMode === "no") return [405, { error: "method_not_allowed" }];
    return [200, { schema: "oiksys-ads.clients-totals.v1", clients: adsClients().map(([client_id]) => {
      const [status, totals] = anuncios(`/clients/${client_id}/totals`);
      return status === 200 ? { client_id, totals } : { client_id, error: { code: "unavailable" } };
    }) }];
  }
  const crm = path.match(/^\/clients\/([^/]+)\/crm$/);
  if (crm) return crmOfClient(crm[1]);
  const row = adsClients().find(([id]) => path === `/clients/${id}/totals`);
  if (!row) return [404, { error: "not_found" }];
  if (mode === "parcial" && row[0] === "cl_norte") return [503, { error: "unavailable" }];
  const [, , spend, leads, prevSpend, prevLeads] = row;
  return [200, { groups: [{ currency: mode === "moneda" && row[0] === "cl_centro" ? "USD" : "EUR", definition_id: "leads", data_origin: "synthetic", current: { spend, leads }, previous: { spend: prevSpend, leads: prevLeads }, change: { leads_percent: (leads - prevLeads) / prevLeads * 100 } }] }];
}

// The search of the top bar (oiksys-busqueda.v1), over the synthetic clients and two tools.
// ?buscador=ok|no|vacio|parcial|503|401|429|429-una|lento|bff: `parcial` has more clients than fit and tools that fail;
// `429` is the request limit on every search (Retry-After: 1) and `429-una`, on every other one, so the retry answers.
let myClientsMode = "ok";
let limited = false, linkMode = "ok", searchMode = "ok", frameMode = "previa", roleMode = "si", profileMode = "ok", adminsMode = "ok";
let projectsMode = "si";
let permissionsMode = "ok", toolsMode = "ok";
const ADMINS = { ok: ["Ana Ruiz", "Luis Pardo"], uno: ["Ana Ruiz"], muchos: ["Ana Ruiz", "Luis Pardo", "Marta Gil", "Olga Sanz", "Pablo Vera"], vacio: [] };
const TOOLS = [["ejemplo", "Ejemplo"], ["calculadora-cuotas", "Calculadora de cuotas"]];
async function searchAnswer(query) {
  if (searchMode === "no") return [404, { error: { code: "not_found" } }];
  if (searchMode === "401") return [401, { error: { code: "invalid_token" } }];
  if (searchMode === "503") return [503, { error: { code: "request_failed" } }];
  if (searchMode === "lento") await new Promise((resolve) => setTimeout(resolve, 3000));
  const q = query.trim().toLocaleLowerCase(), has = ([, name]) => searchMode !== "vacio" && name.toLocaleLowerCase().includes(q);
  return [200, { schema_version: "oiksys-busqueda.v1", fuentes: [
    { fuente: "clientes", estado: searchMode === "parcial" ? "parcial" : "ok", resultados: CLIENTS.filter(has).map(([id, titulo]) => ({ tipo: "cliente", id, titulo, url: `/anuncios/?cliente=${id}` })) },
    searchMode === "parcial" ? { fuente: "herramientas", estado: "error", resultados: [] }
      : { fuente: "herramientas", estado: "ok", resultados: TOOLS.filter(has).map(([id, titulo]) => ({ tipo: "herramienta", id, titulo, url: `/m/${id}/`, contexto: "Herramienta del equipo" })) }] }];
}

// Incidencias (/api/issues/*, the module `issues`, which is not here): a synthetic person with two incidences
// shared, or who administers, as the module answers. ?incidencias=ok|vacio|admin|403|503|401|falla.
let issuesMode = "ok", issueNumber = 40;
const ISSUE_REPOS = ["empresa-ejemplo/plane", "empresa-ejemplo/portal"];
const ISSUES = [{ repo: ISSUE_REPOS[0], number: 12, title: "El tablero no guarda el orden de las columnas", state: "open" }, { repo: ISSUE_REPOS[1], number: 7, title: "Falta el botón de exportar en Resultados", state: "closed" }];
const issueUsers = [{ id: "p-ana", label: "Ana Nueva", active: true, createRepos: [ISSUE_REPOS[0]], grants: [{ repo: ISSUE_REPOS[0], number: 12 }], revision: 3 }, { id: "p-luis", label: "Luis Pardo", active: true, createRepos: [], grants: [], revision: 1 }];
function issues(path, query, data) {
  if (["401", "403", "503"].includes(issuesMode)) return [Number(issuesMode), { error: issuesMode === "403" ? "Tu cuenta no tiene acceso a Incidencias. Pide acceso al administrador." : "unavailable" }];
  const admin = issuesMode === "admin";
  if (path === "me") return [200, { id: "p-ana", label: "Ana Nueva", admin, createRepos: admin ? ISSUE_REPOS : [ISSUE_REPOS[0]], grants: issuesMode === "vacio" || admin ? [] : ISSUES.map(({ repo, number }) => ({ repo, number })) }];
  if (path === "issues") return [200, { items: ISSUES, nextOffset: null }];
  if (path === "issue") {
    const found = ISSUES.find((one) => one.repo === query.get("repo") && one.number === Number(query.get("number"))) ?? { repo: query.get("repo"), number: Number(query.get("number")), title: "Incidencia de ejemplo", state: "open" };
    return [200, { ...found, updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), body: "Al mover una columna y recargar, vuelve a su sitio.\n\n## Pasos\n\n1. Abrir el tablero\n2. Mover «En curso»\n3. Recargar\n\n```\nPUT /columns 409\n```\n\n---\nCreada desde OikSys por Luis Pardo · 00000000-0000-4000-8000-000000000002." }];
  }
  if (path === "create") return issuesMode === "falla" ? [502, { error: "GitHub no ha respondido. Vuelve a intentarlo en unos minutos." }] : [200, { repo: data.repo, number: ++issueNumber }];
  if (path === "admin") return [200, { users: issueUsers, repositories: ISSUE_REPOS, pending: [{ email: "antigua@example.com", motivo: "sin-entrada-plane", active: true, createRepos: [ISSUE_REPOS[0]], grants: [] }],
    requests: [], activity: [{ at: new Date(Date.now() - 3_600_000).toISOString(), action: "issue.created", actor: "p-luis", repo: ISSUE_REPOS[0], number: 31 }, { at: new Date(Date.now() - 86_400_000).toISOString(), action: "issue.grant", actor: "p-ana", target: "p-ana", repo: ISSUE_REPOS[0], number: 12 }] }];
  const user = issueUsers.find((one) => one.id === data?.id);
  if (path === "admin/grant" && user) { user.grants = user.grants.filter((g) => g.repo !== data.repo || g.number !== data.number).concat(data.allow ? [{ repo: data.repo, number: data.number }] : []); user.revision++; return [200, { ok: true }]; }
  if (path === "admin/user") { if (user) Object.assign(user, { active: data.active, createRepos: data.createRepos, revision: user.revision + 1 }); else issueUsers.push({ id: data.id, label: data.label, active: false, createRepos: [], grants: [], revision: 1 }); return [200, { ok: true }]; }
  if (path === "admin/pending") return [200, { ok: true }];
  return [404, { error: "No existe." }];
}

let newsMode = "vacio", viewsMode = "no";
const front = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.searchParams.has("datos")) {
    const all = { vacio: "vacio", muchos: "muchos" }[url.searchParams.get("datos")] ?? "ok";
    mode = planMode = noticesMode = feedMode = inboxMode = plannerMode = deptMode = myClientsMode = adminsMode = equipoMode = crmMode = wallMode = all;
    newsMode = all === "muchos" ? "muchas" : all;
    resultsMode = toolsMode = issuesMode = all === "vacio" ? "vacio" : "ok";
  }
  if (url.searchParams.has("buscador")) searchMode = url.searchParams.get("buscador");
  if (url.searchParams.has("vistas")) viewsMode = url.searchParams.get("vistas");
  if (viewsMode !== "si" && /^\/api\/views\/v1(\/|$)/.test(url.pathname)) return res.writeHead(404, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: { code: "not_found" } }));
  if (url.searchParams.has("marco")) frameMode = url.searchParams.get("marco");
  if (url.searchParams.has("noticias")) newsMode = url.searchParams.get("noticias");
  if (url.searchParams.has("rol")) roleMode = url.searchParams.get("rol");
  if (url.searchParams.has("vinculo")) linkMode = url.searchParams.get("vinculo");
  if (url.searchParams.has("proyectos")) projectsMode = url.searchParams.get("proyectos");
  if (url.searchParams.has("perfil")) profileMode = url.searchParams.get("perfil");
  // An older BFF image: PATCH /api/profile is not there (405) and «Tu rol» saves with GET+PUT.
  if (url.pathname === "/api/profile" && profileMode === "sin-patch" && req.method === "PATCH")
    return res.writeHead(405, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: "method_not_allowed" }));
  if (url.searchParams.has("administradores")) adminsMode = url.searchParams.get("administradores");
  if (url.pathname === "/api/bff/v1/administrators" && adminsMode !== "bff") {
    const names = ADMINS[adminsMode], status = names ? 200 : adminsMode === "404" ? 404 : 503;
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" })
      .end(JSON.stringify(names ? { schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) } : { error: { code: status === 404 ? "not_found" : "unavailable" } }));
  }
  if (url.pathname === "/api/profile" && (["503", "401"].includes(profileMode) || (profileMode === "falla" && req.method !== "GET")))
    return res.writeHead(profileMode === "401" ? 401 : 503, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: "request_failed" }));
  if (url.pathname === "/api/bff/v1/buscar" && searchMode !== "bff") {
    if (searchMode === "429" || (searchMode === "429-una" && (limited = !limited)))
      return res.writeHead(429, { "content-type": "application/json", "cache-control": "no-store", "retry-after": "1" }).end(JSON.stringify({ error: { code: "rate_limited" } }));
    const [status, body] = await searchAnswer(url.searchParams.get("q") ?? "");
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // «Clientes»: the person's clients (oiksys.bff-my-clients.v1), synthetic. The IDs are those of Anuncios here.
  if (url.searchParams.has("clientes")) myClientsMode = url.searchParams.get("clientes");
  if (url.pathname === "/api/bff/v1/my-clients") {
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    if (["503", "404", "403"].includes(myClientsMode)) return send(Number(myClientsMode), { error: { code: { 503: "unavailable", 404: "not_found", 403: "forbidden" }[myClientsMode] } });
    const project = { cl_sur: PROJECTS[0].id, cl_norte: PROJECTS[1].id };
    const ads = CLIENTS.map(([id, name]) => ({ id, name, plane_project_id: project[id] ?? null }));
    const extra = [{ id: "cl_ribera", name: "Ribera Hermanos", plane_project_id: null }];
    const many = MANY.map(([id, name]) => ({ id, name, plane_project_id: null }));
    const clients = { vacio: [], uno: ads.slice(0, 1), muchos: [...ads, ...extra, ...many], "sin-plane": ads.map((client) => ({ ...client, plane_project_id: null })) }[myClientsMode] ?? [...ads, ...extra];
    return send(200, { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: myClientsMode !== "sin-plane", clients: clients.sort((a, b) => a.name.localeCompare(b.name, "es")) });
  }
  if (url.searchParams.has("crm-cliente")) crmClientMode = url.searchParams.get("crm-cliente");
  // «Lo que puedes ver y hacer» of Mi perfil: the three self-reads of the BFF, synthetic.
  if (url.searchParams.has("permisos")) permissionsMode = url.searchParams.get("permisos");
  if (url.searchParams.has("mias")) toolsMode = url.searchParams.get("mias");
  if (["/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/clientes"].includes(url.pathname) && permissionsMode !== "bff") {
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    const what = url.pathname.split("/").pop(), grant = (all, clients = []) => ({ all, clients }), none = grant(false);
    if (["401", "403"].includes(permissionsMode)) return send(Number(permissionsMode), { error: { code: permissionsMode === "401" ? "invalid_token" : "forbidden" } });
    if (what === "clientes") return permissionsMode === "sin-nombres" ? send(503, { error: { code: "unavailable" } })
      : send(200, { schema_version: "oiksys.bff-clientes.v1", clients: CLIENTS.slice(0, 3).map(([id, name]) => ({ id, name })) });
    if (what === "my-tools") return toolsMode === "no" ? send(404, { error: { code: "not_found" } }) : toolsMode === "503" ? send(503, { error: { code: "unavailable" } })
      : send(200, { schema_version: "oiksys.bff-my-tools.v1", tools: toolsMode === "vacio" ? [] : [{ name: "ejemplo", title: "Ejemplo", description: "Una herramienta de ejemplo del equipo.", path: "/m/ejemplo/" }, { name: "resumen", title: "Resumen semanal", description: "", path: "/m/resumen/" }] });
    if (permissionsMode === "503") return send(503, { error: { code: "unavailable" } });
    const ids = CLIENTS.map(([id]) => id), empty = permissionsMode === "ninguno";
    // lectura: only reading, in Anuncios (three clients), CRM (all) and Tableros: a person without a role then sees
    // those three in the menu; nothing in Plane or the MCP.
    if (permissionsMode === "lectura") return send(200, { schema_version: "oiksys.bff-my-permissions.v1", apps: [
      { id: "plane", per_client: true, actions: { leer: none, editar: none, borrar: none } },
      { id: "anuncios", per_client: true, actions: { leer: grant(false, ids.slice(0, 3)), editar: none, borrar: none } },
      { id: "crm", per_client: true, actions: { leer: grant(true), editar: none, borrar: none } },
      { id: "tableros", per_client: false, actions: { leer: grant(true), editar: none, borrar: none } },
      { id: "mcp", per_client: false, actions: { leer: none, editar: none, borrar: none } }] });
    return send(200, { schema_version: "oiksys.bff-my-permissions.v1", apps: [
      { id: "plane", per_client: true, actions: { leer: grant(!empty), editar: empty ? none : grant(false, ids.slice(0, 2)), borrar: none } },
      { id: "anuncios", per_client: true, actions: { leer: empty ? none : grant(false, ids.slice(0, 3)), editar: empty ? none : grant(false, ids.slice(0, 1)), borrar: none } },
      // One client more than the client list names: counted, and said to have no name here.
      { id: "crm", per_client: true, actions: { leer: empty ? none : grant(false, ids), editar: none, borrar: none } },
      { id: "tableros", per_client: false, actions: { leer: grant(!empty), editar: grant(!empty), borrar: none } },
      { id: "mcp", per_client: false, actions: { leer: grant(!empty), editar: none, borrar: none } }] });
  }
  if (url.searchParams.has("anuncios")) mode = url.searchParams.get("anuncios");
  if (url.searchParams.has("lote")) batchMode = url.searchParams.get("lote");
  if (url.searchParams.has("muro")) wallMode = url.searchParams.get("muro");
  if (url.searchParams.has("herramientas")) publishedMode = url.searchParams.get("herramientas");
  if (url.searchParams.has("equipo")) equipoMode = url.searchParams.get("equipo");
  if (url.searchParams.has("crm")) crmMode = url.searchParams.get("crm");
  if (url.searchParams.has("plan")) planMode = url.searchParams.get("plan");
  // The notices of the departments (nexo-avisos.v1). ?avisos=ok|vacio|503.
  if (url.searchParams.has("avisos")) noticesMode = url.searchParams.get("avisos");
  // The person's account without its Plane link (oiksys-frame.v1, «Plane section connection»): every read of Plane says so.
  if (linkMode !== "ok" && req.method === "GET" && url.pathname.startsWith("/api/sections/"))
    return res.writeHead(409, { "content-type": "application/json", "cache-control": "private, no-store" })
      .end(JSON.stringify({ error: { code: "plane_link_required", ...(linkMode === "falta" ? { connect: "/auth/plane/connect" } : {}) } }));
  if (url.pathname === "/api/sections/notices") {
    const body = noticesMode === "503" ? { error: "request_failed" } : { schema_version: "nexo-avisos.v1", workspace_slug: "demo",
      ...(noticesMode === "vacio" ? {} : noticesMode === "muchos" ? { inbox: { count: 58, more: true }, to_review: { count: 124, more: true }, alerts: { count: 99, more: true }, offer_alerts: { count: 37, more: true }, ready_to_publish: { count: 215, more: true } } : { inbox: { count: 2, more: false }, to_review: { count: 4, more: false }, alerts: { count: 3, more: true }, offer_alerts: { count: 1, more: false }, ready_to_publish: { count: 5, more: false } }) };
    return res.writeHead(noticesMode === "503" ? 503 : 200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // The two feeds of Inicio. ?notificaciones=ok|vacio|403|503 and ?recepcion=ok|vacio|403|503.
  if (url.searchParams.has("notificaciones")) feedMode = url.searchParams.get("notificaciones");
  if (url.searchParams.has("recepcion")) inboxMode = url.searchParams.get("recepcion");
  if (url.pathname === "/api/sections/notifications" || url.pathname === "/api/sections/inbox") {
    const feed = url.pathname.endsWith("notifications"), failed = Number(feed ? feedMode : inboxMode) || 0, empty = (feed ? feedMode : inboxMode) === "vacio";
    const ago = (hours) => new Date(Date.now() - hours * 3600_000).toISOString(), second = url.searchParams.has("cursor_items");
    const body = failed ? { error: "request_failed" } : feed
      ? { schema_version: "nexo-notificaciones.v1", workspace_slug: "demo", href: "/demo/notifications/", unread: { total: empty ? 0 : 2, mentions: empty ? 0 : 1 }, items: empty ? [] : [
        { created_at: ago(1), read: false, kind: "mention", actor: { display_name: "Ana" }, work_item: { key: "DEMO-12", name: "Carrusel de invierno", href: "/demo/projects/p/issues/12/" }, project: { name: "Concesionario Ejemplo" } },
        { created_at: ago(3), read: false, kind: "state", value: "En revisión", actor: { display_name: "Luis" }, work_item: { key: "DEMO-9", name: "Vídeo de taller", href: "/demo/projects/p/issues/9/" }, project: { name: "Concesionario Ejemplo" } },
        { created_at: ago(26), read: true, kind: "comment", actor: { display_name: "Marta" }, work_item: { key: "CLI-3", name: "Banner de la clínica" }, project: { name: "Clínica de Prueba" } },
        { created_at: ago(27), read: true, kind: "priority", value: "urgent", actor: {}, work_item: { key: "CLI-4", name: "Oferta de renting", href: "/otro/projects/p/issues/4/" }, project: { identifier: "CLI" } }] }
      : { schema_version: "nexo-recepcion.v1", workspace_slug: "demo", total: empty ? 0 : 3, next_cursor: { items: empty || second ? null : "c2" }, items: empty ? [] : second
        ? [{ id: "i3", channel: "email", received_at: ago(80), title: "", sender: "compras@ejemplo.invalid", project: { identifier: "CLI" }, unassigned: false, href: "/demo/projects/p/intake/?inboxIssueId=i3" }]
        : [{ id: "i1", channel: "whatsapp", received_at: ago(5), last_message_at: ago(2), title: "Conversación de WhatsApp", summary: "Quiero la oferta del mes [TELÉFONO]", sender: "Perfil · •••123", forwarded: true, project: { name: "Recepción" }, unassigned: true, href: "/demo/projects/p/intake/?inboxIssueId=i1" },
          { id: "i2", channel: "email", received_at: ago(30), title: "Cambio en el vídeo de taller", summary: "Nos gustaría cambiar la música del cierre.", sender: "cliente@ejemplo.invalid", project: { name: "Concesionario Ejemplo" }, unassigned: false, href: "/demo/projects/p/intake/?inboxIssueId=i2" }] };
    if ((feed ? feedMode : inboxMode) === "muchos" && body.items?.length) {
      body.items = Array.from({ length: feed ? 10 : 50 }, (_, i) =>   // what Plane returns at most: ten notifications, fifty conversations a page
        ({ ...body.items[i % body.items.length], ...(feed ? {} : { id: `m${i}` }) }));
      Object.assign(body, feed ? { unread: { total: 37, mentions: 12 } } : { total: 58 });
    }
    return res.writeHead(failed || 200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // The person's WhatsApp binding (Mi perfil → Mi agente). ?whatsapp=verified|opted_in|none|503|falla: `falla`
  // shows a verified number whose write fails. A write that works moves the state, as the BFF would.
  if (url.searchParams.has("whatsapp")) whatsappMode = url.searchParams.get("whatsapp");
  if (url.pathname === "/api/whatsapp-binding") {
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
    if (whatsappMode === "503") return send(503, { error: { code: "request_failed" } });
    if (req.method === "POST") {
      let text = ""; for await (const chunk of req) text += chunk;
      const { action } = JSON.parse(text || "{}");
      if (whatsappMode === "falla" || !req.headers["x-csrf-token"]) return send(503, { error: { code: "request_failed" } });
      whatsappMode = action === "opt_in" ? "opted_in" : "none";
      return send(200, { ok: true });
    }
    const state = whatsappMode === "falla" ? "verified" : whatsappMode;
    return send(200, ["verified", "opted_in"].includes(state) ? { state, last_four: "4821", binding_id: "33333333-3333-4333-8333-333333333333", version: 2 } : { state: "none" });
  }
  if (url.searchParams.has("departamento")) deptMode = url.searchParams.get("departamento");
  if (url.searchParams.has("aprobar")) approveMode = url.searchParams.get("aprobar");
  if (url.pathname === "/api/sections/studio/format-approvals" && req.method === "POST") {
    let raw = ""; for await (const chunk of req) raw += chunk;
    const [status, body] = approve(JSON.parse(raw));
    console.log("approval", req.headers["x-csrf-token"] ? "csrf" : "NO-CSRF", raw.slice(0, 200));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.pathname === "/api/sections/studio") { const [status, body] = department("studio", url.searchParams); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  if (url.pathname === "/api/sections/paid") { const [status, body] = department("paid", url.searchParams); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  if (url.searchParams.has("planificador")) plannerMode = url.searchParams.get("planificador");
  if (url.pathname === "/api/sections/planner") { const [status, body] = planner(url.searchParams); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  if (url.searchParams.has("resultados")) resultsMode = url.searchParams.get("resultados");
  if (url.pathname === "/api/sections/results") { const [status, body] = results(url.searchParams); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  if (url.pathname === "/api/sections/plan") { const [status, body] = plan(); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  // The entry offers what production offers today (GET /auth/metodos there: own login open, Plane's still shown);
  // ?entrada=plane is an installation without own login and ?entrada=unico one with the single button (#506).
  // Both logins end in the synthetic session: there is no identity provider here.
  if (url.searchParams.has("entrada")) entryMode = url.searchParams.get("entrada");
  if (url.pathname === "/auth/metodos") return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ plane: true, propio: entryMode !== "plane", unico: entryMode === "unico" }));
  if (url.pathname === "/auth/oidc/login" || url.pathname === "/auth/login") return res.writeHead(302, { location: "/__entrar" }).end();
  // A new session each time: «Salir» in the page ends the session for real, and the next visit must still get in.
  if (url.pathname === "/__entrar") return res.writeHead(302, { "set-cookie": `__Host-nexo=${await f.sesion({ dueno: OWNER, invitado: GUEST }[url.searchParams.get("quien")] ?? ANA)}; Path=/; Secure; HttpOnly; SameSite=Lax`, location: "/next/" }).end();
  if (url.pathname === "/__salir") return res.writeHead(302, { "set-cookie": "__Host-nexo=; Path=/; Secure; HttpOnly; Max-Age=0", location: "/next/" }).end();
  // A page as a module would serve it: its own content, and the frame put around it by mount.js.
  if (url.pathname === "/__modulo/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'" }).end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Módulo de ejemplo</title>
<script src="/_frame/v1/pre.js"></script><link rel="stylesheet" href="/_frame/v1/tokens.css"><link rel="stylesheet" href="/_frame/v1/frame.css">
<script type="module" src="/_frame/v1/mount.js"></script></head>
<body class="ok"><main data-ok-frame data-ok-current="ads">
<header class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1">Anuncios</h1><p class="ok-lede">Contenido del módulo: el marco lo pone mount.js.</p></div></header>
<section class="ok-section"><div class="ok-card"><p>Esta página la sirve el módulo. No empaqueta el marco ni conoce el menú.</p><button class="ok-btn is-primary" type="button">Acción del módulo</button></div></section>
</main></body></html>`);
  // A page as today's modules serve it: it links the v1 shell and knows nothing of the new frame. With the mark
  // of the new frame in this browser (any page under /next/ sets it), bridge.js puts the new rail beside it.
  if (url.pathname === "/__modulo-v1/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'" }).end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Módulo v1 de ejemplo</title>
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/nexo-ui.css"><link rel="stylesheet" href="/_shell/v1/shell.css">
<script src="/_shell/v1/pre.js"></script><script src="/_shell/v1/marca.js"></script><script type="module" src="/_shell/v1/shell.js"></script></head>
<body class="nx ox" data-oiksys-module="ads"><div class="ox-app" data-oiksys-shell><div class="ox-main"><main><div class="wrap">
<h1>Anuncios</h1><p>Contenido de un módulo que enlaza el shell v1. La barra la decide el navegador: la de siempre o la del marco nuevo.</p>
<p><button class="ox-btn" type="button">Acción del módulo</button></p>
</div></main></div></div></body></html>`);
  // The real pages of the modules that link the v1 shell, as their containers serve them: the static files of each
  // module's web folder. Their data comes from the synthetic API below (Anuncios) or does not come at all
  // (Administración: its API is not here): these are for looking at the rail, the layout and the theme.
  // /crm/ is the CRM's page (React, built by its own package: `pnpm install --frozen-lockfile && pnpm build` in
  // modulos/crm/web-react/ writes modulos/crm/web/app/, which is not in git).
  for (const [prefix, folder] of [["/anuncios/", "../modulos/anuncios/web/"], ["/equipo/", "../modulos/equipo/web/"], ["/crm/", "../modulos/crm/web/app/"]]) {
    if (!url.pathname.startsWith(prefix) || url.pathname.includes("..")) continue;
    const file = url.pathname.slice(prefix.length) + (url.pathname.endsWith("/") ? "index.html" : "");
    const type = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml" }[file.split(".").pop()];
    const body = type && await readFile(new URL(folder + file, import.meta.url)).catch(() => null);
    if (body) return res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
  }
  if (url.pathname === "/api/crm/v1/clients") {
    const [status, body] = crm();
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.pathname.startsWith("/api/equipo/v1/")) {
    const [status, body] = await equipo(url.pathname.slice("/api/equipo/v1".length), req.headers.cookie ?? "");
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.searchParams.has("incidencias")) issuesMode = url.searchParams.get("incidencias");
  if (url.pathname.startsWith("/api/issues/")) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const [status, body] = issues(url.pathname.slice("/api/issues/".length), url.searchParams, chunks.length ? JSON.parse(Buffer.concat(chunks)) : null);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.pathname.startsWith("/api/anuncios/v1/")) {
    const [status, body] = anuncios(url.pathname.slice("/api/anuncios/v1".length));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // A write reaches the BFF as the browser would send it in production: with its body and the portal's origin.
  const writes = !["GET", "HEAD"].includes(req.method), chunks = [];
  if (writes) for await (const chunk of req) chunks.push(chunk);
  const upstream = await fetch(f.base + req.url, { method: req.method, redirect: "manual", ...(writes ? { body: Buffer.concat(chunks) } : {}),
    headers: { cookie: req.headers.cookie ?? "", ...(writes ? { origin: PUBLIC_ORIGIN } : {}), ...Object.fromEntries(["x-csrf-token", "content-type", "range", "if-range", "accept", "sec-fetch-mode", "sec-fetch-dest", "sec-fetch-site"].filter((name) => req.headers[name]).map((name) => [name, req.headers[name]])) } });
  const headers = Object.fromEntries([...upstream.headers].filter(([name]) => !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(name)));
  if (url.pathname === "/next/noticias/" && upstream.status === 200) return res.writeHead(200, headers).end(await withNews(await upstream.text(), newsMode, "OikSys"));
  // The synthetic person has no Plane behind: their projects are put into the session the page reads.
  if (url.pathname === "/auth/session" && upstream.ok) {
    const session = await upstream.json();
    const projectsKnown = linkMode === "ok" && projectsMode !== "503";
    const user = { ...session.user, ...(roleMode === "sin" ? { role: null } : roleMode === "si" ? {} : { role: roleMode }),
      plane_role: projectsKnown ? session.user.plane_role : null,
      projects: projectsKnown && projectsMode !== "ninguno" ? PROJECTS : [] };
    return res.writeHead(200, headers).end(JSON.stringify({ ...session, search: searchMode !== "no", views: viewsMode === "si" || undefined, ...(frameMode === "defecto" ? { frame_default: true } : {}), ...(linkMode === "ok" ? {} : { plane_connected: false, plane_connectable: linkMode === "falta" }), capabilities: { ...session.capabilities, format_approvals: approveMode !== "sin" }, user }));
  }
  // The BFF writes its public origin in the policy of a tool and of the page that frames it; here that is this address.
  if (headers["content-security-policy"] && /^\/m\//.test(url.pathname)) headers["content-security-policy"] = headers["content-security-policy"].replaceAll(PUBLIC_ORIGIN, `http://${req.headers.host}`);
  res.writeHead(upstream.status, headers).end(Buffer.from(await upstream.arrayBuffer()));
});
const port = Number(process.argv[2] ?? 4393);
front.listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}/next/  ·  entrar: /__entrar  ·  salir: /__salir`));
process.on("SIGINT", async () => { front.close(); for (const close of closers.reverse()) await close(); process.exit(0); });
