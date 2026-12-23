// El código nunca se envía en la URL ni se conserva en el historial.
if (/^#emergencia=[A-Za-z0-9_-]{43}$/.test(location.hash)) {
  const emergency = location.hash.slice("#emergencia=".length);
  history.replaceState(null, "", "/");
  fetch("/auth/callback", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify({ emergency }) }).then(response => {
    if (response.ok) location.replace("/");
    else window.alert("El enlace de emergencia no es válido o ha caducado.");
  }).catch(() => window.alert("No se pudo completar la entrada de emergencia."));
}

// Atajos 1–9 para abrir una app y botón de copiar. El cambio de tema lo lleva /chrome.js.
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}

// Entrada sin sesión (#96): «Entrar» lleva la página que se pidió para volver a ella. El BFF la revalida.
const next = new URLSearchParams(location.search).get("next"), login = document.querySelector("[data-login]");
const propio = document.querySelector("[data-login-propio]"), vuelta = next && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/.test(next);
// Fragments never reach the server. Remember only Home selections in this tab when starting login.
for (const link of [login, propio]) link?.addEventListener("click", () => {
  try {
    const fragment = !next && /^#(?:home|plan|results|studio|paid|webs|perfil|por-clasificar|tus-incidencias)$/.test(location.hash) ? location.hash : "";
    if (fragment) sessionStorage.setItem("oiksys:login-fragment", fragment);
    else sessionStorage.removeItem("oiksys:login-fragment");
  } catch {}
});
if (login && vuelta) login.href = "/auth/login?" + new URLSearchParams({ next });
// Login propio (#153): el botón solo aparece si el BFF lo tiene encendido; si no responde, queda oculto.
// Con `unico` (#506, L3) es el único botón, «Entrar», y «Entrar con Plane» sale de la portada (sigue en /auth/login).
if (propio) fetch("/auth/metodos", { credentials: "same-origin" }).then(r => r.ok ? r.json() : null).then(metodos => {
  if (metodos?.propio !== true) return;
  if (vuelta) propio.href = "/auth/oidc/login?" + new URLSearchParams({ next });
  if (metodos.unico === true && login) {
    propio.textContent = "Entrar";
    propio.classList.remove("btn-outline");
    propio.setAttribute("data-entrada-foco", "");
    login.removeAttribute("data-entrada-foco");
    login.hidden = true;
  }
  propio.hidden = false;
}).catch(() => {});
// Login propio (#153): el BFF devuelve aquí a quien entró en el IdP sin vínculo con una persona del equipo; y el
// Login de OikSys, a quien termina el alta o abre un enlace de alta ya usado o caducado (#506).
const aviso = new URLSearchParams(location.search).get("aviso");
if (aviso === "sin-vinculo" || aviso === "cuenta-lista") document.querySelector(`[data-aviso="${aviso}"]`)?.removeAttribute("hidden");
if (aviso === "segundo-factor") {
  document.querySelector('[data-aviso="segundo-factor"]')?.removeAttribute("hidden");
  if (propio) propio.href = "/auth/oidc/login?reauth=1";
}

document.addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
  if (e.target.closest("input, textarea, select, [contenteditable]")) return;
  const link = document.querySelector(`[data-key="${e.key}"]`);
  if (link) location.href = link.href;
});

for (const button of document.querySelectorAll("[data-copy]")) {
  button.addEventListener("click", async () => {
    const text = document.querySelector(button.dataset.copy)?.textContent ?? "";
    const label = button.querySelector("span") ?? button;
    try {
      await navigator.clipboard.writeText(text);
      label.textContent = "Copiado";
    } catch {
      label.textContent = "Cópialo a mano";
    }
    setTimeout(() => (label.textContent = "Copiar"), 1800);
  });
}
