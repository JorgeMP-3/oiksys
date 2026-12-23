// El shell en el móvil (#442): qué se sale por la derecha y qué pestañas se parten. Se pasa a page.evaluate().
// «fuera»: elementos que acaban más allá del ancho de la ventana sin un contenedor propio que los desplace o los
// recorte. html y body no cuentan: el overflow-x: clip de styles.css escondería el desborde en vez de evitarlo.
// «partidas»: pestañas (.ox-tabs o role=tablist) cuyos elementos ocupan más de una línea.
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
