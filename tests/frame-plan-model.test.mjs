import assert from "node:assert/strict";
import test from "node:test";
import { before, byClient, byStanding, byTask, figuresOf, find, lacks, planAddress, planState, standing, steps, tasksOf, waiting } from "../public/_frame/v1/plan-model.js";

const today = "2026-10-30", offer = { state: "available", expired: false, legal_status: "generado" };
const row = (extra = {}) => ({ work_item: { id: "a", name: "Course" }, project_id: "p", offer, phase: "production", ads: { linked: 0, active: 0 }, ...extra });
const state = (current, previous = [], query = "") => ({ ...planState("/?month=2026-10&" + query),
  value: { today, month: "2026-10", previous_month: "2026-09", current, previous, projects: [{ project: { id: "p", name: "Client" } }] } });
const task = (area, id) => ({ area, id });

test("offer and legal states stay independent, including missing and undated offers", () => {
  for (const [value, expected] of [[null, "missing"], [{ state: "missing" }, "missing"], [{ ...offer, expired: true }, "expired"],
    [{ ...offer, expired: null }, "undated"], [offer, "available"]]) {
    const [first, legal] = steps(row({ offer: value }));
    assert.equal(first.state, expected);
    assert.equal(legal.state, expected === "missing" ? "waiting" : "generado");
  }
  for (const legal_status of ["descuadre", "faltan_datos", "sin_plantilla", "condicion_no_cumplida"]) {
    const one = row({ offer: { ...offer, legal_status } });
    assert.deepEqual(lacks(one), ["legal", "ads"]);
    assert.deepEqual(tasksOf(one), [task("accounts", "legal"), task("paid", "blocked")]);
    assert.equal(waiting(state([one]), "paid"), 0);
  }
  assert.deepEqual(steps(row()).map(({ id, mark }) => [id, mark]), [["offer", "done"], ["legal", "done"], ["piece", "done"], ["ads", "stop"]]);
});

test("only production establishes approval and only zero linked ads calls for publishing", () => {
  for (const phase of ["proposal_review", "final_review"]) assert.deepEqual(tasksOf(row({ phase })), [task("studio", "review")]);
  for (const phase of ["briefing", "producing", "ready_for_design", "needs_information", "needs_attention"]) assert.deepEqual(tasksOf(row({ phase })), [task("studio", phase)]);
  assert.deepEqual(tasksOf(row()), [task("paid", "publish")]);
  const completed = row({ phase: null, state: { group: "completed", name: "Aprobada" } });
  assert.equal(steps(completed)[2].state, "completed");
  assert.deepEqual(tasksOf(completed), [task("studio", "completed")]);
  assert.deepEqual(tasksOf(row({ state: { group: "cancelled" } })), []);
  assert.deepEqual(tasksOf(row({ phase: null })), [task("studio", "unknown")]);
  for (const [ads, expected] of [[null, "unknown"], [{}, "unknown"], [{ linked: 1, active: 0 }, "paused"], [{ linked: 2, active: 1 }, "running"]]) {
    assert.equal(steps(row({ ads }))[3].state, expected);
    assert.deepEqual(tasksOf(row({ ads })), []);
    if (ads?.linked) assert.deepEqual(tasksOf({ ...completed, ads }), []);
  }
  assert.deepEqual(tasksOf(row({ offer: { ...offer, expired: true }, ads: { linked: 1, active: 1 } })), [task("accounts", "offer-expired"), task("paid", "expired")]);
});

test("the day of publication, the end of the offer and a running or paused advert have different consequences", () => {
  const status = (extra) => standing(row(extra), today);
  assert.deepEqual(status({ due_date: "2026-10-29" }), { id: "late", why: "due" });
  assert.deepEqual(status({ offer: { ...offer, expired: true } }), { id: "late", why: "offer" });
  assert.deepEqual(status({ due_date: today }), { id: "tight", why: "due" });
  assert.deepEqual(status({ phase: "producing", due_date: "2026-11-02" }), { id: "tight", why: "due" });
  assert.deepEqual(status({ offer: { ...offer, valid_until: "2026-11-06" } }), { id: "tight", why: "offer" });
  for (const due_date of [undefined, null, "2026-11-02"]) assert.deepEqual(status({ due_date }), { id: "preparing" });
  for (const [ads, id] of [[null, "unknown"], [{ linked: 3, active: 0 }, "paused"], [{ linked: 3, active: 2 }, "live"]]) assert.deepEqual(status({ due_date: "2026-10-01", ads }), { id });
});

test("one current campaign and its predecessor are shown together, other campaigns of last month only in Mes", () => {
  const current = row({ origin: { id: "old" } }), old = row({ work_item: { id: "old", name: "Last" } });
  const unrelated = row({ work_item: { id: "other", name: "Other" }, project_id: "q", ads: { linked: 2, active: 1 } });
  const all = state([current], [old, unrelated]);
  assert.equal(before(all.value, current), old);
  assert.equal(find(all.value, "other").list, "previous");
  assert.equal(find(all.value, "absent"), null);
  assert.deepEqual(byStanding(all).map((group) => group.rows), [[current], [unrelated]]);
  assert.deepEqual(byClient(all).map((one) => [one.rows, one.previous]), [[[current], []], [[], [unrelated]]]);
  assert.deepEqual(byTask(all, "paid"), [{ id: "publish", rows: [current] }]);
  for (const filter of ["proyecto=q", "show=live", "show=late", "show=alerts"]) assert.deepEqual(byTask(state([current], [unrelated], filter), "paid"), []);
  const waitingForOffer = state([row({ offer: null, phase: null })]);
  assert.equal(byTask(waitingForOffer, "studio")[0].id, "waiting");
  assert.equal(waiting(waitingForOffer, "studio"), 0);
  assert.equal(waiting(waitingForOffer, "accounts"), 1);
});

test("unknown, mixed and partial totals cannot be reported as a sum", () => {
  const group = { currency: "EUR", spend: "10.00", leads: 2 }, ready = row({ results: [group] });
  assert.deepEqual(figuresOf(state([ready])), { spend: 10, leads: 2, cpl: 5 });
  assert.equal(figuresOf({ ...state([ready]), partial: true }), null);
  for (const results of [null, [{ ...group, leads: null }], [{ ...group, spend: null }], [{ ...group, currency: "USD" }], [{ ...group, definition_id: "other" }]]) assert.equal(figuresOf(state([ready, row({ results })])), null);
});

test("an older bookmark keeps its month, client, campaign, status and unrelated parameters", () => {
  const href = "/next/planificador/?month=2026-10&dealer=p&vista=areas&theme=dark&show=live&brand=old&model=old&type=vn#campaign-previous-a";
  const loaded = planState(href);
  assert.deepEqual(loaded, { month: "2026-10", view: "areas", open: "a", filters: { project: "p", show: "live" } });
  const to = planAddress(href, { ...loaded, view: "studio" }, "2026-11");
  assert.equal(to, "/next/planificador/?month=2026-10&vista=studio&theme=dark&show=live&proyecto=p#campaign-a");
  assert.deepEqual(planState(to), { ...loaded, view: "studio" });
  assert.equal(planState("/?month=2026-13", "2026-11").month, "2026-11");
  assert.equal(planState("/?vista=personas#%").view, "month");
});
