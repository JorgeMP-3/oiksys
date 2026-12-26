// The bridge (oiksys-frame.v1, «The bridge»): a page of a module that links the shell of the modules (oiksys-shell.v1)
// is born with the look of the frame and gets its rail, whole or not at all.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { bff, ANA, GUEST, OWNER } from "../test-support/tools.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const text = (path) => readFile(join(root, path), "utf8"), strip = (sheet) => sheet.replace(/\/\*[\s\S]*?\*\//g, "");

test("pre.js announces the rail outside a frame, and shell.css keeps its place with the measures of the frame", async () => {
  const pre = await text("public/_shell/v1/pre.js");
  const run = (framed) => { const document = { documentElement: { dataset: {} } }, page = { document }; page.parent = framed ? {} : undefined; const context = vm.createContext(page); if (!framed) vm.runInContext("globalThis.parent = globalThis", context); vm.runInContext(pre, context); return { ...document.documentElement.dataset }; };
  assert.deepEqual(run(false), { nexoJs: "", okFrame: "next" });
  assert.deepEqual(run(true), { nexoJs: "" }, "a team tool runs in a frame, where no rail comes");

  const bridge = strip(await text("public/_frame/v1/bridge.css")), work = strip(await text("public/_frame/v1/work.css"));
  const [, rail] = work.match(/\.ok-frame \{ display: grid; grid-template-columns: ([\d.]+rem)/);
  const [, height] = work.match(/--ok-band: ([\d.]+rem);/);
  const [, crown] = work.match(/\.ok-crown \{[^}]*height: calc\(([\d.]+rem)/);
  assert.ok(bridge.includes("margin-left: " + rail));
  assert.ok(bridge.includes("margin-top: " + height));
  assert.ok(bridge.includes("margin-top: calc(" + (parseFloat(height) + parseFloat(crown)) + "rem + env(safe-area-inset-top))"));
  assert.doesNotMatch(bridge, /--ox-[a-z0-9-]+\s*:|#[a-f0-9]{3,8}\b|@import|url\(|!important/i);
  const { selectors } = await import("../src/frame-first-paint.mjs");
  const rules = selectors(bridge);
  assert.ok(rules.length > 10);
  for (const selector of rules) assert.match(selector, /^(body\.ok:not\(\[hidden\]\):has\(> \[data-ok-frame\]\)$|\.ok\.ok-bridge|\.ok \[data-ok-frame\]|:root\[data-ok-frame="next"\] \.ox-app\[data-(?:oiksys-shell|shell-error)\])/, selector);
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
  assert.equal(css.slice(0, at), source + "\n" + await text("public/_frame/v1/bridge.css") + "\n", "the source plus the shared layout");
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

test("the title always has its place, independent of a previous person's search preference", async (t) => {
  const { css, pre, get } = await served(t);
  const layout = await get("/_frame/v1/bridge.css");
  assert.ok(css.includes(layout) && (await get("/_frame/v1/frame.css")).includes(layout));
  assert.deepEqual(firstPaint(pre, { "ok:search": "1" }).dataset, firstPaint(pre, {}).dataset);
  assert.doesNotMatch(css + pre, /ok:search|data-ok-search-bar/);
});

test("the BFF serves the bridge with one stylesheet, and the shell of the modules imports nothing until it is needed", async (t) => {
  const f = await bff(t, { buildPages: true }), cookie = await f.signIn(ANA), get = async (path) => (await f.request(path, cookie)).text();
  const script = await get("/_frame/v1/bridge.js");
  assert.match(script, /^import \{ guard, startFrame, T \} from "\.\/work-frame\.js\?v=[0-9a-f]+";$/m);
  assert.match(script, /sheet\("work\.css\?v=[a-f0-9]{16}"\)/);
  assert.match(script, /sheet\("bridge\.all\.css\?v=[a-f0-9]{16}"\)/);
  assert.match(script, /^import \{ ask \} from "\.\/session\.js\?v=[0-9a-f]+";$/m);
  assert.equal(script.match(/^import /gm).length, 2);
  const sheets = await Promise.all(["tokens.css", "frame.css", "work.css"].map((name) => get(`/_frame/v1/${name}`)));
  assert.equal(await get("/_frame/v1/bridge.all.css"), sheets.join("\n"));
  // No static import: the module's own content never waits for the rail.
  const entry = await get("/_shell/v1/shell.js");
  assert.doesNotMatch(entry, /^\s*(?:import|export)\b(?!\()/m);
  assert.deepEqual([...entry.matchAll(/\bimport\(new URL\("([^"?]+)/g)].map((m) => m[1]), ["../../_frame/v1/bridge.js"]);
  // Its markup needs the person's session.
  assert.equal((await f.request("/_frame/v1/frame.json", cookie)).status, 200);
  assert.notEqual((await f.request("/_frame/v1/frame.json")).status, 200);
});

test("frame.json uses the live session, also for HEAD and Range, and never reflects the page's hint", async (t) => {
  const name = 'Ana <img src=x> & "';
  const f = await bff(t, { buildPages: true, search: true, names: { [ANA]: name, [OWNER]: "Olga" } });
  const [ana, admin, guest] = await Promise.all([ANA, OWNER, GUEST].map(f.signIn));
  const path = "/_frame/v1/frame.json?current=" + encodeURIComponent('"><img src=x>');
  const read = async (person, options, status = 200) => {
    const response = await f.request(path, person, options);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    for (const header of ["etag", "content-range", "last-modified"]) assert.equal(response.headers.get(header), null);
    return response.text();
  };
  const partial = { headers: { range: "bytes=0-8", "if-none-match": "*" } };
  const mine = JSON.parse(await read(ana, partial));
  assert.equal(mine.current, "");
  assert.equal(mine.search, true);
  assert.match(mine.rail, /Ana &lt;img src=x&gt; &amp; &quot;/);
  assert.doesNotMatch(mine.rail + mine.top + mine.bar, /<img|Olga|<!--ok:|ok-skel|aria-busy/);
  assert.doesNotMatch(JSON.stringify(mine), /csrf|access_token/);
  const other = JSON.parse(await read(admin));
  assert.match(other.rail, /Olga/);
  assert.doesNotMatch(other.top, /Ana &lt;/);
  assert.equal(await read(ana, { ...partial, method: "HEAD" }), "");
  assert.equal(await read(guest, partial, 403), "");
  assert.equal(await read(null, partial, 401), "");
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
