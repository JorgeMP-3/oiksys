import assert from "node:assert/strict";
import test from "node:test";
import { chain, chainMarks, areaReasons, areas, planState, planAddress, remainingCursors } from "../public/_frame/v1/plan-model.js";

const row = (extra = {}) => ({ work_item: { id: "a" }, project_id: "p", vehicle: { brand: "Aldora", model: "Lumen" },
  offer: { state: "available", expired: false }, phase: "production", ads: { linked: 0, active: 0 }, ...extra });

test("offer states and the earliest stopped step use the read, never guessed dates", () => {
  for (const [offer, expected] of [[null, "missing"], [{ state: "missing" }, "missing"], [{ state: "available", expired: true }, "expired"],
    [{ state: "available", expired: null }, "undated"], [{ state: "available", expired: false }, "available"]]) {
    const result = chain(row({ offer }));
    assert.equal(result.offer, expected);
    assert.equal(result.stopped, expected === "available" ? "ads" : "offer");
  }
});

test("only the root piece is counted; review, approval and completion stay distinct", () => {
  for (const phase of ["proposal_review", "final_review"]) assert.deepEqual(chain(row({ phase })).pieces,
    { total: 1, produced: 1, review: 1, approved: 0, state: "review" });
  assert.deepEqual(chain(row()).pieces, { total: 1, produced: 1, review: 0, approved: 1, state: "approved" });
  assert.deepEqual(chain(row({ phase: null, state: { group: "completed", name: "Aprobada" } })).pieces,
    { total: 1, produced: 1, review: 0, approved: 0, state: "completed" });
  for (const phase of ["briefing", "producing", "ready_for_design"]) {
    const result = chain(row({ phase }));
    assert.equal(result.pieces.produced, 0); assert.equal(result.pieces.approved, 0); assert.equal(result.stopped, "pieces");
  }
  assert.equal(chain(row({ phase: null })).pieces.state, "unknown");
  assert.equal(chain(row({ phase: null, state: { group: "cancelled" } })).pieces.state, "cancelled");
});

test("unknown, missing, paused and running ads are different; live ads do not imply a blocked step", () => {
  for (const [ads, expected, stopped] of [[null, "unknown", null], [{ linked: 0, active: 0 }, "missing", "ads"],
    [{ linked: 2, active: 0 }, "paused", "ads"], [{ linked: 2, active: 1 }, "running", null]]) {
    const state = chain(row({ ads }));
    assert.equal(state.ads, expected); assert.equal(state.stopped, stopped);
  }
});

test("area rules keep unknowns, pending approval and paused publication honest", () => {
  assert.deepEqual(areaReasons(row()), { accounts: [], studio: [], paid: ["unpublishedPieces"] });
  assert.deepEqual(areaReasons(row({ offer: { state: "missing" }, phase: "producing" })),
    { accounts: ["missingOffer"], studio: ["unapprovedPieces"], paid: [] });
  assert.deepEqual(areaReasons(row({ offer: { state: "available", expired: true }, ads: { linked: 1, active: 1 } })),
    { accounts: ["expiredOffer"], studio: [], paid: ["expiredRunning"] });
  assert.deepEqual(areaReasons(row({ ads: { linked: 1, active: 0 } })).paid, []);
  assert.deepEqual(areaReasons(row({ ads: null })).paid, []);
  assert.deepEqual(areaReasons(row({ offer: { state: "available", expired: true }, ads: { linked: 1, active: 0 } })).paid, []);
  assert.deepEqual(areaReasons(row({ offer: { state: "available", expired: null } })).accounts, []);
  assert.deepEqual(areaReasons(row({ phase: "final_review" })).studio, ["reviewPieces"]);
  assert.deepEqual(areaReasons(row({ phase: null, state: { group: "completed" } })).studio, ["unknownApproval"]);
  assert.deepEqual(areaReasons(row({ phase: null, state: { group: "cancelled" } })).studio, []);
});

test("areas use only the selected month's rows, respect every filter and include empty areas", () => {
  const value = { month: "2026-11", current: [row({ vn_vo: "vn" })], previous: [row({ project_id: "other" })], projects: [{ project: { id: "p", name: "Client" } }] };
  const result = areas(value, { type: "vn", dealer: "p", show: "all" }, "Aldora", "Lumen");
  assert.deepEqual(result.map((a) => [a.id, a.items.length]), [["accounts", 0], ["studio", 0], ["paid", 1]]);
  assert.equal(result[2].items[0].project.name, "Client");
  for (const [filters, brand, model] of [[{ type: "vo" }, null, "all"], [{ dealer: "other" }, null, "all"], [{ show: "live" }, null, "all"], [{}, "Brumela", "all"], [{}, "Aldora", "Faro"]])
    assert.ok(areas(value, filters, brand, model).every((a) => !a.items.length));
  assert.equal(areas({ month: "2026-11", current: [row({ vehicle: null })] }, {}, "Sin ficha de oferta", "Sin ficha de oferta")[2].items.length, 1);
});

