// The new frame's stylesheet and pre-paint script (/_frame/v1/, #945): scoped to .ok, theme-free, CSP-safe,
// and in step with the sample page that exercises every component.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { page } from "../test-support/frame-preview.mjs";
import { servedTokens } from "../test-support/tokens.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = (await readFile(join(root, "public/_frame/v1/frame.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
const tokens = servedTokens;

// Every selector of a stylesheet, with @media opened and @keyframes and @font-face left out.
function selectorsOf(source) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, ""), out = [];
  const splitTop = (list) => { const parts = []; let depth = 0, cur = ""; for (const ch of list) { if ("([".includes(ch)) depth++; if (")]".includes(ch)) depth--; if (ch === "," && !depth) { parts.push(cur); cur = ""; } else cur += ch; } return [...parts, cur].map((s) => s.trim()); };
  (function walk(block) {
    let i = 0;
    while (i < block.length) {
      const open = block.indexOf("{", i);
      if (open === -1) { assert.equal(block.slice(i).trim(), "", `texto suelto: ${block.slice(i).trim()}`); return; }
      let depth = 1, close = open + 1;
      while (depth) { if (block[close] === "{") depth++; if (block[close] === "}") depth--; close++; }
      const prelude = block.slice(i, open).trim(), body = block.slice(open + 1, close - 1);
      if (prelude.startsWith("@media")) walk(body);
      else if (!prelude.startsWith("@")) out.push(...splitTop(prelude));
      i = close;
    }
  })(text);
  return out;
}
// A selector stays inside the frame when it starts at the .ok element and goes down from it (descendant or child).
const insideOk = (selector) => { const m = /^(?::where\(\.ok\)|\.ok)(?![\w-])[^\s>+~]*\s*([+~]?)/.exec(selector); return Boolean(m) && m[1] === ""; };
const outsideFrame = (source) => selectorsOf(source).filter((selector) => !insideOk(selector));
// tokens.css only sets custom properties on the root element, by theme and mode.
const outsideRoot = (source) => selectorsOf(source).filter((selector) => !/^:root(?::not\(\[data-ok-theme\]\))?(?:\[data-ok-(?:theme|mode)="[a-z]+"\])*$/.test(selector));

