// Animación de la ilustración de Incidencias (src/art/issues.mjs): se escribe la petición, se envía,
// vuela del formulario a «Mis incidencias», pasa de «Enviada» a «En curso» y llega la respuesta.
// Acaba en el dibujo quieto: solo from/fromTo hacia el estado del SVG.

// La nueva sale de encima del campo del título (117, 131) y acaba en su fila (337, 113), a escala.
const FROM = { x: -220, y: 18, scale: 0.69 };
// Las anteriores empiezan arriba, donde aún no está la nueva, y bajan para dejarle sitio.
const ROOM = -88;

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => svg.querySelectorAll(s);
  const fresh = q(".i-new"), thread = q(".i-thread");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    .from(q(".i-form"), { opacity: 0, y: 12, duration: 0.6 }, 0)
    .from(q(".i-list"), { opacity: 0, y: 12, duration: 0.6 }, 0.08)
    .fromTo(qa(".i-old"), { y: ROOM }, { y: 0, duration: 0.5, ease: "power3.inOut" }, 1.05)
    // Se escribe el título, letra a letra, y luego la descripción.
    .fromTo(q(".i-typing"), { attr: { width: 0 } }, { attr: { width: 138 }, duration: 0.5, ease: "steps(17)" }, 0.25)
    .from(qa(".i-desc rect"), { scaleX: 0, transformOrigin: "0% 50%", duration: 0.35, stagger: 0.08 }, 0.5)
    .from(q(".i-cursor"), { opacity: 0, x: -40, y: -46, duration: 0.5, ease: "power2.out" }, 0.5)
    .fromTo(q(".i-send"), { scale: 0.92, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.3, ease: "back.out(2)", immediateRender: false }, 0.98)
    // La petición vuela a la lista en arco: sube, cruza y se posa en su fila.
    .fromTo(fresh, { opacity: 0 }, { opacity: 1, duration: 0.2, ease: "none" }, 1.0)
    .fromTo(fresh, { x: FROM.x }, { x: 0, duration: 0.7, ease: "power2.inOut" }, 1.0)
    .fromTo(fresh, { scale: FROM.scale, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.7, ease: "power2.inOut" }, 1.0)
    .fromTo(fresh, { y: FROM.y }, { y: -24, duration: 0.35, ease: "power2.out" }, 1.0)
    .fromTo(fresh, { y: -24 }, { y: 0, duration: 0.35, ease: "power2.in", immediateRender: false }, 1.35)
    // Enviada → En curso.
    .fromTo(q(".i-pill.is-sent"), { opacity: 1 }, { opacity: 0, duration: 0.2, ease: "power1.out" }, 1.86)
    .from(q(".i-pill.is-doing"), { opacity: 0, scale: 0.8, transformOrigin: "100% 50%", duration: 0.35, ease: "back.out(1.6)" }, 1.88)
    .from(q(".i-st-doing"), { opacity: 0, scale: 0.6, transformOrigin: "50% 50%", duration: 0.3, ease: "back.out(1.6)" }, 1.88)
    // Y la respuesta, en hilo.
    .fromTo(thread, { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.3, ease: "power2.inOut" }, 1.92)
    .from(q(".i-reply"), { opacity: 0, x: -8, duration: 0.4 }, 2.0);
}

// Con el puntero encima, el punto de «En curso» late: alguien está con ello.
export function idle(svg, gsap) {
  const ring = svg.querySelector(".i-pulse");
  return gsap.timeline({ repeat: -1, repeatDelay: 0.5 })
    .fromTo(ring, { opacity: 0, scale: 1, transformOrigin: "50% 50%" }, { opacity: 0.8, duration: 0.12, ease: "none" })
    .to(ring, { opacity: 0, scale: 2.6, duration: 1.1, ease: "power2.out" });
}
