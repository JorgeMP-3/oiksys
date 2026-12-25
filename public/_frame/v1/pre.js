// OikSys frame v1 · theme and mode before the first paint (docs/contracts/oiksys-frame-v1.md).
// Classic script in <head>, before the stylesheets. The person's choice lives in this browser; without one,
// the theme is the installation's default (<html data-ok-theme-default>) and the mode follows the system.
// And the rest of the address a session ended at (session.js): the sign-in only brings back its path.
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
    // Whoever shows the choice (the switches of Mi perfil) re-marks on this, however the change came.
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
})();
