// OikSys frame v1 · the page of an installed application: the frame of every page and, in the place of its content, the
// application, in a frame of the browser with an origin of its own (docs/application-barrier.md). Somebody unknown wrote
// what is in there. Nothing it says is believed: it can move inside its own addresses, ask for the page of a client and
// say that something is wrong, which is then asked of the portal.
import { ended, startFrame } from "./work-frame.js";
import T from "./es-work.js";

const place = document.querySelector("[data-ok-application]");
const { okApplication: path, okDoor: door, okSandbox: sandbox, okTitle: title } = place.dataset;
const LONGEST = 2000, CLIENT = /^\/next\/clientes\/\?cliente=cl_[0-9a-hjkmnp-tv-z]{26}$/;
const here = () => location.pathname + location.search + location.hash;
const look = () => ({ theme: document.documentElement.dataset.okTheme, mode: document.documentElement.dataset.okMode });

/** An address of this application, as the browser would write it, or null. */
function own(at) {
  if (typeof at !== "string" || at.length > LONGEST || !at.startsWith(`/${path}/`)) return null;
  const url = new URL(at, location.origin);
  return url.origin === location.origin && url.pathname.startsWith(`/${path}/`) && !/%|\/\//.test(url.pathname) ? url.pathname + url.search + url.hash : null;
}

let frame = null;
// `page`, the document that is in the frame; `next`, the place it was asked to go to, until it arrives.
let page = null, next = null;

function open() {
  frame = document.createElement("iframe");
  const { theme, mode } = look();
  // The look goes in its name, which its first script reads before anything is painted (oiksys-frame.v1, «The bridge»).
  if (/^[a-z]{1,32}$/.test(theme ?? "") && /^(light|dark)$/.test(mode ?? "")) frame.name = `ok:frame=next;theme=${theme};mode=${mode}`;
  Object.assign(frame, { title, referrerPolicy: "no-referrer", src: door + here() });
  frame.setAttribute("sandbox", sandbox);
  // A document that is not a page of the application, or that does not link its script, says nothing.
  frame.addEventListener("load", () => setTimeout(() => { if (next) arrived(next.at, null); }));
  next = null;
  document.querySelector(".ok-stage").replaceChildren(frame);
}

/** The history of this tab is written here and only here. Browsers refuse it to whoever writes too much of it. */
function write(how, at, state = null) {
  try { history[how]({ application: path, at, page, state }, "", at); } catch { /* it stays where it was */ }
}
const go = (at, step) => { next = { at, step }; frame.contentWindow.location.replace(door + at); };
function arrived(at, by) {
  const step = next?.step && at !== here();
  page = by;
  next = null;
  write(step ? "pushState" : "replaceState", at);
}

addEventListener("message", ({ source, data }) => {
  if (!frame || source !== frame.contentWindow || typeof data?.oiksys !== "string") return;
  const at = own(data.at), { oiksys: what, state = null } = data;
  if (what === "look" || what === "down") return wrong(what);
  if (what === "open" && typeof data.at === "string" && CLIENT.test(data.at)) return location.assign(data.at);
  if (!at) return;
  if (what === "here") { arrived(at, String(data.page)); frame.contentWindow.postMessage({ oiksys: "look", ...look() }, "*"); }
  else if (data.page !== page) return;
  else if (what === "go") go(at, true);
  else if (what === "push" || (what === "stay" && (at !== here() || state !== null))) write(what === "push" ? "pushState" : "replaceState", at, state);
});

addEventListener("popstate", ({ state }) => {
  const at = own(here());
  if (!frame || !at) return;
  // The same document moves by itself, as with its own history. Another one is loaded.
  if (state?.application === path && state.page && state.page === page) frame.contentWindow.postMessage({ oiksys: "show", at, state: state.state }, "*");
  else go(at, false);
});

document.addEventListener("oiksys:theme", () => frame?.contentWindow.postMessage({ oiksys: "look", ...look() }, "*"));

/** Something did not come. Only the portal says whether it is the session, the permission or the application. */
async function wrong(what) {
  frame.remove();
  frame = null;
  if (await ended()) return;
  const answer = await fetch(location.pathname, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  if (answer?.status === 403 || answer?.redirected) return location.reload();
  const { title: named, text } = T.application[what], make = (tag, more, ...inside) => { const node = Object.assign(document.createElement(tag), more); node.append(...inside); return node; };
  const again = make("button", { type: "button", className: "ok-btn" }, T.retry), said = make("div", { className: "ok-none" }, make("b", {}, named(title)), make("p", {}, text), make("div", { className: "ok-none-do" }, again));
  said.setAttribute("role", "status");
  again.addEventListener("click", open);
  document.querySelector(".ok-stage").replaceChildren(said);
}

startFrame();
open();
