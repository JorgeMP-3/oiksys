// Inicio as the panel: the rules of «Mi organización», the urgency groups of «Te toca hoy» and quick
// access, decided without DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ORG_BUDGET_MS, ORG_READS, dayOf, orgBlock, orgFold, orgNext, orgQuery, piecesOf } from "../public/_frame/v1/org-model.js";
import { URGENCY, readableReason, urgencyOf, workBlock } from "../public/_frame/v1/work-model.js";
import { opening } from "../public/_frame/v1/pieces-model.js";
import { QUICK_MAX, quickAccess } from "../public/_frame/v1/views-model.js";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import ES from "../public/_frame/v1/es.js";

const ANA = "00000000-0000-4000-8000-00000000000a", BEA = "00000000-0000-4000-8000-00000000000b", CAI = "00000000-0000-4000-8000-00000000000c";
const who = (id, display_name) => ({ id, display_name });
const piece = (id, due_date, ...assignees) => ({ work_item: { id, name: "Pieza " + id }, phase: "producing", due_date, assignees });
const review = (id, ...reviewers) => ({ work_item: { id }, what: "proposal", reviewers });
const answer = (pending, to_review, next_cursor = {}) => ({ schema_version: "nexo-estudio.v2", pending, to_review, performance: [], next_cursor });
const TODAY = "2026-11-17", PAGE = "/next/estudio/";

test("Mi organización: by person, how many open, how many late and how many to review; the total with those late", () => {
  const state = orgFold(null, answer([
    piece("1", "2026-11-10", who(ANA, "Ana")), piece("2", "2026-11-17", who(ANA, "Ana"), who(BEA, "Bea")), piece("3", "2026-11-16", who(BEA, " Bea ")),
    piece("4", null, who(BEA, "Bea")), piece("5", "2026-11-01"), piece("6", "2026-12-01")], [review("7", who(CAI, "Cai")), review("8", who(CAI, "Cai"), who(ANA, "Ana"))]));
  const block = orgBlock(state, { today: TODAY, page: PAGE });
  assert.equal(block.kind, "ready");
  // Due today is not late; with no date, not either. A piece with two people counts once in the total.
  assert.deepEqual(block.totals, { open: 6, late: 3, review: 2 });
  assert.deepEqual(block.partial, { open: false, review: false });
  assert.deepEqual(block.missing, { open: false, review: false });
  // From most late to least; when equal, more open ones; each row leads to Piezas with those of that person.
  assert.deepEqual(block.people, [
    { id: BEA, name: "Bea", open: 3, late: 1, review: 0, href: `${PAGE}?persona=${BEA}` },
    { id: ANA, name: "Ana", open: 2, late: 1, review: 1, href: `${PAGE}?persona=${ANA}` },
    { id: CAI, name: "Cai", open: 0, late: 0, review: 2, href: `${PAGE}?persona=${CAI}` }]);
  assert.deepEqual(block.unassigned, { open: 2, late: 1, review: 0 });
  // Being late wins over the number of open ones.
  const order = orgBlock(orgFold(null, answer([piece("a", "2026-11-01", who(ANA, "Ana")), ...["b", "c", "d"].map((id) => piece(id, "2026-12-01", who(BEA, "Bea")))], [])), { today: TODAY });
  assert.deepEqual(order.people.map((p) => [p.name, p.open, p.late]), [["Ana", 1, 1], ["Bea", 3, 0]]);
  // With no day of today no delay is invented.
  assert.equal(orgBlock(state, { page: PAGE }).totals.late, 0);
  // A person repeated in a piece counts once; with no id there is no link; with no id or name there is no row.
  const odd = orgBlock(orgFold(null, answer([piece("1", "2026-11-01", who(ANA, "Ana"), who(ANA.toUpperCase(), "Ana"), { display_name: "Externa" }, {}, null)], [])), { today: TODAY, page: PAGE });
  assert.deepEqual(odd.people.map((p) => [p.name, p.open, p.late, p.href]), [["Ana", 1, 1, `${PAGE}?persona=${ANA}`], ["Externa", 1, 1, null]]);
  assert.equal(odd.unassigned, null);
  assert.equal(piecesOf(PAGE, "1 OR 1=1"), null);
  assert.equal(piecesOf("", ANA), null);
});

