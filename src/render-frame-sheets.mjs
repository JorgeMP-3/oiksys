// The sheet of each application (/next/apps/<id>/) and the two written guides (/next/guias/webs/,
// /next/guias/movil/) as pages of the new frame (#950): today's words (content/apps.json, content/webs.json and the
// copy of src/render-webs.mjs and src/render-movil.mjs), laid out with the frame's components. Today's pages stay
// as they are. The headings of a sheet are in es.js; the copy of the two guides is written here, build-side like
// today's, so it is not shipped to every page inside es.js. tests/frame-sheets.test.mjs compares each page with
// today's, text by text.
import T from "../public/_frame/v1/es.js";
import PAGES from "../public/_frame/v1/pages.js";
import { CANONICAL } from "./frame-pages.mjs";
import { GUIDE_OF, frameDocument, framed } from "./render-frame.mjs";
import { esc, hostOf, resolveUrl } from "./render.mjs";
import { INSTALLATION } from "./installation.mjs";

/** The document title of an application's sheet: its name alone is also the title of a page (Webs, the MCP's guide). */
export const sheetTitle = (name) => `${T.apps.sheetTitle.replace("{name}", () => name)} · {marca}`;

const crumbs = (href, parent, here) => `<ol class="ok-crumbs"><li><a href="${href}">${esc(parent)}</a></li><li aria-current="page">${here}</li></ol>`;
const items = (list, tag = "ul") => `<${tag} class="ok-prose">${list.map((item) => `<li>${item}</li>`).join("")}</${tag}>`;
const card = (id, title, body) => `<section class="ok-card ok-app-card" aria-labelledby="ok-s-${id}">
<h2 class="ok-h2" id="ok-s-${id}">${title}</h2>
${body}
</section>`;

/**
 * The sheet of one application. First what it is and how to open it (the heading, with the button that opens it and
 * its guides); then, two by two, what it is and what it is for, and how to get in and what it connects with.
 * @param {{ site: object, lockup: string, app: object, model: { apps: object[] }, guides: { guides: object[] } }} o
 *   model: the architecture model (src/architecture.mjs), for what the application draws on and how it connects, as
 *   «Cómo se conecta» says it. Not its public address: the host is in the heading, and for some (CRM) that address
 *   is today's sheet itself.
 */
