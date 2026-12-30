// The example company, running: the real BFF with Postgres in WASM, the portal built by `pnpm build` and invented
// data in the shape Plane, Anuncios and the other modules answer. `pnpm start` signs its owner in; nothing leaves this
// machine, and nothing is kept when it stops but what OIKSYS_EXAMPLE_DATA_DIR asks for (kept.mjs).
//
// /__entrar?quien=ana|dueno|invitado signs another person in and /__salir signs out. Any page takes these switches,
// which stay until they are changed; each one also accepts what the code beside it says:
//   ?datos=ok|vacio|muchos            every source at once: normal, nothing, or a lot
//   ?lento=si|<ms>|no                 every read of /api/sections/ waits (4 s with «si»), to see the grey rows of a list that loads
//   ?rol=<id>|sin|si                  the sign in as that role, an unassigned member, or the default person
//   ?vinculo=ok|falta|falta-admin     whether the person's account is linked to Plane
//   `?proyectos= ?perfil= ?administradores= ?clientes= ?crm-cliente= ?vistas= ?buscador=`
//   `?anuncios= ?lote= ?equipo= ?incidencias= ?herramientas= ?noticias= ?plan= ?avisos= ?notificaciones=`
//   `?recepcion= ?planificador= ?departamento= ?aprobar= ?resultados= ?whatsapp= ?entrada=`
//                                     one source: ok, vacio, muchos, or a failure (401, 403, 503…)
import { spawnSync } from "node:child_process";
import { DEMO_SESSION_MS, demoOrigin, demoTransport, listenDemo, respond } from "../demo.mjs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { currentMonth, monthName, shiftMonth } from "../../public/planner-model.js";
import { packagedCatalogue } from "../../src/capabilities.mjs";
import { CSP } from "../../src/serve.mjs";
import { INSTALLATION } from "../../src/installation.mjs";
import { bff, toolManifest, publishTool, ANA, BEA, OWNER, GUEST } from "../../test-support/tools.mjs";
import { AGENTS, inventedAgents } from "./agents.mjs";
import { keepWritten } from "./kept.mjs";
import { accounts, directory, ids, makers, members, names as directoryNames, projects, PROJECTS } from "./directory.mjs";
import { writeFrame } from "../../src/frame-person.mjs";
import { workRoutes } from "../work-routes.mjs";
import { ADVERTS, FIGURES, workDemo } from "../work-demo.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { appOf, appPage, guestPlanePage, withOwnAddresses } from "./app-pages.mjs";
import { exampleAdmin } from "./tool-admin.mjs";
import { GIT_PAGES, exampleRepositories } from "./repositories.mjs";
import { withNews } from "./news-preview.mjs";
import { websDemo } from "./webs-data.mjs";
import { JOINED, adminRoutes, adminServices, agencyAdmin, anchorOf, membersOf } from "./admin-data.mjs";

// The team's tools (/m/<name>/), served by the real BFF with tools on: the page of the shell with the tool in its
// sandboxed frame, its CSP and the permission of who looks. ?herramientas=ok|ninguna|403: ok, the person may use
// them; 403, the panel does not let them; ninguna, there is none for them. The last two give the same answers, as in
// production: the BFF does not tell a tool the person may not use from one that is not there (404, and a menu with
// no tools). /m/ejemplo/ is the example tool of the repository (example/dist/, which is not in git: `pnpm start` builds
// it the first time); without that build it is the stand-in. /m/muestra/ is
// always the stand-in (test-support/frame-tool/): buttons, filters, a form, a table and the empty and failing states.
// It is a sample for the tests: `pnpm start` leaves it out, because in the gallery it would pass for a tool of the team.
let f;   // the real BFF of this process (startExample)
async function bundle(folder, at = "") {
  const files = {};
  for (const entry of await readdir(new URL(at, folder), { withFileTypes: true })) {
    if (entry.isDirectory()) Object.assign(files, await bundle(folder, `${at}${entry.name}/`));
    else files[at + entry.name] = await readFile(new URL(at + entry.name, folder));
  }
  return files;
}
// The tools of the team, published as the owner would. The webs are in webs-data.mjs.
async function publishExamples(samples) {
  const standIn = await bundle(new URL("../../test-support/frame-tool/", import.meta.url)), example = await bundle(new URL("../../example/dist/", import.meta.url)).catch(() => null);
  if (samples) await publishTool(f.toolsRoot, toolManifest("muestra", { titulo: "Muestra", capacidades: [], permisos: [] }), standIn);
  await publishTool(f.toolsRoot, example ? JSON.parse(await readFile(new URL("../../example/oiksys-modulo.json", import.meta.url), "utf8")) : toolManifest("ejemplo", { titulo: "Ejemplo", capacidades: [], permisos: [] }), example ?? standIn);
}
let mode = "ok", planMode = "ok", noticesMode = "ok", feedMode = "ok", inboxMode = "ok", resultsMode = "ok", plannerMode = "ok", deptMode = "ok", whatsappMode = "ok", entryMode = "propio";
let approveMode = "ok";
// The board of the Planificador (GET /api/sections/planner): the fixture of its tests, in the workspace of the
// synthetic person and with their projects. ?planificador=ok|vacio|403|404|grande|503.
// The fixture is one day of November 2026. Here its two lists are always the month in course and the one before
// (plannerMonth), and any address of a month is answered from those two, so that every view tells the same story.
const PLANNER = JSON.parse([["/ejemplo/", "/demo/"], ...PROJECTS.flatMap(({ id, identifier }, i) => [["00000000-0000-4000-8000-0000000000a" + (i + 1), id], [["PRUEBAH", "CARH", "BRISA"][i], identifier]])]
  .reduce((text, [from, to]) => text.replaceAll(from, to), await readFile(new URL("../../tests/fixtures/planificador/noviembre.json", import.meta.url), "utf8")));