test("each rule lives under the ancestor .ok: a page that does not ask for it does not change", async () => {
  const frame = await readFile(join(root, "public/_frame/v1/frame.css"), "utf8");
  assert.ok(selectorsOf(frame).length > 150, `solo ${selectorsOf(frame).length} selectores`);
  assert.deepEqual(outsideFrame(frame), []);
  for (const page of ["entry.css", "webs.css"]) {
    const sheet = await readFile(join(root, "public/_frame/v1", page), "utf8");
    assert.deepEqual(outsideFrame(sheet), [], page);
    // A page's own stylesheet follows the rules of the components: tokens only, nothing a theme would have to repeat.
    assert.doesNotMatch(sheet.replace(/\/\*[\s\S]*?\*\//g, ""), /data-ok-theme|data-ok-mode|#[0-9a-f]{3,8}\b|@import|!important|expression\(/i, page);
    for (const [, token] of sheet.matchAll(/var\((--ok-[a-z0-9-]+)/g)) assert.ok(tokens.includes(`${token}:`), `${page}: token sin definir ${token}`);
  }
  assert.deepEqual(outsideRoot(tokens), []);
  // The check itself: what must not pass, does not pass.
  for (const escape of ["body { opacity: 0; }", ".ok + body { opacity: 0; }", ".ok ~ div { opacity: 0; }", ".ok-btn { opacity: 0; }", "dialog.ok-dialog { opacity: 0; }", ".okay .x { opacity: 0; }", "@media (min-width: 1px) { a, .ok a { opacity: 0; } }", ".ok a, :is(a, b) { opacity: 0; }"]) {
    assert.equal(outsideFrame(`${frame}\n${escape}`).length, 1, escape);
  }
  for (const escape of ["body { opacity: 0; }", ":root body { opacity: 0; }", ':root[data-ok-theme="oiksys"] * { opacity: 0; }', "@media (pointer: coarse) { html { opacity: 0; } }"]) {
    assert.equal(outsideRoot(`${tokens}\n${escape}`).length, 1, escape);
  }
  // The pieces of the mark and the text of tokens.css are declarations: nothing but custom properties.
  const declared = tokens.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@font-face\s*\{[^}]*\}/g, "");
  for (const [, property] of declared.matchAll(/[{;]\s*([a-z-]+)\s*:/g)) assert.match(property, /^--ok-/, `tokens.css declara ${property}`);
});

test("the components name neither themes nor colours: everything comes from the tokens", () => {
  assert.doesNotMatch(css, /data-ok-theme|data-ok-mode/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/i);
  assert.doesNotMatch(css, /@import|url\(|!important|expression\(/);
  const used = new Set([...css.matchAll(/var\((--ok-[a-z0-9-]+)/g)].map((m) => m[1]));
  for (const token of used) if (token !== "--ok-piece") assert.ok(tokens.includes(`${token}:`), `token sin definir: ${token}`);
});

test("the contract names each class and each token that is published", async () => {
  const contract = await readFile(join(root, "docs/contracts/oiksys-frame-v1.md"), "utf8");
  const classes = new Set([...css.matchAll(/\.((?:ok|is)-[a-z0-9-]+)/g)].map((m) => m[1]));
  const names = new Set([...tokens.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--ok-[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  assert.deepEqual([...classes].filter((name) => !contract.includes(`.${name}\``)), []);
  assert.deepEqual([...names].filter((name) => !contract.includes(`\`${name}\``)), []);
});

test("the drawer closes on passing to the desktop width, at the same point as the CSS", async () => {
  const sample = await readFile(join(root, "test-support/frame-muestra/muestra.js"), "utf8");
  const [, query] = sample.match(/matchMedia\("(\(min-width: [0-9.]+rem\))"\)\.addEventListener\("change"/) ?? [];
  assert.ok(query, "la muestra no escucha el cambio de ancho");
  assert.ok(css.includes(`@media ${query}`), `frame.css no tiene @media ${query}`);
  assert.match(sample, /event\.matches && rail\.hasAttribute\("data-open"\)\) drawer\(false, \{ focus: false \}\)/);
  // The real frame (#946) closes its drawer at the same point and in the same way.
  const frame = await readFile(join(root, "public/_frame/v1/shell.js"), "utf8");
  assert.ok(frame.includes(`matchMedia("${query}").addEventListener("change", (event) => { if (event.matches && rail.hasAttribute("data-open")) drawer(false, { focus: false }); }, { signal });`));
  // The ported-page map: home is where the frame lives today, and the menu sends every other page of the shell to today's.
  assert.match(frame, /main\.inert = open;/);
  // Run it: open below the breakpoint, widen, and the page must be usable again without moving focus.
  const listeners = {}, attrs = new Set(), focused = [];
  const node = (name) => ({ name, hidden: true, inert: false, dataset: {}, setAttribute() {}, focus() { focused.push(name); }, querySelector: () => node(name + ">a"),
    toggleAttribute(attr, on) { on ? attrs.add(attr) : attrs.delete(attr); }, hasAttribute: (attr) => attrs.has(attr) });
  const rail = node("rail"), scrim = node("scrim"), opener = node("opener"), main = node("main");
  const document = { documentElement: { dataset: {} }, getElementById: () => rail, querySelectorAll: () => [], addEventListener: (type, fn) => { listeners[type] = fn; },
    querySelector: (selector) => ({ ".ok-scrim": scrim, "[data-rail-open]": opener, ".ok-main": main })[selector] ?? node(selector) };
  const context = { document, location: { search: "" }, URLSearchParams, oiksysTheme: { set() {} }, addEventListener: (type, fn) => { listeners["window:" + type] = fn; },
    matchMedia: () => ({ addEventListener: (type, fn) => { listeners["media:" + type] = fn; } }) };
  context.globalThis = context;
  vm.runInNewContext(sample, context);
  listeners["window:DOMContentLoaded"]();
  listeners.click({ target: { closest: () => ({ dataset: { railOpen: "" } }) } });
  assert.deepEqual([attrs.has("data-open"), main.inert, scrim.hidden, focused.at(-1)], [true, true, false, "rail>a"]);
  listeners["media:change"]({ matches: true });
  assert.deepEqual([attrs.has("data-open"), main.inert, scrim.hidden, focused.length], [false, false, true, 1]);
  listeners["media:change"]({ matches: false });
  assert.deepEqual([attrs.has("data-open"), main.inert], [false, false]);
});

test("the sample only uses classes that exist and has no inline styles or scripts", async () => {
  const html = await page();
  assert.doesNotMatch(html, /\sstyle=|<style|\son[a-z]+=|<script(?![^>]*\ssrc=)/i);
  assert.match(html, /class="ok-lockup"/);
  const classes = new Set([...html.matchAll(/class="([^"]+)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith("ok")));
  for (const name of classes) assert.ok(new RegExp(`\\.${name}(?![a-z0-9-])`).test(css), `la muestra usa .${name}, que no está en frame.css`);
  // The eleven components of the plan, each with its root class.
  for (const name of ["ok-rail", "ok-ph", "ok-crumbs", "ok-btn", "ok-link", "ok-input", "ok-select", "ok-seg", "ok-tabs", "ok-card", "ok-metric", "ok-table", "ok-badge", "ok-alert", "ok-dialog"]) assert.ok(classes.has(name), `la muestra no enseña .${name}`);
});

async function runPre({ stored = {}, dark = false, fallback, throws = false } = {}) {
  const store = new Map(Object.entries(stored));
  const root = { dataset: fallback ? { okThemeDefault: fallback } : {} };
  const media = { matches: dark, listeners: [], addEventListener(_type, fn) { this.listeners.push(fn); } };
  const context = { document: { documentElement: root }, matchMedia: () => media, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) } };
  if (throws) Object.defineProperty(context, "localStorage", { get() { throw new Error("blocked"); } });
  context.globalThis = context;
  vm.runInNewContext(await readFile(join(root_, "public/_frame/v1/pre.js"), "utf8"), context);
  return { root, media, store, api: context.oiksysTheme };
}
const root_ = root;

test("pre.js: default theme of the installation, mode of the system and the choice of the person", async () => {
  let run = await runPre();
  assert.deepEqual({ ...run.root.dataset }, { okTheme: "oiksys", okMode: "light" });
  run = await runPre({ fallback: "company", dark: true });
  assert.deepEqual({ ...run.root.dataset }, { okThemeDefault: "company", okTheme: "company", okMode: "dark" });
  run = await runPre({ fallback: "company", stored: { "ok:theme": "oiksys", "ok:mode": "light" }, dark: true });
  assert.equal(run.root.dataset.okTheme, "oiksys");
  assert.equal(run.root.dataset.okMode, "light");
  // An unknown value is not applied or saved.
  run = await runPre({ stored: { "ok:theme": "<x>" }, fallback: "nope" });
  assert.equal(run.root.dataset.okTheme, "oiksys");
  run.api.set({ theme: "company", mode: "dark" });
  assert.deepEqual([run.root.dataset.okTheme, run.root.dataset.okMode, run.store.get("ok:theme")], ["company", "dark", "company"]);
  run.api.set({ theme: "otra", mode: null });
  assert.deepEqual([run.root.dataset.okTheme, run.root.dataset.okMode, run.store.has("ok:theme"), run.store.has("ok:mode")], ["oiksys", "light", false, false]);
  // With the storage blocked the choice is not saved, but it is applied in this document.
  const blocked = await runPre({ fallback: "company", dark: true, throws: true });
  assert.deepEqual([blocked.root.dataset.okTheme, blocked.root.dataset.okMode], ["company", "dark"]);
  assert.deepEqual(JSON.parse(JSON.stringify(blocked.api.set({ theme: "oiksys", mode: "light" }))), { theme: "oiksys", mode: "light", chosen: { theme: "oiksys", mode: "light" } });
  for (const fn of blocked.media.listeners) fn();
  assert.deepEqual([blocked.root.dataset.okTheme, blocked.root.dataset.okMode], ["oiksys", "light"]);
  // With no choice of mode, it follows the system when it changes.
  run.media.matches = true;
  for (const fn of run.media.listeners) fn();
  assert.equal(run.root.dataset.okMode, "dark");
});

test("below the width of the drawer the bar stays above, opaque and under the drawer and its veil", () => {
  const [, narrow] = css.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/);
  const [, bar] = narrow.match(/\.ok \.ok-top \{([^}]*)\}/);
  assert.match(bar, /position: sticky; top: 0; z-index: (\d+);/);
  assert.match(bar, /background: var\(--ok-bg\);/);
  const z = (selector) => Number(narrow.match(new RegExp(selector + " \\{[^}]*z-index: (\\d+);"))[1]);
  assert.ok(z("\\.ok \\.ok-top") < z("\\.ok \\.ok-scrim") && z("\\.ok \\.ok-scrim") < z("\\.ok \\.ok-rail"));
});

test("«saltar al contenido» is only seen with the focus, and below the width of the drawer it is not offered", () => {
  assert.match(css, /\.ok \.ok-skip \{ position: absolute; z-index: \d+;/);
  assert.match(css, /\.ok \.ok-skip:not\(:focus\) \{[^}]*clip-path: inset\(50%\);/);
  const [, narrow] = css.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/);
  assert.match(narrow, /\.ok \.ok-skip \{ display: none; \}/);
});

test("a header row with several links: only the first one in view goes at the end; the next ones follow it", () => {
  // margin-left: auto on two flex siblings shares the free space between them and leaves the first in the middle.
  assert.match(css, /\.ok \.ok-h2 > \.ok-link \{ margin-left: auto;/);
  // A hidden first link (Inicio hides «Abrir Anuncios» with no client) must not take the auto margin from the next.
  assert.match(css, /\.ok \.ok-h2 > \.ok-link:not\(\[hidden\]\) ~ \.ok-link \{ margin-left: 0; \}/);
});

test("a table that scrolls leaves room for the focus ring of the links of its outer columns", () => {
  assert.ok(css.includes(".ok .ok-table-wrap { max-width: calc(100% + 2 * (var(--ok-focus-w) + 2px)); margin-inline: calc(-1 * (var(--ok-focus-w) + 2px)); padding-inline: calc(var(--ok-focus-w) + 2px); }"));
  // The ring is --ok-focus-w wide and 2px away (:focus-visible of the frame).
  assert.match(css, /:where\(\.ok\) :focus-visible \{ outline: var\(--ok-focus-w\) solid var\(--ok-focus\); outline-offset: 2px; \}/);
  // No other rule takes that room back with a `margin` shorthand.
  assert.doesNotMatch(css, /\.ok-table-wrap \{[^}]*margin: /);
});

// The phone (390 px, the walk of the R5 candidate): Clientes, «Tus clientes» of Inicio and the permissions of Mi perfil
// scrolled sideways with their last column cut at the edge, and the label of the filter of Clientes wrapped beside it.
test("on the phone a table fits before scrolling and the text box has its label above", () => {
  const [, phone] = css.match(/@media \(max-width: 30rem\) \{([\s\S]*?\n)\}/);
  // On one line, «Leads frente al periodo anterior» made its column 182 px of a 350 px sheet.
  assert.match(phone, /\.ok \.ok-table thead th \{ white-space: normal;/);
  assert.match(phone, /\.ok \.ok-table th, \.ok \.ok-table td \{ padding-right: var\(--ok-sp-2\); \}/);
  // The last cell keeps no room after it, as on a wide screen (the rule above would give it back).
  const last = phone.indexOf(".ok .ok-table th:last-child, .ok .ok-table td:last-child { padding-right: 0; }");
  assert.ok(last > phone.indexOf(".ok .ok-table th, .ok .ok-table td {"));
  assert.match(phone, /\.ok \.ok-table td \.ok-badge \{ white-space: normal; \}/);
  // Only a text box goes under its label: a select beside its label still fits on a phone (Estudio, Plan del mes).
  assert.match(phone, /\.ok \.ok-field\.is-inline:has\(> \.ok-input\) \{ display: grid; width: 100%; \}/);
  assert.doesNotMatch(phone, /\.ok \.ok-field\.is-inline \{/);
  // Nothing of it reaches a wide screen or the paper (A4 is wider than 30rem).
  const outside = css.replace(/@media \(max-width: 30rem\) \{[\s\S]*?\n\}/, "");
  assert.doesNotMatch(outside, /thead th \{ white-space: normal|td \.ok-badge \{ white-space: normal|is-inline:has\(> \.ok-input\)/);
});

test("on the phone the action of a notice goes under the text when they do not fit on one line", () => {
  const [, phone] = css.match(/@media \(max-width: 30rem\) \{([\s\S]*?\n)\}/);
  assert.match(phone, /\.ok \.ok-alert \{ flex-wrap: wrap; \}/);
  // Under the text it starts at the left, not pushed to the end as beside it.
  assert.match(css, /\.ok \.ok-alert > :last-child:not\(:first-child\) \{ margin-left: auto; \}/);
  assert.match(phone, /\.ok \.ok-alert > :last-child:not\(:first-child\) \{ margin-left: 0; \}/);
  assert.doesNotMatch(css.replace(/@media \(max-width: 30rem\) \{[\s\S]*?\n\}/, ""), /\.ok-alert \{[^}]*flex-wrap/);
});

test("on the phone «Subir» and «Bajar» of the editor of Mi vista stay in one column", () => {
  const [, phone] = css.match(/@media \(max-width: 30rem\) \{([\s\S]*?\n)\}/);
  // The name grows and may wrap; the buttons after it keep their size (at 390 px they stood at six positions).
  assert.match(phone, /\.ok \[data-ok-views\] \.ok-form-row > \.ok-check \{ flex: 1 1 0; min-width: 0; \}/);
  assert.doesNotMatch(css.replace(/@media \(max-width: 30rem\) \{[\s\S]*?\n\}/, ""), /\[data-ok-views\] \.ok-form-row/);
});

test("the native box is drawn for the mode in use: its color-scheme comes from a token that changes in dark", () => {
  assert.match(css, /\.ok \.ok-check input \{[^}]*accent-color: var\(--ok-action\); color-scheme: var\(--ok-scheme\); \}/);
  const plain = tokens.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.deepEqual([...plain.matchAll(/--ok-scheme: (\w+);/g)].map((m) => m[1]), ["light", "dark"]);
  assert.match(plain, /:root\[data-ok-mode="dark"\] \{\s*--ok-scheme: dark;/);
});

test("a label next to its box does not wrap: the box shrinks, not the words", () => {
  // Clientes at 1280 px with sixteen clients printed «Buscar un / cliente» on two lines beside the box.
  assert.match(css, /\.ok \.ok-field\.is-inline > label \{ flex: none; white-space: nowrap; \}/);
  assert.doesNotMatch(css.slice(css.indexOf("@media print")), /\.ok-field\.is-inline > label \{[^}]*white-space: normal/);
});

test("in the rail and in the drawer only the entries scroll: the footer (Administración, the person) stays below", () => {
  // At 1280×800 and 1366×768 the foot was below the fold of a rail that scrolled whole.
  const menu = css.match(/\.ok \.ok-rail > \[data-ok-menu\] \{([^}]*)\}/)?.[1] ?? "";
  assert.match(menu, /flex: 1 1 auto;/, "the list takes the room left");
  assert.match(menu, /min-height: \d/, "the list keeps a few entries (min-height: 0 would hide it on a short screen)");
  assert.match(menu, /overflow-y: auto;/, "the list scrolls");
  assert.match(menu, /align-content: start;/, "a grown list does not stretch its rows");
  // Room inside the scroller for the raised current entry (its shadow) and the focus ring, given back outside.
  assert.match(menu, /margin: calc\(-1 \* \(var\(--ok-focus-w\) \+ 2px\)\) calc\(-1 \* var\(--ok-sp-3\)\); padding: calc\(var\(--ok-focus-w\) \+ 2px\) var\(--ok-sp-3\);/);
  // The current entry is marked on its icon (the accent), not by a bar at the edge of the screen.
  assert.match(css, /\.ok \.ok-nav a\[aria-current="page"\] > \.ok-ic \{[^}]*background: var\(--ok-accent\); color: var\(--ok-on-accent\);/);
  assert.doesNotMatch(css, /\.ok \.ok-nav a\[aria-current="page"\]::before/);
  assert.match(css, /\.ok \.ok-rail-foot \{ flex: none; margin-top: auto;/, "the foot does not shrink");
  // The drawer is the same rail: nothing under the drawer's width undoes it.
  const [, narrow] = css.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/);
  assert.doesNotMatch(narrow, /data-ok-menu\][^{]*\{[^}]*(?:overflow|flex)/);
  assert.doesNotMatch(narrow, /\.ok-rail-foot[^{]*\{[^}]*position/);
});

// The list of entries says when it hides more: a shade at the edge that still has entries beyond it, none at an end
// it has reached nor when everything fits (#946: at 1280×800 «Muestra» was under the scroll with nothing to say so).
function railHintProblems(sheet) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, ""), problems = [];
  const rules = [...text.matchAll(/\.ok \.ok-rail > \[data-ok-menu\] \{([^}]*)\}/g)].map((m) => m[1]).join("\n");
  const background = /background:([^;]*);/.exec(rules)?.[1] ?? "";
  const layers = background.split(/,\s*\n\s*/).map((s) => s.trim()).filter(Boolean);
  const covers = layers.filter((l) => /^linear-gradient\(/.test(l) && / local$/.test(l));
  const shades = layers.filter((l) => /^radial-gradient\(/.test(l) && / scroll$/.test(l));
  // A cover is the rail's ground, so it is the colour of the rail and of the drawer and hides the shade completely.
  if (covers.length !== 2 || !covers.every((l) => l.includes("var(--ok-bg)"))) problems.push("sin las dos tapas del color del raíl que viajan con las entradas");
  if (!covers.some((l) => /\btop \//.test(l)) || !covers.some((l) => /\bbottom \//.test(l))) problems.push("falta una tapa arriba o abajo");
  if (shades.length !== 2 || !shades.some((l) => /\btop \//.test(l)) || !shades.some((l) => /\bbottom \//.test(l))) problems.push("falta la sombra fija arriba o abajo");
  // The shade comes from the text colour, so it shows in light and in dark, and is shorter than the cover over it.
  if (!shades.every((l) => /color-mix\(in srgb, var\(--ok-fg\) \d+%, transparent\)/.test(l))) problems.push("la sombra no sale del color del texto");
  const size = (l) => Number(/\/ 100% ([\d.]+)rem/.exec(l)?.[1] ?? NaN);
  if (!(Math.max(...shades.map(size)) < Math.min(...covers.map(size)))) problems.push("la sombra asoma bajo su tapa");
  // Layers come before the shades they cover; a shade in front would cover the mark of the page and the ring.
  if (layers.indexOf(covers[0]) > layers.indexOf(shades[0])) problems.push("una sombra está delante de su tapa");
  // Under the drawer's width nothing takes it away: the drawer has the same ground.
  const [, narrow] = text.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/) ?? [, ""];
  if (/data-ok-menu\][^{]*\{[^}]*background/.test(narrow)) problems.push("el cajón cambia el fondo de la lista");
  if (!/\.ok \.ok-rail \{[^}]*background: var\(--ok-bg\);/.test(narrow)) problems.push("el cajón no tiene el fondo de las tapas");
  return problems;
}

test("the list of the rail says that there is more: a shadow at the edge that still hides entries, none if everything fits", () => {
  assert.deepEqual(railHintProblems(css), []);
  const mutations = {
    "sin aviso": (s) => s.replace(/\.ok \.ok-rail > \[data-ok-menu\] \{\s*background:[^}]*\}/, ""),
    "sombra siempre visible": (s) => s.replace("no-repeat local,\n    linear-gradient(transparent", "no-repeat scroll,\n    linear-gradient(transparent"),
    "tapa de otro color": (s) => s.replace("linear-gradient(var(--ok-bg) 40%", "linear-gradient(var(--ok-surface) 40%"),
    "sin sombra abajo": (s) => s.replace(/,\n\s*radial-gradient\(farthest-side at 50% 100%[^\n]*scroll;/, ";"),
    "sombra negra en oscuro": (s) => s.replaceAll("color-mix(in srgb, var(--ok-fg) 16%, transparent)", "rgb(0 0 0 / 0.16)"),
    "sombra más alta que la tapa": (s) => s.replaceAll("100% 0.75rem no-repeat scroll", "100% 3rem no-repeat scroll"),
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const mutated = mutate(css);
    assert.notEqual(mutated, css, `la mutación «${name}» no cambia nada`);
    assert.ok(railHintProblems(mutated).length > 0, `no se detecta: ${name}`);
  }
});

// A list of tabs wider than the page (the nine of Administración on a phone) says there is more with the same fade as
// a group of filters, and only then drops its scrollbar. The link mount.js leaves when it cannot put the frame is a
// target of the height of a control. Both were notes from the first modules on the frame (#1286, #1287).
function tabsAndWayOutProblems(sheet) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, ""), problems = [];
  const supports = /@supports \(animation-timeline: scroll\(\)\) \{([\s\S]*?)\n\}/.exec(text)?.[1] ?? "";
  if (!/\.ok \.ok-filters \.ok-seg, \.ok \.ok-tabs \{ animation: ok-more linear both; animation-timeline: scroll\(self inline\); \}/.test(supports)) problems.push("las pestañas no avisan de que hay más");
  if (!/\.ok \.ok-tabs \{ scrollbar-width: none; \}/.test(supports)) problems.push("la barra de desplazamiento sigue bajo las pestañas");
  if (/scrollbar-width: none/.test(text.replace(supports, ""))) problems.push("se quita la barra donde no hay otro aviso");
  if (!/(?:^|\n)\.ok \.ok-tabs \{[^}]*overflow-x: auto;[^}]*scrollbar-width: thin; \}/.test(text)) problems.push("sin el aviso, las pestañas se quedan sin barra");
  if (!/(?:^|\n)\.ok \[data-ok-frame-error\] > \.ok-link:first-child \{ display: inline-flex; align-items: center; min-height: var\(--ok-h\);/.test(text)) problems.push("el enlace a Inicio sin marco mide una línea de texto");
  return problems;
}
test("the tabs that do not fit say so with a fade and no bar; the link to Inicio with no frame has the height of a control", async () => {
  assert.deepEqual(tabsAndWayOutProblems(css), []);
  const mutations = {
    "pestañas sin aviso": (s) => s.replace(".ok .ok-filters .ok-seg, .ok .ok-tabs { animation", ".ok .ok-filters .ok-seg { animation"),
    "barra a la vista": (s) => s.replace("  .ok .ok-tabs { scrollbar-width: none; }\n", ""),
    "sin barra en cualquier navegador": (s) => s.replace("list-style: none; scrollbar-width: thin; }", "list-style: none; scrollbar-width: none; }"),
    "enlace de una línea": (s) => s.replace(".ok [data-ok-frame-error] > .ok-link:first-child { display: inline-flex; align-items: center; min-height: var(--ok-h);", ".ok [data-ok-frame-error] > .ok-link:first-child {"),
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const mutated = mutate(css);
    assert.notEqual(mutated, css, `la mutación «${name}» no cambia nada`);
    assert.ok(tabsAndWayOutProblems(mutated).length > 0, `no se detecta: ${name}`);
  }
  // mount.js still leaves that link first in the host, with the class the rule names.
  const mount = await readFile(join(root, "public/_frame/v1/mount.js"), "utf8");
  assert.match(mount, /host\.setAttribute\("data-ok-frame-error", ""\);[\s\S]*?link\.className = "ok-link";[\s\S]*?host\.prepend\(link\);/);
});

// «Ver N más» (fold in dom.js): the button keeps its own width under the pieces of a cell of Plan del mes (a grid
// would stretch it across the column) and leaves room after the list of a block of Estudio or Paid Media.
function restProblems(sheet) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, ""), problems = [];
  if (!/(?:^|\n)\.ok \.ok-board-cell > \.ok-btn \{ justify-self: start; \}/.test(text)) problems.push("el botón ocupa toda la columna de la celda");
  if (!/(?:^|\n)\.ok \.ok-list \+ \[data-ok-rest\] \{ margin-top: var\(--ok-sp-3\); \}/.test(text)) problems.push("el botón se pega a la lista");
  return problems;
}
test("«Ver N más»: the button does not stretch in the cell of the board and does not touch the list", () => {
  assert.deepEqual(restProblems(css), []);
  for (const mutate of [(s) => s.replace(".ok .ok-board-cell > .ok-btn { justify-self: start; }", ""), (s) => s.replace(".ok .ok-list + [data-ok-rest] { margin-top: var(--ok-sp-3); }", "")]) {
    const mutated = mutate(css);
    assert.notEqual(mutated, css);
    assert.ok(restProblems(mutated).length > 0);
  }
});

test("on paper the action of each row does not come out: the scripts mark its paragraph", async () => {
  // «Llevar a proyecto en Plane ↗» (Por clasificar) and «Ver entrega en Plane ↗» (Paid Media) printed once per row.
  const script = (name) => readFile(join(root, "public/_frame/v1", name), "utf8");
  // Por clasificar has one action per row: «Decidir en Recepción» for an item of the module, Plane's link otherwise (#1105).
  assert.match(await script("inicio.js"), /el\("p", \{ "data-ok-row-action": "" \}, item\.local \? el\("a", \{[^}]*text: b\.decide \}\)\s*: el\("a", \{[^}]*text: b\.take \}\)\)/);
  assert.match(await script("dept.js"), /el\("p", \{ "data-ok-row-action": "" \}, anchor\(t\.delivery, r\.delivery\)\)/);
});

// Print (#952): one block, the last of the sheet, that leaves the page heading and its content on white.
// Returns what is wrong, so the same check is run against mutations that must fail it.
function printProblems(sheet, tokenSheet) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, ""), problems = [];
  const blocks = [...text.matchAll(/@media print \{/g)];
  if (blocks.length !== 1) return [`@media print aparece ${blocks.length} veces`];
  const start = blocks[0].index, open = text.indexOf("{", start);
  let depth = 1, close = open + 1;
  while (depth) { if (text[close] === "{") depth++; if (text[close] === "}") depth--; close++; }
  const print = text.slice(open + 1, close - 1), after = text.slice(close).trim(), before = text.slice(0, start);
  // Last: only the rule that makes `hidden` win follows it.
  if (after !== ".ok [hidden] { display: none; }") problems.push(`tras el bloque de impresión: ${after.slice(0, 80)}`);
  if (/@media/.test(after)) problems.push("hay otro @media detrás");
  // Hidden: the frame around the page and every control.
  const hidden = print.match(/([^{}]+)\{ display: none; \}/g)?.map((rule) => rule.slice(0, rule.indexOf("{"))).join(",") ?? "";
  for (const selector of [".ok .ok-rail", ".ok .ok-scrim", ".ok .ok-top", ".ok .ok-skip", ".ok .ok-btn", ".ok button", ".ok form", ".ok .ok-filters", ".ok .ok-chips", ".ok .ok-seg", ".ok .ok-skel", ".ok [data-ok-clients-crumb]", ".ok [data-ok-client-open]"]) {
    if (!hidden.split(",").map((s) => s.trim().replace(/:not\([^)]*\)$/, "")).includes(selector)) problems.push(`no se oculta ${selector}`);
  }
  // Light: the print block sets tokens (one ground, no shadow, links as text), and every dark palette is screen-only.
  const ok = print.match(/(?:^|\})\s*\.ok \{([^}]*)\}/)?.[1] ?? "";
  for (const declaration of ["--ok-bg: var(--ok-surface);", "--ok-surface-2: var(--ok-surface);", "--ok-shadow: none;", "--ok-link: var(--ok-fg);"]) if (!ok.includes(declaration)) problems.push(`falta ${declaration}`);
  const plainTokens = tokenSheet.replace(/\/\*[\s\S]*?\*\//g, "");
  let level = 0, screen = [];
  for (const [i, ch] of [...plainTokens].entries()) {
    if (ch === "{") { const prelude = plainTokens.slice(plainTokens.lastIndexOf("}", i) + 1, i).trim(); screen.push(prelude === "@media screen"); level++; }
    if (ch === "}") { screen.pop(); level--; }
    if (plainTokens.startsWith('data-ok-mode="dark"', i) && !screen.includes(true)) { problems.push("una paleta oscura de tokens.css no está en @media screen"); break; }
  }
  // Nothing scrolls and nothing is cut: the whole table, rows and cards in one piece, headings with what follows.
  if (!/\.ok \.ok-table-wrap[^{]*\{[^}]*overflow: visible;/.test(print)) problems.push("la tabla sigue desplazándose");
  if (!print.includes(".ok thead { display: table-header-group; }")) problems.push("la cabecera de la tabla no se repite");
  const avoid = print.match(/\.ok :is\(([^)]*(?:\([^)]*\))?[^)]*)\) \{ break-inside: avoid; \}/)?.[1] ?? "";
  for (const part of ["tr", ".ok-metric", ".ok-piece"]) if (!avoid.split(",").map((s) => s.trim()).includes(part)) problems.push(`se puede partir ${part}`);
  if (!/\.ok :is\(h1, h2, h3, h4[^)]*\) \{ break-after: avoid; \}/.test(print)) problems.push("un título se puede quedar solo al pie");
  // Plan del mes paginates: no grid inside a grid on paper (a real PDF painted one row over another). The boards,
  // a board and a cell are blocks, a row is a flex row with the dealer's column fixed, and a board is not a card.
  if (!print.includes(".ok .ok-boards, .ok .ok-board, .ok .ok-board-cell { display: block; }")) problems.push("el tablero sigue en rejilla al imprimir");
  if (!print.includes(".ok .ok-board-row, .ok .ok-board-cols { display: flex; align-items: flex-start; }")) problems.push("la fila del tablero no es una fila flexible al imprimir");
  if (!print.includes(".ok .ok-board-row > :first-child { flex: 0 0 8rem; }") || !print.includes(".ok .ok-board-row > :not(:first-child) { flex: 1 1 0; min-width: 0; }")) problems.push("las columnas del tablero no reparten el ancho al imprimir");
  if (!/\.ok \.ok-board \{[^}]*padding: 0;[^}]*border: 0;/.test(print)) problems.push("el tablero imprime su marco de tarjeta");
  if (/\.ok-board[a-z-]*[^{}]*\{[^}]*(?:display: grid|grid-template)/.test(print)) problems.push("queda una rejilla del tablero en el bloque de impresión");
  // An action repeated on every row of Por clasificar and Paid Media is not done on paper.
  if (!/(?:^|\n)\s*\.ok \[data-ok-row-action\] \{ display: none; \}/.test(print)) problems.push("la acción de cada fila sale en papel");
  // The links beside a heading of Inicio lead elsewhere: on paper they are not there.
  if (!/(?:^|\n)\s*\.ok \.ok-h2 > \.ok-link \{ display: none; \}/.test(print)) problems.push("los enlaces junto a un título salen en papel");
  // Inicio, «Áreas»: a card ends after its figures. A real PDF kept the room and the line of the buttons, which do
  // not print, and stretched «Estudio» to the height of «Paid Media».
  if (!/(?:^|\n)\s*\.ok \.ok-area > \.ok-app-actions \{ display: none; \}/.test(print)) problems.push("una tarjeta de Áreas guarda el sitio de sus botones en papel");
  if (!/(?:^|\n)\s*\.ok \.ok-area \{[^}]*align-self: start;/.test(print)) problems.push("una tarjeta de Áreas se estira a la altura de la de al lado en papel");
  if (!/(?:^|\n)\s*\.ok \.ok-area > \.ok-metrics \{[^}]*margin-bottom: calc\(-1 \* var\(--ok-sp-4\)\);[^}]*border-bottom: 0;/.test(print)) problems.push("las cifras de una tarjeta de Áreas dejan una raya y un hueco debajo en papel");
  if (!/\.ok \.ok-card \{[^}]*padding: var\(--ok-sp-4\) /.test(before)) problems.push("el margen negativo de las cifras ya no es el relleno inferior de la tarjeta");
  // A piece of the board prints its facts as lines of text (one per row gave 23 sheets for 48 pieces), and is still
  // not split.
  if (!print.includes(".ok .ok-board .ok-facts { display: block; }") || !print.includes(".ok .ok-board .ok-facts :is(dt, dd) { display: inline; }")) problems.push("los datos de una pieza siguen uno por fila al imprimir");
  if (!print.includes('.ok .ok-board .ok-facts dt::after { content: "\\a0"; }')) problems.push("una etiqueta de la pieza se puede quedar al final de la línea sin su valor");
  if (!print.includes('.ok .ok-board .ok-facts dd::after { content: " "; }')) problems.push("dos datos de la pieza se pegan sin sitio donde partir la línea");
  // Estudio and Paid Media: the grid of blocks is a block on paper and a block breaks between its pieces (a real PDF
  // pushed a long card whole to page two and left the odd block at half width).
  if (!print.includes(".ok .ok-grid[data-ok-dept] { display: block; }")) problems.push("los bloques de Estudio siguen en rejilla al imprimir");
  if (!/\.ok \.ok-grid\[data-ok-dept\] > \.ok-card \{ display: block;[^}]*border: 0;/.test(print)) problems.push("un bloque de Estudio imprime su marco de tarjeta");
  // A real PDF left «Rendimiento creativo» and its line at the foot of a sheet, its list on the next.
  if (!/\.ok :is\(h1, h2, h3, h4[^)]*\.ok-card\[data-ok-block\] > \.ok-meta[^)]*\) \{ break-after: avoid; \}/.test(print)) problems.push("el título de un bloque de Estudio se puede quedar solo al pie");
  if (!/\.ok-card:not\(\.ok-board, \[data-ok-block\]\)/.test(avoid)) problems.push("un bloque de Estudio no se puede partir y salta entero a la hoja siguiente");
  // Resultados: a unit of the report is a block, its reading stays with the chart and a folded table is not split.
  if (!print.includes(".ok .ok-report-unit { display: block; }")) problems.push("la unidad del informe sigue en rejilla al imprimir");
  if (!avoid.split(",").map((s) => s.trim()).includes(".ok-more")) problems.push("una parte plegada se puede partir de su etiqueta");
  if (!/\.ok :is\(h1, h2, h3, h4[^)]*\.ok-report-unit > \.ok-meta[^)]*\) \{ break-after: avoid; \}/.test(print)) problems.push("la lectura de una métrica se puede quedar sin su gráfica");
  // «Ver N más»: a held row is hidden on screen only, so paper prints the whole list (the button is an .ok-btn).
  if (!/@media screen \{ \.ok \[data-ok-held\] \{ display: none; \} \}/.test(before)) problems.push("una fila plegada no se pliega en pantalla");
  if (text.replace(/@media screen \{ \.ok \[data-ok-held\] \{ display: none; \} \}/, "").includes("data-ok-held")) problems.push("una fila plegada no sale en papel");
  // No new class: what the print block names already exists outside it (and so is in the contract).
  for (const [, name] of print.matchAll(/\.((?:ok|is|has)-[a-z0-9-]+)/g)) if (!before.includes(`.${name}`)) problems.push(`clase nueva .${name}`);
  return problems;
}

