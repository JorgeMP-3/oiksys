// Visible name in a page of a module (oiksys#10, docs/contracts/oiksys-shell-v1.md). It goes in <head>, after pre.js
// and before the scripts of the module. Only what the module declares as a template is touched, never its data:
// - in the HTML, an element with data-oiksys-marca="<template>": its text becomes the template with the name, also if
//   the element arrives later;
// - in JavaScript, window.oiksysMarcar(template), before putting data in it.
// Template: «marca» or «MARCA» between braces. The name is that of the build output that serves this file (the build
// replaces the only literal marker below); the BFF chooses the output with the setting of Plane and this file is not
// cached, so it is today's and does not change during the visit.
(() => {
  const MARCADOR = /\{(marca|MARCA)\}/g, ATRIBUTO = "data-oiksys-marca";
  const nombre = "{marca}";
  const marcar = text => String(text).replace(MARCADOR, (_, m) => m === "MARCA" ? nombre.toUpperCase() : nombre);
  const poner = el => {
    const texto = marcar(el.getAttribute(ATRIBUTO));
    if (el.textContent !== texto) el.textContent = texto; // With no changes nothing is written: nothing to observe.
  };
  const cada = nodo => {
    if (nodo.nodeType !== 1) return;
    if (nodo.hasAttribute(ATRIBUTO)) poner(nodo);
    nodo.querySelectorAll(`[${ATRIBUTO}]`).forEach(poner);
  };
  window.oiksysMarcar = marcar;
  new MutationObserver(cambios => {
    for (const c of cambios) {
      if (c.type === "attributes") cada(c.target);
      else c.addedNodes.forEach(cada);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: [ATRIBUTO] });
  cada(document.documentElement);
})();