const monthsBetween = (from, to) => (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 + Number(to.slice(5, 7)) - Number(from.slice(5, 7));
const lastDay = (month) => new Date(Date.parse(shiftMonth(month, 1) + "-01T00:00:00Z") - 86400_000).toISOString().slice(0, 10);
const campaignMonth = (month) => `${monthName(month)} ${month.slice(2, 4)}`;   // as the names of the pieces say it: «noviembre 26»
// The day it is where the plan is: toISOString() is UTC, and between 00:00 and 02:00 in Madrid it is still yesterday there.
const planDay = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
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
      { brand: "Surna", vehicle: "Habitaciones", channels: { total: cmp(180 * k, 150 * k), web: cmp(100 * k, 90 * k), teléfono: cmp(80 * k, 60 * k) }, meta: cmp(64 * k, 71 * k) },
      { brand: "Surna", vehicle: "Escapadas", channels: { total: cmp(98 * k, 104 * k) } },
      { brand: null, vehicle: null, channels: { total: cmp(40 * k, 0) } }] },
    models: { rows: [{ brand: "Surna", model: "Albor", vehicle: "Habitaciones", channels: { total: cmp(74 * k, 61 * k) } }, { brand: "Surna", model: null, vehicle: "Habitaciones", channels: { total: cmp(null, 12) } }] } });
  const tables = [segment("lead", 1), segment("opportunity", 0.25)];
  return [200, { report: { project_name: PROJECTS.find((project) => project.id === query.get("project_id"))?.name ?? "Proyecto", totals: tables, sources: [{ name: "CRM del cliente", provider: "Sintético", tables: [segment("lead", 0.5)] }] }, unavailable: [{ dimension: "comercial" }] }];
}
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
let teamMode = "ok";
async function teamResponse(path, cookie) {
  if (teamMode === "503") return [503, { error: { code: "module_unavailable" } }];
  if (path !== "/personas") return [404, { error: { code: "not_found" } }];
  if (teamMode === "plane") return [424, { error: { code: "plane_unavailable" } }];
  const known = await fetch(f.base + "/api/admin/people", { headers: { cookie } });
  if (!known.ok) return [known.status, { error: { code: "forbidden" } }];
  const ours = teamMode === "vacio" ? [] : (await known.json()).users ?? [];
  const people = ours.map((user, i) => ({ id: user.id, display_name: user.display_name, first_name: "", last_name: "", role: i === 0 ? "admin" : "member", active: i !== 1 }));
  if (ours.length) people.push({ id: JOINED, display_name: "Olga Prado", first_name: "", last_name: "", role: "member", active: true }, { id: "00000000-0000-4000-8000-0000000000aa", display_name: "", first_name: "Solo", last_name: "en Plane", role: "member", active: true },
    { id: "00000000-0000-4000-8000-0000000000ab", display_name: "Invitada de Plane", first_name: "", last_name: "", role: "guest", active: true });
  return [200, { schema_version: "oiksys-team.personas.v1", include_clients: false, plane: { people } }];
}
let batchMode = "si";
// The CRM results of a client as Anuncios reads them (GET /clients/<id>/crm, oiksys-ads.crm.v1). ?crm-cliente=ok|unlinked|no_window|not_in_crm|404|503:
// ok has two sources, one without sales yet; «Academia Trazal» is never in the CRM.
let crmClientMode = "ok";
// The days a read asks for, by the names the catalogue gives them (or custom, with from and to), the same number of days
// before them, and how much of thirty days they are: the invented figures grow with them, so that changing the period
// changes something. Null when the period is not one of the catalogue. How many days ago each one begins and ends:
const PERIODS = { today: [0, 0], yesterday: [1, 1], last_7_days: [7, 1], last_30_days: [30, 1], lifetime: [365, 0] };
function windowOf(query) {
  const iso = date => new Date(date).toISOString().slice(0, 10), DAY = 86400_000, now = new Date(), key = query?.get("period") ?? "last_30_days";
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let from, to;
  if (key === "custom") [from, to] = [query.get("from"), query.get("to")];
  else if (key === "month") [from, to] = [iso(today).slice(0, 8) + "01", iso(today)];
  else if (Object.hasOwn(PERIODS, key)) [from, to] = PERIODS[key].map(ago => iso(today - ago * DAY));
  const days = (Date.parse(to) - Date.parse(from)) / DAY + 1;
  if (!(days >= 1)) return null;
  const before = key === "lifetime" ? [null, null] : [iso(Date.parse(from) - days * DAY), iso(Date.parse(from) - DAY)];
  return { key, from, to, comparison_from: before[0], comparison_to: before[1], days, share: days / 30 };
}
const money = n => (n == null ? null : n.toFixed(2));   // a figure goes as text, as Anuncios gives it
// What the client at `index` spent and got in some days, and in the same number of days before.
function figuresAt(index, { share, comparison_from }) {
  const [spend, leads, prevSpend, prevLeads] = FIGURES[index].map((n, at) => (at % 2 ? Math.round(n * share) : n * share));
  const metrics = (spent, got) => ({ spend: money(spent), leads: got, cpl: money(got ? spent / got : null) });
  return { current: metrics(spend, leads), previous: comparison_from && metrics(prevSpend, prevLeads) };
}
const percent = (now, before) => (now == null || !Number(before) ? null : money((now - before) / before * 100));
function crmOfClient(id, index, query) {
  if (crmClientMode === "404" || crmClientMode === "503") return [Number(crmClientMode), { error: crmClientMode === "404" ? "not_found" : "unavailable" }];
  const status = (index < 0 || index >= 3) ? "not_in_crm" : crmClientMode;
  const when = windowOf(query), { from, to, share } = when, part = n => n == null ? null : Math.round(n * share);
  const amount = FIGURES[index] ? figuresAt(index, when).current.spend : null;
  const cost = (total, complete) => (!complete || total == null || amount == null ? { value: null, reason: "no_acreditado" } : total ? { value: money(amount / total), reason: null } : { value: null, reason: "sin_resultados" });
  const source = (provider, source_name, leads, appointments, sales, complete = true) => ({ source_id: `src-${provider}`, provider, source_name, timezone_name: "Europe/Madrid", complete,
    counts: { leads_total: part(leads), appointments_total: part(appointments), sales_total: part(sales) }, null_reasons: sales == null ? { sales_total: ["provisional"] } : {},
    cost: { lead: cost(part(leads), complete), appointment: cost(part(appointments), complete), sale: cost(part(sales), complete) } });
  return [200, { schema: "oiksys-ads.crm.v1", client_id: id, status, data_origin: "synthetic", from, to, spend: { currency: "EUR", amount, reason: amount == null ? "gasto_incompleto" : null },
    sources: status === "ok" ? [source("CRM Ejemplo", null, 214, 61, 9), source("CRM Web", "Formulario web", 88, 20, null, false)] : [] }];
}
// All names and IDs come from my-clients. The invented amounts refer only to the initial records.
function clientBlocks(clients) {
  const pieces = workDemo({ company: "agency", clients, ids });
  const board = (query, me, visible) => pieces.answer("GET", new URL("http://localhost/api/sections/studio?" + query), null, { me, visible })[1];
  // The pieces of Plane that whoever asks has, as src/my-pieces.mjs gives them (oiksys.bff-my-pieces.v1).
  function ownPieces({ user, visible }) {
    const linked = linkMode === "ok", mine = new Set(user.projects?.map(project => project.id));
    const { pending, to_review } = linked ? board("mine=1", user.id, visible.filter(client => mine.has(client.plane_project_id))) : { pending: [], to_review: [] };
    const work = ({ work_item: { id, name, href } }) => ({ id, identifier: id.toUpperCase(), name, plane_url: INSTALLATION.plane + href });
    return { schema_version: "oiksys.bff-my-pieces.v1", alcance: "estudio-piezas", vinculado: linked,
      pending: pending.map(row => ({ ...work(row), phase: row.phase, client_id: row.client?.id ?? null, due_date: row.due_date })),
      to_review: to_review.map(row => ({ ...work(row), what: row.what, since: row.since })), next_cursor: { pending: null, to_review: null } };
  }
  async function ads({ path, url, json, error, visible, entries, user }) {
    const route = path.slice("/api/anuncios/v1".length);
    const crm = route.endsWith("/crm");
    if (!entries.has(crm ? "crm" : "ads")) return error(403, "forbidden");
    const grant = await f.server.permisosStore.clients(user.id, crm ? "crm" : "anuncios", "leer");
    const own = visible.filter(client => grant.clientes.includes(client.id));
    if (mode === "403" || mode === "503") return error(Number(mode), mode === "403" ? "forbidden" : "unavailable");
    const indexOf = id => clients.findIndex(client => client.id === id);
    // The pieces of the client's project in Plane, for who is in that project (oiksys-ads.encargos.v1).
    const workItemsOf = (id, workItem) => {
      const project = own.find(client => client.id === id).plane_project_id;
      if (!user.projects?.some(one => one.id === project)) return error(404, "not_found");
      const { pending, to_review } = board("project_id=" + project, user.id, own);
      const results = [...pending, ...to_review].map(({ work_item: { id: key, name } }) => ({ id: key, name, sequence_id: Number(key.slice(1)) }));
      if (!workItem) return json(200, { schema_version: "oiksys-ads.encargos.v1", client_id: id, results });
      const found = results.find(one => one.id === workItem);
      return found ? json(200, { schema_version: "oiksys-ads.encargo.v1", client_id: id, work_item: { ...found, state: null }, ads: [], has_more: false }) : error(404, "not_found");
    };
    const when = windowOf(url.searchParams);
    if (!when) return error(400, "invalid_filter");
    const totals = (id, i = indexOf(id)) => {
      const account = (n) => `cuenta-${i + 1}-${n}`, { key, from, to, comparison_from, comparison_to, days } = when;
      const period = (n) => ({ account_id: account(n), key, from, to, comparison_from, comparison_to, timezone: "Europe/Madrid" });
      const answer = (groups) => ({ schema: "oiksys-ads.totals.v1", client_id: id, periods: groups.length || FIGURES[i] ? Array.from({ length: Math.max(1, groups.length) }, (_, n) => period(n + 1)) : [], groups });
      if (mode === "vacio" || !FIGURES[i]) return answer([]);
      const group = (n, currency, { current, previous }, missing = 0) => ({ currency, definition_id: "leads", data_origin: "synthetic", account_ids: [account(n)], period: { from, to }, current, previous,
        change: Object.fromEntries(["spend", "leads", "cpl"].map(name => [name + "_percent", percent(current[name], previous?.[name])])),
        coverage: { requested_days: days, days_with_rows: Math.max(0, days - missing), failed_days: 0 } });
      const figures = figuresAt(i, when);
      if (i !== 0 || mode !== "moneda") return answer([group(1, mode === "moneda" && i === 2 ? "USD" : "EUR", figures)]);
      // With ?anuncios=moneda the first client lacks a day, and has an account in dollars that lacks five. Without it, no page doubts a figure that the others give for good.
      return answer([group(1, "EUR", figures, 1), group(2, "USD", { current: { spend: "120.00", leads: 4, cpl: "30.00" }, previous: { spend: "96.00", leads: 3, cpl: "32.00" } }, 5)]);
    };
    if (route === "/clients") return json(200, { clients: mode === "vacio" ? [] : own.map(({ id, name }) => ({ id, name, wall_enabled: true })) });
    if (route === "/clients/totals") {
      if (batchMode === "no") return error(405, "method_not_allowed");
      return json(200, { schema: "oiksys-ads.clients-totals.v1", clients: own.map(({ id }) => ({
        client_id: id, ...(mode === "parcial" && indexOf(id) === 1 ? { error: { code: "unavailable" } } : { totals: totals(id) }) })) });
    }
    const [, id, workItem] = /^\/clients\/([^/]+)\/(?:totals|crm|ads|encargos(?:\/([^/]+))?)$/.exec(route) ?? [];
    if (!own.some(client => client.id === id)) return error(404, "not_found");
    if (route.includes("/encargos")) return workItemsOf(id, workItem);
    const index = indexOf(id);
    if (crm) return json(...crmOfClient(id, index, url.searchParams));
    if (mode === "parcial" && index === 1) return error(503, "unavailable");
    if (route.endsWith("/ads")) return json(200, advertsOf(id, index, url.searchParams));
    return json(200, totals(id));
  }
  return {
    handles: path => path.startsWith("/api/anuncios/v1/") || ["/api/bff/v1/my-pieces", "/api/sections/planner", "/api/sections/results"].includes(path),
    answer(context) {
      const { path, url, json, error, visible, entries, req } = context;
      if (req.method !== "GET") return error(405, "method_not_allowed");
      if (path.startsWith("/api/anuncios/")) return ads(context);
      if (path.endsWith("my-pieces")) return json(200, ownPieces(context));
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

// Only the projects of the clients this person has, with the client and the name the directory gives them.
function projectPlan(value, visible) {
  const clientOf = id => visible.find(client => client.plane_project_id === id);
  const rows = list => list.filter(row => clientOf(row.project_id)).map(row => {
    const { id, name } = clientOf(row.project_id);
    return { ...row, client: { id, name } };
  });
  return { ...value, current: rows(value.current), previous: rows(value.previous),
    projects: value.projects.filter(({ project }) => clientOf(project.id)).map(item => ({ ...item, project: { ...item.project, name: clientOf(item.project.id).name } })) };
}

let myClientsMode = "ok", linkMode = "ok", searchMode = "ok", profileMode = "ok", adminsMode = "bff";
let projectsMode = "si", slowMs = 0;
const ADMINS = { ok: ["Olga Ejemplo", "Luis Pardo", "León Gil"], uno: ["Olga Ejemplo"], muchos: ["Ana Ruiz", "Luis Pardo", "Marta Gil", "Olga Sanz", "Pablo Vera"], vacio: [] };

// Incidencias (/api/issues/*, the module `issues`, which is not here): the person signed in, with two incidences
// shared, or who administers, as the module answers. ?incidencias=ok|vacio|admin|403|503|401|falla.
let issuesMode = "ok", issueNumber = 40;
// What each request made, by who sent it and its id. With «falla» GitHub does not confirm it, and nobody knows.
const issueRequests = new Map();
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
    return [200, { ...found, updatedAt: new Date(Date.now() - 3 * 3_600_000).toISOString(), body: found.body + "\n\n---\nCreada desde OikSys por Luis Pardo · 00000000-0000-4000-8000-0000000000ac." }];
  }
  if (path === "create") {
    const key = `${person.id} ${data.requestId}`, text = JSON.stringify([data.repo, data.title.trim(), data.body]), before = issueRequests.get(key);
    if (before && before.text !== text) return [409, { error: "Ese identificador pertenece a otra solicitud." }];
    if (before) return before.number ? [200, { repo: data.repo, number: before.number }] : [409, { error: "Envío pendiente o incierto. Consulta al administrador antes de repetirlo." }];
    const number = issuesMode === "falla" ? null : ++issueNumber;
    issueRequests.set(key, { text, number });
    return number ? [201, { repo: data.repo, number }] : [502, { error: "No se pudo confirmar la creación. Consulta al administrador antes de repetirla." }];
  }
  if (path === "admin") return [200, { users: issueUsers, repositories: ISSUE_REPOS, pending: [{ email: "antigua@example.com", motivo: "sin-entrada-plane", active: true, createRepos: [ISSUE_REPOS[0]], grants: [] }],
    requests: [], activity: [{ at: new Date(Date.now() - 3_600_000).toISOString(), action: "issue.created", actor: "p-luis", repo: ISSUE_REPOS[0], number: 31 }, { at: new Date(Date.now() - 86_400_000).toISOString(), action: "issue.grant", actor: "p-ana", target: "p-ana", repo: ISSUE_REPOS[0], number: 12 }] }];
  const user = issueUsers.find((one) => one.id === data?.id);
  if (path !== "admin/pending" && user && user.revision !== data.revision) return [409, { error: "Los permisos han cambiado. Recarga el panel." }];
  if (path === "admin/grant" && user) { user.grants = user.grants.filter((g) => g.repo !== data.repo || g.number !== data.number).concat(data.allow ? [{ repo: data.repo, number: data.number }] : []); user.revision++; return [200, { ok: true }]; }
  if (path === "admin/user") { if (user) Object.assign(user, { active: data.active, createRepos: data.createRepos, revision: user.revision + 1 }); else issueUsers.push({ id: data.id, label: data.label, active: false, createRepos: [], grants: [], revision: 1 }); return [200, { ok: true }]; }
  if (path === "admin/pending") return [200, { ok: true }];
  return [404, { error: "No existe." }];
}

let newsMode = "vacio", viewsMode = "no", publishedMode = "ok";
// What the server was started with (startExample).
const options = { signIn: false, person: ANA, roles: { ...accounts, nora: makers.nora.id } };
const PEOPLE = { ana: ANA, dueno: OWNER, invitado: GUEST };

let transport, work, webs, admin, kept = null, beside = null;
// Where what is kept from one start to the next is read and written.
const KEPT = /^\/api\/(admin\/client-registry|bff\/v1\/(clients|requests))(\/|$)/;
function configure(page) {
  if (searchMode === "no") page.search = false;
  const { data } = page;
  if (linkMode !== "ok") {
    data.notes.push("connect_plane");
    data.sources = data.sources.filter(source => !["tasks", "pieces", "signals", "notifications"].includes(source));
    data.blocks = data.blocks.filter(block => !["studio", "plan"].includes(block.id));
  }
  if (linkMode !== "ok" || approveMode === "sin" || projectsMode === "503") {
    data.can = data.can.filter(action => action !== "approve");
    data.sources = data.sources.filter(source => source !== "pieces");
  }
  return page;
}

const writePage = (html, page) => writeFrame(html, configure(page));
const sourceMode = path => ({
  "/api/sections/plan": planMode, "/api/sections/studio": deptMode, "/api/sections/paid": deptMode,
  "/api/sections/notifications": feedMode, "/api/sections/notices": noticesMode, "/api/reception/v1/summary": inboxMode, "/api/sections/studio/format-approvals": approveMode,
})[path];
// What this file answers by itself is refused as the real one refuses it: without a session, to a guest, and the
// module Equipo to whoever does not administer. The rest is refused by the portal and by work-routes.mjs.
const OWN = ["/api/equipo/v1/", "/api/issues/", "/api/whatsapp-binding"];
async function viewer(req) {
  const answer = await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } });
  return answer.ok ? (await answer.json()).user : null;
}
const refusal = (user, path) => (!user ? 401 : user.is_guest || (path.startsWith("/api/equipo/") && !user.can_manage_roles) ? 403 : 0);

