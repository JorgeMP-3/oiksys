// OikSys frame v1 · what waited for this person and somebody has withdrawn (docs/contracts/oiksys-work-v1.md, «What was withdrawn
// today»): it is told once. No DOM here (tests/withdrawn.test.mjs): home-view.js says which rows are in sight.
import { readHere } from "./requests.js";

/** What they have been told already, in this browser: only which pieces, and the last ones. */
export const toldOf = (me, store) => readHere(`ok:withdrawn-told:${me}`, store);

// How long a row has to be in sight, in ms: a page that somebody only goes through has told them nothing.
const LOOK = 1_000;
/**
 * A row that has been open, or in sight for a moment, does not come the next time. It is noted when they leave the page, so that it
 * does not go from under their eyes.
 * @param {{ add: (key: string) => unknown, now?: () => number }} o  add: it is not told again
 */
export function createTold({ add, now = () => performance.now() }) {
  const since = new Map(), told = new Set();
  let away = false;
  const read = (key) => { if (now() - since.get(key) >= LOOK) told.add(key); };
  return {
    /** A row comes in sight, or goes out of it. */
    sight(key, on) { if (!on && since.has(key)) { read(key); since.delete(key); } else if (on && !since.has(key)) since.set(key, now()); },
    opened: (key) => { told.add(key); },
    leave() { if (away) return; away = true; for (const key of since.keys()) read(key); for (const key of told) add(key); },
    /** They are here again. The time with the page behind another one does not count. */
    back() { away = false; for (const key of since.keys()) since.set(key, now()); },
  };
}
