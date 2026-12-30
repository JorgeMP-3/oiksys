// OikSys frame v1 · Built page addresses by menu entry. The canonical addresses and redirects live in
// src/frame-pages.mjs and src/frame-entry.mjs.
// Retired pages still have bookmarks and stored access settings. Never offer them as destinations.
export const RETIRED = Object.freeze({ tray: "/next/bandeja/", paid: "/next/paid-media/" });
export const currentSection = (section) => section.status !== "soon" && !Object.hasOwn(RETIRED, section.id);

export default { home: "/next/", plan: "/next/planificador/", results: "/next/resultados/", studio: "/next/estudio/", webs: "/next/webs/", noticias: "/next/noticias/", guias: "/next/guias/", aplicaciones: "/next/aplicaciones/", perfil: "/next/perfil/",
  conexiones: "/next/conexiones/", conectar: "/next/conectar/", "conectar-plane": "/next/conectar/plane/", "conectar-correo": "/next/conectar/correo/", "conectar-clickup": "/next/conectar/clickup/",
  // Old links open the problems view in Ayuda.
  incidencias: "/next/incidencias/",
  // Client list or individual client page with ?cliente=<id>.
  clients: "/next/clientes/",
  // Everything the person may open, by groups.
  all: "/next/todo/",
  // The viewer's available tools and instructions for making a tool.
  tools: "/next/herramientas/",
  // The sheet of each application and the two written guides (src/render-frame-sheets.mjs).
  "app-plane": "/next/apps/plane/", "app-anuncios": "/next/apps/anuncios/", "app-crm": "/next/apps/crm/", "app-tableros": "/next/apps/tableros/", "app-administracion": "/next/apps/administracion/",
  "app-mcp": "/next/apps/mcp/", "app-correo": "/next/apps/correo/", "app-vault": "/next/apps/vault/", "app-webs": "/next/apps/webs/",
  "guia-webs": "/next/guias/webs/", "guia-movil": "/next/guias/movil/" };
