// OikSys frame v1 · a box to write in that is as high as its text, so that what is read before a yes is in sight whole. The styles ask for it with
// `field-sizing: content`, which not every browser knows. Only where the box does not have it, its height is measured here.
import { nothing } from "./lib/lit-html.js";
import { Directive, directive } from "./lib/directive.js";

const boxes = new Map();
let waits = false;

function measure(box) {
  if (!box.offsetWidth || getComputedStyle(box).fieldSizing === "content") return;
  // What is around it keeps its height meanwhile: the page does not jump under whoever is writing.
  const around = box.parentElement.style, held = around.minHeight;
  around.minHeight = `${box.parentElement.offsetHeight}px`;
  // A bar at its side would make the lines shorter than they are going to be.
  Object.assign(box.style, { height: "0", overflowY: "hidden" });
  const high = box.scrollHeight + box.offsetHeight - box.clientHeight + 1;
  Object.assign(box.style, { height: `${high}px`, overflowY: "" });
  around.minHeight = held;
}
function all() {
  waits = false;
  for (const box of boxes.keys()) if (box.isConnected) measure(box); else { boxes.delete(box); sizes.unobserve(box); }
}
/** Once what is being drawn is in its place, and before it is seen. */
const soon = () => { if (!waits) { waits = true; queueMicrotask(all); } };
// Another width, or coming into sight, is another number of lines. Its height is ours, or of whoever drags its corner.
const sizes = new ResizeObserver((some) => { for (const { target, contentRect: { width } } of some) if (boxes.has(target) && boxes.get(target) !== width) { boxes.set(target, width); requestAnimationFrame(() => target.isConnected && measure(target)); } });
document.fonts?.addEventListener("loadingdone", soon);

/** `<textarea .value=${text} @input=${write} ${wholeBox()}>`: the last thing of the box, so that it is measured with its text and after what writes in it. */
export const wholeBox = directive(class extends Directive {
  render() { return nothing; }
  update({ element }) {
    if (!boxes.has(element)) { boxes.set(element, 0); sizes.observe(element); element.addEventListener("input", () => measure(element)); }
    soon();
    return nothing;
  }
});
