// Barra lateral de {MARCA} (propuesta de Luciano): General, Departamentos y Portal, plegable y con cajón
// en el móvil. Es la misma en el shell, en las páginas del equipo y en los módulos, que la reciben ya
// pintada en /_shell/v1/nav.json. Conserva los ganchos de la cabecera anterior (data-chrome,
// data-section, data-user-*, data-logout, data-menu-toggle…), que usan chrome.js, shell.js y nexo-ui.js.
// Las secciones (todo lo que depende del rol) esperan ocultas y su bloque aparece entero de una vez;
// Portal y la cuenta, que no dependen del rol, van anclados abajo. Así saber el rol no desplaza nada.
// En el móvil (#442) la barra plegada dice en qué sección estás ([data-rail-here], lo rellena chrome.js). Plegada o en
// tableta, «Mi perfil», «Salir» y «Entrar» quedan como iconos con su nombre: antes desaparecían.
// Las secciones «soon» de content/roles.json no se pintan (#420): salen solas cuando cambie su status.
import ROLES from "../content/roles.json" with { type: "json" };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const svg = (paths) => `<svg class="ox-ic" viewBox="0 0 24 24" aria-hidden="true">${paths}</svg>`;

// Trazo de 1,7 sobre 24 × 24, como los iconos de la propuesta; color con currentColor.
export const ICONS = {
  home: '<path d="M4 11 12 4.5 20 11"/><path d="M6 9.5V20h12V9.5"/><path d="M10 20v-5h4v5"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4M7.5 13h3v3h-3zM14 13.5h3M14 16.5h3"/>',
  results: '<path d="M4 20h16"/><path d="M7 16v-4M12 16V8M17 16v-6"/>',
  boards: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M3.5 9h17M9.2 9v10.5M14.8 9v10.5"/>',
  ads: '<path d="M4 10.5v3h3l6 4.5v-12L7 10.5z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>',
  team: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19.5a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.3"/><path d="M15.8 14.5a4.5 4.5 0 0 1 4.7 5"/>',
  tray: '<path d="M3.5 13.5 6.5 5h11l3 8.5v5.5h-17z"/><path d="M3.5 13.5H8.5a3.5 3.5 0 0 0 7 0h5"/>',
  clients: '<path d="M4 9.5 5.5 4.5h13L20 9.5"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5.5 11.5v8h13v-8M10 19.5v-4.5h4v4.5"/>',
  accounts: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3.5 13h17"/>',
  studio: '<rect x="3.5" y="4.5" width="17" height="12" rx="2"/><path d="m10 8 4 2.5-4 2.5zM8 20h8"/>',
  paid: '<circle cx="12" cy="12" r="8.5"/><path d="M14.8 8.6a4 4 0 1 0 0 6.8M7.5 11h5M7.5 13.2h5"/>',
  agile: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1"/>',
  administration: '<path d="M6.5 3.5h11v17l-2.75-1.8L12 20.5l-2.75-1.8L6.5 20.5z"/><path d="M9.5 8.5h5M9.5 12h5"/>',
  webs: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17"/>',
  apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>',
  guides: '<path d="M5 4.5h9.5a3 3 0 0 1 3 3v12H8a3 3 0 0 1-3-3z"/><path d="M5 16.5a3 3 0 0 1 3-3h9.5M9 8.5h5"/>',
  news: '<rect x="3.5" y="5" width="13" height="14" rx="1.5"/><path d="M16.5 9h3v8.5a1.5 1.5 0 0 1-3 0M7 9h6M7 12.5h6M7 16h4"/>',
  connections: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
  issues: '<path d="M5 20.5V4.5h11l-2 4 2 4H5"/>',
  out: '<path d="M10 5H5v14h14v-5"/><path d="M14 5h5v5M19 5l-8 8"/>',
  collapse: '<path d="m14.5 6-6 6 6 6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  theme: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  profile: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  logout: '<path d="M13.5 4.5h-7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7"/><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5"/>',
  login: '<path d="M10.5 4.5h7a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-7"/><path d="M3.5 12h10M10 8.5l3.5 3.5-3.5 3.5"/>',
};

export const GROUPS = [["general", "General"], ["departments", "Departamentos"], ["applications", "Herramientas"]];

/**
 * @param {object} o
 * @param {string} o.logo   SVG del logo, ya leído en el build.
 * @param {object} o.site   content/site.json (issuesEnabled).
 * @param {string} [o.active]  clave de la página del portal que está abierta.
 * @param {boolean} [o.shell]  true en el shell: las secciones se abren por ancla, sin recargar.
 * @param {object} [o.matrix]  content/roles.json.
 */
