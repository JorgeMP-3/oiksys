// The example company, running: the real BFF with Postgres in WASM, the portal built by `pnpm build` and invented
// data in the shape Plane, Anuncios and the other modules answer. `pnpm start` signs its owner in; nothing leaves this
// machine and nothing is kept when it stops.
//
// /__entrar?quien=ana|dueno|invitado signs another person in and /__salir signs out. Any page takes these switches,
// which stay until they are changed; each one also accepts what the code beside it says:
//   ?datos=ok|vacio|muchos            every source at once: normal, nothing, or a lot
//   ?lento=si|<ms>|no                 every read of /api/sections/ waits (4 s with «si»), to see the grey rows of a list that loads
//   ?rol=<id>|sin|si                  the sign in as that role, an unassigned member, or the default person
//   ?vinculo=ok|falta|falta-admin     whether the person's account is linked to Plane
//   ?proyectos= ?perfil= ?administradores= ?clientes= ?crm-cliente= ?vistas= ?buscador=
//   ?anuncios= ?lote= ?equipo= ?incidencias= ?herramientas= ?noticias= ?plan= ?avisos= ?notificaciones=
//   ?recepcion= ?planificador= ?departamento= ?aprobar= ?resultados= ?whatsapp= ?entrada=
//                                     one source: ok, vacio, muchos, or a failure (401, 403, 503…)
import { spawnSync } from "node:child_process";
import { DEMO_SESSION_MS, demoOrigin, demoTransport, listenDemo, respond } from "../demo.mjs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PUBLIC_ORIGIN } from "../../src/oauth-client.mjs";
import { catalogoEmpaquetado } from "../../src/capacidades.mjs";
import { CSP } from "../../src/serve.mjs";
import { bff, manifiesto, publicar, ANA, BEA, OWNER, GUEST } from "../../test-support/herramientas.mjs";
import { accounts, directory, ids, members, names as directoryNames, projects, PROJECTS } from "./directory.mjs";
import { workRoutes } from "../work-routes.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { appOf, appPage, withOwnPlane } from "./app-pages.mjs";
import { exampleAdmin } from "./tool-admin.mjs";
import { companyDemo, laterPage } from "./company-data.mjs";
import { SITE } from "../../src/installation.mjs";
import { withNews } from "./news-preview.mjs";

