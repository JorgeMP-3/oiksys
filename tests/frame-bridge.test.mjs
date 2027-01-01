// The bridge (oiksys-frame.v1, «The bridge»): a page of a module that links the shell of the modules (oiksys-shell.v1)
// is born with the look of the frame and gets its rail, whole or not at all.
import assert from "node:assert/strict";
import { cp, readFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { bff, ANA } from "../test-support/tools.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (path) => readFile(join(root, path), "utf8"), strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");

test("pre.js announces the rail outside a frame, and shell.css keeps its place with the measures of the frame", async () => {
  const pre = await text("public/_shell/v1/pre.js");
  const run = (framed) => { const document = { documentElement: { dataset: {} } }, page = { document }; page.parent = framed ? {} : undefined; const context = vm.createContext(page); if (!framed) vm.runInContext("globalThis.parent = globalThis", context); vm.runInContext(pre, context); return { ...document.documentElement.dataset }; };
  assert.deepEqual(run(false), { nexoJs: "", okFrame: "next" });
  assert.deepEqual(run(true), { nexoJs: "" }, "a team tool runs in a frame, where no rail comes");

  // The place shell.css keeps is the frame's: the width of its rail, the height of its bar and the width where the rail
  // becomes a drawer, written as literals there (that sheet is also used without the frame's tokens).
  const sheet = strip(await text("public/_shell/v1/shell.css")), frame = strip(await text("public/_frame/v1/frame.css"));
  const [, railWidth] = (await text("public/_frame/v1/tokens.css")).match(/--ok-rail-w: ([\d.]+rem);/);
  const [, barHeight] = frame.match(/\.ok \.ok-top \{[^}]*min-height: ([\d.]+rem);/);
  // The earlier phone rule is for the search. Read the breakpoint of the block that actually fixes the rail.
  const widths = [...frame.matchAll(/@media \(max-width: ([\d.]+rem)\) \{([\s\S]*?)\n\}/g)];
  const [, drawerAt] = widths.find(([, , rules]) => rules.includes(".ok .ok-rail { position: fixed;"));
  assert.ok(sheet.includes(`.ox-app.ox-app { display: grid; grid-template-columns: var(--ox-rail, ${railWidth}) minmax(0, 1fr);`), "the width of the rail is --ok-rail-w");
  const [, narrowAt, narrow] = sheet.match(/@media \(max-width: ([\d.]+rem)\) \{\s*(\.ox-app\.ox-app \{ display: block; \}[\s\S]*?\n)\}/);
  assert.equal(narrowAt, drawerAt, "it is cut where the frame puts its drawer");
  assert.ok(narrow.includes(`::before { content: ""; display: block; height: ${barHeight}; }`), "the place is the height of the frame's bar");
  // Once the bridge is in, or when there will be none, nothing is kept.
  assert.match(narrow, /\.ox-app:not\(\[data-ok-bridge\], \[data-shell-error\]\)::before/);
});

