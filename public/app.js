// The code is never sent in the URL or kept in the history.
if (/^#emergencia=[A-Za-z0-9_-]{43}$/.test(location.hash)) {
  const emergency = location.hash.slice("#emergencia=".length);
  history.replaceState(null, "", "/");
  fetch("/auth/callback", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
    body: JSON.stringify({ emergency }) }).then(response => {
    if (response.ok) location.replace("/");
    else window.alert("El enlace de emergencia no es válido o ha caducado.");
  }).catch(() => window.alert("No se pudo completar la entrada de emergencia."));
}

// Shortcuts 1–9 to open an app and the copy button. /chrome.js does the change of theme.
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {}

// Sign-in with no session (#96): «Entrar» carries the page that was asked for, to return to it. The BFF validates it
// again.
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
// Own login (#153): the button only appears if the BFF has it on; if it does not answer, it stays hidden. With `unico`
// (#506) it is the only button, «Entrar», and «Entrar con Plane» leaves the front page (it stays in /auth/login).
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
// Own login (#153): the BFF returns here whoever signed in at the identity provider with no link to a person of the
// team; and the OikSys login, whoever finishes the sign-up or opens a sign-up link already used or expired (#506).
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
