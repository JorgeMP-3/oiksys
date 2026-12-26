// OikSys frame v1 · Todo: the filter of the list the server wrote (src/frame-person.mjs).
import { startFrame } from "./work-frame.js";
import { fold } from "./search-model.js";

startFrame();
const input = document.querySelector("[data-ok-all-filter]"), none = document.querySelector("[data-ok-all-none]"), groups = [...document.querySelectorAll("[data-ok-all-group]")];
function filter() {
  const asked = fold(input.value).split(/\s+/).filter(Boolean);
  for (const group of groups) {
    const items = [...group.querySelectorAll("li")];
    for (const item of items) { const text = fold(item.textContent); item.hidden = !asked.every((word) => text.includes(word)); }
    group.hidden = items.every((item) => item.hidden);
  }
  none.hidden = groups.some((group) => !group.hidden);
}
input.addEventListener("input", filter);
// Enter opens the first one left, and Escape shows them all again.
input.addEventListener("keydown", (event) => {
  if (event.key === "Enter") groups.flatMap((group) => (group.hidden ? [] : [...group.querySelectorAll("li:not([hidden]) a")]))[0]?.click();
  if (event.key === "Escape" && input.value) { event.preventDefault(); input.value = ""; filter(); }
});
// The browser may give back what was written before.
if (input.value) filter();
