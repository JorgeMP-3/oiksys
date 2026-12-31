// OikSys frame v1 · theme and mode before the first paint (docs/contracts/oiksys-frame-v1.md).
// Classic script in <head>, before the stylesheets. The person's choice lives in this browser; without one,
// the theme is the installation's default (<html data-ok-theme-default>) and the mode follows the system.
// And the rest of the address a session ended at (session.js): the sign-in only brings back its path.
// On a page of a module, its frame is asked for from here (mount.js). And a page whose script does not arrive says so, of a module or of the portal.
(() => {
  const THEMES = ["oiksys", "company"];
  const MODES = ["light", "dark"];
  const root = document.documentElement;
  const system = matchMedia("(prefers-color-scheme: dark)");
  const read = (key) => { try { return localStorage.getItem(key); } catch { return null; } };
  const write = (key, value) => { try { value ? localStorage.setItem(key, value) : localStorage.removeItem(key); } catch { /* private mode */ } };
  const known = (list, value) => (list.includes(value) ? value : null);
  // The choice of this document. Storage only makes it last: where it is blocked, a choice still applies until reload.
  const choice = { theme: known(THEMES, read("ok:theme")), mode: known(MODES, read("ok:mode")) };
  const chosen = () => ({ ...choice });
  function apply() {
    const { theme, mode } = choice;
    const fallback = THEMES.includes(root.dataset.okThemeDefault) ? root.dataset.okThemeDefault : THEMES[0];
    root.dataset.okTheme = theme ?? fallback;
    root.dataset.okMode = mode ?? (system.matches ? "dark" : "light");
    // Update the profile switches after both user and system theme changes.
    if (typeof document.dispatchEvent === "function") document.dispatchEvent(new Event("oiksys:theme"));
  }
  apply();
  system.addEventListener("change", apply);
  globalThis.oiksysTheme = {
    themes: THEMES,
    get: () => ({ theme: root.dataset.okTheme, mode: root.dataset.okMode, chosen: chosen() }),
    // set({ theme: "company" }), set({ mode: "dark" }); null goes back to the default or to the system.
    set(next = {}) {
      if ("theme" in next) write("ok:theme", (choice.theme = known(THEMES, next.theme)));
      if ("mode" in next) write("ok:mode", (choice.mode = known(MODES, next.mode)));
      apply();
      return this.get();
    },
  };
  try {
    const place = JSON.parse(sessionStorage.getItem("ok:place"));
    if (place?.path === location.pathname && !location.search && !location.hash) history.replaceState(null, "", place.path + place.rest);
  } catch { /* private mode, or nothing kept */ }
  // A link without a version is of a page that the portal did not write: the one of a module. Its frame is asked for now, and not
  // when mount.js arrives, so that it is there when something is first painted.
  const own = document.currentScript?.getAttribute("src") ?? "", module = own === "/_frame/v1/pre.js";
  if (module) globalThis.oiksysFrame = fetch(`/_frame/v1/module.html?${new URLSearchParams({ at: location.pathname })}`, { credentials: "same-origin", cache: "no-store" }).catch(() => null);
  if (own.startsWith("/_frame/v1/pre.js")) {
    // The script of the page, or one that it imports, did not arrive: nobody fills it. The browser says it on its tag, and never of
    // one that is only slow. Without mount.js or frame-link.js a module does open, and they have their own way back.
    // A page of the portal has one place that its script fills, with nothing in it or with what says that it is on its way. One that the
    // server writes whole has none, and says nothing: it can be read.
    const FILLED = ".ok-app-root, [data-ok-gallery-body], [data-ok-guest-status]";
    const WORDS = { lost: "No se ha podido cargar esta página.", still: "Todavía no se puede cargar. Prueba otra vez dentro de un momento.", retry: "Reintentar" };
    let over = false, frameless = false;
    const missing = new Set();
    document.addEventListener("oiksys:session-ended", () => { over = true; });
    const lost = ({ target }) => {
      if (target?.localName === "link" && target.rel === "modulepreload") missing.add(target.href);
      if (target?.localName !== "script" || target.type !== "module") return;
      const file = new URL(target.src).pathname;
      if (file === "/_frame/v1/mount.js") frameless = true;
      const host = document.querySelector(module ? "[data-ok-frame]" : FILLED), ours = (node) => node.matches?.("[data-ok-lost], a.ok-link");
      if (over || !host || module && (/^\/_frame\/|\/frame-link\.js$/.test(file) || [...host.children].some((node) => !node.matches("a.ok-link")) || host.querySelector("[data-ok-lost]"))) return;
      const make = (tag, more, ...children) => { const node = Object.assign(document.createElement(tag), more); node.append(...children); return node; };
      const line = make("p", {}, WORDS.lost), button = make("button", { type: "button", className: "ok-btn is-primary" }, WORDS.retry), box = make("div", { className: "ok-state" }, line, button);
      box.dataset.okLost = "";
      box.setAttribute("role", "alert");
      button.addEventListener("click", async () => {
        button.disabled = true;
        // Without network, loading the page again would leave the person with the one of the browser: first it is seen whether it arrives.
        // Any other refusal, as that of a session that ended, is said by whoever serves the page.
        // Safari keeps a file that the page named beforehand (src/frame-preload.mjs) as lost, and does not ask for it again however many
        // times the page is loaded: it is asked for here. With «no-store», what it keeps would stay as it was.
        const ask = (file, more) => fetch(file, { credentials: "same-origin", signal: AbortSignal.timeout(15_000), ...more }).catch(() => null);
        const answers = await Promise.all([ask(target.src, { cache: "no-store" }), ...Array.from(missing, (file) => ask(file))]);
        if (answers.every((answer) => answer && answer.status < 500)) return location.reload();
        line.textContent = WORDS.still;
        button.disabled = false;
        button.focus();
      });
      if (!module) {
        // As those pages say that something could not be read (`empty`, work-controls.js): their place has no margin of its own.
        if (host.matches(".ok-app-root")) box.className = "ok-none";
        host.removeAttribute("aria-busy");
        return host.localName === "p" ? host.replaceWith(box) : host.replaceChildren(box);
      }
      // What the module paints, if it arrives after all, takes its place.
      new MutationObserver((changes, watch) => { if (changes.some(({ addedNodes }) => [...addedNodes].some((node) => !ours(node)))) { box.remove(); watch.disconnect(); } }).observe(host, { childList: true });
      host.removeAttribute("aria-busy");
      host.append(box);
      const home = document.querySelector("[data-frame-home]");
      if (frameless && home) home.hidden = false;
    };
    // What was lost before this file came, when mount.js had to ask for it again.
    (globalThis.oiksysLost ?? []).forEach(lost);
    addEventListener("error", lost, true);
  }
})();
