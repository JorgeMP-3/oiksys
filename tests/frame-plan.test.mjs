import assert from "node:assert/strict";
import test from "node:test";
import { EVERY } from "../public/_frame/v1/plan-model.js";
import { createPlan } from "../public/_frame/v1/plan-state.js";

const page = (extra = {}) => ({ schema_version: "nexo-planificador.v1", month: "2026-10", projects: [], current: [], previous: [], ...extra });
function planner(read, more = "") {
  const history = ["/next/planificador/?month=2026-10" + more], address = {
    href: () => history.at(-1), push: (to) => history.push(to), replace: (to) => { history[history.length - 1] = to; },
  };
  return { ...createPlan({ read, address }), history };
}

test("only another month reads again and an older reply cannot overwrite the month on screen", async () => {
  const pending = [], plan = planner((url) => new Promise((resolve) => pending.push({ resolve, url })));
  const slow = plan.load();
  plan.go({ view: "studio" });
  plan.go({ filters: { show: "late" } });
  plan.go({ filters: { show: "late" } });
  assert.equal(plan.history.length, 3);
  assert.equal(pending.length, 1);
  plan.history.pop();
  plan.moved();
  assert.equal(plan.state().filters.show, "all");
  assert.equal(pending.length, 1);
  plan.go({ month: "2026-11" });
  assert.match(pending[1].url, /month=2026-11/);
  pending[1].resolve(page({ month: "2026-11" }));
  await Promise.resolve();
  pending[0].resolve(page());
  await slow;
  assert.equal(plan.state().value.month, "2026-11");
  plan.go({ open: "a" });
  assert.match(plan.history.at(-1), /#campaign-a$/);
  plan.history.pop();
  plan.moved();
  assert.equal(plan.state().open, null);
  assert.equal(pending.length, 2);
});

test("independent cursors finish once, root IDs are deduplicated and the twentieth page flags a partial month", async () => {
  const row = { work_item: { id: "first" } }, urls = [], plan = planner(async (url) => {
    urls.push(url);
    return page({ current: [row], next_cursor: { current: "c" + urls.length, previous: urls.length === 2 ? null : "p1" } });
  });
  await plan.load();
  assert.equal(urls.length, 20);
  assert.match(urls[1], /cursor_current=c1&cursor_previous=p1/);
  for (const url of urls.slice(2)) assert.doesNotMatch(url, /cursor_previous/);
  assert.equal(plan.state().partial, true);
  assert.deepEqual(plan.state().value.current, [row]);
});

test("who asks for it again is told so, until the month is read for another reason", async () => {
  const plan = planner(async () => page());
  await plan.load();
  assert.equal(plan.state().asked, false);
  await plan.refresh();
  assert.deepEqual([plan.state().kind, plan.state().asked], ["ready", true]);
  await plan.load();
  assert.equal(plan.state().asked, false);
});

test("a failed refresh clears the old month and offers a connection only if the server provided one", async () => {
  let answer = page();
  const plan = planner(async () => { if (answer.status) throw answer; return answer; });
  await plan.load();
  assert.equal(plan.state().kind, "ready");
  for (const [status, code, kind, connect] of [[409, "plane_link_required", "link", "/auth/plane/connect"], [409, "plane_link_required", "link", "//other.test"],
    [409, "read_limit", "big"], [403, "", "denied"], [404, "", "missing"], [503, "", "down"]]) {
    answer = { status, code, connect };
    await plan.load();
    assert.equal(plan.state().value, null);
    assert.equal(plan.state().kind, kind);
    assert.equal(plan.state().connect ?? null, connect === "/auth/plane/connect" ? connect : null);
  }
  for (answer of [page({ month: "2026-11" }), page({ schema_version: "bad" }), page({ current: null })]) {
    await plan.load();
    assert.equal(plan.state().kind, "down");
  }
});

test("a client in the address who is not in the list is «Todos», also in the address, and one who is still filters", async () => {
  const projects = [{ project: { id: "p", name: "Ejemplo" } }];
  for (const [asked, kept, address] of [["q", "all", "/next/planificador/?month=2026-10&show=late"], ["p", "p", "/next/planificador/?month=2026-10&show=late&proyecto=p"]]) {
    const plan = planner(async () => page({ projects }), "&show=late&proyecto=" + asked);
    await plan.load();
    assert.deepEqual([plan.state().kind, plan.state().filters, plan.history], ["ready", { ...EVERY, project: kept, show: "late" }, [address]]);
  }
});
