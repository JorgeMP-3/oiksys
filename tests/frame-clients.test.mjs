// Clientes in the new frame (/next/clientes/): the list of the person's clients (GET /api/bff/v1/my-clients,
// oiksys.bff-my-clients.v1) and, with ?cliente=<cl_…>, the page of one, composed in the browser block by block. The
// rules, checked on clients-model.js in tables. What the page asks and shows: clients-state.test.mjs and, in a browser,
// work-clients.test.mjs.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ES from "../public/_frame/v1/es.js";
import PAGES, { TRAY_ALL_QUERY } from "../public/_frame/v1/pages.js";
import { meantBy as helpOf, placeOf as helpPlace } from "../public/_frame/v1/help-model.js";
import { COLUMNS, addressOf as piecesAddress, placeOf as piecesPlace } from "../public/_frame/v1/pieces-model.js";
import { AREAS, SHOWS, planAddress, planState } from "../public/_frame/v1/plan-model.js";
import { PARTS, meantBy, openOf } from "../public/_frame/v1/profile-rows.js";
import { placeOf as resultsPlace, queryOf } from "../public/_frame/v1/results-facts.js";
import { placeOf as websPlace } from "../public/_frame/v1/webs-model.js";
import { SECTIONS, trayView } from "../public/_frame/v1/tray-model.js";
import { aloneOf, totalsOf, FILTER_MAX, ADS_SHOWN, CLIENT_PERIODS, attentionOf, commonPeriodOf, coverageOf, clientPeriodOf, clientsAddress, listFilterOf, adsDatesOf, crmCostsOf, clientWebsOf, publishedWebOf, planClientPageOf, figureColumns, periodOf, adsBlockOf, adsOf, blockFailure, chosenOf, clientOf, clientPageOf, crmBlockOf, everyDenied, listFailure, listFigures, matching, membershipNotice, myClientsOf, planBlockOf, studioBlockOf } from "../public/_frame/v1/clients-model.js";
import { fromTray } from "../public/_frame/v1/home-model.js";
import { frameRoute } from "../src/frame-entry.mjs";
import { RETIRED } from "../src/frame-pages.mjs";
import { clientsPage } from "../src/render-frame.mjs";

const T = ES.clients, API = "/api/anuncios/v1", MINE = "/api/bff/v1/my-clients", BATCH = `${API}/clients/totals?period=last_30_days`;
const P1 = "11111111-1111-4111-8111-111111111111", P2 = "22222222-2222-4222-8222-222222222222", OTHER = "33333333-3333-4333-8333-333333333333";
const mine = (...clients) => ({ schema_version: "oiksys.bff-my-clients.v1", clients });
// Out of order on purpose: the page sorts by name.
const MY = mine({ id: "cl_norte", name: "Norte", plane_project_id: null }, { id: "cl_sur", name: "Grupo Sur", plane_project_id: P1 }, { id: "cl_zeta", name: "Zeta", plane_project_id: P2 });
const totals = (spend, leads) => ({ schema: "oiksys-ads.totals.v1", groups: [{ currency: "EUR", definition_id: "d1", data_origin: "real", current: { spend, leads }, previous: { spend: spend / 2, leads: leads / 2 }, change: { leads_percent: 100 } }] });
// Anuncios names Grupo Sur by its Plane project and gives its OikSys ID apart; Norte by its OikSys ID (the harness);
// a client of Anuncios that is not on the person's list, and Zeta without a wall.
const ADS = { clients: [{ id: P1, oiksys_id: "cl_sur", name: "Grupo Sur", wall_enabled: true }, { id: "cl_norte", oiksys_id: null, name: "Norte", wall_enabled: true },
  { id: OTHER, oiksys_id: "cl_ajeno", name: "Ajeno", wall_enabled: true }, { id: P2, oiksys_id: "cl_zeta", name: "Zeta", wall_enabled: false }] };
// What the previous interface read on a phone (/movil/#cliente): the answers of Anuncios for one client.
const PHONE = JSON.parse(await readFile(new URL("../test-support/fixtures/oiksys-ads-movil.json", import.meta.url), "utf8"));
const fill = (text) => text.replaceAll("{marca}", "OikSys");

