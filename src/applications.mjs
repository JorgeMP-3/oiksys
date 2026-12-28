// The barrier around an installed application (docs/application-barrier.md). Somebody unknown wrote it, and its page is
// seen inside the portal, so everything of it stays behind a door: an address that belongs to one session and one
// application, /_app/<door>/, whose documents the browser opens with an origin of their own. They get no cookie, no
// storage and no other address of this house. The page at /<path>/ is always the portal's: the menu and a frame with
// that door in it. What the proxy does with each answer (deploy/server/Caddyfile) and what is written here are one
// promise, and tests/application-barrier.test.mjs compares them.
import { INSTALLED } from "./modules.mjs";

export const DOORS = "/_app/";
const BEHIND = /^\/_app\/([A-Za-z0-9_-]{80})(\/.*)$/;
const PATHS = new Map([...INSTALLED.values()].filter(app => app.page).map(app => [app.path ?? app.id, app]));

/** What a request through a door asks for: the door, and the address as the application knows it. Null if it is not one. */
export function throughDoor(uri) {
  const [, door, rest] = BEHIND.exec(uri) ?? [];
  return door ? { door, uri: rest } : null;
}

/** The application whose page is at an address of the portal, as it was written. Null if there is none. */
export function applicationAt(written) {
  const [, path, rest] = /^\/([a-z0-9-]+)(\/.*)?$/.exec(written) ?? [], app = PATHS.get(path);
  return app ? { app, path, folder: rest !== undefined } : null;
}

// An address inside an application can bring back whoever signs in on the way to it. Only its own characters: what is
// kept is read again by the browser.
const INSIDE = /^\/[a-z0-9-]+\/(?:[A-Za-z0-9._~-]+\/?)*(?:\?[A-Za-z0-9._~=&%+:,-]*)?$/;
export const placeInside = address => typeof address === "string" && address.length <= 500 && INSIDE.test(address)
  && !/\/\.{1,2}(?:\/|\?|$)/.test(address) && applicationAt(address.split("?", 1)[0]) ? address : null;

// Scripts, forms and downloads. Without `allow-same-origin` its origin is its own; without the rest it opens no window,
// does not move the page it is in and shows no dialog of the browser.
export const SANDBOX = "allow-scripts allow-forms allow-downloads";

/** The policy of everything that comes through a door, also an error. `at`: origin of the portal, then the door. */
export function doorPolicy(at) {
  const origin = new URL(at).origin, shell = `${origin}/_shell/v1/`;
  return ["default-src 'none'", `script-src ${at} ${shell} 'unsafe-inline' 'unsafe-eval' blob:`,
    `style-src ${at} ${shell} ${origin}/styles.css ${origin}/_frame/v1/tokens.css ${origin}/_frame/v1/frame.css 'unsafe-inline'`, `img-src ${at} data: blob:`,
    `font-src ${at} ${origin}/brand/ ${origin}/_frame/v1/fonts/ data:`, `media-src ${at} data: blob:`, `connect-src ${at}`,
    "worker-src blob:", "frame-src 'none'", "object-src 'none'", `form-action ${at}`, `base-uri ${at}`,
    `frame-ancestors ${origin}`, `sandbox ${SANDBOX}`].join("; ");
}

const esc = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
/**
 * Its page of the build, with the application in it. The frame is made by application.js, which knows the look. `outside`: the
 * address of the program it goes out to, that whoever installed it accepted (oiksys.way-out.v1). Without one it opens nothing outside.
 */
export const applicationInFrame = (html, app, door) => html.replaceAll("[[title]]", () => esc(app.label)).replaceAll("[[application]]", () => esc(app.id))
  .replace("<!--ok:box-->", () => `<div class="ok-application" data-ok-application="${esc(app.path ?? app.id)}" data-ok-id="${esc(app.id)}" data-ok-door="${DOORS}${door}" data-ok-sandbox="${SANDBOX}" data-ok-title="${esc(app.label)}"${app.outside ? ` data-ok-outside="${esc(app.outside)}"` : ""}></div>`);

// What a frame is given in place of a page that did not come: the portal refuses it (`look`), or the proxy writes that the
// application does not answer (`down`) or refuses it itself (`denied`). The page around it finds out what has happened: an
// application can say these things too, so they are a question, and what they lead to can hurt nobody.
const inPlace = what => `<!doctype html><meta charset="utf-8"><title>OikSys</title><script>parent.postMessage({ oiksys: "${what}" }, "*")</script>`;
export const REFUSED_PAGE = inPlace("look"), DOWN_PAGE = inPlace("down"), DENIED_PAGE = inPlace("denied");
