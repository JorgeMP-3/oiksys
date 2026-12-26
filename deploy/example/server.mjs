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
//   `?proyectos= ?perfil= ?administradores= ?clientes= ?crm-cliente= ?vistas= ?buscador=`
//   `?anuncios= ?lote= ?equipo= ?incidencias= ?herramientas= ?noticias= ?plan= ?avisos= ?notificaciones=`
//   `?recepcion= ?planificador= ?departamento= ?aprobar= ?resultados= ?whatsapp= ?entrada=`
//                                     one source: ok, vacio, muchos, or a failure (401, 403, 503…)
import { spawnSync } from "node:child_process";
import { get } from "node:http";
import { DEMO_SESSION_MS, demoOrigin, demoTransport, listenDemo, respond } from "../demo.mjs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { packagedCatalogue } from "../../src/capabilities.mjs";
import { CSP } from "../../src/serve.mjs";
import { bff, toolManifest, publishTool, ANA, BEA, OWNER, GUEST } from "../../test-support/tools.mjs";
import { accounts, directory, ids, members, names as directoryNames, projects, PROJECTS, selectVolume } from "./directory.mjs";
import { workRoutes } from "../work-routes.mjs";
import { MATRIX } from "../../src/installation-roles.mjs";
import { appOf, appPage, guestPlanePage, withOwnAddresses } from "./app-pages.mjs";
import { exampleAdmin } from "./tool-admin.mjs";
import { companyDemo, companyFrame, laterPage } from "./company-data.mjs";
import { SITE } from "../../src/installation.mjs";
import { withNews } from "./news-preview.mjs";
import { adminRoutes, adminServices, agencyAdmin, anchorOf, JOINED } from "./admin-data.mjs";
import { answerHelp, helpDesk } from "./help-data.mjs";
import { problemsRoute } from "../problems-demo.mjs";
import { adsOf, advertsOf, crmOf, FIGURES, paidOf, reportOf, windowOf } from "./results-data.mjs";
import { currentMonth, shiftMonth } from "../../public/planner-model.js";
import { previousPeriod } from "../../public/results-model.js";
import { planAnswer } from "./plan-data.mjs";
import { websDemo } from "./webs-data.mjs";
import { keyDesk } from "./profile-data.mjs";
import { createPersonalTokens } from "../../src/personal-tokens.mjs";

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
// The tools of the team, published as the owner would. The webs are in webs-data.mjs.
async function publishExamples(samples) {
  const standIn = await bundle(new URL("../../test-support/frame-tool/", import.meta.url)), example = await bundle(new URL("../../example/dist/", import.meta.url)).catch(() => null);
  if (samples) await publishTool(f.toolsRoot, toolManifest("muestra", { titulo: "Muestra", capacidades: [], permisos: [] }), standIn);
  await publishTool(f.toolsRoot, example ? JSON.parse(await readFile(new URL("../../example/oiksys-modulo.json", import.meta.url), "utf8")) : toolManifest("ejemplo", { titulo: "Ejemplo", capacidades: [], permisos: [] }), example ?? standIn);
}
let started;
let mode = "ok", planMode = "ok", noticesMode = "ok", feedMode = "ok", inboxMode = "ok", resultsMode = "ok", plannerMode = "ok", deptMode = "ok", whatsappMode = "ok", entryMode = "propio";
let approveMode = "ok";
// The projects of the synthetic person and a report (GET /api/sections/results). ?resultados=ok|vacio|403|grande|503.
function results(query) {
  if (resultsMode === "403") return [403, { error: { code: "forbidden" } }];
  if (resultsMode === "503") return [503, { error: { code: "request_failed" } }];
  if (resultsMode === "grande" || (resultsMode === "semanal" && query.get("granularity") !== "week")) return [409, { error: { code: "read_limit" } }];
  if (resultsMode === "vacio") return [200, { report: null }];
  const index = PROJECTS.findIndex((project) => project.id === query.get("project_id"));
  return [200, reportOf(index, PROJECTS[index]?.name, query)];
}
// The adverts of a client as Anuncios gives them by attention (oiksys-ads.ads.v1), with what Jev says of each: only the
// ones being shown, and of them it names the ones that ask for a look (ADVERTS in results-data.mjs).
const CLASSES = { bien: "good", vigilar: "warn", mal: "bad", sin_datos: "insufficient" };
function attentionOf(id, index, query) {
  const { from, to } = windowOf(query), shown = mode === "vacio" ? [] : advertsOf(index, from, to).filter((one) => !one.stopped).map((one) => ({ ...one, class: CLASSES[one.verdict] }));
  const by_verdict = Object.fromEntries([...Object.values(CLASSES), "unknown"].map((name) => [name, shown.filter((one) => one.class === name).length]));
  return { schema: "oiksys-ads.ads.v1", client_id: id, periods: [{ from, to }], count: shown.length, next_cursor: null, kpis: { ads: shown.length, by_verdict },
    results: ["bad", "warn"].flatMap((name) => shown.filter((one) => one.class === name)).map((one, i) => ({ id: `ad-${i + 1}`, name: one.name, verdict: { class: one.class, source: "jev", uncertain: Boolean(one.doubt) },
      metrics: [{ currency: "EUR", definition_id: "leads", data_origin: "synthetic", current: { spend: one.spend, cpl: one.cpl } }] })) };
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
// ok has two sources, one without sales yet, with the same leads as Resultados; Academia Trazal is never in the CRM.
let crmClientMode = "ok";
function crmOfClient(id, index, query) {
  if (crmClientMode === "404" || crmClientMode === "503") return [Number(crmClientMode), { error: crmClientMode === "404" ? "not_found" : "unavailable" }];
  const status = (index < 0 || index >= 3) ? "not_in_crm" : crmClientMode;
  const { from, to } = windowOf(query), known = status === "ok";
  return [200, { schema: "oiksys-ads.crm.v1", client_id: id, status, from, to, spend: { currency: "EUR", amount: FIGURES[index] ? adsOf(index, FIGURES[index], from, to).spend.toFixed(2) : null, reason: null },
    sources: known ? crmOf(index, from, to).map(({ leads, appointments, sales, ...source }) => ({ ...source, timezone_name: "Europe/Madrid",
      counts: { leads_total: leads, appointments_total: appointments, sales_total: sales }, null_reasons: sales == null ? { sales_total: ["provisional"] } : {} })) : [] }];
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
      const { from, to, share } = windowOf(url.searchParams), { compare_from, compare_to } = previousPeriod(from, to) ?? { compare_from: from, compare_to: to };
      const { spend, leads } = adsOf(i, FIGURES[i], from, to), { spend: prevSpend, leads: prevLeads } = adsOf(i, FIGURES[i], compare_from, compare_to);
      const of = Math.round(share * 30), short = (missing) => ({ coverage: { requested_days: of, days_with_rows: Math.max(0, of - missing), failed_days: 0 } });
      const group = { currency: mode === "moneda" && i === 2 ? "USD" : "EUR", definition_id: "leads",
        data_origin: "synthetic", period: { from, to }, current: { spend, leads }, previous: { spend: prevSpend, leads: prevLeads },
        change: { leads_percent: prevLeads ? (leads - prevLeads) / prevLeads * 100 : null } };
      if (i !== 0 || mode !== "moneda") return { groups: [group] };
      // With ?anuncios=moneda the first client lacks a day, and has an account in dollars that lacks five. Without it, no page doubts a figure that the others give for good.
      return { groups: [{ ...group, ...short(1) }, { ...group, currency: "USD", current: { spend: "120.00", leads: 4 }, previous: { spend: "96.00", leads: 3 }, change: { leads_percent: 100 / 3 }, ...short(5) }] };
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
    if (route.endsWith("/ads")) return json(200, attentionOf(id, index, url.searchParams));
    return json(200, totals(index));
  }
  return {
    handles: path => path.startsWith("/api/anuncios/v1/") || ["/api/sections/planner", "/api/sections/results"].includes(path),
    // Work owns the approvals, including their undo window. Add figures to the same authorised feed.
    paid: (visible, query) => paidOf(visible.map(client => ({ ...client, index: clients.findIndex(({ id }) => id === client.id) })), FIGURES, query),
    answer(context) {
      const { path, url, json, error, visible, entries, req } = context;
      if (req.method !== "GET") return error(405, "method_not_allowed");
      if (path.startsWith("/api/anuncios/")) return ads(context);
      const plan = path.endsWith("planner");
      if (!entries.has(plan ? "plan" : "results")) return error(403, "forbidden");
      const project = url.searchParams.get("project_id");
      if (project && !visible.some(client => client.plane_project_id === project)) return error(404, "not_found");
      if (!plan) return json(...results(url.searchParams));
      return json(...planAnswer({ query: url.searchParams, mode: plannerMode, projects: PROJECTS, visible, names: directoryNames, ids,
        spent: (index, from, to) => adsOf(index, FIGURES[index], from, to) }));
    },
  };
}