test("printing: a single block, the last one, which hides the frame and the controls and leaves the page in the light palette", () => {
  assert.deepEqual(printProblems(css, tokens), []);
  // The check itself: each mutation must be caught.
  const mutations = {
    "dos bloques": (s) => s + "\n@media print { .ok .x { color: red; } }",
    "no es el último": (s) => s.replace(".ok [hidden] { display: none; }", ".ok [hidden] { display: none; }\n.ok .ok-x { margin: 0; }"),
    "el raíl se imprime": (s) => s.replace(".ok .ok-rail, .ok .ok-scrim,", ".ok .ok-scrim,"),
    "la barra se imprime": (s) => s.replace(" .ok .ok-top,", ""),
    "los botones se imprimen": (s) => s.replace(" .ok .ok-btn,", ""),
    "los filtros se imprimen": (s) => s.replace(" .ok .ok-filters,", ""),
    "sin tokens claros": (s) => s.replace("--ok-bg: var(--ok-surface); ", ""),
    "con sombra": (s) => s.replace("--ok-shadow: none; ", ""),
    "la tabla se desplaza": (s) => s.replace("padding-inline: 0; overflow: visible; }", "padding-inline: 0; }"),
    "sin cabecera repetida": (s) => s.replace(".ok thead { display: table-header-group; }", ""),
    "las filas se parten": (s) => s.replace(":is(tr, ", ":is("),
    "las fichas se parten": (s) => s.replace(" .ok-piece,", ""),
    "títulos solos": (s) => s.replace("{ break-after: avoid; }", "{ }"),
    "la unidad del informe en rejilla": (s) => s.replace("  .ok .ok-report-unit { display: block; }\n", ""),
    "una parte plegada se parte": (s) => s.replace(".ok-video, .ok-more) { break-inside: avoid; }", ".ok-video) { break-inside: avoid; }"),
    "la lectura sin su gráfica": (s) => s.replace(", .ok-report-unit > .ok-meta) { break-after: avoid; }", ") { break-after: avoid; }"),
    "el tablero en rejilla": (s) => s.replace(".ok .ok-boards, .ok .ok-board, .ok .ok-board-cell { display: block; }", ".ok .ok-boards, .ok .ok-board-cell { display: block; }"),
    "la fila del tablero en rejilla": (s) => s.replace(".ok .ok-board-row, .ok .ok-board-cols { display: flex; align-items: flex-start; }", ".ok .ok-board-row { grid-template-columns: minmax(6rem, 8rem) minmax(0, 1fr) minmax(0, 1fr); }\n  .ok .ok-board-cols { display: grid; }"),
    "las columnas del tablero sin ancho": (s) => s.replace("  .ok .ok-board-row > :not(:first-child) { flex: 1 1 0; min-width: 0; }\n", ""),
    "el tablero con marco": (s) => s.replace("  .ok .ok-board { padding: 0; border: 0; border-radius: 0; background: none; }\n", ""),
    "Estudio en rejilla": (s) => s.replace("  .ok .ok-grid[data-ok-dept] { display: block; }\n", ""),
    "Estudio con marco": (s) => s.replace(".ok .ok-grid[data-ok-dept] > .ok-card { display: block; padding: 0; border: 0; border-radius: 0; background: none; }", ".ok .ok-grid[data-ok-dept] > .ok-card { display: block; }"),
    "un bloque de Estudio entero": (s) => s.replace(".ok-card:not(.ok-board, [data-ok-block])", ".ok-card:not(.ok-board)"),
    "datos de la pieza en filas": (s) => s.replace("  .ok .ok-board .ok-facts { display: block; }\n", ""),
    "etiqueta suelta": (s) => s.replace('  .ok .ok-board .ok-facts dt::after { content: "\\a0"; }\n', ""),
    "datos pegados": (s) => s.replace('  .ok .ok-board .ok-facts dd::after { content: " "; }\n', ""),
    "enlaces del título en papel": (s) => s.replace("  .ok .ok-h2 > .ok-link { display: none; }\n", ""),
    "título de bloque solo": (s) => s.replace(".ok-card[data-ok-block] > .ok-meta, ", ""),
    "Áreas con el sitio de los botones": (s) => s.replace("  .ok .ok-area > .ok-app-actions { display: none; }\n", ""),
    "Áreas estiradas": (s) => s.replace(".ok .ok-area { align-self: start; overflow: hidden; }", ".ok .ok-area { overflow: hidden; }"),
    "Áreas con raya bajo las cifras": (s) => s.replace("margin-bottom: calc(-1 * var(--ok-sp-4)); border-bottom: 0; }", "margin-bottom: calc(-1 * var(--ok-sp-4)); }"),
    "acción de fila en papel":(s) => s.replace("  .ok [data-ok-row-action] { display: none; }\n", ""),
    "plegadas también en papel": (s) => s.replace("@media screen { .ok [data-ok-held] { display: none; } }", ".ok [data-ok-held] { display: none; }"),
    "plegadas ocultas al imprimir": (s) => s.replace("@media print {", "@media print {\n  .ok [data-ok-held] { display: none; }"),
    "nada plegado en pantalla": (s) => s.replace("@media screen { .ok [data-ok-held] { display: none; } }", ""),
    "clase nueva": (s) => s.replace("@media print {", "@media print {\n  .ok .ok-print-only { display: none; }"),
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const mutated = mutate(css);
    assert.notEqual(mutated, css, `la mutación «${name}» no cambia nada`);
    assert.ok(printProblems(mutated, tokens).length > 0, `no se detecta: ${name}`);
  }
  const unscreened = tokens.replace(/@media screen \{\n(:root\[data-ok-theme="company"\]\[data-ok-mode="dark"\] \{[^}]*\})\n\}/, "$1");
  assert.notEqual(unscreened, tokens);
  assert.ok(printProblems(css, unscreened).length > 0, "una paleta oscura fuera de @media screen no se detecta");
});

