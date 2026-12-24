// Working motion, with restraint: each effect answers to something (opening a section, some data arriving), lasts less
// than 300 ms, happens once and leaves nothing behind. With reduced motion it does nothing. No dependencies: the
// browser's animations.
const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// If reduced motion is asked for halfway, whatever was moving ends at once.
const enCurso = new Set();
globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => { if (e.matches) for (const a of enCurso) a.finish(); });

// On opening a section, its blocks come in staggered: they rise 6 px and appear, 30 ms one after another.
const BLOQUES = ":is(.shell-intro, .nx-glance-head, .nx-card, .work-card, .nx-notices, .ox-card)";
export function entrar(seccion) {
  if (!seccion || quieto()) return;
  const bloques = [...seccion.querySelectorAll(BLOQUES)].filter((b) => !b.parentElement.closest(BLOQUES) && b.getClientRects().length);
  bloques.forEach((b, i) => {
    const a = b.animate(
      [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }],
      { duration: 220, delay: Math.min(i, 5) * 30, easing: EASE, fill: "backwards" },
    );
    enCurso.add(a); a.finished.catch(() => {}).finally(() => enCurso.delete(a));
  });
}

// A figure counts up to its value on arriving, with its format («13.304», «4,73 €», «+13,7 %»): only the digits change.
// The text never changes (what is read and what takes the space is the final figure): what counts is painted on top
// with .is-contando::after (shell.css), which the screen reader does not read.
export function contar(cifra, ms = 280) {
  const final = cifra.textContent, m = /\d[\d.]*(?:,(\d+))?/.exec(final);
  const valor = m ? Number(m[0].replaceAll(".", "").replace(",", ".")) : 0;
  if (!valor || quieto()) return;
  const formato = new Intl.NumberFormat("es-ES", { minimumFractionDigits: m[1]?.length ?? 0, maximumFractionDigits: m[1]?.length ?? 0, useGrouping: m[0].includes(".") ? "always" : false });
  const t0 = performance.now();
  cifra.classList.add("is-contando");
  const paso = (ahora) => {
    const k = quieto() ? 1 : Math.min(1, (ahora - t0) / ms);
    if (k === 1) { cifra.classList.remove("is-contando"); delete cifra.dataset.cuenta; return; }
    cifra.dataset.cuenta = final.slice(0, m.index) + formato.format(valor * (1 - (1 - k) ** 3)) + final.slice(m.index + m[0].length);
    requestAnimationFrame(paso);
  };
  paso(t0);
}
export const contarCifras = (raiz) => raiz?.querySelectorAll(".ox-kpi-n, .ox-hero-n, .nx-kpi-value").forEach((c) => contar(c));
