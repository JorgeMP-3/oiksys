// Animación de la ilustración de Grapheus (src/art/grapheus.mjs). La maestra se selecciona (el borde
// se dibuja y salen los tiradores), llega su aprobación y, desde ella, los formatos se abren en
// abanico hasta su sitio en el lienzo. Solo from/fromTo hacia el dibujo quieto.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const sel = q(".gr-sel"), formats = qa(".gr-format");
  // Centro de la maestra: de ahí sale cada formato, pequeño, hacia su sitio.
  const m = sel.getBBox(), mx = m.x + m.width / 2, my = m.y + m.height / 2;
  const from = formats.map((f) => { const b = f.getBBox(); return { x: mx - (b.x + b.width / 2), y: my - (b.y + b.height / 2) }; });

  // El origen de giros y escalas va ya en el punto de partida: si llegara después, GSAP
  // compensaría el salto desplazando la pieza.
  const mid = { transformOrigin: "50% 50%" };

  const tl = gsap.timeline({ defaults: { ease: "power3.out" } })
    .fromTo(sel, { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.55, ease: "power2.inOut" }, 0)
    .fromTo(qa(".gr-handle"), { scale: 0, opacity: 0, ...mid }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(2)", stagger: 0.05 }, 0.3)
    .fromTo(q(".gr-approved"), { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45 }, 0.5)
    .fromTo(q(".gr-ok"), { scale: 0, ...mid }, { scale: 1, duration: 0.4, ease: "back.out(2.4)" }, 0.66)
    .fromTo(q(".gr-spark"), { scale: 0, rotation: -90, opacity: 0, ...mid }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: "back.out(1.6)" }, 0.8)
    // El abanico: cada formato nace pequeño sobre la maestra y se coloca, uno tras otro.
    .fromTo(formats, { x: (i) => from[i].x, y: (i) => from[i].y, scale: 0.3, opacity: 0, ...mid },
      { x: 0, y: 0, scale: 1, opacity: 1, duration: 0.75, stagger: 0.1 }, 0.95)
    .fromTo(qa(".gr-format .gr-label"), { opacity: 0 }, { opacity: 1, duration: 0.3, stagger: 0.1 }, 1.45);
  return tl;
}

// Con el puntero encima: el destello gira despacio y los formatos respiran en ola.
export function idle(svg, gsap) {
  const tl = gsap.timeline({ repeat: -1 });
  tl.fromTo(svg.querySelector(".gr-spark .a-spark"), { rotation: 0, scale: 1, transformOrigin: "50% 50%" }, { rotation: 90, scale: 1.15, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0)
    .fromTo(svg.querySelectorAll(".gr-lift"), { y: 0 }, { y: -3, duration: 0.6, ease: "sine.inOut", yoyo: true, repeat: 1, stagger: 0.15 }, 0);
  return tl;
}
