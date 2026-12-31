// OikSys frame v1 · the frame around a page the portal did not write: a module or a team tool
// (docs/contracts/oiksys-frame-v1.md, «A page of a module»). The page leaves
//   <body class="ok"><main data-ok-frame data-ok-current="ads">…its content…</main></body>
// and this script puts around that content the menu, the band and the tabs of the pages of the portal, which the server
// writes for whoever is signed in (module.html, src/render-layout.mjs), and starts the same work-frame.js. Changing the
// frame does not rebuild the module, and the module does not bundle it.
import { adopt, changed, data, startFrame } from "./work-frame.js";

const host = document.querySelector("[data-ok-frame]"), here = new URL("./", import.meta.url);

// pre.js did not arrive, and it is what gives the theme and says that the script of the module is lost: it is asked for once more, and
// what fails meanwhile waits for it. The scripts of a page fail in their order, and this one is before those of the module.
if (!globalThis.oiksysTheme) {
  const lost = globalThis.oiksysLost = [];
  addEventListener("error", (event) => lost.push(event), true);
  document.head.append(Object.assign(document.createElement("script"), { src: "/_frame/v1/pre.js" }));
}

/** The look of the frame, before the sheets of the module: those go last. */
const sheet = (file) => new Promise((resolve, reject) => {
  const node = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL(file, here).href, onload: resolve, onerror: reject });
  const base = document.querySelector('link[rel="stylesheet"][href*="/_frame/v1/frame.css"]');
  base ? base.after(node) : document.head.prepend(node);
});

/** The frame as the server writes it now for whoever is signed in. The error carries the status of what is not a frame. */
async function read(response) {
  const page = response.ok && !response.redirected ? new DOMParser().parseFromString(await response.text(), "text/html") : null;
  if (!page?.querySelector(".ok-frame")) throw Object.assign(new Error("frame_unavailable"), { status: response.status });
  return page;
}
async function ask() {
  const asked = new URL("module.html", here);
  asked.search = new URLSearchParams({ current: host.dataset.okCurrent ?? "", at: location.pathname });
  return read(await fetch(asked, { credentials: "same-origin", cache: "no-store" }));
}
/** pre.js asked for it before anything was painted, and only knew the address: the page may say that it is of another entry. */
async function first() {
  const answer = await globalThis.oiksysFrame, page = answer && await read(answer), named = host.dataset.okCurrent;
  return page && (!named || named === page.body.dataset.okCurrent) ? page : ask();
}

// Before the tabs there was nothing at the foot of a phone, and a module may keep something of its own there while its page goes by:
// what sends a form, or what has just been done. It goes over the tabs, and so the space for the bar of the phone is theirs. What it
// keeps at the top goes under the band, which is lower where the phone has its clock over the page. In a dialog, and on a wide
// screen, `--ok-foot` and `--ok-over` are 0 (work.css) and everything is as the module wrote it.
const HOME = /env\(safe-area-inset-bottom[^)]*\)/g;
function inSight(rules) {
  for (const rule of rules) {
    if (rule.cssRules?.length) inSight(rule.cssRules);
    const style = rule.style, sticky = style?.position === "sticky", fixed = style?.position === "fixed";
    if (!sticky && !fixed) continue;
    const at = (side) => { const value = style.getPropertyValue(side); return value === "auto" ? "" : value; }, top = at("top"), foot = at("bottom");
    const change = (name, value) => style.setProperty(name, value, style.getPropertyPriority(name));
    if (sticky && top) change("top", `calc(${top} + var(--ok-over, 0px))`);
    // What covers the whole window goes from one side to the other, and is not at its foot.
    if (!foot || (fixed && top)) continue;
    change("bottom", `calc(${foot} + var(--ok-foot, 0px))`);
    for (const name of ["padding", "padding-bottom"]) {
      const value = style.getPropertyValue(name), room = value.replace(HOME, (own) => `max(0px, ${own} - var(--ok-foot, 0px))`);
      if (room !== value) change(name, room);
    }
  }
}
function makeRoom() {
  for (const own of document.styleSheets) {
    if (own.href && new URL(own.href).pathname.startsWith("/_frame/")) continue;
    // One of another site cannot be read, and none of a module is.
    try { inSight(own.cssRules); } catch { /* as it was */ }
  }
}

async function mount() {
  if (!host || document.querySelector(".ok-frame")) return;
  const [page] = await Promise.all([first(), sheet("work.css")]), frame = page.querySelector(".ok-frame"), title = frame.querySelector(".ok-band-title");
  // An entry that is not in the menu of this person has no name there: the page says its own.
  title.textContent ||= document.title.split(" · ")[0];
  const named = frame.querySelector(".ok-topnav-here > a");
  if (named) named.textContent ||= title.textContent;
  // One that is laid out up to the edges of the window has no sheet, and says what goes under the bar (oiksys-frame-v1.md, «The bar around it»).
  if (host.hasAttribute("data-ok-wide")) frame.classList.remove("is-sheet");
  if (["hero", "hero-whole"].includes(host.dataset.okGround)) frame.querySelector(".ok-topbar").dataset.okGround = host.dataset.okGround;
  makeRoom();
  Object.assign(document.body.dataset, page.body.dataset);
  document.body.classList.add("ok-work");
  host.replaceWith(frame);
  frame.querySelector(".ok-stage").replaceChildren(host);
  host.classList.add("ok-sheet");
  host.id ||= "ok-main";
  frame.querySelector(".ok-skip").hash = host.id;
  if (!host.hasAttribute("tabindex")) host.tabIndex = -1;
  // The band has the title. The same one in the content is only for whoever listens to the page; another one is seen. It is said on
  // the host, which stays: a module that paints itself again measures where everything is before anybody can look at its title.
  const said = () => { const own = host.querySelector(".ok-ph h1"); if (own) host.toggleAttribute("data-ok-titled", own.textContent.trim() === title.textContent.trim()); };
  new MutationObserver(said).observe(host, { childList: true, characterData: true, subtree: true });
  said();
  adopt(page);
  startFrame({ back });
}

// What the server writes in the menu of somebody, wherever it is, without the content, which is of the module.
const WRITTEN = [".ok-topnav", ".ok-topbar-now", ".ok-who.is-bar", ".ok-who.is-top", ".ok-topbar-me .ok-agent-menu", ".ok-crown .ok-agent-menu"];
const mine = () => (data.catalogue ?? []).some((group) => group.items.some((item) => item.id === document.body.dataset.okCurrent));
/**
 * Somebody comes back, and it is still theirs: the menu they have now, in its place. What they were writing in the module stays.
 * When this module is not for them any more, the page is asked again, and whoever serves it says so.
 */
async function back() {
  const page = await ask().catch((error) => { if (error.status === 403) location.reload(); return null; });
  if (!page || !changed(page)) return;
  const had = mine();
  for (const place of WRITTEN) document.querySelector(place)?.replaceChildren(...page.querySelector(place)?.childNodes ?? []);
  document.dispatchEvent(new Event("oiksys:theme"));
  adopt(page);
  if (had && !mine()) location.reload();
}

// Without the frame the module keeps working: its content does not depend on it.
mount().catch((error) => {
  if (!host) return;
  // A guest has no menu: their page is another.
  if (error.status === 403) return location.replace("/");
  host.setAttribute("data-ok-frame-error", "");
  const link = document.createElement("a");
  link.className = "ok-link";
  link.href = "/";
  link.textContent = "Ir a Inicio";
  host.prepend(link);
  // A module that paints itself after this takes away what it finds in its place.
  new MutationObserver(() => link.isConnected || host.prepend(link)).observe(host, { childList: true });
});
