// OikSys frame v1 · the entry page without a session (#946). Same rules as today's entry (/app.js): which login
// the BFF offers (/auth/metodos), the page to come back to, and the notices the login sends back.
import { pageOfFragment } from "./menu-model.js";
import PAGES, { TRAY_ALL_QUERY } from "./pages.js";

const query = new URLSearchParams(location.search);
// An old link to a section of the v1 home (/#results…) reaches this page with its fragment, which the sign-in would
// lose: the way back is that section's page. A `next` in the address, asked on purpose, comes first.
const next = query.get("next");
const back = next === PAGES.tray + TRAY_ALL_QUERY || (next && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/.test(next))
  ? next : pageOfFragment(location.hash, PAGES) ?? "/next/";
const plane = document.querySelector("[data-ok-login-plane]"), own = document.querySelector("[data-ok-login]");
if (plane) plane.href = "/auth/login?" + new URLSearchParams({ next: back });

const notice = query.get("aviso");
if (["sin-vinculo", "segundo-factor", "cuenta-lista"].includes(notice)) document.querySelector(`[data-ok-notice="${notice}"]`)?.removeAttribute("hidden");

// Until the BFF says the own login is open, the only way in is Plane's, as on today's entry.
fetch("/auth/metodos", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((methods) => {
  if (methods?.propio !== true) return;
  own.href = notice === "segundo-factor" ? "/auth/oidc/login?reauth=1" : "/auth/oidc/login?" + new URLSearchParams({ next: back });
  own.hidden = false;
  if (!plane) return;
  plane.classList.remove("is-primary", "is-lg");
  plane.classList.add("is-quiet");
  if (methods.unico === true) plane.hidden = true;
}).catch(() => {});
