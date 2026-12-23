// OikSys frame v1 · the connector guides: the frame, and the button that copies an address.
import { session } from "./page.js";
import T from "./es.js";

const t = T.connect;
for (const button of session ? document.querySelectorAll("[data-ok-copy]") : []) {
  button.addEventListener("click", async () => {
    const text = document.getElementById(button.dataset.okCopy)?.textContent ?? "";
    try { await navigator.clipboard.writeText(text); button.textContent = t.copied; } catch { button.textContent = t.copyFailed; }
    setTimeout(() => { button.textContent = t.copy; }, 2000);
  });
}
