// Before painting: the loading of the shell and the preference of «Así funciona NEXO». It goes in <head> and is
// external because the CSP does not allow inline JavaScript.
document.documentElement.dataset.nexoJs = "";
// The folded side bar is remembered in this browser; it is applied before painting so as not to jump.
try { if (localStorage.getItem("oiksys:rail") === "mini") document.documentElement.dataset.rail = "mini"; } catch {}
try { if (localStorage.getItem("nexo:asi-funciona") === "oculto") document.documentElement.dataset.asiFunciona = "oculto"; } catch {}
// The first paint of the shell (#614) draws Inicio: without the card of Anuncios if shell.js noted that you do not see
// it, and only the header if the address opens another section.
try { if (localStorage.getItem("oiksys:inicio-anuncios") === "no") document.documentElement.dataset.inicioAnuncios = "no"; } catch {}
if (!/^#?(?:home|perfil|por-clasificar|tus-incidencias)?$/.test(location.hash)) document.documentElement.dataset.shellVista = "otra";
// What is animated on coming in (the front page, the illustrations of Aplicaciones) waits for its script to put it at
// the start, so that no jump is seen. The still front page is painted already still.
try {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) document.documentElement.dataset.intro = "";
} catch {}
// The animated entrance of the front page: once per browser session and never for somebody who has already signed in
// (shell.js and chrome.js note it on seeing the session). «?entrada» forces it, to show it.
try {
  const root = document.documentElement, forced = new URLSearchParams(location.search).has("entrada");
  if ("intro" in root.dataset && (forced || (!sessionStorage.getItem("oiksys:entrada") && !localStorage.getItem("oiksys:ha-entrado")))) root.dataset.entrada = "";
} catch {}
// A failed load of the modules must not leave Inicio covered for ever.
setTimeout(() => {
  const shell = document.querySelector("[data-nexo-shell]");
  shell?.removeAttribute("data-session-pending");
  shell?.removeAttribute("data-profile-pending");
  shell?.querySelector(".shell-content")?.removeAttribute("aria-busy");
}, 10_000);
