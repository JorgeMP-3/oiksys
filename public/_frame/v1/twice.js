// A window that opens or closes leaves under the finger something that was not being pressed. The second of two quick taps is of
// the same press as the first one, and there it does nothing. Both frames start it, for every <dialog> of their page: what is
// pressed is looked at before any page hears of it. What a list does when a row leaves is `settling`, in work-controls.js.
// The panel of a question (requests-view.js) counts as a window: on a phone it takes the place of the list, and what is
// approved there is not asked again. So does the line that says that what was in front has changed (`.ok-changed`), and that one has
// to be read: a finger that goes on pressing where it was neither says that it has read it nor approves what comes after it.
// The time is counted from when the window came or went, and not only from the press: the answer of the server may take longer than
// that, and whoever presses again meanwhile, because nothing happened, is still pressing the same thing. One panel in the place of
// another (`data-of`, once it says something) has to be read too: its yes comes exactly where the one that they pressed was.
const TWICE = 500, READS = 1000, FINGER = 40, WINDOWS = ["dialog[open]", ".ok-panel.is-request", ".ok-changed"];
const shown = () => WINDOWS.map((one) => document.querySelectorAll(one).length).join(), panelNow = () => document.querySelector(".ok-panel.is-request")?.dataset.of ?? "";
/** @param {AbortSignal} [signal]  takes it back */
export function onePress(signal) {
  const notices = () => document.querySelectorAll(".ok-changed").length;
  let last = null, watch = null, were = "", whose = "", moved = 0;
  // From the first press: before it nothing is under a finger.
  function look() { were = shown(); whose = panelNow(); watch = new MutationObserver(() => { const now = shown(), of = panelNow() || whose; if (now !== were || of !== whose) { were = now; whose = of; moved = performance.now(); } }); watch.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "data-of"] }); }
  signal?.addEventListener("abort", () => watch?.disconnect(), { once: true });
  addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, and not to a place.
    if (!event.detail) return;
    if (!watch) look();
    const { timeStamp: at, clientX: x, clientY: y } = event, open = shown(), notice = notices(), of = panelNow(), another = last?.of && of && last.of !== of;
    const soon = last && (last.open !== open || another) && at - Math.max(last.at, moved) < (another || last.notice !== notice ? READS : TWICE);
    if (soon && Math.hypot(x - last.x, y - last.y) < FINGER) { event.preventDefault(); event.stopImmediatePropagation(); last.at = at; } else last = { at, x, y, open, notice, of };
  }, { capture: true, signal });
}
