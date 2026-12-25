// OikSys frame v1 · the pages of the shell that already live in the new frame: menu entry → address (also the links of Help).
// An entry that is not here opens today's page. Porting a page adds one line; at the switch, `home` becomes "/".
export const TRAY_ALL_QUERY = "?ver=todo";

export default { home: "/next/", plan: "/next/planificador/", results: "/next/resultados/", studio: "/next/estudio/", paid: "/next/paid-media/", webs: "/next/webs/", noticias: "/next/noticias/", guias: "/next/guias/", aplicaciones: "/next/aplicaciones/", perfil: "/next/perfil/",
  conexiones: "/next/conexiones/", conectar: "/next/conectar/", "conectar-plane": "/next/conectar/plane/", "conectar-correo": "/next/conectar/correo/", "conectar-clickup": "/next/conectar/clickup/",
  // A page of the frame since #1039 (src/render-frame-issues.mjs, /_frame/v1/issues.js), built only where the installation has Incidencias.
  incidencias: "/next/incidencias/",
  // The frame's own: no address in today's shell (src/frame-pages.mjs, FRAME_OWN). The list, and with ?cliente= one client.
  clients: "/next/clientes/",
  // Everything the person may open, by groups.
  all: "/next/todo/",
  // What a company makes its own: only who administers.
  company: "/next/empresa/",
  // Bandeja (#1237): what is waiting for the person, from the sources Inicio reads. With ?ver=todo, by section.
  tray: "/next/bandeja/",
  // The gallery of the team tools the person may use, and how to make one (#1240). The frame's own, like Clientes.
  tools: "/next/herramientas/",
  // The sheet of each application and the two written guides (src/render-frame-sheets.mjs).
  "app-plane": "/next/apps/plane/", "app-anuncios": "/next/apps/anuncios/", "app-crm": "/next/apps/crm/", "app-tableros": "/next/apps/tableros/", "app-administracion": "/next/apps/administracion/",
  "app-mcp": "/next/apps/mcp/", "app-correo": "/next/apps/correo/", "app-vault": "/next/apps/vault/", "app-webs": "/next/apps/webs/",
  "guia-webs": "/next/guias/webs/", "guia-movil": "/next/guias/movil/" };
