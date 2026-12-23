// Nombre visible en una página de módulo (oiksys#10, docs/contracts/oiksys-shell-v1.md). Va en <head>, detrás
// de pre.js y antes de los scripts del módulo. Solo se toca lo que el módulo declara plantilla, nunca sus datos:
// - en el HTML, un elemento con data-oiksys-marca="<plantilla>": su texto pasa a ser la plantilla con el
//   nombre, también si el elemento llega después;
// - en JavaScript, window.oiksysMarcar(plantilla), antes de meter datos en ella.
// Plantilla: «marca» o «MARCA» entre llaves. El nombre es el de la salida del build que sirve este fichero (el
// build sustituye el único marcador literal de abajo); el BFF elige la salida con el ajuste de Plane y este
// fichero no se guarda en caché, así que es el de hoy y no cambia durante la visita.
(() => {
  const MARCADOR = /\{(marca|MARCA)\}/g, ATRIBUTO = "data-oiksys-marca";
  const nombre = "{marca}";
  const marcar = text => String(text).replace(MARCADOR, (_, m) => m === "MARCA" ? nombre.toUpperCase() : nombre);
  const poner = el => {
    const texto = marcar(el.getAttribute(ATRIBUTO));
    if (el.textContent !== texto) el.textContent = texto; // Sin cambios no se escribe: nada que observar.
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
