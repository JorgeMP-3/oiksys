// OikSys frame v1 · the page of a guest: the client of a
// project. It reads the session and nothing else: the projects Plane lets them see, the way to connect Plane when it is
// missing, and the way out. No data of the team is asked for here.
import T from "./es.js";
import { el, read } from "./dom.js";
import { guestView } from "./guest-model.js";
import { clearBadge, forget } from "./session.js";
import { sessionProblem, signedOut } from "./session-model.js";

const t = T.guestPage, root = document.querySelector("[data-ok-guest]"), $ = (selector) => root.querySelector(selector);
const title = $("[data-ok-guest-title]"), lede = $("[data-ok-guest-lede]"), status = $("[data-ok-guest-status]");
const connect = $("[data-ok-guest-connect]"), projects = $("[data-ok-guest-projects]"), logout = $("[data-ok-guest-logout]");
let session = null, drawn = null;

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
  // On coming back to the page nothing is put again in the place of what is already there: somebody may be pressing it.
  const now = JSON.stringify([view, session.user.display_name]);
  if (now === drawn) return;
  drawn = now;
  // With no project there is nothing to open and nothing for the guide to explain. Before Plane is connected nobody knows yet.
  const none = view.kind === "ready" && !view.projects.length;
  const words = view.kind !== "ready" ? t[view.kind] : !none ? t : view.connect ? { title: t.title, lede: "" } : t.empty;
  // Without Plane there is no project to name: the page says whose account it is.
  title.textContent = view.kind === "alone" && session.user.display_name ? T.local.greeting(session.user.display_name) : words.title;
  lede.textContent = words.lede ?? words.text;
  status.textContent = "";
  for (const part of root.querySelectorAll("[data-ok-guest-part]")) part.hidden = view.kind !== "ready" || none;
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

// Another person has signed in, or this one has signed out in another tab: nothing of theirs stays here. The rule and the
// note are those of every page of the frame (guard, in work-frame.js).
const WHO = "ok:person", AWAY = 60_000;
const whose = () => { try { return localStorage.getItem(WHO) ?? ""; } catch { return null; } };
const sign = (id) => { try { localStorage.setItem(WHO, id); } catch { /* private mode: it is asked on coming back */ } };
const leave = () => { clearBadge(); document.body.hidden = true; location.reload(); };
const stage = $("#ok-main"), unread = () => stop(T.frame.down, el("a", { class: "ok-btn", href: location.href, text: T.frame.retry }));
let known = false, since = 0, timer;
const cover = () => { if (session) stage.style.visibility = "hidden"; };
async function look() {
  const { id } = session.user, hidden = stage.style.visibility === "hidden";
  const now = await read("/auth/session").catch((error) => (sessionProblem(error) === "ended" ? null : session));
  if (now?.user?.id !== id) return leave();
  // What they may see may have changed too.
  if (now !== session) { session = now; try { draw(); } catch { unread(); } } else if (hidden) unread();
  stage.style.visibility = "";
}
addEventListener("storage", (event) => { if (session && event.key === WHO && event.newValue !== session.user.id) leave(); });
for (const [on, what] of [[globalThis, "focus"], [document, "visibilitychange"]]) on.addEventListener(what, () => {
  if (!session) return;
  clearTimeout(timer);
  if (document.hidden) { since ||= Date.now(); timer = setTimeout(cover, AWAY); return; }
  if (known && whose() !== session.user.id) return leave();
  if (!known || (since && Date.now() - since > AWAY)) cover();
  since = 0;
  look();
});

logout.addEventListener("click", async () => {
  logout.disabled = true;
  const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "x-csrf-token": session?.csrf_token ?? "" } }).catch(() => null);
  if (signedOut(response)) {
    clearBadge();
    sign("");
    return location.replace("/");
  }
  logout.disabled = false;
  status.textContent = T.frame.logoutFailed;
});
// After signing out, «Back» brings the page the browser kept: it is asked again, never shown as it was.
addEventListener("pageshow", (event) => { if (event.persisted) location.reload(); });

// A guest has no team list, even if a member last used this computer.
clearBadge();
try {
  session = await read("/auth/session", { timeout: 65_000 });
  sign(session.user.id);
  forget(session.user.id);
  known = whose() === session.user.id;
  draw();
} catch (error) {
  sessionProblem(error) === "ended" ? ended() : unread();
}
