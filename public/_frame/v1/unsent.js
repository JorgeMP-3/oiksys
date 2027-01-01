// OikSys frame v1 · what somebody has written in Inicio over something that waits for them, and has not sent (docs/contracts/oiksys-unsent-v1.md).
// The server keeps it, so it is there in any page of theirs, and it goes with what it was written over. No DOM here (tests/unsent-page.test.mjs).
//
// Whoever writes uses it as the drafts of the page (work-frame.js), with `get` and `set`, that answer at once. What the server has not said that it keeps
// is also in this tab, for whoever loads the page again before.
export const UNSENT = "/api/bff/v1/unsent";
const TAB = "unsent", SOON = 600, AGAIN = 15_000;
const parsed = (text) => { try { return JSON.parse(text ?? "null"); } catch { return null; } };

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read
 * @param {(url: string, body: object, method: string, options?: object) => Promise<{ status: number }>} o.send
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts  this tab
 * @param {(key: string) => unknown} [o.over]  what they write over does not wait for them any more: whoever shows it reads it again now
 */
export function createUnsent({ read, send, drafts, over = () => {}, uuid = () => crypto.randomUUID(), wait = setTimeout, stop = clearTimeout }) {
  // Each one: `value`, null once they have gone back; `mark`, the name of those words; `base`, the one that the server had when they began;
  // `kept`, whether it has them now, and `failed`, that it could not be. `touched`: when each one last changed here, so that an older answer does not count.
  const listeners = new Set(), tell = () => { for (const one of listeners) one(); }, all = new Map(), touched = new Map();
  let clock = 0, first = true, reading = null, queued = null;
  const touch = (key) => touched.set(key, ++clock);
  const inTab = () => { const left = [...all].filter(([, one]) => !one.kept).map(([key, { value, mark, base }]) => [key, { value, mark, base }]); drafts.set(TAB, left.length ? JSON.stringify(left) : null); };
  const later = (key, one, ms) => { stop(one.timer); one.timer = wait(() => put(key), ms); };

  // `keepalive`: the browser ends it also when the page goes.
  const ask = (key, { mark, value }) => send(UNSENT, { thing: key, mark, words: parsed(value) }, "PUT", { keepalive: true }).catch(() => null);
  /** Asks the server to keep it. One at a time for each thing: what is written meanwhile goes after it. */
  function put(key) {
    const one = all.get(key);
    if (!one || one.kept) return null;
    if (one.going) return one.going;
    stop(one.timer);
    const { mark, value } = one;
    one.asked = mark;
    return one.going = (async () => {
      const answer = await ask(key, one), status = answer?.status ?? 0;
      one.going = null;
      if (all.get(key) !== one) return;
      touch(key);
      // 404: it does not wait for them any more. There is nothing to keep, and the list that is read again says why. With `over` its agent took it back, and the server has put these words in what stays of it.
      const ended = status === 404 || answer?.body?.over === true;
      if (status >= 200 && status < 300 || status === 404) {
        one.failed = false;
        one.base = value === null ? null : mark;
        if (ended) over(key);
        if (one.mark !== mark) return put(key);
        one.kept = true;
        if (value === null) all.delete(key);
      } else {
        one.failed = true;
        // What the server does not take is not asked for again by itself.
        if (!status || status >= 500 || status === 429) later(key, one, AGAIN);
      }
      inTab();
      tell();
    })();
  }
  function set(key, value) {
    const one = all.get(key) ?? { value: null, base: null, failed: false, going: null };
    if (one.value === value) return;
    all.set(key, Object.assign(one, { value, mark: uuid(), kept: false }));
    touch(key);
    inTab();
    later(key, one, SOON);
  }

  /** What this tab had and the server did not say that it kept. It goes on, unless something newer was written in another page. */
  function fromTab(there) {
    for (const [key, own] of Array.isArray(parsed(drafts.get(TAB))) ? parsed(drafts.get(TAB)) : []) {
      if (all.has(key) || typeof own?.mark !== "string" || there.get(key)?.mark === own.mark || (there.get(key)?.mark ?? null) !== (own.base ?? null)) continue;
      const one = { value: own.value ?? null, mark: own.mark, base: own.base ?? null, kept: false, failed: false, going: null };
      all.set(key, one);
      later(key, one, 0);
    }
  }
  async function round() {
    const began = ++clock, body = await read(UNSENT);
    if (!Array.isArray(body?.unsent)) throw Object.assign(new Error("unsent_invalid"), { status: 502 });
    const there = new Map(body.unsent.map((one) => [one.thing, one]));
    if (first) { first = false; fromTab(there); }
    for (const key of new Set([...all.keys(), ...there.keys()])) {
      const own = all.get(key), its = there.get(key);
      if (own && !own.kept || (touched.get(key) ?? 0) > began) continue;
      if (its) all.set(key, { value: JSON.stringify(its.words), mark: its.mark, base: its.mark, kept: true, failed: false, going: null }); else all.delete(key);
    }
    for (const [key, one] of all) if (one.failed) put(key);
    inTab();
    tell();
  }
  /** Reads what there is. Whoever asks while it is being read gets the next one: what they have just done may not be in this one. */
  function load() {
    return queued ??= Promise.resolve(reading?.catch(() => {})).then(() => { queued = null; const mine = reading = round().finally(() => { if (reading === mine) reading = null; }); return mine; });
  }

  return { load, set, subscribe(one) { listeners.add(one); return () => listeners.delete(one); }, get: (key) => all.get(key)?.value ?? null,
    /** The server could not keep it: it is only here. */
    failed: (key) => Boolean(all.get(key)?.failed && all.get(key).value !== null),
    again: (key) => put(key),
    /** They go back to the words that there were, and those go only once nothing of theirs is over them. */
    ready: async (key) => { while (all.get(key)?.value === null && !all.get(key).failed) await put(key); },
    /** It was sent, or thrown away: the server erased it in the same step. */
    gone(key) { stop(all.get(key)?.timer); all.delete(key); touch(key); inTab(); },
    /** The page goes, or nobody sees it: nothing waits, not even for the one before. */
    flush: () => Promise.all([...all].map(([key, one]) => (one.going && one.asked !== one.mark ? ask(key, one) : put(key)))),
    /** Their session has ended: nothing of theirs is sent with the one of somebody else. */
    drop() { for (const { timer } of all.values()) stop(timer); all.clear(); } };
}
/** The same for whoever has no server behind, in memory: a test, or a page without it. */
export function unsentHere(kept = new Map()) {
  return { get: (key) => kept.get(key) ?? null, set: (key, value) => { if (value) kept.set(key, value); else kept.delete(key); }, failed: () => false, again: () => null, ready: async () => {}, gone: (key) => { kept.delete(key); } };
}
