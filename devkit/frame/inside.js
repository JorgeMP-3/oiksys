// What a page of a tool finds in its frame (oiksys-caja.v1, «What stops, and what it says»). The portal and the simulator
// of the kit put it as the second script of each document, after the guard. The browser stops most of these things without a
// word: here each one either works in the way the frame allows or is told to the page around, which says it to the person.
//
// It is a comfort, not a barrier: the sandbox and the policy of the frame close the same with or without it, and the tool may
// undo what is here. So nothing the page around does may trust what arrives from it (caja.js).
(() => {
  if (globalThis.parent === globalThis) return;
  const { origin } = new URL(document.currentScript.src), home = parent;
  const tell = (kind, more) => home.postMessage({ v: 1, tipo: `oiksys-caja.v1/${kind}`, ...more }, origin);
  const say = (what, detail = "") => tell("notice", { what, detail: `${detail}`.slice(0, 200) });
  // The page around asks whether this is still the document that got the port (caja.js).
  let mark = null;
  addEventListener("message", ({ source, data }) => {
    if (source !== home || data?.v !== 1) return;
    if (data.tipo === "oiksys-caja.v1/puerto") mark ??= data.mark;
    if (data.tipo === "oiksys-caja.v1/there" && mark) tell("here", { mark });
  });
  const refused = (text, name = "NotAllowedError") => new DOMException(text, name);
  const define = (o, key, value) => { try { Object.defineProperty(o, key, { value, writable: true, configurable: true, enumerable: true }); } catch { /* the browser keeps its own */ } };
  const read = (o, key, get, set) => { try { Object.defineProperty(o, key, { get, set, configurable: true, enumerable: true }); } catch { /* the same */ } };

  // ── Copying ── It needs a press, like in any page: the browser gives the clipboard only then.
  function put(parts) {
    let done = false;
    const fill = (event) => { event.preventDefault(); event.stopImmediatePropagation(); for (const [type, text] of Object.entries(parts)) event.clipboardData.setData(type, text); done = true; };
    addEventListener("copy", fill, true);
    try { document.execCommand("copy"); } finally { removeEventListener("copy", fill, true); }
    return done; // not what execCommand says: Safari copies and answers false
  }
  const clipboard = navigator.clipboard ?? {}, native = { writeText: clipboard.writeText?.bind(clipboard), write: clipboard.write?.bind(clipboard) };
  const orNative = async (parts, way) => {
    if (put(parts)) return;
    try { if (!way) throw 0; await way(); } catch { say("copy"); throw refused("Nothing was copied: it only works while a press is being answered"); }
  };
  define(clipboard, "writeText", async (text) => orNative({ "text/plain": `${text}` }, native.writeText && (() => native.writeText(`${text}`))));
  define(clipboard, "write", async (items) => {
    const parts = {};
    for (const item of items) for (const type of ["text/plain", "text/html"]) if (item.types.includes(type)) parts[type] = await (await item.getType(type)).text();
    if (!Object.keys(parts).length) { say("copy", "write"); throw refused("Only text can be copied from here"); }
    return orNative(parts, native.write && (() => native.write(items)));
  });
  for (const key of ["readText", "read"]) define(clipboard, key, async () => { say("paste"); throw refused("The clipboard cannot be read from here"); });
  if (!navigator.clipboard) read(navigator, "clipboard", () => clipboard);

  // ── Printing ── The page around prints a copy of this document, on its own, in a frame where only our script runs.
  const sheetOf = (sheet) => { try { return [...sheet.cssRules].map((rule) => rule.cssText).join("\n"); } catch { return ""; } };
  function copyOfPage() {
    const copy = document.documentElement.cloneNode(true), before = document.querySelectorAll("*"), after = copy.querySelectorAll("*");
    // `before` starts with <html> and `after` with what is inside it.
    for (let i = 0; i < after.length; i++) {
      const from = before[i + 1], to = after[i];
      if (from.localName === "input") {
        if (/^(checkbox|radio)$/.test(from.type)) to.toggleAttribute("checked", from.checked);
        else if (!/^(password|file)$/.test(from.type)) to.setAttribute("value", from.value);
      } else if (from.localName === "textarea") to.textContent = from.value;
      else if (from.localName === "option") to.toggleAttribute("selected", from.selected);
      else if (from.localName === "style") to.textContent = sheetOf(from.sheet) || from.textContent;
      else if (from.localName === "link") to.setAttribute("href", from.href);
      else if (from.localName === "img") { to.setAttribute("src", from.currentSrc || from.src); to.removeAttribute("srcset"); to.removeAttribute("loading"); }
      else if (from.localName === "canvas") {
        const picture = document.createElement("img"), { width, height } = from.getBoundingClientRect();
        try { picture.src = from.toDataURL(); } catch { continue; }
        picture.style.cssText = `${from.style.cssText};width:${width}px;height:${height}px`; picture.className = from.className;
        to.replaceWith(picture);
      }
    }
    for (const sheet of document.adoptedStyleSheets ?? []) { const style = document.createElement("style"); style.textContent = sheetOf(sheet); copy.querySelector("head").append(style); }
    return copy.outerHTML;
  }
  define(globalThis, "print", () => {
    dispatchEvent(new Event("beforeprint"));
    try { tell("print", { title: document.title.slice(0, 120), html: copyOfPage() }); } finally { dispatchEvent(new Event("afterprint")); }
  });

  // ── What would leave the frame: a link, a download, a form with an address ──
  const here = () => location.href.split("#")[0];
  function link(event) {
    if (event.defaultPrevented) return;
    const a = event.composedPath().find((node) => node instanceof Element && node.matches("a[href], area[href]"));
    if (!a || /^javascript:/i.test(a.href)) return;
    if (!a.hasAttribute("download") && a.href.split("#")[0] === here() && a.href.includes("#")) return;
    event.preventDefault();
    say(a.hasAttribute("download") ? "download" : "link", /^(blob|data):/.test(a.href) ? "" : a.href);
  }
  addEventListener("click", link);
  addEventListener("auxclick", (event) => { if (event.button === 1) link(event); });
  // The usual way of downloading is a link that is never put in the page, so its click does not arrive above.
  for (const key of ["click", "dispatchEvent"]) {
    const plain = HTMLElement.prototype[key];
    define(HTMLAnchorElement.prototype, key, function (...a) { if (!this.isConnected) this.addEventListener("click", link, { once: true }); return plain.apply(this, a); });
  }
  define(globalThis, "open", (address = "") => { say("window", address); return null; });
  addEventListener("submit", (event) => {
    if (event.defaultPrevented || (event.submitter?.formMethod || event.target.method) === "dialog") return;
    event.preventDefault(); say("form", event.target.action);
  });
  define(HTMLFormElement.prototype, "submit", function () { say("form", this.action); });

  // ── The browser's own dialogs ── They answer what they answered before, as if nobody had chosen.
  define(globalThis, "alert", (text = "") => { say("dialog", text); });
  define(globalThis, "confirm", (text = "") => { say("dialog", text); return false; });
  define(globalThis, "prompt", (text = "") => { say("dialog", text); return null; });

  // ── Storage ── What it keeps lasts while the page is open, and that is said the first time it keeps something. The portal's
  // own script finds out that it is in a frame because the storage is closed (`pre.js`), so it still finds it closed.
  const portal = () => (document.currentScript?.src ?? "").startsWith(`${origin}/_shell/`);
  function memory() {
    const kept = new Map(), text = (value) => `${value}`;
    const own = {
      getItem: (key) => kept.get(text(key)) ?? null, key: (i) => [...kept.keys()][i] ?? null, removeItem: (key) => { kept.delete(text(key)); }, clear: () => kept.clear(),
      setItem: (key, value) => { say("storage", key); kept.set(text(key), text(value)); },
    };
    return new Proxy(own, {
      get: (_, key) => (key === "length" ? kept.size : own[key] ?? kept.get(key)), set: (_, key, value) => { own.setItem(key, value); return true; },
      has: (_, key) => key in own || kept.has(key), deleteProperty: (_, key) => { kept.delete(key); return true; },
      ownKeys: () => [...kept.keys()], getOwnPropertyDescriptor: (_, key) => (kept.has(key) ? { value: kept.get(key), writable: true, enumerable: true, configurable: true } : undefined),
    });
  }
  for (const key of ["localStorage", "sessionStorage"]) {
    const mine = memory();
    read(globalThis, key, () => { if (portal()) throw refused("The storage is closed", "SecurityError"); return mine; });
  }
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  if (cookie) read(Document.prototype, "cookie", () => "", () => { say("storage", "cookie"); });
  for (const [proto, key] of [[globalThis.IDBFactory?.prototype, "open"], [globalThis.CacheStorage?.prototype, "open"]]) {
    const plain = proto?.[key];
    if (plain) define(proto, key, function (...a) { say("storage", a[0]); return plain.apply(this, a); });
  }

  // ── What the policy and the guard take out ── The development server of the kit has a script of its own in the page.
  // The shell declares these two fonts even in private drafts, which can load only embedded fonts.
  // Keep the policy closed. There is nothing the author can fix about those declarations.
  const shellFonts = new Set(["archivo-latin-standard-5.3.0", "jetbrains-mono-latin-wght-5.3.0"]
    .map(name => origin + "/_frame/v1/fonts/" + name + ".woff2"));
  document.addEventListener("securitypolicyviolation", ({ effectiveDirective: rule, blockedURI: address, sourceFile }) => {
    if (/\/@vite\/client/.test(sourceFile ?? "")) return;
    if (rule === "font-src" && location.pathname.startsWith("/m/~draft-") && shellFonts.has(address.split("?")[0])) return;
    if (rule === "form-action") return say("form", address);
    if (/^style-src/.test(rule) && !/^https?:/.test(address)) return say("style", rule);
    if (/^(script|worker)-src/.test(rule) && !/^https?:/.test(address)) return say("code", `${rule} ${address}`);
    say("outside", address);
  });
  new MutationObserver((records) => {
    for (const { removedNodes } of records) for (const node of removedNodes) if (node.nodeType === 1 && node.matches("iframe, frame, object, embed")) say("embed", node.src ?? node.data ?? "");
  }).observe(document, { childList: true, subtree: true });
})();
