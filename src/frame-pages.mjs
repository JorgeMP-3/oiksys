// The one table of the switch (I9, #952): for each page of public/_frame/v1/pages.js, its canonical address in
// today's shell. The build reads it for the links of the new frame and the BFF for the redirects of
// OIKSYS_BFF_FRAME_DEFAULT. A page that today is a section of the v1 home has no path of its own: it is the home
// plus a fragment, which never reaches the server (Inicio of the new frame sends each known fragment to its page).
// No imports: tests/frame-pages.test.mjs fails if a key of pages.js is missing here, or the reverse.
export const CANONICAL = {
  home: "/", plan: "/#plan", results: "/#results", studio: "/#studio", paid: "/#paid", webs: "/#webs", perfil: "/#perfil",
  noticias: "/noticias/", guias: "/guias/", aplicaciones: "/aplicaciones/", conexiones: "/conexiones/",
  "app-plane": "/apps/plane/", "app-anuncios": "/apps/anuncios/", "app-crm": "/apps/crm/", "app-tableros": "/apps/tableros/",
  "app-administracion": "/apps/administracion/", "app-mcp": "/apps/mcp/", "app-correo": "/apps/correo/", "app-vault": "/apps/vault/", "app-webs": "/apps/webs/",
  "guia-webs": "/guias/webs/", "guia-movil": "/guias/movil/",
  conectar: "/conectar/", "conectar-plane": "/conectar/plane/", "conectar-correo": "/conectar/correo/", "conectar-clickup": "/conectar/clickup/", incidencias: "/incidencias/",
};

// Pages that only the new frame has: no address of today's shell leads to them, so they have no canonical one and
// no redirect. Clientes (#948) is the list of the person's clients and the page of one; Herramientas (#1240) is the
// gallery of the team tools the person may use; Bandeja (#1237) is what is waiting for the person; Todo is the list of
// everything they may open.
export const FRAME_OWN = Object.freeze(["clients", "tools", "tray", "all"]);

// Addresses of today's shell that are nobody's canonical one and still must not show the old look once the frame is
// the default: path → the page of pages.js they lead to. /shell/ is today's Inicio with a session (its fragments,
// like /shell/#webs, go on to Inicio of the frame, which sends each to its page). /bienvenida/ is not ported: its
// videos are in Guías and the notice about the role is in Inicio. /movil/ is where the installed mobile app opens (its
// manifest's start_url, which cannot be changed in a phone that already has it): Inicio of the new frame is the mobile
// view now. /tu-proyecto/ was the address of the page of a guest, which the BFF serves at any address of theirs.
export const ALIASES = Object.freeze({ "/shell/": "home", "/bienvenida/": "guias", "/movil/": "home", "/tu-proyecto/": "home" });

/** Canonical path → key of pages.js, only for the pages that have a path of their own today. */
export const CANONICAL_PATHS = Object.freeze(Object.fromEntries(Object.entries(CANONICAL)
  .filter(([, address]) => !address.includes("#")).map(([key, address]) => [address, key])));
