// Animación de la ilustración de Analysis (src/art/analysis.mjs). Las cifras se cuentan desde cero,
// septiembre aparece de fondo, la curva de octubre se dibuja con su relleno detrás, el último día se
// marca y llega la ficha del mejor anuncio con su mejora. Solo from/fromTo hacia el dibujo quieto;
// los números se escriben con su formato en cada paso y acaban en el texto del dibujo.
const es = (v, d = 0) => v.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const values = qa(".an-value"), reveal = q(".an-reveal"), mid = { transformOrigin: "50% 50%" };
  // Cada cifra con su formato: 48.210, 4,1 % y 126.
  const counts = [[48210, (v) => es(Math.round(v))], [4.1, (v) => `${es(v, 1)} %`], [126, (v) => es(Math.round(v))]];
  const count = (el, to, fmt, at, duration = 1.1) =>
    tl.fromTo(el, { textContent: 0 }, { textContent: to, duration, ease: "power2.out", modifiers: { textContent: (v) => fmt(Number(v)) } }, at);

  const tl = gsap.timeline({ defaults: { ease: "power3.out" } })
    .fromTo(qa(".an-delta"), { opacity: 0, y: 3 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.12 }, 0.9)
    .fromTo(q(".an-before"), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.15)
    // La curva se dibuja y el relleno la sigue (el recorte crece al mismo ritmo).
    .fromTo(q(".an-line"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 1.15, ease: "power2.inOut" }, 0.3)
    .fromTo(reveal, { attr: { width: 0 } }, { attr: { width: reveal.getAttribute("width") }, duration: 1.15, ease: "power2.inOut" }, 0.3)
    // El último día: el punto salta y baja su línea guía.
    .fromTo(q(".an-dot"), { scale: 0, ...mid }, { scale: 1, duration: 0.4, ease: "back.out(2.2)" }, 1.38)
    .fromTo(q(".an-guide"), { scaleY: 0, transformOrigin: "50% 0%" }, { scaleY: 1, duration: 0.4 }, 1.42)
    // La ficha del mejor anuncio entra por la derecha; su línea se dibuja y su mejora se cuenta.
    .fromTo(q(".an-card"), { x: 22, opacity: 0 }, { x: 0, opacity: 1, duration: 0.6 }, 1.4)
    .fromTo(q(".an-spark"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.7, ease: "power2.inOut" }, 1.6)
    .fromTo(q(".an-spark-end"), { scale: 0, ...mid }, { scale: 1, duration: 0.3, ease: "back.out(2.4)" }, 2.0);
  values.forEach((el, i) => count(el, counts[i][0], counts[i][1], i * 0.12));
  count(q(".an-gain"), 38, (v) => `+${Math.round(v)} %`, 1.55, 0.8);
  // Ida y vuelta para que el punto de partida ya salga con su formato («0,0 %», no «0»).
  return tl.progress(1).progress(0);
}

// Con el puntero encima: el último día late y la ficha flota un poco.
export function idle(svg, gsap) {
  const halo = svg.querySelector(".an-halo");
  const tl = gsap.timeline({ repeat: -1 });
  tl.fromTo(halo, { scale: 1, transformOrigin: "50% 50%" }, { scale: 2.6, duration: 1.4, ease: "power2.out" }, 0)
    .fromTo(halo, { opacity: 0 }, { opacity: 0.8, duration: 0.15 }, 0)
    .fromTo(halo, { opacity: 0.8 }, { opacity: 0, duration: 1.25, ease: "power1.in", immediateRender: false }, 0.15)
    .fromTo(svg.querySelector(".an-float"), { y: 0 }, { y: -3, duration: 0.7, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0);
  return tl;
}
