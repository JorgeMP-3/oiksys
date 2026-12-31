// In the frame of a page that is being tried: whether somebody has something half written. The bar asks before it shows a new
// version (bar.js). The simulator adds it to the document only with the bar; OikSys has no such script.
(() => {
  const home = parent;
  let written = false;
  addEventListener("input", (e) => { if (e.isTrusted) written = Boolean(e.target?.value); }, true);
  addEventListener("submit", () => { written = false; }, true);
  addEventListener("message", ({ source, data }) => {
    if (source !== home || data !== "oiksys-sim:writing") return;
    const field = document.activeElement?.matches("input, textarea, select, [contenteditable]") === true;
    home.postMessage({ oiksysSimWriting: Boolean(document.querySelector("dialog[open], [role=dialog]")) || (written && field) }, "*");
  });
})();
