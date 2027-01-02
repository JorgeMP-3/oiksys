import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";

const root = document.getElementById("root");
const view = createRoot(root);
export function show(tree) {
  flushSync(() => view.render(tree));
  root.dataset.frame = String(1 + Number(root.dataset.frame || 0));
  // Identical clock for the two renderers. Stop after a paint opportunity.
  if (root.dataset.frame === "1") requestAnimationFrame(() => requestAnimationFrame(() => {
    root.dataset.ready = String(performance.now());
  }));
}

const input = document.getElementById("input");
export const snapshot = JSON.parse(input.textContent);
input.remove();
