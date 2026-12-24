// Animation of the illustration of mail for agents (src/art/correo.mjs): you set your rules (reading, yes; sending
// stays off), the agent writes the answer and, as it cannot send, leaves it in Borradores.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const pop = { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.6)" };
  const read = q(".co-toggle.is-read"), send = q(".co-toggle.is-send");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    // The mailbox and its inbox, with the message that is going to be answered.
    .fromTo(q(".co-mail"), { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
    .fromTo(qa(".co-row"), { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05 }, 0.1)
    .fromTo(q(".co-picked"), { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "power2.out" }, 0.3)
    // Your rules: you switch on «Leer»; «Enviar» stays off, as it always starts.
    .fromTo(q(".co-rules"), { opacity: 0, y: -8 }, { opacity: 1, y: 0, duration: 0.45 }, 0.25)
    .fromTo(read.querySelector(".co-knob"), { x: -11 }, { x: 0, duration: 0.35, ease: "power2.inOut" }, 0.6)
    .fromTo(read.querySelector(".co-track-on"), { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "power2.inOut" }, 0.6)
    // The agent writes the answer, line by line, and signs it.
    .fromTo(q(".co-draft"), { opacity: 0, y: 16, scale: 0.98, transformOrigin: "50% 100%" }, { opacity: 1, y: 0, scale: 1, duration: 0.5 }, 0.8)
    .fromTo(qa(".co-lines rect"), { scaleX: 0, transformOrigin: "0% 50%" }, { scaleX: 1, duration: 0.3, ease: "power1.inOut", stagger: 0.2 }, 1.08)
    .fromTo(q(".co-sign"), { opacity: 0, x: -4 }, { opacity: 1, x: 0, duration: 0.35 }, 1.62)
    // It cannot be sent (the rule and the padlock show it): it is saved in Borradores.
    .fromTo([q(".co-lock"), send.querySelector(".co-knob")], { x: 2.5 }, { x: 0, duration: 0.5, ease: "elastic.out(1, 0.3)", immediateRender: false }, 1.7)
    .fromTo(q(".co-saved"), { opacity: 0, scale: 0.85, transformOrigin: "50% 50%" }, pop, 1.78)
    .fromTo([q(".co-drafts-on"), q(".co-glow")], { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power2.out" }, 1.85)
    .fromTo(q(".co-count"), { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" }, pop, 1.92);
}

// With the pointer over it: the agent's sparkle turns a quarter (it returns to its shape) and the light breathes.
export function idle(svg, gsap) {
  return gsap.timeline({ repeat: -1, repeatDelay: 0.8 })
    .fromTo(svg.querySelector(".co-draft .a-spark"), { rotation: 0, transformOrigin: "50% 50%" }, { rotation: 90, duration: 1.4, ease: "power2.inOut" })
    .fromTo(svg.querySelector(".co-glow"), { opacity: 1 }, { opacity: 0.55, duration: 0.7, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0);
}