test("?cliente=: the list, one well-formed client, or one answer for everything else", () => {
  for (const [search, chosen] of [["", { kind: "list" }], ["?x=1", { kind: "list" }], ["?cliente=cl_sur", { kind: "client", id: "cl_sur" }],
    ["?cliente=cl_7m2k9d4q8x1v5b3n6r0t2w8y4c&x=1", { kind: "client", id: "cl_7m2k9d4q8x1v5b3n6r0t2w8y4c" }],
    ["?cliente=cl_sur&cliente=cl_sur", { kind: "unknown" }], ["?cliente=cl_sur&cliente=cl_norte", { kind: "unknown" }], ["?cliente=", { kind: "unknown" }],
    ["?cliente=CL_SUR", { kind: "unknown" }], ["?cliente=cl_", { kind: "unknown" }], ["?cliente=cl_%3Cb%3E", { kind: "unknown" }], ["?cliente=cl_a%2F..%2Fb", { kind: "unknown" }],
    ["?cliente=" + P1, { kind: "unknown" }], ["?cliente=cl_" + "a".repeat(41), { kind: "unknown" }]]) assert.deepEqual(chosenOf(search), chosen, search);
  const clients = myClientsOf(MY);
  assert.equal(clientOf(clients, { kind: "client", id: "cl_sur" })?.name, "Grupo Sur");
  for (const chosen of [{ kind: "client", id: "cl_ajeno" }, { kind: "unknown" }, { kind: "list" }]) assert.equal(clientOf(clients, chosen), null);
  assert.equal(clientPageOf("cl_sur", PAGES.clients), "/next/clientes/?cliente=cl_sur");
  for (const id of [null, undefined, P1, "cl_<b>", ""]) assert.equal(clientPageOf(id, PAGES.clients), null, String(id));
});

test("my-clients: by name, only well-formed clients, a Plane project only when it is a UUID; another shape is a failure", () => {
  assert.deepEqual(myClientsOf(MY), [{ id: "cl_sur", name: "Grupo Sur", plane: P1 }, { id: "cl_norte", name: "Norte", plane: null }, { id: "cl_zeta", name: "Zeta", plane: P2 }]);
  assert.deepEqual(myClientsOf(mine({ id: "cl_b", name: "árbol", plane_project_id: "x" }, { id: "cl_a", name: "Árbol" }, { id: "nope", name: "X" }, { id: "cl_c", name: " " }, null)).map((c) => [c.id, c.plane]), [["cl_a", null], ["cl_b", null]]);
  assert.deepEqual(myClientsOf(mine()), []);
  for (const body of [null, {}, { clients: [] }, { schema_version: "oiksys.bff-clientes.v1", clients: [] }, mine(...[]).clients]) assert.throws(() => myClientsOf(body), { status: 502 });
  assert.deepEqual([401, 403, 404, 503, 502, undefined].map((status) => listFailure({ status })), ["down", "denied", "down", "down", "down", "down"]);
  // Plane membership not applied: a line, never an error; the missing link when the session has none, else Plane down.
  // Without the field (an older BFF) or with true: nothing.
  for (const [known, connected, notice] of [[undefined, true, null], [true, false, null], ["false", false, null], [false, true, "down"], [false, undefined, "down"], [false, false, "link"]])
    assert.equal(membershipNotice({ ...MY, ...(known === undefined ? {} : { plane_membership_known: known }) }, { plane_connected: connected }), notice, `${known} ${connected}`);
});

test("Anuncios and the list: matched by oiksys_id, or by id when that is an OikSys ID; only with a wall, once", () => {
  const clients = myClientsOf(MY);
  assert.deepEqual(adsOf(clients, ADS.clients).map(({ key, client }) => [key, client.id]), [["cl_sur", P1], ["cl_norte", "cl_norte"]]);
  assert.deepEqual(adsOf(clients, [{ id: P1, oiksys_id: null, wall_enabled: true }, { id: "cl_sur", wall_enabled: true }, { id: "cl_sur", wall_enabled: true }]).map(({ key }) => key), ["cl_sur"]);
  for (const ads of [null, "x", [null, {}, { id: 7, wall_enabled: true }]]) assert.deepEqual(adsOf(clients, ads), []);
  const matched = adsOf(clients, ADS.clients);
  // A figure for who answered; failed for a failure; nothing (no ads in view) for a denial, an unknown client or no spend.
  const figures = listFigures(matched, [{ status: "fulfilled", value: totals(100, 10) }, { status: "rejected", reason: { status: 503 } }]);
  assert.deepEqual([...figures].map(([key, value]) => [key, value.kind]), [["cl_sur", "ready"], ["cl_norte", "failed"]]);
  assert.deepEqual([figures.get("cl_sur").figures.spend, figures.get("cl_sur").figures.leads, figures.get("cl_sur").figures.cpl, figures.get("cl_sur").figures.change.leads], [100, 10, 10, 100]);
  for (const status of [403, 404]) assert.deepEqual([...listFigures(matched, [{ status: "rejected", reason: { status } }, { status: "fulfilled", value: { groups: [] } }])], [], String(status));
  // Every client read one by one denied: no access to Anuncios, not «no ads». One 404, one answer or nothing read is not that.
  const no = (status) => ({ status: "rejected", reason: { status } }), yes = { status: "fulfilled", value: totals(1, 1) };
  assert.deepEqual([[no(403)], [no(403), no(403)], [no(403), no(404)], [no(403), yes], [no(503)], []].map(everyDenied), [true, true, false, false, false, false]);
});

