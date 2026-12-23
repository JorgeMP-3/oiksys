// Animación de la ilustración de ClickUp (archivo) (src/art/clickup.mjs): el asistente escribe la
// búsqueda, la carpeta de ese año sale del cajón y su campaña se abre, solo para leer.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const pop = { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.6)" };
  // La búsqueda se teclea sobre un valor de usar y tirar; al acabar, el texto vuelve a ser el del
  // dibujo y el cursor, a su sitio.
  const query = q(".cu-query"), caret = q(".cu-caret"), full = query.textContent, typed = { n: 0 };
  const width = query.getComputedTextLength();
  const type = () => {
    query.textContent = full.slice(0, Math.max(0, Math.round(typed.n)));
    if (width) gsap.set(caret, { x: query.getComputedTextLength() - width });
  };
  type();
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    // El cajón del archivo y la caja de búsqueda.
    .fromTo(q(".cu-drawer"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
    .fromTo(q(".cu-ask"), { opacity: 0, y: -6 }, { opacity: 1, y: 0, duration: 0.4 }, 0.05)
    .fromTo(typed, { n: -1.5 }, { n: full.length, duration: 1.05, ease: "none", onUpdate: type, onComplete: () => { query.textContent = full; gsap.set(caret, { x: 0 }); } }, 0)
    // La búsqueda apunta a su carpeta, que se enciende y sube.
    .fromTo(q(".cu-hint"), { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0.85)
    .fromTo(q(".cu-folder.is-picked"), { y: 18 }, { y: 0, duration: 0.55, ease: "power3.inOut" }, 0.95)
    .fromTo([q(".cu-lit"), q(".cu-glow")], { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out" }, 1.1)
    // De la carpeta a su ficha: el cable y la campaña que se abre.
    .fromTo(qa(".cu-port")[0], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1.3)
    .fromTo(q(".cu-wire"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.3, ease: "power2.in" }, 1.32)
    .fromTo(qa(".cu-port")[1], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1.55)
    .fromTo(q(".cu-card"), { opacity: 0, x: -14, scale: 0.94, transformOrigin: "0% 52%" }, { opacity: 1, x: 0, scale: 1, duration: 0.55 }, 1.52)
    // Solo lectura, y lo que guarda: tareas y archivos.
    .fromTo(q(".cu-lock"), { opacity: 0, scale: 0.8, transformOrigin: "0% 50%" }, pop, 1.78)
    .fromTo(qa(".cu-task"), { opacity: 0, x: -6 }, { opacity: 1, x: 0, duration: 0.35, stagger: 0.06 }, 1.85)
    .fromTo(qa(".cu-files > *"), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.35, stagger: 0.05 }, 1.9);
}

// Con el puntero encima: el cursor parpadea y el ojo de «solo lectura» pestañea.
export function idle(svg, gsap) {
  return gsap.timeline({ repeat: -1 })
    .fromTo(svg.querySelector(".cu-caret"), { opacity: 1 }, { opacity: 0, duration: 0.5, ease: "steps(1)", yoyo: true, repeat: 3 })
    .fromTo(svg.querySelector(".cu-eye"), { scaleY: 1, transformOrigin: "50% 50%" }, { scaleY: 0.1, duration: 0.09, yoyo: true, repeat: 1, ease: "power1.in" }, 1.1);
}
