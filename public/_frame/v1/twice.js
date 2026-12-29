// A window that opens or closes leaves under the finger something that was not being pressed. The second of two quick taps is of
// the same press as the first one, and there it does nothing. Both frames start it, for every <dialog> of their page: what is
// pressed is looked at before any page hears of it. What a list does when a row leaves is `settling`, in work-controls.js.
// The panel of a question (requests-view.js) counts as a window: on a phone it takes the place of the list, and what is
// approved there is not asked again. So does the line that says that what was in front has changed.
const TWICE = 500, FINGER = 40, WINDOWS = ["dialog[open]", ".ok-panel.is-request", ".ok-changed"];
const shown = () => WINDOWS.map((one) => document.querySelectorAll(one).length).join();
/** @param {AbortSignal} [signal]  takes it back */
export function onePress(signal) {
  let last = null;
  addEventListener("click", (event) => {
    // The keyboard goes to what has the focus, and not to a place.
    if (!event.detail) return;
    const { timeStamp: at, clientX: x, clientY: y } = event, open = shown();
    if (last && last.open !== open && at - last.at < TWICE && Math.hypot(x - last.x, y - last.y) < FINGER) { event.preventDefault(); event.stopImmediatePropagation(); last.at = at; } else last = { at, x, y, open };
  }, { capture: true, signal });
}
