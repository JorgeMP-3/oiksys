// Guarda de la caja de herramientas (oiksys-caja.v1). El BFF la pone como primer script de cada documento de una
// herramienta, antes que el suyo. La CSP no cierra WebRTC en Chromium (no aplica `webrtc 'block'`): una conexión RTC
// mandaría UDP a donde quisiera la herramienta. Esta guarda:
// - quita RTCPeerConnection y el resto de RTC del documento, sin vuelta atrás (no configurables);
// - retira cualquier marco hijo (iframe, object, embed…) en cuanto se inserta, también dentro de shadow DOM, antes de
//   que su documento corra nada: un marco srcdoc tendría su propio RTC intacto, y frame-src no lo para;
// - quita lo que crearía DOM sin pasar por ahí (setHTMLUnsafe, parseHTMLUnsafe) y document.open/write.
// Lo que se le escape solo lo frena la revisión: está en el «Límite conocido» del contrato.
(() => {
  const quitar = (o, k) => { try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch {} };
  for (const k of Object.getOwnPropertyNames(globalThis)) if (/^(webkit|moz)?RTC/.test(k)) quitar(globalThis, k);
  const MARCOS = "iframe, frame, frameset, object, embed, portal, fencedframe";
  const fuera = n => { if (n.nodeType !== 1) return; if (n.matches(MARCOS)) return n.remove(); for (const m of n.querySelectorAll(MARCOS)) m.remove(); };
  const mo = new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) fuera(n); });
  const observar = raiz => mo.observe(raiz, { childList: true, subtree: true });
  observar(document);
  const adjuntar = Element.prototype.attachShadow;
  Object.defineProperty(Element.prototype, "attachShadow", { value: function (...a) { const r = adjuntar.apply(this, a); observar(r); return r; }, writable: false, configurable: false });
  for (const [o, k] of [[Element.prototype, "setHTMLUnsafe"], [ShadowRoot.prototype, "setHTMLUnsafe"], [Document, "parseHTMLUnsafe"], [Document.prototype, "write"], [Document.prototype, "writeln"], [Document.prototype, "open"]]) quitar(o, k);
})();
