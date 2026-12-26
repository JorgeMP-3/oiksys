// OikSys frame v1 · what Plan remembers: the month that is read, what the person has chosen and the open campaign. No DOM:
// whoever draws it subscribes (tests/frame-plan.test.mjs). All that is chosen lives in the address.
import { planeLinkNeeded } from "./plane-link.js";
import { merge } from "../../planner-model.js";
import { EVERY, planAddress, planState, remainingCursors } from "./plan-model.js";

const PAGES = 20, SLOW = 65_000;
const failure = ({ status, code } = {}) => (status === 409 ? { plane_link_required: "link", read_limit: "big" }[code] : { 403: "denied", 404: "missing" }[status]) ?? "down";

/**
 * @param {{ read: (url: string, o?: object) => Promise<any>, address: { href: () => string, push: (to: string) => void, replace: (to: string) => void } }} o
 */
export function createPlan({ read, address }) {
  const listeners = new Set();
  let state = { ...planState(address.href()), kind: "loading", value: null, partial: false, at: null, asked: false }, run = 0;
  const set = (change) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };

  /** Reads the month, page by page; asked: the person has asked for it again. Nothing of the one before stays on screen: if this fails, nothing looks current. */
  async function load(change = {}) {
    const id = ++run, pages = [];
    set({ asked: false, ...change, kind: "loading", value: null, partial: false });
    const { month } = state;
    let cursors = null;
    try {
      do {
        const query = new URLSearchParams({ month, ...Object.fromEntries(Object.entries(cursors ?? {}).filter(([, cursor]) => cursor).map(([key, cursor]) => ["cursor_" + key, cursor])) });
        const page = await read("/api/sections/planner?" + query, { timeout: SLOW });
        if (id !== run) return;
        if (page?.schema_version !== "nexo-planificador.v1" || page.month !== month || !Array.isArray(page.projects) || !Array.isArray(page.current) || !Array.isArray(page.previous)) throw new Error("plan_invalid");
        pages.push(page);
        cursors = remainingCursors(cursors, page.next_cursor);
      } while (Object.values(cursors).some(Boolean) && pages.length < PAGES);
    } catch (error) {
      if (id === run) set({ kind: failure(error), connect: planeLinkNeeded(error)?.connect });
      return;
    }
    const value = merge(pages), { project } = state.filters;
    // A client who is not in the list (an address shared by somebody who sees more) is «Todos», here and in the address.
    if (project !== "all" && !value.projects.some((one) => one.project.id === project)) go({ filters: { project: "all" } }, { replace: true });
    set({ kind: "ready", value, partial: Object.values(cursors).some(Boolean), at: Date.now() });
  }
  /** What the person chooses is a step of the history; what the page settles by itself replaces the one it is on. */
  function go(change, { replace = false } = {}) {
    const next = { ...state, ...change, filters: { ...state.filters, ...change.filters } }, to = planAddress(address.href(), next), other = next.month !== state.month;
    if (to === planAddress(address.href(), state) && !replace) return;
    address[replace ? "replace" : "push"](to);
    const update = { month: next.month, view: next.view, open: next.open, filters: next.filters };
    if (other) load(update); else set(update);
  }
  return {
    load: () => load(), refresh: () => load({ asked: true }), go, state: () => state,
    clear: () => go({ open: null, filters: { ...EVERY } }),
    href: (change) => planAddress(address.href(), { ...state, ...change }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
    /** The address changed under the page (Back, Forward). */
    moved: () => { const next = planState(address.href()); if (state.month !== next.month) load(next); else set(next); },
  };
}
