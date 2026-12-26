// The example company, running: the real BFF with Postgres in WASM, the portal built by `pnpm build` and invented
// data in the shape Plane, Anuncios and the other modules answer. `pnpm start` signs its owner in; nothing leaves this
// machine and nothing is kept when it stops.
//
// /__entrar?quien=ana|dueno|invitado signs another person in and /__salir signs out. Any page takes these switches,
// which stay until they are changed; each one also accepts what the code beside it says:
//   ?datos=ok|vacio|muchos            every source at once: normal, nothing, or a lot
//   ?lento=si|<ms>|no                 every read of /api/sections/ waits (4 s with «si»), to see the grey rows of a list that loads
//   ?rol=<id>|sin|si                  the role of the session (content/roles.json), or none confirmed
//   ?vinculo=ok|falta|falta-admin     whether the person's account is linked to Plane
//   `?proyectos= ?perfil= ?permisos= ?mias= ?administradores= ?clientes= ?crm-cliente= ?vistas= ?buscador=`
//   `?anuncios= ?lote= ?equipo= ?incidencias= ?herramientas= ?noticias= ?plan= ?avisos= ?notificaciones=`
//   `?recepcion= ?planificador= ?departamento= ?aprobar= ?resultados= ?whatsapp= ?entrada=`
//                                     one source: ok, vacio, muchos, or a failure (401, 403, 503…)
import { spawnSync } from "node:child_process";
import { get } from "node:http";
import { DEMO_SESSION_MS, demoOrigin, demoTransport, listenDemo, respond } from "../demo.mjs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { monthName, shiftMonth } from "../../public/planner-model.js";
import { PUBLIC_ORIGIN } from "../../src/oauth-client.mjs";
import { packagedCatalogue } from "../../src/capabilities.mjs";
import { INSTALLATION } from "../../src/installation.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { CSP } from "../../src/serve.mjs";
import { bff, toolManifest, publishTool, ANA, BEA, OWNER, GUEST } from "../../test-support/tools.mjs";
import { PREVIEWS, appOf, appPage, guestPlanePage, withOwnAddresses, withOwnPreviews } from "./app-pages.mjs";
import { exampleAdmin } from "./tool-admin.mjs";
import { withNews } from "./news-preview.mjs";

// The team's tools (/m/<name>/), served by the real BFF with tools on: the page of the shell with the tool in its
// sandboxed frame, its CSP and the permission of who looks. ?herramientas=ok|ninguna|403: ok, the person may use
// them; 403, the panel does not let them; ninguna, there is none for them. The last two give the same answers, as in
// production: the BFF does not tell a tool the person may not use from one that is not there (404, and a menu with
// no tools). /m/ejemplo/ is the example tool of the repository (example/dist/, which is not in git: `pnpm start` builds
// it the first time); without that build it is the stand-in. /m/muestra/ is
// always the stand-in (test-support/frame-tool/): buttons, filters, a form, a table and the empty and failing states.
// It is a sample for the tests: `pnpm start` leaves it out, because in the gallery it would pass for a tool of the team.
let publishedMode = "ok";
let f;   // the real BFF of this process (startExample)
async function bundle(folder, at = "") {
  const files = {};
  for (const entry of await readdir(new URL(at, folder), { withFileTypes: true })) {
    if (entry.isDirectory()) Object.assign(files, await bundle(folder, `${at}${entry.name}/`));
    else files[at + entry.name] = await readFile(new URL(at + entry.name, folder));
  }
  return files;
}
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
// A proposal of the web, with a second page: what «Página dentro de esta versión» opens.
const proposal = (title, text, [paper, ink]) => [["index.html", title, text, ["contacto.html", "Contacto"]], ["contacto.html", "Contacto", "Escríbenos y te respondemos en el día.", ["index.html", "Volver a la portada"]]]
  .map(([file, heading, body, [href, label]]) => ["./" + file, `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${heading}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;gap:1.5rem;padding:8vw;box-sizing:border-box;background:${paper};color:${ink};font:clamp(1.1rem,2vw,2rem)/1.5 sans-serif}h1{margin:0;font-size:clamp(2.2rem,7vw,7rem);line-height:1}p{margin:0;max-width:32em}a{color:inherit}</style>
<h1>${heading}</h1><p>${body}</p><p><a href="${href}">${label}</a></p></html>`]);
const PROPOSALS = { "propuesta-uno": proposal("Tu próximo viaje empieza aquí", "Primera propuesta: fondo oscuro y un titular grande.", ["#10243f", "#ffffff"]),
  "propuesta-dos": proposal("Viaja a tu ritmo", "Segunda propuesta: fondo claro y un tono más cercano.", ["#fbf3e4", "#3a2413"]) };