// The team's tools (/m/<name>/), served by the real BFF with tools on: the page of the shell with the tool in its
// sandboxed frame, its CSP and the permission of who looks. ?herramientas=ok|ninguna|403: ok, the person may use
// them; 403, the panel does not let them; ninguna, there is none for them. The last two give the same answers, as in
// production: the BFF does not tell a tool the person may not use from one that is not there (404, and a menu with
// no tools). /m/ejemplo/ is the example tool of the repository (example/dist/, which is not in git: `pnpm start` builds
// it the first time); without that build it is the stand-in. /m/muestra/ is
// always the stand-in (test-support/frame-tool/): buttons, filters, a form, a table and the empty and failing states.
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
// The tools of the team and one web with two versions, created as the owner would.
async function publishExamples() {
  const standIn = await bundle(new URL("../../test-support/frame-tool/", import.meta.url)), example = await bundle(new URL("../../example/dist/", import.meta.url)).catch(() => null);
  await publicar(f.raiz, manifiesto("muestra", { titulo: "Muestra", capacidades: [], permisos: [] }), standIn);
  await publicar(f.raiz, example ? JSON.parse(await readFile(new URL("../../example/oiksys-modulo.json", import.meta.url), "utf8")) : manifiesto("ejemplo", { titulo: "Ejemplo", capacidades: [], permisos: [] }), example ?? standIn);
  const mine = { cookie: `__Host-nexo=${await f.sesion(OWNER)}` }, { csrf_token: csrf } = await (await fetch(f.base + "/auth/session", { headers: mine })).json();
  const created = await (await fetch(f.base + "/api/webs", { method: "POST", headers: { ...mine, origin: PUBLIC_ORIGIN, "x-csrf-token": csrf, "content-type": "application/json" },
    body: JSON.stringify({ slug: "ejemplo-marco", name: "Web de ejemplo", project_id: PROJECTS[0].id, source: { type: "upload" } }) })).json();
  for (const label of ["propuesta-uno", "propuesta-dos"]) await fetch(`${f.base}/api/webs/ejemplo-marco/ingest?label=${label}&source_type=upload`, { method: "POST",
    headers: { authorization: "Bearer " + created.publish_token, "content-type": "application/gzip" }, body: gzipSync(tar([["./", "", "5"], ["./index.html", `<h1>${label}</h1>`]])) });
}
let mode = "ok", planMode = "ok", noticesMode = "ok", feedMode = "ok", inboxMode = "ok", resultsMode = "ok", plannerMode = "ok", deptMode = "ok", whatsappMode = "verified", entryMode = "propio";
let approveMode = "ok";
// The board of the Planificador (GET /api/sections/planner): the fixture of its tests, in the workspace of the
// synthetic person. ?planificador=ok|vacio|403|404|grande|503.
const PLANNER = JSON.parse((await readFile(new URL("../../tests/fixtures/planificador/noviembre.json", import.meta.url), "utf8")).replaceAll('"/ejemplo/', '"/demo/'));
function planner(query) {
  const failure = { 403: [403, "forbidden"], 404: [404, "not_found"], grande: [409, "read_limit"], 503: [503, "request_failed"] }[plannerMode];
  if (failure) return [failure[0], { error: { code: failure[1] } }];
  const month = query.get("month") ?? PLANNER.month;
  // Limited to one project (the page of a client): the fixture's rows of the project that stands for it.
  if (query.has("project_id")) {
    const own = "00000000-0000-4000-8000-0000000000a" + (PROJECTS.findIndex(project => project.id === query.get("project_id")) + 1);
    const only = (rows) => (own && plannerMode !== "vacio" ? rows.filter((row) => row.project_id === own) : []);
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
const FIGURES = [[4212.4, 318, 3890, 287], [3640, 241, 3410, 252], [2318.5, 187, 2400, 179], [1402.2, 76, 1310, 93]];
// The adverts of a client as Anuncios gives them by attention (oiksys-ads.ads.v1), with what Jev says of each, in the
// order of FIGURES: the third client has none that asks for a look, and the fourth has none being shown.
const ADVERTS = [[["VN · Modelo compacto · Oferta de octubre", "bad", "210.00", "70.00", false], ["Taller · Revisión de invierno con un nombre bastante largo", "warn", "96.50", "48.25", true], ["VO · Seminuevos con garantía", "warn", "154.20", "38.55", false]],
  [["VN · Todocamino · Entrega inmediata", "warn", "318.00", "35.33", false]]];
function advertsOf(id, index, query) {
  const none = mode === "vacio" || !FIGURES[index] || index === 3, rows = none ? [] : ADVERTS[index] ?? [], many = (verdict) => rows.filter((row) => row[1] === verdict).length, { from, to } = windowOf(query);
  const by_verdict = { good: none ? 0 : 6, warn: many("warn"), bad: many("bad"), insufficient: none ? 0 : 2, unknown: none ? 0 : 1 }, count = Object.values(by_verdict).reduce((sum, n) => sum + n, 0);
  return { schema: "oiksys-ads.ads.v1", client_id: id, periods: [{ from, to }], count, next_cursor: null, kpis: { ads: count, by_verdict },
    results: rows.map(([name, verdict, spend, cpl, uncertain], i) => ({ id: `ad-${i + 1}`, name, verdict: { class: verdict, source: "jev", uncertain }, metrics: [{ currency: "EUR", definition_id: "leads", data_origin: "synthetic", current: { spend, cpl } }] })) };
}
// The module reads of Administración (/equipo/), shaped as its API answers them. The rest of
// what /equipo/ reads (/api/admin/*: roles, permissions, settings, access, audit) is the real BFF of this process.
// ?equipo=ok|vacio|plane|503: Plane's side of Personas (oiksys-team.personas.v1) crossed with the people of the BFF:
// ok has one person who matches, one deactivated in Plane and one only in Plane; vacio, nobody in Plane; plane, Plane
// down (424 plane_unavailable: only the BFF's people show); 503, the module down. Bajas (oiksys-team.bajas.v1): none.
let equipoMode = "ok";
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
let batchMode = "si";
// The CRM results of a client as Anuncios reads them (GET /clients/<id>/crm, oiksys-ads.crm.v1). ?crm-cliente=ok|unlinked|no_window|not_in_crm|404|503:
// ok has two sources, one without sales yet; Talleres de Prueba is never in the CRM.
let crmClientMode = "ok";
// The days a read asks for, as Anuncios takes them (period=last_30_days|month, or custom with from and to), and how
// much of thirty days they are: the invented figures grow with them, so that changing the period changes something.
function windowOf(query) {
  const iso = date => date.toISOString().slice(0, 10), DAY = 86400_000, now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())), yesterday = new Date(today - DAY);
  const custom = query?.get("period") === "custom", month = query?.get("period") === "month";
  const from = custom ? query.get("from") : iso(month ? new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)) : new Date(today - 30 * DAY)), to = custom ? query.get("to") : iso(month ? today : yesterday);
  return { from, to, share: ((Date.parse(to) - Date.parse(from)) / DAY + 1) / 30 };
}
function crmOfClient(id, index, query) {
  if (crmClientMode === "404" || crmClientMode === "503") return [Number(crmClientMode), { error: crmClientMode === "404" ? "not_found" : "unavailable" }];
  const status = (index < 0 || index >= 3) ? "not_in_crm" : crmClientMode;
  const { from, to, share } = windowOf(query), part = n => n == null ? null : Math.round(n * share);
  const source = (provider, source_name, leads, appointments, sales, complete = true) => ({ source_id: `src-${provider}`, provider, source_name, timezone_name: "Europe/Madrid", complete,
    counts: { leads_total: part(leads), appointments_total: part(appointments), sales_total: part(sales) }, null_reasons: sales == null ? { sales_total: ["provisional"] } : {} });
  return [200, { schema: "oiksys-ads.crm.v1", client_id: id, status, from, to, spend: { currency: "EUR", amount: "1200.00", reason: null },
    sources: status === "ok" ? [source("CRM Ejemplo", null, 214, 61, 9), source("CRM Web", "Formulario web", 88, 20, null, false)] : [] }];
}
// All names and IDs come from my-clients. The invented amounts refer only to the initial records.
function clientBlocks(clients) {
  async function ads({ path, url, json, error, visible, entries, user }) {
    const route = path.slice("/api/anuncios/v1".length);
    const crm = route.endsWith("/crm");
    if (!entries.has(crm ? "crm" : "ads")) return error(403, "forbidden");
    const grant = await f.server.permisosStore.clients(user.id, crm ? "crm" : "anuncios", "leer");
    const own = visible.filter(client => grant.clientes.includes(client.id));
    if (mode === "403" || mode === "503") return error(Number(mode), mode === "403" ? "forbidden" : "unavailable");
    const indexOf = id => clients.findIndex(client => client.id === id);
    const totals = i => {
      if (mode === "vacio" || !FIGURES[i]) return { groups: [] };
      const { from, to, share } = windowOf(url.searchParams), [spend, leads, prevSpend, prevLeads] = FIGURES[i].map((n, at) => at % 2 ? Math.round(n * share) : Math.round(n * share * 100) / 100);
      const of = Math.round(share * 30), short = (missing) => ({ coverage: { requested_days: of, days_with_rows: Math.max(0, of - missing), failed_days: 0 } });
      const group = { currency: mode === "moneda" && i === 2 ? "USD" : "EUR", definition_id: "leads",
        data_origin: "synthetic", period: { from, to }, current: { spend, leads }, previous: { spend: prevSpend, leads: prevLeads },
        change: { leads_percent: (leads - prevLeads) / prevLeads * 100 } };
      if (i !== 0) return { groups: [group] };
      // The figures of the first client lack a day, and its page says so. With ?anuncios=moneda it also has an account in dollars that lacks five.
      return { groups: [{ ...group, ...short(1) }, ...(mode === "moneda" ? [{ ...group, currency: "USD", current: { spend: "120.00", leads: 4 }, previous: { spend: "96.00", leads: 3 }, change: { leads_percent: 100 / 3 }, ...short(5) }] : [])] };
    };
    if (route === "/clients") return json(200, { clients: mode === "vacio" ? [] : own.map(({ id, name }) => ({ id, name, wall_enabled: true })) });
    if (route === "/clients/totals") {
      if (batchMode === "no") return error(405, "method_not_allowed");
      return json(200, { schema: "oiksys-ads.clients-totals.v1", clients: own.map(({ id }) => ({
        client_id: id, ...(mode === "parcial" && indexOf(id) === 1 ? { error: { code: "unavailable" } } : { totals: totals(indexOf(id)) }) })) });
    }
    const id = /^\/clients\/([^/]+)\/(?:totals|crm|ads)$/.exec(route)?.[1];
    if (!own.some(client => client.id === id)) return error(404, "not_found");
    const index = indexOf(id);
    if (crm) return json(...crmOfClient(id, index, url.searchParams));
    if (mode === "parcial" && index === 1) return error(503, "unavailable");
    if (route.endsWith("/ads")) return json(200, advertsOf(id, index, url.searchParams));
    return json(200, totals(index));
  }
  return {
    handles: path => path.startsWith("/api/anuncios/v1/") || ["/api/sections/planner", "/api/sections/results"].includes(path),
    answer(context) {
      const { path, url, json, error, visible, entries, req } = context;
      if (req.method !== "GET") return error(405, "method_not_allowed");
      if (path.startsWith("/api/anuncios/")) return ads(context);
      const plan = path.endsWith("planner");
      if (!entries.has(plan ? "plan" : "results")) return error(403, "forbidden");
      const project = url.searchParams.get("project_id");
      if (project && !visible.some(client => client.plane_project_id === project)) return error(404, "not_found");
      if (!plan) return json(...results(url.searchParams));
      const [status, value] = planner(url.searchParams);
      if (status !== 200) return json(status, value);
      return json(200, projectPlan(value, visible));
    },
  };
}

