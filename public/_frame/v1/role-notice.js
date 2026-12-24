// OikSys frame v1 · the notice of Inicio for who has no confirmed role (docs/contracts/oiksys-frame-v1.md,
// «Tu rol»): frame.js asks for this file only for that person, so nobody else pays for it. It reads the person's
// proposal (GET /api/profile) and sends them to Mi perfil: to propose a role, or to see the one that is waiting.
import T from "./es.js";
import PAGES from "./pages.js";
import { el } from "./dom.js";
import { roleNotice } from "./profile-model.js";

export async function mountRoleNotice({ host, session }) {
  let kind = null;
  try {
    const response = await fetch("/api/profile", { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    // Without an answer the notice would be a guess: nothing is said, and Mi perfil is still in the rail.
    if (response.ok) kind = roleNotice(session.user, (await response.json()).profile ?? null);
  } catch { /* nothing to say */ }
  if (!kind) return;
  const [text, action] = T.role.notice[kind];
  host.replaceChildren(el("p", { class: "ok-alert is-warn", role: "status" }, el("span", { text }), el("a", { class: "ok-btn is-sm", href: PAGES.perfil + "#ok-s-role", text: action })));
  host.hidden = false;
}