test("the list adds up its adverts one currency at a time, and says how many clients are in each total", () => {
  const matched = ["a", "b", "c", "d"].map((id) => ({ key: "cl_" + id, client: { id } })), yes = (...groups) => ({ status: "fulfilled", value: { groups } }), no = (status) => ({ status: "rejected", reason: { status } });
  const own = (spend, leads, more) => ({ ...totals(spend, leads).groups[0], ...more }), dollars = { currency: "USD" };
  const said = (...settled) => { const all = totalsOf(matched.slice(0, settled.length), settled); return all && [all.rows.map((row) => [row.currency, row.spend, row.leads, row.cpl, row.clients]), all.failed, all.apart]; };
  assert.deepEqual(said(yes(own(300, 10)), yes(own(100, 10))), [[["EUR", 400, 20, 20, 2]], 0, false]);
  assert.deepEqual(totalsOf(matched.slice(0, 2), [yes(own(300, 10)), yes(own(100, 10))]).rows[0].change, { spend: 100, leads: 100, cpl: 0 });
  // A client who does not answer is counted apart; one that Anuncios does not have, or without adverts in these days, is not.
  assert.deepEqual(said(yes(own(300, 10)), yes(own(100, 10)), no(503), no(404)), [[["EUR", 400, 20, 20, 2]], 1, false]);
  assert.deepEqual(said(yes(own(300, 10)), yes(own(100, 10)), yes()), [[["EUR", 400, 20, 20, 2]], 0, false]);
  // Two currencies are two totals, also when one client has both, and what costs more does not go before what more clients have.
  assert.deepEqual(said(yes(own(300, 10), own(9000, 3, dollars)), yes(own(100, 10)), yes(own(1000, 1, dollars)), yes(own(100, 0))), [[["EUR", 500, 20, 25, 3], ["USD", 10000, 4, 2500, 2]], 0, false]);
  // The same currency counted in two ways cannot be added up, and one client alone is already in its row.
  assert.deepEqual(said(yes(own(300, 10)), yes(own(100, 10, { definition_id: "d2" }))), [[], 0, true]);
  for (const alone of [[], [yes(own(300, 10))], [yes(own(300, 10)), yes()], [yes(own(300, 10)), no(503)]]) assert.equal(said(...alone), null);
  // Without the period before in one of them there is no change to say.
  assert.deepEqual(totalsOf(matched.slice(0, 2), [yes(own(300, 10)), yes(own(100, 10, { previous: null }))]).rows[0].change, { spend: null, leads: null, cpl: null });
});