test("printing under the bridge: the new rail and its bar do not come out on paper", async () => {
  const bridge = (await readFile(join(root, "public/_frame/v1/bridge.css"), "utf8")).replace(/\/\*[\s\S]*?\*\//g, "");
  // bridge.css shows the bar below 60rem with a stronger selector than frame.css: it must take it back on paper itself.
  assert.match(bridge, /@media print \{\s*\.ok\.ok-bridge \{ display: none; \}\s*\}\s*$/);
});

// The person in the top bar (#850, «menú y perfil siempre visibles»): not shown beside the rail, which has the
// person at its foot; where the rail is a drawer, at the end of the bar, with the room a finger needs.
function topPersonProblems(sheet) {
  const text = sheet.replace(/\/\*[\s\S]*?\*\//g, ""), problems = [];
  const [, narrow] = text.match(/@media \(max-width: 60rem\) \{([\s\S]*?\n)\}/) ?? [, ""];
  const wide = text.replace(/@media [^{]*\{[\s\S]*?\n\}/g, "");
  if (!/(?:^|\n)\.ok \.ok-top-me \{ display: none; \}/.test(wide)) problems.push("la persona se ve en la barra junto al raíl");
  const rule = /\.ok \.ok-top-me \{([^}]*)\}/.exec(narrow)?.[1] ?? "";
  if (!/display: inline-flex;/.test(rule)) problems.push("no se enseña donde el raíl es un cajón");
  if (!/min-width: 2\.75rem;/.test(rule) || !/min-height: 2\.75rem;/.test(rule)) problems.push("menos de 44 px para el dedo");
  if (!/order: 2;/.test(rule) || !/margin-left: auto;/.test(rule)) problems.push("no va al final de la barra");
  if (!/\.ok \.ok-search-box:not\(\[hidden\]\) ~ \.ok-top-me \{ margin-left: 0; \}/.test(narrow)) problems.push("con el buscador, se separa de él");
  return problems;
}
test("the person in the top bar: only where the rail is a drawer, at the end and with room for the finger", () => {
  assert.deepEqual(topPersonProblems(css), []);
  const mutations = {
    "también junto al raíl": (s) => s.replace(".ok .ok-top-me { display: none; }\n", ""),
    "oculta en el cajón": (s) => s.replace(".ok .ok-top-me { display: inline-flex;", ".ok .ok-top-me { display: none;"),
    "pequeña": (s) => s.replace("min-width: 2.75rem; min-height: 2.75rem;", "min-width: 1.875rem; min-height: 1.875rem;"),
    "antes del buscador": (s) => s.replace("justify-content: center; order: 2;", "justify-content: center;"),
    "separada del buscador": (s) => s.replace("  .ok .ok-search-box:not([hidden]) ~ .ok-top-me { margin-left: 0; }\n", ""),
  };
  for (const [name, mutate] of Object.entries(mutations)) {
    const mutated = mutate(css);
    assert.notEqual(mutated, css, `la mutación «${name}» no cambia nada`);
    assert.ok(topPersonProblems(mutated).length > 0, `no se detecta: ${name}`);
  }
});

test("with the finger, a segment of a filter, the title of a row and the links of a header are 44 px", () => {
  const block = css.match(/@media screen and \(pointer: coarse\) \{([\s\S]*?\n)\}/);
  assert.ok(block, "falta el bloque de pantalla táctil");
  const [, touch] = block;
  // --ok-h is 2.75rem (44 px) on a coarse pointer (tokens.css); these rules must use it whole, not a part of it.
  assert.match(tokens, /@media \(pointer: coarse\) \{\s*:root \{ --ok-h: 2\.75rem;/);
  assert.match(touch, /\.ok \.ok-filters \.ok-seg > \*, \.ok \.ok-field \.ok-seg > \* \{ min-height: var\(--ok-h\); \}/);
  assert.match(touch, /\.ok a\.ok-item-title:not\(\[hidden\]\) \{[^}]*min-height: var\(--ok-h\);/);
  assert.match(touch, /\.ok \.ok-h2 > \.ok-link:not\(\[hidden\]\) \{[^}]*min-width: var\(--ok-h\); min-height: var\(--ok-h\);/);
  // A link that is the whole of its line (found in the 360 px run, tests/frame-phone-ui.test.mjs): never a link inside a sentence.
  assert.match(touch, /\.ok th > a\.ok-link:not\(\[hidden\]\), \.ok \[data-ok-row-action\] > a\.ok-link:not\(\[hidden\]\), \.ok \[data-ok-client-open\] > a\.ok-link:not\(\[hidden\]\), \.ok \.ok-crumbs a:not\(\[hidden\]\), \.ok \.ok-top-grow > \.ok-link:not\(\[hidden\]\) \{[^}]*min-width: var\(--ok-h\); min-height: var\(--ok-h\);/);
  assert.doesNotMatch(touch, /\bp > a|:only-child/, "un enlace dentro de una frase no crece");
  // A rule of this block that sets `display` weighs more than `.ok [hidden] { display: none }`: every selector of
  // such a rule ends in :not([hidden]), or a hidden link would show on a phone.
  for (const [, selectors, body] of touch.matchAll(/\n\s*([^{}\/]+?) \{([^}]*)\}/g)) {
    if (!/\bdisplay:/.test(body)) continue;
    for (const selector of selectors.split(",")) assert.ok(selector.trim().endsWith(":not([hidden])"), `${selector.trim()} enseñaría un enlace oculto`);
  }
  // Ayuda: the links that stand alone under a card, a video or beside the page heading, and the map in words.
  assert.match(touch, /\.ok \.ok-ph > a\.ok-link:not\(\[hidden\]\), \.ok \.ok-app-actions > a\.ok-link:not\(\[hidden\]\), \.ok \.ok-app-card > a\.ok-link:not\(\[hidden\]\), \.ok \.ok-video-body > a\.ok-link:not\(\[hidden\]\), \.ok \.ok-item-title > a:not\(\[hidden\]\) \{[^}]*min-width: var\(--ok-h\); min-height: var\(--ok-h\);/);
  assert.match(touch, /\.ok \.ok-dg-tall \.ok-prose > li > a:not\(\[hidden\]\) \{[^}]*min-height: var\(--ok-h\);/);
  // Screen only: paper keeps the line of text, and the block comes before the print block.
  assert.ok(css.indexOf("@media screen and (pointer: coarse)") < css.indexOf("@media print"));
});

test("on the phone a button with long text wraps inside the button instead of widening the page", () => {
  const [, phone] = css.match(/@media \(max-width: 30rem\) \{([\s\S]*?\n)\}/);
  assert.match(phone, /\.ok \.ok-btn \{ max-width: 100%; white-space: normal;[^}]*\}/);
  // Wider than a phone the label keeps its line.
  assert.match(css, /\.ok \.ok-btn \{[^}]*white-space: nowrap;/);
});

test("narrow bar: the search box goes at the end except with the preview line, which leaves the order of the document", () => {
  // Tab walks the document's order (menu, search, the preview line, the person): with the line shown nothing reorders it.
  assert.match(css, /\n  \.ok \.ok-search-box \{ position: static; flex: none; \}\n/);
  assert.match(css, /\n  \.ok \.ok-top:not\(:has\(> \[data-ok-old\]:not\(\[hidden\]\)\)\) > \.ok-search-box \{ margin-left: auto; order: 1; \}\n/);
  assert.equal(css.match(/\.ok-search-box[^{]*\{[^}]*order:/g).length, 1, "el buscador solo cambia de sitio en esa regla");
});
