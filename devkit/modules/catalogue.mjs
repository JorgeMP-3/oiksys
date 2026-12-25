// The portal and a standalone kit must agree on names. Only the portal consumes the
// permission, identity and presentation metadata. Keep the legacy orders stable.
export const BUILT_INS = [
  { id: "plane", label: "Plane", perClient: true, agent: true, tile: "plane" },
  { id: "anuncios", label: "Anuncios", perClient: true, agent: true, page: 1, tile: "anuncios" },
  { id: "crm", label: "CRM", perClient: true, agent: true, page: 4, tile: "crm" },
  { id: "tableros", label: "Tableros", perClient: true, agent: true, page: 2, tile: "tableros" },
  { id: "equipo", page: 3, tile: "administracion" },
  { id: "issues", page: 5 },
  { id: "correo", tile: "correo" },
  { id: "mcp", label: "Agentes (MCP)", tile: "mcp" },
  { id: "reception", actionOwner: true, label: "Recepción" },
  { id: "agente", actionOwner: true, path: "agentes", label: "Agentes", actions: ["usar", "contexto", "crear", "administrar"] },
];

export const ACTIONS = ["leer", "editar", "borrar"];
export const CLIENT_MODULES = BUILT_INS.filter(m => m.page && m.perClient).map(m => m.id);
export const ACTION_OWNERS = BUILT_INS.filter(m => m.page || m.actionOwner).map(m => m.path ?? m.id);
export const RESERVED = new Set([
  ...BUILT_INS.filter(m => m.page).map(m => m.id),
  "api", "internal", "m", "admin", "auth", "nexo", "_shell",
]);
