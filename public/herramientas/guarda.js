// Guard of the box of the tools (oiksys-caja.v1). The BFF puts it as the first script of each document of a tool,
// before its own. The CSP does not close WebRTC in Chromium (it does not apply `webrtc 'block'`): an RTC connection
// would send UDP wherever the tool wanted. This guard:
// - removes RTCPeerConnection and the rest of RTC from the document, with no way back (not configurable);
// - removes any child frame (iframe, object, embed…) as soon as it is inserted, also inside shadow DOM, before its
//   document runs anything: a srcdoc frame would have its own RTC intact, and frame-src does not stop it;
// - removes what would create DOM without going through there (setHTMLUnsafe, parseHTMLUnsafe) and document.open/write.
// Only the review stops what escapes it: it is in the «Known limit» of the contract.
(() => {
  const removeProperty = (o, k) => { try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch {} };
  for (const k of Object.getOwnPropertyNames(globalThis)) if (/^(webkit|moz)?RTC/.test(k)) removeProperty(globalThis, k);
  const FRAMES = "iframe, frame, frameset, object, embed, portal, fencedframe";
  const dropFrames = n => { if (n.nodeType !== 1) return; if (n.matches(FRAMES)) return n.remove(); for (const m of n.querySelectorAll(FRAMES)) m.remove(); };
  const mo = new MutationObserver(rs => { for (const r of rs) for (const n of r.addedNodes) dropFrames(n); });
  const observe = root => mo.observe(root, { childList: true, subtree: true });
  observe(document);
  const attach = Element.prototype.attachShadow;
  Object.defineProperty(Element.prototype, "attachShadow", { value: function (...a) { const r = attach.apply(this, a); observe(r); return r; }, writable: false, configurable: false });
  for (const [o, k] of [[Element.prototype, "setHTMLUnsafe"], [ShadowRoot.prototype, "setHTMLUnsafe"], [Document, "parseHTMLUnsafe"], [Document.prototype, "write"], [Document.prototype, "writeln"], [Document.prototype, "open"]]) removeProperty(o, k);
})();
