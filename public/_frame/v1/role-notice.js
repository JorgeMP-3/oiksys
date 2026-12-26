// The home page loads this notice only for users without a confirmed role. Their profile tells us
// whether to offer a link to propose one or to check a pending proposal.
import T from "./es.js";
import PAGES from "./pages.js";
import { el } from "./dom.js";
import { ask } from "./session.js";
import { roleNotice } from "./profile-model.js";

export async function mountRoleNotice({ host, session }) {
  let kind = null;
  try {
    const response = await ask("/api/profile", { signal: AbortSignal.timeout(15_000) });
    // If the read fails, leave the notice hidden. The profile link stays in the sidebar.
    if (response.ok) kind = roleNotice(session.user, (await response.json()).profile ?? null);
  } catch { /* nothing to say */ }
  if (!kind) return;
  const [text, action] = T.role.notice[kind];
  host.replaceChildren(el("p", { class: "ok-alert is-warn", role: "status" }, el("span", { text }), el("a", { class: "ok-btn is-sm", href: PAGES.perfil + "#ok-s-role", text: action })));
  host.hidden = false;
}
