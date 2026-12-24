// Animation of the illustration of the Plane MCP (src/art/mcp.mjs): you ask for the piece, the assistant calls Plane,
// the call crosses the connector and the piece appears at the top of the board.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const pop = { scale: 1, opacity: 1, duration: 0.4, ease: "back.out(1.6)" };
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    // Las dos ventanas.
    .fromTo([q(".mcp-chat"), q(".mcp-input")], { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.5 }, 0)
    .fromTo([q(".mcp-plane"), ...qa(".mcp-old")], { opacity: 0, x: 10 }, { opacity: 1, x: 0, duration: 0.5 }, 0.08)
    // Your message comes out of the writing box.
    .fromTo(q(".mcp-ask"), { opacity: 0, y: 22, scale: 0.96, transformOrigin: "100% 100%" }, { opacity: 1, y: 0, scale: 1, duration: 0.45 }, 0.3)
    // The assistant answers with the call to Plane.
    .fromTo(q(".mcp-bot"), { scale: 0, rotation: -90, transformOrigin: "50% 50%" }, { ...pop, rotation: 0 }, 0.7)
    .fromTo(q(".mcp-tool"), { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: 0.4 }, 0.75)
    // The call crosses the connector: the cable is drawn and the MCP lights up.
    .fromTo(qa(".mcp-port")[0], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1)
    .fromTo(q(".mcp-wire"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.6, ease: "power2.inOut" }, 1.02)
    .fromTo(q(".mcp-node"), { scale: 0.6, opacity: 0, transformOrigin: "50% 50%" }, pop, 1.18)
    .fromTo([q(".mcp-label"), q(".mcp-glow")], { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.out" }, 1.25)
    // In Plane, the cards come down and the new piece enters above.
    .fromTo(qa(".mcp-old"), { y: -46 }, { y: 0, duration: 0.4, ease: "power3.inOut" }, 1.25)
    .fromTo(qa(".mcp-port")[1], { scale: 0, transformOrigin: "50% 50%" }, { ...pop, duration: 0.25 }, 1.5)
    .fromTo(q(".mcp-new"), { opacity: 0, x: -8, scale: 0.97, transformOrigin: "0% 50%" }, { opacity: 1, x: 0, scale: 1, duration: 0.4 }, 1.52)
    // Done: the two ticks and the answer.
    .fromTo([q(".mcp-new-ok"), q(".mcp-tool-ok")], { scale: 0, opacity: 0, transformOrigin: "50% 50%" }, { ...pop, stagger: 0.08 }, 1.78)
    // (The wrappers are animated: the lines have their own faint opacity.)
    .fromTo(q(".mcp-reply").children, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.05 }, 1.85);
}

// With the pointer over it: a light runs along the cable and the connector shows it.
export function idle(svg, gsap) {
  const node = svg.querySelector(".mcp-node");
  return gsap.timeline({ repeat: -1, repeatDelay: 0.6 })
    .fromTo(svg.querySelector(".mcp-comet"), { strokeDashoffset: 10 }, { strokeDashoffset: -100, duration: 1.1, ease: "power1.inOut" })
    .fromTo(node, { scale: 1, transformOrigin: "50% 50%" }, { scale: 1.08, duration: 0.2, yoyo: true, repeat: 1, ease: "sine.inOut" }, 0.38);
}