const self = (req, path) => fetch(`http://127.0.0.1:${req.socket.localPort}${path}`, { headers: { cookie: req.headers.cookie ?? "", accept: "application/json" } });
/** What a link to an application opens, as the lists of this person name it now: nobody else is told. */
async function nameOf(req, address) {
  const find = (value) => {
    if (!value || typeof value !== "object") return "";
    if (value.href === address) { const name = value.name ?? value.title; if (typeof name === "string") return name; }
    for (const inner of Object.values(value)) { const name = find(inner); if (name) return name; }
    return "";
  };
  if (!/\/(?:issues|browse)\/./.test(address)) return "";
  const month = currentMonth(), lists = ["plan", "studio", "paid", "notifications", ...[-1, 1].map((by) => "planner?month=" + shiftMonth(month, by))].map((id) => self(req, "/api/sections/" + id).then((answer) => (answer.ok ? answer.json() : null), () => null));
  for (const list of lists) { const name = find(await list); if (name) return name; }
  return "";
}

async function answer(req, res) {
  const url = new URL(req.url, "http://localhost");
  let user = null;
  if (OWN.some((prefix) => url.pathname.startsWith(prefix))) {
    user = await viewer(req);
    const refused = refusal(user, url.pathname);
    if (refused) return res.writeHead(refused, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify({ error: refused === 401 ? "authentication_required" : "forbidden" }));
  }
  if (url.searchParams.has("datos")) {
    const all = { vacio: "vacio", muchos: "muchos" }[url.searchParams.get("datos")] ?? "ok";
    mode = planMode = noticesMode = feedMode = inboxMode = plannerMode = deptMode = myClientsMode = adminsMode = teamMode = all;
    if (all === "ok") adminsMode = "bff";   // who administers is known here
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
  if (url.searchParams.has("equipo")) teamMode = url.searchParams.get("equipo");
  if (url.searchParams.has("plan")) planMode = url.searchParams.get("plan");
  // The notices of the departments (nexo-avisos.v1). ?avisos=ok|vacio|503.
  if (url.searchParams.has("avisos")) noticesMode = url.searchParams.get("avisos");
  // The person's account without its Plane link (oiksys-frame.v1, «What the server says»): every read of Plane says so.
  if (linkMode !== "ok" && req.method === "GET" && url.pathname.startsWith("/api/sections/"))
    return res.writeHead(409, { "content-type": "application/json", "cache-control": "private, no-store" })
      .end(JSON.stringify({ error: { code: "plane_link_required", ...(linkMode === "falta" ? { connect: "/auth/plane/connect" } : {}) } }));
  // Without a mode, the counts are those of the work of the example (../work-demo.mjs).
  if (url.pathname === "/api/sections/notices" && noticesMode !== "ok") {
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
        : [{ id: "i1", channel: "whatsapp", received_at: ago(5), last_message_at: ago(2), title: "Conversación de WhatsApp", summary: "¿Quedan plazas para la escapada Salina? [TELÉFONO]", sender: "Perfil · •••123", forwarded: true, project: { name: "Recepción" }, unassigned: true, href: "/demo/projects/p/intake/?inboxIssueId=i1" },
          { id: "i2", channel: "email", received_at: ago(30), title: "Cambio en el vídeo de Elena", summary: "Nos gustaría cambiar la música del cierre.", sender: "cliente@ejemplo.invalid", project: { name: "Óptica Nortelia" }, unassigned: false, href: "/demo/projects/p/intake/?inboxIssueId=i2" }] };
    if (inboxMode === "muchos" && body.items?.length) {
      body.items = Array.from({ length: 50 }, (_, i) =>   // what Plane returns at most: ten notifications, fifty conversations a page
        ({ ...body.items[i % body.items.length], id: `m${i}` }));
      body.total = 58;
    }
    return res.writeHead(failed || 200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // The person's WhatsApp binding (Mi perfil → «Tu agente»): the portal's own, or ?whatsapp=verified|opted_in|none|503|falla: `falla`
  // shows a verified number whose write fails. A write that works moves the state, as the BFF would.
  if (url.searchParams.has("whatsapp")) whatsappMode = url.searchParams.get("whatsapp");
  if (url.pathname === "/api/whatsapp-binding" && whatsappMode !== "ok") {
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
  if (await webs.answer(req, res, url)) return;
  if (await transport.enter(req, res, url, options, PEOPLE)) return;
  if (await admin(req, res, url)) return;
  if (await work(req, res, url)) return;
  // A page as a module would serve it: its own content, and the frame put around it by mount.js. Without a session, the gateway
  // takes whoever asks for it to the sign-in.
  if (url.pathname === "/__modulo/" && !(await self(req, "/auth/session")).ok) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: url.pathname }), "cache-control": "no-store" }).end();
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
  // Plane and the modules that are not in this repository: a page of the frame that says so (app-pages.mjs).
  const app = appOf(url.pathname);
  if (app) {
    const said = await self(req, "/auth/session"), session = said.ok ? await said.json() : null, page = session && await f.server.pageFor(session);
    const send = html => res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": CSP }).end(html);
    if (!session) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: url.pathname }), "cache-control": "no-store" }).end();
    if (page) {
      const summary = app === "reception" ? await self(req, "/api/reception/v1/summary") : null, waiting = summary?.ok ? (await summary.json()).items : [];
      return send(withOwnAddresses(writePage(appPage(app, await nameOf(req, url.pathname + url.search), waiting, f.server.noun), page), demoOrigin(req)));
    }
    // Whoever is not of the team has no menu to write: their project in Plane while it is shared, or their own page.
    if (app === "plane") return send(guestPlanePage(session.user.projects?.find(({ id }) => url.pathname.split("/")[3] === id)?.name));
    return res.writeHead(302, { location: "/next/", "cache-control": "no-store" }).end();
  }
  if (url.pathname.startsWith(GIT_PAGES + "/") && beside) return beside.page(req, res, url);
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
  const { upstream, headers } = await transport.forward(req, f.base);
  // What goes to GitHub says where to come back: this address, as the browser wrote it.
  if (url.pathname === "/api/admin/handed-in/connection/begin" && upstream.ok) return res.writeHead(200, headers).end((await upstream.text()).replaceAll(INSTALLATION.origin, demoOrigin(req)));
  // What the next start would not have is not told to anybody: neither that it is done, nor by reading it again.
  if (kept && KEPT.test(url.pathname)) await kept.save();
  if (await webs.after(req, res, url, upstream, headers)) return;
  // This address, as the browser wrote it: the proxy in front, if there is one, says whether it came by https.
  const mine = text => withOwnAddresses(webs.page(text, demoOrigin(req)), demoOrigin(req));
  if (url.pathname === "/next/guias/" && upstream.status === 200) return res.writeHead(200, headers).end(mine(await withNews(await upstream.text(), newsMode)));
  if (url.pathname === "/api/bff/v1/my-clients" && upstream.ok && (linkMode !== "ok" || ["uno", "vacio", "sin-plane"].includes(myClientsMode))) {
    const value = await upstream.json();
    // As the portal does with an account that has no link (src/my-clients.mjs).
    if (linkMode !== "ok" || myClientsMode === "sin-plane") {
      value.plane_membership_known = false;
      for (const client of value.clients) client.plane_project_id = null;
    }
    if (["uno", "vacio"].includes(myClientsMode)) value.clients = value.clients.slice(0, myClientsMode === "uno" ? 1 : 0);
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
 * @param {{ port?: number, host?: string, dist?: string, signIn?: boolean, person?: string, news?: string, views?: string, key?: Buffer, dataDir?: string | null, samples?: boolean }} [o]
 *   dist: a portal already built; without it, one is built with a synthetic recording for every guide video.
 *   repositoriesPort: where the stand-in for GitHub listens, for the tools that the kit hands in. Without it, there is none.
 *   github: a private folder, to connect an organisation of the real GitHub instead of that stand-in. Its key is kept there.
 *   gitPages: where the browser finds the pages of the stand-in, if not on this same address
 *   dataDir: a folder where the clients and what is written of them are kept from one start to the next.
 */
export async function startExample({ port = 4393, host = "127.0.0.1", dist = null, signIn = false, person = ANA, news = "vacio", views = "si", names, adminDir, dataDir = null, samples = true, repositoriesPort = null, github = null, gitPages } = {}) {
  const examples = new Set();
  const closers = [], t = { after: (fn) => closers.push(fn) };
  const personProjects = id => projectsMode !== "ninguno" && linkMode === "ok" ? projects(id) : [];
  beside = repositoriesPort === null ? null : await exampleRepositories(repositoriesPort, () => f, { github, pages: gitPages });
  if (beside) closers.push(beside.close);
  const { wire, fill } = inventedAgents();
  f = await bff(t, { wire, collector: beside?.collector, buildPages: !dist, dist, search: true, views: () => viewsMode === "si",
    members, names: { ...directoryNames, [GUEST]: "Cliente invitado", ...names }, approvals: true, clientsPanel: "1",
    permission: (person, _name, id, tx) => publishedMode === "ok" && (examples.has(id)
      || f.server.permisosStore.mayUseTool(person, id, tx)),
    projects: personProjects,
    renderFrame: writePage, services: { ...adminServices, agents: AGENTS },
    catalogue: packagedCatalogue });
  await membersOf(f.server.db, ids);
  Object.assign(options, { signIn, person });
  [newsMode, viewsMode, publishedMode] = [news, views, "ok"];
  await publishExamples(samples);
  for (const { id } of await f.server.db.query("SELECT id FROM tool_registry WHERE state='active'")) examples.add(id);
  await beside?.start();
  if (adminDir) closers.unshift(await exampleAdmin(adminDir, f));
  transport = demoTransport("oiksys-example", async person => f.signIn(person, { ttl: DEMO_SESSION_MS, anchor: await anchorOf(f.server.db, person) }));
  admin = adminRoutes({ transport, base: f.base, down: () => teamMode === "503" });
  const clients = await directory(f.server);
  kept = dataDir ? await keepWritten(f.server.db, dataDir) : null;
  webs = await websDemo({ server: f.server, base: f.base, ids, projects: PROJECTS, owner: OWNER });
  await agencyAdmin(f.server, ids);
  await fill(f.server.db, clients);
  // With the address that their sign-in brings, by which what is returned to whoever made a tool reaches them.
  for (const { id, email } of Object.values(makers)) await f.server.db.run("UPDATE oiksys_identities SET email=$2, email_verified_at=$3 WHERE user_id=$1", [id, email, Date.now()]);
  work = workRoutes({ company: "agency", server: f.server, base: f.base, transport, clients, ids,
    configure, mode: sourceMode, extra: clientBlocks(clients) });
  return { ...await listenDemo(answer, port, host, closers), repositories: beside?.address ?? null };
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
  const example = await startExample({ port, host, dist, adminDir: process.env.OIKSYS_EXAMPLE_ADMIN_DIR, dataDir: process.env.OIKSYS_EXAMPLE_DATA_DIR || null, signIn: true, person: OWNER, views: "si", samples: false,
    repositoriesPort: Number(process.env.OIKSYS_EXAMPLE_REPOSITORIES_PORT ?? 4390), github: process.env.OIKSYS_EXAMPLE_GITHUB_DIR || null,
    names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo", [BEA]: "Bea Ejemplo", [GUEST]: "Cliente invitado" } });
  console.log(`OikSys is ready: ${example.address}/  (example company, invented data; stop with Ctrl+C)`);
  const stop = async () => { await example.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
