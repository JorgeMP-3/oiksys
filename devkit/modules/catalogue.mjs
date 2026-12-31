// A standalone kit and the portal share permission names, actions, client scopes and routes.
// Presentation order and eligibility for agent access belong to the portal.
export const BUILT_INS = [
  { id: "plane", label: "Plane", perClient: true },
  { id: "anuncios", label: "Anuncios", perClient: true, page: true },
  { id: "crm", label: "CRM", perClient: true, page: true },
  { id: "tableros", label: "Tableros", perClient: true, page: true },
  { id: "equipo", page: true },
  { id: "issues", page: true },
  { id: "correo" },
  { id: "mcp", label: "Agentes" },
  { id: "reception", actionOwner: true, label: "Recepción" },
  { id: "agente", actionOwner: true, path: "agentes", label: "Agentes de la empresa", actions: ["usar", "contexto", "crear", "administrar"] },
  { id: "clientes", label: "Clientes", perClient: true, actions: ["leer"] },
  { id: "context", label: "Lo que sabemos", perClient: true, actions: ["leer", "editar", "confirmar"],
    labels: { leer: "Leer", editar: "Escribir", confirmar: "Confirmar" } },
];

export const ACTIONS = ["leer", "editar", "borrar"];
export const CLIENT_MODULES = BUILT_INS.filter(m => m.page && m.perClient).map(m => m.id);
/** What `clientes_de` of a full module can be besides an application by client: the list of clients itself, which every company has. */
export const CLIENT_LIST = "clientes";
export const ACTION_OWNERS = BUILT_INS.filter(m => m.page || m.actionOwner).map(m => m.path ?? m.id);
export const RESERVED = new Set([
  ...BUILT_INS.filter(m => m.page).map(m => m.id),
  "api", "internal", "m", "admin", "auth", "nexo", "_shell",
]);
