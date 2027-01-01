// OikSys frame v1 · six seconds to take back a decision, in Inicio and in the layer of a piece (layer.js). It is held here, and only
// then it is sent. No DOM here (tests/decisions.test.mjs). There is one at a time: the next one sends the one before, and so does
// whoever leaves the page. **Nobody is told that it is done before whoever keeps it has said so.**

export const WAIT = 6_000;

/**
 * Whether a write can leave at once, also with a page that is being left: what it needs (`ready`) has been read. The first who
 * asks has it read, and `tell` says that it is there. When it cannot be read it is a yes too: the sending asks again and says why.
 */
export function prepared(ready, tell) {
  let is = !ready, asked = false;
  return () => {
    if (!is && !asked) { asked = true; Promise.resolve().then(ready).catch(() => {}).then(() => { is = true; tell(); }); }
    return is;
  };
}

/**
 * @param {object} o
 * @param {(one: { key: string }) => Promise<{ ok: boolean, problem?: { kind: string } }>} o.run  sends it; the same one again is the same decision
 * @param {() => unknown} [o.ready]  what the sending needs: until it has been read nothing is held (`can`)
 */
export function createDecisions({ run, ready, wait = WAIT, later = setTimeout, stop = clearTimeout }) {
  const listeners = new Set(), all = new Map(), tell = () => { for (const one of listeners) one(); };
  let held = null, timer, last = null;
  const note = (one, kind, more = {}) => { last = { ...one, ...more, kind }; all.set(one.key, last); tell(); return last; };
  async function send(one) {
    note(one, "sending");
    const result = await Promise.resolve(run(one)).catch(() => ({ ok: false, problem: { kind: "unknown" } }));
    return result.ok ? note(one, "done") : note(one, "refused", { problem: result.problem ?? { kind: "down" } });
  }
  const can = prepared(ready, tell);
  const isGoing = (key) => ["held", "sending"].includes(all.get(key)?.kind);
  function flush() {
    if (!held) return Promise.resolve(null);
    const one = held;
    held = null;
    stop(timer);
    return send(one);
  }
  return {
    /** Whether something can be decided now. The buttons that decide are off until then: whoever presses and leaves loses nothing. */
    can,
    /** @param {{ key: string, title: string, past: string }} one  false: that one is already on its way, as with a double click, or it is too soon */
    hold(one) {
      if (!can() || isGoing(one.key)) return false;
      flush();
      held = one;
      timer = later(flush, wait);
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
    /** Their session has ended: what waited is not sent with the one of somebody else, nor without any. */
    drop() { if (!held) return; stop(timer); all.delete(held.key); held = last = null; },
    /** The one that was refused, or that nobody knows about, once more. */
    again: (key) => { const one = all.get(key); return one?.kind === "refused" ? send(one) : Promise.resolve(null); },
    forget: (key) => { if (!isGoing(key) && all.delete(key)) tell(); },
    held: () => held, of: (key) => all.get(key) ?? null, last: () => last,
    /** Whether something decided here has not been kept yet, as far as this page knows: it waits for its six seconds, or is being sent. */
    pending: () => held !== null || [...all.values()].some(({ kind }) => kind === "sending"),
    dismiss: () => { if (last && last.kind !== "held") { last = null; tell(); } },
    subscribe(one) { listeners.add(one); return () => listeners.delete(one); },
  };
}

/**
 * What waits is sent when its page goes, or when nobody sees it: on a phone nothing else is told. `out`: where the page looks when
 * they sign out, to send it before, and when their session has ended somewhere else, to drop it (work-frame.js).
 * @param {{ flush: () => unknown, drop: () => void }} decisions
 */
export function sentOnLeaving(decisions, { out } = {}) {
  addEventListener("pagehide", decisions.flush);
  document.addEventListener("visibilitychange", () => document.hidden && decisions.flush());
  out?.add(decisions);
}
