export { ACTIONS, CLIENT_MODULES, ACTION_OWNERS } from "../devkit/modules/catalogue.mjs";
import { BUILT_INS, RESERVED } from "../devkit/modules/catalogue.mjs";

export const RESERVED_NAMES = RESERVED;
export const APPS = BUILT_INS.filter(m => m.label).map(m => ({ id: m.id, label: m.label, por_cliente: !!m.perClient }));
export const APP_ACTIONS = Object.fromEntries(BUILT_INS.filter(m => m.actions).map(m => [m.id, m.actions]));
export const AGENT_APPS = BUILT_INS.filter(m => m.agent).map(m => m.id);

const pages = BUILT_INS.filter(m => m.page);
export const MODULE_PAGES = pages.map(m => m.path ?? m.id);
export const MODULE_PATHS = Object.freeze(Object.fromEntries(BUILT_INS.filter(m => m.path).map(m => [m.id, m.path])));
export const IDENTITY_MODULES = Object.freeze(Object.fromEntries(pages.toSorted((a, b) => a.page - b.page)
  .map(m => [m.id, Object.freeze(["team"])])));
export const NEXUS_ORDER = BUILT_INS.filter(m => m.tile).map(m => m.tile);