export function appSheetPage({ site, lockup, app, model, guides }) {
  const t = T.sheets, a = T.apps, c = T.connections, key = `app-${app.id}`, address = PAGES[key];
  if (!address) throw new Error(`sheets: ${key} is not in pages.js`);
  const href = framed(app.url) === app.url ? resolveUrl(app.url, site) : framed(app.url), host = app.host ?? hostOf(resolveUrl(app.url, site));
  const video = guides.guides.find((g) => g.id === GUIDE_OF[app.id]), facts = model.apps.find((entry) => entry.id === app.id);
  // A button that would only lead back to this sheet (CRM's «Ver estado») is left out, as today.
  const actions = [href === address ? "" : `<a class="ok-btn is-primary" href="${esc(href)}">${esc(app.action)}</a>`,
    app.guide ? `<a class="ok-btn" href="${esc(framed(app.guide))}">${esc(t.aiGuide)}</a>` : "",
    video ? `<a class="ok-link" href="${PAGES.guias}#v-${esc(video.id)}">${esc(video.video ? a.video : a.script)}</a>` : ""].filter(Boolean);
  return frameDocument({ site, lockup, title: sheetTitle(app.name), current: "aplicaciones", back: CANONICAL[key], script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main">${crumbs(PAGES.aplicaciones, a.title, esc(app.name))}
<div class="ok-app-head"><img src="/brand/apps/${esc(app.id)}.svg" alt="" width="40" height="40"><div><h1 class="ok-h1">${esc(app.name)}</h1><p class="ok-lede">${esc(app.tagline)}</p>${host ? `<p class="ok-meta ok-num">${esc(host)}</p>` : ""}</div></div></div>
${actions.length ? `<div class="ok-app-actions">${actions.join("")}</div>\n` : ""}</header>
<div class="ok-grid is-pairs">
${card("what", esc(t.what), `<div class="ok-prose"><p>${esc(app.what)}</p></div>`)}
${card("uses", esc(t.uses), items(app.uses.map(esc)))}
${card("steps", esc(a.steps), items(app.steps.map(esc), "ol"))}
${card("connects", esc(a.connects), `${app.connects?.length ? items(app.connects.map(esc)) : ""}
${facts ? `<dl class="ok-facts"><dt>${esc(c.data)}</dt><dd>${facts.data_sources.map(esc).join(" · ")}</dd><dt>${esc(c.how)}</dt><dd>${facts.connections.map(esc).join(" · ")}</dd></dl>` : ""}
<a class="ok-link" href="${PAGES.conexiones}${facts ? `#app-${esc(app.id)}` : ""}">${esc(t.map)}</a>`)}
</div>` });
}

// A written guide: the way back to Guías, its title and what it is for, the button that opens what it explains.
function guide({ site, lockup, key, title, crumb, h1, lede, action, body }) {
  return frameDocument({ site, lockup, title, current: "guias", back: CANONICAL[key], script: "/_frame/v1/page.js", main: `<header class="ok-ph">
<div class="ok-ph-main">${crumbs(PAGES.guias, T.guides.title, crumb)}
<h1 class="ok-h1">${h1}</h1><p class="ok-lede">${lede}</p></div>
<div class="ok-app-actions">${action}</div>
</header>
${body}` });
}

// One part of a long guide: its heading and its paragraphs, read in order.
const part = (id, title, paragraphs) => `<section class="ok-section" aria-labelledby="ok-s-${id}">
<h2 class="ok-h2" id="ok-s-${id}">${title}</h2>
<div class="ok-prose">${paragraphs.map((text) => `<p>${text}</p>`).join("")}</div>
</section>`;

/** «Administrar Webs»: who may read, add, publish and decide on the webs, and what each of those means. */
export function websGuidePage({ site, lockup }) {
  return guide({ site, lockup, key: "guia-webs", title: "Administrar Webs · {marca}", crumb: "Administrar Webs", h1: "Administrar Webs",
    lede: "El propietario de {MARCA} decide quién puede leer, añadir webs, publicar versiones y aprobar o descartar propuestas.",
    // Webs of the frame opens its administration with the same parameter as today's (public/_frame/v1/webs.js).
    action: `<a class="ok-btn is-primary" href="${PAGES.webs}?webs=admin">Abrir Administrar Webs</a>`,
    body: [
      part("permisos", "Cuatro permisos independientes", ["En Webs, abre «Administrar Webs». Para cada acción puedes permitir a todas las personas internas, elegir roles confirmados o añadir UUID nativos de personas. Escribe un comentario y confirma. La revisión evita sobrescribir un cambio de otra persona.",
        "Al principio, las personas internas pueden leer y los administradores del workspace de Plane pueden añadir, publicar y decidir. Las propuestas de rol del perfil no conceden permisos. Los invitados no entran. Solo el propietario configurado por UUID puede cambiar estas reglas."]),
      part("clientes", "Clientes y contenido público", ["Asociar una web a un proyecto de Plane limita su catálogo y sus comentarios a quienes tienen acceso. Los archivos de las vistas previas son públicos y se abren sin sesión: incluye solo contenido que puedas compartir."]),
      part("versiones", "Versiones y decisiones", ["Cada versión conserva sus archivos, etiqueta y enlace. Aprobar o descartar exige un comentario y registra persona, fecha y cambio de estado. Aprobar no publica la web y descartar no borra archivos. El comparador desplaza cada panel por separado."]),
      part("claves", "Publicar y custodiar las claves", ["En cada web, «Publicar versión» admite la web ya construida en un archivo tar.gz de formato ustar, con index.html en la raíz, hasta 25 MiB comprimidos y 100 MiB de tar expandido. Un ZIP o el código fuente no son una web construida.",
        "La clave de publicación sirve solo para esa web. Se muestra una vez: guárdala fuera del repositorio. Generar otra invalida la anterior; revocar la clave impide seguir publicando con ella. Cambiar el permiso de publicación revoca todas las claves existentes. Los gestores autorizados pueden publicar también desde su sesión."]),
      part("espacio", "Conservación y aviso de espacio", ["Se guardan todas las versiones. El aviso inicial se activa al superar 5 GB y el propietario puede ajustar el umbral en Administrar Webs. El aviso no elimina versiones ni sustituye el espacio disponible del servidor."]),
      part("auditoria", "Auditoría", ["Administrar Webs conserva quién cambió los permisos, cuándo y con qué comentario. El historial de cada versión registra sus decisiones. Las claves y sus hashes no aparecen en la auditoría."]),
    ].join("\n") });
}

/** «Instala {marca} en tu móvil»: iPhone and Android side by side, then what the app keeps on the phone. Two things
 *  are said in the frame's own words, because the thing itself changed (tests/frame-sheets.test.mjs, REWORDED): the
 *  installed app opens Inicio of the frame, not today's /movil/, and it is installed from any page of the portal. */
export function mobileGuidePage({ site, lockup }) {
  const phone = (id, name, steps) => `<article class="ok-card ok-app-card" id="${id}" aria-labelledby="ok-s-${id}">
<h2 class="ok-h2" id="ok-s-${id}">${name}</h2>
${items(steps, "ol")}
</article>`;
  return guide({ site, lockup, key: "guia-movil", title: "{marca} en el móvil · {marca}", crumb: "{marca} en el móvil", h1: "Instala {marca} en tu móvil.",
    lede: "Queda como una app más, con su icono. Al abrirla tienes {marca} entero, con el mismo menú y el mismo Inicio que en el ordenador. Se instala en un minuto y no pasa por ninguna tienda.",
    action: `<a class="ok-btn is-primary" href="/movil/">Abrir {marca} en el móvil</a>`,
    body: `<div class="ok-section ok-grid is-pairs">
${phone("iphone", "iPhone", [`Abre <b>Safari</b> y entra en <b>${esc(INSTALLATION.host)}</b> con tu cuenta.`, "Pulsa el botón <b>Compartir</b> (el cuadrado con la flecha hacia arriba), abajo en el centro.", "Baja y elige <b>Añadir a pantalla de inicio</b>.", "Deja el nombre «{marca}» y pulsa <b>Añadir</b>."])}
${phone("android", "Android", [`Abre <b>Chrome</b> y entra en <b>${esc(INSTALLATION.host)}</b> con tu cuenta.`, "Pulsa el menú <b>⋮</b>, arriba a la derecha.", "Elige <b>Instalar aplicación</b> (o <b>Añadir a pantalla de inicio</b>, según la versión).", "Confirma con <b>Instalar</b>."])}
</div>
${card("guarda", "Lo que guarda en tu móvil", items(["Solo el diseño de la app: estilos, scripts e iconos, para que abra rápido.", "Tus avisos y los datos de tus clientes se piden cada vez y no se guardan.", "Al pulsar <b>Salir</b>, se borra también lo guardado."]))}` });
}
