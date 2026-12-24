import { esc, layout } from "./render.mjs";

// Incidencias inside NEXO: the same header, theme and brand as the rest of the portal. The page is static;
// public/incidencias.js reads and writes with the API of the module `issues` (/api/issues/*), which receives the
// identity of the shell through the proxy (#280). With no session of {marca}, «Entrar» leads to the sign-in of the
// shell. Everything that depends on the session is painted inside [data-ix], which reserves the height: CLS 0. `entry`
// is where «Entrar» goes when the session has ended and `home` where «Ir a Inicio» goes.
const incidenciasBody = ({ entry, home, projects }) => `<section class="ix-head"><div class="wrap"><header class="ox-ph"><div><p class="ox-eyebrow">Portal</p><h1 class="ox-h1">Incidencias</h1><p class="ox-lede">Pide algo en un proyecto y consulta las incidencias que te han compartido.</p></div></header></div></section>
<section class="section soft ix" aria-busy="true" data-ix data-projects="${esc(JSON.stringify(projects))}" data-state="loading"><div class="wrap">
<p class="ix-status" role="status" data-ix-status>Comprobando tu acceso a Incidencias…</p>
<div class="ox-card nx-card ix-connect" data-ix-connect hidden><h2>Tu sesión ha terminado</h2><p>Vuelve a entrar en {marca} y regresarás aquí.</p><a class="ox-btn is-primary" href="${entry}">Entrar</a></div>
<section class="ox-down ix-down" aria-labelledby="ix-down-title" data-ix-down hidden><h2 id="ix-down-title">Incidencias no está disponible ahora</h2><p>No responde o se está actualizando. El resto de {marca} sigue funcionando con normalidad.</p><p>Suele volver en unos minutos.</p><div class="ox-down-actions"><button type="button" class="ox-btn is-primary" data-ix-retry>Reintentar</button><a class="ox-btn is-secondary" href="${home}">Ir a Inicio</a></div></section>
<div class="ox-card nx-card ix-connect" data-ix-denied hidden><h2>Tu cuenta no tiene acceso a Incidencias</h2><p data-ix-denied-text>Pide acceso al administrador.</p></div>
<div class="ix-ready" data-ix-ready hidden>
<div class="ix-bar"><div class="ox-seg ix-tabs" role="group" aria-label="Secciones de Incidencias" data-ix-tabs hidden><button type="button" data-ix-tab="work" aria-pressed="true">Mis incidencias</button><button type="button" data-ix-tab="admin" aria-pressed="false">Administrar</button></div><a class="ox-btn is-secondary is-sm" href="#crear" data-ix-new hidden>Nueva incidencia</a></div>
<div class="ix-work" data-ix-view="work">
<section class="ox-card nx-card ix-list" aria-labelledby="ix-shared-title"><div class="nx-brief-row"><h2 id="ix-shared-title" class="nx-brief-title">Compartidas contigo <span class="ox-count" data-ix-count></span></h2><div class="ox-seg ix-seg" role="group" aria-label="Filtrar por estado" data-ix-filter><button type="button" data-state-filter="open" aria-pressed="true">Abiertas</button><button type="button" data-state-filter="all" aria-pressed="false">Todas</button></div></div><ul class="nx-issue-list" data-ix-list></ul><div class="ix-pager" data-ix-pager></div></section>
<section class="ox-card nx-card ix-create" id="crear" aria-labelledby="ix-create-title"><h2 id="ix-create-title" class="nx-brief-title">Nueva incidencia</h2>
<form data-ix-create><label>Proyecto<select name="repo" required></select></label><label>Título<input name="title" maxlength="200" required placeholder="Qué hay que resolver"></label><label>Descripción<textarea name="body" rows="7" maxlength="20000" placeholder="Qué ocurre, qué esperabas y cómo reproducirlo"></textarea></label><div class="ix-actions"><button class="ox-btn is-primary" type="submit">Enviar incidencia</button></div><p class="ix-note">La recibe el administrador. Podrás consultarla aquí cuando te la comparta.</p></form>
<p class="ix-note" data-ix-create-off hidden>No puedes crear incidencias en ningún proyecto. Pide acceso al administrador.</p></section>
</div>
<div class="ix-admin" data-ix-view="admin" hidden>
<section class="ox-card nx-card" aria-labelledby="ix-inbox-title"><h2 id="ix-inbox-title" class="nx-brief-title">Por compartir <span class="ox-count" data-ix-inbox-count></span></h2><p class="ix-note">Lo creado desde {MARCA} que su autor todavía no puede leer.</p><ul class="nx-issue-list" data-ix-inbox></ul></section>
<section class="ox-card nx-card" aria-labelledby="ix-people-title"><div class="nx-brief-row"><h2 id="ix-people-title" class="nx-brief-title">Personas</h2></div><label class="ix-search">Buscar<input type="search" data-ix-people-search autocomplete="off" placeholder="Nombre"></label><ul class="ix-people" data-ix-people></ul><form class="ix-inline" data-ix-new-user><label>Añadir una persona<select name="person" required><option value="">Elige del equipo</option></select></label><button class="ox-btn is-secondary" type="submit">Añadir</button></form><div data-ix-pending-people hidden><h3>Por dar de alta otra vez</h3><p class="ix-note">Tenían acceso antes del cambio de entrada y no se pudieron reconocer: añádelas desde la lista del equipo con los mismos permisos y después quítalas de aquí.</p><ul class="ix-people" data-ix-pending-list></ul></div></section>
<details class="ox-card nx-card ix-log"><summary>Actividad</summary><ul class="ix-pending" data-ix-pending></ul><ol class="ix-activity" data-ix-activity></ol></details>
</div>
<p class="ix-note ix-account"><span data-ix-who></span></p>
</div>
</div></section>
<dialog class="ix-sheet" data-ix-detail aria-labelledby="ix-detail-title"><div class="ix-sheet-top"><span class="ix-ref" data-ix-detail-ref></span><button type="button" class="ox-btn is-ghost is-sm" data-ix-close>Cerrar</button></div><h2 id="ix-detail-title" data-ix-detail-title></h2><p class="ix-meta" data-ix-detail-meta></p><div class="ix-body" data-ix-detail-body></div><div class="ix-actions" data-ix-detail-actions></div></dialog>
<dialog class="ix-sheet" data-ix-editor aria-labelledby="ix-editor-title"><div class="ix-sheet-top"><span class="ix-ref">Acceso</span><button type="button" class="ox-btn is-ghost is-sm" data-ix-close>Cerrar</button></div><h2 id="ix-editor-title" data-ix-editor-title></h2>
<form data-ix-permissions><label class="ix-check"><input type="checkbox" name="active"> Puede usar Incidencias</label><fieldset><legend>Puede crear incidencias en</legend><div class="ix-repos" data-ix-repos></div></fieldset><button class="ox-btn is-primary is-sm" type="submit">Guardar</button></form>
<h3>Puede leer</h3><ul class="nx-issue-list" data-ix-grants></ul>
<form class="ix-grant" data-ix-grant><label>Proyecto<select name="repo" required></select></label><label>Número<input name="number" type="number" min="1" step="1" required inputmode="numeric"></label><button class="ox-btn is-secondary is-sm" type="button" data-ix-preview>Revisar</button><p class="ix-note" data-ix-preview-text></p><button class="ox-btn is-secondary is-sm" type="submit">Dar lectura</button></form></dialog>`;

export function incidenciasPage({ apps, site, logo }) {
  const body = incidenciasBody({ entry: "/?next=%2Fincidencias%2F", home: "/#home", projects: site.issueProjects ?? {} });
  return layout({ title: `Incidencias · ${site.title}`, body, logo, apps, site, active: "issues", head: '<link rel="stylesheet" href="/incidencias.css">\n<script src="/incidencias.js" type="module"></script>\n' });
}
