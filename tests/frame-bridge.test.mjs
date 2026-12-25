// The bridge (oiksys-frame.v1, «The bridge»): a page that still links the v1 shell shows the frame's rail when this
// browser is using the frame, and the v1 rail in every other case. It asks before it touches the page.
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { servedTokens } from "../test-support/tokens.mjs";
import vm from "node:vm";
import { bff, ANA } from "../test-support/herramientas.mjs";
import { tempDir } from "../test-support/tmp.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (path) => readFile(join(root, path), "utf8");

test("the v1 shell only calls the bridge with the mark of the frame, and if it fails it paints the usual bar", async () => {
  const v1 = await text("public/_shell/v1/shell.js"), frame = await text("public/_frame/v1/shell.js");
  const [, mark] = frame.match(/export const FRAME_MARK = "([a-z:]+)";/) ?? [];
  assert.equal(mark, "ok:frame");
  assert.ok(v1.includes(`const MARK = "${mark}";`) && v1.includes(`localStorage.getItem(MARK) === "next"`), "the v1 shell reads the same mark that the frame writes");
  // Every way to the v1 rail goes through v1Rail, the one place that takes back what pre.js announced.
  assert.match(v1, /\(usesNewFrame\(\) \? mountNewFrame\(\)\.catch\(v1Rail\) : v1Rail\(\)\)\.catch\(/);
  assert.match(v1, /const v1Rail = \(\) => \{ delete document\.documentElement\.dataset\.okFrame; return mount\(\); \};/);
  assert.equal(v1.match(/\bmount\(\)/g).length, 2, "mount() is only called from v1Rail");
  assert.doesNotMatch(await text("public/_frame/v1/bridge.js"), /okFrame/, "the bridge does not touch data-ok-frame of <html>");
  assert.match(v1, /import\(new URL\("\.\.\/\.\.\/_frame\/v1\/bridge\.js", here\)\.href\)/);
  // The mark is kept only for the team, on a page of the frame; «Volver al de siempre» forgets it.
  assert.match(frame, /if \(Boolean\(user\.is_guest\) !== guestPage\) \{ location\.replace\("\/"\); return null; \}\n  remember\(!guestPage\);/);
  assert.match(frame, /if \(event\.target\.closest\("\[data-ok-back\]"\)\) return remember\(false\);/);
});

test("pre.js of the v1 shell announces the new rail only with the mark, and shell.css keeps its place with the measures of the frame", async () => {
  const pre = await text("public/_shell/v1/pre.js");
  const run = (storage) => {
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(pre, { document, localStorage: storage });
    return { ...document.documentElement.dataset };
  };
  const stored = (values) => ({ getItem: (key) => values[key] ?? null });
  assert.deepEqual(run(stored({})), { nexoJs: "" }, "without the mark, <html> does not change");
  assert.deepEqual(run(stored({ "ok:frame": "v1" })), { nexoJs: "" });
  assert.deepEqual(run(stored({ "ok:frame": "next" })), { nexoJs: "", okFrame: "next" });
  assert.deepEqual(run(stored({ "ok:frame": "next", theme: "dark", "oiksys:rail": "mini" })), { nexoJs: "", theme: "dark", rail: "mini", okFrame: "next" });
  assert.deepEqual(run({ getItem() { throw new Error("blocked"); } }), { nexoJs: "" }, "without storage there is no mark");

  // The place shell.css keeps is the frame's: its rail width, the height of its bar and the width where the rail
  // becomes a drawer, written as literals there (the v1 sheet does not load the frame's tokens).
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const sheet = strip(await text("public/_shell/v1/shell.css")), frame = strip(await text("public/_frame/v1/frame.css"));
  const [, railWidth] = (await text("public/_frame/v1/tokens.css")).match(/--ok-rail-w: ([\d.]+rem);/);
  const [, barHeight] = frame.match(/\.ok \.ok-top \{[^}]*min-height: ([\d.]+rem);/);
  const [, drawerAt] = frame.match(/@media \(max-width: ([\d.]+rem)\) \{\s*[^}]*\}[\s\S]*?\.ok \.ok-rail \{ position: fixed;/);
  const reserved = sheet.slice(sheet.indexOf(':root[data-ok-frame="next"]'));
  assert.ok(reserved.startsWith(`:root[data-ok-frame="next"] .ox-app.ox-app:not(:has(> .ox-rail)) { --ox-rail: ${railWidth}; }`), "the width of the rail is --ok-rail-w");
  const [, narrowAt, narrow] = reserved.match(/@media \(max-width: ([\d.]+rem)\) \{([\s\S]*?\n)\}/);
  assert.equal(narrowAt, drawerAt, "the cut is that of the frame's drawer");
  assert.match(narrow, /:not\(:has\(> \.ox-rail\)\) \{ display: block; \}/);
  assert.ok(narrow.includes(`::before { content: ""; display: block; height: ${barHeight};`), "the gap is the height of the frame's bar");
  // Every rule of it needs the attribute and a page that has no v1 rail yet.
  const selectors = [...sheet.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].map((m) => m[1].trim()).filter((selector) => selector.includes("ok-frame"));
  assert.equal(selectors.length, 4);
  for (const selector of selectors) assert.match(selector, /^:root\[data-ok-frame="next"\] \.ox-app(\.ox-app)?:not\(:has\(> \.ox-rail\)/, selector);
});

test("bridge.css only touches the page with the bridge in place and the new rail, with tokens that exist", async () => {
  const sheet = (await text("public/_frame/v1/bridge.css")).replace(/\/\*[\s\S]*?\*\//g, ""), tokens = await text("public/_frame/v1/tokens.css");
  const selectors = [...sheet.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].map((m) => m[1].trim()).flatMap((s) => s.split(",").map((part) => part.trim()));
  assert.ok(selectors.length >= 6);
  for (const selector of selectors) assert.match(selector, /^(\.ox-app\.ox-app\[data-ok-bridge\]|\.ok\.ok-bridge(-notice)?)(?![\w-])/, selector);
  // The mapping of the v1 properties is not here any more: one mapping, in the v1 sheet, from the first paint.
  assert.doesNotMatch(sheet, /--ox-(?!rail\b)[a-z0-9-]+\s*:|:root:has\(/, "bridge.css defines no v1 properties");
  assert.doesNotMatch(sheet, /#[0-9a-f]{3,8}\b|@import|url\(|!important/i);
  for (const [, token] of sheet.matchAll(/var\((--o[kx]-[a-z0-9-]+)/g)) if (token.startsWith("--ok-")) assert.ok(tokens.includes(`${token}:`), `token not defined ${token}`);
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

test("with the mark the content of the module paints with the tokens of the frame: each v1 property, to its token", async () => {
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const sheet = strip(await text("src/frame-first-paint.css")), tokens = await text("public/_frame/v1/tokens.css");
  const v1 = (await Promise.all(["public/_shell/v1/shell.css", "public/styles.css", "public/nexo-ui.css"].map(text))).join("\n");
  // One rule for the properties, on <body> (where the v1 shell defines its properties) and only with the mark that
  // the v1 pre.js puts on <html>. It outweighs the v1 rules for dark, here and in a tool's own copy of them.
  assert.equal(sheet.trim().match(/^[^{]+/)[0].trim(), ':root:root:root[data-ok-look="next"] body');
  assert.equal(sheet.match(/\bbody \{/g).length, 1);
  for (const file of ["public/_shell/v1/shell.css"]) assert.match(await text(file), /^:root\[data-theme="dark"\] body\.ox \{/m, `${file}: the v1 rule that has to be outweighed`);
  const [, block] = sheet.match(/:root:root:root\[data-ok-look="next"\] body \{([^}]*)\}/);
  const map = new Map(block.split(";").map((pair) => pair.trim()).filter(Boolean).map((pair) => pair.split(/:\s*/)));
  assert.equal(map.size, block.split(";").filter((pair) => pair.trim()).length, "no property twice");
  for (const [property, value] of map) {
    assert.match(property, /^--(?!ok-)[a-z0-9-]+$/, property);
    assert.match(value, /^(var\(--ok-[a-z0-9-]+\)|none)$/, `${property}: solo tokens del marco`);
    assert.match(v1, new RegExp(`(^|[\\s;{])${property}:`, "m"), `${property} does not exist in the v1 sheets`);
    if (value !== "none") assert.ok(tokens.includes(`${value.slice(4, -1)}:`), `token not defined in ${property}`);
  }
  const token = (property) => map.get(property)?.replace(/^var\(--ok-|\)$/g, "");
  // Grounds, surfaces and lines.
  assert.deepEqual(["--ox-bg", "--ox-bg-n", "--ox-bg-w", "--ox-bg-c", "--bg", "--hero"].map(token), Array(6).fill("bg"));
  assert.deepEqual(["--ox-surface", "--ox-surface-2", "--ox-surface-3", "--ox-raised", "--ox-seg-on", "--surface", "--bg-soft"].map(token), ["surface", "surface-2", "line", "raised", "raised", "surface", "surface-2"]);
  assert.deepEqual(["--ox-line", "--ox-line-strong", "--line", "--line-strong", "--edge"].map(token), ["line", "line-strong", "line", "line-strong", "line-strong"]);
  // Text and type.
  assert.deepEqual(["--ox-fg", "--ox-fg-2", "--ox-fg-3", "--ink", "--text", "--muted", "--nexo"].map(token), ["fg", "fg-2", "fg-3", "fg", "fg", "fg-3", "fg"]);
  assert.deepEqual(["--ox-font", "--ox-mono"].map(token), ["font", "font-num"]);
  // The main action and what is highlighted: no yellow of v1 is left, and the ink on it is the action's own.
  assert.deepEqual(["--ox-accent", "--ox-accent-hover", "--ox-accent-press", "--ox-accent-ink", "--yellow", "--yellow-hover", "--on-yellow"].map(token),
    ["action", "action-hover", "action-hover", "on-action", "action", "action-hover", "on-action"]);
  assert.deepEqual(["--ox-accent-soft", "--yellow-10", "--yellow-20", "--yellow-40", "--ox-hero-bar", "--ox-hero-num", "--yellow-ink", "--edge-on"].map(token),
    ["accent-soft", "accent-soft", "accent-soft", "marker", "marker", "fg", "link", "accent"]);
  // States, focus, shadows and the band.
  for (const state of ["good", "warn", "bad"]) assert.deepEqual([token(`--ox-${state}`), token(`--ox-${state}-soft`)], [state, `${state}-soft`]);
  assert.deepEqual(["--ox-learn", "--ox-learn-soft", "--ox-focus", "--ox-focus-halo"].map(token), ["info", "info-soft", "focus", "link-line"]);
  assert.deepEqual(["--ox-sh-1", "--ox-sh-seg", "--shadow", "--ox-sh-2", "--ox-sh-pop"].map((property) => map.get(property)), ["none", "none", "none", "var(--ok-shadow)", "var(--ok-shadow)"]);
  assert.deepEqual(["--band", "--band-edge", "--on-band", "--on-band-muted"].map(token), ["hero", "line", "on-hero", "on-hero"]);
  // A chart's grid, axis, reference and cursor are the frame's lines and quiet text; the one-series line is ink
  // over the theme's marker. No yellow of v1 is left in them.
  assert.deepEqual(["--ox-chart-grid", "--ox-chart-axis", "--ox-chart-ref", "--ox-chart-cursor", "--ox-chart-line", "--ox-chart-area"].map(token), ["line", "fg-3", "fg-3", "line-strong", "fg", "marker"]);
  // What stays v1 on purpose: the colours of a chart's series, the v1 rail's, sizes, spacing and radii.
  for (const property of map.keys()) assert.doesNotMatch(property, /^--ox-(chart-\d+$|(side|t|sp|r|h|w|lh|ls|row|pad|gap|page)-)/, property);
});

// What the build serves as the v1 shell.css and pre.js: the source of each, byte for byte, and after it the block
// for the first paint. `stored` is this browser's storage; the page is a v1 module page before anything is painted.
async function served(t) {
  const f = await bff(t, { construir: true, newFrame: true });
  const get = async (path) => (await f.pedir(path)).text();
  return { f, get, css: await get("/_shell/v1/shell.css"), pre: await get("/_shell/v1/pre.js") };
}
function firstPaint(pre, stored, { dark = false } = {}) {
  const listeners = new Map(), observers = [], media = [], dataset = {};
  const document = { documentElement: { dataset },
    addEventListener: (type, fn) => listeners.set(fn, type), removeEventListener: (type, fn) => listeners.delete(fn),
    dispatchEvent: (event) => { for (const [fn, type] of [...listeners]) if (type === event.type) fn(event); } };
  const sandbox = { document, localStorage: { getItem: (key) => stored[key] ?? null, setItem: (key, value) => { stored[key] = value; }, removeItem: (key) => { delete stored[key]; } },
    Event: class { constructor(type) { this.type = type; } },
    matchMedia: () => ({ matches: dark, addEventListener: (type, fn) => media.push(fn), removeEventListener: (type, fn) => media.splice(media.indexOf(fn), 1) }),
    MutationObserver: class { constructor(fn) { this.fn = fn; this.on = false; observers.push(this); } observe(node, options) { this.on = true; this.options = options; } disconnect() { this.on = false; } } };
  vm.runInNewContext(pre, sandbox);
  // What shell.js does on every way to the v1 rail, and what the browser then tells the observers.
  const v1Rail = () => { delete dataset.okFrame; for (const observer of observers.filter((o) => o.on)) observer.fn([], observer); };
  return { dataset, sandbox, listeners, observers, media, v1Rail };
}

test("without the mark, the served v1 shell is the usual one: shell.css plus a block that does not match and a pre.js that writes nothing", async (t) => {
  const { css, pre } = await served(t);
  const { START, selectors } = await import("../src/frame-first-paint.mjs");
  // shell.css: its source, byte for byte, and then the block; the block cannot touch a page without the mark.
  const source = await text("public/_shell/v1/shell.css"), at = css.indexOf(START);
  assert.equal(css.slice(0, at), source + "\n", "what is served minus the block is the shell.css of the source");
  const block = css.slice(at);
  assert.equal(css.split(START).length, 2, "a single block");
  const all = selectors(block);
  assert.ok(all.length > 8);
  for (const selector of all) assert.match(selector, /^(:root)+\[data-ok-look="next"\]/, `it would match without the mark: ${selector}`);
  // Besides rules there are only the frame's fonts (a name nothing uses without the mark) and its two media queries.
  assert.deepEqual([...new Set(block.match(/@[a-z-]+/g))].sort(), ["@font-face", "@media"]);
  assert.doesNotMatch(block, /@import|!important|\/\*(?! oiksys-frame\.v1 · first paint \*\/)/);
  for (const [, url] of block.matchAll(/url\("([^"]+)"\)/g)) assert.match(url, /^(\.\.\/\.\.\/_frame\/v1\/fonts\/[a-z0-9.-]+\.woff2\?v=[a-f0-9]{16}|\/brand\/[a-z0-9.-]+\.woff2)$/, url);

  // pre.js: its source, byte for byte, and then code that only runs with the mark. Without it: no attribute, no
  // listener, no observer, no object, and the system's light or dark is not even asked.
  const sourcePre = await text("public/_shell/v1/pre.js");
  assert.ok(pre.startsWith(sourcePre), "what is served starts with the pre.js of the source");
  assert.match(pre.slice(sourcePre.length), /^\n(\/\/[^\n]*\n)+let boxed = null;\ntry \{ localStorage\.getItem\("ok:frame"\); \} catch \{ if \(globalThis\.parent !== globalThis\) boxed = [^\n]*\n(\/\/[^\n]*\n)*if \(root\.dataset\.okFrame === "next" \|\| boxed\) \{\n[\s\S]*\n\}\n$/, "everything added goes inside the condition of the mark (or of the name of the box, which is only read without storage)");
  const before = (stored) => { const document = { documentElement: { dataset: {} } }; vm.runInNewContext(sourcePre, { document, localStorage: { getItem: (key) => stored[key] ?? null } }); return { ...document.documentElement.dataset }; };
  for (const stored of [{}, { theme: "dark", "oiksys:rail": "mini" }, { "ok:frame": "v1", "ok:theme": "oiksys", "ok:mode": "dark" }, { theme: "light", "ok:mode": "dark" }]) {
    const page = firstPaint(pre, { ...stored });
    assert.deepEqual({ ...page.dataset }, before(stored), JSON.stringify(stored));
    assert.equal(page.listeners.size + page.observers.length + page.media.length, 0);
    assert.equal(page.sandbox.oiksysTheme, undefined);
  }
  const blocked = { document: { documentElement: { dataset: {} } }, localStorage: { getItem() { throw new Error("blocked"); } } };
  vm.runInNewContext(pre, blocked);
  assert.deepEqual({ ...blocked.document.documentElement.dataset }, { nexoJs: "" }, "without storage, neither the mark nor anything of the frame");
});

test("with the mark, the v1 page is born with the look of the frame: the tokens of tokens.css and the theme and mode of its pre.js", async (t) => {
  const { css, pre, get } = await served(t);
  const { START, markedTokens } = await import("../src/frame-first-paint.mjs");
  const tokens = await get("/_frame/v1/tokens.css"), block = css.slice(css.indexOf(START));
  // The tokens of the block are tokens.css itself, rule by rule, with the mark in front: no second copy.
  assert.ok(block.includes(markedTokens(tokens)), "the tokens of the block come from tokens.css");
  const declarations = (sheet, selector) => { const at = sheet.indexOf(`${selector} {`); assert.notEqual(at, -1, selector); return sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).split(";").map((d) => d.trim()).filter(Boolean); };
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [theme, mode] of [["oiksys", ""], ["oiksys", '[data-ok-mode="dark"]'], ["company", ""], ["company", '[data-ok-mode="dark"]']]) {
    const own = declarations(strip(tokens), `:root[data-ok-theme="${theme}"]${mode}`);
    assert.ok(own.length > 8);
    assert.deepEqual(declarations(block, `:root[data-ok-look="next"][data-ok-theme="${theme}"]${mode}`), own, `${theme}${mode}`);
  }
  // …and after them, the mapping of the v1 properties, the last thing of the sheet.
  assert.match(block, /\n:root:root:root\[data-ok-look="next"\] body \{\n[^{}]*--ox-bg: var\(--ok-bg\);[^{}]*\}\n/);
  assert.ok(block.indexOf(":root:root:root") > block.lastIndexOf("--ok-shadow:"), "the mapping goes after the tokens");
  // Theme and mode are read by the frame's own pre.js, as the build serves it (with the installation's default).
  const framePre = await get("/_frame/v1/pre.js");
  assert.ok(pre.includes(`\n${framePre}\n`), "pre.js of the v1 shell carries the frame's inside, whole");
  assert.equal(pre.match(/localStorage\.getItem\(/g).length, 6, "no other reader of the storage: the three of v1, the frame's, the one of the search bar and the check that there is storage (the box)");
  const [, fallback] = framePre.match(/okThemeDefault \|\|= "([a-z]+)";/);
  const chosen = firstPaint(pre, { "ok:frame": "next", "ok:theme": "oiksys", "ok:mode": "dark", theme: "light" });
  assert.deepEqual({ ...chosen.dataset }, { nexoJs: "", okFrame: "next", okLook: "next", okThemeDefault: fallback, okTheme: "oiksys", okMode: "dark", theme: "dark" }, "what was chosen; the module's light or dark follows it");
  const system = firstPaint(pre, { "ok:frame": "next", theme: "light" }, { dark: true });
  assert.deepEqual({ ...system.dataset }, { nexoJs: "", okFrame: "next", okLook: "next", okThemeDefault: fallback, okTheme: fallback, okMode: "dark", theme: "dark" }, "with no choice: the theme of the installation and the mode of the system");
  // While the bridge is on its way, a change of the frame's mode is followed too.
  chosen.sandbox.oiksysTheme.set({ mode: "light" });
  assert.deepEqual([chosen.dataset.okMode, chosen.dataset.theme], ["light", "light"]);
  // The bridge finds the frame's pre.js already run and does not run it a second time.
  assert.match(await get("/_frame/v1/bridge.js"), /if \(!globalThis\.oiksysTheme\) pre\(\);/);
});

test("the v1 pairs of background and ink that the mapping would leave unreadable reach 4.5:1 in the four palettes", async () => {
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const sheet = strip(await text("src/frame-first-paint.css")), tokens = strip(servedTokens);
  const values = (selector) => { const at = tokens.indexOf(`${selector} {`); return Object.fromEntries([...tokens.slice(tokens.indexOf("{", at) + 1, tokens.indexOf("}", at)).matchAll(/--ok-([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()])); };
  const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = (hex) => { const n = parseInt(hex.slice(1), 16); return 0.2126 * channel(((n >> 16) & 255) / 255) + 0.7152 * channel(((n >> 8) & 255) / 255) + 0.0722 * channel((n & 255) / 255); };
  const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
  const palettes = ["oiksys", "company"].flatMap((theme) => { const light = values(`:root[data-ok-theme="${theme}"]`); return [[`${theme} claro`, light], [`${theme} oscuro`, { ...light, ...values(`:root[data-ok-theme="${theme}"][data-ok-mode="dark"]`) }]]; });
  // What a rule of the sheet declares, by its selector (the mark in front and :where, so it weighs only the mark).
  const rule = (target, inside = sheet) => {
    const [, body] = inside.match(new RegExp(`(?:^|[{}\\n])\\s*:root\\[data-ok-look="next"\\] :where\\(${target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\) \\{([^}]*)\\}`)) ?? [];
    assert.ok(body, `the rule is missing for ${target}`);
    return Object.fromEntries(body.split(";").map((d) => d.trim()).filter(Boolean).map((d) => d.split(/:\s*/)).map(([property, value]) => [property, value.replace(/^var\(--ok-|\)$/g, "")]));
  };
  const media = (query) => sheet.match(new RegExp(`@media \\(${query}\\) \\{([\\s\\S]*?\\n)\\}`))[1];
  // The pair that broke: v1 writes its yellow on its grey; mapped, action on text colour.
  const [, mapping] = sheet.match(/:root:root:root\[data-ok-look="next"\] body \{([^}]*)\}/);
  assert.match(mapping, /--nexo: var\(--ok-fg\);/);
  assert.match(mapping, /--yellow: var\(--ok-action\);/);
  assert.ok(palettes.some(([, p]) => contrast(p.action, p.fg) < 1.5), "the pair of the bare mapping cannot be read: that is why there is a rule");
  const chip = rule(".chip:not(.chip-yellow), .tag:not(.tag-casa)"), label = [rule(".vg-nexo").fill, rule(".vg-tag").fill];
  const band = rule(".band:not(.band-hero), .foot"), narrow = rule(".band-hero", media("max-width: 720px")), wide = rule(".band-hero", media("min-width: 721px"));
  assert.deepEqual(narrow, band, "the header is a band under 721 px, as in paginas.css");
  assert.match(await text("public/paginas.css"), /^@media \(min-width: 721px\) \{[\s\S]*body\.ox \.ox-main > main \.band-hero \{[^}]*background: none;/m);
  for (const [name, p] of palettes) {
    const pair = (ink, ground, what) => assert.ok(contrast(p[ink], p[ground]) >= 4.5, `${name}: ${what} ${ink} on ${ground} = ${contrast(p[ink], p[ground]).toFixed(2)}`);
    pair(chip.color, chip.background, "chip and label");
    pair(label[1], label[0], "caption of a panel");
    pair(band["--yellow"], "hero", "yellow as ink on the band");
    pair(band["--on-yellow"], band["--yellow"], "yellow as ground on the band");
    for (const ground of ["bg", "surface"]) { pair("action", ground, "yellow as ink outside the band"); pair(wide["--on-band"], ground, "band ink on a plain header"); pair(wide["--on-band-muted"], ground, "band ink on a plain header"); }
  }
  // Every v1 use of --nexo as a ground is one of the pieces the rules cover, and the yellow-ink selectors on the
  // band live inside .band or .foot: a new use in the v1 sheets has to come here.
  const v1 = strip((await Promise.all(["public/styles.css", "public/nexo-ui.css", "public/paginas.css", "public/_shell/v1/shell.css"].map(text))).join("\n"));
  const users = [...v1.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([, , body]) => /(?:background|fill)(?:-color)?:\s*var\(--nexo\)/.test(body)).map(([, selector]) => selector.trim());
  assert.deepEqual(users.sort(), [".chip", ".tag", ".vg-nexo"]);
});

test("pre.default.js is the served pre.js with the mark put before it: whoever reaches a module first is marked", async (t) => {
  const { pre, get } = await served(t);
  const first = 'try { localStorage.setItem("ok:frame", "next"); } catch {}\n', byDefault = await get("/_shell/v1/pre.default.js");
  assert.ok(byDefault.startsWith(first), "it starts with the line that sets the mark");
  assert.equal(byDefault.slice(first.length), pre, "the rest is the pre.js that is served, identical");
  assert.doesNotMatch(pre, /setItem\("ok:frame"/, "pre.js does not set the mark");
  assert.doesNotMatch(await text("public/_shell/v1/pre.js"), /setItem/, "nor does its source");
  // A browser that never saw the frame: marked, and born with the frame's look.
  const stored = {}, page = firstPaint(byDefault, stored);
  assert.equal(stored["ok:frame"], "next");
  assert.deepEqual([page.dataset.okFrame, page.dataset.okMode, page.dataset.theme], ["next", "light", "light"]);
  // Storage blocked: no mark, the v1 page.
  const blocked = { document: { documentElement: { dataset: {} } }, localStorage: { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } } };
  vm.runInNewContext(byDefault, blocked);
  assert.deepEqual({ ...blocked.document.documentElement.dataset }, { nexoJs: "" });
});

test("if in the end the v1 bar is due (frame off, bridge down, guest), the page returns whole to the v1 look", async (t) => {
  const { pre } = await served(t);
  const sourcePre = await text("public/_shell/v1/pre.js");
  for (const stored of [{ theme: "light", "ok:mode": "dark", "ok:theme": "oiksys" }, { "ok:mode": "dark" }, { theme: "dark", "oiksys:rail": "mini" }]) {
    const page = firstPaint(pre, { "ok:frame": "next", ...stored });
    assert.equal(page.dataset.okFrame, "next");
    assert.equal(page.observers.length, 1);
    assert.equal(JSON.stringify(page.observers[0].options), '{"attributes":true,"attributeFilter":["data-ok-frame"]}');
    // Something else changing <html> does not take anything back.
    page.observers[0].fn([], page.observers[0]);
    assert.equal(page.dataset.okTheme !== undefined && page.observers[0].on, true);
    page.v1Rail();
    // <html> is what the v1 pre.js alone leaves in a browser without the mark: no attribute of the frame, and the
    // module's own light or dark back. With no attribute of the frame, no rule of the block matches (test above).
    const document = { documentElement: { dataset: {} } };
    vm.runInNewContext(sourcePre, { document, localStorage: { getItem: (key) => stored[key] ?? null } });
    assert.deepEqual({ ...page.dataset }, { ...document.documentElement.dataset }, JSON.stringify(stored));
    assert.equal(page.sandbox.oiksysTheme, undefined, "without the object of the frame's theme");
    assert.equal(page.listeners.size + page.media.length, 0, "no listeners");
    assert.equal(page.observers[0].on, false);
  }
  // The bridge took its own pre.js back and left another object there: that one is not this file's to release.
  const page = firstPaint(pre, { "ok:frame": "next" });
  const other = { release() { throw new Error("not mine"); } };
  page.sandbox.oiksysTheme = other;
  page.v1Rail();
  assert.equal(page.sandbox.oiksysTheme, other);
});

test("the BFF serves the bridge with a single sheet and pre.js inside a module; it asks before touching the page", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true });
  // What the bridge asks for besides the frame's own modules (which the browser keeps: their addresses carry the
  // hash of their content): one stylesheet with the three it needs, in order, and pre.js as a function of a module.
  const script = await (await f.pedir("/_frame/v1/bridge.js")).text();
  assert.match(script, /^import \{ startFrame \} from "\.\/shell\.js\?v=[0-9a-f]+";$/m);
  assert.match(script, /^import \{ pre \} from "\.\/pre-run\.js\?v=[0-9a-f]+";$/m);
  assert.doesNotMatch(script, /pre\.js"|tokens\.css|frame\.css|"bridge\.css/, "neither pre.js as a script nor three sheets");
  const run = await (await f.pedir("/_frame/v1/pre-run.js")).text();
  assert.equal(run, `export function pre() {\n${await (await f.pedir("/_frame/v1/pre.js")).text()}\n}\n`);
  const sheets = await Promise.all(["tokens.css", "frame.css", "bridge.css"].map(async (name) => (await f.pedir(`/_frame/v1/${name}`)).text()));
  assert.equal(await (await f.pedir("/_frame/v1/bridge.all.css")).text(), sheets.join("\n"));
  // The module graph of the v1 entry, as the browser gets it: no static import at all (so a page without the mark
  // requests no script of the frame), and the only two dynamic ones are /chrome.js and the bridge.
  const entryScript = await (await f.pedir("/_shell/v1/shell.js")).text();
  assert.doesNotMatch(entryScript, /^\s*(?:import|export)\b(?!\()/m, "the v1 shell has no static imports");
  assert.deepEqual([...entryScript.matchAll(/\bimport\((new URL\("[^"]+", here\)\.href)\)/g)].map((m) => m[1].replace(/\?v=[0-9a-f]{16}/, "")),
    ['new URL("../../chrome.js", here).href', 'new URL("../../_frame/v1/bridge.js", here).href']);
  assert.equal(entryScript.match(/_frame\//g).length, 1, "the frame only appears in the import of the bridge");
  // What the bridge asks: the frame is on (HEAD /next/), and its markup needs the person's session.
  assert.equal((await f.pedir("/next/", await f.sesion(ANA), { method: "HEAD" })).status, 200);
  assert.notEqual((await f.pedir("/_frame/v1/frame.json")).status, 200);
  const flagOff = await bff(t, { construir: true });
  assert.equal((await flagOff.pedir("/next/", await flagOff.sesion(ANA), { method: "HEAD" })).status, 404);

  // The v1 page without the mark is the v1 page: one request (nav.json), the rail exactly as published, /chrome.js,
  // and nothing of the frame. With the mark and the frame off, the page asks one thing (HEAD /next/), forgets
  // the stale mark, and the same v1 rail is painted with nothing of the frame requested: one request more than
  // the v1 page, once. Run from the built scripts, with /chrome.js replaced by a marker.
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; delete globalThis.document; delete globalThis.localStorage; delete globalThis.chromeLoads; });
  await writeFile(join(f.dist, "chrome.js"), "globalThis.chromeLoads = (globalThis.chromeLoads ?? 0) + 1;\n");
  const nav = JSON.parse(await readFile(join(f.dist, "_shell/v1/nav.json"), "utf8"));
  async function v1Page(mark, tag, frameStatus = 404) {
    const asked = [], inserted = [], head = [], attrs = [], forgotten = [];
    const host = { querySelector: () => null, insertAdjacentHTML: (where, html) => inserted.push([where, html]), setAttribute: (name) => attrs.push(name), prepend: () => attrs.push("prepend"), classList: { add() {} } };
    const html = { dataset: mark === "next" ? { okFrame: "next" } : {} };
    const plain = () => ({ dataset: {}, append: (node) => head.push(node), setAttribute() {}, remove() {} });
    globalThis.document = { documentElement: Object.assign(plain(), html), head: plain(), body: plain(), querySelector: (selector) => (selector === "[data-oiksys-shell]" ? host : null), querySelectorAll: () => [],
      createElement: () => plain(), addEventListener() {} };
    globalThis.localStorage = { getItem: (key) => (key === "ok:frame" ? mark : null), setItem() {}, removeItem: (key) => forgotten.push(key) };
    globalThis.fetch = async (url, options = {}) => {
      const path = new URL(url, "http://x").pathname;
      asked.push((options.method ?? "GET") + " " + path.replace(/^.*(?=\/_(?:shell|frame)\/v1\/)/, ""));
      if (path.endsWith("/_shell/v1/nav.json")) return { ok: true, json: async () => nav };
      if (path === "/next/" && frameStatus === "red") throw new TypeError("fetch failed");
      if (path === "/next/") return { ok: false, status: frameStatus };
      if (path === "/auth/session") return { ok: true, json: async () => ({ user: { id: "1", is_guest: false } }) };
      return { ok: true, json: async () => ({ version: 1, theme: "oiksys", rail: "<aside></aside>", top: "" }) };
    };
    await import(pathToFileURL(join(f.dist, "_shell/v1/shell.js")).href + "?page=" + tag);
    for (let i = 0; i < 100 && !inserted.length && !attrs.length; i++) await new Promise((resolve) => setTimeout(resolve, 20));
    return { asked, inserted, head, attrs, forgotten, html: html.dataset };
  }
  const before = await v1Page(null, "sin-marca");
  assert.deepEqual(before.asked, ["GET /_shell/v1/nav.json"]);
  assert.deepEqual(before.inserted, [["afterbegin", nav.rail]]);
  assert.deepEqual([before.head, before.attrs, before.forgotten, globalThis.chromeLoads], [[], [], [], 1]);
  assert.deepEqual(before.html, {}, "without the mark, <html> does not carry data-ok-frame");
  const off = await v1Page("next", "marco-apagado");
  assert.deepEqual(off.asked, ["HEAD /next/", "GET /_shell/v1/nav.json"]);
  assert.deepEqual(off.inserted, [["afterbegin", nav.rail]]);
  assert.deepEqual([off.head, off.attrs, off.forgotten], [[], [], ["ok:frame"]]);
  assert.deepEqual(off.html, {}, "the place of the frame's rail is given back before painting the v1 bar");
  // The frame not answering is not the frame being off: the v1 rail is painted and the mark is kept.
  const down = await v1Page("next", "marco-caido", 503);
  assert.deepEqual([down.asked, down.inserted, down.forgotten, down.html], [["HEAD /next/", "GET /_shell/v1/nav.json"], [["afterbegin", nav.rail]], [], {}]);
  const noNetwork = await v1Page("next", "sin-red", "red");
  assert.deepEqual([noNetwork.asked, noNetwork.inserted, noNetwork.forgotten, noNetwork.html], [["HEAD /next/", "GET /_shell/v1/nav.json"], [["afterbegin", nav.rail]], [], {}]);

  // The bridge asks before it touches the page: no session, a guest, no markup or another version, and nothing
  // changes, so the v1 rail can still be painted. Run from the built script, as the browser gets it.
  const touched = [];
  const node = () => ({ dataset: {}, classList: { add: () => touched.push("class") }, append: () => touched.push("append"), prepend: () => touched.push("prepend"),
    setAttribute: () => touched.push("attr"), querySelector: () => null, insertAdjacentHTML: () => touched.push("html") });
  globalThis.document = { documentElement: node(), head: node(), body: node(), querySelector: () => null, querySelectorAll: () => [], createElement: () => { touched.push("create"); return node(); }, addEventListener() {} };
  globalThis.localStorage = { getItem: () => null, setItem: () => touched.push("storage"), removeItem() {} };
  const { bridge } = await import(pathToFileURL(join(f.dist, "_frame/v1/bridge.js")).href);
  const answers = (over) => async (url, options = {}) => {
    const path = new URL(url, "http://x").pathname, a = { "/auth/session": [200, { user: { id: "1", is_guest: false } }], "frame.json": [200, { version: 1, theme: "oiksys", rail: "<aside></aside>", top: "" }], ...over };
    const [status, body] = a[path] ?? a[path.split("/").pop()];
    assert.notEqual(path, "/next/", "whether the frame is on is asked by the v1 shell, only once");
    assert.equal(options.credentials, "same-origin");
    return { ok: status >= 200 && status < 300, status, json: async () => body };
  };
  for (const [why, over] of [["no session", { "/auth/session": [401, {}] }], ["guest", { "/auth/session": [200, { user: { id: "2", is_guest: true } }] }],
    ["no frame", { "frame.json": [401, {}] }], ["other version", { "frame.json": [200, { version: 2 }] }]]) {
    globalThis.fetch = answers(over);
    await assert.rejects(bridge(node()), /bridge_off/, why);
    assert.deepEqual(touched, [], why);
  }
});

// A page that links the v1 shell, as far as the two scripts need it, with the mark of the frame and the frame
// on. Each page runs its own copy of the built scripts (modules are cached by address), /chrome.js is a marker,
// and pre.js really runs, from inside the bridge's file. `live` holds the page-wide listeners still registered and
// `asked` every request the page made.
async function bridgedPage(t, dist, { failing = null, missing = [], noRoom = false, current = null, search, stored = {}, searchBar = false } = {}) {
  const copy = await tempDir(t, "frame-bridge-");
  await cp(join(dist, "_shell"), join(copy, "_shell"), { recursive: true });
  await cp(join(dist, "_frame"), join(copy, "_frame"), { recursive: true });
  await writeFile(join(copy, "chrome.js"), "globalThis.chromeLoads = (globalThis.chromeLoads ?? 0) + 1;\n");
  const nav = JSON.parse(await readFile(join(copy, "_shell/v1/nav.json"), "utf8"));
  const frame = { version: 1, theme: "oiksys", rail: "<aside id=ok-rail></aside>", top: "<header></header>", issues: false };
  const live = new Set(), seen = { marked: false, listeners: 0, themeAtFailure: undefined, menu: 0 }, head = [], asked = [], store = new Map([["ok:frame", "next"], ["theme", "dark"], ...Object.entries(stored)]);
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
  host.inserted = [];
  host.insertAdjacentHTML = (where, html) => host.inserted.push([where, html]);
  // noRoom: the page refuses the rail when the bridge puts it, after pre.js ran and the notice was already placed.
  if (noRoom) { const prepend = host.prepend; host.prepend = (kid) => { if (kid.className === "ok ok-bridge") throw new Error("no room"); prepend(kid); }; }
  const media = { matches: false, addEventListener: listen("media"), removeEventListener: (type, fn) => { for (const entry of live) if (entry.where === "media" && entry.fn === fn) live.delete(entry); } };
  const part = (selector) => { if (!parts.has(selector)) parts.set(selector, Object.assign(node(), { menu: selector === "[data-ok-menu]" })); return parts.get(selector); };
  const documentElement = node("html"), body = node("body");
  // The v1 page is in dark and the frame resolves light (no choice, a light system): the two are told apart.
  documentElement.dataset.theme = "dark";
  // The v1 pre.js saw the mark before the first paint.
  documentElement.dataset.okFrame = "next";
  // …and, if the bridge had found search on the last time, kept the place of its bar.
  if (searchBar) documentElement.dataset.okSearchBar = "1";
  body.dataset.oiksysModule = "ads";
  // A page of the shell served under the bridge names its own entry of the menu (Incidencias).
  if (current) body.dataset.okCurrent = current;
  globalThis.document = { documentElement, body, querySelectorAll: () => [], addEventListener: listen("document"), createElement: node,
    dispatchEvent: (event) => { for (const entry of [...live]) if (entry.where === "document" && entry.type === event.type) entry.fn(event); }, createElementNS: (ns, tag) => node(tag),
    // Before the bridge puts the rail there is nothing of the frame in the page; after it, its parts are found.
    querySelector: (selector) => (selector === "[data-oiksys-shell]" ? host : !seen.marked || missing.includes(selector) ? null : part(selector)),
    head: { append: (element) => {
      head.push(element);
      const file = new URL(element.href).pathname.split("/").pop().split("?")[0];
      asked.push("GET " + file);
      setTimeout(() => {
        if (file !== failing) return element.onload();
        seen.themeAtFailure = typeof globalThis.oiksysTheme;
        element.onerror();
      }, 0);
    } } };
  globalThis.matchMedia = () => media;
  globalThis.addEventListener = listen("window");
  globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, String(value)), removeItem: (key) => store.delete(key) };
  globalThis.fetch = async (url, options = {}) => {
    const path = new URL(url, "http://x").pathname, file = path.split("/").pop();
    asked.push((options.method ?? "GET") + " " + (path.includes("/v1/") ? file : path));
    const body = file === "nav.json" ? nav : file === "frame.json" ? frame : path === "/auth/session" ? { user: { id: "1", is_guest: false, role: "paid", display_name: "Ana Paid" }, capabilities: {}, ...(search === undefined ? {} : { search }) }
      : path === "/roles.json" ? { sections: [{ id: "home", label: "Inicio", icon: "home" }], roles: [{ id: "paid", label: "Paid Media", access: { home: "full" } }] } : {};
    return { ok: true, status: 200, json: async () => body };
  };
  const chrome = globalThis.chromeLoads ?? 0;
  await import(pathToFileURL(join(copy, "_shell/v1/shell.js")).href);
  for (let i = 0; i < 150 && !host.inserted.length && !seen.menu; i++) await new Promise((resolve) => setTimeout(resolve, 20));
  return { host, head, live, seen, store, nav, frame, asked, documentElement, body, parts, media, chromeLoads: (globalThis.chromeLoads ?? 0) - chrome };
}
// The page is exactly the v1 page again: one v1 rail with /chrome.js, and nothing the bridge, pre.js or the frame
// put (elements, attributes, theme, the theme object, page-wide listeners) is left.
function assertPutBack(page, why) {
  assert.deepEqual(page.host.inserted, [["afterbegin", page.nav.rail]], why + ": a single v1 bar");
  assert.equal(page.chromeLoads, 1, why + ": /chrome.js brings the v1 bar to life");
  assert.deepEqual([page.host.children, [...page.host.attrs], [...page.host.classes], page.head], [[], [], [], []], why + ": nothing of the bridge in the page");
  assert.deepEqual([page.documentElement.dataset, page.body.dataset], [{ theme: "dark" }, { oiksysModule: "ads" }], why + ": <html> and <body> as they were");
  assert.deepEqual([page.store.get("theme"), page.store.get("ok:frame")], ["dark", "next"], why);
  assert.equal(globalThis.oiksysTheme, undefined, why + ": pre.js withdrawn");
  assert.deepEqual([...page.live], [], why + ": no page listener");
}

test("the bridge puts the new rail whole or leaves the v1 page as it was, also if it fails after touching it", async (t) => {
  const f = await bff(t, { construir: true, newFrame: true });
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; for (const name of ["document", "localStorage", "chromeLoads", "matchMedia", "addEventListener", "oiksysTheme"]) delete globalThis[name]; });

  // The rail goes in whole: the frame's rail where the v1 rail would go, no v1 rail and no /chrome.js beside it.
  const ok = await bridgedPage(t, f.dist);
  assert.deepEqual([ok.host.inserted, ok.chromeLoads], [[], 0]);
  assert.ok(ok.host.attrs.has("data-ok-bridge") && ok.host.classes.has("ok-main"));
  assert.deepEqual([ok.host.children[0].html, ok.host.children[0].classes], [ok.frame.rail + ok.frame.top, new Set()]);
  assert.equal(ok.host.children[0].className, "ok ok-bridge");
  // Its weight: one question, one script (the file with no import, checked above), two reads, one stylesheet and
  // the role matrix of the menu. Six requests, where the v1 rail makes eight.
  assert.deepEqual(ok.asked, ["HEAD /next/", "GET frame.json", "GET /auth/session", "GET bridge.all.css", "GET /roles.json"]);
  assert.deepEqual(ok.head.map((element) => [element.tag, element.rel, new URL(element.href).pathname.split("/").pop()]), [["link", "stylesheet", "bridge.all.css"]]);
  assert.deepEqual([ok.documentElement.dataset.theme, ok.store.get("theme"), ok.documentElement.dataset.okMode, ok.body.dataset.okCurrent], ["light", "light", "light", "ads"]);
  assert.equal(ok.parts.get("[data-ok-name]").textContent, "Ana Paid");
  assert.deepEqual([...ok.live].map((entry) => entry.where).sort(), ["document", "document", "document", "media", "media", "window"]);
  // The rail is there: <html> keeps what pre.js announced, so the place shell.css kept is the place it has.
  assert.deepEqual([ok.documentElement.dataset.okFrame, ok.documentElement.dataset.okLook], ["next", "next"]);
  // Mode «sistema» and the system turns dark with the page open: the module's content follows, now and on its next load.
  ok.media.matches = true;
  for (const entry of [...ok.live]) if (entry.where === "media") entry.fn({ matches: true });
  assert.deepEqual([ok.documentElement.dataset.okMode, ok.documentElement.dataset.theme, ok.store.get("theme")], ["dark", "dark", "dark"]);
  globalThis.oiksysTheme.release();

  // The entry of the menu is the one the page names, when it names one; otherwise its v1 module, as above.
  const named = await bridgedPage(t, f.dist, { current: "incidencias" });
  assert.deepEqual([named.host.attrs.has("data-ok-bridge"), named.body.dataset.okCurrent, named.body.dataset.oiksysModule], [true, "incidencias", "ads"]);
  globalThis.oiksysTheme.release();

  // The frame does not start after the rail was put (its markup lacks the drawer's button): everything is taken
  // back, also the listener startFrame had already registered, and the caller paints the v1 rail alone.
  const noStart = await bridgedPage(t, f.dist, { missing: ["[data-ok-rail-open]"] });
  assert.ok(noStart.seen.marked && noStart.seen.listeners >= 2, "it failed after putting the rail and registering listeners");
  assertPutBack(noStart, "arranque");

  // The rail cannot be inserted, after pre.js ran: the same.
  const noRoom = await bridgedPage(t, f.dist, { noRoom: true });
  assert.equal(noRoom.seen.marked, false);
  assertPutBack(noRoom, "inserción");

  // The stylesheet fails: pre.js has not run yet (it runs only once the stylesheet is there), nothing was put,
  // and the v1 rail is painted alone.
  const noSheet = await bridgedPage(t, f.dist, { failing: "bridge.all.css" });
  assert.deepEqual([noSheet.seen.themeAtFailure, noSheet.seen.marked], ["undefined", false]);
  assertPutBack(noSheet, "stylesheet");
});

// With search on, the bridge shows the top bar above the module's content on a wide screen and the content moves
// down by its height. The browser remembers that search was on, and the next page keeps that place from its first
// paint: nothing jumps when the bar arrives.
test("with the search box on the last time, the v1 page is born with the place of its bar; without the mark or the key, nothing", async (t) => {
  const { css, pre, f } = await served(t);
  const { START } = await import("../src/frame-first-paint.mjs");
  const realFetch = globalThis.fetch;
  t.after(() => { globalThis.fetch = realFetch; for (const name of ["document", "localStorage", "chromeLoads", "matchMedia", "addEventListener", "oiksysTheme"]) delete globalThis[name]; });

  // First paint: the attribute needs the mark and the key, and it is not the frame's own data-ok-search.
  assert.equal(firstPaint(pre, { "ok:frame": "next", "ok:search": "1" }).dataset.okSearchBar, "1");
  for (const stored of [{ "ok:frame": "next" }, { "ok:frame": "next", "ok:search": "0" }, { "ok:search": "1" }, { "ok:frame": "v1", "ok:search": "1" }])
    assert.equal("okSearchBar" in firstPaint(pre, stored).dataset, false, JSON.stringify(stored));
  // The v1 rail after all: the place is given back with everything else.
  const back = firstPaint(pre, { "ok:frame": "next", "ok:search": "1", theme: "dark" });
  back.v1Rail();
  assert.deepEqual({ ...back.dataset }, { nexoJs: "", theme: "dark" });

  // The place: one rule of the block, with the mark and the attribute, on a page that has no v1 rail; its media
  // query and its declarations are those of the rule of bridge.css that holds the content down once the bar is there.
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sheet, selector) => {
    const at = sheet.indexOf(selector + " {"), media = sheet.lastIndexOf("@media", at);
    assert.notEqual(at, -1, selector);
    return [sheet.slice(media, sheet.indexOf("{", media)).trim(), sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).trim()];
  };
  const block = css.slice(css.indexOf(START));
  const kept = rule(block, ':root[data-ok-look="next"][data-ok-frame="next"][data-ok-search-bar] .ox-app.ox-app:not(:has(> .ox-rail)) > .ox-main');
  const held = rule(strip(await text("public/_frame/v1/bridge.css")), ".ox-app.ox-app[data-ok-bridge]:has(.ok-search-box:not([hidden])) > .ox-main");
  assert.deepEqual(kept, held, "the place kept is the one the bar takes");
  assert.match(kept[1], /padding-top: 3\.5rem;/);
  assert.equal(block.split("data-ok-search-bar").length, 2, "only one rule reads it");

  // The bridge keeps the key: written when the session says search is on, removed when it does not, and then the
  // place this page had kept is given back.
  // (With search on, the page of this test cannot start the search box, so the bridge ends in the v1 rail: the key
  // is written before the page is touched, which is what is checked here.)
  for (const stored of [{}, { "ok:search": "1" }]) {
    const on = await bridgedPage(t, f.dist, { search: true, stored });
    assert.equal(on.store.get("ok:search"), "1");
    globalThis.oiksysTheme?.release();
  }
  for (const search of [false, undefined]) {
    const off = await bridgedPage(t, f.dist, { search, stored: { "ok:search": "1" }, searchBar: true });
    assert.ok(off.host.attrs.has("data-ok-bridge"));
    assert.deepEqual([off.store.has("ok:search"), "okSearchBar" in off.documentElement.dataset], [false, false], `search: ${search}`);
    globalThis.oiksysTheme.release();
  }
});

// The buttons of a v1 page under the bridge (an app's sheet, a guide) are the frame's button: its shape and
// colours come from frame.css, so the two cannot drift apart.
test("with the mark, the buttons of a card or a guide are the button of the frame, without touching the v1 sheets", async () => {
  const strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");
  const mapping = strip(await text("src/frame-first-paint.css")), frame = strip(await text("public/_frame/v1/frame.css"));
  const declarations = (sheet, selector) => {
    const at = sheet.indexOf(`\n${selector} {`);
    assert.notEqual(at, -1, selector);
    return Object.fromEntries(sheet.slice(sheet.indexOf("{", at) + 1, sheet.indexOf("}", at)).split(";").map((d) => d.trim()).filter(Boolean).map((d) => [d.slice(0, d.indexOf(":")).trim(), d.slice(d.indexOf(":") + 1).trim()]));
  };
  const AT = ':root[data-ok-look="next"] body .ox-main .btn', PLAIN = AT + ":is(.btn-outline, .card-actions *, .guide-pair *)";
  const button = declarations(mapping, AT), base = declarations(frame, ".ok .ok-btn"), primary = declarations(frame, ".ok .ok-btn.is-primary");
  // Shape and type: every declaration of the frame's button that is not a colour, as it is there.
  for (const property of ["display", "align-items", "justify-content", "gap", "min-height", "padding", "border-radius", "font", "text-decoration", "white-space", "transition"])
    assert.equal(button[property], base[property], property);
  assert.equal(button.border, `1px solid ${primary["border-color"]}`);
  assert.match(base.border, /^1px solid /);
  // What v1 gives the button and the frame's does not have is taken away: paginas.css fixes a height and a shadow, styles.css lifts it on hover.
  assert.deepEqual([button.height, button["box-shadow"], button.transform], ["auto", "none", "none"]);
  // .btn is the primary button; .btn-outline, the plain one; each with the frame's hover.
  assert.deepEqual([button.background, button.color], [primary.background, primary.color]);
  assert.deepEqual(declarations(mapping, AT + ":hover"), declarations(frame, ".ok .ok-btn.is-primary:hover"));
  assert.deepEqual(declarations(mapping, AT + ":active"), declarations(frame, ".ok .ok-btn:active"));
  const plain = declarations(mapping, PLAIN);
  assert.deepEqual(plain, { "border-color": base.border.replace("1px solid ", ""), background: base.background, color: base.color });
  assert.deepEqual(declarations(mapping, PLAIN + ":hover"), declarations(frame, ".ok .ok-btn:hover"));
  assert.deepEqual(declarations(mapping, AT + ".btn-sm"), declarations(frame, ".ok .ok-btn.is-sm"));
  // The button that repeats on every card is plain in paginas.css too.
  assert.match(strip(await text("public/paginas.css")), /body\.ox main :is\(\.card-actions, \.guide-pair\) \.btn \{ border-color: var\(--ox-line-strong\); background: var\(--ox-surface\);/);
  // On a band (the frame's hero ground) the primary button is the band's ink; a guide's header is a band under 721 px.
  const onBand = { "border-color": "var(--ok-on-hero)", background: "var(--ok-on-hero)", color: "var(--ok-hero)" };
  assert.deepEqual(declarations(mapping, ':root[data-ok-look="next"] body .ox-main .band:not(.band-hero) .btn:not(.btn-outline)'), onBand);
  const [, narrow] = mapping.match(/@media \(max-width: 720px\) \{\s*(:root\[data-ok-look="next"\] body \.ox-main \.band-hero \.btn:not\(\.btn-outline\) \{[^}]*\})\s*\}/);
  assert.deepEqual(declarations("\n" + narrow, ':root[data-ok-look="next"] body .ox-main .band-hero .btn:not(.btn-outline)'), onBand);
  // The rules outweigh the restyle of paginas.css (body.ox main .btn and its variants) and need the mark.
  const pages = strip(await text("public/paginas.css")), weight = (selector) => [(selector.match(/\.[\w-]+|\[[^\]]+\]|:(?!is\(|not\(|where\()[\w-]+/g) ?? []).length, (selector.match(/(^|[\s(,>])[a-z]+/g) ?? []).length];
  const rivals = [...pages.matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].flatMap((m) => m[1].split(",")).map((s) => s.trim()).filter((s) => /\.btn\b/.test(s));
  assert.ok(rivals.length >= 4);
  const mine = weight(AT);
  for (const rival of rivals) { const theirs = weight(rival.replace(/:is\(([^)]*)\)/, (all, list) => list.split(",")[0])); assert.ok(mine[0] > theirs[0], `${rival} weighs ${theirs}`); }
  // Every token the rules name exists.
  const tokens = await text("public/_frame/v1/tokens.css"), block = mapping.slice(mapping.indexOf(AT), mapping.indexOf("data-ok-search-bar"));
  for (const [, token] of block.matchAll(/var\((--ok-[\w-]+)\)/g)) assert.ok(tokens.includes(`${token}:`), token);
});
