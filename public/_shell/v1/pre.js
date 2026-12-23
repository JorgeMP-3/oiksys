// Antes de pintar una página de módulo: tema, barra plegada y marca de que hay JavaScript.
// Va en <head> y es externo porque el CSP no admite JavaScript en línea.
const root = document.documentElement;
root.dataset.nexoJs = "";
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  if (localStorage.getItem("oiksys:rail") === "mini") root.dataset.rail = "mini";
  // This browser is using the new frame (oiksys-frame.v1, «The bridge»): shell.css keeps the place of its rail.
  if (localStorage.getItem("ok:frame") === "next") root.dataset.okFrame = "next";
} catch {}