function projectPlan(value, visible) {
  const links = new Map(PROJECTS.map((project, i) => ["00000000-0000-4000-8000-0000000000a" + (i + 1),
    visible.find(client => client.plane_project_id === project.id)]));
  const rows = list => list.filter(row => links.get(row.project_id)).map(row => {
    const client = links.get(row.project_id);
    return { ...row, project_id: client.plane_project_id, client: { id: client.id, name: client.name } };
  });
  return { ...value, current: rows(value.current), previous: rows(value.previous),
    projects: value.projects.filter(item => links.get(item.project.id)).map(item => {
      const client = links.get(item.project.id);
      return { ...item, project: { ...item.project, id: client.plane_project_id, name: client.name } };
    }) };
}

let myClientsMode = "ok", linkMode = "ok", searchMode = "ok", profileMode = "ok", adminsMode = "ok";
let projectsMode = "si", slowMs = 0;
const ADMINS = { ok: ["Olga Ejemplo", "Luis Pardo", "León Gil"], uno: ["Olga Ejemplo"], muchos: ["Ana Ruiz", "Luis Pardo", "Marta Gil", "Olga Sanz", "Pablo Vera"], vacio: [] };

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

let newsMode = "vacio", viewsMode = "no", publishedMode = "ok";
// What the server was started with (startExample).
const options = { signIn: false, person: ANA, roles: accounts };
const PEOPLE = { ana: ANA, dueno: OWNER, invitado: GUEST };

