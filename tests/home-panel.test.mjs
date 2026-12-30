// Inicio as the panel: the urgency groups of «Te toca hoy» and quick
// access, decided without DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { URGENCY, readableReason, urgencyOf, workBlock } from "../public/_frame/v1/work-model.js";
import { QUICK_MAX, quickAccess } from "../public/_frame/v1/views-model.js";
import { menuFor } from "../public/_frame/v1/menu-model.js";
import ES from "../public/_frame/v1/es.js";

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

test("Accesos rápidos: the first entries of the menu of the view, without Inicio, six at most and with tools", async () => {
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  const tools = [{ nombre: "ejemplo", titulo: "Ejemplo", ruta: "/m/ejemplo/" }, { nombre: "otra", titulo: "Otra", ruta: "/m/otra/" }];
  const menu = menuFor({ matrix, user: { role: "admin" }, labels: ES.frame.entries, pages: { home: "/next/", clients: "/next/clientes/" }, plane: "https://plane.example", tools });
  const paths = { "tool:t1": "/m/ejemplo/", "tool:t2": "/m/otra/", "tool:gone": "/m/retirada/" };
  const view = (list) => ({ schema: "oiksys-views.v1", source: "chosen", view: { menu: list, inicio: ["quick.access"] } });
  const ids = (list, own = menu, toolPaths = paths) => quickAccess(own, view(list), toolPaths).map((item) => item.id);
  assert.equal(QUICK_MAX, 6);
  // The order of the view, with a tool in the middle; Inicio is not a shortcut even if the view names it anywhere.
  assert.deepEqual(ids(["crm", "home", "tool:t1", "studio"]), ["crm", "m:ejemplo"]);
  // Each shortcut is the entry of the menu as it is: name, address and icon.
  const [crm, tool] = quickAccess(menu, view(["crm", "tool:t2"]), paths);
  assert.deepEqual([crm.label, crm.href, Boolean(crm.icon)], [ES.frame.entries.crm ?? "CRM", menu.areas.flatMap((area) => area.items).find((item) => item.id === "crm").href, true]);
  assert.deepEqual(tool, { id: "m:otra", label: "Otra", href: "/m/otra/", icon: "apps" });
  // Retired pages take no place, and the seventh available shortcut stays out.
  const more = { ...menu, tools: [...menu.tools, { id: "m:third", href: "/m/third/", label: "Third" }, { id: "m:last", href: "/m/last/", label: "Last" }] };
  assert.deepEqual(ids(["ads", "boards", "crm", "tool:t1", "tool:t2", "tool:t3", "tool:t4"], more,
    { ...paths, "tool:t3": "/m/third/", "tool:t4": "/m/last/" }), ["ads", "boards", "crm", "m:ejemplo", "m:otra", "m:third"]);
  assert.deepEqual(ids(["home", "plan", "studio", "webs", "ads", "boards", "crm", "results", "tool:t1", "tool:t2"]), ["ads", "boards", "crm", "m:ejemplo", "m:otra"]);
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
  assert.ok(own.length >= QUICK_MAX && menu.top.some((item) => item.id === "clients"));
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
