// OikSys frame v1 · Tools, the gallery: the team tools this person may use, and how to make one.
// One read, the menu's own (GET /api/herramientas/v1); it fails alone, with a retry. Read only. Rules in tools-model.js.
import { session } from "./page.js";
import T from "./es.js";
import { el, read } from "./dom.js";
import { galleryFailure, galleryOf } from "./tools-model.js";

const t = T.gallery, root = session && document.querySelector("[data-ok-gallery]");

if (root) {
  const status = root.querySelector("[data-ok-gallery-status]"), body = root.querySelector("[data-ok-gallery-body]");
  const state = ([title, text], action) => el("div", { class: "ok-state" }, el("b", { text: title }), text && el("p", { text }), action);
  // A tool's name is a heading of the second level, as «Crea la tuya» below: the page has no heading between its
  // title and the list, and a third level there would skip one.
  const card = (tool) => el("li", { class: "ok-card ok-app-card" },
    el("h2", { class: "ok-item-title", text: tool.title }), tool.text && el("p", { text: tool.text }),
    tool.edit && el("p", { class: "ok-meta", text: t.changeHelp }),
    el("div", { class: "ok-app-actions" }, el("a", { class: "ok-btn is-primary is-sm", href: tool.href }, t.open, el("span", { class: "ok-sr", text: " " + tool.title })),
      tool.edit && el("a", { class: "ok-btn is-sm", href: tool.edit, download: true }, t.change, el("span", { class: "ok-sr", text: " " + tool.title }))));
  const show = (node, said) => { body.replaceChildren(node); body.removeAttribute("aria-busy"); status.textContent = said; };

  async function load() {
    body.setAttribute("aria-busy", "true");
    status.textContent = t.loading;
    let gallery;
    try { gallery = galleryOf(await read("/api/herramientas/v1", { timeout: 10_000 })); }
    catch (error) { gallery = { kind: galleryFailure(error) }; }
    if (gallery.kind === "off") return show(state(t.states.off), t.states.off[0]);
    if (gallery.kind !== "ready") {
      const retry = el("button", { class: "ok-btn is-sm", type: "button", text: t.states.retry });
      retry.addEventListener("click", load);
      return show(state(t.states.down, retry), t.states.down[0]);
    }
    if (!gallery.tools.length) return show(state(session.user?.is_guest ? t.states.guest : t.states.none), t.states.none[0]);
    show(el("ul", { class: "ok-grid ok-list", "aria-label": t.listName }, ...gallery.tools.map(card)), t.count(gallery.tools.length));
  }

  // Making a tool is for the team: a guest of a client sees only what they were given.
  const make = root.querySelector("[data-ok-gallery-make]");
  if (make && !session.user?.is_guest) make.hidden = false;
  load();
  // What the team has handed in, for whoever administers a company with a collector. Nobody else asks for it.
  const handed = root.querySelector("[data-ok-handed]");
  if (handed && session.handed_in === true) {
    body.before(handed);
    import("./handed-in.js").then(({ mountHandedIn }) => mountHandedIn(handed, session.csrf_token, load));
  }
}
