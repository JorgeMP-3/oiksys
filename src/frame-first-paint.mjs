// The frame's look at the first paint of a page of a module (oiksys-frame.v1, «The bridge»). The module links the
// shell of the modules (oiksys-shell.v1) and is painted with its properties; the build adds two things to what that
// shell serves, both made from the frame's own files, so there is no second copy to keep equal by hand:
//   - to shell.css, the frame's tokens (tokens.css) and the mapping of the shell's properties to them
//     (frame-first-paint.css), every rule keyed on data-ok-look="next" on <html>;
//   - to pre.js, the frame's own pre.js, so theme and mode are read by the same code, and that attribute.
// The attribute is not there in a team tool whose box does not say the look in the frame's name (oiksys-caja.v1), nor in
// a page that does not link pre.js: they keep the shell's own values.
export const START = "/* oiksys-frame.v1 · first paint */";
const MARKED = ':root[data-ok-look="next"]';

const compact = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n").replace(/\n+/g, "\n").trim();

/** tokens.css with every rule keyed on the look. Fonts are named from /_shell/v1/, where this is served. */
export function markedTokens(tokens) {
  const css = compact(tokens).replace(/(^|[\s,{}]):root(?![\w-])/g, `$1${MARKED}`).replaceAll('url("fonts/', 'url("../../_frame/v1/fonts/');
  for (const selector of selectors(css)) if (!selector.startsWith(MARKED)) throw new Error(`first paint: a rule of tokens.css would match without the look: ${selector}`);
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
  for (const selector of selectors(map)) if (!/^(:root)+\[data-ok-look="next"\]/.test(selector)) throw new Error(`first paint: a rule of the mapping would match without the look: ${selector}`);
  return `\n${START}\n${markedTokens(tokens)}\n${map}\n`;
}

/** What the build appends to the served /_shell/v1/pre.js: `framePre` is the built /_frame/v1/pre.js. */
export function firstPaintPre(framePre) {
  // The themes the box's name may say are the ones the frame's pre.js knows: no second list.
  const themes = JSON.parse(/const THEMES = (\[[^\]]*\]);/.exec(framePre)?.[1] ?? "null");
  if (!Array.isArray(themes) || !themes.length || themes.some((theme) => !/^[a-z]{1,32}$/.test(theme))) throw new Error("first paint: the themes of the frame's pre.js cannot be read");
  return `
// oiksys-frame.v1 · first paint. Theme and mode are set as on a page of the frame (its own pre.js, put here by the
// build) and the module's light or dark follows. In a team tool, which runs in a frame without storage, the box says
// them in the frame's name (oiksys-caja.v1), read only there (a framed document whose storage is closed) and only in
// its exact form. The page of an installed application has more behind it (oiksys-shell.v1).
let boxed = null;
try { localStorage.getItem("ok:theme"); } catch { if (globalThis.parent !== globalThis) boxed = /^ok:frame=next;theme=(${themes.join("|")});mode=(light|dark)(?:;kept=|$)/.exec(String(globalThis.name)); }
if (root.dataset.okFrame === "next" || boxed) {
  root.dataset.okLook = "next";
${framePre}
  if (boxed) globalThis.oiksysTheme.set({ theme: boxed[1], mode: boxed[2] });
  // The bridge found search on the last time (it keeps "ok:search"): shell.css keeps the place of its bar.
  try { if (localStorage.getItem("ok:search") === "1") root.dataset.okSearchBar = "1"; } catch {}
  const follow = () => { root.dataset.theme = root.dataset.okMode; };
  follow();
  document.addEventListener("oiksys:theme", follow);
}
`;
}