// The tools of the team and one web with two versions, created as the owner would.
async function publishExamples(samples) {
  const standIn = await bundle(new URL("../../test-support/frame-tool/", import.meta.url)), example = await bundle(new URL("../../example/dist/", import.meta.url)).catch(() => null);
  if (samples) await publishTool(f.toolsRoot, toolManifest("muestra", { titulo: "Muestra", capacidades: [], permisos: [] }), standIn);
  await publishTool(f.toolsRoot, example ? JSON.parse(await readFile(new URL("../../example/oiksys-modulo.json", import.meta.url), "utf8")) : toolManifest("ejemplo", { titulo: "Ejemplo", capacidades: [], permisos: [] }), example ?? standIn);
  const mine = { cookie: `__Host-nexo=${await f.signIn(OWNER)}` }, { csrf_token: csrf } = await (await fetch(f.base + "/auth/session", { headers: mine })).json();
  const created = await (await fetch(f.base + "/api/webs", { method: "POST", headers: { ...mine, origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json" },
    body: JSON.stringify({ slug: "ejemplo-marco", name: "Web de ejemplo", project_id: null, source: { type: "upload" } }) })).json();
  for (const [label, files] of Object.entries(PROPOSALS)) await fetch(`${f.base}/api/webs/ejemplo-marco/ingest?label=${label}&source_type=upload`, { method: "POST",
    headers: { authorization: "Bearer " + created.publish_token, "content-type": "application/gzip" }, body: gzipSync(tar([["./", "", "5"], ...files])) });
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
  const piece = (n, name, extra = {}) => ({ work_item: { id: String(n), name, href: `/demo/browse/SUR-${n}/` }, project: { identifier: "SUR", name: "Grupo Ejemplo Sur" }, ...extra });
  const page2 = query.has("cursor_ready_to_publish");
  if (section === "paid") return [200, { schema_version: "nexo-paid.v1",
    ready_to_publish: { items: empty ? [] : page2 ? [piece(31, "VN Cumbre 329 € noviembre", { due_date: "2026-11-20", kind: "design", approved_at: "2026-11-15T16:20:00+00:00", formats: ["1080x1080"], linked_ads: 0 })]
      : [piece(12, "VN Brisa Line 239 € noviembre", { due_date: "2026-11-14", kind: "design", assignees: [person("Marta Gil")], delivery: { href: "/demo/browse/SUR-12/" }, approved_at: "2026-11-12T10:05:00+00:00", formats: ["1080x1080", "1080x1920"], linked_ads: 0 }),
        piece(15, "Vídeo Brisa entrega inmediata", { due_date: "2026-11-16", kind: "video", assignees: [person("Luis Pardo"), person("Marta Gil")], approved_at: "2026-11-14T09:30:00+00:00", formats: ["1080x1920"], linked_ads: 0 })] },
    stats: deptMode === "parcial" ? { state: "unavailable" } : { items: empty ? [] : [{ project: { identifier: "SUR", name: "Grupo Ejemplo Sur" }, period: { from: "2026-10-12", to: "2026-11-10" }, currency: "EUR", spend: "4212.40", impressions: 318402, ctr: "2.11", leads: 318, cpl: "13.25" },
      { project: { identifier: "NOR", name: "Concesionario Norte" }, period: { from: "2026-10-12", to: "2026-11-10" }, currency: "EUR", spend: "3640.00", impressions: 251007, ctr: null, leads: 241, cpl: "15.10" }] },
    alerts: { items: empty ? [] : [{ ad: { name: "Entrega inmediata · carrusel" }, client: { name: "Grupo Ejemplo Sur" }, verdict: { state: "mal" }, value: "Fatiga: frecuencia 4,2", href: "/demo/browse/SUR-9/" }, { ad: { name: "Financiación 0 %" }, client: { name: "Concesionario Norte" }, verdict: "vigilar", value: null }] },
    offer_alerts: { items: empty ? [] : [piece(7, "Oferta Nébula Nova octubre", { state: "vencida", valid_until: "2026-10-27", active_ads: 3, ads: [{ name: "Nova · imagen 1", href: "/demo/browse/SUR-7/" }, { name: "Nova · vídeo" }] }), piece(8, "Oferta Brisa sin fecha", { state: "sin_fecha", active_ads: 1 })] },
    next_cursor: empty || page2 ? {} : { ready_to_publish: "c2" } }];
  // Estudio: three formats that can be approved (the second fails in Plane), a proposal and a format without approval data.
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  const approval = (n) => ({ project_id: uuid(1), work_item_id: uuid(n + 100), execution_id: uuid(n), expected_review_version: 0, expected_issue_revision: "2026-11-10T00:00:00Z", artifact_sha256: "a".repeat(64) });
  // Limited to one project (the page of a client): the second synthetic project has nothing open.
  if (query.get("project_id") === "22222222-2222-4222-8222-222222222222") return [200, { schema_version: "nexo-estudio.v1", pending: [], to_review: [], performance: [], next_cursor: {} }];
  return [200, { schema_version: "nexo-estudio.v1",
    pending: empty ? [] : [piece(21, "Carrusel Nova noviembre", { due_date: "2026-11-13", phase: "producing", kind: "design", assignees: [person("Marta Gil")] }), piece(22, "Vídeo entrega inmediata", { due_date: "2026-11-18", phase: "needs_information", kind: "video", assignees: [] }),
      // The flow of a piece: every phase `pending` gives, a late piece, one with no date and nobody, and the
      // piece of the proposal in review (50), which Plane also gives here as «producing».
      ...(query.has("project_id") ? [] : [piece(23, "Story Black Friday seminuevos", { due_date: null, phase: "briefing", kind: "design", assignees: [] }), piece(24, "Carrusel renting Lumen diciembre", { due_date: "2099-12-04", phase: "ready_for_design", kind: "design", assignees: [person("Luis Pardo")] }),
        piece(25, "Vídeo testimonio taller", { due_date: "2026-11-09", phase: "needs_attention", kind: "video", assignees: [person("Marta Gil"), person("Luis Pardo")] }), piece(50, "Propuesta campaña diciembre", { due_date: "2099-12-01", phase: "producing", kind: "design", assignees: [person("Marta Gil")] })]),
      ...(query.has("project_id") ? ["Banner taller invierno", "Story Volt prueba", "Carrusel Lumen renting", "Post neumáticos 4x3", "Vídeo Mini financiación"].map((name, i) => piece(60 + i, name, { kind: "design" })) : [])],
    to_review: empty ? [] : [...[1, 2, 3].map((n) => piece(40 + n, `Formato ${n} · 1080×1350`, { what: "format", approval: approval(n), reviewers: [person("Luis Pardo")] })),
      piece(50, "Propuesta campaña diciembre", { what: "proposal", approval: approval(50), since: "2026-11-11T08:00:00+00:00", reviewers: [person("Luis Pardo")] }), piece(51, "Formato sin datos de aprobación", { what: "format" })],
    performance: deptMode === "parcial" ? { state: "unavailable" } : empty ? [] : [{ creative: { name: "Carrusel Brisa Line" }, client: { name: "Grupo Ejemplo Sur" }, verdict: "bien", metrics: { spend: "812.30", leads: 41, cpl: "19.81" }, currency: "EUR", period: { from: "2026-10-01", to: "2026-10-31" } }],
    next_cursor: {} }];
}
// What Plane answers to an approval: the first format is approved, the rest fail. ?aprobar=ok|503|401.
let approveMode = "ok";
function approve(body) {
  if (approveMode === "401") return [401, { error: { code: "invalid_token" } }];
  if (approveMode === "503") return [503, { error: { code: "approval_unavailable" } }];
  return [200, { schema_version: "nexo-format-approvals.v1", request_id: body.request_id, results: body.items.map((item, i) => (i ? { execution_id: item.execution_id, status: "failed", error: { code: "author_cannot_approve", status: 403 } } : { execution_id: item.execution_id, status: "approved", review_version: 1 })) }];
}
// The projects of the synthetic person: those of their clients, in Plan and in Resultados.
const PROJECTS = [{ id: "11111111-1111-4111-8111-111111111111", name: "Grupo Ejemplo Sur", identifier: "SUR" }, { id: "22222222-2222-4222-8222-222222222222", name: "Concesionario Norte", identifier: "NOR" }];
// The board of the Planificador (GET /api/sections/planner): the fixture of its tests, in the workspace of the
// synthetic person and with their projects. ?planificador=ok|vacio|403|404|grande|503.
// The fixture is one day of November 2026. Here its two lists are always the month in course and the one before
// (plannerMonth), and any address of a month is answered from those two, so that every view tells the same story.
const PLANNER = JSON.parse([["/ejemplo/", "/demo/"], ["00000000-0000-4000-8000-0000000000a1", PROJECTS[0].id], ["Prueba Hermanos", PROJECTS[0].name], ["PRUEBAH", PROJECTS[0].identifier],
  ["00000000-0000-4000-8000-0000000000a2", PROJECTS[1].id], ["Motordemo", PROJECTS[1].name], ["CARH", PROJECTS[1].identifier]]
  .reduce((text, [from, to]) => text.replaceAll(from, to), await readFile(new URL("../../tests/fixtures/planificador/noviembre.json", import.meta.url), "utf8")));
const monthsBetween = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
const lastDay = (month) => new Date(Date.parse(shiftMonth(month, 1) + "-01T00:00:00Z") - 86400_000).toISOString().slice(0, 10);
const campaignMonth = (month) => `${monthName(month)} ${month.slice(2, 4)}`;   // as the names of the pieces say it: «noviembre 26»
// What the example company has in a month: its pieces, the cycle of each project and the days with results.
function plannerMonth(month, today) {
  const list = { 0: "current", 1: "previous" }[monthsBetween(month, today)], written = list === "previous" ? PLANNER.previous_month : PLANNER.month;
  const rows = !list || plannerMode === "vacio" ? [] : PLANNER[list].map((row) => ({ ...row,
    work_item: { ...row.work_item, name: row.work_item.name.replace(campaignMonth(written), campaignMonth(month)) },
    // Every offer of the fixture ends with a month: the same number of months away, on the last day that month has.
    offer: row.offer.valid_until ? { ...row.offer, valid_until: lastDay(shiftMonth(month, monthsBetween(written, row.offer.valid_until))) } : row.offer }));
  const cycle = (entry) => { const own = list && entry.cycles[list]; return own?.name ? { ...own, name: month } : { state: "missing" }; };
  const from = month + "-01", to = lastDay(month);
  return { rows, cycle, period: from > today ? null : { from, to: to < today ? to : today } };
}
function planner(query) {
  const failure = { 403: [403, "forbidden"], 404: [404, "not_found"], grande: [409, "read_limit"], 503: [503, "request_failed"] }[plannerMode];
  if (failure) return [failure[0], { error: { code: failure[1] } }];
  const today = planDay(), month = query.get("month") ?? today.slice(0, 7), previous_month = shiftMonth(month, -1), project = query.get("project_id");
  const current = plannerMonth(month, today), previous = plannerMonth(previous_month, today);
  // Eight times each row, for ?datos=muchos. The page of a client asks for one project and gets the rows Plan has of it.
  const more = (rows) => Array.from({ length: rows.length * 8 }, (_, i) => { const row = structuredClone(rows[i % rows.length]), n = Math.floor(i / rows.length);
    if (n) { row.work_item.id = row.work_item.id.slice(0, -4) + String(1000 + i); row.work_item.key = `${row.work_item.key}-${n}`; row.work_item.name = `${row.work_item.name} · ${n + 1}`; }
    return row; });
  const shown = ({ rows }) => (plannerMode === "muchos" ? more(rows) : rows).filter((row) => !project || row.project_id === project);
  return [200, { ...PLANNER, generated_at: new Date().toISOString(), today, month, previous_month, periods: { current: current.period, previous: previous.period },
    projects: PLANNER.projects.filter((entry) => !project || entry.project.id === project).map((entry) => ({ ...entry, cycles: { current: current.cycle(entry), previous: previous.cycle(entry) } })),
    current: shown(current), previous: shown(previous) }];
}
// A report of a project (GET /api/sections/results). ?resultados=ok|vacio|403|grande|503.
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
      { brand: "Nébula", vehicle: "Nuevo", channels: { total: cmp(180 * k, 150 * k), web: cmp(100 * k, 90 * k), teléfono: cmp(80 * k, 60 * k) }, meta: cmp(64 * k, 71 * k) },
      { brand: "Nébula", vehicle: "Ocasión", channels: { total: cmp(98 * k, 104 * k) } },
      { brand: null, vehicle: null, channels: { total: cmp(40 * k, 0) } }] },
    models: { rows: [{ brand: "Nébula", model: "Nova", vehicle: "Nuevo", channels: { total: cmp(74 * k, 61 * k) } }, { brand: "Nébula", model: null, vehicle: "Nuevo", channels: { total: cmp(null, 12) } }] } });
  const tables = [segment("lead", 1), segment("opportunity", 0.25)];
  return [200, { report: { project_name: PROJECTS.find((project) => project.id === query.get("project_id"))?.name ?? "Proyecto", totals: tables, sources: [{ name: "CRM del concesionario", provider: "Sintético", tables: [segment("lead", 0.5)] }] }, unavailable: [{ dimension: "comercial" }] }];
}
// A day as the plan's zone sees it, `offset` days from today: the plan declares Europe/Madrid, so «today» must not
// come from toISOString(), which is UTC (between 00:00 and 02:00 in Madrid it would still be yesterday).
const PLAN_ZONE = "Europe/Madrid";
function planDay(offset = 0) {
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: PLAN_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return new Date(Date.parse(today + "T12:00:00Z") + offset * 86400_000).toISOString().slice(0, 10);
}
// The daily plan of the person (nexo-plan.v1), as /api/sections/plan answers it. ?plan=ok|vacio|parcial|503.
function plan() {
  if (planMode === "503") return [503, { error: "request_failed" }];
  let number = 0;
  const item = (section, title, reason, extra = {}) => ({ title, reason, href: `/demo/projects/pln/issues/${++number}`, urgent: false, scope: "own", date: planDay(), source: { section }, ...extra });
  const items = planMode === "vacio" ? [] : [
    item("hoy", "Subir a Meta las piezas aprobadas de Grupo Ejemplo Sur", "Estudio las aprobó ayer; la campaña empieza el lunes.", { urgent: true }),
    item("paid", "Cambiar la oferta de octubre de Nébula Nova", "Venció el 27-10 y 3 anuncios activos la siguen enseñando.", { urgent: true, scope: "shared" }),
    // Late and urgent: «Con retraso» already says it, so no «Urgente» badge there; the first two, due today, keep it.
    item("paid", "Renovar la oferta de renting de Lumen", "El cliente la pidió para el puente y no está publicada.", { urgent: true, date: planDay(-5) }),
    // The sources write dates inside the reason as instants (the plan's zone is Europe/Madrid).
    item("recepcion", "Clasificar la consulta de Talleres de Prueba", "Pendiente desde 2026-11-09T10:15:32.873607+00:00. Ha alcanzado 24 horas.", { urgent: true }),
    item("paid", "Cerrar la oferta de Motor Ejemplo", "La pieza asignada a ti vence el 2026-12-30.", { date: "2026-12-30" }),
    item("hoy-jev", "Revisar el anuncio «Entrega inmediata»", "Anuncios lo marca como fatigado desde hace 4 días."),
    item("hoy", "Revisar el presupuesto de diciembre con Cuentas", "Concesionario Norte lleva el 65 % de noviembre en 11 días.", { date: "2026-11-12" }),
    // One for each group of «Te toca hoy»: this week and later.
    item("hoy", "Entregar el carrusel de Lumen renting", "Vence esta semana.", { date: planDay(2) }),
    item("hoy", "Empezar el vídeo de entrega inmediata", "Vence dentro de un mes.", { date: planDay(30) }),
  ];
  if (planMode === "muchos") for (let i = 0; i < 20; i++) items.push(item(["hoy", "paid", "hoy-jev"][i % 3],
    i === 2 ? `Preparar el informe mensual de resultados, con el detalle por marca, modelo y canal, para la reunión con ${LONG}` : `Revisar la pieza ${i + 1} de la campaña de noviembre`,
    i === 4 ? "Lleva nueve días sin cambios, el cliente ha escrito dos veces por WhatsApp y la oferta que anuncia vence este viernes; hay que decidir hoy si se cambia o se pausa." : "Espera tu visto bueno.",
    { urgent: i % 7 === 0, ...(i % 5 === 0 ? { scope: "shared" } : {}) }));
  const sources = { hoy: { state: "available" }, jev: { state: planMode === "parcial" ? "unavailable" : "available" }, ofertas: { state: "available" }, recepcion: { state: "available" } };
  return [200, { schema_version: "nexo-plan.v1", timezone: PLAN_ZONE, state: planMode === "parcial" ? "partial" : "available", more: planMode === "ok", sources, items }];
}