let myClientsMode = "ok", linkMode = "ok", searchMode = "ok", profileMode = "ok", adminsMode = "ok";
let projectsMode = "si", slowMs = 0;
const ADMINS = { ok: ["Olga Ejemplo", "Luis Pardo", "León Gil"], uno: ["Olga Ejemplo"], muchos: ["Ana Ruiz", "Luis Pardo", "Marta Gil", "Olga Sanz", "Pablo Vera"], vacio: [] };

// Incidencias (/api/issues/*, the module `issues`, which is not here): help-data.mjs. ?incidencias=ok|vacio|admin|403|503|401|falla.
let issuesMode = "ok";
const answerKeys = keyDesk(() => createPersonalTokens(f.server.db));
const issues = helpDesk(Object.fromEntries(["ana", "luis", "marta"].map((key) => [key, { id: ids[key], name: directoryNames[ids[key]] }])));

let newsMode = "vacio", viewsMode = "no", publishedMode = "ok", keysMode = "ok";
// What the server was started with (startExample).
const options = { signIn: false, person: ANA, roles: accounts };
const PEOPLE = { ana: ANA, dueno: OWNER, invitado: GUEST };

// The two SDK fixtures have direct URLs for demonstrations. They are not work the agency does: no page names them.
const FIXTURES = ["muestra", "ejemplo"];
function withoutFixtures(path, body) {
  if (path === "/api/bff/v1/buscar") {
    for (const source of body.fuentes ?? []) if (source.fuente === "herramientas") source.resultados = source.resultados?.filter(({ url }) => !FIXTURES.some(name => url === `/m/${name}/`));
    return body;
  }
  const hidden = new Set(body.herramientas?.filter(({ nombre }) => FIXTURES.includes(nombre)).map(({ id }) => id));
  const kept = (grants) => Object.fromEntries(Object.entries(grants ?? {}).map(([who, tools]) => [who, Object.fromEntries(Object.entries(tools).filter(([id]) => !hidden.has(id)))]).filter(([, tools]) => Object.keys(tools).length));
  return hidden.size ? { ...body, herramientas: body.herramientas.filter(({ id }) => !hidden.has(id)), herramientas_no_publicadas: body.herramientas_no_publicadas.filter((id) => !hidden.has(id)),
    herramientas_roles: kept(body.herramientas_roles), herramientas_personas: kept(body.herramientas_personas) } : body;
}

