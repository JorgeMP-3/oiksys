import { APPLICATIONS } from "./installation-roles.mjs";
import { BUILT_INS as SHARED, RESERVED, CLIENT_MODULES as CLIENTS, ACTION_OWNERS as OWNERS } from "../devkit/modules/catalogue.mjs";
export { ACTIONS } from "../devkit/modules/catalogue.mjs";
import { SERVICES } from "./installation.mjs";
import T from "../public/_frame/v1/es.js";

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

export const BUILT_IN_IDS = new Set(BUILT_INS.map(m => m.id));
export const INSTALLED = new Map(APPLICATIONS.map(app => [app.id, app]));
const modules = [...BUILT_INS, ...APPLICATIONS];
export const RESERVED_NAMES = new Set([...RESERVED, ...APPLICATIONS.flatMap(m => [m.id, m.path])]);
export const APPS = modules.filter(m => m.label).map(m => ({ id: m.id, label: m.label, por_cliente: !!m.perClient }));
export const APP_ACTIONS = Object.fromEntries(modules.filter(m => m.actions).map(m => [m.id, m.actions]));
export const ACTION_LABELS = Object.fromEntries(APPLICATIONS.map(m => [m.id, m.labels]));
export const AGENT_APPS = modules.filter(m => m.agent).map(m => m.id);
export const CLIENT_MODULES = [...CLIENTS, ...APPLICATIONS.filter(m => m.perClient && m.actions.includes("leer")).map(m => m.id)];
export const ACTION_OWNERS = [...OWNERS, ...APPLICATIONS.map(m => m.id)];

export const MODULE_PAGES = modules.filter(m => m.page).map(m => m.path ?? m.id);
export const MODULE_PATHS = Object.freeze(Object.fromEntries(modules.filter(m => m.path).map(m => [m.id, m.path])));
const audiences = [...BUILT_INS.filter(m => m.page).toSorted((a, b) => a.audience - b.audience), ...APPLICATIONS];
export const IDENTITY_MODULES = Object.freeze(Object.fromEntries(audiences.map(m => [m.id, Object.freeze(["team"])])));
export const NEXUS_ORDER = BUILT_INS.filter(m => m.tile).sort((a, b) => a.tile - b.tile).map(m => m.tileId ?? m.id);

// The installer supplies upstream addresses. A descriptor can only name paths inside its own namespace.
export const ROUTES = APPLICATIONS.map(({ id, path, page, health, protected: probe, timeout }) =>
  ({ id, path, page, health, protected: probe, timeout }));
