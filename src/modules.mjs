import { APPLICATIONS } from "./installation-roles.mjs";
import { BUILT_INS as SHARED, RESERVED, CLIENT_MODULES as CLIENTS, ACTION_OWNERS as OWNERS } from "../devkit/modules/catalogue.mjs";
export { ACTIONS } from "../devkit/modules/catalogue.mjs";
import { SERVICES } from "./installation.mjs";
import { clientText } from "../public/_frame/v1/client-words.js";

// Portal-only policy and the historical order of the identities.
const portal = {
  plane: { agent: true },
  anuncios: { agent: true, audience: 1 },
  crm: { agent: true, audience: 4 },
  tableros: { agent: true, audience: 2 },
  equipo: { audience: 3 },
  issues: { audience: 5 },
};
const BUILT_INS = SHARED.map(m => ({ ...m, ...portal[m.id] }));

export const BUILT_IN_IDS = new Set(BUILT_INS.map(m => m.id));
export const INSTALLED = new Map(APPLICATIONS.map(app => [app.id, app]));
const modules = [...BUILT_INS, ...APPLICATIONS];
export const RESERVED_NAMES = new Set([...RESERVED, ...APPLICATIONS.flatMap(m => [m.id, m.path])]);
export const APPS = modules.filter(m => m.label).map(m => ({ id: m.id, label: m.label, por_cliente: !!m.perClient }));
/** The same ones as they are read, with the noun of the portal. */
export const namedApps = (noun) => APPS.map(app => app.id === "clientes" ? { ...app, label: clientText(app.label, noun) } : app);
// Keep the directory first in standalone installations and preserve the existing order elsewhere.
if (!SERVICES.plane) APPS.sort((a, b) => Number(b.id === "clientes") - Number(a.id === "clientes"));
export const APP_ACTIONS = Object.fromEntries(modules.filter(m => m.actions).map(m => [m.id, m.actions]));
export const ACTION_LABELS = Object.fromEntries(modules.filter(m => m.labels).map(m => [m.id, m.labels]));
export const AGENT_APPS = modules.filter(m => m.agent).map(m => m.id);
export const CLIENT_MODULES = [...CLIENTS, ...APPLICATIONS.filter(m => m.perClient && m.actions.includes("leer")).map(m => m.id)];
export const ACTION_OWNERS = [...OWNERS, ...APPLICATIONS.map(m => m.id)];

export const MODULE_PAGES = modules.filter(m => m.page).map(m => m.path ?? m.id);
export const MODULE_PATHS = Object.freeze(Object.fromEntries(modules.filter(m => m.path).map(m => [m.id, m.path])));
const audiences = [...BUILT_INS.filter(m => m.page).toSorted((a, b) => a.audience - b.audience), ...APPLICATIONS];
export const IDENTITY_MODULES = Object.freeze(Object.fromEntries(audiences.map(m => [m.id, Object.freeze(["team"])])));

// The installer supplies upstream addresses. A descriptor can only name paths inside its own namespace.
// `lists`: the only addresses of an application that the portal's own pages read (docs/application-barrier.md). `outside`: the
// address that whoever installed it accepted, of one with a way out.
export const ROUTES = APPLICATIONS.map(({ id, path, page, health, protected: probe, timeout, outside, manifest: { interfaz } }) =>
  ({ id, path, page, health, protected: probe, timeout, lists: [...new Set([interfaz.inicio, interfaz.cliente].filter(Boolean))], ...(outside ? { outside } : {}) }));

// The page of the key of an application with a way out has a pass of its own (oiksys.way-out.v1, section 5): `clave:<application>`.
// Whatever is asked about who may go in is asked about the application.
const KEY = "clave:";
export const KEY_AUDIENCES = Object.freeze(APPLICATIONS.filter(m => m.outside).map(m => KEY + m.id));
export const applicationOf = audience => (audience?.startsWith(KEY) ? audience.slice(KEY.length) : audience);
