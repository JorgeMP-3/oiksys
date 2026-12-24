// Hourly in-memory timing aggregate for selected section reads (C1b, #946). It keeps only numbers per route literal:
// no person, session, client, IP, header, body or query ever enters it, and the log line is built from the closed
// route list below, never from the request URL.
export const HOME_TIMING_ROUTES = Object.freeze([
  "/api/sections/notices", "/api/sections/notifications", "/api/sections/inbox", "/api/sections/plan",
  "/api/sections/paid", "/api/sections/studio",
]);
const ROUTES = new Set(HOME_TIMING_ROUTES);
const HOUR = 3_600_000;
export const HOME_TIMING_SAMPLE_CAP = 2048;

// Route literal for a request target, or null. Only an exact path from the closed list counts; the query is dropped.
export function homeTimingRoute(target) {
  const path = String(target ?? "").split("?", 1)[0];
  return ROUTES.has(path) ? HOME_TIMING_ROUTES.find(route => route === path) : null;
}

// Reservoir (algorithm R): below the cap every sample is kept; above it each new one replaces a random slot with
// probability cap/n, so the kept set stays a uniform sample of the hour and its percentiles estimate the hour's.
function reservoir(cap, random) {
  const values = [];
  let seen = 0;
  return {
    get seen() { return seen; },
    add(value) {
      seen++;
      if (values.length < cap) values.push(value);
      else { const slot = Math.floor(random() * seen); if (slot < cap) values[slot] = value; }
    },
    summary() {
      if (!values.length) return null;
      const sorted = [...values].sort((a, b) => a - b);
      // Nearest rank: the smallest kept value with at least p% of the sample at or below it.
      const rank = p => sorted[Math.max(0, Math.ceil(p / 100 * sorted.length) - 1)];
      return { p50: round(rank(50)), p95: round(rank(95)) };
    }
  };
}
const round = value => Math.round(value * 10) / 10;

export function homeTiming({ enabled = false, now = Date.now, log = line => console.log(line), cap = HOME_TIMING_SAMPLE_CAP, random = Math.random } = {}) {
  let hour = null, routes = new Map();
  const bucket = () => Math.floor(now() / HOUR);
  const flush = () => {
    const done = routes, at = hour;
    routes = new Map(); hour = null;
    for (const route of HOME_TIMING_ROUTES) {
      const entry = done.get(route);
      if (!entry) continue;
      const line = JSON.stringify({ event: "home_timing", hour: new Date(at * HOUR).toISOString(), route, n: entry.total.seen,
        total_ms: entry.total.summary(), plane_ms: entry.plane.summary(), plane_n: entry.plane.seen, plane_none: entry.planeNone,
        cache_hit: entry.cacheHit, status: entry.status, sampled: entry.total.seen > cap });
      try { log(line); } catch { /* A log that cannot be written never touches a response. */ }
    }
  };
  const roll = () => { if (hour !== null && bucket() !== hour) flush(); };
  return {
    enabled,
    // totalMs: the response's own duration; planeMs: summed Plane calls, or null when the request made none.
    record(route, { status, totalMs, planeMs = null, cacheHit = false }) {
      if (!enabled || !ROUTES.has(route) || !Number.isFinite(totalMs)) return;
      roll();
      if (hour === null) hour = bucket();
      let entry = routes.get(route);
      if (!entry) routes.set(route, entry = { total: reservoir(cap, random), plane: reservoir(cap, random), planeNone: 0, cacheHit: 0,
        status: { "2xx": 0, "3xx": 0, "4xx": 0, "5xx": 0 } });
      entry.total.add(totalMs);
      if (Number.isFinite(planeMs)) entry.plane.add(planeMs); else entry.planeNone++;
      if (cacheHit) entry.cacheHit++;
      const kind = `${Math.floor(Number(status) / 100)}xx`;
      if (kind in entry.status) entry.status[kind]++;
    },
    // Called by the BFF's maintenance timer: writes the previous hour once the clock has left it.
    tick() { try { if (enabled) roll(); } catch { /* The maintenance timer keeps running. */ } },
    // On close the current, partial hour is written too, so a slot switch does not lose it.
    close() { try { if (enabled && hour !== null) flush(); } catch { /* Closing never fails because of timing. */ } }
  };
}
