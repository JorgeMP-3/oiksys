// A window that opens or closes leaves under the finger something that was not being pressed. The second of two quick taps is of
// the same press as the first one, and there it does nothing. Both frames start it, for every <dialog> of their page: what is
// pressed is looked at before any page hears of it. What a list does when a row leaves is `settling`, in work-controls.js.
const TWICE = 500, FINGER = 40;
/** @param {AbortSignal} [signal]  takes it back */
export function onePress(signal) {
  let last = null;
  addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, and not to a place.
    if (!event.detail) return;
    const { timeStamp: at, clientX: x, clientY: y } = event, open = document.querySelectorAll("dialog[open]").length;
    if (last && last.open !== open && at - last.at < TWICE && Math.hypot(x - last.x, y - last.y) < FINGER) { event.preventDefault(); event.stopImmediatePropagation(); last.at = at; } else last = { at, x, y, open };
  }, { capture: true, signal });
}
