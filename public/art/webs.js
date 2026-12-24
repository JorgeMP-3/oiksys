// Animation of the illustration of Webs (src/art/webs.mjs): the preview opens with the earlier version, the slider
// sweeps to the left and uncovers the proposal, returns to the centre and the proposal is approved in the history. It
// ends in the still drawing: only from/fromTo.

// Width of the clip of v2 (the line to compare is at 28 + width): almost the whole page (the handle, still in view next
// to the history), almost nothing and the centre of the drawing. The slider moves the same, measured from its place.
const FULL = 262, NARROW = 56, REST = 142;

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => svg.querySelectorAll(s);
  const split = q(".w-split"), slider = q(".w-slider");
  return gsap.timeline({ defaults: { ease: "power3.out" } })
    .from(q(".w-browser"), { opacity: 0, y: 12, duration: 0.6 }, 0)
    .from(q(".w-versions"), { opacity: 0, x: 16, duration: 0.6 }, 0.3)
    .fromTo(q(".w-track"), { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut" }, 0.45)
    .from(qa(".w-ver"), { opacity: 0, x: -6, duration: 0.4, stagger: 0.08 }, 0.5)
    // The slider appears on the right (almost only v2 is seen) and the pointer picks it up.
    .from(slider, { opacity: 0, duration: 0.3, ease: "power1.out" }, 0.55)
    .from(q(".w-cursor"), { opacity: 0, x: 26, y: 30, duration: 0.45, ease: "power2.out" }, 0.55)
    // It sweeps almost to the left edge (v3 is seen) and returns to the centre.
    .fromTo(split, { attr: { width: FULL } }, { attr: { width: NARROW }, duration: 0.6, ease: "power2.inOut" }, 0.95)
    .fromTo(slider, { x: FULL - REST }, { x: NARROW - REST, duration: 0.6, ease: "power2.inOut" }, 0.95)
    .fromTo(split, { attr: { width: NARROW } }, { attr: { width: REST }, duration: 0.5, immediateRender: false }, 1.55)
    .fromTo(slider, { x: NARROW - REST }, { x: 0, duration: 0.5, immediateRender: false }, 1.55)
    .from(qa(".w-labels .a-chip"), { opacity: 0, y: 4, duration: 0.3, stagger: 0.05 }, 1.95)
    // Decision: v3 is approved.
    .from(q(".w-chosen"), { opacity: 0, duration: 0.3, ease: "power1.out" }, 1.8)
    .from(q(".w-ok"), { opacity: 0, scale: 0.3, transformOrigin: "50% 50%", duration: 0.4, ease: "back.out(1.8)" }, 1.88)
    .from(q(".w-verdict"), { opacity: 0, x: -4, duration: 0.3 }, 1.92);
}

// With the pointer over it, the slider comes and goes a little: the comparison goes on.
export function idle(svg, gsap) {
  const split = svg.querySelector(".w-split"), slider = svg.querySelector(".w-slider");
  const p = { d: 0 }, set = () => { split.setAttribute("width", REST + p.d); gsap.set(slider, { x: p.d }); };
  return gsap.timeline({ repeat: -1, defaults: { ease: "sine.inOut", onUpdate: set } })
    .to(p, { d: 28, duration: 1.3 })
    .to(p, { d: -28, duration: 2.4 })
    .to(p, { d: 0, duration: 1.3 });
}
