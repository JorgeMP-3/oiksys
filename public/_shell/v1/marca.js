// Visible name in a page of a module (docs/contracts/oiksys-shell-v1.md). It goes in <head>, after pre.js
// and before the scripts of the module. Only what the module declares as a template is touched, never its data:
// - in the HTML, an element with data-oiksys-marca="<template>": its text becomes the template with the name, also if
//   the element arrives later;
// - in JavaScript, window.oiksysMarcar(template), before putting data in it.
// Template: «marca» or «MARCA» between braces. The build replaces the only literal marker below.
(() => {
  const PLACEHOLDER = /\{(marca|MARCA)\}/g, ATTRIBUTE = "data-oiksys-marca";
  const name = "{marca}";
  const applyBrand = text => String(text).replace(PLACEHOLDER, (_, m) => m === "MARCA" ? name.toUpperCase() : name);
  const put = el => {
    const text = applyBrand(el.getAttribute(ATTRIBUTE));
    if (el.textContent !== text) el.textContent = text; // With no changes nothing is written: nothing to observe.
  };
  const each = node => {
    if (node.nodeType !== 1) return;
    if (node.hasAttribute(ATTRIBUTE)) put(node);
    node.querySelectorAll(`[${ATTRIBUTE}]`).forEach(put);
  };
  window.oiksysMarcar = applyBrand;
  new MutationObserver(changes => {
    for (const c of changes) {
      if (c.type === "attributes") each(c.target);
      else c.addedNodes.forEach(each);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: [ATTRIBUTE] });
  each(document.documentElement);
})();
