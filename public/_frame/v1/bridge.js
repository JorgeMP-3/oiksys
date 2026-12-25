// OikSys frame v1 · the frame's rail on a page of a module that links the shell of the modules (oiksys-shell.v1) and not
// /_frame/v1/mount.js (docs/contracts/oiksys-frame-v1.md, «The bridge»). /_shell/v1/shell.js calls bridge(host). The
// module's own content, styles and release are untouched: the rail goes beside it. Theme and mode are already on <html>
// (pre.js). It asks for one stylesheet, /_frame/v1/bridge.all.css (src/build.mjs).
import { startFrame } from "./shell.js";

const here = new URL("./", import.meta.url), root = document.documentElement;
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
 * Puts the rail beside the module's content, whole or not at all: when it rejects, what it put is gone and the caller
 * leaves the way to Inicio. A session that ended or cannot be read is not a failure of the bridge: the frame says so
 * above the module's content (startFrame).
 * @param {Element} host  the module's [data-oiksys-shell] element
 */
export async function bridge(host) {
  const ask = (url) => fetch(url, { credentials: "same-origin", cache: "no-store" });
  // The markup of the rail is the build's own, same origin. Two small requests at once, after the module's own content
  // is already on screen: this script is a module, so nothing here holds it back.
  const [manifest, session] = await Promise.all([ask(new URL("frame.json", here)), ask("/auth/session").catch(() => null)]);
  if (!manifest.ok) throw new Error("bridge_manifest");
  const frame = await manifest.json(), person = session?.ok ? await session.json().catch(() => null) : null;
  if (frame.version !== 1) throw new Error("bridge_version");
  // Whether search is on is remembered in this browser, so the next page of a module keeps the place of the bar from its
  // first paint (pre.js reads it; src/frame-first-paint.mjs). Off: forgotten, and this page gives the place back.
  const searching = person?.search === true;
  try { searching ? localStorage.setItem(SEARCH_MARK, "1") : localStorage.removeItem(SEARCH_MARK); } catch { /* private mode */ }
  if (!searching) delete root.dataset.okSearchBar;
  const body = document.body, main = host.querySelector(":scope > .ox-main") ?? host;
  const shell = document.createElement("div"), notices = document.createElement("div"), starting = new AbortController();
  try {
    // One stylesheet: tokens, components and the bridge's own rules.
    await sheet("bridge.all.css");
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
    // The entry of the menu this page belongs to: what the page says for the frame, or else its module.
    body.dataset.okCurrent ??= body.dataset.oiksysModule ?? "";
    body.dataset.okIssues = frame.issues ? "1" : "0";
    await startFrame({ session: person ?? undefined, signal: starting.signal });
  } catch (error) {
    // Half a rail is worse than none.
    starting.abort();
    for (const node of [shell, notices, ...added.splice(0)]) node.remove();
    main.classList.remove("ok-main");
    host.removeAttribute("data-ok-bridge");
    throw error;
  }
}