export function rail({ logo, site, active = "", shell = false, matrix = ROLES }) {
  const at = shell ? "#" : "/#";
  const current = (key) => (key && key === active ? ' aria-current="page"' : "");
  const section = (s) => {
    const href = s.status === "module" ? s.href : `${at}${s.id}`;
    const extra = s.status === "module" ? ` data-module="${esc(s.id)}" data-health="${esc(s.health ?? "")}"` : "";
    return `<a href="${esc(href)}" data-section="${esc(s.id)}"${extra}${current(s.id === "home" ? "inicio" : "")} title="${esc(s.label)}" hidden>${svg(ICONS[s.icon] ?? "")}<span>${esc(s.label)}</span></a>`;
  };
  const portal = [
    ["/aplicaciones/", "Aplicaciones", "aplicaciones", "apps"],
    ["/guias/", "Guías", "guias", "guides"],
    ["/noticias/", "Noticias", "noticias", "news"],
    ...(site?.issuesEnabled ? [["/incidencias/", "Incidencias", "issues", "issues"]] : []),
    ["/conexiones/", "Cómo se conecta", "conexiones", "connections"],
  ].map(([href, label, key, icon]) => `<a href="${href}"${current(key)} title="${label}">${svg(ICONS[icon])}<span>${label}</span></a>`);
  const groups = GROUPS.map(([id, label]) => `<p class="ox-grp">${label}</p><nav aria-label="${label}">${matrix.sections.filter((s) => s.group === id && s.status !== "soon").map(section).join("")}</nav>`).join("");

  return `<aside class="ox-rail" data-chrome aria-label="Navegación de {marca}">
<div class="ox-rail-top"><a class="ox-brand logo" href="/" aria-label="{company} {MARCA}, inicio">${logo}</a><p class="ox-here" data-rail-here></p><a class="ox-mobile-profile" href="/#perfil" aria-label="Mi perfil" title="Mi perfil">${svg(ICONS.profile)}<span>Perfil</span></a><button class="ox-menu nx-menu-btn" type="button" aria-expanded="false" aria-controls="ox-panel" data-menu-toggle>${svg(ICONS.menu)}<span>Menú</span></button></div>
<div class="ox-panel" id="ox-panel">
<button class="ox-search nx-search" type="button" data-palette-open aria-haspopup="dialog" aria-label="Buscar (Ctrl K)">${svg(ICONS.search)}<span>Buscar</span><kbd>Ctrl K</kbd></button>
<div class="ox-sections" data-rail-sections>${groups}</div>
<div class="ox-portal"><p class="ox-grp">Portal</p><nav aria-label="Portal" id="nx-nav">${portal.join("")}</nav></div>
<div class="ox-foot">
<div class="ox-me nx-account"><span class="ox-av nx-avatar" data-user-initial aria-hidden="true"></span><span class="ox-who nx-who"><b data-user-name>Tu {marca}</b><small class="shell-role" data-role-label></small></span></div>
<div class="ox-row"><div class="ox-actions nx-depts-actions"><button class="nx-link-btn" type="button" data-profile-open title="Mi perfil" hidden>${svg(ICONS.profile)}<span>Mi perfil</span></button><a class="nx-link-btn" href="/#perfil" title="Mi perfil" data-profile-link hidden>${svg(ICONS.profile)}<span>Mi perfil</span></a><button class="nx-link-btn shell-logout" type="button" title="Salir de {marca}" data-logout hidden>${svg(ICONS.logout)}<span>Salir de {marca}</span></button><a class="nx-link-btn" href="/auth/login" title="Entrar" data-login hidden>${svg(ICONS.login)}<span>Entrar</span></a></div>
<div class="ox-tools"><button class="theme ox-tool" type="button" aria-label="Cambiar entre claro y oscuro" title="Claro / oscuro">${svg(ICONS.theme)}</button><button class="ox-tool ox-collapse" type="button" aria-pressed="false" aria-label="Plegar el menú" title="Plegar el menú" data-rail-toggle>${svg(ICONS.collapse)}</button></div></div>
</div>
</div>
</aside>`;
}

// Lo que sirve el proxy cuando un módulo no responde (handle_errors de /<módulo>/*): la barra de
// siempre y el aviso, sin JavaScript propio. «Reintentar» vuelve a pedir el módulo.
export function unavailableBody(section, site) {
  return `<section class="ox-down" aria-labelledby="ox-down-title">
<h1 id="ox-down-title">${esc(section.label)} no está disponible ahora</h1>
<p>No responde o se está actualizando. El resto de {marca} sigue funcionando con normalidad.</p>
<p>Suele volver en unos minutos.${site?.issuesEnabled ? ' Si sigue igual, avísalo en <a href="/incidencias/">Incidencias</a>.' : ""}</p>
<div class="ox-down-actions"><a class="btn" href="${esc(section.href)}">Reintentar</a><a class="btn btn-outline" href="/#home">Ir a Inicio</a></div></section>`;
}

export function forbiddenBody(section) {
  return `<section class="ox-down" aria-labelledby="ox-down-title">
<h1 id="ox-down-title">${esc(section.label)} es solo para el equipo</h1>
<p>Si crees que deberías verla, pídeselo a quien administra {marca}.</p>
<div class="ox-down-actions"><a class="btn" href="/#home">Ir a Inicio</a></div></section>`;
}
