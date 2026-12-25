// Guard of the box of the tools (oiksys-caja.v1). The BFF puts it as the first script of each document of a tool,
// before its own. The CSP does not close WebRTC in Chromium (it does not apply `webrtc 'block'`): an RTC connection
// would send UDP wherever the tool wanted. Nor does it close what a <link rel="dns-prefetch">, "preconnect" or
// "prerender" asks for: with the data written in the name, the lookup alone takes it out. This guard:
// - removes RTCPeerConnection and the rest of RTC from the document, with no way back (not configurable);
// - removes any child frame (iframe, object, embed…) as soon as it is inserted, also inside shadow DOM, before its
//   document runs anything: a srcdoc frame would have its own RTC intact, and frame-src does not stop it;
// - removes what would create DOM without going through there (setHTMLUnsafe, parseHTMLUnsafe) and document.open/write;
// - never lets a `rel` say one of those three. The lookup leaves when the link is inserted, before an observer hears of
//   it, so what is closed is every way of writing one. The BFF does not serve a document that brings it.
// The tool shares these prototypes and can change them: what runs after its first script calls only what was kept here.
// Only the review stops what escapes it: it is in the «Known limit» of the contract.
(() => {
  const { apply, defineProperty: define, getOwnPropertyDescriptor: own } = Reflect;
  const removeProperty = (o, k) => { try { Object.defineProperty(o, k, { value: undefined, writable: false, configurable: false }); } catch {} };
  for (const k of Object.getOwnPropertyNames(globalThis)) if (/^(webkit|moz)?RTC/.test(k)) removeProperty(globalThis, k);
  const getter = (proto, key) => { const { get } = own(proto, key); return o => apply(get, o, []); };
  const matches = Element.prototype.matches, all = Element.prototype.querySelectorAll, remove = Element.prototype.remove;
  const typeOf = getter(Node.prototype, "nodeType"), added = getter(MutationRecord.prototype, "addedNodes");
  // By index: an iterator is one more thing the tool could have changed.
  const each = (list, f) => { for (let i = 0, x; (x = list[i]); i++) f(x); };
  const FRAMES = "iframe, frame, frameset, object, embed, portal, fencedframe";
  const dropFrames = n => { if (typeOf(n) !== 1) return; if (apply(matches, n, [FRAMES])) return apply(remove, n, []); each(apply(all, n, [FRAMES]), m => apply(remove, m, [])); };
  const mo = new MutationObserver(rs => each(rs, r => each(added(r), dropFrames))), nativeObserve = MutationObserver.prototype.observe;
  const observe = root => apply(nativeObserve, mo, [root, { childList: true, subtree: true }]);
  observe(document);
  const method = (proto, key, make) => { const native = proto && own(proto, key)?.value; if (native) define(proto, key, { value: make(native), writable: false, configurable: false }); };
  const setter = (proto, key, make) => { const d = proto && own(proto, key); if (d?.set) define(proto, key, { get: d.get, set: make(d.set), enumerable: d.enumerable, configurable: false }); };
  method(Element.prototype, "attachShadow", native => function (...a) { const r = apply(native, this, a); observe(r); return r; });

  // What says a hint, also written with character references (dns&#45;prefetch), which HTML decodes in an attribute.
  const { toLowerCase, includes, slice } = String.prototype, { fromCharCode } = String, { exec } = RegExp.prototype, int = parseInt;
  const lower = s => apply(toLowerCase, s, []), has = (s, part) => apply(includes, s, [part]);
  const hints = s => { const t = lower(s); return has(t, "dns-prefetch") || has(t, "preconnect") || has(t, "prerender"); };
  const rewrite = (s, re, change) => { let out = "", from = 0, m; while ((m = apply(exec, re, [s]))) { out += apply(slice, s, [from, m.index]) + change(m); from = re.lastIndex; } return out + apply(slice, s, [from]); };
  const plain = s => rewrite(s, /&#(?:x([0-9a-f]+)|([0-9]+));?/gi, m => { const n = m[1] ? int(m[1], 16) : int(m[2], 10); return n < 128 ? fromCharCode(n) : m[0]; });
  // Markup with a hint loses its links, which become elements that mean nothing. Any other comes out as it went in.
  const markup = s => hints(plain(s)) ? rewrite(s, /<(?:[^\s<>/]*:)?link/gi, m => m[0] + "-") : s;

  // The attribute, by each of its writers. An attribute that would say a hint is not written.
  const nameOf = getter(Attr.prototype, "localName"), valueOf = getter(Attr.prototype, "value");
  const isRel = n => typeOf(n) === 2 && lower(nameOf(n)) === "rel";
  const attribute = native => function (name, value) { if (arguments.length < 2) return apply(native, this, arguments); name = `${name}`; value = `${value}`; if (lower(name) !== "rel" || !hints(value)) return apply(native, this, [name, value]); };
  method(Element.prototype, "setAttribute", attribute);
  method(Element.prototype, "setAttributeNS", native => function (space, name, value) { if (arguments.length < 3) return apply(native, this, arguments); name = `${name}`; value = `${value}`; if (lower(name) !== "rel" || !hints(value)) return apply(native, this, [space, name, value]); });
  const node = native => function (attr) { let bad = false; try { bad = isRel(attr) && hints(valueOf(attr)); } catch {} return bad ? null : apply(native, this, arguments); };
  for (const k of ["setAttributeNode", "setAttributeNodeNS"]) method(Element.prototype, k, node);
  for (const k of ["setNamedItem", "setNamedItemNS"]) method(NamedNodeMap.prototype, k, node);
  const written = native => function (value) { let rel = false; try { rel = isRel(this); } catch {} if (rel && value !== null && value !== undefined) { value = `${value}`; if (hints(value)) return; } apply(native, this, [value]); };
  setter(Attr.prototype, "value", written);
  for (const k of ["nodeValue", "textContent"]) setter(Node.prototype, k, written);
  const direct = native => function (value) { value = `${value}`; if (!hints(value)) apply(native, this, [value]); };
  setter(HTMLLinkElement.prototype, "rel", direct);
  // The list of a link is told from a classList, which may say what it likes.
  const lists = new WeakSet(), { add: keep, has: kept } = WeakSet.prototype, relList = own(HTMLLinkElement.prototype, "relList");
  define(HTMLLinkElement.prototype, "relList", { get() { const list = apply(relList.get, this, []); apply(keep, lists, [list]); return list; }, set: direct(relList.set), enumerable: true, configurable: false });
  const ofLink = list => apply(kept, lists, [list]);
  for (const k of ["add", "replace", "toggle"]) method(DOMTokenList.prototype, k, native => function (...a) {
    if (ofLink(this)) for (let i = 0; i < a.length; i++) if (k !== "toggle" || i === 0) { a[i] = `${a[i]}`; if (hints(a[i])) return k === "add" ? undefined : false; }
    return apply(native, this, a);
  });
  setter(DOMTokenList.prototype, "value", native => function (value) { if (ofLink(this)) { value = `${value}`; if (hints(value)) return; } apply(native, this, [value]); });

  // The parsers. What writes markup is one of these or is removed, also what a later browser brings.
  const text = at => native => function (...a) { if (a[at] !== undefined) a[at] = markup(`${a[at]}`); return apply(native, this, a); };
  const html = native => function (value) { apply(native, this, [value === null ? "" : markup(`${value}`)]); };
  for (const proto of [Element.prototype, ShadowRoot.prototype]) { setter(proto, "innerHTML", html); method(proto, "setHTML", text(0)); }
  setter(Element.prototype, "outerHTML", html);
  method(Element.prototype, "insertAdjacentHTML", text(1));
  method(Range.prototype, "createContextualFragment", text(0));
  method(Document, "parseHTML", text(0));
  method(Document.prototype, "execCommand", text(2));
  const KNOWN = ["innerHTML", "outerHTML", "insertAdjacentHTML", "getHTML", "setHTML", "parseHTML"];
  for (const o of [Element.prototype, ShadowRoot.prototype, DocumentFragment.prototype, Document.prototype, Document])
    for (const k of Object.getOwnPropertyNames(o)) if (/HTML/.test(k) && !KNOWN.includes(k)) removeProperty(o, k);
  for (const k of ["write", "writeln", "open"]) removeProperty(Document.prototype, k);
  removeProperty(globalThis, "XSLTProcessor");
  // XML can also build the word with an entity of its own, so there the finished document is looked at.
  const docAll = Document.prototype.querySelectorAll, partAll = DocumentFragment.prototype.querySelectorAll, inside = getter(HTMLTemplateElement.prototype, "content");
  const read = Element.prototype.getAttribute, drop = Element.prototype.removeAttribute;
  const clean = root => each(apply(typeOf(root) === 9 ? docAll : partAll, root, ["[rel], template"]), el => {
    if (hints(apply(read, el, ["rel"]) ?? "")) apply(drop, el, ["rel"]);
    let content; try { content = inside(el); } catch {} if (content) clean(content);
  });
  method(DOMParser.prototype, "parseFromString", native => function (...a) { if (a.length) a[0] = markup(`${a[0]}`); const d = apply(native, this, a); clean(d); return d; });
})();
