import ES from "./es.js";
import { mountAgentNotices } from "../../agent-notices.js";
// OikSys frame v1 · the Inicio page (#946, #947, #1234): the shared frame, then the panel: the notices, the person's
// day, the work of their organisation, their clients and what has come in.
import { startFrame, roles, menuReady, activeView, toolPathsFor } from "./shell.js";
import { mountInbox, mountInicio, mountNotices, mountNotifications, mountOrg, mountQuick, mountWork } from "./inicio.js";
import { pageOfFragment, sectionVisible } from "./menu-model.js";
import PAGES from "./pages.js";
import { inicioRows, quickAccess } from "./views-model.js";

const $ = (selector) => document.querySelector(selector);
// An old link to a section of the v1 home (/#plan…) goes to that section's page instead of starting Inicio.
const moved = pageOfFragment(location.hash, PAGES);
if (moved) location.replace(moved);
const session = moved ? null : await startFrame();
// The application installed on a phone opens here: its service worker keeps the styles, scripts and icons that carry a
// fingerprint, so it opens at once, and nothing else (/sw.js). A browser tab does not need it.
if (session && (matchMedia("(display-mode: standalone)").matches || navigator.standalone === true)) navigator.serviceWorker?.register("/sw.js", { scope: "/" }).catch(() => { /* it opens without it */ });
if (session) {
  if ($("[data-agent-notices]")) mountAgentNotices({ section: $("[data-agent-notices]"), list: $("[data-agent-notices-list]"), csrf: () => session.csrf_token, text: ES.agentNotices }).load();
  const date = new Intl.DateTimeFormat("es-ES", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  $("[data-ok-date]").textContent = date[0].toUpperCase() + date.slice(1);
  // What depends on a department (Jev, offers, notices) follows the same role matrix as the menu; without it, it stays out.
  const sees = () => roles().then((matrix) => (section) => sectionVisible(matrix, session.user, session.user.role, section), () => () => false);
  const seesPaid = () => sees().then((visible) => visible("paid"));
  // The first days of the new interface: one line with the way to the written guide, until the person closes it.
  const fresh = $("[data-ok-new-interface]");
  if (fresh) import("./new-interface.js").then((module) => module.mountNewInterface({ line: fresh, user: session.user, focus: $("#ok-main") })).catch(() => { /* Inicio works without it */ });
  // «Tus aplicaciones» (#1441): from the session alone, outside the person's view, like the notices above it.
  const apps = $("[data-ok-apps-section]");
  if (apps) import("./apps.js").then((module) => module.mountApps({ section: apps, host: $("[data-ok-apps]"), session })).catch(() => { /* Inicio works without it */ });
  // What the applications said about the person's clients, only where the installation shows it.
  if (session.capabilities?.eventos_avisos === true) import("./client-notices.js").then((module) => module.mountClientNotices({ section: $("[data-ok-client-notices]"), list: $("[data-ok-client-notices-list]") })).catch(() => { /* Inicio works without it */ });
  // Who has no confirmed role yet is told so, with the way to propose one; the owner always has one.
  if (!session.user.role && !session.user.is_owner) import("./role-notice.js").then((module) => module.mountRoleNotice({ host: $("[data-ok-role-notice]"), session }), () => { /* Inicio works without it */ });
  // The person's view decides which blocks there are and in what order; without one, today's panel. A block that is
  // not in the view is not mounted, so nothing asks for it.
  // If the script that arranges them does not arrive, today's panel.
  let rows = inicioRows((await activeView()).active);
  if (rows) rows = await import("./inicio-view.js").then((module) => { module.arrangeInicio(rows); return rows; }, () => null);
  const shows = (block) => !rows || rows.some((row) => row.includes(block));
  if (shows("work.today")) mountWork({ host: $("[data-ok-work]"), session, seesPaid, roleNotice: $("[data-ok-role-notice]"), row: $("[data-ok-work-row]") }).load();
  if (shows("work.notices")) mountNotices({ host: $("[data-ok-notices]"), sees }).load();
  // The shortcuts are the first entries of the person's view: they wait for the menu, as the rail does.
  if (shows("quick.access")) mountQuick({ host: $("[data-ok-quick]"), section: $("[data-ok-quick-section]"), items: async () => {
    const [menu, { active }] = await Promise.all([menuReady, activeView()]);
    return quickAccess(menu, active, await toolPathsFor(active));
  } }).load().catch(() => { /* Inicio works without it */ });
  if (shows("org.work")) mountOrg({ host: $("[data-ok-org]"), section: $("[data-ok-org-section]"), sees }).load();
  if (shows("plane.notifications")) mountNotifications({ host: $("[data-ok-notifications]"), section: $("[data-ok-notifications-section]"), count: $("[data-ok-notifications-count]"), all: $("[data-ok-notifications-all]"), session }).load();
  if (shows("ads.clients")) {
    mountInicio({ host: $("[data-ok-clients]"), lede: $("[data-ok-lede]"), fresh: $("[data-ok-fresh]"), toAds: $("[data-ok-clients-ads]") }).load();
    // «Ver todos» leads to Clientes, only when the menu has that entry (menuFor decides it). It stays when
    // Anuncios has no client for the person: the list also holds the clients of the CRM and of Plane.
    const all = $("[data-ok-clients-all]");
    if (all) menuReady.then((menu) => { all.hidden = !menu?.top?.some((item) => item.id === "clients"); });
  }
  if (shows("reception.inbox")) mountInbox({ host: $("[data-ok-inbox]"), count: $("[data-ok-inbox-count]"), session }).load();
}
