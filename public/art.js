// Ilustraciones de Aplicaciones, en marcha con GSAP (public/vendor/gsap). Cada app tiene su módulo,
// public/art/<id>.js, que exporta:
//   intro(svg, gsap) → línea de tiempo que termina en el dibujo tal cual (el mismo que se ve sin
//                      JavaScript): solo from/fromTo hacia el estado del SVG.
//   idle(svg, gsap)  → opcional: bucle mientras el puntero está encima; al salir, vuelve al inicio.
// La entrada se cuenta cuando la ilustración se ve y otra vez al pasar por encima de la ficha.
// Solo se carga si no se ha pedido reducir el movimiento.
const load = (src) => new Promise((ok, ko) => {
  const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: ko });
  document.head.append(s);
});
// Rutas del portal con la base del build (raíz o /nexo/), como en nexo-ui.js.
const base = new URL("./", import.meta.url);
const local = (path) => new URL(path.replace(/^\//, ""), base).href;

export async function start(root = document) {
  if (!window.gsap) await load(local("/vendor/gsap/gsap-3.15.0.min.js"));
  const gsap = window.gsap;
  const boxes = [...root.querySelectorAll("[data-art]")];
  const loaded = await Promise.all(boxes.map((box) => import(local(box.dataset.artSrc)).then((mod) => ({ box, mod }), () => null)));
  for (const item of loaded.filter(Boolean)) {
    const { box, mod } = item, svg = box.querySelector("svg"), card = box.closest("article") ?? box;
    let intro;
    try { intro = mod.intro?.(svg, gsap)?.pause(0); } catch { continue; }
    if (!intro) continue;
    let idle = null, seen = false;
    const replay = () => { if (seen && !intro.isActive()) intro.restart(); };
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !seen) { seen = true; intro.play(0); }
    }, { threshold: 0.5 });
    io.observe(box);
    card.addEventListener("pointerenter", replay);
    card.addEventListener("focusin", (e) => { if (e.target.matches("a, button, summary")) replay(); });
    if (mod.idle) {
      box.addEventListener("pointerenter", () => { if (intro.isActive()) return; idle ??= mod.idle(svg, gsap); idle.play(); });
      box.addEventListener("pointerleave", () => idle?.tweenTo(0, { duration: 0.4, ease: "power2.out" }));
    }
  }
  // Ya está todo en su posición de partida: se puede pintar.
  delete document.documentElement.dataset.intro;
}
