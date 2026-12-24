import { layout } from "./render.mjs";

// The header .ox-ph, like the rest of the shell (#421); the line above the title is the group of the bar.
export const websSection = `<section data-view="webs" hidden><header class="ox-ph"><div><p class="ox-eyebrow">Herramientas</p><h1 class="ox-h1">Webs</h1><p class="ox-lede">Propuestas, versiones y decisiones de las webs del equipo.</p></div></header><div data-webs></div></section>`;

export function websGuide({ logo, apps, site }) {
  const body = `<section class="section"><div class="wrap prose"><span class="chip">Guías · Webs</span><h1>Administrar Webs</h1>
<p class="lead">El propietario de {MARCA} decide quién puede leer, añadir webs, publicar versiones y aprobar o descartar propuestas.</p>
<a class="btn" href="/shell/?webs=admin#webs">Abrir Administrar Webs</a>
<h2>Cuatro permisos independientes</h2><p>En Webs, abre «Administrar Webs». Para cada acción puedes permitir a todas las personas internas, elegir roles confirmados o añadir UUID nativos de personas. Escribe un comentario y confirma. La revisión evita sobrescribir un cambio de otra persona.</p>
<p>Al principio, las personas internas pueden leer y los administradores del workspace de Plane pueden añadir, publicar y decidir. Las propuestas de rol del perfil no conceden permisos. Los invitados no entran. Solo el propietario configurado por UUID puede cambiar estas reglas.</p>
<h2>Clientes y contenido público</h2><p>Asociar una web a un proyecto de Plane limita su catálogo y sus comentarios a quienes tienen acceso. Los archivos de las vistas previas son públicos y se abren sin sesión: incluye solo contenido que puedas compartir.</p>
<h2>Versiones y decisiones</h2><p>Cada versión conserva sus archivos, etiqueta y enlace. Aprobar o descartar exige un comentario y registra persona, fecha y cambio de estado. Aprobar no publica la web y descartar no borra archivos. El comparador desplaza cada panel por separado.</p>
<h2>Publicar y custodiar las claves</h2><p>En cada web, «Publicar versión» admite la web ya construida en un archivo tar.gz de formato ustar, con index.html en la raíz, hasta 25 MiB comprimidos y 100 MiB de tar expandido. Un ZIP o el código fuente no son una web construida.</p>
<p>La clave de publicación sirve solo para esa web. Se muestra una vez: guárdala fuera del repositorio. Generar otra invalida la anterior; revocar la clave impide seguir publicando con ella. Cambiar el permiso de publicación revoca todas las claves existentes. Los gestores autorizados pueden publicar también desde su sesión.</p>
<h2>Conservación y aviso de espacio</h2><p>Se guardan todas las versiones. El aviso inicial se activa al superar 5 GB y el propietario puede ajustar el umbral en Administrar Webs. El aviso no elimina versiones ni sustituye el espacio disponible del servidor.</p>
<h2>Auditoría</h2><p>Administrar Webs conserva quién cambió los permisos, cuándo y con qué comentario. El historial de cada versión registra sus decisiones. Las claves y sus hashes no aparecen en la auditoría.</p></div></section>`;
  return layout({ title: "Administrar Webs · {company} {MARCA}", body, logo, apps, site, active: "guias" });
}
