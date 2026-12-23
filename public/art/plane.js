// Animación de la ilustración de Plane (src/art/plane.mjs). El puntero coge «Piezas Tiguan» en
// «En curso», la levanta y la lleva a «Hecho»; las columnas le hacen sitio, se suelta, llega el
// visto bueno y cambian los contadores y el progreso. Solo from/fromTo hacia el dibujo quieto: si
// una propiedad se anima dos veces, la segunda no se pinta al crearse (immediateRender: false).
const DX = -138;   // de «En curso» a «Hecho»
const STEP = 56;   // de un hueco de tarjeta al siguiente

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const cur = q(".pl-cursor"), drag = q(".pl-drag"), tilt = q(".pl-tilt"), lift = q(".pl-lift");
  const [pctWas, doingWas, doneWas] = qa(".pl-was"), [pctNow, doingNow, doneNow] = qa(".pl-now");
  const later = { immediateRender: false };

  const tl = gsap.timeline({ defaults: { ease: "power2.out" } })
    // El puntero llega a la tarea y la coge: se marca, se levanta y se inclina un poco.
    .fromTo(cur, { x: DX + 70, y: 96, opacity: 0 }, { x: DX, y: 0, opacity: 1, duration: 0.6, ease: "power2.inOut" }, 0)
    .fromTo(cur, { scale: 1, transformOrigin: "0% 0%" }, { scale: 0.88, duration: 0.12 }, 0.58)
    .fromTo(q(".pl-sel"), { opacity: 0 }, { opacity: 1, duration: 0.2 }, 0.6)
    .fromTo(tilt, { rotation: 0, scale: 1, transformOrigin: "50% 50%" }, { rotation: 3, scale: 1.04, duration: 0.25 }, 0.62)
    .fromTo(lift, { opacity: 0 }, { opacity: 0.18, duration: 0.25 }, 0.62)
    // El arrastre, con un arco suave; «Hecho» se ilumina y le hace sitio, «En curso» cierra el hueco.
    .fromTo(drag, { x: DX }, { x: 0, duration: 0.8, ease: "power2.inOut" }, 0.72)
    .fromTo(cur, { x: DX }, { x: 0, duration: 0.8, ease: "power2.inOut", ...later }, 0.72)
    .fromTo(drag, { y: 0 }, { y: -8, duration: 0.4, ease: "sine.out" }, 0.72)
    .fromTo(cur, { y: 0 }, { y: -8, duration: 0.4, ease: "sine.out", ...later }, 0.72)
    .fromTo([drag, cur], { y: -8 }, { y: 0, duration: 0.4, ease: "sine.in", ...later }, 1.12)
    .fromTo(q(".pl-drop"), { opacity: 0 }, { opacity: 1, duration: 0.3 }, 0.95)
    .fromTo(q(".pl-doing"), { y: STEP }, { y: 0, duration: 0.45, ease: "power3.out" }, 0.92)
    .fromTo(q(".pl-done"), { y: -STEP }, { y: 0, duration: 0.45, ease: "power3.out" }, 1.0)
    .fromTo(q(".pl-slot"), { opacity: 0 }, { opacity: 1, duration: 0.2 }, 1.05)
    // Se suelta: vuelve a su sitio, se apaga la ayuda del arrastre y llega el visto bueno.
    .fromTo(tilt, { rotation: 3, scale: 1.04 }, { rotation: 0, scale: 1, duration: 0.3, ...later }, 1.52)
    .fromTo(lift, { opacity: 0.18 }, { opacity: 0, duration: 0.3, ...later }, 1.52)
    .fromTo(cur, { scale: 0.88 }, { scale: 1, duration: 0.2, ...later }, 1.52)
    .fromTo(q(".pl-slot"), { opacity: 1 }, { opacity: 0, duration: 0.15, ...later }, 1.5)
    .fromTo(q(".pl-drop"), { opacity: 1 }, { opacity: 0, duration: 0.45, ...later }, 1.55)
    .fromTo(q(".pl-ok"), { scale: 0, opacity: 0, transformOrigin: "50% 50%" }, { scale: 1, opacity: 1, duration: 0.45, ease: "back.out(2.2)" }, 1.62)
    .fromTo(q(".pl-ring"), { strokeDasharray: "42 100" }, { strokeDasharray: "50 100", duration: 0.6 }, 1.66);
  // Un número que cambia: el de antes se va y el nuevo sube a su sitio.
  const roll = (was, now, at) => tl
    .fromTo(was, { opacity: 1 }, { opacity: 0, duration: 0.2 }, at)
    .fromTo(now, { opacity: 0, y: 5 }, { opacity: 1, y: 0, duration: 0.35 }, at + 0.06);
  roll(doingWas, doingNow, 0.95);
  roll(doneWas, doneNow, 1.6);
  roll(pctWas, pctNow, 1.68);
  return tl;
}

// Con el puntero encima: el visto bueno late con un halo y el puntero respira sobre la tarjeta.
export function idle(svg, gsap) {
  const tl = gsap.timeline({ repeat: -1 });
  const halo = svg.querySelector(".pl-halo");
  // El halo parte apagado (como en el dibujo), se enciende y se abre mientras se apaga.
  tl.fromTo(halo, { scale: 1, transformOrigin: "50% 50%" }, { scale: 2.1, duration: 1.4, ease: "power2.out" }, 0)
    .fromTo(halo, { opacity: 0 }, { opacity: 0.7, duration: 0.15 }, 0)
    .fromTo(halo, { opacity: 0.7 }, { opacity: 0, duration: 1.25, ease: "power1.in", immediateRender: false }, 0.15)
    .fromTo(svg.querySelector(".pl-hover"), { x: 0, y: 0 }, { x: 3, y: 2, duration: 0.7, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0);
  return tl;
}
