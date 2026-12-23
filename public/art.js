// Illustrations of Aplicaciones, set in motion with GSAP (public/vendor/gsap).
// Each app has its module, public/art/<id>.js, which exports: intro(svg, gsap) → a timeline that ends in the drawing as
// it is (the same one seen with no JavaScript): only from/fromTo towards the state of the SVG; idle(svg, gsap) →
// optional: a loop while the pointer is over it; on leaving, it returns to the start.
// The entrance is told when the illustration is seen and again when passing over the card. It is only loaded if reduced
// motion was not asked for.
const load = (src) => new Promise((ok, ko) => {
  const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: ko });
  document.head.append(s);
});
// Paths of the portal with the base of the build (root or /nexo/), as in nexo-ui.js.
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
  // Everything is already in its starting position: it can be painted.
  delete document.documentElement.dataset.intro;
}