const CLIENTS = [["cl_sur", "Grupo Ejemplo Sur", 4212.4, 318, 3890, 287], ["cl_norte", "Concesionario Norte", 3640, 241, 3410, 252], ["cl_levante", "Motor Ejemplo", 2318.5, 187, 2400, 179], ["cl_centro", "Talleres de Prueba", 1402.2, 76, 1310, 93]];
// The module reads of Administración (/equipo/), shaped as its API answers them. The rest of
// what /equipo/ reads (/api/admin/*: roles, permissions, settings, access, audit) is the real BFF of this process.
// ?equipo=ok|vacio|plane|503: Plane's side of Personas (oiksys-team.personas.v1) crossed with the people of the BFF:
// ok has one person who matches, one deactivated in Plane and one only in Plane; vacio, nobody in Plane; plane, Plane
// down (424 plane_unavailable: only the BFF's people show); 503, the module down. Bajas (oiksys-team.bajas.v1): none.
let teamMode = "ok";
async function teamResponse(path, cookie) {
  if (teamMode === "503") return [503, { error: { code: "module_unavailable" } }];
  if (path === "/bajas") return [200, { schema_version: "oiksys-team.bajas.v1", bajas: [] }];
  if (path !== "/personas") return [404, { error: { code: "not_found" } }];
  if (teamMode === "plane") return [424, { error: { code: "plane_unavailable" } }];
  const ours = teamMode === "vacio" ? [] : (await (await fetch(f.base + "/api/admin/people", { headers: { cookie } })).json()).users ?? [];
  const people = ours.map((user, i) => ({ id: user.id, display_name: user.display_name, first_name: "", last_name: "", role: i === 0 ? "admin" : "member", active: i !== 1 }));
  if (ours.length) people.push({ id: "00000000-0000-4000-8000-0000000000aa", display_name: "", first_name: "Solo", last_name: "en Plane", role: "member", active: true },
    { id: "00000000-0000-4000-8000-0000000000ab", display_name: "Cliente invitado", first_name: "", last_name: "", role: "guest", active: true });
  return [200, { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people } }];
}
let batchMode = "si";
// The CRM results of a client as Anuncios reads them (GET /clients/<id>/crm, oiksys-ads.crm.v1). ?crm-cliente=ok|unlinked|no_window|not_in_crm|404|503:
// ok has two sources, one without sales yet; «Talleres de Prueba» is never in the CRM.
let crmClientMode = "ok";
function crmOfClient(id) {
  if (!adsClients().some(([own]) => own === id)) return [404, { error: "not_found" }];
  if (crmClientMode === "404" || crmClientMode === "503") return [Number(crmClientMode), { error: crmClientMode === "404" ? "not_found" : "unavailable" }];
  const status = id === "cl_centro" ? "not_in_crm" : crmClientMode;
  const source = (provider, source_name, leads, appointments, sales, complete = true) => ({ source_id: `src-${provider}`, provider, source_name, timezone_name: "Europe/Madrid", complete,
    counts: { leads_total: leads, appointments_total: appointments, sales_total: sales }, null_reasons: sales == null ? { sales_total: ["provisional"] } : {} });
  return [200, { schema: "oiksys-ads.crm.v1", client_id: id, status, from: "2026-10-13", to: "2026-11-11", spend: { currency: "EUR", amount: "1200.00", reason: null },
    sources: status === "ok" ? [source("CRM Ejemplo", null, 214, 61, 9), source("CRM Web", "Formulario web", 88, 20, null, false)] : [] }];
}
const MANY = ["Alba", "Brisa", "Cierzo", "Duero", "Ebro", "Faro", "Gredos", "Hispalis", "Ibérica", "Júcar", "Lumbre", "Miño"]
  .map((name, i) => [`cl_extra${i + 1}`, i === 2 ? LONG : `Concesionario ${name}`, 900 + 317.35 * i, 40 + 23 * i, 1000 + 290 * i, 38 + 25 * i]);
