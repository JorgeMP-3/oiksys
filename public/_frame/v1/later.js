// OikSys frame v1 · «Más tarde»: what a person leaves for another moment waits apart until then, in this browser and for them
// only. No DOM here (tests/later.test.mjs). Nobody else sees it, and nothing is said to the application.
// A row is left as it was: with a new version, or another day, it comes back at once.

const KEEP = 200;
/** What says that a row is still the one that was left: its version, who has asked since when, and its day. */
export const stampOf = (row) => JSON.stringify([row.answering?.revision ?? row.finish?.revision ?? null, row.shows?.since ?? row.since ?? row.at ?? null, row.due ?? null]);

const at = (now, days, hour) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
/**
 * The moments that make sense for a row, soonest first: this afternoon while there is one, tomorrow, and Monday. A day that comes
 * after the one it is for is not offered.
 * @returns {{ id: "afternoon" | "tomorrow" | "monday", until: Date }[]}
 */
export function momentsOf(row, now = new Date()) {
  const toMonday = (8 - now.getDay()) % 7 || 7, all = [["afternoon", at(now, 0, 16)], ["tomorrow", at(now, 1, 9)], ["monday", at(now, toMonday, 9)]];
  const last = row?.due ? Math.max(Date.parse(row.due + "T23:59:59"), at(now, 1, 23).getTime()) : Infinity;
  return all.filter(([id, until]) => until.getTime() - now.getTime() > 1800_000 && until.getTime() <= last && !(id === "monday" && toMonday === 1)).map(([id, until]) => ({ id, until }));
}

/**
 * @param {{ storage?: Storage, person: string, now?: () => Date }} o
 */
export function createLater({ storage = globalThis.localStorage, person, now = () => new Date() }) {
  const name = `ok:later:${person}`;
  const read = () => { try { const all = JSON.parse(storage.getItem(name)); return all && typeof all === "object" && !Array.isArray(all) ? all : {}; } catch { return {}; } };
  let all = read();
  const live = (one) => typeof one?.until === "string" && Date.parse(one.until) > now().getTime();
  const save = (next) => {
    all = Object.fromEntries(Object.entries(next).filter(([, one]) => live(one)).slice(-KEEP));
    // Where the browser keeps nothing, it lasts as long as the page.
    try { Object.keys(all).length ? storage.setItem(name, JSON.stringify(all)) : storage.removeItem(name); } catch { /* private mode */ }
  };
  return {
    is: (row) => live(all[row.key]) && all[row.key].stamp === stampOf(row),
    /** The moment it comes back, or null. */
    until: (key) => (live(all[key]) ? new Date(all[key].until) : null),
    put: (row, until) => save({ ...read(), [row.key]: { until: until.toISOString(), stamp: stampOf(row) } }),
    back: (key) => { const { [key]: gone, ...rest } = read(); save(rest); return gone; },
    /** Another window of theirs has changed it. */
    changed: (key) => key === name && (all = read(), true),
    /** How long until the first one comes back, or null. */
    next: () => { const times = Object.values(all).filter(live).map((one) => Date.parse(one.until)); return times.length ? Math.min(...times) - now().getTime() : null; },
  };
}
