// Pretend shell · marca.js: the visible name in the {marca} and {MARCA} placeholders (contract oiksys-shell.v1).
(() => {
  const marca = "OikSys";
  const marcar = (t) => String(t).replaceAll("{MARCA}", marca.toUpperCase()).replaceAll("{marca}", marca);
  globalThis.oiksysMarcar = marcar;
  const pintar = (raiz) => {
    for (const el of raiz.querySelectorAll?.("[data-oiksys-marca]") ?? []) el.textContent = marcar(el.dataset.oiksysMarca);
  };
  pintar(document);
  new MutationObserver((cambios) => {
    for (const c of cambios) for (const n of c.addedNodes) if (n.nodeType === 1) pintar(n.parentNode ?? n);
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
