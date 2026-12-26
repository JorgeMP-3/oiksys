// Clientes in the new frame (/next/clientes/): the list of the person's clients (GET /api/bff/v1/my-clients,
// oiksys.bff-my-clients.v1) and, with ?cliente=<cl_…>, the page of one, composed in the browser block by block. The
// rules are checked on clients-model.js in tables; the built clients.js runs against a fake page for the requests it
// makes and what each block shows for each answer.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled, signIn } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import PAGES, { TRAY_ALL_QUERY } from "../public/_frame/v1/pages.js";
import { filtersOf, opening } from "../public/_frame/v1/pieces-model.js";
import { planAddress, planState } from "../public/_frame/v1/plan-model.js";
import { SECTIONS, trayView } from "../public/_frame/v1/tray-model.js";
import { FILTER_MAX, ADS_SHOWN, CLIENT_PERIODS, attentionOf, commonPeriodOf, coverageOf, clientPeriodOf, clientsAddress, listFilterOf, adsDatesOf, crmCostsOf, clientWebsOf, publishedWebOf, planClientPageOf, figureColumns, periodOf, adsBlockOf, adsOf, blockFailure, chosenOf, clientOf, clientPageOf, crmBlockOf, everyDenied, listFailure, listFigures, matching, membershipNotice, myClientsOf, planBlockOf, studioBlockOf } from "../public/_frame/v1/clients-model.js";
import { currentMonth, monthName } from "../public/planner-model.js";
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

