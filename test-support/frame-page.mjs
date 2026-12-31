// A page as far as the built shell.js and search.js of the frame need it, for the tests that run them
// (tests/frame-search.test.mjs, tests/frame-chrome.test.mjs). Each test gives every page its own copy of the
// built scripts (modules are cached by address). `asked` holds every request but the role matrix and the person's
// view; each one stays in the air until the test answers it. `when` are the elements
// marked data-ok-if, by its value ("search", "views"); with `rolesDown`, the role matrix does not answer. The titles of Guías, which the search box reads once, are answered
// and not recorded either (`titles`: the list, or a promise of it for a test about a late one).
import { cp } from "node:fs/promises";
import { join } from "node:path";
import ES from "../public/_frame/v1/es.js";

// The scripts of a build, and nothing else, where a page can import them: the frame's and the ones they
// import from the root (../../*.js).
export const copyScripts = (dist, copy) => cp(dist, copy, { recursive: true, filter: (source) => {
  const inside = source.slice(dist.length);
  return inside === "" || inside === "/_frame" || inside === "/_frame/v1" || /^(\/_frame\/v1)?\/[^/]+\.js$/.test(inside);
} });
// Every element under `node` (itself included) that `is` what is looked for.
export const all = (node, is) => [...(is(node) ? [node] : []), ...node.children.flatMap((child) => all(child, is))];
// `matrix`: the role matrix /roles.json answers with, for a test about what a role sees in the menu.
// `views`: what GET /api/views/v1/active answers ([status, body]); by default 404, as with Views off.
export function fakePage({ rolesDown = false, session = null, matrix = null, views = [404, { error: { code: "not_found" } }], titles = { plane: { title: "Encuentra tu proyecto", video: true } } } = {}) {
  const page = { asked: [], went: [], signedOut: false, window: {}, active: null, parts: new Map(), before: [], after: [] };
  const asNode = (kid) => (typeof kid === "string" ? Object.assign(node("#text"), { text: kid }) : kid);
  const node = (tag = "div") => {
    const attrs = new Map(), listeners = new Map(), classes = new Set();
    const self = { tagName: tag.toUpperCase(), attrs, listeners, classes, children: [], dataset: {}, style: { setProperty() {} }, hidden: false, inert: false, value: "", text: "", isConnected: true, shown: true, parent: null,
      get id() { return attrs.get("id") ?? ""; },
      get textContent() { return self.text + self.children.map((child) => child.textContent).join(""); },
      set textContent(value) { self.text = String(value); self.children = []; },
      set innerHTML(value) { self.text = ""; },
      classList: { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name), toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) },
      setAttribute: (name, value) => { attrs.set(name, String(value)); if (name === "class") for (const item of String(value).split(" ")) classes.add(item); if (name === "hidden") self.hidden = true; },
      getAttribute: (name) => attrs.get(name) ?? null, removeAttribute: (name) => attrs.delete(name), hasAttribute: (name) => attrs.has(name),
      toggleAttribute: (name, on) => (on ? attrs.set(name, "") : attrs.delete(name)),
      // A string is appended as text, as in a browser.
      append: (...kids) => { for (const kid of kids.map(asNode)) { kid.parent = self; kid.isConnected = true; self.children.push(kid); } }, prepend: (kid) => { kid.parent = self; kid.isConnected = true; self.children.unshift(kid); },
      replaceChildren: (...kids) => { self.children = []; self.text = ""; self.append(...kids); },
      contains: (other) => { for (let at = other; at; at = at.parent) if (at === self) return true; return false; },
      closest(selector) {
        if (!/^\.[\w-]+$/.test(selector)) throw new Error(`Unsupported frame selector: ${selector}`);
        for (let at = self; at; at = at.parent) if (at.classList.contains(selector.slice(1))) return at;
        return null;
      },
      remove: () => { self.isConnected = false; if (self.parent) self.parent.children = self.parent.children.filter((child) => child !== self); },
      // A part of the page has no parent here: what is put before it goes to `page.before`, in order.
      before: (...kids) => { for (const kid of kids.map(asNode)) { if (self.parent) { kid.parent = self.parent; self.parent.children.splice(self.parent.children.indexOf(self), 0, kid); } else page.before.push(kid); } },
      // And what is put after it, to `page.after`.
      after: (...kids) => { for (const kid of kids.map(asNode).reverse()) { if (self.parent) { kid.parent = self.parent; self.parent.children.splice(self.parent.children.indexOf(self) + 1, 0, kid); } else page.after.unshift(kid); } },
      getClientRects: () => (self.shown ? [{}] : []),
      addEventListener: (type, fn, { once = false } = {}) => { listeners.set(type, [...(listeners.get(type) ?? []), { fn, once }]); },
      fire(type, event = {}) {
        const fired = { type, target: self, relatedTarget: null, prevented: false, preventDefault() { fired.prevented = true; }, ...event };
        for (const entry of [...(listeners.get(type) ?? [])]) {
          if (entry.once) listeners.set(type, listeners.get(type).filter((other) => other !== entry));
          entry.fn(fired);
        }
        return fired;
      },
      // Focus as a browser moves it: who loses it hears where it goes, and who gets it, where it comes from.
      focus() {
        const from = page.active;
        if (!self.shown || from === self) return;
        page.active = self;
        for (let at = from; at; at = at.parent) at.fire("focusout", { target: from, relatedTarget: self });
        self.fire("focus", { relatedTarget: from });
      },
      blur() {
        if (page.active !== self) return;
        page.active = null;
        for (let at = self; at; at = at.parent) at.fire("focusout", { target: self, relatedTarget: null });
      },
      querySelector: (selector) => part(self, selector), querySelectorAll: () => [] };
    return self;
  };
  // A part of the page is found by its selector, and is always the same element.
  function part(owner, selector) {
    const key = owner === null ? selector : `${owner.key ?? "?"} ${selector}`;
    if (!page.parts.has(key)) {
      const found = node(/input/.test(selector) ? "input" : "div");
      found.key = key;
      if (owner) found.parent = owner;
      page.parts.set(key, found);
    }
    return page.parts.get(key);
  }
  const html = node("html"), body = node("body");
  page.box = part(null, "[data-ok-search]");
  page.box.hidden = true;
  for (const name of ["input", "panel", "note", "list", "open", "close", "layer"]) page[name] = page.box.querySelector(`[data-ok-search-${name}]`);
  // The layer, as a browser opens and closes a dialog: the focus goes back to where it was, and then it says that it has closed.
  let before = null;
  Object.assign(page.layer, { open: false, showModal() { before = page.active; page.layer.open = true; }, close() {
    if (!page.layer.open) return;
    page.layer.open = false;
    if (before) before.focus(); else page.active?.blur();
    page.layer.fire("close");
  } });
  page.outside = Object.assign(node("a"), { key: "outside" });
  page.field = Object.assign(node("textarea"), { key: "field" });
  page.when = { search: [Object.assign(node("li"), { hidden: true })], views: [Object.assign(node("li"), { hidden: true })] };
  // Several at once: the ones marked data-ok-if, or the parts of the page some script has already asked for.
  const several = (selector) => page.when[/^\[data-ok-if="([a-z]+)"\]$/.exec(selector)?.[1]] ?? selector.split(", ").flatMap((one) => page.parts.get(one) ?? []);
  const own = globalThis.document = { documentElement: html, body, querySelectorAll: several, addEventListener() {}, dispatchEvent() {}, createElement: node, createElementNS: (ns, tag) => node(tag),
    querySelector: (selector) => part(null, selector), get activeElement() { return page.active ?? body; } };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
  globalThis.addEventListener = (type, fn) => { page.window[type] = fn; };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.location = { href: "http://x/next/", pathname: "/next/", hash: "", assign: (url) => page.went.push(url), replace: (url) => page.went.push(url) };
  globalThis.fetch = (url, options = {}) => {
    const path = String(url);
    // A page that starts the frame by itself (page.js, frame.js) reads the session: `session` is what it gets.
    // With `page.signedOut`, that session has ended since.
    if (path === "/auth/session" && page.signedOut) return Promise.resolve({ ok: false, status: 401, json: async () => ({ error: { code: "authentication_required" } }) });
    if (path === "/auth/session" && session) return Promise.resolve({ ok: true, status: 200, json: async () => session });
    if (path === "/api/views/v1/active") return Promise.resolve({ ok: views[0] === 200, status: views[0], json: async () => views[1] });
    if (path === "/guias/titles.json") return Promise.resolve(titles).then((list) => ({ ok: true, status: 200, json: async () => list }));
    if (path === "/roles.json" && rolesDown) return Promise.resolve({ ok: false, status: 503, json: async () => ({}) });
    if (path === "/roles.json") return Promise.resolve({ ok: true, status: 200, json: async () => matrix ?? { sections: [{ id: "home", label: "Inicio", icon: "home" }], roles: [{ id: "paid", label: "Paid Media", access: { home: "full" } }] } });
    const request = { url: path, signal: options.signal, options };
    request.answered = new Promise((resolve, reject) => {
      // `held`: the body of the answer is still coming when the test lets it go.
      // `headers`: the response headers a script may read, by name in lower case.
      // The 401 of the portal is a session that has ended, and it says so when asked; a module's (issues) is its own.
      request.answer = (status, json, headers = {}) => { page.signedOut ||= status === 401 && !path.startsWith("/api/issues/"); resolve({ ok: status >= 200 && status < 300, status, headers: { get: (name) => headers[name.toLowerCase()] ?? null }, json: async () => { await request.held; return json; } }); };
      request.fail = () => reject(new TypeError("network"));
      // `deaf` requests answer even after they were taken back, as a response already on its way would.
      // A page another one has replaced, or that the test has removed, is a closed tab: its reads never end. Without
      // this, a read nobody answered ran out of time seconds later and painted over whatever page was there by then.
      options.signal?.addEventListener("abort", () => { if (!request.deaf && globalThis.document === own) reject(new DOMException("aborted", "AbortError")); });
    });
    page.asked.push(request);
    return request.answered;
  };
  page.key = (key, extra = {}) => {
    const event = { key, target: page.active ?? body, defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, prevented: false, preventDefault() { event.prevented = true; }, ...extra };
    page.window.keydown(event);
    return event;
  };
  // What a page shows when the session has ended (shell.js), or null while it goes on: the text of the notice, where its
  // link goes, and whether anything of the person is left in the frame.
  page.ended = () => {
    const notice = page.parts.get("#ok-main")?.children.find((node) => node.getAttribute("role") === "alert"), link = notice?.children.find((node) => node.tagName === "A");
    return link ? { text: notice.children[0].textContent, back: link.getAttribute("href"), menu: page.parts.get("[data-ok-menu]")?.children.length ?? 0, name: page.parts.get("[data-ok-name]")?.textContent ?? "" } : null;
  };
  page.options = () => page.list.children.flatMap((group) => group.children);
  // What is read of each one: its name and its line. What comes before is its picture.
  page.said = () => page.options().map((option) => option.children[1].children.map((part) => part.textContent).join(" | "));
  page.type = (text) => { page.input.value = text; page.input.fire("input"); };
  return page;
}
// What `page.ended()` answers once the session has ended and nothing of the person is left.
export const signIn = (back = "/next/") => ({ text: ES.frame.noSession, back, menu: 0, name: "" });
export const settled = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setImmediate(resolve)); };

