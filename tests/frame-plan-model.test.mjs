import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import T from "../public/_frame/v1/es-plan.js";
import { before, byClient, byStanding, byTask, calledInPlane, carriedOf, choicesOf, countsOf, figuresOf, find, lacks, planAddress, planState, standing, steps, tasksOf, waiting } from "../public/_frame/v1/plan-model.js";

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
  for (const phase of ["proposal_review", "final_review"]) assert.deepEqual(tasksOf(row({ phase })), [task("studio", phase)]);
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

test("who reviews tells the two reviews apart, in the step and in what there is to do, and both are being made", () => {
  const said = ["proposal_review", "final_review"].map((phase) => { const one = row({ phase }), { state, mark } = steps(one)[2]; return [T.state.piece[state], T.tasks[tasksOf(one)[0].id], mark]; });
  assert.deepEqual(said, [["Propuesta en revisión", "Aprobar la propuesta", "now"], ["Revisión final", "Aprobar la pieza", "now"]]);
  // Each one is a group of its own in the list of an area.
  const groups = byTask(state([row({ phase: "proposal_review" }), row({ work_item: { id: "b", name: "Other" }, phase: "final_review" })]), "studio");
  assert.deepEqual(groups.map((group) => group.id), ["final_review", "proposal_review"]);
});