const adsClients = () => (mode === "muchos" ? [...CLIENTS, ...MANY] : CLIENTS);
// The adverts of a client as Anuncios gives them by attention (oiksys-ads.ads.v1), with what Jev says of each.
// «Motor Ejemplo» has no adverts needing attention. «Talleres de Prueba» has none on display.
const ADVERTS = { cl_sur: [["VN · Modelo compacto · Oferta de octubre", "bad", "210.00", "70.00", false], ["Taller · Revisión de invierno con un nombre bastante largo", "warn", "96.50", "48.25", true], ["VO · Seminuevos con garantía", "warn", "154.20", "38.55", false]],
  cl_norte: [["VN · Todocamino · Entrega inmediata", "warn", "318.00", "35.33", false]] };
function advertsOf(id) {
  const rows = ADVERTS[id] ?? [], many = (verdict) => rows.filter((row) => row[1] === verdict).length, none = id === "cl_centro";
  const by_verdict = { good: none ? 0 : 6, warn: many("warn"), bad: many("bad"), insufficient: none ? 0 : 2, unknown: none ? 0 : 1 }, count = Object.values(by_verdict).reduce((sum, n) => sum + n, 0);
  return { schema: "oiksys-ads.ads.v1", client_id: id, periods: [], count, next_cursor: null, kpis: { ads: count, by_verdict },
    results: rows.map(([name, verdict, spend, cpl, uncertain], i) => ({ id: `ad-${i + 1}`, name, verdict: { class: verdict, source: "jev", uncertain }, metrics: [{ currency: "EUR", definition_id: "leads", data_origin: "synthetic", current: { spend, cpl } }] })) };
}
// How many days a read of Anuncios asks for: `from` and `to`, the days of this month so far, or the 30 of the default.
const daysAsked = (query) => (query.get("from") && query.get("to") ? (Date.parse(query.get("to")) - Date.parse(query.get("from"))) / 864e5 + 1 : query.get("period") === "month" ? new Date().getDate() : 30);
function anuncios(path, query) {
  if (mode === "403") return [403, { error: "forbidden" }];
  if (mode === "503") return [503, { error: "unavailable" }];
  if (path === "/clients") return [200, { clients: mode === "vacio" ? [] : adsClients().map(([id, name]) => ({ id, name, wall_enabled: true })) }];
  // The batch read (oiksys-ads.clients-totals.v1): each client's own answer, or its error. ?lote=no: an image without it.
  if (path === "/clients/totals") {
    if (batchMode === "no") return [405, { error: "method_not_allowed" }];
    return [200, { schema: "oiksys-ads.clients-totals.v1", clients: adsClients().map(([client_id]) => {
      const [status, totals] = anuncios(`/clients/${client_id}/totals`, query);
      return status === 200 ? { client_id, totals } : { client_id, error: { code: "unavailable" } };
    }) }];
  }
  const crm = path.match(/^\/clients\/([^/]+)\/crm$/);
  if (crm) return crmOfClient(crm[1]);
  const adverts = path.match(/^\/clients\/([^/]+)\/ads$/);
  if (adverts) return adsClients().some(([id]) => id === adverts[1]) ? [200, advertsOf(adverts[1])] : [404, { error: "not_found" }];
  const row = adsClients().find(([id]) => path === `/clients/${id}/totals`);
  if (!row) return [404, { error: "not_found" }];
  if (mode === "parcial" && row[0] === "cl_norte") return [503, { error: "unavailable" }];
  const [, , spend, leads, prevSpend, prevLeads] = row, of = daysAsked(query), short = (missing) => ({ coverage: { requested_days: of, days_with_rows: Math.max(0, of - missing), failed_days: 0 } });
  const group = { currency: mode === "moneda" && row[0] === "cl_centro" ? "USD" : "EUR", definition_id: "leads", data_origin: "synthetic", current: { spend, leads }, previous: { spend: prevSpend, leads: prevLeads }, change: { leads_percent: (leads - prevLeads) / prevLeads * 100 } };
  if (row[0] !== "cl_sur") return [200, { groups: [group] }];
  // One client's figures lack a day, and its page says so. With ?anuncios=moneda it also has an account in dollars that lacks five.
  return [200, { groups: [{ ...group, ...short(1) }, ...(mode === "moneda" ? [{ ...group, currency: "USD", current: { spend: "120.00", leads: 4 }, previous: { spend: "96.00", leads: 3 }, change: { leads_percent: 100 / 3 }, ...short(5) }] : [])] }];
}