test("Mi organización: the lists come in pages; what is half read is a minimum, never a total", () => {
  // The first answer brings the next page of both lists.
  let state = orgFold(null, answer([piece("1", "2026-11-01", who(ANA, "Ana"))], [review("9", who(BEA, "Bea"))], { pending: "p2", to_review: "r2" }));
  assert.equal(orgQuery(state), "cursor_pending=p2&cursor_to_review=r2");
  assert.deepEqual(orgBlock(state, { today: TODAY }).partial, { open: true, review: true });
  // The second ends «por revisar» and leaves another page of pending ones.
  state = orgFold(state, answer([piece("2", null, who(ANA, "Ana"))], [review("10", who(BEA, "Bea"))], { pending: "p3", to_review: null }));
  assert.equal(orgQuery(state), "cursor_pending=p3");
  // The third was asked for only because of the pending ones: «por revisar» repeats its first page and is not added
  // again.
  state = orgFold(state, answer([piece("3", null, who(ANA, "Ana")), piece("1", "2026-11-01", who(ANA, "Ana"))], [review("9", who(BEA, "Bea"))], {}));
  assert.equal(orgQuery(state), "");
  const block = orgBlock(state, { today: TODAY });
  // Piece 1 came back on another page: it counts once.
  assert.deepEqual([block.totals, block.partial], [{ open: 3, late: 1, review: 2 }, { open: false, review: false }]);
  assert.deepEqual(block.people.map((p) => [p.name, p.open, p.review]), [["Ana", 3, 0], ["Bea", 0, 2]]);
  // A cursor that comes back the same is not asked for again: the list stays incomplete, not in a loop.
  const loop = orgFold(orgFold(null, answer([], [], { pending: "x" })), answer([piece("1", null)], [], { pending: "x" }));
  assert.equal(orgQuery(loop), "");
  assert.deepEqual(orgBlock(loop, { today: TODAY }).partial, { open: true, review: false });
  // A later page that does not arrive well leaves what was read, as a minimum.
  const cut = orgFold(orgFold(null, answer([piece("1", null)], [], { pending: "p2" })), answer({ state: "unavailable" }, []));
  assert.deepEqual([cut.pending.items.length, orgQuery(cut), orgBlock(cut, { today: TODAY }).partial.open], [1, "", true]);
  // An answer that is not of the contract changes nothing: whoever calls keeps what they had.
  assert.equal(orgFold(state, { schema_version: "otro", pending: [] }), null);
  assert.equal(orgFold(null, null), null);
  assert.ok(ORG_READS >= 1 && ORG_READS <= 5, "few reads per load of Inicio");
  // The first page waits as long as the page of Estudio; the following ones, only within the time limit and what is
  // left of it.
  assert.equal(orgNext(0, 0), 65_000);
  assert.deepEqual([orgNext(1, 500), orgNext(1, ORG_BUDGET_MS - 200), orgNext(1, ORG_BUDGET_MS), orgNext(2, 60_000)], [ORG_BUDGET_MS - 500, 1_000, null, null]);
  assert.deepEqual([orgNext(ORG_READS - 1, 10) != null, orgNext(ORG_READS, 10)], [true, null]);
  assert.ok(ORG_BUDGET_MS <= 10_000, "Inicio does not wait for a long team");
});

