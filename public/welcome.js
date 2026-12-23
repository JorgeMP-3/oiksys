const base = new URL("./", import.meta.url);

export function showWelcome(host, user, role = user?.role) {
  if (!host) return;
  host.hidden = true;
  const body = host.querySelector("[data-welcome-body]");
  body.replaceChildren();
  if (!user || user.is_guest || !role || role === "client") return;
  const template = [...host.querySelectorAll("template[data-welcome-role]")].find(t => t.dataset.welcomeRole === role);
  if (!template) return;
  const key = `nexo:bienvenida:${user.id}:${role}`;
  if (host.hasAttribute("data-welcome-compact")) {
    try { if (localStorage.getItem(key) === "oculto") return; } catch {}
    host.querySelector("[data-welcome-close]").onclick = () => {
      host.hidden = true; body.replaceChildren();
      try { localStorage.setItem(key, "oculto"); } catch {}
    };
  }
  body.append(template.content.cloneNode(true));
  if (!host.hasAttribute("data-welcome-compact")) steps(body, `${key}:hecho`);
  host.hidden = false;
}

// Los pasos de la bienvenida completa se marcan como hechos y se recuerdan en este navegador,
// por persona y rol, como su cierre. No se envían a ninguna parte.
function steps(body, key) {
  const items = [...body.querySelectorAll("[data-welcome-step]")], progress = body.querySelector("[data-steps-progress]");
  let done = [];
  try { done = JSON.parse(localStorage.getItem(key) ?? "[]").filter(id => items.some(item => item.dataset.welcomeStep === id)); } catch {}
  const draw = () => {
    for (const item of items) {
      const on = done.includes(item.dataset.welcomeStep);
      item.toggleAttribute("data-done", on);
      item.querySelector("[data-step-done]").setAttribute("aria-pressed", String(on));
    }
    progress.textContent = done.length === items.length ? "Ya lo tienes todo listo." : `${done.length} de ${items.length} pasos hechos`;
  };
  for (const item of items) item.querySelector("[data-step-done]").addEventListener("click", () => {
    const id = item.dataset.welcomeStep;
    done = done.includes(id) ? done.filter(x => x !== id) : [...done, id];
    try { localStorage.setItem(key, JSON.stringify(done)); } catch {}
    draw();
  });
  draw();
}

const page = document.querySelector("[data-welcome-page]");
if (page) {
  const status = page.querySelector("[data-welcome-status]");
  try {
    const response = await fetch("/auth/session", { credentials: "same-origin", cache: "no-store" });
    if (!response.ok) throw new Error("session");
    const { user } = await response.json();
    if (!user?.id) throw new Error("session");
    if (user?.is_guest || user?.role === "client") location.replace(new URL("tu-proyecto/", base));
    else if (!user?.role) status.textContent = "Tu rol está pendiente de confirmar. Pide que lo confirme la persona responsable de {MARCA}.";
    else { showWelcome(page.querySelector("[data-welcome]"), user); status.hidden = true; }
  } catch {
    status.replaceChildren(document.createTextNode("Entra en {MARCA} para ver tu bienvenida. "));
    const link = document.createElement("a"); link.href = "/auth/login"; link.textContent = "Entrar con Plane"; status.append(link);
  }
}