// The search of the top bar (oiksys-busqueda.v1), over the synthetic clients and two tools.
// ?buscador=ok|no|vacio|parcial|503|401|429|429-una|lento|bff: `parcial` has more clients than fit and tools that fail;
// `429` is the request limit on every search (Retry-After: 1) and `429-una`, on every other one, so the retry answers.
let myClientsMode = "ok";
let limited = false, linkMode = "ok", searchMode = "ok", roleMode = "si", profileMode = "ok", adminsMode = "bff";
let projectsMode = "si", slowMs = 0;
// What Plane shares with the person now: the session and the page of a project say the same.
const sharedProjects = () => linkMode === "ok" && !["503", "ninguno"].includes(projectsMode) ? PROJECTS : [];
let permissionsMode = "ok", toolsMode = "ok";
const ADMINS = { ok: ["Ana Ruiz", "Luis Pardo"], uno: ["Ana Ruiz"], muchos: ["Ana Ruiz", "Luis Pardo", "Marta Gil", "Olga Sanz", "Pablo Vera"], vacio: [] };
// The tools are those the real server finds for the person: only what they can open.
async function searchAnswer(query, cookie) {
  if (searchMode === "no") return [404, { error: { code: "not_found" } }];
  if (searchMode === "401") return [401, { error: { code: "invalid_token" } }];
  if (searchMode === "503") return [503, { error: { code: "request_failed" } }];
  if (searchMode === "lento") await new Promise((resolve) => setTimeout(resolve, 3000));
  const q = query.trim().toLocaleLowerCase(), has = ([, name]) => searchMode !== "vacio" && name.toLocaleLowerCase().includes(q);
  const real = await fetch(f.base + "/api/bff/v1/buscar?" + new URLSearchParams({ q: query }), { headers: { cookie } });
  const tools = real.ok ? (await real.json()).fuentes.find(({ fuente }) => fuente === "herramientas")?.resultados ?? [] : [];
  return [200, { schema_version: "oiksys-busqueda.v1", fuentes: [
    { fuente: "clientes", estado: searchMode === "parcial" ? "parcial" : "ok", resultados: CLIENTS.filter(has).map(([id, title]) => ({ tipo: "cliente", id, titulo: title, url: `/anuncios/?cliente=${id}` })) },
    searchMode === "parcial" ? { fuente: "herramientas", estado: "error", resultados: [] }
      : { fuente: "herramientas", estado: "ok", resultados: searchMode === "vacio" ? [] : tools.map((tool) => ({ ...tool, contexto: "Herramienta del equipo" })) }] }];
}

// Incidencias (/api/issues/*, the module `issues`, which is not here): the person signed in, with two incidences
// shared, or who administers, as the module answers. ?incidencias=ok|vacio|admin|403|503|401|falla.
let issuesMode = "ok", issueNumber = 40;
const ISSUE_REPOS = ["empresa-ejemplo/plane", "empresa-ejemplo/portal"];
const ISSUES = [{ repo: ISSUE_REPOS[0], number: 12, title: "El tablero no guarda el orden de las columnas", state: "open",
  body: "Al mover una columna y recargar, vuelve a su sitio.\n\n## Pasos\n\n1. Abrir el tablero\n2. Mover «En curso»\n3. Recargar\n\n```\nPUT /columns 409\n```" }, { repo: ISSUE_REPOS[1], number: 7, title: "Falta el botón de exportar en Resultados", state: "closed",
  body: "En Resultados no hay forma de descargar la tabla. Hace falta para el informe del mes." }];