test("Mi organización: a list that does not arrive is unknown, never zero; empty and down are different", () => {
  assert.deepEqual(orgBlock(null, { today: TODAY }), { kind: "down" });
  assert.deepEqual(orgBlock(orgFold(null, answer({ state: "unavailable" }, { error: "x" })), { today: TODAY }), { kind: "down" });
  assert.deepEqual(orgBlock(orgFold(null, answer([], [])), { today: TODAY }), { kind: "empty" });
  // The lists also arrive as { items } (nexo-estudio.v1).
  assert.equal(orgBlock(orgFold(null, { schema_version: "nexo-estudio.v1", pending: { items: [piece("1", null)] }, to_review: { items: [] } }), { today: TODAY }).totals.open, 1);
  // Only «por revisar»: the open ones and the late ones are not known, and do not come out as zero, neither in the
  // total nor by person.
  const half = orgBlock(orgFold(null, answer({ state: "unavailable" }, [review("1", who(ANA, "Ana"))])), { today: TODAY });
  assert.deepEqual([half.kind, half.totals, half.missing], ["ready", { open: null, late: null, review: 1 }, { open: true, review: false }]);
  assert.deepEqual(half.people.map((p) => [p.open, p.late, p.review]), [[null, null, 1]]);
  // With no pieces in the list that arrived, but with the other missing: it is not «empty».
  assert.equal(orgBlock(orgFold(null, answer([], { state: "unavailable" })), { today: TODAY }).kind, "ready");
  // What nobody has follows the same rule: a list that did not arrive is not zero.
  assert.deepEqual(orgBlock(orgFold(null, answer([piece("1", null)], { state: "unavailable" })), { today: TODAY }).unassigned, { open: 1, late: 0, review: null });
  // An empty list with more pages is not «empty» either.
  assert.equal(orgBlock(orgFold(null, answer([], [], { pending: "p2" })), { today: TODAY }).kind, "ready");
  assert.match(dayOf(new Date("2026-11-17T12:00:00Z")), /^2026-11-1[678]$/);
});

test("Te toca hoy: grouped by urgency with the dates the read already brings", () => {
  const when = { today: "2026-11-17" };   // Tuesday
  assert.deepEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-22", "2026-11-23", null, "mañana", "2026-02-30"].map((date) => urgencyOf(date, when)),
    ["late", "today", "week", "week", "later", "undated", "undated", "undated"]);
  // On a Sunday the week ends today: tomorrow is already «más adelante».
  assert.deepEqual(["2026-11-22", "2026-11-23"].map((date) => urgencyOf(date, { today: "2026-11-22" })), ["today", "later"]);
  // An instant counts by its day in the time zone of the plan.
  assert.equal(urgencyOf("2026-11-16T23:30:00+00:00", { today: "2026-11-17", timeZone: "Europe/Madrid" }), "today");
  assert.equal(urgencyOf("2026-11-16T22:30:00+00:00", { today: "2026-11-17", timeZone: "Europe/Madrid" }), "late");
  assert.equal(urgencyOf("2026-11-16T12:30:00+00:00", { today: "2026-11-17", timeZone: "Pacific/Auckland" }), "today");
  assert.equal(urgencyOf("2026-11-17T12:30:00+00:00", { today: "2026-11-17", timeZone: "Pacific/Honolulu" }), "today");
  assert.equal(urgencyOf("2026-11-17T09:30:00+00:00", { today: "2026-11-17", timeZone: "Pacific/Honolulu" }), "late");
  assert.equal(urgencyOf("2026-11-16T22:30:00+00:00", { today: "2026-11-17", timeZone: "No/Existe" }), urgencyOf("2026-11-16T22:30:00+00:00", { today: "2026-11-17" }));
  // Without the day of the plan, that of `now`.
  assert.equal(urgencyOf("2026-11-17", { now: new Date("2026-11-17T10:00:00Z"), timeZone: "UTC" }), "today");

  // The day is that of the plan (`day`), not that of the clock of whoever is looking.
  const item = (title, date, section = "hoy") => ({ title, reason: "x", href: null, urgent: false, scope: "own", date, source: { section } });
  const plan = { schema_version: "nexo-plan.v1", state: "available", day: "2026-03-10", timezone: "Europe/Madrid", more: false, sources: { hoy: { state: "available" } },
    items: [item("hoy 1", "2026-03-10"), item("tarde 1", "2026-03-03"), item("semana", "2026-03-13"), item("sin fecha", null), item("tarde 2", "2026-03-09T08:00:00+00:00", "recepcion"),
      item("luego", "2026-04-01"), item("jev de ayer", "2026-03-09", "hoy-jev"), item("la octava", "2026-03-01")] };
  const block = workBlock(plan, { seesPaid: true, plane: "https://plane.example", workspace: "demo", now: new Date("2026-06-01T10:00:00Z") });
  // The same seven, not one more; within each group, the order of the BFF.
  assert.equal(block.rows.length, 7);
  assert.deepEqual(block.groups.map((group) => [group.key, group.rows.map((row) => row.title)]),
    [["late", ["tarde 1"]], ["today", ["hoy 1", "tarde 2", "jev de ayer"]], ["week", ["semana"]], ["later", ["luego"]], ["undated", ["sin fecha"]]]);
  assert.deepEqual(block.groups.flatMap((group) => group.rows).toSorted((a, b) => a.title.localeCompare(b.title)), block.rows.toSorted((a, b) => a.title.localeCompare(b.title)));
  // Only a delivery date gives a delay: what came into Recepción yesterday or what Jev warned of is for today, and
  // still says «ayer».
  const arrived = workBlock({ ...plan, day: "2026-03-10", items: [item("mensaje", "2026-03-09", "recepcion"), item("oferta", "2026-03-09", "paid")] }, { seesPaid: true, plane: "", workspace: "", now: new Date("2026-03-10T10:00:00Z") });
  assert.deepEqual(arrived.groups.map((group) => [group.key, group.rows.map((row) => [row.title, row.date.text])]), [["late", [["oferta", "Ayer"]]], ["today", [["mensaje", "Ayer"]]]]);
  // What the person does not see goes into no group.
  const paid = { ...plan, items: [item("jev", "2026-03-03", "hoy-jev"), item("mía", "2026-03-10")] };
  assert.deepEqual(workBlock(paid, { seesPaid: false, plane: "", workspace: "" }).groups.map((group) => group.key), ["today"]);
  // Each group has its name.
  assert.deepEqual(Object.keys(ES.inicio.work.groups), URGENCY);
});

