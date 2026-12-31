// A window that opens or closes leaves under the finger something that was not being pressed. The second of two quick taps is of
// the same press as the first one, and there it does nothing. Both frames start it, for every <dialog> of their page: what is
// pressed is looked at before any page hears of it. What a list does when a row leaves is `settling`, in work-controls.js.
// The panel of a question (requests-view.js) counts as a window: on a phone it takes the place of the list, and what is
// approved there is not asked again. So does the line that says that what was in front has changed (`.ok-changed`), and that one has
// to be read: a finger that goes on pressing where it was neither says that it has read it nor approves what comes after it.
const TWICE = 500, READS = 1000, FINGER = 40, WINDOWS = ["dialog[open]", ".ok-panel.is-request", ".ok-changed"];
const shown = () => WINDOWS.map((one) => document.querySelectorAll(one).length).join();
/** @param {AbortSignal} [signal]  takes it back */
export function onePress(signal) {
  const notices = () => document.querySelectorAll(".ok-changed").length;
  let last = null, watch = null, were = 0, moved = 0;
  // From the first press: before it nothing is under a finger.
  function look() { were = notices(); watch = new MutationObserver(() => { const now = notices(); if (now !== were) { were = now; moved = performance.now(); } }); watch.observe(document, { childList: true, subtree: true }); }
  signal?.addEventListener("abort", () => watch?.disconnect(), { once: true });
  addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, and not to a place.
    if (!event.detail) return;
    if (!watch) look();
    const { timeStamp: at, clientX: x, clientY: y } = event, open = shown(), notice = notices(), other = last && last.notice !== notice;
    const soon = last && last.open !== open && at - Math.max(last.at, other ? moved : 0) < (other ? READS : TWICE);
    if (soon && Math.hypot(x - last.x, y - last.y) < FINGER) { event.preventDefault(); event.stopImmediatePropagation(); last.at = at; } else last = { at, x, y, open, notice };
  }, { capture: true, signal });
}
