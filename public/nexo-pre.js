// Antes de pintar: la carga del shell y la preferencia de «Así funciona NEXO».
// Va en <head> y es externo porque el CSP no permite JavaScript en línea.
document.documentElement.dataset.nexoJs = "";
// La barra lateral plegada se recuerda en este navegador; se aplica antes de pintar para no saltar.
try { if (localStorage.getItem("oiksys:rail") === "mini") document.documentElement.dataset.rail = "mini"; } catch {}
try { if (localStorage.getItem("nexo:asi-funciona") === "oculto") document.documentElement.dataset.asiFunciona = "oculto"; } catch {}
// La primera pintura del shell (#614) dibuja Inicio: sin la tarjeta de Anuncios si shell.js apuntó que no la ves, y
// solo la cabecera si la dirección abre otra sección.
try { if (localStorage.getItem("oiksys:inicio-anuncios") === "no") document.documentElement.dataset.inicioAnuncios = "no"; } catch {}
if (!/^#?(?:home|perfil|por-clasificar|tus-incidencias)?$/.test(location.hash)) document.documentElement.dataset.shellVista = "otra";
// Lo que se anima al entrar (la portada, las ilustraciones de Aplicaciones) espera a que su script
// lo coloque al principio, para que no se vea un salto. La portada detenida se pinta ya quieta.
try {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) document.documentElement.dataset.intro = "";
} catch {}
// La entrada animada de la portada: una vez por sesión del navegador y nunca a quien ya ha entrado
// (shell.js y chrome.js lo apuntan al ver la sesión). «?entrada» la fuerza, para enseñarla.
try {
  const root = document.documentElement, forced = new URLSearchParams(location.search).has("entrada");
  if ("intro" in root.dataset && (forced || (!sessionStorage.getItem("oiksys:entrada") && !localStorage.getItem("oiksys:ha-entrado")))) root.dataset.entrada = "";
} catch {}
// Una carga fallida de los módulos no debe dejar tapado Inicio indefinidamente.
setTimeout(() => {
  const shell = document.querySelector("[data-nexo-shell]");
  shell?.removeAttribute("data-session-pending");
  shell?.removeAttribute("data-profile-pending");
  shell?.querySelector(".shell-content")?.removeAttribute("aria-busy");
}, 10_000);