test("Te toca hoy: the dates inside the reason are read like those of the row, in the time zone of the plan", () => {
  const madrid = { timeZone: "Europe/Madrid" };
  assert.equal(readableReason("Pendiente desde 2026-11-09T10:15:32.873607+00:00. Ha alcanzado 24 horas.", madrid), "Pendiente desde 9 nov 2026, 11:15. Ha alcanzado 24 horas.");
  assert.equal(readableReason("La pieza asignada a ti vence el 2026-06-23.", madrid), "La pieza asignada a ti vence el 23 jun 2026.");
  assert.equal(readableReason("Desde 2026-11-09T10:15Z hasta 2026-11-10", madrid), "Desde 9 nov 2026, 11:15 hasta 10 nov 2026");
  // What is not a valid date stays as it came.
  for (const text of ["Ref. 2026-13-45", "Versión 2026-02-30", "Pieza 12345678", "SALA-93 SEAT leon FR 153,70€"]) assert.equal(readableReason(text, madrid), text);
  // A zone that does not exist must not take «Te toca hoy» down: the day stays, the instant is read in the browser's zone.
  assert.equal(readableReason("Vence el 2026-06-23.", { timeZone: "Europe/Madrd" }), "Vence el 23 jun 2026.");
  assert.match(readableReason("Desde 2026-11-09T10:15:32+00:00.", { timeZone: "Europe/Madrd" }), /^Desde 9 nov 2026, \d{2}:\d{2}\.$/);
  const broken = { schema_version: "nexo-plan.v1", state: "available", day: "2026-11-18", timezone: "Europe/Madrd", sources: { recepcion: { state: "available" } },
    items: [{ title: "Clasifica", reason: "Pendiente desde 2026-11-09T10:15:32+00:00.", urgent: true, date: "2026-11-09", source: { section: "recepcion" } }, { title: "Otra", reason: "Sin fecha.", source: { section: "recepcion" } }] };
  assert.equal(workBlock(broken, { seesPaid: true, plane: "", workspace: "" }).rows.length, 2);
  const plan = { schema_version: "nexo-plan.v1", state: "available", day: "2026-11-18", timezone: "Europe/Madrid", sources: { recepcion: { state: "available" } },
    items: [{ title: "Clasifica", reason: "Pendiente desde 2026-11-09T10:15:32+00:00.", urgent: true, date: "2026-11-09", source: { section: "recepcion" } }] };
  assert.equal(workBlock(plan, { seesPaid: true, plane: "", workspace: "" }).rows[0].reason, "Pendiente desde 9 nov 2026, 11:15.");
});