test("a state with a name in Plane is said by it when there is no phase, or one that is not known here", () => {
  const called = (extra) => { const one = row(extra); return [steps(one)[2].state, calledInPlane(one)]; };
  assert.deepEqual(called({ phase: null, state: { name: "Por concretar", group: "backlog" } }), ["unknown", "Por concretar"]);
  assert.deepEqual(called({ phase: "another", state: { name: "Rodaje", group: "started" } }), ["unknown", "Rodaje"]);
  assert.deepEqual(called({ phase: null, state: { name: " ", group: "started" } }), ["unknown", null]);
  // Finished stays finished: the name goes beside it and approves nothing.
  assert.deepEqual(called({ phase: null, state: { name: "Aprobada", group: "completed" } }), ["completed", "Aprobada"]);
  for (const phase of ["production", "final_review", "briefing"]) assert.deepEqual(called({ phase, state: { name: "En diseño", group: "started" } })[1], null);
  // Every state and every task that can come out has its words.
  for (const phase of ["production", "proposal_review", "final_review", "briefing", "needs_information", "ready_for_design", "producing", "needs_attention", "another", null]) for (const group of ["started", "completed", "cancelled"]) {
    const one = row({ phase, state: { group } });
    assert.ok(T.state.piece[steps(one)[2].state], `${phase} ${group}`);
    for (const { id } of tasksOf(one)) assert.ok(T.tasks[id], id);
  }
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

test("a campaign without its figures stays out of the sum and is counted, and what cannot be added is not", () => {
  const group = { currency: "EUR", spend: "10.00", leads: 2 }, ready = row({ results: [group] }), sum = { spend: 10, leads: 2, cpl: 5, mixed: false, without: 0 };
  assert.deepEqual(figuresOf(state([ready])), sum);
  assert.deepEqual(figuresOf(state([ready, row({ results: [] })])), sum);
  assert.equal(figuresOf({ ...state([ready]), partial: true }), null);
  for (const results of [null, undefined, [{ ...group, leads: null }], [{ ...group, spend: null }]]) assert.deepEqual(figuresOf(state([ready, row({ results })])), { ...sum, without: 1 });
  for (const other of [{ currency: "USD" }, { definition_id: "other" }]) { const { mixed, spend } = figuresOf(state([ready, row({ results: [{ ...group, ...other }] })])); assert.deepEqual([mixed, spend], [true, null]); }
  assert.deepEqual(figuresOf(state([row({ results: null })])), { spend: null, leads: null, cpl: null, mixed: false, without: 1 });
});

test("an older bookmark keeps its month, client, campaign, status, type, product and unrelated parameters", () => {
  const href = "/next/planificador/?month=2026-10&dealer=p&vista=areas&theme=dark&show=live&brand=Surna&model=Salina&type=vn#campaign-previous-a";
  const loaded = planState(href);
  assert.deepEqual(loaded, { month: "2026-10", view: "areas", open: "a", filters: { project: "p", show: "live", type: "vn", brand: "Surna", model: "Salina" } });
  const to = planAddress(href, { ...loaded, view: "studio" }, "2026-11");
  assert.equal(to, "/next/planificador/?month=2026-10&vista=studio&theme=dark&show=live&brand=Surna&model=Salina&type=vn&proyecto=p#campaign-a");
  assert.deepEqual(planState(to), { ...loaded, view: "studio" });
  assert.equal(planState("/?month=2026-13", "2026-11").month, "2026-11");
  assert.equal(planState("/?vista=personas#%").view, "month");
  assert.equal(planState("/?type=other").filters.type, "all");
});

test("the link of a campaign says its month, also this one: next month it still leads to it", () => {
  const plan = planState("/", "2026-10"), sent = planAddress("/", { ...plan, open: "a" }, "2026-10");
  assert.equal(sent, "/?month=2026-10#campaign-a");
  assert.deepEqual([planState(sent, "2026-11").month, planState(sent, "2026-11").open], ["2026-10", "a"]);
  assert.equal(planAddress(sent, { ...plan, open: null }, "2026-10"), "/", "without one open, it is this month whenever it is opened");
});

// The month Plane gives today, with its brands, models and types.
const month = JSON.parse(await readFile(new URL("./fixtures/planificador/noviembre.json", import.meta.url), "utf8"));
const november = (query = "") => ({ ...planState("/?month=2026-11&" + query), value: month }), names = (state) => byStanding(state).flatMap(({ rows }) => rows.map(({ work_item: { key } }) => key)).sort();

test("the month can be seen by type, by brand and by model, as before", () => {
  assert.deepEqual(choicesOf(month), { types: ["vn", "vo"], loose: true, products: [{ brand: "Marea", models: ["Mañanas"] }, { brand: "Surna", models: ["Dunas", "Familias", "Mirador", "Salina"] }] });
  assert.deepEqual(names(november("type=vo")), ["PRUEBAH-418"]);
  assert.deepEqual(names(november("brand=Marea")), ["BRISA-90", "CARH-214"]);
  assert.deepEqual(names(november("brand=Surna&model=Mirador")), ["PRUEBAH-415"]);
  assert.deepEqual(names(november("brand=" + encodeURIComponent("Sin ficha de oferta"))), ["PRUEBAH-420"], "without a card of its offer it has no brand, and it can still be found");
  assert.equal(byClient(november("brand=Marea")).some((one) => !one.rows.length && !one.previous.length), false, "a client with nothing of that brand is not listed as empty");
});

test("each choice says how many it leaves, and what became of last month is counted", () => {
  const counts = countsOf(november()), rows = month.previous;
  for (const [show, n] of Object.entries(counts)) assert.equal(names(november("show=" + show)).length, n, show);
  assert.deepEqual(carriedOf(november()), { of: rows.length, on: rows.filter((one) => one.continued).length, undecided: rows.filter((one) => !one.continued && one.ads?.active > 0).length });
  assert.deepEqual(carriedOf(november("show=late")), carriedOf(november()));
});

test("a campaign of last month that goes on but still has adverts with its offer ended is not hidden", () => {
  const old = row({ work_item: { id: "old", name: "Last" }, continued: { id: "a" }, offer: { ...offer, expired: true, valid_until: "2026-09-30" }, ads: { linked: 2, active: 2 } }), now = row({ origin: { id: "old" } });
  for (const show of ["all", "alerts", "live"]) assert.ok(byStanding(state([now], [old], "show=" + show)).flatMap(({ rows }) => rows).includes(old), show);
  assert.equal(countsOf(state([now], [old])).alerts, 1);
});

test("a project without a name is said by its short one, and does not break the list", () => {
  const nameless = state([]);
  const projects = [{ project: { id: "p", name: null, identifier: "CLI" } }, { project: { id: "q", name: "Another" } }];
  for (const list of [projects, projects.toReversed()]) {
    nameless.value.projects = list;
    assert.deepEqual(byClient(nameless).map(({ project }) => project.id), ["q", "p"]);
  }
});
