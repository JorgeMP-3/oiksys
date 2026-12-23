// Movimiento de trabajo, con mesura: cada efecto responde a algo
// (abrir una sección, llegar unos datos), dura menos de 300 ms, ocurre una vez y no deja nada puesto.
// Con movimiento reducido no hace nada. Sin dependencias: animaciones del navegador.
const quieto = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
// Si se pide movimiento reducido a mitad, lo que estuviera moviéndose termina al momento.
const enCurso = new Set();
globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").addEventListener("change", (e) => { if (e.matches) for (const a of enCurso) a.finish(); });

// Al abrir una sección, sus bloques entran escalonados: suben 6 px y aparecen, 30 ms uno tras otro.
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

// Una cifra cuenta hasta su valor al llegar, con su formato («13.304», «4,73 €», «+13,7 %»): solo
// cambian los dígitos. El texto no cambia nunca (lo que se lee y lo que ocupa es la cifra final): lo que
// cuenta se pinta encima con .is-contando::after (shell.css), que el lector de pantalla no lee.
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