let transport, work;
function configure(page) {
  if (searchMode === "no") page.search = false;
  const { data } = page;
  if (linkMode !== "ok") {
    data.notes.push("connect_plane");
    for (const group of data.catalogue) group.items = group.items.filter(item => item.id !== "plane");
    data.sources = data.sources.filter(source => !["tasks", "pieces", "signals", "notifications"].includes(source));
    data.blocks = data.blocks.filter(block => !["studio", "plan"].includes(block.id));
  }
  if (linkMode !== "ok" || approveMode === "sin" || projectsMode === "503") {
    data.can = data.can.filter(action => action !== "approve");
    data.sources = data.sources.filter(source => source !== "pieces");
  }
  return page;
}

// Each page is written on its way out, with the company of that moment (company-data.mjs).
const writePage = laterPage;
const sourceMode = path => ({
  "/api/sections/plan": planMode, "/api/sections/studio": deptMode, "/api/sections/paid": deptMode,
  "/api/sections/notifications": feedMode, "/api/reception/v1/summary": inboxMode, "/api/sections/studio/format-approvals": approveMode,
})[path];

async function answer(req, res) {
  const url = new URL(req.url, "http://localhost");
  if (url.searchParams.has("datos")) {
    const all = { vacio: "vacio", muchos: "muchos" }[url.searchParams.get("datos")] ?? "ok";
    mode = planMode = noticesMode = feedMode = inboxMode = plannerMode = deptMode = myClientsMode = adminsMode = equipoMode = all;
    newsMode = all === "muchos" ? "muchas" : all;
    resultsMode = issuesMode = all === "vacio" ? "vacio" : "ok";
  }
  if (url.searchParams.has("buscador")) searchMode = url.searchParams.get("buscador");
  if (url.searchParams.has("vistas")) viewsMode = url.searchParams.get("vistas");
  if (viewsMode !== "si" && /^\/api\/views\/v1(\/|$)/.test(url.pathname)) return res.writeHead(404, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: { code: "not_found" } }));
  if (url.searchParams.has("noticias")) newsMode = url.searchParams.get("noticias");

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
  if (url.pathname === "/api/bff/v1/buscar" && ["401", "503", "429"].includes(searchMode))
    return res.writeHead(Number(searchMode), { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify({ error: { code: "unavailable" } }));
  if (url.searchParams.has("clientes")) myClientsMode = url.searchParams.get("clientes");
  if (url.searchParams.has("crm-cliente")) crmClientMode = url.searchParams.get("crm-cliente");
  if (url.pathname === "/api/bff/v1/my-clients" && ["503", "404", "403"].includes(myClientsMode))
    return res.writeHead(Number(myClientsMode), { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify({ error: { code: "unavailable" } }));
  if (url.searchParams.has("anuncios")) mode = url.searchParams.get("anuncios");
  if (url.searchParams.has("lote")) batchMode = url.searchParams.get("lote");
  if (url.searchParams.has("herramientas")) publishedMode = url.searchParams.get("herramientas");
  if (url.searchParams.has("equipo")) equipoMode = url.searchParams.get("equipo");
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
  if (url.pathname === "/api/sections/inbox") {
    const failed = Number(inboxMode) || 0, empty = inboxMode === "vacio";
    const ago = hours => new Date(Date.now() - hours * 3600_000).toISOString(), second = url.searchParams.has("cursor_items");
    const body = failed ? { error: "request_failed" } : { schema_version: "nexo-recepcion.v1", workspace_slug: "demo", total: empty ? 0 : 3, next_cursor: { items: empty || second ? null : "c2" }, items: empty ? [] : second
        ? [{ id: "i3", channel: "email", received_at: ago(80), title: "", sender: "compras@ejemplo.invalid", project: { identifier: "CLI" }, unassigned: false, href: "/demo/projects/p/intake/?inboxIssueId=i3" }]
        : [{ id: "i1", channel: "whatsapp", received_at: ago(5), last_message_at: ago(2), title: "Conversación de WhatsApp", summary: "Quiero la oferta del mes [TELÉFONO]", sender: "Perfil · •••123", forwarded: true, project: { name: "Recepción" }, unassigned: true, href: "/demo/projects/p/intake/?inboxIssueId=i1" },
          { id: "i2", channel: "email", received_at: ago(30), title: "Cambio en el vídeo de taller", summary: "Nos gustaría cambiar la música del cierre.", sender: "cliente@ejemplo.invalid", project: { name: "Concesionario Ejemplo" }, unassigned: false, href: "/demo/projects/p/intake/?inboxIssueId=i2" }] };
    if (inboxMode === "muchos" && body.items?.length) {
      body.items = Array.from({ length: 50 }, (_, i) =>   // what Plane returns at most: ten notifications, fifty conversations a page
        ({ ...body.items[i % body.items.length], id: `m${i}` }));
      body.total = 58;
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
  if (url.searchParams.has("planificador")) plannerMode = url.searchParams.get("planificador");
  if (url.searchParams.has("resultados")) resultsMode = url.searchParams.get("resultados");
  // The entry offers what production offers today (GET /auth/metodos there: own login open, Plane's still shown);
  // ?entrada=plane is an installation without own login and ?entrada=unico one with the single button.
  // Both logins end in the synthetic session: there is no identity provider here.
  if (url.searchParams.has("entrada")) entryMode = url.searchParams.get("entrada");
  if (url.pathname === "/auth/metodos") return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ plane: true, propio: entryMode !== "plane", unico: entryMode === "unico" }));
  if (await transport.enter(req, res, url, options, PEOPLE)) return;
  if (await work(req, res, url)) return;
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
    const file = url.pathname.slice("/equipo/".length) + (url.pathname.endsWith("/") ? "index.html" : "");
    const type = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", svg: "image/svg+xml" }[file.split(".").pop()];
    const body = type && await readFile(new URL("../../modulos/equipo/web/" + file, import.meta.url)).catch(() => null);
    if (body) return res.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
  }
  // Plane and the modules that are not in this repository: a page of the frame that says so (app-pages.mjs).
  const app = appOf(url.pathname);
  if (app) {
    const session = await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } }), page = session.ok ? await f.server.pageFor(await session.json()) : null;
    // Whoever is not of the team has no menu to write: their own page, or the sign-in.
    if (!page) return res.writeHead(302, { location: "/next/", "cache-control": "no-store" }).end();
    return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": CSP }).end(withOwnPlane(writePage(appPage(app), page), demoOrigin(req)));
  }
  // The menu asks each module whether it is up. The modules are pretended here, so they all are.
  if (MATRIX.sections.some(section => section.health === url.pathname)) return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"ok":true}');
  if (url.pathname.startsWith("/api/equipo/v1/")) {
    const [status, body] = await equipo(url.pathname.slice("/api/equipo/v1".length), transport.upstreamCookie(req.headers.cookie));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.searchParams.has("incidencias")) issuesMode = url.searchParams.get("incidencias");
  if (url.pathname.startsWith("/api/issues/")) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const [status, body] = issues(url.pathname.slice("/api/issues/".length), url.searchParams, chunks.length ? JSON.parse(Buffer.concat(chunks)) : null);
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  const { upstream, headers } = await transport.forward(req, f.base);
  // This address, as the browser wrote it: the proxy in front, if there is one, says whether it came by https.
  const mine = text => withOwnPlane(text, demoOrigin(req));
  if (url.pathname === "/next/noticias/" && upstream.status === 200) return res.writeHead(200, headers).end(mine(await withNews(await upstream.text(), newsMode)));
  if (url.pathname === "/api/bff/v1/my-clients" && upstream.ok && ["uno", "vacio", "sin-plane"].includes(myClientsMode)) {
    const value = await upstream.json();
    if (myClientsMode === "sin-plane") {
      value.plane_membership_known = false;
      for (const client of value.clients) client.plane_project_id = null;
    } else value.clients = value.clients.slice(0, myClientsMode === "uno" ? 1 : 0);
    return res.writeHead(200, headers).end(JSON.stringify(value));
  }
  if (url.pathname === "/auth/session" && upstream.ok) {
    const session = await upstream.json();
    const projectsKnown = linkMode === "ok" && projectsMode !== "503";
    const user = { ...session.user,
      plane_role: projectsKnown ? session.user.plane_role : null,
      projects: projectsKnown && projectsMode !== "ninguno" ? session.user.projects : [] };
    return res.writeHead(200, headers).end(JSON.stringify({ ...session, search: searchMode !== "no", views: viewsMode === "si" || undefined, ...(linkMode === "ok" ? {} : { plane_connected: false, plane_connectable: linkMode === "falta" }), capabilities: { ...session.capabilities, format_approvals: session.capabilities.format_approvals && approveMode !== "sin" && projectsKnown }, user }));
  }
  return respond(req, res, url, upstream, headers, mine);
}

