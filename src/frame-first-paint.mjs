// The frame's look at the first paint of a page that links the v1 shell (oiksys-frame.v1, «The bridge»).
// A person who uses the new frame carries its mark in the browser; the v1 pre.js says so on <html>
// (data-ok-frame="next": the new rail is coming, shell.css keeps its place) before anything is painted. The look is
// a second attribute, data-ok-look="next", set by what the build appends to that pre.js: with the mark, and also
// inside a team tool's box, where there is no storage and the box says the look in the frame's name
// (oiksys-caja.v1). The build adds two things to what the v1 shell serves, both made from the frame's own files, so
// there is no second copy to keep equal by hand:
//   - to shell.css, the frame's tokens (tokens.css, every rule keyed on data-ok-look) and the mapping of the v1
//     properties to them (frame-first-paint.css);
//   - to pre.js, the frame's own pre.js, run only with the look, so theme and mode are read by the same code.
// Without the look nothing here matches or runs: the page is the v1 page.
export const START = "/* oiksys-frame.v1 · first paint */";
const MARKED = ':root[data-ok-look="next"]';

const compact = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n").replace(/\n+/g, "\n").trim();

/** tokens.css with every rule keyed on the mark. Fonts are named from /_shell/v1/, where this is served. */
export function markedTokens(tokens) {
  const css = compact(tokens).replace(/(^|[\s,{}]):root(?![\w-])/g, `$1${MARKED}`).replaceAll('url("fonts/', 'url("../../_frame/v1/fonts/');
  for (const selector of selectors(css)) if (!selector.startsWith(MARKED)) throw new Error(`first paint: a rule of tokens.css would match without the mark: ${selector}`);
  return css;
}

/** Every selector of a sheet, at any depth (a list inside :where() or :not() is one selector); @font-face and the conditions of @media are not selectors. */
export function selectors(css) {
  return [...compact(css).matchAll(/(?:^|[{}])\s*([^{}@]+?)\s*\{/g)].flatMap((m) => {
    const parts = [""];
    let depth = 0;
    for (const char of m[1]) {
      if (char === "(") depth++;
      if (char === ")") depth--;
      if (char === "," && depth === 0) parts.push(""); else parts[parts.length - 1] += char;
    }
    return parts.map((part) => part.trim());
  });
}

/** What the build appends to the served /_shell/v1/shell.css. */
export function firstPaintCss(tokens, mapping) {
  const map = compact(mapping);
  for (const selector of selectors(map)) if (!/^(:root)+\[data-ok-look="next"\]/.test(selector)) throw new Error(`first paint: a rule of the mapping would match without the mark: ${selector}`);
  return `\n${START}\n${markedTokens(tokens)}\n${map}\n`;
}

/** What the build appends to the served /_shell/v1/pre.js: `framePre` is the built /_frame/v1/pre.js. */
export function firstPaintPre(framePre) {
  // The themes the box's name may say are the ones the frame's pre.js knows: no second list.
  const themes = JSON.parse(/const THEMES = (\[[^\]]*\]);/.exec(framePre)?.[1] ?? "null");
  if (!Array.isArray(themes) || !themes.length || themes.some((theme) => !/^[a-z]{1,32}$/.test(theme))) throw new Error("first paint: the themes of the frame's pre.js cannot be read");
  return `
// oiksys-frame.v1 · first paint. With the mark, theme and mode are set as on a page of the frame (its own pre.js,
// put here by the build) and the module's light or dark follows. If the v1 rail is what the page gets after all
// (shell.js removes data-ok-frame), everything written here is taken back before that rail is painted.
// A team tool runs in a frame without storage, so it has no mark: the box says the look in the frame's name
// (oiksys-caja.v1), read only there (a framed document whose storage is closed) and only in its exact form.
let boxed = null;
try { localStorage.getItem("ok:frame"); } catch { if (globalThis.parent !== globalThis) boxed = /^ok:frame=next;theme=(${themes.join("|")});mode=(light|dark)$/.exec(String(globalThis.name)); }
if (root.dataset.okFrame === "next" || boxed) {
  const KEYS = ["okLook", "okThemeDefault", "okTheme", "okMode", "theme", "okSearchBar"], was = KEYS.map((key) => [key, root.dataset[key]]);
  root.dataset.okLook = "next";
${framePre}
  if (boxed) globalThis.oiksysTheme.set({ theme: boxed[1], mode: boxed[2] });
  // The bridge found search on the last time (it keeps "ok:search"): shell.css keeps the place of its bar.
  try { if (localStorage.getItem("ok:search") === "1") root.dataset.okSearchBar = "1"; } catch {}
  const frameTheme = globalThis.oiksysTheme, follow = () => { root.dataset.theme = root.dataset.okMode; };
  follow();
  document.addEventListener("oiksys:theme", follow);
  // In a box no rail ever comes and the v1 shell's script cannot paint its own: the look stays.
  if (!boxed) new MutationObserver((records, observer) => {
    if (root.dataset.okFrame === "next") return;
    observer.disconnect();
    document.removeEventListener("oiksys:theme", follow);
    if (globalThis.oiksysTheme === frameTheme) frameTheme.release();
    for (const [key, value] of was) value === undefined ? delete root.dataset[key] : (root.dataset[key] = value);
  }).observe(root, { attributes: true, attributeFilter: ["data-ok-frame"] });
}
`;
}
