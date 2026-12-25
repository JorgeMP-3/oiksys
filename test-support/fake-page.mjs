// A page small enough to run the built scripts of the frame in Node, without a browser: only what those
// scripts use. An unknown selector throws, so a script that starts needing more fails loudly instead of passing.
// Events are fired by hand (`dispatch`, `click`, `fill`); `fetch` records every request and answers what the
// test says.

const kebab = (name) => "data-" + name.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());

function matcher(selector) {
  const alternatives = selector.split(",").map((part) => {
    const found = /^([a-z][a-z0-9]*)?((?:[#.][\w-]+|\[[\w-]+(?:=[\w-]+)?\])*)$/i.exec(part.trim());
    if (!found || !part.trim()) throw new Error("fake page: selector not supported: " + selector);
    const tests = found[1] ? [(node) => node.tag === found[1].toLowerCase()] : [];
    for (const [piece] of found[2].matchAll(/[#.][\w-]+|\[[\w-]+(?:=[\w-]+)?\]/g)) {
      const [name, value] = piece.replace(/^[#.[]|\]$/g, "").split("=");
      tests.push(piece[0] === "#" ? (node) => node.id === name : piece[0] === "." ? (node) => node.className.split(/\s+/).includes(name)
        : value === undefined ? (node) => node.hasAttribute(name) : (node) => node.getAttribute(name) === value);
    }
    return (node) => tests.every((test) => test(node));
  });
  return (node) => alternatives.some((test) => test(node));
}

export class FakeElement {
  constructor(tag, page) {
    this.tag = String(tag).toLowerCase();
    this.attrs = new Map();
    // What links an element to the rest of the page is not enumerable. A failed assertion prints both sides at full
    // depth and ignores custom printing: with these in sight, one element dragged in the whole page (parents,
    // children, listeners and every request) and Node spent gigabytes composing the message (17-11-2026: 16 GiB in
    // 30 s). Compare elements with assert.ok(a === b) anyway: the message says more.
    for (const [name, value] of [["page", page], ["nodes", []], ["parentElement", null], ["listeners", []]])
      Object.defineProperty(this, name, { value, writable: true, enumerable: false });
    this.value = "";
    this.files = [];
    this.style = {};
    this.customValidity = "";
    this.dataset = new Proxy({}, {
      get: (_, name) => (typeof name === "string" ? this.attrs.get(kebab(name)) : undefined),
      set: (_, name, value) => { this.attrs.set(kebab(name), String(value)); return true; },
      has: (_, name) => this.attrs.has(kebab(name)),
      deleteProperty: (_, name) => { this.attrs.delete(kebab(name)); return true; },
    });
  }
  // How an element prints in a log (console.log, util.inspect): a label, not its insides.
  [Symbol.for("nodejs.util.inspect.custom")]() {
    const text = this.textContent;
    return `<${this.tag}${this.id ? "#" + this.id : ""}${this.className ? "." + this.className.trim().split(/\s+/).join(".") : ""}>${text.length > 40 ? text.slice(0, 40) + "…" : text}`;
  }
  get parentNode() { return this.parentElement; }
  get tagName() { return this.tag.toUpperCase(); }
  get id() { return this.attrs.get("id") ?? ""; }
  set id(value) { this.attrs.set("id", String(value)); }
  get className() { return this.attrs.get("class") ?? ""; }
  set className(value) { this.attrs.set("class", String(value)); }
  setAttribute(name, value) { this.attrs.set(name, String(value)); }
  getAttribute(name) { return this.attrs.get(name) ?? null; }
  hasAttribute(name) { return this.attrs.has(name); }
  removeAttribute(name) { this.attrs.delete(name); }
  toggleAttribute(name, on) { if (on) this.attrs.set(name, ""); else this.attrs.delete(name); }

  // The controls of a form by name, as form.elements gives them.
  get elements() { return Object.fromEntries(this.descendants().filter((node) => node.hasAttribute("name")).map((node) => [node.getAttribute("name"), node])); }
  get children() { return this.nodes.filter((node) => node instanceof FakeElement); }
  get textContent() { return this.nodes.map((node) => (node instanceof FakeElement ? node.textContent : node)).join(""); }
  set textContent(value) { this.replaceChildren(...(value === "" || value == null ? [] : [String(value)])); }
  get isConnected() { for (let node = this; node; node = node.parentElement) if (node === this.page.document.documentElement) return true; return false; }
  #adopt(kids) {
    return kids.map((kid) => {
      if (!(kid instanceof FakeElement)) return String(kid);
      kid.remove();
      kid.parentElement = this;
      return kid;
    });
  }
  append(...kids) { this.nodes.push(...this.#adopt(kids)); }
  prepend(...kids) { this.nodes.unshift(...this.#adopt(kids)); }
  replaceChildren(...kids) {
    for (const node of this.children) node.parentElement = null;
    this.nodes = [];
    this.append(...kids);
  }
  remove() {
    const siblings = this.parentElement?.nodes, at = siblings?.indexOf(this) ?? -1;
    if (at >= 0) siblings.splice(at, 1);
    this.parentElement = null;
  }
  // Every element below this one, in document order.
  descendants() { return this.children.flatMap((node) => [node, ...node.descendants()]); }
  querySelectorAll(selector) { return this.descendants().filter(matcher(selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
  closest(selector) { const matches = matcher(selector); for (let node = this; node; node = node.parentElement) if (matches(node)) return node; return null; }

  addEventListener(type, fn) { this.listeners.push({ type, fn }); }
  // Runs the listeners of this element, then of each ancestor and of the document, as a bubbling event does.
  dispatch(type, extra = {}) {
    const event = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...extra };
    const connected = this.isConnected;
    for (let node = this; node; node = node.parentElement) for (const listener of [...node.listeners]) if (listener.type === type) { event.currentTarget = node; listener.fn(event); }
    if (connected) for (const listener of [...this.page.listeners.document]) if (listener.type === type) listener.fn(event);
    return event;
  }
  // A click as the browser does it: nothing on a disabled control, and a submit button sends its form only when
  // the form is valid.
  click() {
    if (this.disabled) return;
    this.dispatch("click");
    const form = this.tag === "button" && this.type === "submit" ? this.closest("form") : null;
    if (form?.checkValidity()) form.dispatch("submit");
  }
  // What typing or choosing does: the value, then `input` and `change`.
  fill(value) { this.value = value; this.dispatch("input"); this.dispatch("change"); }
  focus() { this.page.focused = this; }
  setCustomValidity(message) { this.customValidity = String(message); }
  checkValidity() {
    return [this, ...this.descendants()].filter((node) => ["input", "select", "textarea"].includes(node.tag) && !node.disabled)
      .every((node) => !node.customValidity && !(node.required && (node.type === "file" ? !node.files.length : node.type === "checkbox" ? !node.checked : !node.value)));
  }
  reportValidity() { return this.checkValidity(); }
}

/**
 * Puts a fake page in the globals the built scripts read (`document`, `location`, `fetch`, `matchMedia`,
 * `addEventListener`, `Option`, `ResizeObserver`) and takes it away when the test ends.
 * @param respond what `fetch` answers: (request) => { status?, body? }, or a promise of it for a late answer.
 * @returns the page: `document`, `body`, `requests` (method, path, headers, body, credentials of every fetch),
 *          `create(tag, attrs, ...children)` to write its markup and `settle()` to let pending answers land.
 */
export function fakePage(t, { path = "/", respond }) {
  const page = { requests: [], listeners: { document: [], window: [], media: [] }, focused: null };
  // The page prints as a label too: it holds every element and every request.
  Object.defineProperty(page, Symbol.for("nodejs.util.inspect.custom"), { value: () => "[fake page " + path + "]" });
  const create = (tag, attrs = {}, ...children) => {
    const node = new FakeElement(tag, page);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  };
  const documentElement = create("html"), body = create("body");
  documentElement.append(body);
  page.document = { documentElement, body, fullscreenElement: null,
    createElement: (tag) => new FakeElement(tag, page), createElementNS: (namespace, tag) => new FakeElement(tag, page),
    querySelector: (selector) => documentElement.querySelector(selector), querySelectorAll: (selector) => documentElement.querySelectorAll(selector),
    addEventListener: (type, fn) => page.listeners.document.push({ type, fn }),
    dispatchEvent: (event) => { for (const listener of [...page.listeners.document]) if (listener.type === event.type) listener.fn(event); return true; } };
  const globals = {
    document: page.document,
    location: { pathname: path, search: "", href: "https://oiksys.test" + path, replaced: [], assigned: [], replace(url) { this.replaced.push(url); }, assign(url) { this.assigned.push(url); } },
    matchMedia: () => ({ matches: false, addEventListener: (type, fn) => page.listeners.media.push({ type, fn }) }),
    addEventListener: (type, fn) => page.listeners.window.push({ type, fn }),
    Option: function Option(text, value) { const option = new FakeElement("option", page); option.textContent = text; option.value = value; return option; },
    ResizeObserver: class { observe() {} disconnect() {} },
    fetch: (url, options = {}) => {
      const request = { method: options.method ?? "GET", path: String(url), headers: options.headers ?? {}, body: options.body, credentials: options.credentials };
      page.requests.push(request);
      return Promise.resolve(respond(request)).then(({ status = 200, body: value = {} } = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => structuredClone(value) }));
    },
  };
  const before = Object.fromEntries(Object.keys(globals).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  for (const [name, value] of Object.entries(globals)) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
  t.after(() => { for (const [name, descriptor] of Object.entries(before)) if (descriptor) Object.defineProperty(globalThis, name, descriptor); else delete globalThis[name]; });
  return Object.assign(page, { body, create, location: globals.location,
    settle: async () => { for (let turn = 0; turn < 8; turn++) await new Promise((resolve) => setImmediate(resolve)); } });
}

// An answer the test gives by hand, for a request that must still be pending when something else happens.
/**
 * Writes markup into the fake page: the elements, attributes and text of well-formed HTML as the build writes it
 * (no comments, scripts or entities to decode). `hidden`, `required`, `disabled`, `type` and `name` are also set as
 * the properties the scripts read.
 * @returns the top-level nodes, to append where the test wants them.
 */
export function parseInto(page, html) {
  const VOID = new Set(["input", "br", "hr", "img", "link", "meta"]), top = new FakeElement("template", page), open = [top];
  for (const [, closing, tag, attrs, text] of html.matchAll(/<(\/)?([a-z][a-z0-9]*)((?:\s+[\w:-]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/gi)) {
    const parent = open[open.length - 1];
    if (text !== undefined) { if (text.trim()) parent.append(text); continue; }
    if (closing) { if (open.length > 1) open.pop(); continue; }
    const node = new FakeElement(tag, page);
    for (const [, name, value = ""] of attrs.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)) {
      node.setAttribute(name, value);
      if (["hidden", "required", "disabled"].includes(name)) node[name] = true;
      if (["type", "name"].includes(name)) node[name] = value;
    }
    parent.append(node);
    if (!VOID.has(node.tag)) open.push(node);
  }
  return [...top.children];
}

export function later() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, answer: (value) => resolve(value) };
}
