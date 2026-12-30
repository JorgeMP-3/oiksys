// OikSys frame v1 · the way into the search, the same on every page: its button, «/» and Ctrl or ⌘+K open the layer that
// the build left in the bar (src/render-search.mjs). What finds things (search.js) is asked for the first time it opens, so
// a page that is only read never requests it.

// A field of a layer that has just closed may still have the focus, and nobody is writing in it.
const typing = (node) => (Boolean(node?.isContentEditable) || /^(INPUT|TEXTAREA|SELECT)$/.test(node?.tagName ?? "")) && !node.closest?.("dialog:not([open])");
const asks = ({ key, ctrlKey, metaKey }) => (key === "/" ? !ctrlKey && !metaKey : key.toLowerCase() === "k" && (ctrlKey || metaKey));

/**
 * @param {Element} box  the [data-ok-search] of the bar
 * @param {() => object} about  what startSearch() needs to know of this page
 * @returns {(event: KeyboardEvent) => void}  what a key of the page does
 */
export function opensSearch(box, about) {
  const part = (name) => box.querySelector(`[data-ok-search-${name}]`), opener = part("open"), layer = part("layer"), input = part("input");
  let found = null;
  // One that did not arrive is asked for again with the next letter, or the next time it opens.
  const ready = () => (found ??= import("./search.js").then(({ startSearch }) => startSearch(box, about()), () => { found = null; }));
  function open() {
    layer.showModal();
    opener.setAttribute("aria-expanded", "true");
    input.focus();
    ready().then((search) => search?.opened());
  }
  opener.addEventListener("click", open);
  input.addEventListener("input", () => { if (!found) ready().then((search) => search?.opened()); });
  // The browser gives the focus back to where it was.
  layer.addEventListener("close", () => { opener.setAttribute("aria-expanded", "false"); if (layer.contains(document.activeElement)) document.activeElement.blur(); });
  return (event) => {
    if (event.defaultPrevented || event.altKey || !asks(event) || !opener.getClientRects().length) return;
    // Open, «/» is a letter, and Ctrl or ⌘+K does not go to the bar of the browser.
    if (layer.open) { if (event.key !== "/") { event.preventDefault(); input.focus(); } return; }
    // Not over a question that waits for an answer.
    if (typing(event.target) || [...document.querySelectorAll("dialog")].some((other) => other.open)) return;
    event.preventDefault();
    open();
  };
}
