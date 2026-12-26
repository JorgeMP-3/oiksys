// The usual address of each page of public/_frame/v1/pages.js: the one people know, keep in bookmarks and find in the
// texts. The pages themselves live under /next/; the server sends the usual address to them (src/frame-entry.mjs) and
// the build writes the final one in its links. An address with a fragment never reaches the server: Inicio sends each
// known fragment to its page (pageOfFragment in menu-model.js).
// No imports: tests/frame-pages.test.mjs fails if a key of pages.js is missing here, or the reverse.
export const CANONICAL = {
  home: "/", plan: "/#plan", results: "/#results", studio: "/#studio", paid: "/#paid", webs: "/#webs", perfil: "/#perfil",
  noticias: "/noticias/", guias: "/guias/", aplicaciones: "/aplicaciones/", conexiones: "/conexiones/",
  "app-plane": "/apps/plane/", "app-anuncios": "/apps/anuncios/", "app-crm": "/apps/crm/", "app-tableros": "/apps/tableros/",
  "app-administracion": "/apps/administracion/", "app-mcp": "/apps/mcp/", "app-correo": "/apps/correo/", "app-vault": "/apps/vault/", "app-webs": "/apps/webs/",
  "guia-webs": "/guias/webs/", "guia-movil": "/guias/movil/",
  conectar: "/conectar/", "conectar-plane": "/conectar/plane/", "conectar-correo": "/conectar/correo/", "conectar-clickup": "/conectar/clickup/", incidencias: "/incidencias/",
};

// Pages with no other address than their own: Clientes (the list and the page of one), Herramientas (the gallery of the
// team tools), Bandeja (what is waiting for the person), Todo (the list of everything they may open) and Tu empresa.
export const FRAME_OWN = Object.freeze(["clients", "tools", "tray", "all", "company"]);

// Addresses that no page has any more and people still keep: path → the page of pages.js they lead to.
//   /shell/        Inicio with a session; its fragments go on from there like those of «/».
//   /bienvenida/   the welcome page: its videos are in Guías and the notice about the role in Inicio.
//   /movil/        where the application installed on a phone opens: the start_url of its manifest cannot be changed in a
//                  phone that already has it.
//   /tu-proyecto/  the page of a guest, which they now get at any address.
export const ALIASES = Object.freeze({ "/shell/": "home", "/bienvenida/": "guias", "/movil/": "home", "/tu-proyecto/": "home" });

// The pages of the frame that end with this design: key of pages.js → [page that does its work, its query]. The rest of
// the address asked for is passed on, and the browser keeps what follows `#`: the new page reads it there (fromTray in
// home-model.js, meantBy in help-model.js).
export const RETIRED = Object.freeze({
  tray: ["home", ""], tools: ["all", ""], aplicaciones: ["guias", "?tipo=aplicaciones"], conexiones: ["guias", "?abrir=conexiones"],
});

/** Usual path → key of pages.js, only for the pages that have a path of their own. */
export const CANONICAL_PATHS = Object.freeze(Object.fromEntries(Object.entries(CANONICAL)
  .filter(([, address]) => !address.includes("#")).map(([key, address]) => [address, key])));
