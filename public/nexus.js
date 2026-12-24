// The animated entrance of the front page, with GSAP (public/vendor/gsap, GreenSock's standard licence, free for
// commercial use too). A single timeline, of less than 4 s and with no loops: the headline rises line by line; the halo
// is traced, NEXO appears, the beams go out to each app and the apps settle; at the end, the light arrives from each
// app at NEXO, which shows it in its halo. It ends exactly in the still front page, the same as with no JavaScript.
// nexo-ui.js decides whether to run it and skips it with the function that start() returns.

// GSAP arrives as a classic script (its UMD cannot be imported as a module): 73 KB minified; the version is in the
// name, so the cache never serves another.
const load = (src) => new Promise((ok, ko) => {
  const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: ko });
  document.head.append(s);
});

export async function start(fig, done, ended = () => false) {
  if (!window.gsap) await load(new URL("vendor/gsap/gsap-3.15.0.min.js", import.meta.url).href);
  // If GSAP arrives when the entrance has already ended (time limit, skip), it is not started: nothing is hidden again.
  if (ended()) return null;
  const gsap = window.gsap, hero = fig.closest("[data-entrada-escena]") ?? fig;
  // Of the two stages (wide and tall), the one that is seen.
  const svg = [...fig.querySelectorAll(".nx-stage")].find((s) => getComputedStyle(s).display !== "none");
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const glow = q(".nx-glow"), halo = q(".nx-halo"), flash = q(".nx-halo-flash"), hub = q(".nx-hub");
  const ringDraw = q(".nx-ring-draw"), waves = qa(".nx-wave");
  const [cx, cy] = [Number(halo.getAttribute("cx")), Number(halo.getAttribute("cy"))];
  const beams = qa(".nx-beam"), lights = qa(".nx-beam-light"), tiles = qa(".nx-tile"), labels = qa(".nx-label");
  const lines = [...hero.querySelectorAll("[data-entrada-linea]")], rise = [...hero.querySelectorAll("[data-entrada-aparece]")];
  const touched = [...lines, ...rise, glow, halo, flash, hub, ringDraw, ...waves, ...beams, ...lights, ...tiles, ...labels];

  const tl = gsap.timeline({
    // No deferred painting: on skipping, the tweens that had not started are painted before cleaning up.
    paused: true, defaults: { ease: "power3.out", lazy: false },
    // At the end (or on skipping it) nothing is left behind: the front page is only its CSS again.
    onComplete: () => { gsap.set(touched, { clearProps: "all" }); done(); },
  })
    // The headline, out of its masks; the lead, behind.
    .fromTo(lines, { yPercent: 110 }, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.1 }, 0.05)
    .fromTo(rise, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.1 }, 0.35)
    // NEXO: the halo is traced, the symbol is drawn and the beams come out, first those of the centre.
    .fromTo(glow, { opacity: 0 }, { opacity: 0.9, duration: 1.2, ease: "power1.out" }, 0.2)
    .fromTo(hub, { opacity: 0, scale: 0.85, svgOrigin: `${cx} ${cy}` }, { opacity: 1, scale: 1, duration: 0.8 }, 0.25)
    .fromTo(halo, { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 1.1, ease: "power2.inOut" }, 0.3)
    .fromTo(ringDraw, { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.9, ease: "power2.inOut" }, 0.5)
    .fromTo(waves, { opacity: 0, scaleX: 0.4, transformOrigin: "50% 0%" }, { opacity: 1, scaleX: 1, duration: 0.7, stagger: 0.1 }, 0.85)
    .fromTo(beams, { strokeDasharray: "100 100", strokeDashoffset: -100 }, { strokeDashoffset: 0, duration: 0.8, ease: "power2.inOut", stagger: { each: 0.06, from: "center" } }, 1.05)
    .fromTo(tiles, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: { each: 0.06, from: "center" } }, 1.35)
    .fromTo(labels, { opacity: 0 }, { opacity: 1, duration: 0.5, stagger: { each: 0.05, from: "center" } }, 1.6)
    // Everything connected: the light leaves each app towards NEXO, from the ends, and the halo shows it.
    .fromTo(lights, { strokeDashoffset: 9, opacity: 1 }, { strokeDashoffset: -100, duration: 0.9, ease: "power1.inOut", immediateRender: false, stagger: { each: 0.05, from: "edges" } }, 2.15)
    .set(lights, { opacity: 0 }, 3.25)
    .fromTo(flash, { opacity: 0.9, scale: 1, svgOrigin: `${cx} ${cy}` }, { opacity: 0, scale: 1.08, duration: 0.6, ease: "power2.out", immediateRender: false }, 3.0);

  // Already at the start: it can be painted. It begins with the font loaded, so that the headline does not change shape
  // halfway, but without depending on it: if the font is slow, it starts after 600 ms.
  tl.progress(0);
  delete document.documentElement.dataset.intro;
  Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 600))]).then(() => { if (tl.progress() < 1) tl.play(); });
  // Skip: to the end, at once. The timeline is not returned because it is «thenable» and the promise of start() would
  // wait for it to end.
  return () => tl.progress(1);
}
