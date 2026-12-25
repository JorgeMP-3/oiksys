// Pretend shell · marca.js: the visible name in the {marca} and {MARCA} placeholders (contract oiksys-shell.v1).
(() => {
  const marca = "OikSys"; // the tests of a tool change this very line to try another name
  const applyBrand = (t) => String(t).replaceAll("{MARCA}", marca.toUpperCase()).replaceAll("{marca}", marca);
  globalThis.oiksysMarcar = applyBrand;
  const paint = (root) => {
    for (const el of root.querySelectorAll?.("[data-oiksys-marca]") ?? []) el.textContent = applyBrand(el.dataset.oiksysMarca);
  };
  paint(document);
  new MutationObserver((changes) => {
    for (const c of changes) for (const n of c.addedNodes) if (n.nodeType === 1) paint(n.parentNode ?? n);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
