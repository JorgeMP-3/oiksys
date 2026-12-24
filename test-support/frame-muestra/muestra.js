// Sample page of the frame (#945): theme and mode switches, the drawer and the dialog. Not shipped.
// ?theme=company&mode=dark forces a palette, for screenshots.
const forced = new URLSearchParams(location.search);
if (forced.has("theme") || forced.has("mode")) globalThis.oiksysTheme.set({ ...(forced.has("theme") && { theme: forced.get("theme") }), ...(forced.has("mode") && { mode: forced.get("mode") }) });

addEventListener("DOMContentLoaded", () => {
  const root = document.documentElement;
  const mark = () => {
    for (const b of document.querySelectorAll("[data-theme]")) b.setAttribute("aria-pressed", String(b.dataset.theme === root.dataset.okTheme));
    for (const b of document.querySelectorAll("[data-mode]")) b.setAttribute("aria-pressed", String(b.dataset.mode === root.dataset.okMode));
  };
  mark();
  // The drawer (narrow screens): focus goes into it, the page behind is inert, Escape closes and focus returns.
  const rail = document.getElementById("ok-rail"), scrim = document.querySelector(".ok-scrim"), opener = document.querySelector("[data-rail-open]"), main = document.querySelector(".ok-main");
  const drawer = (open, { focus = true } = {}) => {
    rail.toggleAttribute("data-open", open); scrim.hidden = !open; main.inert = open; opener.setAttribute("aria-expanded", String(open));
    if (focus) (open ? rail.querySelector("a[href], button") : opener)?.focus();
  };
  // Wider than the drawer's breakpoint (frame.css) the rail is always there and the menu button is hidden:
  // an open drawer is closed without sending focus to that hidden button, so the page is never left inert.
  matchMedia("(min-width: 60.0625rem)").addEventListener("change", (event) => { if (event.matches && rail.hasAttribute("data-open")) drawer(false, { focus: false }); });
  document.addEventListener("keydown", (event) => { if (event.key === "Escape" && rail.hasAttribute("data-open")) drawer(false); });
  document.addEventListener("click", (event) => {
    const el = event.target.closest("[data-theme],[data-mode],[data-rail-open],[data-rail-close],[data-dialog-open],[data-dialog-close]");
    if (!el) return;
    const dialog = document.querySelector("dialog");
    if (el.dataset.theme) globalThis.oiksysTheme.set({ theme: el.dataset.theme });
    if (el.dataset.mode) globalThis.oiksysTheme.set({ mode: el.dataset.mode });
    if ("railOpen" in el.dataset) drawer(true);
    if ("railClose" in el.dataset) drawer(false);
    if ("dialogOpen" in el.dataset) dialog.showModal();
    if ("dialogClose" in el.dataset) dialog.close();
    mark();
  });
});