// What the team has told OikSys itself. Incidencias, which the agency has as well, has what was told before.
const TOLD = [
  { who: ids.ana, hours: 2, title: "No encuentro cómo cambiar la fecha de una pieza", text: "La abro y la fecha sale, pero no la puedo tocar.", page: "Piezas", device: "Chrome 141 en Windows, 1440 × 900" },
  { who: ids.marta, hours: 28, title: "El informe del mes sale sin el nombre del cliente", text: "Al imprimirlo.", page: "Resultados", device: "Safari 26 en Mac, 1440 × 813", answers: [{ who: OWNER, hours: 26, text: "¿Te pasa con todos o solo con uno?" }] },
  { who: ids.ana, hours: 75, title: "Un botón que junte los avisos de la semana", kind: "tool", text: "Los lunes los copio a mano en un documento.", page: "Inicio", device: "Chrome 141 en Windows, 1440 × 900", answers: [{ who: OWNER, hours: 73, text: "Está en Inicio: «Más tarde» los deja para el lunes, todos juntos.", did: "solved" }] },
];
let transport, work, admin, webs, problems;
function configure(page) {
  if (searchMode === "no") page.search = false;
  const { data } = page;
  const offered = (item) => !FIXTURES.some(name => item.id === "tool:" + name);
  for (const group of data.catalogue) group.items = group.items.filter(offered);
  data.catalogue = data.catalogue.filter(group => group.items.length);
  page.menu = page.menu.filter(offered);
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

const sourceMode = path => ({
  "/api/sections/plan": planMode, "/api/sections/studio": deptMode, "/api/sections/paid": deptMode,
  "/api/sections/notifications": feedMode, "/api/reception/v1/summary": inboxMode, "/api/sections/studio/format-approvals": approveMode,
})[path];

// This same server, asked as the person who asks.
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
  if (url.searchParams.has("datos")) {
    const all = { vacio: "vacio", muchos: "muchos" }[url.searchParams.get("datos")] ?? "ok";
    await selectVolume(all === "muchos");
    mode = planMode = noticesMode = feedMode = inboxMode = plannerMode = deptMode = myClientsMode = adminsMode = teamMode = all;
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
  if (url.pathname === "/api/sections/notices") {
    const body = noticesMode === "503" ? { error: "request_failed" } : { schema_version: "nexo-avisos.v1", workspace_slug: "demo",
      ...(noticesMode === "vacio" ? {} : noticesMode === "muchos" ? { inbox: { count: 58, more: true }, to_review: { count: 124, more: true }, alerts: { count: 99, more: true }, offer_alerts: { count: 37, more: true }, ready_to_publish: { count: 215, more: true } } : { inbox: { count: 2, more: false }, to_review: { count: 4, more: false }, alerts: { count: 3, more: true }, offer_alerts: { count: 1, more: false }, ready_to_publish: { count: 5, more: false } }) };
    return res.writeHead(noticesMode === "503" ? 503 : 200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  // The two feeds of Inicio, which work-routes.mjs answers. ?notificaciones=ok|vacio|403|503 and ?recepcion=ok|vacio|403|503.
  if (url.searchParams.has("notificaciones")) feedMode = url.searchParams.get("notificaciones");
  if (url.searchParams.has("recepcion")) inboxMode = url.searchParams.get("recepcion");
  // The person's WhatsApp binding (Mi perfil → Mi agente): the portal's own, or ?whatsapp=verified|opted_in|none|503|falla: `falla`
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
  if (await admin(req, res, url) || await problems(req, res, url)) return;
  if (await work(req, res, url)) return url.pathname === "/demo/restart" && res.statusCode === 200 ? webs.restart() : undefined;
  // The page of a module is behind the sign-in, as the proxy serves it.
  if (/^\/__modulo(-v1)?\/$/.test(url.pathname) && !(await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } })).ok)
    return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: url.pathname }), "cache-control": "no-store" }).end();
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
  // Plane and the modules that are not in this repository: a page of the frame that says so (app-pages.mjs).
  const app = appOf(url.pathname);
  if (app) {
    const said = await self(req, "/auth/session"), session = said.ok ? await said.json() : null, page = session && await f.server.pageFor(session);
    const send = (html) => res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store", "content-security-policy": CSP }).end(html);
    if (!session) return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: url.pathname }), "cache-control": "no-store" }).end();
    if (page) return send(laterPage(appPage(app, await nameOf(req, url.pathname + url.search)), page));
    // Whoever is not of the team has no menu to write: their project in Plane while it is shared, or their own page.
    if (app === "plane") return send(await guestPlanePage(session.user.projects?.find(({ id }) => url.pathname.split("/")[3] === id)?.name));
    return res.writeHead(302, { location: "/next/", "cache-control": "no-store" }).end();
  }
  // The menu asks each module whether it is up. The modules are pretended here, so they all are.
  if (MATRIX.sections.some(section => section.health === url.pathname)) return res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end('{"ok":true}');
  if (url.pathname.startsWith("/api/equipo/v1/")) {
    const [status, body] = await teamResponse(url.pathname.slice("/api/equipo/v1".length), transport.upstreamCookie(req.headers.cookie));
    return res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
  }
  if (url.searchParams.has("incidencias")) issuesMode = url.searchParams.get("incidencias");
  if (url.pathname.startsWith("/api/issues/")) {
    const session = await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } }).then((response) => (response.ok ? response.json() : null));
    return answerHelp(issues, req, res, url, session, issuesMode);
  }
  // The access keys of Mi perfil, without asking to sign in again to make one.
  if (url.searchParams.has("claves")) keysMode = url.searchParams.get("claves");
  if (url.pathname.startsWith("/api/bff/v1/personal-tokens")) {
    const session = await fetch(f.base + "/auth/session", { headers: { cookie: transport.upstreamCookie(req.headers.cookie) } }).then((response) => (response.ok ? response.json() : null));
    if (await answerKeys(req, res, url, session, keysMode)) return;
  }
  const { upstream, headers } = await transport.forward(req, f.base);
  if (await webs.after(req, res, url, upstream, headers)) return;
  // This address, as the browser wrote it: the proxy in front, if there is one, says whether it came by https.
  const mine = text => withOwnAddresses(text, demoOrigin(req));
  if (url.pathname === "/next/guias/" && upstream.status === 200) return res.writeHead(200, headers).end(mine(await withNews(await upstream.text(), newsMode)));
  if (url.pathname === "/api/bff/v1/my-clients" && upstream.ok && ["uno", "vacio", "sin-plane"].includes(myClientsMode)) {
    const value = await upstream.json();
    if (myClientsMode === "sin-plane") {
      value.plane_membership_known = false;
      for (const client of value.clients) client.plane_project_id = null;
    } else value.clients = value.clients.slice(0, myClientsMode === "uno" ? 1 : 0);
    return res.writeHead(200, headers).end(JSON.stringify(value));
  }
  if (["/api/admin/permisos", "/api/bff/v1/buscar"].includes(url.pathname) && req.method === "GET" && upstream.ok)
    return res.writeHead(200, headers).end(JSON.stringify(withoutFixtures(url.pathname, await upstream.json())));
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
 * @param {{ port?: number, host?: string, dist?: string, signIn?: boolean, person?: string, news?: string, views?: string, key?: Buffer, samples?: boolean }} [o]
 *   dist: a portal already built; without it, one is built with a synthetic recording for every guide video.
 */
