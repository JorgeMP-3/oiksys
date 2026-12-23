// OikSys frame v1 · the new frame's rail on a page that still links the v1 shell: a module whose release does not
// link /_frame/v1/mount.js yet (docs/contracts/oiksys-frame-v1.md, «The bridge»). /_shell/v1/shell.js calls
// bridge(host) instead of painting the v1 rail when this browser is using the new frame (FRAME_MARK, kept by
// shell.js) and the frame is on. The module's own content, styles and release are untouched: only the rail beside
// it changes. It asks for one stylesheet, /_frame/v1/bridge.all.css (src/build.mjs).
import { startFrame } from "./shell.js";
import { pre } from "./pre-run.js";

const here = new URL("./", import.meta.url), root = document.documentElement;
// What the bridge and pre.js write on <html> and <body>, to put it back if the rail cannot be put whole.
const ROOT_STATE = ["okLook", "okThemeDefault", "okTheme", "okMode", "theme"], BODY_STATE = ["okCurrent", "okIssues"];
const SEARCH_MARK = "ok:search";
const added = [];
const sheet = (file) => new Promise((resolve, reject) => {
  const node = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL(file, here).href });
  node.onload = resolve;
  node.onerror = () => reject(new Error("bridge_asset"));
  added.push(node);
  document.head.append(node);
});

/**
 * Puts the new rail in the place of the v1 rail. What can be asked is asked before the page is touched, and what
 * fails afterwards is taken back: when it rejects, the page is as it was and the caller paints the v1 rail.
 * @param {Element} host  the module's [data-oiksys-shell] element
 */
export async function bridge(host) {
  const ask = (url, options) => fetch(url, { credentials: "same-origin", cache: "no-store", ...options });
  // The person is of the team, and the markup of the rail is the build's own, same origin (whether the frame is on
  // in this installation was asked by the caller before this file was requested). Two small requests at once,
  // after the module's own content is already on screen: this script is a module, so nothing here holds it back.
  const [manifest, session] = await Promise.all([ask(new URL("frame.json", here)), ask("/auth/session")]);
  if (!manifest.ok || !session.ok) throw new Error("bridge_off");
  const frame = await manifest.json(), person = await session.json();
  if (frame.version !== 1 || !person.user || person.user.is_guest) throw new Error("bridge_off");
  // Whether search is on is remembered in this browser, so the next bridged page keeps the place of the bar from its
  // first paint (the v1 pre.js reads it; src/frame-first-paint.mjs). Off: forgotten, and this page gives the place back.
  const searching = person.search === true;
  try { searching ? localStorage.setItem(SEARCH_MARK, "1") : localStorage.removeItem(SEARCH_MARK); } catch { /* private mode */ }
  if (!searching) delete root.dataset.okSearchBar;
  // From here the page is touched. What it was is kept, so that a failure at any step (an asset that does not load,
  // markup that cannot be put, a frame that does not start) leaves it exactly as it was, and the caller paints the
  // v1 rail alone: half a rail, or two, is worse than the v1 rail.
  const body = document.body, main = host.querySelector(":scope > .ox-main") ?? host;
  const shell = document.createElement("div"), notices = document.createElement("div");
  const stored = () => { try { return localStorage.getItem("theme"); } catch { return null; } };
  const was = { root: ROOT_STATE.map((key) => [key, root.dataset[key]]), body: BODY_STATE.map((key) => [key, body.dataset[key]]), theme: stored(), api: globalThis.oiksysTheme };
  const starting = new AbortController();
  const put = (dataset, pairs) => { for (const [key, value] of pairs) value === undefined ? delete dataset[key] : (dataset[key] = value); };
  function undo() {
    starting.abort();
    for (const node of [shell, notices, ...added.splice(0)]) node.remove();
    main.classList.remove("ok-main");
    host.removeAttribute("data-ok-bridge");
    // pre.js cannot be un-run by removing its element: it gives the way to take it back.
    if (globalThis.oiksysTheme !== was.api) globalThis.oiksysTheme?.release?.();
    put(root.dataset, was.root);
    put(body.dataset, was.body);
    try { was.theme === null ? localStorage.removeItem("theme") : localStorage.setItem("theme", was.theme); } catch { /* private mode */ }
  }
  try {
    // One stylesheet (tokens, components and the bridge's own rules), then theme and mode as on the pages of the
    // frame: pre.js, with the installation's default theme, is inside this file and runs here, not as a request.
    await sheet("bridge.all.css");
    // The v1 pre.js already ran it before the first paint (the build puts it there too); an older copy of that
    // file, kept by the browser, did not.
    if (!globalThis.oiksysTheme) pre();
    // The look of the module's content (the first-paint block of the v1 shell.css) is keyed on this; the v1 pre.js
    // set it with the mark, and an older copy of it did not.
    root.dataset.okLook = "next";
    shell.className = "ok ok-bridge";
    shell.insertAdjacentHTML("afterbegin", frame.rail + frame.top);
    // Where the frame says that the session ended or that it cannot be checked, above the module's content.
    notices.className = "ok ok-bridge-notice";
    notices.id = "ok-main";
    notices.setAttribute("data-ok-frame", "");
    main.classList.add("ok-main");
    main.prepend(notices);
    host.prepend(shell);
    host.setAttribute("data-ok-bridge", "");
    // The module's own content follows the same light or dark: now, on its next load and every time the frame
    // changes it while the page is open (the person's choice in the rail, or the system with the mode «sistema»).
    const follow = () => {
      root.dataset.theme = root.dataset.okMode;
      try { localStorage.setItem("theme", root.dataset.okMode); } catch { /* private mode */ }
    };
    follow();
    document.addEventListener("oiksys:theme", follow, { signal: starting.signal });
    // The entry of the menu this page belongs to: what the page says for the frame, or else its v1 module.
    body.dataset.okCurrent = body.dataset.okCurrent ?? body.dataset.oiksysModule ?? "";
    body.dataset.okIssues = frame.issues ? "1" : "0";
    await startFrame({ session: person, signal: starting.signal });
  } catch (error) {
    undo();
    throw error;
  }
}