test("the addresses the contract lets a module link are pages of the portal, and what follows them is read by those pages", async () => {
  const contract = await readFile(new URL("../docs/contracts/oiksys-frame-v1.md", import.meta.url), "utf8");
  const linked = [...contract.matchAll(/^\| `(\/next\/[^?#`]+)([?#][^`]+)` \|/gm)].map(([, page, rest]) => [page, rest]);
  assert.deepEqual(linked, [
    [PAGES.clients, "?cliente=<cl_…>"], [PAGES.clients, "?buscar=<text>"], [PAGES.studio, "?persona=<uuid>"], [PAGES.plan, "?vista=areas"],
    [PAGES.tray, TRAY_ALL_QUERY], [PAGES.webs, "?web=<slug>"], [PAGES.incidencias, "#ver=<owner>/<repository>/<number>"],
    [PAGES.noticias, "?tipo=<application>"], [PAGES.guias, "?tipo=<application>"], [PAGES.conexiones, "#app-<application>"], [PAGES.perfil, "#mi-vista"],
  ]);
  // What each row says after its address, as the page reads it.
  const row = (page, rest) => contract.split("\n").find((line) => line.startsWith(`| \`${page}${rest}`));
  const says = (line, words) => { for (const word of words) assert.ok(line.includes(`\`${word}`), `${word} · ${line}`); };
  assert.equal(clientPageOf("cl_sur", PAGES.clients), linked[0].join("").replace("<cl_…>", "cl_sur"));
  says(row(PAGES.clients, "?cliente"), ["periodo", ...CLIENT_PERIODS]);
  assert.equal(listFilterOf("?buscar=sur"), "sur");
  assert.ok(row(PAGES.clients, "?buscar").includes(`${FILTER_MAX} characters`));
  assert.deepEqual(filtersOf(`?persona=${P1}&proyecto=${P2}&tipo=video&desde=2026-01-02&hasta=2026-01-03`),
    { who: P1, project_id: P2, kind: "video", from: "2026-01-02", to: "2026-01-03" });
  assert.deepEqual([opening("?mias=1").who, opening("?vista=rendimiento").view], ["1", "performance"]);
  says(row(PAGES.studio, "?persona"), ["mias=1", "proyecto=", "tipo=design", "video", "desde", "hasta", "vista=rendimiento"]);
  const plan = planState(`${PAGES.plan}?vista=areas&month=2026-01&brand=x&model=y&dealer=z&type=vo&show=undecided`);
  assert.deepEqual(plan, { month: "2026-01", view: "areas", brand: "x", model: "y", filters: { type: "vo", dealer: "z", show: "undecided" } });
  assert.equal(planAddress(PAGES.plan, planState(PAGES.plan, "2026-01"), { campaign: P1 }), `${PAGES.plan}?month=2026-01#campaign-${P1}`);
  says(row(PAGES.plan, "?vista"), ["month=", "brand", "model", "dealer", "type=vn", "vo", "show=alerts", "live", "pending", "undecided", "#campaign-"]);
  assert.equal(trayView(TRAY_ALL_QUERY), "all");
  says(row(PAGES.tray, TRAY_ALL_QUERY), SECTIONS.map(({ anchor }) => `#${anchor}\``));
  const source = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
  assert.ok((await source("public/_frame/v1/webs.js")).includes('new URLSearchParams(location.search).get("web")'));
  assert.ok((await source("public/webs.js")).includes('new URLSearchParams(location.search).get("webs") === "admin"'));
  const issues = await source("public/_frame/v1/issues.js"), fragment = issues.match(/const link = \/(.+)\/\.exec\(location\.hash\)/)?.[1];
  assert.match("#ver=empresa/portal/7", new RegExp(fragment));
  for (const part of ["#admin", "#crear"]) { says(row(PAGES.incidencias, "#ver"), [part]); assert.ok(issues.includes(`location.hash === "${part}"`)); }
  assert.ok((await source("public/_frame/v1/page.js")).includes('const KIND = "tipo"'));
  assert.ok((await source("src/render-frame.mjs")).includes('id="mi-vista"'));
  assert.ok((await source("src/render-frame-connect.mjs")).includes('id="app-${esc(app.id)}"'));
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
  const clients = [{ name: "Concesionario Ébano" }, { name: "Motor Ejemplo" }, { name: "Talleres de Prueba" }];
  assert.deepEqual([["eba"], ["mot eje"], ["PRUEBA"], ["tro"], [""]].map(([text]) => matching(clients, text).length), [1, 1, 1, 0, 3]);
});

test("each block: what a failure of its owner does, and what it shows for each answer", () => {
  assert.deepEqual([[{ status: 403 }], [{ status: 404 }], [{ status: 409, code: "plane_link_required" }], [{ status: 401 }], [{ status: 409, code: "read_limit" }], [{ status: 503 }], [new TypeError("network")]]
    .map(([error]) => blockFailure(error)), ["omit", "omit", "link", "down", "big", "down", "down"]);
  // «Anuncios»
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
  assert.deepEqual(studio.pending.items.slice(0, 2), [{ name: "P1", href: "https://plane.example/demo/1/" }, { name: "P2", href: null }]);
  assert.equal(studioBlockOf({ schema_version: "nexo-estudio.v1", pending: [], to_review: [] }, link, "x").kind, "empty");
  assert.equal(studioBlockOf({ schema_version: "nexo-estudio.v1", pending: { state: "unavailable" }, to_review: { state: "unavailable" } }, link, "x").kind, "down");
  assert.equal(studioBlockOf({ schema_version: "nexo-paid.v1" }, link, "x").kind, "down");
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
  assert.deepEqual(shown.ads, [{ name: "VN · Modelo compacto · Oferta octubre", verdict: "bad", doubt: false, figures: [{ currency: "EUR", spend: 210, cpl: 70 }] },
    { name: "Taller · Revisión de invierno con un nombre bastante largo", verdict: "warn", doubt: true, figures: [{ currency: "EUR", spend: 96.5, cpl: 48.25 }] }], "only the expensive ones and the ones to watch");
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

// ── The built script on a fake page ─────────────────────────────────────────────────────────────────────────────
test("Clientes on a page: the requests it makes and what each block shows", async (t) => {
  const dist = await tempDir(t, "frame-clients-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch", "history"]) delete globalThis[name]; });
  // The history of the page: an address pushed or replaced becomes the page's, as in a browser.
  const written = [];
  const record = (how) => (state, title, url) => { written.push([how, url]); location.search = url.includes("?") ? url.slice(url.indexOf("?")) : ""; };
  const SESSION = { user: { role: "paid", projects: [] }, workspace: { slug: "demo" } };
  const month = currentMonth();
  const PLAN = `/api/sections/planner?month=${month}&project_id=${P1}`, STUDIO = `/api/sections/studio?project_id=${P1}`;
  const TOTALS = `${API}/clients/cl_sur/totals?period=last_30_days`, CRM = `${API}/clients/cl_sur/crm?period=last_30_days`;
  const looks = (client, query) => `${API}/clients/${client}/ads?${query}&order=attention&limit=5`, LOOK = looks("cl_sur", "period=last_30_days");
  const NO_ADS = { schema: "oiksys-ads.ads.v1", periods: [], kpis: { by_verdict: {} }, results: [] };
  // Each page with its own copy of the scripts, as each page load has.
  async function opened(search = "", session = SESSION, webs = false) {
    const copy = await tempDir(t, "frame-clients-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    location.pathname = "/next/clientes/";
    location.search = search;
    location.reload = () => page.went.push("reload");
    written.length = 0;
    globalThis.history = { pushState: record("push"), replaceState: record("replace") };
    document.querySelector("[data-ok-clients]").dataset.okPlane = "https://plane.example";
    await import(pathToFileURL(join(copy, "_frame/v1/clients.js")).href);
    await settled();
    page.body = document.querySelector("[data-ok-clients-body]");
    page.say = () => document.querySelector("[data-ok-clients-status]").textContent;
    page.h1 = () => document.querySelector("[data-ok-clients-title]").textContent;
    page.lede = () => document.querySelector("[data-ok-clients-lede]").textContent;
    // What the script asked, past the frame's own reads.
    page.urls = () => page.asked.map((request) => request.url).filter((url) => url !== "/api/herramientas/v1");
    page.answer = async (url, status, body) => { const request = page.asked.findLast((one) => one.url === url); assert.ok(request, `not asked: ${url}`); request.answer(status, body); await settled();
      if (url === MINE && !webs) { page.asked.find((one) => one.url === "/api/webs")?.answer(403, {}); await settled(); }
    };
    page.block = (key) => all(page.body, (node) => node.dataset?.okClientBlock === key)[0];
    page.find = (is, root = page.body) => all(root, is);
    page.links = (root = page.body) => page.find((node) => node.tagName === "A", root).map((a) => [a.getAttribute("href"), a.textContent]);
    page.buttons = (root = page.body) => page.find((node) => node.tagName === "BUTTON", root);
    return page;
  }

  await t.test("the list: my-clients, then the clients of Anuncios and their totals in one read; never Plane", async () => {
    const page = await opened();
    assert.deepEqual(page.urls(), [MINE]);
    await page.answer(MINE, 200, MY);
    assert.deepEqual(page.urls(), [MINE, `${API}/clients`]);
    await page.answer(`${API}/clients`, 200, ADS);
    assert.deepEqual(page.urls(), [MINE, `${API}/clients`, BATCH]);
    await page.answer(BATCH, 200, { schema: "oiksys-ads.clients-totals.v1", clients: [{ client_id: P1, totals: totals(1000, 50) }, { client_id: "cl_norte", totals: totals(400, 8) }, { client_id: OTHER, totals: totals(9, 9) }] });
    assert.equal(page.urls().length, 3);
    assert.equal(page.h1(), "Clientes");
    assert.equal(page.lede(), T.lede, "with figures, the lede keeps its promise of ads");
    assert.equal(page.say(), T.count(3));
    // Sorted by name, each name a link to its page; the figures of who Anuncios reads, the empty cell for the rest.
    // The last column: the same short heading as in Inicio, heard whole and once.
    const change = page.find((node) => node.tagName === "TH" && node.getAttribute("scope") === "col").at(-1);
    assert.deepEqual(change.children.map((span) => [span.textContent, span.getAttribute("aria-hidden"), span.getAttribute("class")]), [[T.cols.changeShort, "true", null], [T.cols.change, null, "ok-sr"]]);
    assert.equal(T.cols.changeShort, ES.inicio.cols.changeShort);
    const rows = page.find((node) => node.tagName === "TR").slice(1);
    assert.deepEqual(rows.map((row) => page.links(row)), [[["/next/clientes/?cliente=cl_sur", "Grupo Sur"]], [["/next/clientes/?cliente=cl_norte", "Norte"]], [["/next/clientes/?cliente=cl_zeta", "Zeta"]]]);
    assert.match(rows[0].textContent, /^Grupo Sur1\.000\s€5020,00\s€\+100 % mejor$/);
    assert.match(rows[1].textContent, /^Norte400,00\s€850,00\s€\+100 % mejor$/);
    assert.equal(rows[2].textContent, "Zeta" + T.noAds);
    // The words are visible, not only for screen readers.
    assert.deepEqual(page.find((node) => node.textContent === T.noAds && node.tagName === "SPAN", rows[2]).map((span) => span.getAttribute("class")), ["ok-meta"]);
    assert.equal(page.find((node) => node.attrs.get("colspan") === "4", rows[2]).length, 1);
    assert.ok(!page.body.textContent.includes("Ajeno"));
    assert.equal(page.find((node) => node.tagName === "INPUT").length, 0, "no filter with 12 clients or fewer");
  });

  await t.test("the list: an Anuncios without the batch read is read client by client, only for the clients on the list", async () => {
    const page = await opened();
    await page.answer(MINE, 200, MY);
    await page.answer(`${API}/clients`, 200, ADS);
    await page.answer(BATCH, 405, {});
    assert.deepEqual(page.urls().slice(3), [`${API}/clients/${P1}/totals?period=last_30_days`, `${API}/clients/cl_norte/totals?period=last_30_days`]);
    await page.answer(`${API}/clients/${P1}/totals?period=last_30_days`, 200, totals(10, 1));
    await page.answer(`${API}/clients/cl_norte/totals?period=last_30_days`, 503, {});
    // A client without an answer is named, and its row says so; nothing shows as zero.
    assert.ok(page.body.textContent.includes(T.failed(["Norte"])));
    assert.equal(page.find((node) => node.tagName === "TR")[2].textContent, "Norte" + T.noAnswer);
    assert.equal(page.find((node) => node.textContent === T.noAnswer && node.tagName === "SPAN")[0].getAttribute("class"), "ok-meta");
  });

  await t.test("a directory-only client opens its reference without asking any application", async () => {
    const direct = mine({ id: "cl_norte", name: "Norte", plane_project_id: null, directory_only: true });
    const list = await opened();
    await list.answer(MINE, 200, direct);
    assert.deepEqual(list.urls(), [MINE]);
    assert.deepEqual(list.links(), [["/next/clientes/?cliente=cl_norte", "Norte"]]);
    const client = await opened("?cliente=cl_norte");
    await client.answer(MINE, 200, direct);
    assert.deepEqual(client.urls(), [MINE]);
    assert.equal(client.h1(), "Norte");
    assert.equal(client.body.textContent, ES.local.reference + "cl_norte");
  });

  await t.test("the list: Anuncios denies, or does not answer", async () => {
    const denied = await opened();
    await denied.answer(MINE, 200, MY);
    await denied.answer(`${API}/clients`, 403, {});
    assert.deepEqual(denied.find((node) => node.tagName === "TH").map((th) => th.textContent), [T.cols.client], "no figure columns at all");
    assert.deepEqual(denied.find((node) => node.tagName === "TD").map((td) => td.textContent), ["Grupo Sur", "Norte", "Zeta"], "a name with no figures is a cell, not a row header");
    assert.equal(denied.buttons().length, 0);
    // Why there are no figures, and whom to ask: today's sentence, then the names. No count of what is not seen.
    assert.ok(denied.body.textContent.includes(fill(T.adsDenied)) && !denied.body.textContent.includes(T.noneWithAds));
    await denied.answer("/api/bff/v1/administrators", 200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana Ruiz" }] });
    assert.ok(denied.body.textContent.includes(T.adsDeniedNamed.replace("{who}", "Ana Ruiz")));
    // No figures, no period: the line about the 30 days goes with them.
    const period = (page) => page.find((node) => node.textContent === T.period)[0];
    assert.equal(period(denied).hidden, true);
    const down = await opened();
    await down.answer(MINE, 200, MY);
    await down.answer(`${API}/clients`, 503, {});
    assert.ok(down.body.textContent.includes(T.adsDown));
    assert.equal(period(down).hidden, false, "Anuncios down: «Reintentar» brings the figures of that period");
    // Anuncios down as a whole: said once, in the alert; the rows say nothing more.
    assert.deepEqual(down.find((node) => node.tagName === "TR").slice(1).map((row) => row.textContent), ["Grupo Sur", "Norte", "Zeta"]);
    assert.equal(down.body.textContent.split(T.noAnswer).length, 1);
    // «Reintentar» asks Anuncios again, never the list.
    down.buttons()[0].fire("click");
    await settled();
    assert.deepEqual(down.urls(), [MINE, `${API}/clients`, `${API}/clients`]);
  });

  await t.test("the list: when Anuncios answers and no client has figures, no figure columns and one line says why", async () => {
    const page = await opened();
    await page.answer(MINE, 200, MY);
    await page.answer(`${API}/clients`, 200, ADS);
    await page.answer(BATCH, 200, { schema: "oiksys-ads.clients-totals.v1", clients: [{ client_id: P1, totals: { groups: [] } }, { client_id: "cl_norte", totals: { groups: [] } }] });
    assert.deepEqual(page.find((node) => node.tagName === "TH").map((th) => th.textContent), [T.cols.client]);
    assert.ok(page.body.textContent.includes(T.noneWithAds) && !page.body.textContent.includes(T.noAds) && !page.body.textContent.includes(fill(T.adsDenied)));
    assert.equal(page.find((node) => node.textContent === T.period)[0].hidden, true);
  });

  await t.test("the list: its own failures and the empty list", async () => {
    for (const [status, body, text] of [[404, {}, T.states.down[0]], [503, {}, T.states.down[0]], [200, { clients: [] }, T.states.down[0]]]) {
      const page = await opened();
      await page.answer(MINE, status, body);
      assert.ok(fill(page.body.textContent).startsWith(text), `${status}: ${page.body.textContent}`);
      assert.deepEqual(page.urls(), [MINE], String(status));
      assert.equal(page.buttons().length, 1, String(status));
      page.buttons()[0].fire("click");
      await settled();
      assert.deepEqual(page.urls(), [MINE, MINE]);
    }
    // 403: the page is the team's, and it says who to ask, as every other denial: today's sentence, then the names.
    const denied = await opened();
    await denied.answer(MINE, 403, {});
    assert.equal(fill(denied.body.textContent), fill(T.states.denied.join("")));
    assert.deepEqual([denied.urls(), denied.buttons().length], [[MINE, "/api/bff/v1/administrators"], 0]);
    await denied.answer("/api/bff/v1/administrators", 200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana Ruiz" }, { name: "Luis Pardo" }] });
    assert.equal(fill(denied.body.textContent), fill(T.states.denied[0] + T.states.deniedNamed.replace("{who}", "Ana Ruiz o Luis Pardo")));
    const empty = await opened();
    await empty.answer(MINE, 200, mine());
    assert.equal(empty.body.textContent, fill(T.states.empty.join("")));
    assert.equal(empty.lede(), T.ledeNoAds, "no client, no figures: the lede does not promise ads");
    assert.deepEqual(empty.urls(), [MINE, "/api/bff/v1/administrators"], "no Anuncios read for nobody; who administers, to ask");
    await empty.answer("/api/bff/v1/administrators", 200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana Ruiz" }, { name: "Luis Pardo" }] });
    assert.equal(empty.body.textContent, T.states.empty[0] + T.states.emptyNamed.replace("{who}", "Ana Ruiz o Luis Pardo"));
    // Without Plane there is no Anuncios, CRM or Plane to speak of: a client appears when somebody gives access to it.
    const alone = await opened("", { ...SESSION, installed: { plane: false, correo: false, vault: false } });
    await alone.answer(MINE, 200, mine([]));
    assert.equal(alone.body.textContent, fill(T.states.empty[0] + ES.local.noClients));
    await alone.answer("/api/bff/v1/administrators", 200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ name: "Ana Ruiz" }] });
    assert.equal(alone.body.textContent, T.states.empty[0] + ES.local.noClientsNamed.replace("{who}", "Ana Ruiz"));
    assert.doesNotMatch(alone.body.textContent, /Anuncios|CRM|Plane/);
  });

  await t.test("the list: with Plane membership unknown, one line says a client may be missing; the list stays", async () => {
    const partial = { ...MY, plane_membership_known: false };
    const down = await opened();
    await down.answer(MINE, 200, partial);
    assert.ok(down.body.textContent.startsWith(T.planeDown + T.tableName));
    assert.deepEqual(down.urls(), [MINE, `${API}/clients`], "the list goes on as always");
    const unlinked = await opened("", { ...SESSION, plane_connected: false, plane_connectable: true });
    await unlinked.answer(MINE, 200, { ...partial, clients: [] });
    // Without a Plane link: what may be missing, and the way to connect (this line is the only place that says it).
    assert.equal(unlinked.body.textContent, T.planeMissing + " " + ES.planeLink.connect + fill(T.states.empty.join("")));
    assert.deepEqual(unlinked.links(), [["/auth/plane/connect?next=%2Fnext%2Fclientes%2F", ES.planeLink.connect]]);
    const askAdmin = await opened("", { ...SESSION, plane_connected: false, plane_connectable: false });
    await askAdmin.answer(MINE, 200, { ...partial, clients: [] });
    assert.deepEqual([askAdmin.body.textContent, askAdmin.links()], [T.planeMissing + fill(T.states.empty.join("")), []]);
    // The page's status line is the only one that announces.
    assert.equal(unlinked.find((node) => node.getAttribute("role") === "status").length, 0);
    for (const known of [true, undefined]) {
      const quiet = await opened();
      await quiet.answer(MINE, 200, { ...MY, ...(known === undefined ? {} : { plane_membership_known: known }) });
      assert.ok(!quiet.body.textContent.includes(T.planeDown) && !quiet.body.textContent.includes(T.planeMissing), String(known));
    }
  });

  await t.test("the list: a filter box only past twelve clients, saying how many are shown", async () => {
    const many = mine(...Array.from({ length: 13 }, (_, i) => ({ id: `cl_c${i}`, name: `Cliente ${String.fromCharCode(65 + i)}`, plane_project_id: null })));
    const page = await opened();
    await page.answer(MINE, 200, many);
    const [field] = page.find((node) => node.tagName === "INPUT");
    assert.ok(field);
    field.value = "cliente b";
    field.fire("input");
    assert.equal(page.find((node) => node.tagName === "TR").length, 2);
    assert.equal(page.say(), T.shown(1, 13));
    // The filter is in the address, replacing the entry (not one per letter); emptied, it leaves the address.
    assert.deepEqual(written, [["replace", "/next/clientes/?buscar=cliente+b"]]);
    field.value = ""; field.fire("input");
    assert.deepEqual([written.at(-1), page.find((node) => node.tagName === "TR").length], [["replace", "/next/clientes/"], 14]);
    // A shared link opens the list already filtered, and says how many it shows.
    const shared = await opened("?buscar=cliente%20d");
    await shared.answer(MINE, 200, many);
    assert.equal(shared.find((node) => node.tagName === "INPUT")[0].value, "cliente d");
    assert.deepEqual([shared.find((node) => node.tagName === "TR").length, shared.say(), written], [2, T.shown(1, 13), []]);
  });

  // If the list were filtered by the whole text while the address kept eighty characters, the shared address would show
  // other clients than the page it was copied from.
  await t.test("the list: a text past the limit filters by what the address carries, and the shared address shows the same", async () => {
    const many = mine(...Array.from({ length: 13 }, (_, i) => ({ id: `cl_c${i}`, name: `Cliente ${String.fromCharCode(65 + i)}`, plane_project_id: null })));
    const page = await opened();
    await page.answer(MINE, 200, many);
    const [field] = page.find((node) => node.tagName === "INPUT");
    assert.equal(field.getAttribute("maxlength"), "80");
    // 82 characters (pasted by a script: the field itself takes no more than 80): the first 80 match one client, the whole text none.
    field.value = "cliente b" + " ".repeat(71) + "zz";
    field.fire("input");
    const here = [page.find((node) => node.tagName === "TR").length, page.say()], [, address] = written.at(-1);
    assert.deepEqual([here, address], [[2, T.shown(1, 13)], "/next/clientes/?buscar=cliente+b"]);
    const shared = await opened(address.slice(address.indexOf("?")));
    await shared.answer(MINE, 200, many);
    assert.deepEqual([shared.find((node) => node.tagName === "TR").length, shared.say()], here);
  });

  // If the answer of the period before arrived after the one of the period chosen and replaced it, the address and the
  // selector would say «Este mes» over the figures and the dates of last month.
  await t.test("a period chosen while another is being read: the late answer of the one before is dropped, in Anuncios and in the CRM", async () => {
    const page = await opened("?cliente=cl_sur&periodo=last_month");
    await page.answer(MINE, 200, MY);
    const old = page.urls().filter((url) => url.includes("period=custom"));
    assert.equal(old.length, 3);
    const select = page.find((node) => node.tagName === "SELECT")[0];
    select.value = "month"; select.fire("change");
    await settled();
    const dated = (value, from, to) => { value.groups[0].period = { from, to }; return value; };
    const crm = (from, to, amount) => ({ ...costCRM(), from, to, spend: { amount, currency: "EUR", reason: null } });
    // The period chosen answers first; then the one before, late.
    await page.answer(`${API}/clients/cl_sur/totals?period=month`, 200, dated(totals(900, 30), "2026-11-01", "2026-11-17"));
    await page.answer(`${API}/clients/cl_sur/crm?period=month`, 200, crm("2026-11-01", "2026-11-17", "900"));
    const shown = () => [page.block("ads").textContent, page.block("crm").textContent, page.block("attention").textContent];
    await page.answer(looks("cl_sur", "period=month"), 200, NO_ADS);
    const current = shown();
    assert.match(current[0], /Este mes · 1 nov/);
    assert.match(current[0], /900,00\s€/);
    // The blocks that do not follow the period answer too: from here only the reads of the period before are out.
    await page.answer(PLAN, 200, { schema_version: "nexo-planificador.v1", month, current: [], previous: [], next_cursor: {} });
    await page.answer(STUDIO, 200, { schema_version: "nexo-estudio.v1", pending: [], to_review: [], next_cursor: {} });
    // The reads of the period before are still out: the page is not done yet.
    const loading = page.say();
    assert.equal(loading, T.loading);
    await page.answer(old[0], 200, dated(totals(200, 10), "2026-10-01", "2026-10-31"));
    assert.equal(page.say(), loading, "one read is still out");
    await page.answer(old[1], 200, PHONE.ads);
    assert.equal(page.say(), loading, "one read is still out");
    await page.answer(old[2], 200, crm("2026-10-01", "2026-10-31", "200"));
    assert.deepEqual(shown(), current);
    // The last read out was an overtaken one: the status is still decided, with the outcomes of the period chosen.
    const done = page.say();
    assert.equal(done, T.done("Grupo Sur"));
    assert.ok(!page.block("ads").textContent.includes("200,00") && !page.block("ads").textContent.includes("oct"));
    assert.ok(!page.block("crm").textContent.includes("oct"));
    assert.equal(select.value, "month");
    // The same with a failure that arrives late: it does not take the block down.
    select.value = "last_90_days"; select.fire("change");
    await settled();
    const older = page.urls().filter((url) => url.includes("period=custom")).slice(-3);
    location.search = "?cliente=cl_sur&periodo=month";
    page.window.popstate({ type: "popstate" });
    await settled();
    await page.answer(`${API}/clients/cl_sur/totals?period=month`, 200, dated(totals(900, 30), "2026-11-01", "2026-11-17"));
    await page.answer(`${API}/clients/cl_sur/crm?period=month`, 200, crm("2026-11-01", "2026-11-17", "900"));
    await page.answer(looks("cl_sur", "period=month"), 200, NO_ADS);
    assert.equal(page.say(), loading);
    for (const url of older) await page.answer(url, 503, {});
    assert.deepEqual(shown(), current);
    assert.equal(page.say(), done, "a late failure of an overtaken read is not «partly»");
    assert.equal(page.buttons(page.block("ads")).length, 0, "no «Reintentar» from the read that was overtaken");
  });

  await t.test("the tables take their phone form: each figure named after its column, in a box the frame's helper makes", async () => {
    const page = await opened();
    await page.answer(MINE, 200, MY);
    await page.answer(`${API}/clients`, 200, ADS);
    await page.answer(BATCH, 200, { schema: "oiksys-ads.clients-totals.v1", clients: [{ client_id: P1, totals: totals(1000, 50) }] });
    const [table] = page.find((node) => node.tagName === "TABLE");
    assert.deepEqual([table.getAttribute("class"), table.getAttribute("role"), table.parent.getAttribute("role"), table.parent.getAttribute("tabindex")], ["ok-table is-rows", "table", "group", "0"]);
    const labels = page.find((node) => node.tagName === "TD" && node.hasAttribute("data-ok-label")).map((cell) => cell.getAttribute("data-ok-label"));
    assert.deepEqual(labels.slice(0, 4), [T.cols.spend, T.cols.leads, T.cols.cpl, T.cols.changeShort]);
    // A row with no figures is a sentence across the columns: it has no column name.
    assert.ok(page.find((node) => node.tagName === "TD" && node.hasAttribute("colspan")).every((cell) => !cell.hasAttribute("data-ok-label")));
  });

  await t.test("a client: one read per block, each to its owner; the Plane blocks only with its project", async () => {
    const page = await opened("?cliente=cl_sur");
    assert.deepEqual(page.urls(), [MINE]);
    await page.answer(MINE, 200, MY);
    assert.deepEqual(page.urls(), [MINE, TOTALS, LOOK, CRM, "/api/webs", PLAN, STUDIO]);
    assert.equal(page.h1(), "Grupo Sur");
    assert.equal(fill(document.title), "Grupo Sur · Clientes · OikSys");
    assert.equal(document.querySelector("[data-ok-clients-crumb]").hidden, false);
    const north = await opened("?cliente=cl_norte");
    await north.answer(MINE, 200, MY);
    assert.deepEqual(north.urls(), [MINE, `${API}/clients/cl_norte/totals?period=last_30_days`, looks("cl_norte", "period=last_30_days"), `${API}/clients/cl_norte/crm?period=last_30_days`]);
    assert.ok(north.body.textContent.includes(T.noPlane));
  });

  await t.test("the period is shared by the owner queries; changing it writes the address and reads only those three again; Back returns", async () => {
    const page = await opened("?cliente=cl_sur&periodo=month");
    await page.answer(MINE, 200, MY);
    assert.ok(page.urls().includes(`${API}/clients/cl_sur/totals?period=month`));
    assert.ok(page.urls().includes(`${API}/clients/cl_sur/crm?period=month`) && page.urls().includes(looks("cl_sur", "period=month")));
    const select = page.find((node) => node.tagName === "SELECT")[0];
    assert.equal(select.value, "month");
    assert.equal(select.children.length, CLIENT_PERIODS.length);
    const before = page.urls().length;
    select.value = "last_month"; select.fire("change");
    await settled();
    // One more entry in the history, no navigation, and only what follows the period is asked again.
    assert.deepEqual([written, page.went], [[["push", "/next/clientes/?cliente=cl_sur&periodo=last_month"]], []]);
    const again = page.urls().slice(before);
    assert.equal(again.length, 3);
    for (const [i, read] of ["totals", "ads", "crm"].entries()) assert.ok(again[i].startsWith(`${API}/clients/cl_sur/${read}?period=custom&from=`), again.join(" "));
    assert.equal(page.say(), T.loading);
    // The same period again adds nothing.
    select.fire("change");
    assert.equal(written.length, 1);
    // Back: the address of before, the selector as it was and the reads of that period.
    location.search = "?cliente=cl_sur&periodo=month";
    page.window.popstate({ type: "popstate" });
    await settled();
    assert.equal(select.value, "month");
    assert.deepEqual(page.urls().slice(before + 3), [`${API}/clients/cl_sur/totals?period=month`, looks("cl_sur", "period=month"), `${API}/clients/cl_sur/crm?period=month`]);
    // The default period leaves the address; Back to the list or to another client reads the page whole.
    select.value = "last_30_days"; select.fire("change");
    assert.deepEqual(written.at(-1), ["push", "/next/clientes/?cliente=cl_sur"]);
    location.search = "";
    page.window.popstate({ type: "popstate" });
    assert.deepEqual(page.went, ["reload"]);
  });

  await t.test("CRM renders without Ads, then adds certified costs when matching Ads arrives", async () => {
    const page = await opened("?cliente=cl_sur"); await page.answer(MINE, 200, MY);
    await page.answer(CRM, 200, costCRM());
    const headings = () => page.find(n => n.tagName === "TH" && n.attrs.get("scope") === "col", page.block("crm")).map(n => n.textContent);
    assert.equal(headings().length, 4);
    await page.answer(TOTALS, 200, windowTotals());
    assert.deepEqual(headings().slice(4), [T.crm.cols.cpl, T.crm.cols.cpa, T.crm.cols.cps]);
    assert.match(page.block("crm").textContent, /600,00\s€/);
    assert.ok(page.block("ads").textContent.includes("1 oct – 31 oct 2026"));
    for (const key of ["ads", "crm"]) {
      const block = page.block(key), text = T.readPeriod(T.periods.last_30_days, "1 oct – 31 oct 2026", T[key].source);
      assert.equal(block.textContent.split(T.periods.last_30_days).length - 1, 1);
      assert.equal(page.find(n => n.tagName === "P" && n.textContent === text, block).length, 1);
    }
  });

  await t.test("Webs: only linked published webs, each opening its own Webs screen; denial, empty and 404 omit", async () => {
    const page = await opened("?cliente=cl_sur", SESSION, true); await page.answer(MINE, 200, MY);
    await page.answer("/api/webs", 200, { webs: [{ slug: "live", name: "Live", project_id: P1 }, { slug: "draft", name: "Draft", project_id: P1 }, { slug: "other", name: "Other", project_id: OTHER }] });
    assert.ok(!page.urls().some(url => url.includes("/other/")));
    await page.answer("/api/webs/live/versions", 200, { versions: [{ label: "v1" }] });
    await page.answer("/api/webs/draft/versions", 200, { versions: [] });
    assert.deepEqual(page.links(page.block("webs")), [[`${PAGES.webs}?web=live`, "Live"], [PAGES.webs, T.webs.open]]);
    for (const [status, body] of [[403, {}], [404, {}], [200, { webs: [] }]]) {
      const empty = await opened("?cliente=cl_sur", SESSION, true); await empty.answer(MINE, 200, MY); await empty.answer("/api/webs", status, body);
      assert.equal(empty.block("webs").hidden, true);
    }
    const down = await opened("?cliente=cl_sur", SESSION, true); await down.answer(MINE, 200, MY); await down.answer("/api/webs", 503, {});
    assert.ok(down.block("webs").textContent.includes(T.webs.down));
    down.buttons(down.block("webs"))[0].fire("click"); await settled(); assert.equal(down.urls().at(-1), "/api/webs");
    assert.ok(!down.urls().some(url => url.includes("reception")));
  });

  await t.test("Plan renders client links only after its independent registry read, with no UUID in the link", async () => {
    const copy = await tempDir(t, "frame-client-plan-"); await copyScripts(dist, copy);
    const page = fakePage({ session: SESSION }), host = document.querySelector("[data-ok-plan]");
    host.dataset.okPlane = "https://plane.example";
    await import(pathToFileURL(join(copy, "_frame/v1/plan.js")).href); await settled();
    const read = (prefix) => page.asked.find(r => r.url.startsWith(prefix));
    const row = (project_id) => ({ project_id, vehicle: { brand: "Brand", model: "Model" }, work_item: { id: project_id, name: "Piece" }, state: { group: "started" } });
    read("/api/sections/planner").answer(200, { schema_version: "nexo-planificador.v1", month, previous_month: "2026-10", projects: [{ project: { id: P1, name: "Grupo Sur" } }, { project: { id: OTHER, name: "Other" } }], current: [row(P1), row(OTHER)], previous: [], next_cursor: {} }); await settled();
    const board = host.querySelector("[data-ok-plan-board]");
    assert.equal(all(board, n => n.tagName === "A").length, 0);
    read(MINE).answer(200, MY); await settled();
    assert.deepEqual(all(board, n => n.tagName === "A").map(n => [n.getAttribute("href"), n.textContent]), [["/next/clientes/?cliente=cl_sur", "Grupo Sur"]]);
  });

  await t.test("a client that is not on the list, malformed or repeated: one state, no read, nothing of the address", async () => {
    for (const search of ["?cliente=cl_ajeno", "?cliente=cl_%3Cb%3Ehola", "?cliente=cl_sur&cliente=cl_sur", "?cliente=" + P1]) {
      const page = await opened(search);
      await page.answer(MINE, 200, MY);
      assert.deepEqual(page.urls(), [MINE], search);
      assert.equal(page.body.textContent, T.states.unknown.join("") + T.list, search);
      assert.deepEqual(page.links(), [[PAGES.clients, T.list]]);
      assert.equal(page.h1(), "Clientes");
    }
  });

  await t.test("each block: ready, empty, omitted and failed, alone", async () => {
    const page = await opened("?cliente=cl_sur");
    await page.answer(MINE, 200, MY);
    await page.answer(TOTALS, 200, totals(1200, 40));
    await page.answer(LOOK, 200, NO_ADS);
    await page.answer(CRM, 200, { schema: "oiksys-ads.crm.v1", status: "ok", from: "2026-10-13", to: "2026-11-11", sources: [{ provider: "crm-north", counts: { leads_total: 30, appointments_total: 9, sales_total: null } }, { provider: "crm-south", source_name: "Web", complete: false, counts: { leads_total: 4, appointments_total: 1, sales_total: 0 } }] });
    await page.answer(PLAN, 200, { schema_version: "nexo-planificador.v1", month, current: [{ work_item: { id: "1" }, state: { group: "completed" } }, { work_item: { id: "2" }, state: { group: "started" }, ads: { active: 1 }, offer: { state: "available", expired: true } }], previous: [], next_cursor: {} });
    // The status line says «loading» until every block has answered, then whether something did not.
    assert.equal(page.say(), T.loaded("Grupo Sur"));
    await page.answer(STUDIO, 503, {});
    assert.equal(page.say(), T.partly("Grupo Sur"));
    const ads = page.block("ads"), crm = page.block("crm"), plan = page.block("plan"), studio = page.block("studio");
    assert.match(ads.textContent, /Leads40\+100 % mejorGasto1\.200\s€\+100 %Coste por lead30,00\s€±0 %Abrir en Anuncios$/);
    assert.deepEqual(page.links(ads), [["/anuncios/?cliente=cl_sur", T.ads.open]]);
    assert.ok(crm.textContent.includes("crm-north309—" + T.crm.noValue) && crm.textContent.includes("crm-south · Web · " + T.crm.incomplete + "410") && crm.textContent.includes(T.crm.apart));
    assert.match(plan.textContent, new RegExp(`${T.plan.pieces}2${T.plan.published}1${T.plan.alerts}1`));
    // The CRM answer brings its dates: they are on the page (and on paper). Anuncios' totals bring none to show.
    assert.ok(crm.textContent.includes(T.readPeriod(T.periods.last_30_days, "13 oct – 11 nov 2026", T.crm.source)));
    // On paper the «Abrir …» line of each block goes (frame.css, print): each is marked for it.
    for (const block of [ads, crm, plan, studio]) assert.equal(page.find((node) => node.attrs?.has("data-ok-client-open"), block).map((node) => node.textContent).length, 1);
    assert.deepEqual(page.links(plan), [[PAGES.plan, T.plan.open]]);
    // Plane did not answer: the block says so, with «Reintentar», and only that block asks again.
    assert.ok(studio.textContent.includes(T.studio.down));
    assert.equal(page.buttons().length, 1);
    page.buttons()[0].fire("click");
    await settled();
    assert.deepEqual(page.urls().slice(7), [STUDIO]);
    await page.answer(STUDIO, 200, { schema_version: "nexo-estudio.v1", pending: [1, 2, 3, 4, 5, 6].map((n) => ({ work_item: { name: `P${n}`, href: `/demo/browse/${n}/` } })), to_review: [], next_cursor: {} });
    assert.equal(page.links(studio).length, 6, "five pieces and the way to Piezas");
    assert.deepEqual(page.links(studio)[0], ["https://plane.example/demo/browse/1/", "P1 " + T.studio.newTab]);
    assert.ok(studio.textContent.includes(T.studio.more(1)) && studio.textContent.includes(T.studio.review + T.studio.none));
    // Empty is not a failure; what was not read is never zero.
    const quiet = await opened("?cliente=cl_sur");
    await quiet.answer(MINE, 200, MY);
    await quiet.answer(TOTALS, 200, { groups: [] });
    await quiet.answer(LOOK, 200, NO_ADS);
    assert.ok(quiet.block("attention").textContent.includes(T.attention.empty));
    await quiet.answer(CRM, 200, { schema: "oiksys-ads.crm.v1", status: "no_window", sources: [] });
    await quiet.answer(PLAN, 200, { schema_version: "nexo-planificador.v1", month, current: [], previous: [], next_cursor: {} });
    await quiet.answer(STUDIO, 200, { schema_version: "nexo-estudio.v1", pending: [], to_review: [], next_cursor: {} });
    assert.ok(quiet.block("ads").textContent.includes(T.ads.empty) && quiet.block("crm").textContent.includes(T.crm.why.no_window));
    assert.ok(quiet.block("studio").textContent.includes(T.studio.empty) && quiet.block("plan").textContent.includes(T.plan.empty(monthName(month))));
    assert.ok(!/(^|[^0-9,.])0([^0-9,]|$)/.test(quiet.body.textContent), "no zero anywhere");
    assert.equal(quiet.say(), T.done("Grupo Sur"));
    assert.equal(quiet.buttons().length, 0);
    // Denied by its owner: the block is not there; the others stay.
    const some = await opened("?cliente=cl_sur");
    await some.answer(MINE, 200, MY);
    await some.answer(TOTALS, 403, {});
    await some.answer(LOOK, 403, {});
    await some.answer(CRM, 404, {});
    assert.deepEqual([some.block("ads").hidden, some.block("attention").hidden, some.block("crm").hidden, some.block("plan").hidden], [true, true, true, false]);
  });

  await t.test("what /movil/#cliente said of a client: the days without data, the verdicts and the adverts that ask for a look", async () => {
    const WEEK = clientPeriodOf("?periodo=last_7_days").query, page = await opened("?cliente=cl_sur&periodo=last_7_days");
    await page.answer(MINE, 200, MY);
    await page.answer(`${API}/clients/cl_sur/totals?${WEEK}`, 200, PHONE.totals);
    await page.answer(looks("cl_sur", WEEK), 200, PHONE.ads);
    const ads = page.block("ads"), look = page.block("attention");
    assert.match(ads.textContent, /Leads37.*Gasto812,40\s€.*Coste por lead21,96\s€/);
    assert.equal(page.find((node) => node.attrs?.has("data-ok-coverage"), ads)[0].textContent, "Cifras incompletas: con datos 6 de 7 días.");
    assert.ok(look.textContent.includes("Cara1Vigilar2Pocos datos2En rumbo6Sin analizar1"));
    const rows = page.find((node) => node.tagName === "LI", look).map((row) => row.textContent.replaceAll("\u00a0", " "));
    assert.deepEqual(rows, ["VN · Modelo compacto · Oferta octubreCara 210,00 € de gasto · 70,00 € por lead",
      "Taller · Revisión de invierno con un nombre bastante largoVigilar · Con dudas 96,50 € de gasto · 48,25 € por lead"]);
    assert.ok(look.textContent.includes("Y 1 más en Anuncios."));
    assert.deepEqual(page.links(look), [["/anuncios/?cliente=cl_sur", T.attention.open]]);
    // It fails alone, with its own «Reintentar»; no advert to look at is said, not left empty.
    page.find((node) => node.tagName === "SELECT")[0].value = "month"; page.find((node) => node.tagName === "SELECT")[0].fire("change");
    await settled();
    await page.answer(looks("cl_sur", "period=month"), 503, {});
    assert.deepEqual([look.textContent.includes(T.ads.down), page.buttons(look).length, page.buttons(ads).length], [true, 1, 0]);
    page.buttons(look)[0].fire("click");
    await settled();
    await page.answer(looks("cl_sur", "period=month"), 200, { ...NO_ADS, kpis: { by_verdict: { good: 4 } } });
    assert.ok(look.textContent.includes("En rumbo4" + T.attention.none));
  });

  await t.test("a client with two currencies: each with its figures and its own days without data, and none under the other's", async () => {
    const WEEK = clientPeriodOf("?periodo=last_7_days").query;
    const lines = async (euros) => {
      const page = await opened("?cliente=cl_sur&periodo=last_7_days");
      await page.answer(MINE, 200, MY);
      await page.answer(`${API}/clients/cl_sur/totals?${WEEK}`, 200, twoCurrencies(euros));
      return page.find((node) => ["H3", "DL"].includes(node.tagName) || node.attrs?.has("data-ok-coverage"), page.block("ads"))
        .map((node) => node.textContent.replaceAll("\u00a0", " "));
    };
    const [euroTitle, euroFigures, euroDays, dollarTitle, dollarFigures, dollarDays, ...rest] = await lines(6);
    assert.deepEqual([euroTitle, euroDays, dollarTitle, dollarDays, rest], ["Gasto en EUR", "Cifras incompletas: con datos 6 de 7 días.", "Gasto en USD", "Cifras incompletas: con datos 2 de 7 días.", []]);
    assert.match(euroFigures, /Leads37.*Gasto812,40 €.*Coste por lead21,96 €/);
    assert.match(dollarFigures, /Leads4.*Gasto120,00 US\$.*Coste por lead30,00 US\$/);
    // The larger one is complete: nothing is said of its days.
    const whole = await lines(7);
    assert.deepEqual([whole.length, whole[0], whole[2], whole[4]], [5, "Gasto en EUR", "Gasto en USD", "Cifras incompletas: con datos 2 de 7 días."]);
  });

  await t.test("a page whose blocks are all denied says so; a 401 of the BFF ends the session", async () => {
    const page = await opened("?cliente=cl_norte");
    await page.answer(MINE, 200, MY);
    await page.answer(`${API}/clients/cl_norte/totals?period=last_30_days`, 403, {});
    await page.answer(looks("cl_norte", "period=last_30_days"), 403, {});
    await page.answer(`${API}/clients/cl_norte/crm?period=last_30_days`, 403, {});
    assert.equal(page.body.textContent, T.states.nothing.join("") + T.list);
    assert.equal(page.say(), T.states.nothing[0]);
    const ended = await opened("?cliente=cl_sur");
    await ended.answer(MINE, 200, MY);
    await ended.answer(PLAN, 401, {});
    assert.deepEqual(ended.ended(), signIn("/next/clientes/?cliente=cl_sur"));
    // A 401 of Anuncios is the module's answer, not the end of the portal's session.
    const module = await opened("?cliente=cl_sur");
    await module.answer(MINE, 200, MY);
    await module.answer(TOTALS, 401, {});
    assert.ok(module.block("ads").textContent.includes(T.ads.down));
    assert.equal(module.ended(), null);
  });

  await t.test("409 plane_link_required: one whole state on the page, the Plane blocks out, nothing to retry", async () => {
    const page = await opened("?cliente=cl_sur");
    await page.answer(MINE, 200, MY);
    const need = { error: { code: "plane_link_required", connect: "/auth/plane/connect" } };
    await page.answer(PLAN, 409, need);
    await page.answer(STUDIO, 409, need);
    assert.deepEqual([page.block("plan").hidden, page.block("studio").hidden], [true, true]);
    const states = page.find((node) => node.classes.has("ok-state"));
    assert.equal(states.length, 1);
    assert.equal(states[0].textContent, ES.planeLink.title + ES.planeLink.self + ES.planeLink.connect);
    assert.equal(page.buttons().length, 0);
  });
});
