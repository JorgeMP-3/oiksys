// OikSys frame v1 · the address of a page where something opens over its list. One rule for all of them: opening is a step
// of the history, and closing takes it back instead of adding another one. Whoever closes, by whatever way, is as if they
// had opened nothing: Back leads to where they were before the list, and the list is where it was
// (docs/contracts/oiksys-frame-v1.md, «Closing is going back»; tests/over-list.test.mjs).

// The browser goes back a moment after it is asked to. If it never says that it has, the address is put right where it is.
const ANSWER = 1000;
// What a list moves in: the page on a phone, and the work of the page on a computer.
const movers = () => [document.scrollingElement, document.querySelector(".ok-stage")];
const heights = () => movers().map((one) => one?.scrollTop ?? 0);
/** The list where it was, and the row that has the focus in sight: on a computer another one may have been opened beside it. */
function settle(at) {
  movers().forEach((one, i) => { if (one) one.scrollTop = at[i]; });
  const row = document.activeElement?.closest?.(".ok-list-area [data-key]"), { top, bottom } = row?.getBoundingClientRect() ?? {};
  if (row && (bottom <= 0 || top >= innerHeight)) row.scrollIntoView({ block: "nearest" });
}

/**
 * Each entry of the history keeps the ones under it, from the list on, with how far each one was scrolled. What was opened
 * by its own address has none: closing it leaves the list in its place, and nobody goes out of the application.
 * @param {string[]} names  what says in the address that something is open: names of its query, or "#" for its fragment
 * @param {() => void} moved  the address changed under the page (Back, Forward), and what is on screen has to follow it
 * @param {(address: string) => string} [bare]  an address with nothing open, where taking its names off is not enough
 */
export function overList(names, moved, bare) {
  const url = (to) => new URL(to || location.pathname, location.href), text = ({ pathname, search, hash }) => pathname + search + hash;
  const here = () => url(location.href), own = () => history.state ?? {};
  /** What is open in an address, and its list without it. */
  const opened = (at) => names.flatMap((name) => (name === "#" ? [at.hash].filter(Boolean) : at.searchParams.getAll(name).map((value) => `${name}=${value}`)));
  const list = (at) => {
    if (bare) return bare(text(at));
    const alone = new URL(at);
    for (const name of names) alone.searchParams.delete(name);
    alone.searchParams.sort();
    return alone.search;
  };
  let seen, ahead = null;
  const note = () => { seen = { address: here(), own: own() }; };
  const put = (how, to, state) => { history[how](state, "", text(to)); note(); };
  /** What an entry keeps when it comes over another one. */
  const over = (from, its, next) => {
    if (!opened(next).length) return {};
    const { under = [], list: first = list(from) } = opened(from).length ? its : { list: list(next) };
    return { list: first, under: [...under, { to: text(from), at: heights() }] };
  };

  function write(how, to) {
    // On its way back: what the page says meanwhile is done on arriving.
    if (ahead) { ahead.said = to; ahead.then.push([how, to]); return; }
    const next = url(to), now = here(), open = opened(now), left = opened(next);
    if (text(next) === text(now)) return;
    if (left.length < open.length && left.every((one) => open.includes(one)) && list(next) === list(now)) return close(how, now, next, left);
    put(how, next, how === "pushState" ? over(now, own(), next) : own());
  }
  /** `left`: what is still open in `next`, as when a piece was opened from «Aprobar varias». */
  function close(how, now, next, left) {
    const { under = [], list: first } = own(), steps = [...under, { to: text(now) }], after = left.length ? own() : {};
    // The first step where something is open that no longer is, and the one under it, when it is the one to go back to.
    const gone = steps.findIndex((step) => opened(url(step.to)).some((one) => !left.includes(one)));
    const below = gone > 0 && opened(url(steps[gone - 1].to)).length === left.length ? steps[gone - 1] : null, same = Boolean(below) && list(url(below.to)) === list(next);
    // Opening it led by itself to another list: «Nuevo pendiente», from Avisos. Whoever closes it goes back to the one they
    // were in; what the page does, once it is saved, leaves them in the other one, as a step more.
    const another = Boolean(below) && !same && list(now) === first;
    if (another && how === "replaceState") return put(how, next, after);
    const back = steps.length - (below ? gone : gone + 1);
    if (!back) return put("replaceState", next, after);
    // What they changed in the list meanwhile, a filter or a period, stays in it.
    const address = another ? below.to : text(next);
    ahead = { said: address, address, another, at: same ? below.at : null, then: [], late: setTimeout(arrive, ANSWER) };
    if (same) queueMicrotask(() => settle(below.at));
    history.go(-back);
  }
  function arrive() {
    const { address, another, at, then, late } = ahead, to = url(address);
    clearTimeout(late);
    ahead = null;
    if (text(here()) !== address) put("replaceState", to, opened(to).length ? own() : {}); else note();
    if (then.length) return then.forEach(([how, said]) => write(how, said));
    if (another) moved();
    // Some browsers put the page by themselves where it was, a moment later.
    if (at) requestAnimationFrame(() => settle(at));
  }

  if (!history.state) history.replaceState({}, "", location.href);
  note();
  addEventListener("popstate", () => {
    if (ahead) return arrive();
    const { address, own: its } = seen, under = its.under?.at(-1);
    // A link to a place of this same page is a step too, which only the browser has written.
    if (!history.state) history.replaceState(over(address, its, here()), "", location.href);
    note();
    moved();
    if (under?.to === text(seen.address) && opened(seen.address).length < opened(address).length) requestAnimationFrame(() => settle(under.at));
  });

  const told = () => (ahead ? url(ahead.said) : location);
  return { search: () => told().search, hash: () => told().hash, href: () => told().href, push: (to) => write("pushState", to), replace: (to) => write("replaceState", to) };
}
