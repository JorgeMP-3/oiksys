// OikSys frame v1 · Mi perfil, without the DOM. «Tu agente»: what its WhatsApp part shows, decided from
// GET /api/whatsapp-binding. «Tu puesto»: the role and department a person proposes, kept in GET /api/profile.
import { APPLICATIONS, BACKGROUNDS, BLOCKS, DEPARTMENTS, INTERESTS, ROLES, THEMES, emptyProfile } from "../../profile-model.js";

/**
 * The block for a binding, or null when there is nothing to show: only a verified number (the person may accept)
 * or an accepted one (the person may revoke) is shown.
 * @param {object} binding  the answer of GET /api/whatsapp-binding
 * @returns {null | { action: "opt_in" | "revoke", lastFour: string, invite: boolean, request: { action: string, binding_id: string, version: number } }}
 */
export function whatsappBlock(binding) {
  if (!["verified", "opted_in"].includes(binding?.state)) return null;
  const action = binding.state === "verified" ? "opt_in" : "revoke";
  return { action, lastFour: String(binding.last_four ?? ""), invite: action === "opt_in",
    request: { action, binding_id: binding.binding_id, version: binding.version } };
}

// The roles and departments a person may propose, as today's profile names them: [id, label].
export const ROLE_OPTIONS = Object.entries(ROLES), DEPARTMENT_OPTIONS = Object.entries(DEPARTMENTS);
const known = (options, id) => (typeof id === "string" && Object.hasOwn(options, id) ? id : null);

/**
 * Where the person's role stands. The confirmed role is the session's (`user.role`: who administers gave it);
 * the proposal is the profile's. `pending`: there is a proposal nobody has confirmed as it is.
 * @returns {{ confirmed: string | null, role: string | null, department: string | null, pending: boolean }}
 */
export function roleState(user, profile) {
  const confirmed = typeof user?.role === "string" && user.role ? user.role : null;
  const role = known(ROLES, profile?.proposed_role), department = known(DEPARTMENTS, profile?.proposed_department);
  return { confirmed, role, department, pending: role !== null && role !== confirmed };
}

/**
 * The document to save for a new proposal when the BFF has no PATCH. PUT /api/profile replaces the whole document, so everything else the
 * person had (applications, interests, look, blocks, dismissed) goes back exactly as it was just read; without a
 * profile it starts from the empty one. A profile that was «new» becomes «complete», so today's page does not
 * open its first-time assistant again; «skipped» and «complete» stay.
 */
export function withProposal(profile, { role, department }) {
  const base = profile ?? emptyProfile();
  return { ...base, proposed_role: known(ROLES, role), proposed_department: known(DEPARTMENTS, department), status: base.status === "new" ? "complete" : base.status };
}

/**
 * Everything the stored profile says of the person, in words: the proposal and what they chose in the previous
 * interface. A choice this installation no longer names is shown by its ID: what is stored is never hidden.
 * @param {object | null} profile  `profile` of GET /api/profile
 * @returns {null | { id: string, values: string[] }[]}  null: nothing is stored. `values` empty: not chosen
 */
export function storedOf(profile) {
  if (!profile || typeof profile !== "object") return null;
  const name = (options, id) => (Object.hasOwn(options, id) ? options[id] : String(id));
  const one = (options, id) => (typeof id === "string" && id ? [name(options, id)] : []), many = (options, ids) => (Array.isArray(ids) ? ids.map((id) => name(options, id)) : []);
  return [["role", one(ROLES, profile.proposed_role)], ["department", one(DEPARTMENTS, profile.proposed_department)], ["theme", one(THEMES, profile.theme)], ["background", one(BACKGROUNDS, profile.background)],
    ["apps", many(APPLICATIONS, profile.apps)], ["interests", many(INTERESTS, profile.interests)], ["blocks", many(BLOCKS, profile.block_order)], ["dismissed", Array.isArray(profile.dismissed) && profile.dismissed.length ? [String(profile.dismissed.length)] : []]]
    .map(([id, values]) => ({ id, values }));
}

/**
 * What PATCH /api/profile takes for a new proposal: the two keys and nothing else, so the rest of the document
 * (changed, maybe, in another tab) is not written at all. An unknown option is no proposal.
 */
export const proposalPatch = ({ role, department }) => ({ proposed_role: known(ROLES, role), proposed_department: known(DEPARTMENTS, department) });
// Only a BFF image older than PATCH answers 405 to it: then, and only then, the whole document is read and put back.
export const patchMissing = (status) => status === 405;

/**
 * The notice of Inicio for who has no confirmed role: "propose" (nothing proposed yet), "pending" (proposed,
 * waiting for who administers) or null (a confirmed role, the owner, a guest: nothing to say).
 */
export function roleNotice(user, profile) {
  if (!user || user.is_guest || user.is_owner || roleState(user, profile).confirmed) return null;
  return roleState(user, profile).role ? "pending" : "propose";
}

