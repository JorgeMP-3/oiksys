// The four palettes of the frame (/_frame/v1/tokens.css): every palette defines every colour token, the pairs the
// components actually paint reach WCAG 2.2 AA (4.5:1 for text, 3:1 for controls and focus), and the shell of the
// modules (/_shell/v1/shell.css) is born with the ones of OikSys.
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import { servedTokens } from "../test-support/tokens.mjs";

const dir = join(dirname(fileURLToPath(import.meta.url)), "../public/_frame/v1");
const css = servedTokens;
const pre = await readFile(join(dir, "pre.js"), "utf8");
const frameCss = await readFile(join(dir, "frame.css"), "utf8");

function block(selector) {
  const at = css.indexOf(`${selector} {`);
  assert.notEqual(at, -1, `the block is missing: ${selector}`);
  const body = css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  return Object.fromEntries([...body.matchAll(/(--ok-[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

// The themes are whatever tokens.css defines: a new theme enters these checks without touching the test.
const THEMES = [...new Set([...css.matchAll(/data-ok-theme="([a-z]+)"/g)].map((m) => m[1]))];
const light = Object.fromEntries(THEMES.map((theme) => [theme, block(`:root[data-ok-theme="${theme}"]`)]));
const oiksys = light.oiksys;
const PALETTES = Object.fromEntries(THEMES.flatMap((theme) => [
  [`${theme} claro`, light[theme]],
  [`${theme} oscuro`, { ...light[theme], ...block(`:root[data-ok-theme="${theme}"][data-ok-mode="dark"]`) }],
]));
const isColour = (v) => /^#[0-9a-f]{6}$/i.test(v);
const COLOURS = Object.keys(oiksys).filter((k) => isColour(oiksys[k]));

const channel = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * channel(((n >> 16) & 255) / 255) + 0.7152 * channel(((n >> 8) & 255) / 255) + 0.0722 * channel((n & 255) / 255);
};
export const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, minimum]
const PAIRS = [
  ...["--ok-bg", "--ok-surface", "--ok-surface-2", "--ok-raised"].flatMap((bg) => [
    ["--ok-fg", bg, 4.5], ["--ok-fg-2", bg, 4.5], ["--ok-fg-3", bg, 4.5], ["--ok-link", bg, 4.5],
    ["--ok-good", bg, 4.5], ["--ok-bad", bg, 4.5], ["--ok-warn", bg, 4.5], ["--ok-info", bg, 4.5],
    ["--ok-line-strong", bg, 3], ["--ok-focus", bg, 3],
  ]),
  ["--ok-on-accent", "--ok-accent", 4.5],
  ["--ok-on-accent-soft", "--ok-accent-soft", 4.5],
  ["--ok-fg", "--ok-marker", 4.5],
  ["--ok-on-hero", "--ok-hero", 4.5],
  ["--ok-on-hero-marker", "--ok-hero-marker", 4.5],
  ["--ok-on-action", "--ok-action", 4.5],
  ["--ok-on-action", "--ok-action-hover", 4.5],
  ["--ok-action-mark", "--ok-action", 3],
  ["--ok-action", "--ok-surface", 3],
  ["--ok-good", "--ok-good-soft", 4.5],
  ["--ok-bad", "--ok-bad-soft", 4.5],
  ["--ok-warn", "--ok-warn-soft", 4.5],
  ["--ok-info", "--ok-info-soft", 4.5],
];

test("the four palettes define the same colours", () => {
  assert.ok(COLOURS.length >= 28, `solo ${COLOURS.length} colours`);
  for (const [name, palette] of Object.entries(PALETTES)) {
    for (const token of COLOURS) assert.ok(isColour(palette[token] ?? ""), `${name}: ${token} = ${palette[token]}`);
  }
  // A whole theme changes the type and the shape; the dark mode only changes colours.
  assert.ok(THEMES.includes("oiksys") && THEMES.includes("company"), THEMES.join());
  for (const theme of THEMES) {
    for (const token of Object.keys(oiksys)) assert.ok(token in light[theme], `${theme} no define ${token}`);
    for (const token of Object.keys(block(`:root[data-ok-theme="${theme}"][data-ok-mode="dark"]`))) assert.ok(COLOURS.includes(token) || token.startsWith("--ok-shadow"), `${theme} dark changes ${token}`);
  }
  // The card shadows are composed in a shadow list with an outline (frame.css): `none` there voids the whole
  // declaration, so «no depth» is a zero transparent shadow in every palette, and on paper.
  for (const [name, palette] of Object.entries(PALETTES)) for (const token of ["--ok-shadow-1", "--ok-shadow-2"]) assert.notEqual(palette[token], "none", `${name}: ${token}`);
  for (const sheet of [css, frameCss]) assert.doesNotMatch(sheet, /--ok-shadow-[12]:\s*none/);
  // pre.js accepts the same themes that tokens.css defines.
  assert.deepEqual(JSON.parse(pre.match(/const THEMES = (\[[^\]]+\]);/)[1]).sort(), [...THEMES].sort());
});

test("the pairs that are painted reach AA in the four palettes", () => {
  const failures = [];
  for (const [name, palette] of Object.entries(PALETTES)) {
    for (const [fg, bg, min] of PAIRS) {
      const ratio = contrast(palette[fg], palette[bg]);
      if (ratio < min) failures.push(`${name}: ${fg} ${palette[fg]} sobre ${bg} ${palette[bg]} = ${ratio.toFixed(2)} (< ${min})`);
    }
  }
  assert.deepEqual(failures, []);
});

test("with no theme or mode one sees oiksys light, and with no theme in dark, oiksys dark", () => {
  assert.match(css, /:root,\n:root\[data-ok-theme="oiksys"\] \{/);
  assert.match(css, /:root:not\(\[data-ok-theme\]\)\[data-ok-mode="dark"\],\n:root\[data-ok-theme="oiksys"\]\[data-ok-mode="dark"\] \{/);
});

test("the fonts it links exist and are of the same origin", async () => {
  const urls = [...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]);
  assert.equal(urls.length, 2);
  for (const url of urls) {
    assert.doesNotMatch(url, /^(?:https?:)?\/\//, url);
    await access(url.startsWith("/") ? join(dir, "../..", url) : join(dir, url));
  }
  assert.doesNotMatch(css, /@import/);
});

// A module that says nothing of its looks paints with the --ox-* of the shell. In the portal the build puts the frame's
// tokens in their place (src/frame-first-paint.css); outside it, in the kit and in the connector, the shell's own values
// are what is seen. So each property that the build maps to a colour of the frame has, in the shell, that same colour.
test("the shell of the modules carries the palette of OikSys, light and dark, value by value", async () => {
  const [shell, mapping] = await Promise.all(["../../_shell/v1/shell.css", "../../../src/frame-first-paint.css"].map((path) => readFile(join(dir, path), "utf8")));
  const properties = (sheet, selector) => {
    const at = sheet.indexOf(selector + " {");
    assert.notEqual(at, -1, selector);
    return Object.fromEntries([...sheet.slice(at, sheet.indexOf("\n}", at)).matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
  };
  const map = properties(mapping, ':root:root:root[data-ok-look="next"] body'), own = properties(shell, "body.ox");
  const value = (from, name, depth = 0) => {
    const next = /^var\((--[a-z0-9-]+)\)$/.exec(from[name] ?? "")?.[1];
    return next && depth < 9 ? value(from, next, depth + 1) : from[name];
  };
  for (const [name, palette, sheet] of [["light", PALETTES["oiksys claro"], own], ["dark", PALETTES["oiksys oscuro"], { ...own, ...properties(shell, ':root[data-theme="dark"] body.ox') }]]) {
    const pairs = Object.entries(map).flatMap(([property, mapped]) => {
      const token = /^var\((--ok-[a-z0-9-]+)\)$/.exec(mapped)?.[1];
      return property.startsWith("--ox-") && token && isColour(palette[token] ?? "") ? [[property, palette[token]]] : [];
    });
    assert.ok(pairs.length > 25, `${name}: ${pairs.length}`);
    assert.deepEqual(pairs.filter(([property, colour]) => value(sheet, property)?.toLowerCase() !== colour.toLowerCase())
      .map(([property, colour]) => `${name} ${property}: ${value(sheet, property)}, the frame's is ${colour}`), []);
  }
});
