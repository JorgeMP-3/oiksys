// OikSys frame v1 · the entry page without a session: which login the BFF offers (/auth/metodos), the page to come
// back to, and the notices the login sends back.
import { pageOfFragment } from "./menu-model.js";
import PAGES from "./pages.js";

// The installed window may have closed before its session ended.
try { navigator.clearAppBadge?.().catch(() => {}); } catch { /* The browser may not allow badges. */ }

const query = new URLSearchParams(location.search);
const say = (id) => { for (const node of document.querySelectorAll("[data-ok-notice]")) node.hidden = node.dataset.okNotice !== id; };
// An old link to a section of the previous home (/#results…) reaches this page with its fragment, which the sign-in would
// lose: the way back is that section's page. A `next` in the address, asked on purpose, comes first.
const next = query.get("next");
const draft = /^\/m\/~draft-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/$/.test(next);
const back = draft || (next && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+(?:\/|\/_key\/)?$/.test(next))
  ? next : pageOfFragment(location.hash, PAGES) ?? "/next/";
const plane = document.querySelector("[data-ok-login-plane]"), own = document.querySelector("[data-ok-login]");
if (plane) plane.href = "/auth/login?" + new URLSearchParams({ next: back });

const notice = query.get("aviso");
if (["sin-vinculo", "segundo-factor", "cuenta-lista", "entrada-sin-acabar"].includes(notice)) say(notice);
// The page this person was in found out that their session had ended (work-frame.js). It is said once.
else try { if (sessionStorage.getItem("ok:ended")) { sessionStorage.removeItem("ok:ended"); say("sesion-terminada"); } } catch { /* private mode */ }

// The emergency link of an administrator (src/auth-oidc/emergency.mjs) carries a code of one use in the fragment. It
// leaves the address and the history before anything else, and goes only in the body of this request.
const [, emergency] = /^#emergencia=([A-Za-z0-9_-]{43})$/.exec(location.hash) ?? [];
if (emergency) {
  history.replaceState(null, "", location.pathname);
  fetch("/auth/callback", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ emergency }) })
    .then((response) => (response.ok ? location.replace("/next/") : say("emergencia-no-valida")), () => say("emergencia-fallida"));
}

// Until the BFF says the own login is open, the only way in is Plane's.
fetch("/auth/metodos", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).then((methods) => {
  if (methods?.propio !== true) return;
  own.href = notice === "segundo-factor" ? "/auth/oidc/login?reauth=1" : "/auth/oidc/login?" + new URLSearchParams({ next: back });
  own.hidden = false;
  if (!plane) return;
  plane.classList.remove("is-primary", "is-lg");
  plane.classList.add("is-quiet");
  if (methods.unico === true) plane.hidden = true;
}).catch(() => {});