test("Mi organización: the link of a person is the address Piezas accepts", () => {
  const href = piecesOf(PAGE, ANA.toUpperCase());
  assert.equal(href, `${PAGE}?persona=${ANA}`);
  // Piezas opens with the pieces of that person, not with those of the whole team or with «mías».
  assert.equal(opening(new URL(href, "https://oiksys.example").search).who, ANA);
  assert.equal(opening("").who, "0");
});

test("Accesos rápidos: the first entries of the menu of the view, without Inicio, six at most and with tools", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  const tools = [{ nombre: "ejemplo", titulo: "Ejemplo", ruta: "/m/ejemplo/" }, { nombre: "otra", titulo: "Otra", ruta: "/m/otra/" }];
  const menu = menuFor({ matrix, user: { role: "admin" }, labels: ES.frame.entries, pages: { home: "/next/", clients: "/next/clientes/" }, plane: "https://plane.example", tools });
  const paths = { "tool:t1": "/m/ejemplo/", "tool:t2": "/m/otra/", "tool:gone": "/m/retirada/" };
  const view = (list) => ({ schema: "oiksys-views.v1", source: "chosen", view: { menu: list, inicio: ["quick.access"] } });
  const ids = (list, own = menu, toolPaths = paths) => quickAccess(own, view(list), toolPaths).map((item) => item.id);
  assert.equal(QUICK_MAX, 6);
  // The order of the view, with a tool in the middle; Inicio is not a shortcut even if the view names it anywhere.
  assert.deepEqual(ids(["crm", "home", "tool:t1", "studio"]), ["crm", "m:ejemplo", "studio"]);
  // Each shortcut is the entry of the menu as it is: name, address and icon.
  const [crm, tool] = quickAccess(menu, view(["crm", "tool:t2"]), paths);
  assert.deepEqual([crm.label, crm.href, Boolean(crm.icon)], [ES.frame.entries.crm ?? "CRM", menu.areas.flatMap((area) => area.items).find((item) => item.id === "crm").href, true]);
  assert.deepEqual(tool, { id: "m:otra", label: "Otra", href: "/m/otra/", icon: "apps" });
  // Six at most: the seventh does not come out.
  assert.deepEqual(ids(["home", "plan", "studio", "webs", "ads", "boards", "crm", "results", "tool:t1"]), ["plan", "studio", "webs", "ads", "boards", "crm"]);
  // What the person cannot see, what is unknown, what is repeated and a withdrawn tool take no place: the next one
  // comes in.
  const narrow = menuFor({ matrix, user: { role: "agile" }, labels: ES.frame.entries, tools: [tools[0]] });
  const allowed = new Set([...narrow.top, ...narrow.areas.flatMap((area) => area.items)].map((item) => item.id));
  assert.ok(!allowed.has("plan") && allowed.has("crm"), "the fixture: agile does not see Plan del mes");
  assert.deepEqual(ids(["plan", "nope", "crm", "crm", "tool:gone", "tool:t2", "tool:t1", 7], narrow), ["crm", "m:ejemplo"]);
  // Neither «Clientes» (of the frame) nor Plane (it is not an entry of a view) nor what is in the footer can be chosen.
  assert.deepEqual(ids(["clients", "plane", "administration"]), []);
  // A view that only names Inicio has no shortcuts.
  assert.deepEqual(ids(["home"]), []);
  // With no view that gives an order (the default one, Vistas off, read down): the first of the frame's menu.
  const own = [...menu.top.filter((item) => !["home", "clients"].includes(item.id)), ...menu.areas.flatMap((area) => area.items), ...menu.tools];
  assert.ok(own.length > QUICK_MAX && menu.top.some((item) => item.id === "clients"));
  for (const none of [null, undefined, { source: "builtin", view: { menu: ["crm"], inicio: [] } }, { source: "chosen", view: { menu: "crm" } }])
    assert.deepEqual(quickAccess(menu, none, paths), own.slice(0, QUICK_MAX));
  const few = menuFor({ matrix, user: { role: "agile" }, labels: ES.frame.entries, plane: "https://plane.example", tools });
  const fewQuick = quickAccess(few, null);
  assert.ok(fewQuick.length <= QUICK_MAX && fewQuick.every((item) => item.id !== "home" && item.id !== "clients"));
  // A repeated address comes out once; with no name or no address there is no shortcut; with no menu there is no row.
  assert.equal(quickAccess({ top: [], areas: [{ items: [own[0], own[0], { id: "x", label: "", href: "/x" }, { id: "y", label: "Y" }, null] }], tools: [own[0]] }, null).length, 1);
  for (const empty of [null, {}, { top: [], areas: [], tools: [] }]) assert.deepEqual(quickAccess(empty, null), []);
  assert.deepEqual(quickAccess(null, view(["crm"])), []);
});

