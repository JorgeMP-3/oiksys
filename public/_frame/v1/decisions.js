// OikSys frame v1 · six seconds to take back a decision, in Inicio and in the layer of a piece (layer.js). It is held here, and only
// then it is sent. No DOM here (tests/decisions.test.mjs). There is one at a time: the next one sends the one before, and so does
// whoever leaves the page. **Nobody is told that it is done before whoever keeps it has said so.**

export const WAIT = 6_000;

/**
 * @param {object} o
 * @param {(one: { key: string }) => Promise<{ ok: boolean, problem?: { kind: string } }>} o.run  sends it; the same one again is the same decision
 * @param {() => unknown} [o.ready]  what the sending needs, asked for while there is time
 */
export function createDecisions({ run, ready = () => {}, wait = WAIT, later = setTimeout, stop = clearTimeout }) {
  const listeners = new Set(), all = new Map(), tell = () => { for (const one of listeners) one(); };
  let held = null, timer, last = null;
  const note = (one, kind, more = {}) => { last = { ...one, ...more, kind }; all.set(one.key, last); tell(); return last; };
  async function send(one) {
    note(one, "sending");
    const result = await Promise.resolve(run(one)).catch(() => ({ ok: false, problem: { kind: "unknown" } }));
    return result.ok ? note(one, "done") : note(one, "refused", { problem: result.problem ?? { kind: "down" } });
  }
  const isGoing = (key) => ["held", "sending"].includes(all.get(key)?.kind);
  function flush() {
    if (!held) return Promise.resolve(null);
    const one = held;
    held = null;
    stop(timer);
    return send(one);
  }
  return {
    /** @param {{ key: string, title: string, past: string }} one  false: that one is already on its way, as with a double click */
    hold(one) {
      if (isGoing(one.key)) return false;
      flush();
      held = one;
      timer = later(flush, wait);
      Promise.resolve(ready()).catch(() => { /* it is asked for again when it is sent */ });
      note(one, "held");
      return true;
    },
    /** Takes back the one that has not been sent yet, and gives it. */
    undo() {
      if (!held) return null;
      const one = held;
      held = null;
      stop(timer);
      all.delete(one.key);
      last = { ...one, kind: "undone" };
      tell();
      return one;
    },
    flush,
    /** The one that was refused, or that nobody knows about, once more. */
    again: (key) => { const one = all.get(key); return one?.kind === "refused" ? send(one) : Promise.resolve(null); },
    forget: (key) => { if (!isGoing(key) && all.delete(key)) tell(); },
    held: () => held, of: (key) => all.get(key) ?? null, last: () => last,
    dismiss: () => { if (last && last.kind !== "held") { last = null; tell(); } },
    subscribe(one) { listeners.add(one); return () => listeners.delete(one); },
  };
}

/** The decision is sent when its page goes, or when nobody sees it: on a phone nothing else is told. `out`: what has to end before signing out (work-frame.js). */
export function sentOnLeaving(decisions, { out } = {}) {
  addEventListener("pagehide", decisions.flush);
  document.addEventListener("visibilitychange", () => document.hidden && decisions.flush());
  out?.add(decisions.flush);
}
