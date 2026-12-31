// The OikSys this kit works for, from installation.json: its public origin and the GitHub repository that receives
// the proposals ("owner/name", or null when there is none: the kit then only leaves the file to send).
// `repositories` is the organisation where each tool has its private repository, as an address: https://github.com/<name>.
// Without it the kit uploads nothing. http is only for a stand-in on this same computer, which never gets a login.
// `administrator`, with `name` and `mail`, is who receives the file of a proposal; without it, the kit says what they do.
// The file in the repository is an invented company. An installation gives its team a kit with its own file.
import { RESERVED, CLIENT_LIST, CLIENT_MODULES } from "./modules/catalogue.mjs";
import { discover } from "./modules/application.mjs";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import es from "./bin/es.mjs";

// A standalone kit can ship the public roles.json beside installation.json.
// Older kits and installations without a matrix use the same defaults as the portal.
function roleMatrix() {
  const directory = process.env.OIKSYS_INSTALLATION_DIR || (process.env.OIKSYS_KIT_INSTALLATION
    ? dirname(process.env.OIKSYS_KIT_INSTALLATION) : fileURLToPath(new URL(".", import.meta.url)));
  let source;
  try { source = readFileSync(join(directory, "roles.json"), "utf8"); }
  catch (error) {
    if (error.code !== "ENOENT") throw error;
    source = readFileSync(new URL("default-roles.json", import.meta.url), "utf8");
  }
  return { directory, matrix: JSON.parse(source) };
}

export function installedModules() {
  const { directory, matrix } = roleMatrix();
  const apps = discover(directory, matrix);
  return {
    reserved: new Set([...RESERVED, ...apps.flatMap(m => [m.id, m.path])]),
    clients: [CLIENT_LIST, ...CLIENT_MODULES, ...apps.filter(m => m.perClient && m.actions.includes("leer")).map(m => m.id)],
    apps,
  };
}

export function teamRoles() {
  const { roles } = roleMatrix().matrix;
  const ids = roles.map(role => role.id);
  if (!ids.includes("admin") || !ids.includes("client") || new Set(ids).size !== ids.length
      || ids.some(id => typeof id !== "string" || !/^[a-z][a-z0-9_-]{0,40}$/.test(id) || Object.hasOwn(Object.prototype, id) || id === "workspace_admin"))
    throw new Error("Invalid installation roles.json");
  return ids.filter(id => id !== "client");
}

export function installation(file = process.env.OIKSYS_KIT_INSTALLATION || new URL("installation.json", import.meta.url)) {
  let value;
  try { value = JSON.parse(readFileSync(file, "utf8")); } catch { throw new Error(es.installationUnreadable); }
  const { origin, proposals = null, repositories = null, administrator = null } = value ?? {};
  if (typeof origin !== "string" || !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/.test(origin)) throw new Error(es.installationOrigin);
  if (repositories !== null && !/^(?:https:\/\/[a-z0-9.-]+|http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?)\/[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/.test(repositories)) throw new Error(es.installationRepositories);
  if (proposals !== null && !/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(proposals)) throw new Error(es.installationProposals);
  if (administrator !== null && ![administrator?.name, administrator?.mail].every((text) => typeof text === "string" && text.trim() && !/[\u0000-\u001f\u007f]/.test(text))) throw new Error(es.installationAdministrator);
  return { origin, proposals, repositories, administrator };
}
export const { origin: ORIGIN, proposals: PROPOSALS, repositories: REPOSITORIES, administrator: ADMINISTRATOR } = installation();