test("view addresses preserve month, brand, model, all filters and unrelated query parameters", () => {
  const address = "https://app.test/next/planificador/?month=2026-10&vista=areas&brand=Aldora&model=Lumen&type=vn&dealer=p&show=live&theme=dark";
  const state = planState(address), url = planAddress(address, state, { view: "mes", campaign: "a" });
  assert.deepEqual(state, { month: "2026-10", view: "areas", brand: "Aldora", model: "Lumen", filters: { type: "vn", dealer: "p", show: "live" } });
  assert.equal(url, "/next/planificador/?month=2026-10&brand=Aldora&model=Lumen&type=vn&dealer=p&show=live&theme=dark#campaign-a");
  assert.equal(planState(url).view, "mes");
  assert.equal(planState("/?vista=personas").view, "mes");
  assert.equal(planState("/?month=invalid&type=other&show=other", "2026-11").month, "2026-11");
  assert.deepEqual(planState("/").filters, { type: "all", dealer: "all", show: "all" });
  assert.equal(planAddress("/", planState("/", "2026-11")), "/?month=2026-11");
});

test("pagination never reopens a completed list when another list still has pages", () => {
  const first = remainingCursors(null, { current: "c1", previous: "p1" });
  assert.deepEqual(first, { current: "c1", previous: "p1" });
  const second = remainingCursors(first, { current: "c2", previous: null });
  assert.deepEqual(second, { current: "c2", previous: null });
  assert.deepEqual(remainingCursors(second, { current: null, previous: "p1" }), { current: null, previous: null });
  assert.deepEqual(remainingCursors(null), { current: null, previous: null });
});

test("compact result states keep unknown, empty, distinct groups and reported leads separate", () => {
  assert.deepEqual(chain(row({ results: null })).results, { state: "unknown" });
  assert.deepEqual(chain(row({ results: [] })).results, { state: "empty" });
  assert.deepEqual(chain(row({ results: [{ leads: 12 }] })).results, { state: "available", leads: 12 });
  assert.deepEqual(chain(row({ results: [{ leads: 0 }] })).results, { state: "available", leads: 0 });
  assert.deepEqual(chain(row({ results: [{ leads: null }] })).results, { state: "unknown" });
  assert.deepEqual(chain(row({ results: [{ leads: 12 }, { leads: 2 }] })).results, { state: "groups" });
});

test("the drawn chain marks each stretch from its own step: never progress the read does not establish", () => {
  const results = [{ leads: 12 }];
  // Everything through: four stretches done.
  assert.deepEqual(chainMarks(row({ ads: { linked: 2, active: 2 }, results })), ["done", "done", "done", "done"]);
  // No stop, but ads and results unknown: the words say «Sin datos», the path does not claim them.
  assert.deepEqual(chainMarks(row({ ads: null, results: null })), ["done", "done", "", ""]);
  // Several result groups are results.
  assert.deepEqual(chainMarks(row({ ads: { linked: 2, active: 1 }, results: [{ leads: 3 }, { leads: 4 }] })), ["done", "done", "done", "done"]);
  // No rows in the month: results not reached.
  assert.deepEqual(chainMarks(row({ ads: { linked: 2, active: 1 }, results: [] })), ["done", "done", "done", ""]);
  // An expired offer with live ads: the stop is the offer, and what runs behind it is still drawn as running.
  assert.deepEqual(chainMarks(row({ offer: { state: "available", expired: true }, ads: { linked: 2, active: 2 }, results })), ["stopped", "done", "done", "done"]);
  // Stopped at the piece: nothing after it is claimed unless the read says so.
  assert.deepEqual(chainMarks(row({ phase: "proposal_review", ads: { linked: 0, active: 0 }, results: null })), ["done", "stopped", "", ""]);
  // Approved, nothing published; and published but paused.
  assert.deepEqual(chainMarks(row({ ads: { linked: 0, active: 0 }, results: null })), ["done", "done", "stopped", ""]);
  assert.deepEqual(chainMarks(row({ ads: { linked: 1, active: 0 }, results })), ["done", "done", "stopped", "done"]);
  // A finished piece whose approval is not confirmed is not a stop, and counts as produced.
  assert.deepEqual(chainMarks(row({ phase: null, state: { group: "completed" }, ads: { linked: 1, active: 1 }, results: null })), ["done", "done", "done", ""]);
});
