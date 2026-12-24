// Animation of the illustration of Vaultwarden (src/art/vault.mjs): the vault comes in with its shared collection, an
// entry is pointed at and its key travels to the sign-in, which is filled dot by dot. It ends in the still drawing:
// only from/fromTo towards the state of the SVG.

// From the button of the entry (253, 170) to the password field (424, 196).
const FLIGHT = { x: -171, y: -26 };

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => svg.querySelectorAll(s);
  const token = q(".v-token");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    .from(q(".v-glow"), { opacity: 0, duration: 1.4, ease: "power1.out" }, 0)
    .from(q(".v-vault"), { opacity: 0, y: 14, duration: 0.7 }, 0)
    .from(qa(".v-head > *"), { opacity: 0, y: 6, duration: 0.45, stagger: 0.05 }, 0.12)
    .from(qa(".v-team > *"), { opacity: 0, scale: 0.5, transformOrigin: "50% 50%", duration: 0.4, ease: "back.out(1.6)", stagger: 0.06 }, 0.25)
    .from(qa(".v-row"), { opacity: 0, y: 8, duration: 0.45, stagger: 0.07 }, 0.25)
    .from(q(".v-login"), { opacity: 0, x: 18, duration: 0.7 }, 0.45)
    // The entry of Meta is chosen: the row is marked and the pointer presses the button.
    .from(q(".v-row-on"), { opacity: 0, duration: 0.3 }, 0.8)
    .from(q(".v-cursor"), { opacity: 0, x: 36, y: 40, duration: 0.55, ease: "power2.out" }, 0.65)
    .fromTo(q(".v-btn"), { scale: 0.86, transformOrigin: "50% 50%" }, { scale: 1, duration: 0.3, ease: "back.out(2)", immediateRender: false }, 1.15)
    // The key leaves the button and falls into the field: in an arc, x ahead of y.
    .fromTo(token, { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" }, { opacity: 1, scale: 1, duration: 0.3, ease: "back.out(1.6)" }, 0.95)
    .fromTo(token, { x: FLIGHT.x }, { x: 0, duration: 0.75, ease: "power2.inOut" }, 1.2)
    .fromTo(token, { y: FLIGHT.y }, { y: 0, duration: 0.75, ease: "power3.in" }, 1.2)
    .fromTo(token, { scale: 1 }, { scale: 1.18, duration: 0.34, ease: "sine.inOut", yoyo: true, repeat: 1, immediateRender: false }, 1.26)
    .from([q(".v-focus"), q(".v-halo")], { opacity: 0, duration: 0.35, ease: "power2.out" }, 1.75)
    .from(qa(".v-filled circle"), { opacity: 0, scale: 0, transformOrigin: "50% 50%", duration: 0.2, ease: "back.out(2)", stagger: 0.035 }, 1.8);
}

// With the pointer over it, the extension fills in the password again now and then.
export function idle(svg, gsap) {
  const dots = svg.querySelectorAll(".v-filled circle");
  return gsap.timeline({ repeat: -1, repeatDelay: 1.2, delay: 0.4 })
    .to(dots, { opacity: 0, duration: 0.12, stagger: { each: 0.025, from: "end" } })
    .fromTo(svg.querySelector(".v-token"), { scale: 1, transformOrigin: "50% 50%" }, { scale: 0.82, duration: 0.18, ease: "power2.out", yoyo: true, repeat: 1 })
    .to(dots, { opacity: 1, duration: 0.16, stagger: 0.045 }, "<0.1");
}
