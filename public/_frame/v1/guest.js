// OikSys frame v1 · the page of a guest (docs/contracts/oiksys-frame-v1.md, «The page of a guest»): the client of a
// project. It reads the session and nothing else: the projects Plane lets them see, the way to connect Plane when it is
// missing, and the way out. No data of the team is asked for here.
import T from "./es.js";
import { el, read } from "./dom.js";
import { guestView } from "./guest-model.js";
import { sessionProblem, signedOut } from "./session-model.js";

const t = T.guestPage, root = document.querySelector("[data-ok-guest]"), $ = (selector) => root.querySelector(selector);
const title = $("[data-ok-guest-title]"), lede = $("[data-ok-guest-lede]"), status = $("[data-ok-guest-status]");
const connect = $("[data-ok-guest-connect]"), projects = $("[data-ok-guest-projects]"), logout = $("[data-ok-guest-logout]");
let session = null;

// In the place of everything else: the session is not there, or it could not be asked.
function stop([heading, text], action) {
  session = null;
  logout.hidden = true;
  projects.replaceChildren();
  $("#ok-main").replaceChildren(el("div", { class: "ok-state", role: "alert" }, el("b", { text: heading }), text && el("p", { text }), action));
}
const ended = () => stop([T.frame.noSession], el("a", { class: "ok-btn is-primary", href: "/", text: T.frame.again }));

function draw() {
  const view = guestView(session, { plane: root.dataset.okPlane, path: location.pathname });
  // Someone of the team who gets here (their role in Plane has just changed) goes to their own Inicio.
  if (view.kind === "team") return location.replace("/");
  const words = view.kind === "ready" ? t : t[view.kind];
  // Without Plane there is no project to name: the page says whose account it is.
  title.textContent = view.kind === "alone" && session.user.display_name ? T.local.greeting(session.user.display_name) : words.title;
  lede.textContent = words.lede ?? words.text;
  status.textContent = view.kind === "ready" && !view.projects.length ? t.none : "";
  for (const part of root.querySelectorAll("[data-ok-guest-part]")) part.hidden = view.kind !== "ready" || (part.dataset.okGuestPart === "projects" && !view.projects.length);
  connect.hidden = !view.connect;
  if (view.connect) {
    const said = view.kind === "ready" ? t.connect[view.failed ? "failed" : "first"] : null;
    connect.replaceChildren(...[said && el("h2", { class: "ok-h2", text: said[0] }), said && el("p", { text: said[1] }),
      el("p", {}, el("a", { class: "ok-btn is-primary", href: view.connect, text: T.planeLink.connect }))].filter(Boolean));
  }
  projects.replaceChildren(...view.projects.map((project) => el("article", { class: "ok-card ok-block" }, el("h3", { class: "ok-item-title", text: project.name }),
    project.href && el("p", {}, el("a", { class: "ok-btn is-sm", href: project.href, "aria-label": t.openNamed(project.name), text: t.open })))));
  logout.disabled = false;
}

logout.addEventListener("click", async () => {
  logout.disabled = true;
  const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "x-csrf-token": session?.csrf_token ?? "" } }).catch(() => null);
  if (signedOut(response)) return location.replace("/");
  logout.disabled = false;
  status.textContent = T.frame.logoutFailed;
});
// After signing out, «Back» brings the page the browser kept: it is asked again, never shown as it was.
addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });

try {
  session = await read("/auth/session", { timeout: 65_000 });
  draw();
} catch (error) {
  sessionProblem(error) === "ended" ? ended() : stop(T.frame.down, el("a", { class: "ok-btn", href: location.href, text: T.frame.retry }));
}