test("Inicio: the texts are only in es.js and the mounts use the models", async () => {
  const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");
  const [home, frame, org] = await Promise.all(["public/_frame/v1/inicio.js", "public/_frame/v1/frame.js", "public/_frame/v1/org.js"].map(read));
  for (const text of [ES.inicio.org.title, ES.inicio.quick.title, ES.inicio.notices.title, ES.inicio.work.groups.late]) for (const source of [home, frame, org]) assert.ok(!source.includes(`"${text}"`), text);
  // No more reads than the limit, and whoever receives 403 stays without the block.
  assert.match(org, /timeout = orgNext\(reads, Math\.round\(performance\.now\(\) - started\)\);\n        if \(\(state && !query\) \|\| timeout == null\) break;/);
  // With no shortcuts, the whole block stays hidden; each shortcut carries its icon and its name.
  assert.match(home, /section\.hidden = !list\.length;/);
  assert.match(home, /icon\(ICONS\[item\.icon\]\), el\("span", \{ text: item\.label \}\)/);
  assert.match(frame, /if \(shows\("quick\.access"\)\) mountQuick\(/);
  assert.match(frame, /return quickAccess\(menu, active, await toolPathsFor\(active\)\);/);
  assert.doesNotMatch(org.slice(org.indexOf("export function mountOrg")), /el\("br"\)/);
  assert.match(org, /if \(error\.status === 403\) return refused\(\);\n      need = planeLinkNeeded\(error\);\n    \}\n    if \(mine !== run\) return;\n    host\.setAttribute\("aria-busy", "false"\);\n    if \(need\) return host\.replaceChildren\(planeLinkLine\(need\)\);\n    const block = orgBlock/);
  // A figure that is a minimum says so: «+» in view and «o más» for the screen reader.
  assert.match(org, /value != null && more && el\("span", \{ class: "ok-sr", text: " " \+ o\.orMore \}\)/);
  assert.match(frame, /if \(shows\("org\.work"\)\) mountOrg\(/);
  // The editor of «Mi vista» ticks the shortcuts in the list of the menu, and only if the view shows that block.
  const views = await read("public/_frame/v1/views.js");
  assert.match(views, /row\.title, !written && key === "menu" && row\.quick && d\.inicio\.includes\("quick\.access"\) && el\("span", \{ class: "ok-hint", text: e\.quick \}\)/);
  assert.match(ES.views.editor.menuHint, /Se ven las seis primeras, y las cuatro primeras en la barra del teléfono/);
  assert.ok(!views.includes(`"${ES.views.editor.quick}"`));
});

test("Mi organización: a review that nobody has is said below, so the people and the total add up", () => {
  const block = orgBlock(orgFold(null, { schema_version: "nexo-estudio.v1", pending: [], to_review: [{ work_item: { id: "a" }, reviewers: [{ id: "1", display_name: "Ana" }] }, { work_item: { id: "b" }, reviewers: [] }] }), { today: "2026-12-25" });
  assert.deepEqual([block.totals.review, block.people.reduce((sum, one) => sum + one.review, 0), block.unassigned.review], [2, 1, 1]);
});
