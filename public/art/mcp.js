// Animación de la ilustración de MCP de Plane (src/art/mcp.mjs): pides la pieza, el asistente
// llama a Plane, la llamada cruza el conector y la pieza aparece arriba en el tablero.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const pop = { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.6)" };
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    // Las dos ventanas.
    .fromTo([q(".mcp-chat"), q(".mcp-input")], { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
    .fromTo([q(".mcp-plane"), ...qa(".mcp-old")], { opacity: 0, x: 10 }, { opacity: 1, x: 0, duration: 0.5 }, 0.08)
    // Tu mensaje sale de la caja de escribir.
    .fromTo(q(".mcp-ask"), { opacity: 0, y: 22, scale: 0.96, transformOrigin: "100% 100%" }, { opacity: 1, y: 0, scale: 1, duration: 0.45 }, 0.3)
    // El asistente responde con la llamada a Plane.
    .fromTo(q(".mcp-bot"), { scale: 0, rotation: -90, transformOrigin: "50% 50%" }, { ...pop, rotation: 0 }, 0.7)
    .fromTo(q(".mcp-tool"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4 }, 0.75)
    // La llamada cruza el conector: el cable se dibuja y el MCP se enciende.
    .fromTo(qa(".mcp-port")[0], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1)
    .fromTo(q(".mcp-wire"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, 1.02)
    .fromTo(q(".mcp-node"), { scale: 0.6, opacity: 0, transformOrigin: "50% 50%" }, pop, 1.18)
    .fromTo([q(".mcp-label"), q(".mcp-glow")], { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, 1.25)
    // En Plane, las tarjetas bajan y la pieza nueva entra arriba.
    .fromTo(qa(".mcp-old"), { y: -46 }, { y: 0, duration: 0.4, ease: "power3.inOut" }, 1.25)
    .fromTo(qa(".mcp-port")[1], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1.5)
    .fromTo(q(".mcp-new"), { opacity: 0, x: -8, scale: 0.97, transformOrigin: "0% 50%" }, { opacity: 1, x: 0, scale: 1, duration: 0.4 }, 1.52)
    // Hecho: los dos vistos buenos y la respuesta.
    .fromTo([q(".mcp-new-ok"), q(".mcp-tool-ok")], { scale: 0, opacity: 0, transformOrigin: "50% 50%" }, { ...pop, stagger: 0.08 }, 1.78)
    // (Se animan las envolturas: las líneas llevan su propia opacidad tenue.)
    .fromTo(q(".mcp-reply").children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05 }, 1.85);
}

// Con el puntero encima: una luz corre por el cable y el conector la acusa.
export function idle(svg, gsap) {
  const node = svg.querySelector(".mcp-node");
  return gsap.timeline({ repeat: -1, repeatDelay: 0.6 })
    .fromTo(svg.querySelector(".mcp-comet"), { strokeDashoffset: 10 }, { strokeDashoffset: -100, duration: 1.1, ease: "power1.inOut" })
    .fromTo(node, { scale: 1, transformOrigin: "50% 50%" }, { scale: 1.08, duration: 0.2, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0.38);
}
