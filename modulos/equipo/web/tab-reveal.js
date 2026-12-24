// The chosen tab stays in view (#487, oiksys-app#1303). The strip (.ok-tabs) scrolls sideways when the tabs do not
// fit, and the chosen one is brought into view with some room at the edge, where the strip fades. Once at load is not
// enough: the frame mounts after this script (mount.js puts the rail and the top bar around the page, and the strip
// gets another width), the letter arrives, the window is resized or turned. So the strip itself is watched, with a
// ResizeObserver: no event of the frame is needed, and none is in its contract.
export const FADE = 56;

/** Scrolls `list` just enough for `button` to be whole in view, `fade` px away from either edge. No animation: this
 *  is a correction of the layout, not a movement the person asked for (so nothing to reduce for reduced motion). */
export function reveal(list, button, fade = FADE) {
  const box = list.getBoundingClientRect(), r = button.getBoundingClientRect();
  const by = r.left < box.left + fade ? r.left - (box.left + fade) : r.right > box.right - fade ? r.right - (box.right - fade) : 0;
  if (!by) return false;
  const left = list.scrollLeft + by;
  if (typeof list.scrollTo === "function") list.scrollTo({ left, behavior: "instant" }); else list.scrollLeft = left;
  return true;
}

/** Brings the chosen tab (`current()`, or nothing) back into view every time the strip changes size.
 *  Returns the observer (to disconnect), or null where there is no ResizeObserver: the page then keeps what it had. */
export function keepRevealed(list, current, { Observer = globalThis.ResizeObserver, fade = FADE, also = [] } = {}) {
  if (typeof Observer !== "function") return null;
  const observer = new Observer(() => { const button = current(); if (button) reveal(list, button, fade); });
  // `also`: boxes whose change of size tells the strip was moved even if its own width came out the same (the page's
  // host, which the frame wraps and pads when it mounts: moving a scrolled element puts its scroll back to the start).
  for (const node of [list, ...also]) if (node) observer.observe(node);
  return observer;
}
