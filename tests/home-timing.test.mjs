import { test } from "node:test";
import assert from "node:assert/strict";
import { homeTiming, homeTimingRoute, HOME_TIMING_ROUTES, HOME_TIMING_SAMPLE_CAP } from "../src/home-timing.mjs";
import { loadConfig } from "../src/config.mjs";

const HOUR = 3_600_000;
const NOTICES = "/api/sections/notices", PLAN = "/api/sections/plan";
const setup = (options = {}) => {
  const lines = [], clock = { t: 5 * HOUR + 10 };
  const timing = homeTiming({ enabled: true, now: () => clock.t, log: line => lines.push(JSON.parse(line)), ...options });
  return { timing, lines, clock };
};

test("only allowlisted section reads count, by exact path and without the query", () => {
  for (const route of HOME_TIMING_ROUTES) assert.equal(homeTimingRoute(route + "?a=1&user=x"), route);
  for (const other of ["/auth/session", "/api/bff/v1/buscar?q=x", "/api/sections/planner", "/api/sections/notices/x",
    "/api/sections/noticesx", "/api/sections/paid/x", "/api/sections/studio-ai", "", undefined])
    assert.equal(homeTimingRoute(other), null, String(other));
});

test("percentiles, Plane split, status classes and one line per route at the hour change", () => {
  const { timing, lines, clock } = setup();
  for (let ms = 1; ms <= 100; ms++) timing.record(NOTICES, { status: ms % 10 ? 200 : 503, totalMs: ms, planeMs: ms % 4 ? ms / 2 : null, cacheHit: ms % 4 === 0 });
  timing.record(PLAN, { status: 304, totalMs: 7 });
  timing.record(PLAN, { status: 403, totalMs: 9, planeMs: 0 });
  timing.record("/auth/session", { status: 200, totalMs: 1 });
  timing.tick();
  assert.deepEqual(lines, [], "the hour is still open");
  clock.t += HOUR;
  timing.tick();
  assert.equal(lines.length, 2);
  const [notices, plan] = lines;
  assert.deepEqual(notices, { event: "home_timing", hour: new Date(5 * HOUR).toISOString(), route: NOTICES, n: 100,
    total_ms: { p50: 50, p95: 95 }, plane_ms: { p50: 25, p95: 47.5 }, plane_n: 75, plane_none: 25, cache_hit: 25,
    status: { "2xx": 90, "3xx": 0, "4xx": 0, "5xx": 10 }, sampled: false });
  // A request that called Plane for 0 ms is a Plane sample; one that did not call it is not.
  assert.deepEqual(plan, { event: "home_timing", hour: new Date(5 * HOUR).toISOString(), route: PLAN, n: 2,
    total_ms: { p50: 7, p95: 9 }, plane_ms: { p50: 0, p95: 0 }, plane_n: 1, plane_none: 1, cache_hit: 0,
    status: { "2xx": 0, "3xx": 1, "4xx": 1, "5xx": 0 }, sampled: false });
  clock.t += HOUR; timing.tick(); timing.close();
  assert.equal(lines.length, 2, "an hour without traffic writes nothing, and the aggregate was emptied");
});

test("a record in a new hour writes the old one first; close writes the open hour", () => {
  const { timing, lines, clock } = setup();
  timing.record(NOTICES, { status: 200, totalMs: 3 });
  clock.t += 2 * HOUR;
  timing.record(NOTICES, { status: 200, totalMs: 4 });
  assert.deepEqual(lines.map(line => [line.hour, line.n, line.total_ms.p50]), [[new Date(5 * HOUR).toISOString(), 1, 3]]);
  timing.close();
  assert.deepEqual(lines.slice(1).map(line => [line.hour, line.n, line.total_ms.p50, line.plane_ms]), [[new Date(7 * HOUR).toISOString(), 1, 4, null]]);
});

test("memory is capped per route and hour; above the cap n stays exact and the sample stays uniform", () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { timing, lines } = setup({ cap: 100, random });
  for (let i = 1; i <= 10_000; i++) timing.record(NOTICES, { status: 200, totalMs: i, planeMs: i });
  timing.close();
  const [line] = lines;
  assert.equal(line.n, 10_000); assert.equal(line.plane_n, 10_000); assert.equal(line.sampled, true);
  assert.ok(Math.abs(line.total_ms.p50 - 5000) < 1500, `p50 ${line.total_ms.p50}`);
  assert.ok(line.total_ms.p95 > 8000, `p95 ${line.total_ms.p95}`);
  assert.equal(HOME_TIMING_SAMPLE_CAP, 2048);
});

test("above the cap nothing is kept beyond the cap's slots", () => {
  // With random() near 1 every slot index lands past the cap, so only the first cap values stay in memory.
  const { timing, lines } = setup({ cap: 100, random: () => 0.999 });
  for (let i = 1; i <= 10_000; i++) timing.record(NOTICES, { status: 200, totalMs: i });
  timing.close();
  assert.deepEqual([lines[0].n, lines[0].total_ms], [10_000, { p50: 50, p95: 95 }]);
});

test("off: nothing is aggregated or written", () => {
  const lines = [], clock = { t: 0 };
  const timing = homeTiming({ enabled: false, now: () => clock.t, log: line => lines.push(line) });
  timing.record(NOTICES, { status: 200, totalMs: 1, planeMs: 1 });
  clock.t += HOUR;
  timing.record(NOTICES, { status: 200, totalMs: 1, planeMs: 1 });
  timing.tick(); timing.close();
  assert.deepEqual(lines, []);
});

test("a log that throws never escapes, and the aggregate is still emptied", () => {
  const clock = { t: 0 };
  let calls = 0;
  const timing = homeTiming({ enabled: true, now: () => clock.t, log: () => { calls++; throw new Error("disk full"); } });
  timing.record(NOTICES, { status: 200, totalMs: 1 });
  clock.t += HOUR;
  assert.doesNotThrow(() => timing.record(NOTICES, { status: 200, totalMs: 1 }));
  assert.doesNotThrow(() => timing.tick());
  assert.doesNotThrow(() => timing.close());
  assert.equal(calls, 2);
});

test("OIKSYS_BFF_HOME_TIMING other than 0 or 1 is refused at boot", async () => {
  await assert.rejects(loadConfig({ OIKSYS_BFF_HOME_TIMING: "yes" }), /Invalid OIKSYS_BFF_HOME_TIMING/);
});
