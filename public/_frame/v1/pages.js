// OikSys frame v1 · Built page addresses by menu entry. The canonical addresses and redirects live in
// src/frame-pages.mjs and src/frame-entry.mjs.
export const TRAY_ALL_QUERY = "?ver=todo";

export default { home: "/next/", plan: "/next/planificador/", results: "/next/resultados/", studio: "/next/estudio/", paid: "/next/paid-media/", webs: "/next/webs/", noticias: "/next/noticias/", guias: "/next/guias/", aplicaciones: "/next/aplicaciones/", perfil: "/next/perfil/",
  conexiones: "/next/conexiones/", conectar: "/next/conectar/", "conectar-plane": "/next/conectar/plane/", "conectar-correo": "/next/conectar/correo/", "conectar-clickup": "/next/conectar/clickup/",
  // Build the issues page only for installations that enable it (src/render-frame-issues.mjs).
  incidencias: "/next/incidencias/",
  // Client list or individual client page with ?cliente=<id>.
  clients: "/next/clientes/",
  // Everything the person may open, by groups.
  all: "/next/todo/",
  // What a company makes its own: only who administers.
  company: "/next/empresa/",
  // The inbox uses the same sources as the home page. The ?ver=todo view groups items by section.
  tray: "/next/bandeja/",
  // The viewer's available tools and instructions for making a tool.
  tools: "/next/herramientas/",
  // The sheet of each application and the two written guides (src/render-frame-sheets.mjs).
  "app-plane": "/next/apps/plane/", "app-anuncios": "/next/apps/anuncios/", "app-crm": "/next/apps/crm/", "app-tableros": "/next/apps/tableros/", "app-administracion": "/next/apps/administracion/",
  "app-mcp": "/next/apps/mcp/", "app-correo": "/next/apps/correo/", "app-vault": "/next/apps/vault/", "app-webs": "/next/apps/webs/",
  "guia-webs": "/next/guias/webs/", "guia-movil": "/next/guias/movil/" };
