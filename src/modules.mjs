export { ACTIONS, CLIENT_MODULES, ACTION_OWNERS } from "../devkit/modules/catalogue.mjs";
import { SERVICES } from "./installation.mjs";
import T from "../public/_frame/v1/es.js";
import { BUILT_INS as SHARED, RESERVED } from "../devkit/modules/catalogue.mjs";

// Portal-only policy and historical display and identity orders.
const portal = {
  plane: { agent: true, tile: 1 },
  anuncios: { agent: true, tile: 2, audience: 1 },
  crm: { agent: true, tile: 3, audience: 4 },
  tableros: { agent: true, tile: 4, audience: 2 },
  equipo: { tile: 5, tileId: "administracion", audience: 3 },
  issues: { audience: 5 },
  correo: { tile: 6 },
  mcp: { tile: 7 },
};
const BUILT_INS = [
  // A standalone company can share a directory entry without granting any business application's data.
  ...(SERVICES.plane ? [] : [{ id: "clientes", label: T.clients.title, perClient: true, actions: ["leer"] }]),
  ...SHARED.map(m => ({ ...m, ...portal[m.id] })),
];

export const RESERVED_NAMES = RESERVED;
export const APPS = BUILT_INS.filter(m => m.label).map(m => ({ id: m.id, label: m.label, por_cliente: !!m.perClient }));
export const APP_ACTIONS = Object.fromEntries(BUILT_INS.filter(m => m.actions).map(m => [m.id, m.actions]));
export const AGENT_APPS = BUILT_INS.filter(m => m.agent).map(m => m.id);

const pages = BUILT_INS.filter(m => m.page);
export const MODULE_PAGES = pages.map(m => m.path ?? m.id);
export const MODULE_PATHS = Object.freeze(Object.fromEntries(BUILT_INS.filter(m => m.path).map(m => [m.id, m.path])));
export const IDENTITY_MODULES = Object.freeze(Object.fromEntries(pages.toSorted((a, b) => a.audience - b.audience)
  .map(m => [m.id, Object.freeze(["team"])])));
export const NEXUS_ORDER = BUILT_INS.filter(m => m.tile).sort((a, b) => a.tile - b.tile).map(m => m.tileId ?? m.id);
