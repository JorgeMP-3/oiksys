// OikSys frame v1 · the «Tus aplicaciones» card of Inicio (#1441). The state comes from the session the frame has
// already read: nothing else is asked. «Conectar» goes to the BFF's connection route and comes back to Inicio.
import T from "./es.js";
import ICONS, { APP_ICONS } from "./icons.js";
import { el, icon } from "./dom.js";
import { connectHref } from "./plane-link.js";
import { connectableApps } from "./apps-model.js";

export function mountApps({ section, host, session }) {
  const t = T.inicio.apps, rows = connectableApps(session);
  if (!rows.length) return;
  const plane = host.dataset.okPlane, slug = session.workspace?.slug;
  const open = (app) => (app.id === "plane" && plane && slug ? `${plane}/${encodeURIComponent(slug)}/` : null);
  host.replaceChildren(...rows.map((app) => {
    const connected = app.state === "connected", id = `ok-app-${app.id}-t`, href = connected && open(app);
    return el("article", { class: "ok-card ok-app-card", "aria-labelledby": id, "data-ok-app": app.id },
      el("header", { class: "ok-app-head" }, icon(ICONS[APP_ICONS[app.id]], "ok-app-ic"),
        el("div", {}, el("h3", { class: "ok-item-title", id, text: app.name }),
          el("span", { class: "ok-badge " + (connected ? "is-good" : "is-warn"), text: connected ? t.connected : t.pending }))),
      el("p", { class: "ok-meta", text: connected ? t.connectedText : t.connectText }),
      el("div", { class: "ok-app-actions" }, connected
        ? href && el("a", { class: "ok-link", href, target: "_blank", rel: "noopener", text: t.open(app.name) })
        : el("a", { class: "ok-btn is-primary", href: connectHref(app.connect), "aria-label": t.connectNamed(app.name), text: t.connect })));
  }));
  section.hidden = false;
}