const issueUsers = [{ id: "p-ana", label: "Ana Nueva", active: true, createRepos: [ISSUE_REPOS[0]], grants: [{ repo: ISSUE_REPOS[0], number: 12 }], revision: 3 }, { id: "p-luis", label: "Luis Pardo", active: true, createRepos: [], grants: [], revision: 1 }];
function issues(path, query, data, person) {
  if (["401", "403", "503"].includes(issuesMode)) return [Number(issuesMode), { error: issuesMode === "403" ? "Tu cuenta no tiene acceso a Incidencias. Pide acceso al administrador." : "unavailable" }];
  const admin = issuesMode === "admin";
  if (path === "me") return [200, { id: person.id, label: person.display_name, admin, createRepos: admin ? ISSUE_REPOS : [ISSUE_REPOS[0]], grants: issuesMode === "vacio" || admin ? [] : ISSUES.map(({ repo, number }) => ({ repo, number })) }];
  if (path === "issues") return [200, { items: ISSUES.map(({ body, ...item }) => item), nextOffset: null }];
  if (path === "issue") {
    const found = ISSUES.find((one) => one.repo === query.get("repo") && one.number === Number(query.get("number"))) ?? { repo: query.get("repo"), number: Number(query.get("number")), title: "Incidencia de ejemplo", state: "open", body: "Una incidencia inventada." };
    return [200, { ...found, updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), body: found.body + "\n\n---\nCreada desde OikSys por Luis Pardo · 00000000-0000-4000-8000-000000000002." }];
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

// What the module Recepción holds (oiksys.reception.summary.v1): two on the first page and one on the second. Its page
// here lists the three, each at the fragment its link has.
const RECEPTION = [
  { id: "rcp_00000000000000000000000001", channel: "whatsapp", title: "Conversación de WhatsApp", from: "Perfil · •••123", forwarded: true, hours: 2, client_name: null },
  { id: "rcp_00000000000000000000000002", channel: "email", title: "Cambio en el vídeo de taller", from: "cliente@ejemplo.invalid", hours: 30, client_name: "Talleres de Prueba" },
  { id: "rcp_00000000000000000000000003", channel: "email", title: "Presupuesto de diciembre", from: "compras@ejemplo.invalid", hours: 80, client_name: "Motor Ejemplo" }];
function reception(query) {
  const failed = Number(inboxMode) || 0;
  if (failed) return [failed, { error: { code: failed === 403 ? "forbidden" : "unavailable" } }];
  const second = query.has("cursor"), rows = inboxMode === "vacio" ? [] : inboxMode === "muchos" ? Array.from({ length: 50 }, (_, i) => RECEPTION[i % 3]) : second ? RECEPTION.slice(2) : RECEPTION.slice(0, 2);
  return [200, { schema_version: "oiksys.reception.summary.v1", pending_total: inboxMode === "muchos" ? 58 : inboxMode === "vacio" ? 0 : 3, next_cursor: second || !rows.length || inboxMode === "muchos" ? null : "c2",
    items: rows.map(({ id, channel, title, from, forwarded = false, hours, client_name }) => ({ channel, title, sender_display: from, forwarded, last_message_at: new Date(Date.now() - hours * 3600_000).toISOString(),
      unassigned: !client_name, client_name, href: "/reception/#" + id })) }];
}
// The notices of the person's agents (oiksys.agents.v2); the ones each person marks as read stay so
// until the server stops.
const AGENT_NOTICES = [
  { id: "00000000-0000-4000-8000-0000000000e1", title: "El informe de Grupo Ejemplo Sur está listo", body: "He comparado noviembre con octubre.", link: "/next/resultados/", hours: 3 },
  { id: "00000000-0000-4000-8000-0000000000e2", title: "Hay tres formatos por aprobar", body: "Son de la campaña de noviembre.", link: "/next/estudio/", hours: 20 }];
const noticesRead = new Set();
function agentNotices(req, path, user) {
  const read = /^\/notices\/([0-9a-f-]+)\/read$/.exec(path)?.[1];
  if (read && req.method === "POST" && AGENT_NOTICES.some(({ id }) => id === read)) { noticesRead.add(user.id + read); return [200, { id: read, read: true }]; }
  if (path !== "/notices" || req.method !== "GET") return [404, { error: { code: "not_found" } }];
  const notices = noticesMode === "vacio" ? [] : AGENT_NOTICES.map(({ hours, ...notice }) => ({ ...notice, agent_id: "ag_" + "a".repeat(20), agent_name: "Agente de informes", read: noticesRead.has(user.id + notice.id), created_at: new Date(Date.now() - hours * 3600_000).toISOString() }));
  return noticesMode === "503" ? [503, { error: { code: "unavailable" } }] : [200, { schema_version: "oiksys.agents.v2", unread: notices.filter(({ read }) => !read).length, notices }];
}

let newsMode = "vacio", viewsMode = "no";
// What the server was started with (startExample).
const options = { signIn: false, person: ANA };
const PEOPLE = { ana: ANA, dueno: OWNER, invitado: GUEST };

let transport;
// What each link to an application opens, by person and address: the page that stands for the application says it, and
// only to whoever was given that link.
const linked = new Map();
function remember(user, value) {
  if (!value || typeof value !== "object") return;
  const name = value.name ?? value.title ?? value.ad?.name ?? value.key;
  if (typeof value.href === "string" && typeof name === "string" && name && !linked.has(user.id + value.href)) linked.set(user.id + value.href, name);
  for (const inner of Object.values(value)) remember(user, inner);
}
// What this file answers by itself is refused as the real one refuses it: without a session, to a guest, and the
// module Equipo to whoever does not administer.
const OWN = ["/api/sections/", "/api/bff/v1/", "/api/anuncios/v1/", "/api/equipo/v1/", "/api/issues/", "/api/agentes/v2/", "/api/reception/v1/", "/api/whatsapp-binding"];
async function viewer(req) {
  const answer = await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
  return answer.ok ? (await answer.json()).user : null;
}
const refusal = (user, path) => (!user ? 401 : user.is_guest || (path.startsWith("/api/equipo/") && !user.can_manage_roles) ? 403 : 0);

// The answer of the portal to the host of the previews. fetch does not let the name of the host be chosen.
const previewOf = (path) => new Promise((resolve, reject) => {
  get(f.base + path, { headers: { host: INSTALLATION.vistaHost } }, async (answer) => {
    const chunks = [];
    for await (const chunk of answer) chunks.push(chunk);
    resolve({ status: answer.statusCode, headers: answer.headers, body: Buffer.concat(chunks) });
  }).on("error", reject);
});

async function answer(req, res) {
  const url = new URL(req.url, "http://localhost");
  let user = null;
  if (OWN.some((prefix) => url.pathname.startsWith(prefix))) {
    user = await viewer(req);
    const refused = refusal(user, url.pathname);
    if (refused) return res.writeHead(refused, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: refused === 401 ? "authentication_required" : "forbidden" }));
    const end = res.end;
    res.end = function (body, ...rest) { try { if (typeof body === "string") remember(user, JSON.parse(body)); } catch { /* not JSON: no links */ } return end.call(this, body, ...rest); };
  }
  if (url.searchParams.has("datos")) {
    const all = { vacio: "vacio", muchos: "muchos" }[url.searchParams.get("datos")] ?? "ok";
    mode = planMode = noticesMode = feedMode = inboxMode = plannerMode = deptMode = myClientsMode = adminsMode = teamMode = all;
    if (all === "ok") adminsMode = "bff";   // who administers is known here
    newsMode = all === "muchos" ? "muchas" : all;
    resultsMode = toolsMode = issuesMode = all === "vacio" ? "vacio" : "ok";
  }
  if (url.searchParams.has("buscador")) searchMode = url.searchParams.get("buscador");
  if (url.searchParams.has("vistas")) viewsMode = url.searchParams.get("vistas");
  if (viewsMode !== "si" && /^\/api\/views\/v1(\/|$)/.test(url.pathname)) return res.writeHead(404, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: { code: "not_found" } }));
  if (url.searchParams.has("noticias")) newsMode = url.searchParams.get("noticias");
  if (url.searchParams.has("rol")) roleMode = url.searchParams.get("rol");
  if (url.searchParams.has("lento")) { const wait = url.searchParams.get("lento"); slowMs = wait === "si" ? 4000 : Math.min(Number(wait) || 0, 30_000); }
  if (slowMs && req.method === "GET" && url.pathname.startsWith("/api/sections/")) await new Promise((done) => setTimeout(done, slowMs));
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
    const [status, body] = await searchAnswer(url.searchParams.get("q") ?? "", transport.upstreamCookie(req.headers.cookie));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // «Clientes»: the person's clients (oiksys.bff-my-clients.v1), synthetic. The IDs are those of Anuncios here.
  if (url.searchParams.has("clientes")) myClientsMode = url.searchParams.get("clientes");
  if (url.pathname === "/api/bff/v1/my-clients") {
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    if (permissionsMode === "sin-nombres") return send(503, { error: { code: "unavailable" } });
    if (["503", "404", "403"].includes(myClientsMode)) return send(Number(myClientsMode), { error: { code: { 503: "unavailable", 404: "not_found", 403: "forbidden" }[myClientsMode] } });
    const project = { cl_sur: PROJECTS[0].id, cl_norte: PROJECTS[1].id };
    const ads = CLIENTS.map(([id, name]) => ({ id, name, plane_project_id: project[id] ?? null }));
    const extra = [{ id: "cl_prueba", name: "Prueba Hermanos", plane_project_id: null }];
    const many = MANY.map(([id, name]) => ({ id, name, plane_project_id: null }));
    const clients = { vacio: [], uno: ads.slice(0, 1), muchos: [...ads, ...extra, ...many], "sin-plane": ads.map((client) => ({ ...client, plane_project_id: null })) }[myClientsMode] ?? [...ads, ...extra];
    return send(200, { schema_version: "oiksys.bff-my-clients.v1", plane_membership_known: myClientsMode !== "sin-plane", clients: clients.sort((a, b) => a.name.localeCompare(b.name, "es")) });
  }
  if (url.searchParams.has("crm-cliente")) crmClientMode = url.searchParams.get("crm-cliente");
  // «Lo que puedes ver y hacer» of Mi perfil: the three self-reads of the BFF, synthetic.
  if (url.searchParams.has("permisos")) permissionsMode = url.searchParams.get("permisos");
  if (url.searchParams.has("mias")) toolsMode = url.searchParams.get("mias");
  if (["/api/bff/v1/my-permissions", "/api/bff/v1/my-tools", "/api/bff/v1/clientes"].includes(url.pathname) && permissionsMode !== "bff"
    && !(url.pathname.endsWith("/my-tools") && toolsMode === "ok" && !["401", "403"].includes(permissionsMode))) {
    const send = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    const what = url.pathname.split("/").pop(), grant = (all, clients = []) => ({ all, clients }), none = grant(false);
    if (["401", "403"].includes(permissionsMode)) return send(Number(permissionsMode), { error: { code: permissionsMode === "401" ? "invalid_token" : "forbidden" } });
    if (what === "clientes") return send(200, { schema_version: "oiksys.bff-clientes.v1", clients: CLIENTS.slice(0, 3).map(([id, name]) => ({ id, name })) });
    if (what === "my-tools") return toolsMode === "no" ? send(404, { error: { code: "not_found" } }) : toolsMode === "503" ? send(503, { error: { code: "unavailable" } })
      : send(200, { schema_version: "oiksys.bff-my-tools.v1", tools: [] });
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
      { id: "clientes", per_client: true, actions: { leer: grant(!empty), editar: none, borrar: none } },
      { id: "plane", per_client: true, actions: { leer: grant(!empty), editar: empty ? none : grant(false, ids.slice(0, 2)), borrar: none } },
      { id: "anuncios", per_client: true, actions: { leer: empty ? none : grant(false, ids.slice(0, 3)), editar: empty ? none : grant(false, ids.slice(0, 1)), borrar: none } },
      { id: "crm", per_client: true, actions: { leer: empty ? none : grant(false, ids), editar: none, borrar: none } },
      { id: "tableros", per_client: false, actions: { leer: grant(!empty), editar: grant(!empty), borrar: none } },
      { id: "mcp", per_client: false, actions: { leer: grant(!empty), editar: none, borrar: none } }] });
  }
  if (url.searchParams.has("anuncios")) mode = url.searchParams.get("anuncios");
  if (url.searchParams.has("lote")) batchMode = url.searchParams.get("lote");
  if (url.searchParams.has("herramientas")) publishedMode = url.searchParams.get("herramientas");
  if (url.searchParams.has("equipo")) teamMode = url.searchParams.get("equipo");
  if (url.searchParams.has("plan")) planMode = url.searchParams.get("plan");
  // The notices of the departments (nexo-avisos.v1). ?avisos=ok|vacio|503.
  if (url.searchParams.has("avisos")) noticesMode = url.searchParams.get("avisos");
  // The person's account without its Plane link (oiksys-frame.v1, «What the server says»): every read of Plane says so.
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
  if (url.pathname === "/api/reception/v1/summary" || url.pathname.startsWith("/api/agentes/v2/notices")) {
    const [status, body] = url.pathname.startsWith("/api/reception/") ? reception(url.searchParams) : agentNotices(req, url.pathname.slice("/api/agentes/v2".length), user);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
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
  if (url.pathname === "/api/sections/planner") {
    const [status, body] = planner(url.searchParams);
    // A campaign changes its name with the month and keeps its address: its page says what Plan says now, not what it
    // said first (remember). In reverse, because the copies of ?datos=muchos share the address of the first.
    for (const { work_item } of [...body.current ?? [], ...body.previous ?? []].reverse()) linked.set(user.id + work_item.href, work_item.name);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.searchParams.has("resultados")) resultsMode = url.searchParams.get("resultados");
  if (url.pathname === "/api/sections/results") { const [status, body] = results(url.searchParams); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  if (url.pathname === "/api/sections/plan") { const [status, body] = plan(); return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body)); }
  // The entry offers what production offers today (GET /auth/metodos there: own login open, Plane's still shown);
  // ?entrada=plane is an installation without own login and ?entrada=unico one with the single button.
  // Both logins end in the synthetic session: there is no identity provider here.
  if (url.searchParams.has("entrada")) entryMode = url.searchParams.get("entrada");
  if (url.pathname === "/auth/metodos") return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ plane: true, propio: entryMode !== "plane", unico: entryMode === "unico" }));
  if (await transport.enter(req, res, url, options, PEOPLE)) return;
  // A page as a module would serve it: its own content, and the frame put around it by mount.js.
  if (url.pathname === "/__modulo/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'" }).end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Módulo de ejemplo</title>