test("bridge.css only touches the page with the bridge in place and the new rail, with tokens that exist", async () => {
  const sheet = strip(await text("public/_frame/v1/bridge.css")), tokens = await text("public/_frame/v1/tokens.css");
  const selectors = [...sheet.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].map((m) => m[1].trim()).flatMap((s) => s.split(",").map((part) => part.trim()));
  assert.ok(selectors.length >= 6);
  for (const selector of selectors) assert.match(selector, /^(\.ox-app\.ox-app\[data-ok-bridge\]|\.ok\.ok-bridge(-notice)?)(?![\w-])/, selector);
  // The mapping of the module's properties is not here: there is one, in shell.css, from the first paint.
  assert.doesNotMatch(sheet, /--ox-(?!rail\b)[a-z0-9-]+\s*:|:root:has\(/, "bridge.css defines no property of the module");
  assert.doesNotMatch(sheet, /#[0-9a-f]{3,8}\b|@import|url\(|!important/i);
  for (const [, token] of sheet.matchAll(/var\((--o[kx]-[a-z0-9-]+)/g)) if (token.startsWith("--ok-")) assert.ok(tokens.includes(`${token}:`), `no such token ${token}`);
  // Under the drawer's width the bar stays at the top while the module scrolls.
  const [, narrow] = sheet.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/);
  assert.match(narrow, /\.ok\.ok-bridge \{ position: sticky; top: 0; z-index: 40; \}/);
  // On a wide screen the bar is the place of the search box: hidden while search is off (the box is `hidden`),
  // shown above the module's content, which makes room for it, when it is on. Narrow screens keep their own rule.
  assert.match(sheet, /\n\.ok\.ok-bridge \.ok-top \{ display: none; \}/);
  const [, wide] = sheet.match(/@media \(min-width: 60\.0625rem\) \{([\s\S]*?\n)\}/);
  const on = ":has(.ok-search-box:not([hidden]))", shown = wide.split("\n").map((line) => line.trim()).filter(Boolean);
  assert.equal(shown.length, 2);
  assert.ok(shown[0].startsWith(`.ok.ok-bridge${on} .ok-top { display: flex; position: absolute; `) && shown[0].includes("left: var(--ok-rail-w);"), shown[0]);
  assert.equal(shown[1], `.ox-app.ox-app[data-ok-bridge]${on} > .ox-main { box-sizing: border-box; padding-top: 3.5rem; }`);
  // Nothing else shows the bar: every other rule that names it is the hidden one or the narrow one.
  assert.deepEqual([...sheet.matchAll(/^\s*(\S[^{\n]*\.ok-top) \{ display: (\w+)/gm)].map((m) => [m[1], m[2]]), [[".ok.ok-bridge .ok-top", "none"], [`.ok.ok-bridge${on} .ok-top`, "flex"], [".ok.ok-bridge .ok-top", "flex"]]);
  // The bar's height in frame.css is the room the content makes.
  assert.match(await text("public/_frame/v1/frame.css"), /\.ok \.ok-top \{[^}]*min-height: 3\.5rem;/);
});

test("the content of the module paints with the tokens of the frame: each property of its shell, to its token", async () => {
  const sheet = strip(await text("src/frame-first-paint.css")), tokens = await text("public/_frame/v1/tokens.css");
  const v1 = (await Promise.all(["public/_shell/v1/shell.css", "public/styles.css", "public/nexo-ui.css"].map(text))).join("\n");
  // One rule for the properties, on <body>, where that shell defines them, and only with the look that pre.js puts on
  // <html>. It outweighs the rules for dark, here and in a tool's own copy of them.
  assert.equal(sheet.trim().match(/^[^{]+/)[0].trim(), ':root:root:root[data-ok-look="next"] body');
  assert.equal(sheet.match(/\bbody \{/g).length, 1);
  for (const file of ["public/_shell/v1/shell.css"]) assert.match(await text(file), /^:root\[data-theme="dark"\] body\.ox \{/m, `${file}: the rule it has to win over`);
  const [, block] = sheet.match(/:root:root:root\[data-ok-look="next"\] body \{([^}]*)\}/);
  const map = new Map(block.split(";").map((pair) => pair.trim()).filter(Boolean).map((pair) => pair.split(/:\s*/)));
  assert.equal(map.size, block.split(";").filter((pair) => pair.trim()).length, "no property twice");
  for (const [property, value] of map) {
    assert.match(property, /^--(?!ok-)[a-z0-9-]+$/, property);
    assert.match(value, /^(var\(--ok-[a-z0-9-]+\)|0 0 0 0 transparent|0 0 0 1px var\(--ok-line-strong\))$/, `${property}: only tokens of the frame`);
    assert.match(v1, new RegExp(`(^|[\\s;{])${property}:`, "m"), `${property} is in none of the sheets`);
    for (const [, name] of value.matchAll(/var\((--ok-[a-z0-9-]+)\)/g)) assert.ok(tokens.includes(`${name}:`), `no such token in ${property}`);
  }
  const token = (property) => map.get(property)?.replace(/^var\(--ok-|\)$/g, "");
  // Grounds, surfaces and lines.
  assert.deepEqual(["--ox-bg", "--ox-bg-n", "--ox-bg-w", "--ox-bg-c", "--bg", "--hero"].map(token), Array(6).fill("bg"));
  assert.deepEqual(["--ox-surface", "--ox-surface-2", "--ox-surface-3", "--ox-raised", "--ox-seg-on", "--surface", "--bg-soft"].map(token), ["surface", "surface-2", "line", "raised", "raised", "surface", "surface-2"]);
  assert.deepEqual(["--ox-line", "--ox-line-strong", "--line", "--line-strong", "--edge"].map(token), ["line", "line-strong", "line", "line-strong", "line-strong"]);
  // Text and type.
  assert.deepEqual(["--ox-fg", "--ox-fg-2", "--ox-fg-3", "--ink", "--text", "--muted", "--nexo"].map(token), ["fg", "fg-2", "fg-3", "fg", "fg", "fg-3", "fg"]);
  assert.deepEqual(["--ox-font", "--ox-mono"].map(token), ["font", "font-num"]);
  // The main action and what is highlighted: and the ink on it is the action's own.
  assert.deepEqual(["--ox-accent", "--ox-accent-hover", "--ox-accent-press", "--ox-accent-ink", "--yellow", "--yellow-hover", "--on-yellow"].map(token),
    ["action", "action-hover", "action-hover", "on-action", "action", "action-hover", "on-action"]);
  assert.deepEqual(["--ox-accent-soft", "--yellow-10", "--yellow-20", "--yellow-40", "--ox-hero-bar", "--ox-hero-num", "--yellow-ink", "--edge-on"].map(token),
    ["accent-soft", "accent-soft", "accent-soft", "marker", "accent", "fg", "link", "accent"]);
  // States, focus, shadows and the band.
  for (const state of ["good", "warn", "bad"]) assert.deepEqual([token(`--ox-${state}`), token(`--ox-${state}-soft`)], [state, `${state}-soft`]);
  assert.deepEqual(["--ox-learn", "--ox-learn-soft", "--ox-focus", "--ox-focus-halo"].map(token), ["info", "info-soft", "focus", "link-line"]);
  assert.deepEqual(["--ox-sh-1", "--ox-sh-seg", "--shadow", "--ox-sh-2", "--ox-sh-pop"].map((property) => map.get(property)), ["0 0 0 0 transparent", "0 0 0 1px var(--ok-line-strong)", "0 0 0 0 transparent", "var(--ok-shadow)", "var(--ok-shadow)"]);
  assert.deepEqual(["--band", "--band-edge", "--on-band", "--on-band-muted"].map(token), ["hero", "line", "on-hero", "on-hero"]);
  // A chart's grid, axis, reference and cursor are the frame's lines and quiet text; the one-series line is ink over
  // the accent.
  assert.deepEqual(["--ox-chart-grid", "--ox-chart-axis", "--ox-chart-ref", "--ox-chart-cursor", "--ox-chart-line", "--ox-chart-area"].map(token), ["line", "fg-3", "fg-3", "line-strong", "fg", "accent"]);
  assert.deepEqual(["--ox-r-xs", "--ox-r-s", "--ox-r-m", "--ox-r-l", "--ox-r-xl", "--ox-r-pill"].map(token), ["r-ctl", "r-ctl", "r-ctl", "r-card", "r-sheet", "r-pill"]);
  // What stays as the shell has it: the colours of a chart's series, the module's own side bar, sizes and spacing.
  for (const property of map.keys()) assert.doesNotMatch(property, /^--ox-(chart-\d+$|(side|t|sp|h|w|lh|ls|row|pad|gap|page)-)/, property);
  // The ink of the older sheets (--nexo) is nobody's ground: on it the action could not be read in some palettes.
  assert.doesNotMatch(strip(v1), /(?:background|fill)(?:-color)?:\s*var\(--nexo\)/);
});

// What the build serves as shell.css and pre.js: the source of each, byte for byte, and after it what makes the first
// paint. `stored` is this browser's storage; the page is a page of a module before anything is painted.
async function served(t) {
  const f = await bff(t, { buildPages: true });
  const get = async (path) => (await f.request(path)).text();
  return { f, get, css: await get("/_shell/v1/shell.css"), pre: await get("/_shell/v1/pre.js") };
}
function firstPaint(pre, stored, { dark = false, framed = false } = {}) {
  const listeners = new Map(), media = [], dataset = {};
  const page = { document: { documentElement: { dataset }, addEventListener: (type, fn) => listeners.set(fn, type), removeEventListener: (type, fn) => listeners.delete(fn),
    dispatchEvent: (event) => { for (const [fn, type] of [...listeners]) if (type === event.type) fn(event); } },
    localStorage: { getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; } },
    Event: class { constructor(type) { this.type = type; } }, matchMedia: () => ({ matches: dark, addEventListener: (type, fn) => media.push(fn), removeEventListener() {} }) };
  const context = vm.createContext(page);
  if (framed) page.parent = {}; else vm.runInContext("globalThis.parent = globalThis", context);
  vm.runInContext(pre, context);
  return { dataset, listeners, media, theme: page.oiksysTheme };
}

test("the served shell of the modules is its source plus a block that only paints where pre.js puts the look", async (t) => {
  const { css, pre } = await served(t);
  const { START, selectors } = await import("../src/frame-first-paint.mjs");
  const source = await text("public/_shell/v1/shell.css"), at = css.indexOf(START), block = css.slice(at);
  assert.equal(css.slice(0, at), source + "\n", "before the block, the source as it is");
  assert.equal(css.split(START).length, 2, "one block");
  const all = selectors(block);
  assert.ok(all.length > 8);
  for (const selector of all) assert.match(selector, /^(:root)+\[data-ok-look="next"\]/, selector);
  // Besides rules there are only the frame's fonts and its media query.
  assert.deepEqual([...new Set(block.match(/@[a-z-]+/g))].sort(), ["@font-face", "@media"]);
  assert.doesNotMatch(block, /@import|!important|\/\*(?! oiksys-frame\.v1 · first paint \*\/)/);
  for (const [, url] of block.matchAll(/url\("([^"]+)"\)/g)) assert.match(url, /^\.\.\/\.\.\/_frame\/v1\/fonts\/[a-z0-9.-]+\.woff2\?v=[a-f0-9]{16}$/, url);
  const sourcePre = await text("public/_shell/v1/pre.js");
  assert.ok(pre.startsWith(sourcePre));
  // In a team tool whose box says nothing (a frame that does have storage), nothing is written but the mark of JavaScript.
  const tool = firstPaint(pre, { "ok:mode": "dark" }, { framed: true });
  assert.deepEqual([{ ...tool.dataset }, tool.listeners.size, tool.media.length, tool.theme], [{ nexoJs: "" }, 0, 0, undefined]);
});

test("a page of a module is born with the look of the frame: the tokens of tokens.css and the theme and mode of its pre.js", async (t) => {
  const { css, pre, get } = await served(t);
  const { START, markedTokens } = await import("../src/frame-first-paint.mjs");
  const tokens = await get("/_frame/v1/tokens.css"), block = css.slice(css.indexOf(START));
  // The tokens of the block are tokens.css itself, rule by rule, with the look in front: no second copy.
  assert.ok(block.includes(markedTokens(tokens)));
  const declarations = (sheet, selector) => { const at = sheet.indexOf(`${selector} {`); assert.notEqual(at, -1, selector); return sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).split(";").map((d) => d.trim()).filter(Boolean); };
  for (const [theme, mode] of [["oiksys", ""], ["oiksys", '[data-ok-mode="dark"]'], ["company", ""], ["company", '[data-ok-mode="dark"]']]) {
    const own = declarations(strip(tokens), `:root[data-ok-theme="${theme}"]${mode}`);
    assert.ok(own.length > 8);
    assert.deepEqual(declarations(block, `:root[data-ok-look="next"][data-ok-theme="${theme}"]${mode}`), own, `${theme}${mode}`);
  }
  // …and after them, the mapping of the module's properties, the last thing of the sheet.
  assert.match(block, /\n:root:root:root\[data-ok-look="next"\] body \{\n[^{}]*--ox-bg: var\(--ok-bg\);[^{}]*\}\n/);
  assert.ok(block.indexOf(":root:root:root") > block.lastIndexOf("--ok-shadow:"));
  // Theme and mode are read by the frame's own pre.js, as the build serves it (with the installation's default).
  const framePre = await get("/_frame/v1/pre.js");
  assert.ok(pre.includes(`\n${framePre}\n`));
  const [, fallback] = framePre.match(/okThemeDefault \|\|= "([a-z]+)";/), born = { nexoJs: "", okFrame: "next", okLook: "next", okThemeDefault: fallback };
  // `theme` is what the module reads (data-theme): light or dark, the frame's.
  const chosen = firstPaint(pre, { "ok:theme": "oiksys", "ok:mode": "dark", theme: "light" });
  assert.deepEqual({ ...chosen.dataset }, { ...born, okTheme: "oiksys", okMode: "dark", theme: "dark" }, "what the person chose");
  assert.deepEqual({ ...firstPaint(pre, {}).dataset }, { ...born, okTheme: fallback, okMode: "light", theme: "light" }, "nothing chosen: the installation's theme, and light");
  assert.deepEqual({ ...firstPaint(pre, {}, { dark: true }).dataset }, { ...born, okTheme: fallback, okMode: "dark", theme: "dark" }, "…unless the device is in dark");
  // A change with the page open is followed, whoever makes it.
  chosen.theme.set({ mode: "light" });
  assert.deepEqual([chosen.dataset.okMode, chosen.dataset.theme], ["light", "light"]);
});

test("with search on the last time, the page is born with the place of its bar", async (t) => {
  const { css, pre } = await served(t);
  const { START } = await import("../src/frame-first-paint.mjs");
  assert.equal(firstPaint(pre, { "ok:search": "1" }).dataset.okSearchBar, "1");
  for (const stored of [{}, { "ok:search": "0" }]) assert.equal("okSearchBar" in firstPaint(pre, stored).dataset, false, JSON.stringify(stored));
  // One rule keeps it, with the media query and the declarations of the rule of bridge.css that holds the content down
  // once the bar is there.
  const rule = (sheet, selector) => {
    const at = sheet.indexOf(selector + " {"), media = sheet.lastIndexOf("@media", at);
    assert.notEqual(at, -1, selector);
    return [sheet.slice(media, sheet.indexOf("{", media)).trim(), sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).trim()];
  };
  const block = css.slice(css.indexOf(START));
  const kept = rule(block, ':root[data-ok-look="next"][data-ok-frame="next"][data-ok-search-bar] .ox-app.ox-app > .ox-main');
  assert.deepEqual(kept, rule(strip(await text("public/_frame/v1/bridge.css")), ".ox-app.ox-app[data-ok-bridge]:has(.ok-search-box:not([hidden])) > .ox-main"));
  assert.match(kept[1], /padding-top: 3\.5rem;/);
  assert.equal(block.split("data-ok-search-bar").length, 2);
});

// A page of a module as far as the two scripts need it. Each page runs its own copy of the built scripts (modules are
// cached by address). `live` holds the page-wide listeners still registered and `asked` every request the page made.
async function modulePage(t, dist, { failing = null, missing = [], noRoom = false, current = null, search, session = 200, manifest = [200, null], stored = {} } = {}) {
  const copy = await tempDir(t, "frame-bridge-");
  await cp(join(dist, "_shell"), join(copy, "_shell"), { recursive: true });
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  const frame = { version: 1, theme: "oiksys", rail: "<aside id=ok-rail></aside>", top: "<header></header>", issues: false };
  const live = new Set(), seen = { marked: false, listeners: 0, menu: 0 }, head = [], asked = [], store = new Map(Object.entries(stored));
  const listen = (where) => (type, fn, options = {}) => {
    const entry = { where, type, fn };
    live.add(entry);
    seen.listeners++;
    options.signal?.addEventListener("abort", () => live.delete(entry));
  };
  const node = (tag = "div") => {
    const self = { tag, dataset: {}, attrs: new Set(), classes: new Set(), children: [], html: "",
      classList: { add: (name) => self.classes.add(name), remove: (name) => self.classes.delete(name) },
      setAttribute: (name) => { self.attrs.add(name); if (name === "data-ok-bridge") seen.marked = true; }, removeAttribute: (name) => self.attrs.delete(name),
      hasAttribute: (name) => self.attrs.has(name), toggleAttribute: (name, on) => (on ? self.attrs.add(name) : self.attrs.delete(name)),
      insertAdjacentHTML: (where, html) => { self.html += html; }, addEventListener() {}, focus() {},
      append: (...kids) => { for (const kid of kids) { self.children.push(kid); if (kid && typeof kid === "object") kid.parent = self; } },
      prepend: (kid) => { self.children.unshift(kid); kid.parent = self; },
      replaceChildren: (...kids) => { self.children = kids; if (self.menu) seen.menu++; },
      remove: () => { for (const list of [self.parent?.children, head]) { const at = list?.indexOf(self) ?? -1; if (at >= 0) list.splice(at, 1); } },
      querySelector: () => null, querySelectorAll: () => [] };
    return self;
  };
  const host = node(), parts = new Map();
  // noRoom: the page refuses the rail when the bridge puts it, once the notice is already in its place.
  if (noRoom) { const prepend = host.prepend; host.prepend = (kid) => { if (kid.className === "ok ok-bridge") throw new Error("no room"); prepend(kid); }; }
  const part = (selector) => { if (!parts.has(selector)) parts.set(selector, Object.assign(node(), { menu: selector === "[data-ok-menu]" })); return parts.get(selector); };
  const documentElement = node("html"), body = node("body");
  Object.assign(documentElement.dataset, { okFrame: "next", ...(stored["ok:search"] === "1" ? { okSearchBar: "1" } : {}) });
  body.dataset.oiksysModule = "ads";
  if (current) body.dataset.okCurrent = current;
  globalThis.document = { documentElement, body, querySelectorAll: () => [], addEventListener: listen("document"), createElement: node, createElementNS: (ns, tag) => node(tag), dispatchEvent() {},
    // Before the bridge puts the rail there is nothing of the frame in the page; after it, its parts are found.
    querySelector: (selector) => (selector === "[data-oiksys-shell]" ? host : !seen.marked || missing.includes(selector) ? null : part(selector)),
    head: { append: (element) => {
      head.push(element);
      const file = new URL(element.href).pathname.split("/").pop();
      asked.push("GET " + file);
      setTimeout(() => (file === failing ? element.onerror() : element.onload()), 0);
    } } };
  globalThis.matchMedia = () => ({ matches: false, addEventListener: listen("media") });
  globalThis.addEventListener = listen("window");
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  globalThis.fetch = async (url, options = {}) => {
    const path = new URL(url, "http://x").pathname, file = path.split("/").pop();
    assert.equal(options.credentials, "same-origin", path);
    asked.push((options.method ?? "GET") + " " + (path.includes("/v1/") ? file : path));
    const [status, answer] = file === "frame.json" ? [manifest[0], manifest[1] ?? frame]
      : path === "/auth/session" ? [session, session === 200 ? { user: { id: "1", is_guest: false, role: "paid", display_name: "Ana Paid" }, capabilities: {}, ...(search === undefined ? {} : { search }) } : {}]
      : [200, path === "/roles.json" ? { sections: [{ id: "home", label: "Inicio", icon: "home" }], roles: [{ id: "paid", label: "Paid Media", access: { home: "full" } }] } : {}];
    return { ok: status === 200, status, json: async () => answer };
  };
  await import(pathToFileURL(join(copy, "_shell/v1/shell.js")).href);
  for (let i = 0; i < 150 && !host.attrs.has("data-shell-error") && !seen.menu; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return { host, head, live, seen, store, frame, asked, documentElement, body, parts };
}
// The module goes on without the rail: a way to Inicio, and nothing the bridge or the frame put is left.
function assertPutBack(page, why) {
  assert.deepEqual([[...page.host.attrs], [...page.host.classes], page.head], [["data-shell-error"], [], []], why);
  assert.deepEqual(page.host.children.map((child) => [child.tag, child.href, child.textContent]), [["a", "/", "Ir a Inicio"]], why);
  assert.deepEqual([...page.live], [], why + ": no listener of the page is left");
}

test("the BFF serves the bridge with one stylesheet, and the shell of the modules imports nothing until it is needed", async (t) => {
  const f = await bff(t, { buildPages: true }), cookie = await f.signIn(ANA), get = async (path) => (await f.request(path, cookie)).text();
  const script = await get("/_frame/v1/bridge.js");
  assert.match(script, /^import \{ startFrame \} from "\.\/shell\.js\?v=[0-9a-f]+";$/m);
  assert.equal(script.match(/^import /gm).length, 1);
  const sheets = await Promise.all(["tokens.css", "frame.css", "bridge.css"].map((name) => get(`/_frame/v1/${name}`)));
  assert.equal(await get("/_frame/v1/bridge.all.css"), sheets.join("\n"));
  // No static import: the module's own content never waits for the rail.
  const entry = await get("/_shell/v1/shell.js");
  assert.doesNotMatch(entry, /^\s*(?:import|export)\b(?!\()/m);
  assert.deepEqual([...entry.matchAll(/\bimport\(new URL\("([^"?]+)/g)].map((m) => m[1]), ["../../_frame/v1/bridge.js"]);
  // Its markup needs the person's session.
  assert.equal((await f.request("/_frame/v1/frame.json", cookie)).status, 200);
  assert.notEqual((await f.request("/_frame/v1/frame.json")).status, 200);
});

test("the bridge puts the rail whole, or takes everything back and the module keeps a way to Inicio", async (t) => {
  const f = await bff(t, { buildPages: true }), realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; for (const name of ["document", "localStorage", "matchMedia", "addEventListener"]) delete globalThis[name]; });
  const ok = await modulePage(t, f.dist);
  assert.ok(ok.host.attrs.has("data-ok-bridge") && ok.host.classes.has("ok-main") && !ok.host.attrs.has("data-shell-error"));
  assert.deepEqual([ok.host.children[0].className, ok.host.children[0].html], ["ok ok-bridge", ok.frame.rail + ok.frame.top]);
  // Its weight: the markup and the session, one stylesheet and the role matrix of the menu.
  assert.deepEqual(ok.asked, ["GET frame.json", "GET /auth/session", "GET bridge.all.css", "GET /roles.json"]);
  assert.deepEqual([ok.body.dataset.okCurrent, ok.parts.get("[data-ok-name]").textContent], ["ads", "Ana Paid"]);
  assert.equal(ok.documentElement.dataset.okFrame, "next", "the place shell.css kept is the place the rail has");

  // The entry of the menu is the one the page names, when it names one.
  assert.equal((await modulePage(t, f.dist, { current: "incidencias" })).body.dataset.okCurrent, "incidencias");

  // The markup cannot be read, or is of another version: nothing is touched.
  for (const manifest of [[401, {}], [200, { version: 2 }]]) assertPutBack(await modulePage(t, f.dist, { manifest }), JSON.stringify(manifest));
  assertPutBack(await modulePage(t, f.dist, { failing: "bridge.all.css" }), "the stylesheet does not load");
  assertPutBack(await modulePage(t, f.dist, { noRoom: true }), "the rail cannot be put");
  // The frame does not start after the rail was put (its markup lacks the button of the drawer).
  const noStart = await modulePage(t, f.dist, { missing: ["[data-ok-rail-open]"] });
  assert.ok(noStart.seen.marked && noStart.seen.listeners >= 1, "it failed with the rail in place and listeners registered");
  assertPutBack(noStart, "start");
});

test("the bridge remembers whether search is on, and gives the place back when it is not", async (t) => {
  const f = await bff(t, { buildPages: true }), realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; for (const name of ["document", "localStorage", "matchMedia", "addEventListener"]) delete globalThis[name]; });
  // With search on, this page of a test cannot start the search box, so the bridge takes the rail back: the key is
  // written before the page is touched, which is what is checked here.
  for (const stored of [{}, { "ok:search": "1" }]) assert.equal((await modulePage(t, f.dist, { search: true, stored })).store.get("ok:search"), "1");
  for (const search of [false, undefined]) {
    const off = await modulePage(t, f.dist, { search, stored: { "ok:search": "1" } });
    assert.ok(off.host.attrs.has("data-ok-bridge"));
    assert.deepEqual([off.store.has("ok:search"), "okSearchBar" in off.documentElement.dataset], [false, false], `search: ${search}`);
  }
});

// The button of the older sheet (.btn of /styles.css), which the modules use, beside the frame's: its shape and
// colours come from frame.css, so the two cannot drift apart.
test("the buttons of a page of a module are the button of the frame", async () => {
  const mapping = strip(await text("src/frame-first-paint.css")), frame = strip(await text("public/_frame/v1/frame.css"));
  const declarations = (sheet, selector) => {
    const at = sheet.indexOf(`\n${selector} {`);
    assert.notEqual(at, -1, selector);
    return Object.fromEntries(sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]));
  };
  const AT = ':root[data-ok-look="next"] body .ox-main .btn', PLAIN = AT + ".btn-outline";
  const button = declarations(mapping, AT), base = declarations(frame, ".ok .ok-btn"), primary = declarations(frame, ".ok .ok-btn.is-primary");
  // Shape and type: every declaration of the frame's button that is not a colour, as it is there.
  for (const property of ["display", "align-items", "justify-content", "gap", "min-height", "padding", "border-radius", "font", "text-decoration", "white-space", "transition"])
    assert.equal(button[property], base[property], property);
  assert.equal(button.border, `1px solid ${primary["border-color"]}`);
  assert.match(base.border, /^1px solid /);
  // What the older sheet gives the button and the frame's does not have is taken away.
  assert.deepEqual([button.height, button["box-shadow"], button.transform], ["auto", "none", "none"]);
  assert.deepEqual([button.background, button.color], [primary.background, primary.color]);
  assert.deepEqual(declarations(mapping, AT + ":hover"), declarations(frame, ".ok .ok-btn.is-primary:hover"));
  assert.deepEqual(declarations(mapping, AT + ":active"), declarations(frame, ".ok .ok-btn:active"));
  assert.deepEqual(declarations(mapping, PLAIN), { "border-color": base.border.replace("1px solid ", ""), background: base.background, color: base.color });
  assert.deepEqual(declarations(mapping, PLAIN + ":hover"), declarations(frame, ".ok .ok-btn:hover"));
  assert.deepEqual(declarations(mapping, AT + ".btn-sm"), declarations(frame, ".ok .ok-btn.is-sm"));
  const tokens = await text("public/_frame/v1/tokens.css");
  for (const [, token] of mapping.matchAll(/var\((--ok-[\w-]+)\)/g)) assert.ok(tokens.includes(`${token}:`), token);
});
