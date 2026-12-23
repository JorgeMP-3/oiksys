// Side bar of {MARCA} (src/rail.mjs): the drawer of the phone, folding it, the change of theme, which module is open
// and whether it answers, and, outside the shell, who you are and which sections you see. Inside the shell, /shell.js
// does the session and the sections with these same rules. The modules load it from /_shell/v1/shell.js.
const base = new URL("./", import.meta.url);
const root = document.documentElement, header = document.querySelector("[data-chrome]");

// Which sections each role sees: the matrix of content/roles.json. Webs, the whole team except guests. Nobody sees a
// «soon» section: neither in the bar nor by its anchor (#420).
export function sectionVisible(matrix, user, role, section) {
  if (matrix?.sections?.find(s => s.id === section)?.status === "soon") return false;
  if (section === "webs") return !user?.is_guest;
  if (!role) return ["home", "results", "studio", "paid", "webs"].includes(section);
  return ["full", "partial"].includes(matrix.roles.find(r => r.id === role)?.access[section]);
}
// If there is not enough height, the sections scroll inside the bar: the active one is brought into view when it is
// known (#420).
export function revealActive(rail = header) {
  rail?.querySelector(".ox-sections [aria-current='page']:not([hidden])")?.scrollIntoView({ block: "nearest" });
}
// On the phone the folded bar says which section you are in (#442): the name of the active link, whether a section of
// the shell, a page of the portal or a module. It is computed again each time the active one, or what is seen, changes.
export function showHere(rail = header) {
  const here = rail?.querySelector("[data-rail-here]");
  if (here) here.textContent = rail.querySelector("nav a[aria-current]:not([hidden]) span")?.textContent ?? "";
}
if (header) { showHere(); new MutationObserver(() => showHere()).observe(header, { subtree: true, attributes: true, attributeFilter: ["aria-current", "hidden"] }); }
export const welcomeVisible = (user, role) => Boolean(user && !user.is_guest && role && role !== "client");

document.querySelector(".theme")?.addEventListener("click", () => {
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
  // In the shell, «Tu vista» and the profile learn of the change.
  const select = document.querySelector("[data-shell-theme]"); if (select) select.value = root.dataset.theme;
  document.dispatchEvent(new CustomEvent("nexo:appearance", { detail: { theme: root.dataset.theme } }));
});

const toggle = header?.querySelector("[data-menu-toggle]");
if (toggle) {
  // On opening, the active section stays in view inside the drawer, even if it is below (Portal) or it has to scroll.
  const set = open => {
    toggle.setAttribute("aria-expanded", String(open)); header.toggleAttribute("data-menu-open", open);
    if (open) header.querySelector("nav a[aria-current]:not([hidden])")?.scrollIntoView({ block: "nearest" });
  };
  toggle.addEventListener("click", () => set(toggle.getAttribute("aria-expanded") !== "true"));
  header.addEventListener("click", event => { if (event.target.closest("nav a, .ox-actions :is(a, button)")) set(false); });
  addEventListener("keydown", event => { if (event.key === "Escape" && header.hasAttribute("data-menu-open")) { set(false); toggle.focus(); } });
  matchMedia("(min-width: 721px)").addEventListener("change", event => { if (event.matches) set(false); });
}

// Tabs (.ox-tabs, shell.css): if they do not fit, they scroll and the edge with more tabs fades (#420).
for (const tabs of document.querySelectorAll(".ox-tabs")) {
  const mark = () => {
    tabs.toggleAttribute("data-more-start", tabs.scrollLeft > 1);
    tabs.toggleAttribute("data-more-end", tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 1);
  };
  tabs.addEventListener("scroll", mark, { passive: true });
  new ResizeObserver(mark).observe(tabs);
}

// Folding the bar is remembered in this browser; nexo-pre.js and /_shell/v1/pre.js apply it on loading.
const fold = header?.querySelector("[data-rail-toggle]");
if (fold) {
  const show = () => { const mini = root.dataset.rail === "mini"; fold.setAttribute("aria-pressed", String(mini)); fold.setAttribute("aria-label", mini ? "Desplegar el menú" : "Plegar el menú"); fold.title = fold.getAttribute("aria-label"); };
  fold.addEventListener("click", () => {
    if (root.dataset.rail === "mini") delete root.dataset.rail; else root.dataset.rail = "mini";
    try { if (root.dataset.rail) localStorage.setItem("oiksys:rail", "mini"); else localStorage.removeItem("oiksys:rail"); } catch {}
    show();
  });
  show();
}

// A module is another application behind the same proxy: its entry is marked by the path, and if its health does not
// answer (5xx or no network) the bar says so. 401 or 403 is not being down.
for (const link of header?.querySelectorAll("[data-module]") ?? []) {
  const path = new URL(link.href).pathname;
  if (location.pathname.startsWith(path) || document.body.dataset.oiksysModule === link.dataset.module) link.setAttribute("aria-current", "page");
  if (!link.dataset.health) continue;
  fetch(link.dataset.health, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(5_000) })
    .then(response => response.status >= 500, () => true)
    .then(down => {
      if (!down) return;
      link.dataset.down = "";
      link.title = `${link.textContent.trim()}: no disponible ahora`;
      if (!link.querySelector("small")) link.append(Object.assign(document.createElement("small"), { textContent: "No disponible" }));
    });
}

async function who() {
  const $ = s => header.querySelector(s);
  const get = async url => {
    const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(15_000) });
    if (!response.ok) throw new Error("request_failed");
    return response.json();
  };
  let session, matrix;
  try { [session, matrix] = await Promise.all([get("/auth/session"), get(new URL("roles.json", base))]); }
  catch { $("[data-user-name]").textContent = "Sin sesión"; $("[data-login]").hidden = false; return; }
  try { localStorage.setItem("oiksys:ha-entrado", "1"); } catch {} // sin entrada animada (nexo-pre.js)
  const user = session.user, name = (user.display_name || "").trim();
  $("[data-user-name]").textContent = name || "Tu {marca}";
  $("[data-user-initial]").textContent = (name[0] ?? "{MARCA}"[0]).toUpperCase();
  $("[data-role-label]").textContent = matrix.roles.find(r => r.id === user.role)?.label ?? "Rol pendiente de confirmar";
  for (const link of header.querySelectorAll("[data-section]")) link.hidden = !sectionVisible(matrix, user, user.role, link.dataset.section);
  const welcome = document.querySelector("[data-welcome-link]"); if (welcome) welcome.hidden = !welcomeVisible(user, user.role);
  // Outside the shell, «Mi perfil» leads to the editor of the shell (/#perfil, which profile.js opens); the guest has
  // no profile.
  const perfil = $("[data-profile-link]"); if (perfil) perfil.hidden = Boolean(user.is_guest || user.role === "client");
  const logout = $("[data-logout]");
  logout.hidden = false;
  // Tools of the team: a link for each one this person may use, in the group «Herramientas».
  if (session.capabilities?.herramientas) import("./herramientas/menu.js").then(m => m.herramientasEnMenu(header)).catch(() => {});
  revealActive(); // already with everything that appears with the session
  logout.addEventListener("click", async () => {
    try {
      const response = await fetch("/auth/logout", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": session.csrf_token } });
      if (!response.ok && response.status !== 401) throw new Error("logout_failed");
      location.replace("/");
    } catch { (logout.querySelector("span") ?? logout).textContent = "No se pudo salir. Reintenta"; }
  });
}
if (header && !document.querySelector("[data-nexo-shell]")) who();
