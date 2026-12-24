// Animation of the illustration of Grapheus (src/art/grapheus.mjs). The master is selected (the border is drawn and the
// handles come out), its approval arrives and, from it, the formats open like a fan to their place on the canvas. Only
// from/fromTo towards the still drawing.
export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const sel = q(".gr-sel"), formats = qa(".gr-format");
  // Centre of the master: each format comes out of there, small, towards its place.
  const m = sel.getBBox(), mx = m.x + m.width / 2, my = m.y + m.height / 2;
  const from = formats.map((f) => { const b = f.getBBox(); return { x: mx - (b.x + b.width / 2), y: my - (b.y + b.height / 2) }; });

  // The origin of turns and scales is already in the starting point: if it arrived later, GSAP would make up for the
  // jump by moving the piece.
  const mid = { transformOrigin: "50% 50%" };

  const tl = gsap.timeline({ defaults: { ease: "power3.out" } })
    .fromTo(sel, { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.55, ease: "power2.inOut" }, 0)
    .fromTo(qa(".gr-handle"), { scale: 0, opacity: 0, ...mid }, { scale: 1, opacity: 1, duration: 0.3, ease: "back.out(2)", stagger: 0.05 }, 0.3)
    .fromTo(q(".gr-approved"), { y: 8, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45 }, 0.5)
    .fromTo(q(".gr-ok"), { scale: 0, ...mid }, { scale: 1, duration: 0.4, ease: "back.out(2.4)" }, 0.66)
    .fromTo(q(".gr-spark"), { scale: 0, rotation: -90, opacity: 0, ...mid }, { scale: 1, rotation: 0, opacity: 1, duration: 0.5, ease: "back.out(1.6)" }, 0.8)
    // The fan: each format is born small over the master and takes its place, one after another.
    .fromTo(formats, { x: (i) => from[i].x, y: (i) => from[i].y, scale: 0.3, opacity: 0, ...mid },
      { x: 0, y: 0, scale: 1, opacity: 1, duration: 0.75, stagger: 0.1 }, 0.95)
    .fromTo(qa(".gr-format .gr-label"), { opacity: 0 }, { opacity: 1, duration: 0.3, stagger: 0.1 }, 1.45);
  return tl;
}

// With the pointer over it: the sparkle turns slowly and the formats breathe like a wave.
export function idle(svg, gsap) {
  const tl = gsap.timeline({ repeat: -1 });
  tl.fromTo(svg.querySelector(".gr-spark .a-spark"), { rotation: 0, scale: 1, transformOrigin: "50% 50%" }, { rotation: 90, scale: 1.15, duration: 1.2, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0)
    .fromTo(svg.querySelectorAll(".gr-lift"), { y: 0 }, { y: -3, duration: 0.6, ease: "sine.inOut", yoyo: true, repeat: 1, stagger: 0.15 }, 0);
  return tl;
}
