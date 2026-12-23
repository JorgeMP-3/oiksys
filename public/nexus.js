// La entrada animada de la portada, con GSAP (public/vendor/gsap, licencia estándar de GreenSock,
// gratuita también para uso comercial). Una sola línea de tiempo, de menos de 4 s y sin bucles: el
// titular sube línea a línea; el halo se traza, NEXO aparece, los haces salen hacia
// cada app y las apps se posan; al final, la luz llega de cada app a NEXO, que lo acusa en su halo.
// Acaba exactamente en la portada quieta, la misma que sin JavaScript. nexo-ui.js decide si toca y la
// salta con la función que devuelve start().

// GSAP llega como script clásico (su UMD no se puede importar como módulo): 73 KB minificado; la
// versión va en el nombre, así que la caché nunca sirve otra.
const load = (src) => new Promise((ok, ko) => {
  const s = Object.assign(document.createElement("script"), { src, onload: ok, onerror: ko });
  document.head.append(s);
});

export async function start(fig, done, ended = () => false) {
  if (!window.gsap) await load(new URL("vendor/gsap/gsap-3.15.0.min.js", import.meta.url).href);
  // Si GSAP llega cuando la entrada ya ha terminado (plazo, salto), no se arranca: nada vuelve a esconderse.
  if (ended()) return null;
  const gsap = window.gsap, hero = fig.closest("[data-entrada-escena]") ?? fig;
  // De los dos escenarios (ancho y alto), el que se ve.
  const svg = [...fig.querySelectorAll(".nx-stage")].find((s) => getComputedStyle(s).display !== "none");
  const q = (s) => svg.querySelector(s), qa = (s) => [...svg.querySelectorAll(s)];
  const glow = q(".nx-glow"), halo = q(".nx-halo"), flash = q(".nx-halo-flash"), hub = q(".nx-hub");
  const ringDraw = q(".nx-ring-draw"), waves = qa(".nx-wave");
  const [cx, cy] = [Number(halo.getAttribute("cx")), Number(halo.getAttribute("cy"))];
  const beams = qa(".nx-beam"), lights = qa(".nx-beam-light"), tiles = qa(".nx-tile"), labels = qa(".nx-label");
  const lines = [...hero.querySelectorAll("[data-entrada-linea]")], rise = [...hero.querySelectorAll("[data-entrada-aparece]")];
  const touched = [...lines, ...rise, glow, halo, flash, hub, ringDraw, ...waves, ...beams, ...lights, ...tiles, ...labels];

  const tl = gsap.timeline({
    // Sin pintado diferido: al saltar, los tweens que aún no habían empezado se pintan antes de limpiar.
    paused: true, defaults: { ease: "power3.out", lazy: false },
    // Al acabar (o al saltarla) no queda nada puesto: la portada vuelve a ser solo su CSS.
    onComplete: () => { gsap.set(touched, { clearProps: "all" }); done(); },
  })
    // El titular, de sus máscaras; la entradilla, detrás.
    .fromTo(lines, { yPercent: 110 }, { yPercent: 0, duration: 1.1, ease: "expo.out", stagger: 0.1 }, 0.05)
    .fromTo(rise, { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.8, stagger: 0.1 }, 0.35)
    // NEXO: el halo se traza, el símbolo se dibuja y salen los haces, primero los del centro.
    .fromTo(glow, { opacity: 0 }, { opacity: 0.9, duration: 1.2, ease: "power1.out" }, 0.2)
    .fromTo(hub, { opacity: 0, scale: 0.85, svgOrigin: `${cx} ${cy}` }, { opacity: 1, scale: 1, duration: 0.8 }, 0.25)
    .fromTo(halo, { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 1.1, ease: "power2.inOut" }, 0.3)
    .fromTo(ringDraw, { strokeDasharray: "100 100", strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: 0.9, ease: "power2.inOut" }, 0.5)
    .fromTo(waves, { opacity: 0, scaleX: 0.4, transformOrigin: "50% 0%" }, { opacity: 1, scaleX: 1, duration: 0.7, stagger: 0.1 }, 0.85)
    .fromTo(beams, { strokeDasharray: "100 100", strokeDashoffset: -100 }, { strokeDashoffset: 0, duration: 0.8, ease: "power2.inOut", stagger: { each: 0.06, from: "center" } }, 1.05)
    .fromTo(tiles, { opacity: 0, y: 14 }, { opacity: 1, y: 0, duration: 0.6, stagger: { each: 0.06, from: "center" } }, 1.35)
    .fromTo(labels, { opacity: 0 }, { opacity: 1, duration: 0.5, stagger: { each: 0.05, from: "center" } }, 1.6)
    // Todo conectado: la luz sale de cada app hacia NEXO, desde los extremos, y el halo la acusa.
    .fromTo(lights, { strokeDashoffset: 9, opacity: 1 }, { strokeDashoffset: -100, duration: 0.9, ease: "power1.inOut", immediateRender: false, stagger: { each: 0.05, from: "edges" } }, 2.15)
    .set(lights, { opacity: 0 }, 3.25)
    .fromTo(flash, { opacity: 0.9, scale: 1, svgOrigin: `${cx} ${cy}` }, { opacity: 0, scale: 1.08, duration: 0.6, ease: "power2.out", immediateRender: false }, 3.0);

  // Ya colocado al principio: se puede pintar. Empieza con la tipografía cargada, para que el titular
  // no cambie de forma a mitad, pero sin depender de ella: si la fuente tarda, arranca a los 600 ms.
  tl.progress(0);
  delete document.documentElement.dataset.intro;
  Promise.race([document.fonts.ready, new Promise((ok) => setTimeout(ok, 600))]).then(() => { if (tl.progress() < 1) tl.play(); });
  // Saltar: al final, de golpe. No se devuelve la línea de tiempo porque es «thenable» y la promesa
  // de start() esperaría a que acabase.
  return () => tl.progress(1);
}
