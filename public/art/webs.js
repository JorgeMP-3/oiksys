// Animación de la ilustración de Webs (src/art/webs.mjs): se abre la vista previa con la versión
// anterior, el deslizador barre hacia la izquierda y descubre la propuesta, vuelve al centro y la
// propuesta queda aprobada en el historial. Acaba en el dibujo quieto: solo from/fromTo.

// Ancho del recorte de la v2 (la línea de comparar está en 28 + ancho): casi toda la página (el
// tirador, aún a la vista junto al historial), casi nada y el centro del dibujo. El deslizador se
// mueve lo mismo, medido desde su sitio.
const FULL = 262, NARROW = 56, REST = 142;

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => svg.querySelectorAll(s);
  const split = q(".w-split"), slider = q(".w-slider");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    .from(q(".w-browser"), { opacity: 0, y: 12, duration: 0.6 }, 0)
    .from(q(".w-versions"), { opacity: 0, x: 16, duration: 0.6 }, 0.3)
    .fromTo(q(".w-track"), { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut" }, 0.45)
    .from(qa(".w-ver"), { opacity: 0, x: -6, duration: 0.4, stagger: 0.08 }, 0.5)
    // El deslizador aparece a la derecha (casi solo se ve la v2) y el puntero lo coge.
    .from(slider, { opacity: 0, duration: 0.3, ease: "power1.out" }, 0.55)
    .from(q(".w-cursor"), { opacity: 0, x: 26, y: 30, duration: 0.45, ease: "power2.out" }, 0.55)
    // Barre hasta casi el borde izquierdo (se ve la v3) y vuelve al centro.
    .fromTo(split, { attr: { width: FULL } }, { attr: { width: NARROW }, duration: 0.6, ease: "power2.inOut" }, 0.95)
    .fromTo(slider, { x: FULL - REST }, { x: NARROW - REST, duration: 0.6, ease: "power2.inOut" }, 0.95)
    .fromTo(split, { attr: { width: NARROW } }, { attr: { width: REST }, duration: 0.5, immediateRender: false }, 1.55)
    .fromTo(slider, { x: NARROW - REST }, { x: 0, duration: 0.5, immediateRender: false }, 1.55)
    .from(qa(".w-labels .a-chip"), { opacity: 0, y: 4, duration: 0.3, stagger: 0.05 }, 1.95)
    // Decisión: la v3 queda aprobada.
    .from(q(".w-chosen"), { opacity: 0, duration: 0.3, ease: "power1.out" }, 1.8)
    .from(q(".w-ok"), { opacity: 0, scale: 0.3, transformOrigin: "50% 50%", duration: 0.4, ease: "back.out(1.8)" }, 1.88)
    .from(q(".w-verdict"), { opacity: 0, x: -4, duration: 0.3 }, 1.92);
}

// Con el puntero encima, el deslizador va y viene un poco: se sigue comparando.
export function idle(svg, gsap) {
  const split = svg.querySelector(".w-split"), slider = svg.querySelector(".w-slider");
  const p = { d: 0 }, set = () => { split.setAttribute("width", REST + p.d); gsap.set(slider, { x: p.d }); };
  return gsap.timeline({ repeat: -1, defaults: { ease: "sine.inOut", onUpdate: set } })
    .to(p, { d: 28, duration: 1.3 })
    .to(p, { d: -28, duration: 2.4 })
    .to(p, { d: 0, duration: 1.3 });
}
