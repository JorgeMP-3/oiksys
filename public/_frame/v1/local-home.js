// OikSys frame v1 · the Inicio of an installation without projects (src/render-local.mjs).
import { menuReady, startFrame } from "./shell.js";
import { pageOfFragment } from "./menu-model.js";
import { el, read } from "./dom.js";
import { mountQuick } from "./inicio.js";
import { quickAccess } from "./views-model.js";
import { clientPageOf, myClientsOf } from "./clients-model.js";
import T from "./es.js";
import PAGES from "./pages.js";

const find = selector => document.querySelector(selector);
// An old link to a part of the previous interface (/shell/#perfil, /movil/#cliente) goes to its page instead of starting
// Inicio, as in frame.js.
const moved = pageOfFragment(location.hash, PAGES);
if (moved) location.replace(moved);
const session = moved ? null : await startFrame();
if (session) {
  find("[data-local-greeting]").textContent = T.local.greeting(session.user.display_name?.split(" ")[0]);
  find("[data-local-date]").textContent = new Intl.DateTimeFormat("es-ES", { dateStyle: "full" }).format(new Date());
  if (!session.user.role) import("./role-notice.js").then(({ mountRoleNotice }) =>
    mountRoleNotice({ host: find("[data-ok-role-notice]"), session }));
  mountQuick({ host: find("[data-ok-quick]"), section: find("[data-ok-quick-section]"), items: async () => {
    const menu = await menuReady;
    return [...quickAccess(menu, null), ...menu.foot];
  } }).load();

  const host = find("[data-local-clients]");
  async function load() {
    host.setAttribute("aria-busy", "true");
    try {
      const clients = myClientsOf(await read("/api/bff/v1/my-clients"));
      const rows = clients.slice(0, 6).map(client => el("li", { class: "ok-item is-link" },
        el("a", { class: "ok-item-title", text: client.name, href: clientPageOf(client.id, PAGES.clients) }),
        el("span", { class: "ok-item-go", "aria-hidden": "true" })));
      host.replaceChildren(rows.length ? el("ul", { class: "ok-list" }, ...rows)
        : el("p", { class: "ok-meta", text: T.clients.states.empty[0] }));
    } catch (error) {
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: T.clients.retry });
      retry.addEventListener("click", load);
      host.replaceChildren(el("p", { role: "status", text: error.status === 403 ? T.guestPage.aloneClosed.title : T.frame.down[0] }), retry);
    } finally { host.setAttribute("aria-busy", "false"); }
  }
  load();
}