<script src="/_frame/v1/pre.js"></script><link rel="stylesheet" href="/_frame/v1/tokens.css"><link rel="stylesheet" href="/_frame/v1/frame.css">
<script type="module" src="/_frame/v1/mount.js"></script></head>
<body class="ok"><main data-ok-frame data-ok-current="ads">
<header class="ok-ph"><div class="ok-ph-main"><h1 class="ok-h1">Anuncios</h1><p class="ok-lede">Contenido del módulo: el marco lo pone mount.js.</p></div></header>
<section class="ok-section"><div class="ok-card"><p>Esta página la sirve el módulo. No empaqueta el marco ni conoce el menú.</p><button class="ok-btn is-primary" type="button">Acción del módulo</button></div></section>
</main></body></html>`);
  // A page as the modules serve it: it links the shell and knows nothing of the frame. bridge.js puts the frame's menu
  // beside it.
  if (url.pathname === "/__modulo-v1/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-security-policy": "default-src 'self'; style-src 'self'; script-src 'self'" }).end(`<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Módulo v1 de ejemplo</title>
<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/nexo-ui.css"><link rel="stylesheet" href="/_shell/v1/shell.css">
<script src="/_shell/v1/pre.js"></script><script src="/_shell/v1/marca.js"></script><script type="module" src="/_shell/v1/shell.js"></script></head>
<body class="nx ox" data-oiksys-module="ads"><div class="ox-app" data-oiksys-shell><div class="ox-main"><main><div class="wrap">
<h1>Anuncios</h1><p>Contenido de un módulo que no dice nada de su aspecto: el menú y los colores son los de OikSys.</p>
<p><button class="ox-btn is-primary" type="button">Acción del módulo</button> <button class="ox-btn is-secondary" type="button">Otra acción</button></p>
</div></main></div></div></body></html>`);
  // Administración is the page of the module Equipo, as its container serves it: the static files of its web folder.
  if (url.pathname.startsWith("/equipo/") && !url.pathname.includes("..")) {
    // The proxy asks who it is before the module: only its page, which is what a person opens.
    if (url.pathname === "/equipo/") {
      const user = await viewer(req);
      if (!user) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: "/equipo/" }), "cache-control": "no-store" }).end();
      if (!user.can_manage_roles) return res.writeHead(302, { location: "/_shell/sin-acceso/equipo/", "cache-control": "no-store" }).end();
    }
    const file = url.pathname.slice("/equipo/".length) + (url.pathname.endsWith("/") ? "index.html" : "");
    const type = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml" }[file.split(".").pop()];
    const body = type && await readFile(new URL("../../modulos/equipo/web/" + file, import.meta.url)).catch(() => null);
    if (body) return res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
  }
  // Plane and the modules that are not in this repository: a page of the frame that says so (app-pages.mjs).
  const app = appOf(url.pathname);
  if (app) {
    user = await viewer(req);
    if (!user) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: url.pathname }), "cache-control": "no-store" }).end();
    // A guest does open Plane, where their project is: here, the name of the project while it is shared.
    if (user.is_guest && app === "plane") {
      const project = sharedProjects().find(({ id }) => url.pathname.split("/")[3] === id);
      return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP }).end(await guestPlanePage(project?.name));
    }
    if (user.is_guest) return res.writeHead(302, { location: `/_shell/sin-acceso/${app}/`, "cache-control": "no-store" }).end();
  }
  if (app) return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "content-security-policy": CSP }).end(appPage(app, linked.get(user.id + url.pathname + url.search), app === "reception" ? RECEPTION : []));
  // The menu asks each module whether it is up. The modules are pretended here, so they all are.
  if (MATRIX.sections.some(section => section.health === url.pathname)) return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"ok":true}');
  if (url.pathname.startsWith("/api/equipo/v1/")) {
    const [status, body] = await teamResponse(url.pathname.slice("/api/equipo/v1".length), transport.upstreamCookie(req.headers.cookie));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.searchParams.has("incidencias")) issuesMode = url.searchParams.get("incidencias");
  if (url.pathname.startsWith("/api/issues/")) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const [status, body] = issues(url.pathname.slice("/api/issues/".length), url.searchParams, chunks.length ? JSON.parse(Buffer.concat(chunks)) : null, user);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.pathname.startsWith("/api/anuncios/v1/")) {
    const [status, body] = anuncios(url.pathname.slice("/api/anuncios/v1".length), url.searchParams);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // A preview of Webs: the portal serves it by the name of its own host. Here it shares the address of the portal, so it
  // is closed in a box of its own: its scripts run, and reach nothing of the portal.
  if (url.pathname.startsWith(PREVIEWS + "/") && INSTALLATION.vistaHost) {
    const path = url.pathname.slice(PREVIEWS.length), preview = await previewOf(path);
    const root = path.split("/").slice(0, 3).join("/") + "/", html = /^text\/html/.test(preview.headers["content-type"]);
    const { "content-type": type = "text/plain", "content-security-policy": policy = CSP } = preview.headers;
    return res.writeHead(preview.status, { "content-type": type, "cache-control": "no-store", "x-content-type-options": "nosniff",
      "content-security-policy": policy.replace(/frame-ancestors [^;]*/, "frame-ancestors 'self'") + "; sandbox allow-scripts" })
      // A web is built for the root of its host: what it asks for from there is under this path.
      .end(html ? preview.body.toString("utf8").replaceAll(`="${root}`, `="${PREVIEWS}${root}`) : preview.body);
  }
  const { upstream, headers } = await transport.forward(req, f.base);
  // In a policy, a path stands for all that is under it only with its final slash.
  if (headers["content-security-policy"] && INSTALLATION.vista) headers["content-security-policy"] = headers["content-security-policy"].replaceAll(INSTALLATION.vista, demoOrigin(req) + PREVIEWS + "/");
  if (url.pathname === "/webs.js" || /^\/api\/webs(\/|$)/.test(url.pathname)) return res.writeHead(upstream.status, headers).end(withOwnPreviews(await upstream.text(), demoOrigin(req)));
  // This address, as the browser wrote it: the proxy in front, if there is one, says whether it came by https.
  const mine = text => withOwnAddresses(text, demoOrigin(req));
  if (url.pathname === "/next/noticias/" && upstream.status === 200) return res.writeHead(200, headers).end(mine(await withNews(await upstream.text(), newsMode)));
  // The synthetic person has no Plane behind: their projects are put into the session the page reads.
  if (url.pathname === "/auth/session" && upstream.ok) {
    const session = await upstream.json();
    const projectsKnown = linkMode === "ok" && projectsMode !== "503";
    const user = { ...session.user, ...(roleMode === "sin" ? { role: null } : roleMode === "si" ? {} : { role: roleMode }),
      plane_role: projectsKnown ? session.user.plane_role : null,
      projects: sharedProjects() };
    return res.writeHead(200, headers).end(JSON.stringify({ ...session, search: searchMode !== "no", views: viewsMode === "si" || undefined, ...(linkMode === "ok" ? {} : { plane_connected: false, plane_connectable: linkMode === "falta" }), capabilities: { ...session.capabilities, format_approvals: approveMode !== "sin" }, user }));
  }
  return respond(req, res, url, upstream, headers, mine);
}

/**
 * Starts the example company and answers with its address and how to stop it.
 * @param {{ port?: number, host?: string, dist?: string, signIn?: boolean, person?: string, news?: string, views?: string, key?: Buffer, samples?: boolean }} [o]
 *   dist: a portal already built; without it, one is built with a synthetic recording for every guide video.
 */
export async function startExample({ port = 4393, host = "127.0.0.1", dist = null, signIn = false, person = ANA, news = "vacio", views = "no", names, adminDir, samples = true } = {}) {
  const examples = new Set();
  const closers = [], t = { after: (fn) => closers.push(fn) };
  f = await bff(t, { buildPages: !dist, dist, search: true, views: true, names,
    permission: (person, _name, id, tx) => publishedMode === "ok" && (examples.has(id)
      || f.server.permisosStore.mayUseTool(person, id, tx)), catalogue: packagedCatalogue });
  Object.assign(options, { signIn, person });
  [newsMode, viewsMode] = [news, views];
  await publishExamples(samples);
  for (const { id } of await f.server.db.query("SELECT id FROM tool_registry WHERE state='active'")) examples.add(id);
  if (adminDir) closers.unshift(await exampleAdmin(adminDir, f));
  transport = demoTransport("oiksys-example", person => f.signIn(person, { ttl: DEMO_SESSION_MS }));
  return listenDemo(answer, port, host, closers);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const dist = fileURLToPath(new URL("../../dist/oiksys/", import.meta.url));
  if (!existsSync(join(dist, "next/index.html"))) { console.error("The portal is not built yet. Run: pnpm build"); process.exit(1); }
  // The example tool has packages of its own and its build is not in git. Without it (no network, for instance) the rest
  // starts the same, with the stand-in in its place.
  const tool = new URL("../../example/", import.meta.url);
  if (!existsSync(new URL("dist/index.html", tool))) {
    console.log("Building the example tool. Only the first time…");
    const built = [["install", "--frozen-lockfile"], ["build"]].every(args => spawnSync("pnpm", args, { cwd: tool, stdio: ["ignore", "ignore", "inherit"] }).status === 0);
    if (!built) console.error("The example tool could not be built: /m/ejemplo/ shows a stand-in. Try: pnpm install --frozen-lockfile && pnpm build, in example/");
  }
  const port = Number(process.env.PORT ?? 4393), host = process.env.HOST ?? "127.0.0.1";
  const example = await startExample({ port, host, dist, adminDir: process.env.OIKSYS_EXAMPLE_ADMIN_DIR, signIn: true, person: OWNER, views: "si", samples: false,
    names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo", [BEA]: "Bea Ejemplo", [GUEST]: "Cliente invitado" } });
  console.log(`OikSys is ready: ${example.address}/  (example company, invented data; stop with Ctrl+C)`);
  const stop = async () => { await example.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
