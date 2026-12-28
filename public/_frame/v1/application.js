// OikSys frame v1 · the page of an installed application: the frame of every page and, in the place of its content, the
// application, in a frame of the browser with an origin of its own (docs/application-barrier.md). Somebody unknown wrote
// what is in there. Nothing it says is believed: it can move inside its own addresses, ask for the page of a client, leave
// a note for itself and say that something is wrong, which is then asked of the portal. One that goes out to a program
// (oiksys.way-out.v1) can also ask for the page of its key and for an address of that program.
import { ask } from "./session.js";
import { drafts, ended, startFrame } from "./work-frame.js";
import T from "./es-work.js";

const place = document.querySelector("[data-ok-application]");
const { okApplication: path, okId: id, okDoor: door, okSandbox: sandbox, okTitle: title, okOutside: outside = "" } = place.dataset;
const LONGEST = 2000, NOTES = 25_000, CLIENT = /^\/next\/clientes\/(?:\?cliente=cl_[0-9a-hjkmnp-tv-z]{26})?$/;
// The page where a person puts their key is of OikSys and never in the frame. So nothing of an application is seen with that address above it.
const KEY = `/${path}/_key/`, OF_KEY = /^\/[^/]+\/_key(?:\/|$)/i;
const here = () => location.pathname + location.search + location.hash;
// The look goes in the name of the frame, which its first script reads before anything is painted (oiksys-frame.v1, «The bridge»).
function look() {
  const { okTheme: theme, okMode: mode } = document.documentElement.dataset, right = /^[a-z]{1,32}$/.test(theme ?? "") && /^(light|dark)$/.test(mode ?? "");
  return { theme, mode, name: right ? `ok:frame=next;theme=${theme};mode=${mode}` : "" };
}
// What the application notes for itself, while this tab is open: with what this person has half written, and it goes with it.
const NOTED = "app:" + path;
const noted = () => { try { return JSON.parse(drafts.get(NOTED)) ?? {}; } catch { return {}; } };
function keep(notes) {
  const text = notes && typeof notes === "object" ? JSON.stringify(notes) : "";
  if (text.length > 1 && text.length <= NOTES) drafts.set(NOTED, text === "{}" ? "" : text);
}

/** An address of this application, as the browser would write it, or null. */
function own(at) {
  if (typeof at !== "string" || at.length > LONGEST || !at.startsWith(`/${path}/`)) return null;
  const url = new URL(at, location.origin);
  return url.origin === location.origin && url.pathname.startsWith(`/${path}/`) && !/%|\/\//.test(url.pathname) && !OF_KEY.test(url.pathname) ? url.pathname + url.search + url.hash : null;
}

/**
 * Where an application may take this tab, out of its own addresses, or null. Outside, only what begins with the address that
 * whoever installed it accepted, which the server wrote in this page: `to` is read as the browser would, and nothing in it goes up.
 */
function wayTo(to) {
  if (typeof to !== "string" || to.length > LONGEST) return null;
  if (CLIENT.test(to) || (outside && to === KEY)) return to;
  if (!outside || !URL.canParse(to)) return null;
  const url = new URL(to), accepted = new URL(outside), folder = accepted.pathname.replace(/\/$/, "");
  return url.origin === accepted.origin && !url.username && !url.password && (url.pathname === folder || url.pathname.startsWith(folder + "/")) && !/\.\.|%(?:2e|2f|5c)/i.test(url.pathname) ? url.href : null;
}

let frame = null;
// `page`, the document that is in the frame; `next`, the place it was asked to go to, until it arrives.
let page = null, next = null;

function open() {
  frame = document.createElement("iframe");
  const kept = { at: here(), state: history.state?.state ?? null, notes: noted() };
  frame.name = `${look().name};kept=${encodeURIComponent(JSON.stringify(kept))}`;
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
const go = (at) => { next = { at }; frame.contentWindow.location.replace(door + at); };
function arrived(at, by) {
  // The same place, opened again, has what was kept with it.
  const step = next && at !== here(), state = at === here() ? history.state?.state ?? null : null;
  page = by;
  next = null;
  write(step ? "pushState" : "replaceState", at, state);
}
let asking = null;

addEventListener("message", ({ source, data }) => {
  if (!frame || source !== frame.contentWindow || typeof data?.oiksys !== "string") return;
  const at = own(data.at), { oiksys: what, state = null } = data;
  if (what === "look" || what === "down") return wrong(what);
  if (what === "denied") return location.replace(`/_shell/sin-acceso/${id}/`);
  // However many times it says it, the portal is asked once and then left alone for a while.
  if (what === "ended") return void (asking ??= ended().finally(() => setTimeout(() => { asking = null; }, 5000)));
  if (what === "keep") return page && data.page === page ? keep(data.notes) : undefined;
  // In this same tab: a new one, opened by a page that nobody has touched, is what a phone refuses.
  if (what === "open") { const to = wayTo(data.at); return to ? location.assign(to) : undefined; }
  if (!at) return;
  if (what === "here") { arrived(at, String(data.page)); frame.contentWindow.postMessage({ oiksys: "look", ...look() }, "*"); }
  else if (data.page !== page) return;
  else if (what === "go") go(at);
  else if (what === "push" || (what === "stay" && (at !== here() || state !== (history.state?.state ?? null)))) write(what === "push" ? "pushState" : "replaceState", at, state);
});

addEventListener("popstate", ({ state }) => {
  const at = own(here());
  if (!frame || !at) return;
  // The same document moves by itself, as with its own history. Another one is opened, with what was kept with its place.
  if (state?.application === path && state.page && state.page === page) frame.contentWindow.postMessage({ oiksys: "show", at, state: state.state }, "*");
  else open();
});

document.addEventListener("oiksys:theme", () => frame?.contentWindow.postMessage({ oiksys: "look", ...look() }, "*"));

/** Something did not come. Only the portal says whether it is the session, the permission or the application. */
async function wrong(what) {
  frame.remove();
  frame = null;
  if (await ended()) return;
  const answer = await ask(location.pathname).catch(() => null);
  if (answer?.status === 403 || answer?.redirected) return location.reload();
  const { title: named, text } = T.application[what], make = (tag, more, ...inside) => { const node = Object.assign(document.createElement(tag), more); node.append(...inside); return node; };
  const again = make("button", { type: "button", className: "ok-btn" }, T.retry), said = make("div", { className: "ok-none" }, make("b", {}, named(title)), make("p", {}, text), make("div", { className: "ok-none-do" }, again));
  said.setAttribute("role", "status");
  again.addEventListener("click", open);
  document.querySelector(".ok-stage").replaceChildren(said);
}

startFrame();
open();
