// Animation of the illustration of Analysis (src/art/analysis.mjs). The figures are counted from zero, September
// appears in the background, the curve of October is drawn with its fill behind, the last day is marked and the card of
// the best ad arrives with its improvement. Only from/fromTo towards the still drawing; the numbers are written with
// their format at each step and end in the text of the drawing.
const es = (v, d = 0) => v.toLocaleString("es-ES", { minimumFractionDigits: d, maximumFractionDigits: d });

export function intro(svg, gsap) {
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const values = qa(".an-value"), reveal = q(".an-reveal"), mid = { transformOrigin: "50% 50%" };
  // Each figure with its format: 48.210, 4,1 % and 126.
  const counts = [[48210, (v) => es(Math.round(v))], [4.1, (v) => `${es(v, 1)} %`], [126, (v) => es(Math.round(v))]];
  const count = (el, to, fmt, at, duration = 1.1) =>
    tl.fromTo(el, { textContent: 0 }, { textContent: to, duration, ease: "power2.out", modifiers: { textContent: (v) => fmt(Number(v)) } }, at);

  const tl = gsap.timeline({ defaults: { ease: "power3.out" } })
    .fromTo(qa(".an-delta"), { opacity: 0, y: 3 }, { opacity: 1, y: 0, duration: 0.4, stagger: 0.12 }, 0.9)
    .fromTo(q(".an-before"), { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power1.out" }, 0.15)
    // The curve is drawn and the fill follows it (the clip grows at the same pace).
    .fromTo(q(".an-line"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 1.15, ease: "power2.inOut" }, 0.3)
    .fromTo(reveal, { attr: { width: 0 } }, { attr: { width: reveal.getAttribute("width") }, duration: 1.15, ease: "power2.inOut" }, 0.3)
    // The last day: the dot jumps and its guide line comes down.
    .fromTo(q(".an-dot"), { scale: 0, ...mid }, { scale: 1, duration: 0.4, ease: "back.out(2.2)" }, 1.38)
    .fromTo(q(".an-guide"), { scaleY: 0, transformOrigin: "50% 0%" }, { scaleY: 1, duration: 0.4 }, 1.42)
    // The card of the best ad comes in from the right; its line is drawn and its improvement is counted.
    .fromTo(q(".an-card"), { x: 22, opacity: 0 }, { x: 0, opacity: 1, duration: 0.6 }, 1.4)
    .fromTo(q(".an-spark"), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.7, ease: "power2.inOut" }, 1.6)
    .fromTo(q(".an-spark-end"), { scale: 0, ...mid }, { scale: 1, duration: 0.3, ease: "back.out(2.4)" }, 2.0);
  values.forEach((el, i) => count(el, counts[i][0], counts[i][1], i * 0.12));
  count(q(".an-gain"), 38, (v) => `+${Math.round(v)} %`, 1.55, 0.8);
  // There and back, so that the starting point already comes out with its format («0,0 %», not «0»).
  return tl.progress(1).progress(0);
}

// With the pointer over it: the last day beats and the card floats a little.
export function idle(svg, gsap) {
  const halo = svg.querySelector(".an-halo");
  const tl = gsap.timeline({ repeat: -1 });
  tl.fromTo(halo, { scale: 1, transformOrigin: "50% 50%" }, { scale: 2.6, duration: 1.4, ease: "power2.out" }, 0)
    .fromTo(halo, { opacity: 0 }, { opacity: 0.8, duration: 0.15 }, 0)
    .fromTo(halo, { opacity: 0.8 }, { opacity: 0, duration: 1.25, ease: "power1.in", immediateRender: false }, 0.15)
    .fromTo(svg.querySelector(".an-float"), { y: 0 }, { y: -3, duration: 0.7, ease: "sine.inOut", yoyo: true, repeat: 1 }, 0);
  return tl;
}