/**
 * Starts the example company and answers with its address and how to stop it.
 * @param {{ port?: number, host?: string, dist?: string, signIn?: boolean, person?: string, news?: string, views?: string, key?: Buffer }} [o]
 *   dist: a portal already built; without it, one is built with a synthetic recording for every guide video.
 */
export async function startExample({ port = 4393, host = "127.0.0.1", dist = null, signIn = false, person = ANA, news = "vacio", views = "si", names, adminDir } = {}) {
  const examples = new Set();
  const closers = [], t = { after: (fn) => closers.push(fn) };
  const personProjects = id => projectsMode !== "ninguno" && linkMode === "ok" ? projects(id) : [];
  f = await bff(t, { construir: !dist, dist, buscador: true, views: () => viewsMode === "si",
    members, names: { ...directoryNames, [GUEST]: "Cliente invitado", ...names }, approvals: true, clientesPanel: "1",
    permiso: (person, _name, id, tx) => publishedMode === "ok" && (examples.has(id)
      || f.server.permisosStore.puedeUsarHerramienta(person, id, tx)),
    projects: personProjects,
    renderFrame: writePage,
    catalogo: catalogoEmpaquetado });
  Object.assign(options, { signIn, person });
  [newsMode, viewsMode, publishedMode] = [news, views, "ok"];
  await publishExamples();
  for (const { id } of await f.server.db.query("SELECT id FROM tool_registry WHERE state='active'")) examples.add(id);
  if (adminDir) closers.unshift(await exampleAdmin(adminDir, f));
  transport = demoTransport("oiksys-example", person => f.sesion(person, { ttl: DEMO_SESSION_MS }));
  const clients = await directory(f.server);
  const company = companyDemo({ kind: "agency", site: SITE, matrix: MATRIX, server: f.server, base: f.base, transport, accounts, session: person => f.sesion(person, { ttl: DEMO_SESSION_MS }), configure,
    finish: (html, req) => withOwnPlane(html, demoOrigin(req)) });
  work = workRoutes({ company: "agency", server: f.server, base: f.base, transport, clients, ids, owner: OWNER,
    configure: company.configure, mode: sourceMode, extra: clientBlocks(clients), projects: personProjects });
  return listenDemo(company.around(answer), port, host, closers);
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
  const example = await startExample({ port, host, dist, adminDir: process.env.OIKSYS_EXAMPLE_ADMIN_DIR, signIn: true, person: OWNER, views: "si",
    names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo", [BEA]: "Bea Ejemplo", [GUEST]: "Cliente invitado" } });
  console.log(`OikSys is ready: ${example.address}/  (example company, invented data; stop with Ctrl+C)`);
  const stop = async () => { await example.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