// ── «Qué puedes ver»: the person's own grants (GET /api/bff/v1/profile-permissions, or /my-permissions on an earlier portal,
// oiksys.bff-my-permissions.v1) and usable tools (GET /api/bff/v1/my-tools, oiksys.bff-my-tools.v1), with the client
// names of GET /api/bff/v1/my-clients (oiksys.bff-my-clients.v1). Each read arrives as { status, body }; status 0 is
// no answer. Nothing here guesses: what could not be read is "down", never «No».
export const PERMISSION_APPS = ["clientes", "plane", "anuncios", "crm", "tableros", "mcp"], PERMISSION_ACTIONS = ["leer", "editar", "borrar"];
const okRead = (read) => read?.status >= 200 && read.status < 300;

/**
 * What one action of one app allows. Per client: "all" (a global grant), "some" (`count` clients; `names` are the
 * ones the client list knows, `unnamed` how many it does not, and `names` is null when that list was not read) or
 * "none". Without client scope: "yes" or "no". A grant that is not as the contract says is null.
 */
export function permissionScope(perClient, grant, clients) {
  const scope = scopeOf(perClient, grant, clients);
  return scope && grant.origin && !["none", "no"].includes(scope.scope) ? { ...scope, origin: grant.origin } : scope;
}

function scopeOf(perClient, grant, clients) {
  if (typeof grant?.all !== "boolean" || !Array.isArray(grant.clients)) return null;
  if (!perClient) return { scope: grant.all ? "yes" : "no" };
  if (grant.all) return { scope: "all" };
  const ids = new Set(grant.clients);
  if (!ids.size) return { scope: "none" };
  const names = clients && clients.filter((client) => ids.has(client.id)).map((client) => client.name);
  return { scope: "some", count: ids.size, names: names ?? null, unnamed: names ? ids.size - names.length : ids.size };
}

/**
 * The apps of the answer this page has a name for, in the page's order; null when the answer is not the contract's.
 * `alone`: a company without Plane. The answer names every application of the product, and the company does not have
 * them all: one that gives the person nothing is not there, instead of a «No» about something nobody has.
 * `agents`: whether there is a way to connect one. Everybody of the team has that permission from the first day, and
 * where nobody can connect an agent it says nothing.
 */
export function permissionRows(body, clients = null, { alone = false, agents = true } = {}) {
  if (body?.schema_version !== "oiksys.bff-my-permissions.v1" || !Array.isArray(body.apps)) return null;
  const rows = [];
  for (const id of PERMISSION_APPS) {
    const app = body.apps.find((entry) => entry?.id === id);
    if (!app || (id === "mcp" && !agents)) continue;
    const cells = PERMISSION_ACTIONS.map((action) => permissionScope(app.per_client === true, app.actions?.[action], clients));
    if (typeof app.per_client !== "boolean" || cells.includes(null)) return null;
    // Being in the list of clients is one of several ways to see one: without it there is nothing to say, not a «No».
    if ((alone || id === "clientes") && cells.every((cell) => ["none", "no"].includes(cell.scope))) continue;
    rows.push({ id, perClient: app.per_client, cells: cells.map((cell, i) => ({ action: PERMISSION_ACTIONS[i], ...cell })) });
  }
  // A native application can define an entirely different set of actions.
  for (const app of body.apps) {
    if (!app?.label || PERMISSION_APPS.includes(app.id)) continue;
    if (typeof app.label !== "string" || typeof app.per_client !== "boolean" || !app.actions || !app.action_labels) return null;
    const cells = [];
    for (const [action, grant] of Object.entries(app.actions)) {
      const label = app.action_labels[action], scope = permissionScope(app.per_client, grant, clients);
      if (typeof label !== "string" || !label || !scope) return null;
      cells.push({ action, label, ...scope });
    }
    if (!cells.length || cells.length !== Object.keys(app.action_labels).length) return null;
    rows.push({ id: app.id, label: app.label, perClient: app.per_client, cells });
  }
  return rows;
}

/** The tools block: null (the tools flag is off: no block), "down" or the tools, each with a path inside this site. */
export function toolsBlock(read) {
  if (read === null || read?.status === 404) return null;
  if (!okRead(read) || read.body?.schema_version !== "oiksys.bff-my-tools.v1" || !Array.isArray(read.body.tools)) return { kind: "down" };
  const items = read.body.tools.filter((tool) => typeof tool?.path === "string" && /^\/(?![/\\])/.test(tool.path))
    .map((tool) => ({ title: String(tool.title || tool.name || tool.path), description: typeof tool.description === "string" ? tool.description : "", path: tool.path }));
  return { kind: "ready", items };
}

/**
 * The whole section: "hidden" (a 403: a guest has no panel permissions), "down" (the permissions could not be read) or
 * "ready". The client names are a help: without them the counts stay and
 * `namesUnread` says so.
 */
export function permissionsView({ permissions, tools, clients, alone = false, agents = true }) {
  if (permissions?.status === 403) return { kind: "hidden" };
  const list = okRead(clients) && Array.isArray(clients.body?.clients) ? clients.body.clients.filter((client) => typeof client?.id === "string" && typeof client.name === "string") : null;
  const rows = okRead(permissions) ? permissionRows(permissions.body, list, { alone, agents }) : null;
  if (!rows) return { kind: "down" };
  return { kind: "ready", rows, namesUnread: list === null && rows.some((row) => row.cells.some((cell) => cell.scope === "some")), tools: toolsBlock(tools) };
}