test("the addresses the contract lets a module link are pages of the portal, and what follows them is read by those pages", async () => {
  const contract = await readFile(new URL("../docs/contracts/oiksys-frame-v1.md", import.meta.url), "utf8");
  const linked = [...contract.matchAll(/^\| `(\/next\/[^?#`]+)([?#][^`]+)` \|/gm)].map(([, page, rest]) => [page, rest]);
  assert.deepEqual(linked, [
    [PAGES.clients, "?cliente=<cl_…>"], [PAGES.clients, "?buscar=<text>"], [PAGES.studio, "?persona=<uuid>"], [PAGES.plan, "?vista=accounts"], [PAGES.results, "?cliente=<cl_…>"],
    [PAGES.tray, TRAY_ALL_QUERY], [PAGES.webs, "?web=<slug>"], [PAGES.incidencias, "#ver=<owner>/<repository>/<number>"],
    [PAGES.noticias, "?tipo=<application>"], [PAGES.guias, "?tipo=<application>"], [PAGES.guias, "?abrir=conexiones#app-<application>"], [PAGES.perfil, "?ver=<part>"],
  ]);
  // What each row says after its address, as the page reads it.
  const row = (page, rest) => contract.split("\n").find((line) => line.startsWith(`| \`${page}${rest}`));
  const says = (line, words) => { for (const word of words) assert.ok(line.includes(`\`${word}`), `${word} · ${line}`); };
  assert.equal(clientPageOf("cl_sur", PAGES.clients), linked[0].join("").replace("<cl_…>", "cl_sur"));
  says(row(PAGES.clients, "?cliente"), ["periodo", ...CLIENT_PERIODS]);
  assert.equal(listFilterOf("?buscar=sur"), "sur");
  assert.ok(row(PAGES.clients, "?buscar").includes(`${FILTER_MAX} characters`));
  const pieces = piecesPlace(`?persona=${P1}&proyecto=${P2}&tipo=video&desde=2026-01-02&hasta=2026-01-03&paso=revision`);
  assert.deepEqual([pieces.view, pieces.step, pieces.filters], ["flow", "review", { who: P1, project_id: P2, kind: "video", from: "2026-01-02", to: "2026-01-03" }]);
  assert.deepEqual([piecesPlace("?mias=1").filters.who, piecesPlace("?vista=rendimiento").view, piecesPlace("?vista=equipo").view], ["1", "performance", "team"]);
  const steps = COLUMNS.map((step) => new URLSearchParams(piecesAddress("", { step })).get("paso"));
  says(row(PAGES.studio, "?persona"), ["mias=1", "proyecto=", "tipo=design", "video", "desde", "hasta", ...steps.map((step, i) => (i ? step : `paso=${step}`)), "vista=equipo", "rendimiento"]);
  const plan = planState(`${PAGES.plan}?vista=accounts&month=2026-01&proyecto=${P2}&show=undecided&type=vo&brand=Surna&model=Salina#campaign-${P1}`);
  assert.deepEqual(plan, { month: "2026-01", view: "accounts", open: P1, filters: { project: P2, show: "undecided", type: "vo", brand: "Surna", model: "Salina" } });
  assert.equal(planAddress(PAGES.plan, plan, "2026-02"), `${PAGES.plan}?month=2026-01&vista=accounts&proyecto=${P2}&show=undecided&type=vo&brand=Surna&model=Salina#campaign-${P1}`);
  says(row(PAGES.plan, "?vista"), ["month=", "proyecto=", "type=vn", "vo", "brand", "model", "#campaign-", ...AREAS, ...SHOWS.filter((show) => show !== "all").map((show, i) => (i ? show : `show=${show}`))]);
  const results = resultsPlace("?cliente=todos&desde=2026-01-02&hasta=2026-01-03&antes_desde=2025-01-02&antes_hasta=2025-01-03&dato=leads&fuente=web&por=models&serie=week", "2026-02-01");
  assert.deepEqual(resultsPlace(queryOf(results), "2026-02-01"), results);
  assert.deepEqual([results.client, results.by, results.series, resultsPlace("?periodo=last_7_days", "2026-02-01").dates], ["todos", "models", "week", { from: "2026-01-25", to: "2026-01-31" }]);
  says(row(PAGES.results, "?cliente"), ["todos", "periodo", ...Object.keys(Object.fromEntries(new URLSearchParams(queryOf(results)))).filter((name) => !["cliente", "por", "serie"].includes(name)), "por=channels", "models", "serie=day", "week"]);
  assert.equal(trayView(TRAY_ALL_QUERY), "all");
  says(row(PAGES.tray, TRAY_ALL_QUERY), SECTIONS.map(({ anchor }) => `#${anchor}\``));
  assert.deepEqual([websPlace("?web=demo&version=v2&con=v1"), websPlace("?webs=admin").kind], [{ kind: "web", web: "demo", version: "v2", compare: "v1" }, "admin"]);
  says(row(PAGES.webs, "?web"), ["version=", "con=", "?webs=admin"]);
  // The news and the issues lead to Ayuda, and the browser keeps what followed the «#».
  assert.equal(frameRoute(PAGES.noticias, { live: true, search: "?tipo=crm" }).location, `${PAGES.guias}?tipo=crm&ver=novedades`);
  assert.equal(frameRoute(PAGES.incidencias, { live: true }).location, `${PAGES.guias}?ver=problemas`);
  assert.equal(helpPlace("?tipo=crm").kind, "crm");
  assert.deepEqual(helpOf("#ver=empresa/portal/7"), { ver: "problemas", abrir: "empresa/portal/7" });
  for (const part of ["#admin", "#crear"]) { says(row(PAGES.incidencias, "#ver"), [part]); assert.equal(helpOf(part).ver, "problemas"); }
  says(row(PAGES.perfil, "?ver"), [...PARTS, "#mi-vista"]);
  assert.deepEqual([openOf("?ver=claves"), meantBy("#mi-vista")], ["claves", "menu"]);
  says(row(PAGES.guias, "?abrir"), ["#que-vive-donde", "#component-"]);
  // The four pages that end: each says where it leads, and it is where the table of the code sends it.
  const place = { home: "Inicio", guias: "Ayuda", all: "«Menú completo»" };
  for (const [page, [to]] of Object.entries(RETIRED)) assert.ok(contract.split("\n").some((line) => line.startsWith(`| \`${PAGES[page]}\` |`) && line.includes(place[to])), page);
  assert.deepEqual(["#ha-entrado", "#en-mis-piezas", "#avisos"].map((part) => fromTray("", part)?.view), ["mine", "arrived", "arrived"]);
});

test("the figure columns and the dates of a period: only from what the answers bring", () => {
  const some = new Map([["cl_a", { kind: "ready" }]]), failedOnly = new Map([["cl_a", { kind: "failed" }]]);
  assert.deepEqual([{ kind: "loading" }, { kind: "down" }, { kind: "denied" }, { kind: "ready", figures: new Map() }, { kind: "ready", figures: some }, { kind: "ready", figures: failedOnly }, null].map(figureColumns),
    [true, true, false, false, true, true, true]);
  assert.equal(periodOf("2026-10-13", "2026-11-11"), "13 oct – 11 nov 2026");
  assert.equal(periodOf("2025-12-20", "2026-01-18"), "20 dic 2025 – 18 ene 2026");
  for (const [from, to] of [[null, "2026-11-11"], ["2026-10-13", undefined], ["13/10/2026", "2026-11-11"], ["2026-11-12", "2026-11-11"], ["2026-13-40", "2026-13-41"]]) assert.equal(periodOf(from, to), null, `${from} ${to}`);
});

test("the filter: every word starts a word of the name, without accents or case", () => {
  const clients = [{ name: "Óptica Ébano" }, { name: "Panadería Calamiga" }, { name: "Academia Trazal" }];
  assert.deepEqual([["eba"], ["pan cal"], ["TRAZAL"], ["tro"], [""]].map(([text]) => matching(clients, text).length), [1, 1, 1, 0, 3]);
});

test("each block: what a failure of its owner does, and what it shows for each answer", () => {
  assert.deepEqual([[{ status: 403 }], [{ status: 404 }], [{ status: 409, code: "plane_link_required" }], [{ status: 401 }], [{ status: 409, code: "read_limit" }], [{ status: 503 }], [new TypeError("network")]]
    .map(([error]) => blockFailure(error)), ["omit", "omit", "link", "down", "big", "down", "down"]);
  // The figures of Anuncios.
  assert.deepEqual(adsBlockOf({ groups: [] }), { kind: "empty" });
  assert.deepEqual(adsBlockOf(null), { kind: "down" });
  for (const metric of ["spend", "leads"]) { const unread = totals(100, 10); unread.groups[0].current[metric] = null; assert.deepEqual(adsBlockOf(unread), { kind: "down" }); }
  assert.deepEqual(adsBlockOf(totals(300, 0)).groups[0].figures.cpl, null);
  // CRM: each status says why; a total the CRM did not give is null, never zero; sources apart.
  for (const status of ["unlinked", "no_window", "not_in_crm"]) assert.deepEqual(crmBlockOf({ schema: "oiksys-ads.crm.v1", status, sources: [] }), { kind: "why", status });
  assert.deepEqual(crmBlockOf({ schema: "oiksys-ads.crm.v1", status: "ok", sources: [] }), { kind: "empty" });
  for (const body of [null, { schema: "x", status: "ok", sources: [] }, { schema: "oiksys-ads.crm.v1", status: "raro", sources: [] }, { schema: "oiksys-ads.crm.v1", status: "ok" }]) assert.deepEqual(crmBlockOf(body), { kind: "down" });
  assert.deepEqual(crmBlockOf({ schema: "oiksys-ads.crm.v1", status: "ok", sources: [{ provider: "crm-north", counts: { leads_total: 12, appointments_total: 0, sales_total: null } }, { source_name: "Web", complete: false, counts: { leads_total: -1 } }] }).sources,
    [{ name: "crm-north", leads: 12, appointments: 0, sales: null, complete: true }, { name: "Web", leads: null, appointments: null, sales: null, complete: false }]);
  // Plan del mes: the month's pieces, how many are published, how many carry an alert (active ads on an expired offer).
  const row = (group, extra = {}) => ({ work_item: { id: group }, state: { group }, ...extra });
  assert.deepEqual(planBlockOf({ schema_version: "nexo-planificador.v1", month: "2026-11", current: [row("completed"), row("started", { ads: { active: 2 }, offer: { state: "available", expired: true } }), row("backlog")] }),
    { kind: "ready", month: "2026-11", pieces: 3, published: 1, alerts: 1 });
  assert.equal(planBlockOf({ schema_version: "nexo-planificador.v1", month: "2026-11", current: [] }).kind, "empty");
  assert.equal(planBlockOf({ current: [] }).kind, "down");
  // Piezas abiertas: five of each at most, links only inside Plane, how many more or that there are more.
  const piece = (n) => ({ work_item: { name: `P${n}`, href: `/demo/${n}/` } });
  const link = (href) => (href === "/demo/1/" ? "https://plane.example/demo/1/" : null);
  const studio = studioBlockOf({ schema_version: "nexo-estudio.v2", pending: [1, 2, 3, 4, 5, 6, 7].map(piece), to_review: [piece(8)], next_cursor: { to_review: "c" } }, link, "Sin nombre");
  assert.deepEqual([studio.kind, studio.pending.items.length, studio.pending.extra, studio.pending.more, studio.review.extra, studio.review.more], ["ready", 5, 2, false, 0, true]);
  assert.deepEqual(studio.pending.items.slice(0, 2), [{ name: "P1", href: "https://plane.example/demo/1/", key: null, due: null, who: "" }, { name: "P2", href: null, key: null, due: null, who: "" }]);
  assert.equal(studioBlockOf({ schema_version: "nexo-estudio.v1", pending: [], to_review: [] }, link, "x").kind, "empty");
  assert.equal(studioBlockOf({ schema_version: "nexo-estudio.v1", pending: { state: "unavailable" }, to_review: { state: "unavailable" } }, link, "x").kind, "down");
  assert.equal(studioBlockOf({ schema_version: "nexo-paid.v1" }, link, "x").kind, "down");
  // One list that did not come, or that has another page, is not «nothing pending».
  const half = studioBlockOf({ schema_version: "nexo-estudio.v1", pending: [], to_review: { state: "unavailable" } }, link, "x"), later = studioBlockOf({ schema_version: "nexo-estudio.v1", pending: [], to_review: [], next_cursor: { pending: "c" } }, link, "x");
  assert.deepEqual([half.kind, half.review, half.pending.items, later.kind], ["ready", null, [], "ready"]);
  assert.equal(studioBlockOf({ schema_version: "nexo-estudio.v1", pending: [{ work_item: {} }], to_review: [] }, link, "Sin nombre").pending.items[0].name, "Sin nombre");
});

// The same week with a second account, in dollars, that has data of two of its seven days.
const twoCurrencies = (euros) => { const [group] = PHONE.totals.groups, coverage = (days_with_rows) => ({ requested_days: 7, days_with_rows, failed_days: 0 });
  return { ...PHONE.totals, groups: [{ ...group, coverage: coverage(euros) }, { ...group, currency: "USD", current: { spend: "120.00", leads: 4 }, previous: { spend: "96.00", leads: 3 }, change: {}, coverage: coverage(2) }] }; };
test("the days without data are said, and what asks for a look: the verdicts of Jev and the adverts, never a zero nobody gave", () => {
  assert.deepEqual(coverageOf(PHONE.totals.groups[0]), { days: 6, of: 7 });
  const covered = (days_with_rows, requested_days) => coverageOf({ coverage: { days_with_rows, requested_days } });
  // None when every day has data, or when Anuncios does not say.
  assert.deepEqual([covered(30, 30), covered(10, 30), covered(null, 30), covered("28", 30)], [null, { days: 10, of: 30 }, null, null]);
  for (const group of [null, undefined, {}, { coverage: null }]) assert.equal(coverageOf(group), null);
  // Each currency keeps its figures and its own days, in the order Anuncios gives them: the larger one may be complete.
  for (const [euros, missing] of [[6, { days: 6, of: 7 }], [7, null]]) assert.deepEqual(
    adsBlockOf(twoCurrencies(euros)).groups.map((group) => [group.figures.currency, group.figures.spend, group.figures.leads, group.missing]),
    [["EUR", 812.4, 37, missing], ["USD", 120, 4, { days: 2, of: 7 }]]);

  const shown = attentionOf(PHONE.ads);
  assert.deepEqual(shown.verdicts, [{ id: "bad", count: 1 }, { id: "warn", count: 2 }, { id: "insufficient", count: 2 }, { id: "good", count: 6 }, { id: "unknown", count: 1 }]);
  assert.deepEqual(shown.ads, [{ name: "Albor · Dos noches con desayuno", verdict: "bad", doubt: false, figures: [{ currency: "EUR", spend: 210, cpl: 70 }] },
    { name: "Escapada de invierno · Desayuno en la terraza frente al mar", verdict: "warn", doubt: true, figures: [{ currency: "EUR", spend: 96.5, cpl: 48.25 }] }], "only the expensive ones and the ones to watch");
  assert.deepEqual([shown.kind, shown.extra], ["ready", 1], "three ask for a look and two are named");
  const advert = (verdict, extra = {}) => ({ name: "A", verdict: { class: verdict }, metrics: [], ...extra }), answer = (by_verdict, results) => attentionOf({ schema: "oiksys-ads.ads.v1", kpis: { by_verdict }, results });
  assert.deepEqual(answer({ good: 3, bad: 0 }, [advert("good")]), { kind: "ready", verdicts: [{ id: "good", count: 3 }], ads: [], extra: 0 });
  assert.deepEqual(answer({}, []), { kind: "empty", verdicts: [], ads: [], extra: 0 });
  assert.deepEqual([answer({ bad: 9 }, Array.from({ length: 9 }, () => advert("bad"))).ads.length, answer({ bad: 9 }, Array.from({ length: 9 }, () => advert("bad"))).extra], [ADS_SHOWN, 9 - ADS_SHOWN]);
  // A cost Anuncios does not know (no leads) and an advert without a name are not made up.
  assert.deepEqual(answer({ bad: 1 }, [advert("bad", { name: " ", metrics: [{ currency: "EUR", current: { spend: "5.00", cpl: null } }] })]).ads, [{ name: null, verdict: "bad", doubt: false, figures: [{ currency: "EUR", spend: 5, cpl: null }] }]);
  for (const body of [null, {}, { ...PHONE.ads, schema: "x" }, { ...PHONE.ads, results: null }, { ...PHONE.ads, kpis: {} }]) assert.deepEqual(attentionOf(body), { kind: "down" });
  // The dates are named only when every account was read for the same ones.
  const dates = { from: "2026-10-22", to: "2026-10-28" };
  assert.deepEqual([commonPeriodOf({ periods: [dates, { ...dates, timezone: "x" }] }), commonPeriodOf({ periods: [dates, { from: "2026-10-21", to: "2026-10-28" }] }), commonPeriodOf({ periods: [] }), commonPeriodOf(null)], [dates, null, null, null]);
});

test("the page: one h1, the status line, the frame's script; nothing of the address", () => {
  const html = clientsPage({ site: { installation: { plane: "https://plane.example" } }, lockup: "" });
  assert.equal(html.match(/<h1\b/g).length, 1);
  assert.match(html, /<script type="module" src="\/_frame\/v1\/clients\.js"/);
  assert.match(html, /role="status" data-ok-clients-status/);
  assert.match(html, /data-ok-clients data-ok-plane="https:\/\/plane\.example"/);
  assert.match(html, /data-ok-current="clients"/);
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=/i);
});

test("client periods use only supported owner filters and handle closed months and leap years", () => {
  const now = new Date(2026, 2, 1, 12);
  assert.deepEqual(CLIENT_PERIODS, ["last_7_days", "last_30_days", "month", "last_month", "last_90_days"]);
  assert.deepEqual(clientPeriodOf("?periodo=last_month", now), { key: "last_month", query: "period=custom&from=2026-02-01&to=2026-02-28" });
  assert.equal(clientPeriodOf("?periodo=last_month", new Date(2024, 2, 1)).query, "period=custom&from=2024-02-01&to=2024-02-29");
  assert.equal(clientPeriodOf("?periodo=last_month", new Date(2026, 0, 1)).query, "period=custom&from=2025-12-01&to=2025-12-31");
  assert.equal(clientPeriodOf("?periodo=last_7_days", now).query, "period=custom&from=2026-02-22&to=2026-02-28");
  assert.equal(clientPeriodOf("?periodo=last_90_days", now).query, "period=custom&from=2025-12-01&to=2026-02-28");
  assert.equal(clientPeriodOf("?periodo=month", now).query, "period=month");
  for (const search of ["", "?periodo=bad", "?periodo=month&periodo=last_month"]) assert.equal(clientPeriodOf(search, now).query, "period=last_30_days");
});

const windowTotals = () => { const value = totals(1200, 40); value.groups[0].period = { from: "2026-10-01", to: "2026-10-31" }; return value; };
const costCRM = () => ({ schema: "oiksys-ads.crm.v1", status: "ok", from: "2026-10-01", to: "2026-10-31", spend: { amount: "1200", currency: "EUR", reason: null }, sources: [
  { provider: "crm-north", complete: true, counts: { leads_total: 30, appointments_total: 10, sales_total: 2 }, cost: { lead: { value: "40.00", reason: null }, appointment: { value: "120.00", reason: null }, sale: { value: "600.00", reason: null } } }] });

test("CRM costs require the displayed spend, currency and dates and preserve every owner restriction", () => {
  assert.deepEqual(crmCostsOf(costCRM(), windowTotals()), { currency: "EUR", rows: [[40, 120, 600]] });
  assert.deepEqual(adsDatesOf(windowTotals()), { from: "2026-10-01", to: "2026-10-31" });
  for (const mutate of [b => b.from = "2026-09-01", b => b.to = "2026-11-01", b => b.spend.currency = "USD", b => b.spend.amount = null, b => b.spend.amount = "1201", b => b.spend.reason = "gasto_incompleto", b => b.sources[0].complete = false]) {
    const body = costCRM(); mutate(body); assert.equal(crmCostsOf(body, windowTotals()), null);
  }
  for (const mutate of [a => a.groups[0].period = null, a => a.groups[0].current.spend = null, a => a.groups[0].data_origin = "synthetic", a => a.groups.push({ ...a.groups[0], currency: "USD" }), a => a.groups.push({ ...a.groups[0], period: { from: "2026-10-02", to: "2026-10-31" } })]) {
    const ads = windowTotals(); mutate(ads); assert.equal(crmCostsOf(costCRM(), ads), null);
  }
  assert.equal(crmCostsOf(costCRM(), null), null);
  const body = costCRM(); body.sources[0].cost.sale = { value: "999", reason: "zona_distinta" }; body.sources[0].counts.appointments_total = 0;
  assert.deepEqual(crmCostsOf(body, windowTotals()).rows, [[40, null, null]]);
  body.sources[0].counts.leads_total = null;
  assert.equal(crmCostsOf(body, windowTotals()), null);
});

test("Webs and Plan match only the registry link the person's list discloses", () => {
  const body = { webs: [{ slug: "sur", name: "Sur", project_id: P1 }, { slug: "other", name: "Grupo Sur", project_id: P2 }, { slug: "../bad", name: "Bad", project_id: P1 }, { slug: "none", name: "None", project_id: null }] };
  const client = myClientsOf(MY)[0];
  assert.deepEqual(clientWebsOf(body, client), [body.webs[0]]);
  assert.deepEqual(clientWebsOf(body, { ...client, plane: null }), []);
  assert.deepEqual(clientWebsOf({ ...body, capabilities: { can_read: false } }, client), []);
  assert.throws(() => clientWebsOf({}, client), /webs_invalid/);
  assert.equal(publishedWebOf({ versions: [] }), false);
  assert.equal(publishedWebOf({ versions: [{ label: "v1" }] }), true);
  assert.throws(() => publishedWebOf({}), /web_versions_invalid/);
  assert.equal(planClientPageOf({ id: P1 }, myClientsOf(MY), PAGES.clients), "/next/clientes/?cliente=cl_sur");
  assert.equal(planClientPageOf({ id: OTHER }, myClientsOf(MY), PAGES.clients), null);
  assert.equal(planClientPageOf({ id: P1 }, [], PAGES.clients), null);
  assert.equal(planClientPageOf({ id: P1 }, [client, { ...client, id: "cl_duplicate" }], PAGES.clients), null);
});

test("the address of Clientes: the period of a client and the filter of the list, written and read back", () => {
  assert.equal(clientsAddress("?cliente=cl_sur", { periodo: "last_month" }), "?cliente=cl_sur&periodo=last_month");
  assert.equal(clientPeriodOf(clientsAddress("?cliente=cl_sur", { periodo: "last_90_days" })).key, "last_90_days");
  // The period the page opens with, or one that is not a period, leaves the address.
  assert.equal(clientsAddress("?cliente=cl_sur&periodo=month", { periodo: "last_30_days" }), "?cliente=cl_sur");
  assert.equal(clientsAddress("?cliente=cl_sur&periodo=month", { periodo: "siempre" }), "?cliente=cl_sur");
  assert.equal(clientsAddress("", { buscar: "  grupo sur " }), "?buscar=grupo+sur");
  assert.equal(listFilterOf(clientsAddress("", { buscar: "  grupo sur " })), "grupo sur");
  assert.equal(clientsAddress("?buscar=x", { buscar: "" }), "");
  assert.equal(clientsAddress("?buscar=x", { otro: "1" }), "?buscar=x");
  // One value, short; a repeated one is none.
  assert.deepEqual([listFilterOf(""), listFilterOf("?buscar=a&buscar=b"), listFilterOf("?buscar=" + "a".repeat(200)).length], ["", "", 80]);
});

test("two short blocks share a row, and the ones without a pair take it whole", () => {
  const alone = (...ids) => [...aloneOf(ids)];
  assert.deepEqual(alone("ads", "attention", "crm", "studio", "plan", "todos"), []);
  assert.deepEqual(alone("ads", "studio", "plan", "webs", "todos", "reception", "tool:cortes"), ["webs", "reception"]);
  assert.deepEqual(alone("studio", "plan", "webs", "reception"), []);
  assert.deepEqual(alone("app:citas", "todos", "reception"), ["reception"], "what is long is never on this list");
  assert.deepEqual(alone(), []);
});
