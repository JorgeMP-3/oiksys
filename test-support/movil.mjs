// The shell on the phone (#442): what goes out on the right and which tabs wrap. It is passed to page.evaluate().
// «fuera»: elements that end beyond the width of the window with no container of their own that scrolls or cuts them.
// html and body do not count: the overflow-x: clip of styles.css would hide the overflow instead of avoiding it.
// «partidas»: tabs (.ox-tabs or role=tablist) whose elements take more than one line.
export function medirDesborde() {
  const W = innerWidth;
  const propio = (el) => { for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(p).overflowX)) return true; return false; };
  const nombre = (el) => el.tagName.toLowerCase() + (el.id ? `#${el.id}` : "") + [...el.classList].slice(0, 3).map((c) => `.${c}`).join("");
  const fuera = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
    if (!r.width || r.right <= W + 1 || cs.position === "fixed" || cs.visibility === "hidden" || propio(el)) continue;
    if (fuera.some((f) => f.el.contains(el))) continue;
    fuera.push({ el, txt: `${nombre(el)} ${Math.round(r.right)}` });
  }
  const enFlujo = (c) => c.offsetParent && !/absolute|fixed/.test(getComputedStyle(c).position);
  const pestanas = [...document.querySelectorAll(".ox-tabs, [role=tablist]")].filter((t) => t.offsetParent)
    .map((t) => ({ t: nombre(t), lineas: new Set([...t.children].filter(enFlujo).map((c) => c.offsetTop)).size }));
  return {
    scrollW: document.documentElement.scrollWidth, alto: document.documentElement.scrollHeight, titulo: document.title,
    fuera: fuera.slice(0, 6).map((f) => f.txt), partidas: pestanas.filter((p) => p.lineas > 1).map((p) => `${p.t}×${p.lineas}`),
  };
}
