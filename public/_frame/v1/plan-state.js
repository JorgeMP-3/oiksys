// OikSys frame v1 · what Plan remembers: the month that is read, what the person has chosen and the open campaign. No DOM:
// whoever draws it subscribes (tests/plan-state.test.mjs). All that is chosen lives in the address.
import { merge } from "../../planner-model.js";
import { planAddress, planState, remainingCursors } from "./plan-model.js";

const PAGES = 20, SLOW = 65_000;
const failure = ({ status, code } = {}) => (status === 409 ? { plane_link_required: "link", read_limit: "big" }[code] : { 403: "denied", 404: "missing" }[status]) ?? "down";

/**
 * @param {{ read: (url: string, o?: object) => Promise<any>, address: { href: () => string, push: (to: string) => void, replace: (to: string) => void } }} o
 */
export function createPlan({ read, address }) {
  const listeners = new Set();
  let state = { ...planState(address.href()), kind: "loading", value: null, partial: false, at: null, focus: null }, run = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };

  /** Reads the month, page by page. Nothing of the one before stays on screen: if this fails, nothing looks current. */
  async function load() {
    const id = ++run, { month } = state, pages = [];
    set({ kind: "loading", value: null, partial: false });
    try {
      let cursors = null;
      do {
        const query = new URLSearchParams({ month, ...Object.fromEntries(Object.entries(cursors ?? {}).filter(([, cursor]) => cursor).map(([key, cursor]) => ["cursor_" + key, cursor])) });
        const page = await read("/api/sections/planner?" + query, { timeout: SLOW });
        if (id !== run) return;
        if (page?.schema_version !== "nexo-planificador.v1" || !Array.isArray(page.current) || !Array.isArray(page.previous)) throw new Error("plan_invalid");
        pages.push(page);
        cursors = remainingCursors(cursors, page.next_cursor);
      } while (Object.values(cursors).some(Boolean) && pages.length < PAGES);
      set({ kind: "ready", value: merge(pages), partial: Object.values(cursors).some(Boolean), at: Date.now() });
    } catch (error) {
      if (id === run) set({ kind: failure(error) });
    }
  }
  /** What the person chooses is a step of the history; what the page settles by itself replaces the one it is on. */
  function go(change, { replace = false } = {}) {
    const next = { ...state, ...change, filters: { ...state.filters, ...change.filters } }, to = planAddress(address.href(), next), other = next.month !== state.month;
    if (to === planAddress(address.href(), state) && !replace) return;
    address[replace ? "replace" : "push"](to);
    const closed = state.open && !next.open && !other && next.view === state.view;
    set({ month: next.month, view: next.view, open: next.open, brand: next.brand, model: next.model, filters: next.filters, ...(closed ? { focus: { key: state.open } } : {}) });
    if (other) load();
  }
  return {
    load, go, state: () => state,
    clear: () => go({ brand: null, model: "all", filters: { type: "all", dealer: "all", show: "all" } }),
    href: (change) => planAddress(address.href(), { ...state, ...change }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { const { month } = state; set(planState(address.href())); if (state.month !== month) load(); },
  };
}
