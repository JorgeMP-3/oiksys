// Animación de la ilustración de Correo para agentes (src/art/correo.mjs): pones tus reglas (leer
// sí; enviar sigue apagado), el agente escribe la respuesta y, como no puede enviar, la deja en
// Borradores.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const pop = { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.6)" };
  const read = q(".co-toggle.is-read"), send = q(".co-toggle.is-send");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    // El buzón y su bandeja, con el correo al que se va a contestar.
    .fromTo(q(".co-mail"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
    .fromTo(qa(".co-row"), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05 }, 0.1)
    .fromTo(q(".co-picked"), { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0.3)
    // Tus reglas: enciendes «Leer»; «Enviar» se queda apagado, como empieza siempre.
    .fromTo(q(".co-rules"), { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.45 }, 0.25)
    .fromTo(read.querySelector(".co-knob"), { x: -11 }, { x: 0, duration: 0.35, ease: "power2.inOut" }, 0.6)
    .fromTo(read.querySelector(".co-track-on"), { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "power2.inOut" }, 0.6)
    // El agente escribe la respuesta, línea a línea, y la firma.
    .fromTo(q(".co-draft"), { opacity: 0, y: 16, scale: 0.98, transformOrigin: "50% 100%" }, { opacity: 1, y: 0, scale: 1, duration: 0.5 }, 0.8)
    .fromTo(qa(".co-lines rect"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.3, ease: "power1.inOut", stagger: 0.2 }, 1.08)
    .fromTo(q(".co-sign"), { opacity: 0, x: -4 }, { opacity: 1, x: 0, duration: 0.35 }, 1.62)
    // Enviar no se puede (la regla y el candado lo acusan): se guarda en Borradores.
    .fromTo([q(".co-lock"), send.querySelector(".co-knob")], { x: 2.5 }, { x: 0, duration: 0.5, ease: "elastic.out(1, 0.3)", immediateRender: false }, 1.7)
    .fromTo(q(".co-saved"), { opacity: 0, scale: 0.85, transformOrigin: "50% 50%" }, pop, 1.78)
    .fromTo([q(".co-drafts-on"), q(".co-glow")], { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out" }, 1.85)
    .fromTo(q(".co-count"), { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" }, pop, 1.92);
}

// Con el puntero encima: el destello del agente gira un cuarto de vuelta (vuelve a su forma) y la
// luz respira.
export function idle(svg, gsap) {
  return gsap.timeline({ repeat: -1, repeatDelay: 0.8 })
    .fromTo(svg.querySelector(".co-draft .a-spark"), { rotation: 0, transformOrigin: "50% 50%" }, { rotation: 90, duration: 1.4, ease: "power2.inOut" })
    .fromTo(svg.querySelector(".co-glow"), { opacity: 1 }, { opacity: 0.55, duration: 0.7, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0);
}