export async function startExample({ port = 4393, host = "127.0.0.1", dist = null, signIn = false, person = ANA, news = "vacio", views = "si", names, adminDir, samples = true } = {}) {
  const examples = new Set();
  const closers = [], t = { after: (fn) => closers.push(fn) };
  const personProjects = id => projectsMode !== "ninguno" && linkMode === "ok" ? projects(id) : [];
  f = await bff(t, { buildPages: !dist, dist, search: true, views: () => viewsMode === "si",
    members, names: { ...directoryNames, [GUEST]: "Cliente invitado", ...names }, approvals: true, clientsPanel: "1",
    permission: (person, _name, id, tx) => publishedMode === "ok" && (examples.has(id)
      || f.server.permisosStore.mayUseTool(person, id, tx)),
    projects: personProjects,
    renderFrame: companyFrame("agency", page => company.configure(page)), services: { ...adminServices, problems: true },
    catalogue: packagedCatalogue });
  Object.assign(options, { signIn, person });
  started = Date.now();
  [newsMode, viewsMode, publishedMode] = [news, views, "ok"];
  await publishExamples(samples);
  for (const { id } of await f.server.db.query("SELECT id FROM tool_registry WHERE state='active'")) examples.add(id);
  if (adminDir) closers.unshift(await exampleAdmin(adminDir, f));
  transport = demoTransport("oiksys-example", async person => f.signIn(person, { ttl: DEMO_SESSION_MS, anchor: await anchorOf(f.server.db, person) }));
  admin = adminRoutes({ transport, base: f.base, down: () => teamMode === "503" });
  const clients = await directory(f.server);
  await agencyAdmin(f.server, ids);
  webs = await websDemo({ server: f.server, base: f.base, transport: () => transport, ids, names: { ...directoryNames, ...names }, projects: PROJECTS, owner: OWNER });
  const company = companyDemo({ kind: "agency", site: SITE, matrix: MATRIX, server: f.server, base: f.base, transport, accounts,
    session: person => f.signIn(person, { ttl: DEMO_SESSION_MS }), configure,
    links: (text, origin) => withOwnAddresses(webs.page(text, origin), origin) });
  work = workRoutes({ company: "agency", server: f.server, base: f.base, transport, clients, ids, owner: OWNER,
    configure: company.configure, mode: sourceMode, extra: clientBlocks(clients), projects: personProjects, restart: () => problems.restart() });
  problems = problemsRoute({ transport, base: f.base, db: f.server.db, rival: [OWNER, ids.luis], first: TOLD });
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
  const example = await startExample({ port, host, dist, adminDir: process.env.OIKSYS_EXAMPLE_ADMIN_DIR, signIn: true, person: OWNER, views: "si", samples: false,
    names: { [OWNER]: "Olga Ejemplo", [ANA]: "Ana Ejemplo", [BEA]: "Bea Ejemplo", [GUEST]: "Cliente invitado" } });
  console.log(`OikSys is ready: ${example.address}/  (example company, invented data; stop with Ctrl+C)`);
  const stop = async () => { await example.close(); process.exit(0); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
}
