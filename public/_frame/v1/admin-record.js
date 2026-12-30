// OikSys frame v1 · the record of Administración, told: one sentence for each change. No DOM and no requests
// (tests/admin-record.test.mjs). An act this page does not know is said with its own name, never hidden.
import A from "./es-admin.js";
import { quoted } from "./agent-reads.js";
import { programName } from "./agents-model.js";

const r = A.record;
function settingName(key, config) {
  const setting = config?.settings?.find(one => one.key === key);
  return setting?.group === "agent_programs" ? A.agentProgram(setting.label) : A.settingNames[key]?.[0] ?? setting?.label ?? key;
}
const plainValue = (value, roleName) => (value === true ? A.yes.toLowerCase() : value === false ? A.no.toLowerCase() : Array.isArray(value) ? A.list(value.map(roleName)) || r.noRoles : value == null ? r.nothing : String(value));
/**
 * @param {object} entry  a change, as GET /api/admin/audit gives it
 * @param {object} o  what was read of the settings, the pages and the permissions, and the names of people, roles and scopes
 */
export function sentenceOf(entry, { config, access, permits, who, roleName, scope, verb }) {
  // The installer's initial grants and the lists written by the update (docs/contracts/oiksys-permisos-v1.md).
  const actor = entry.actor?.id === "bff:install" ? r.install : entry.actor?.id === "bff:clients-list" ? r.update : who(entry.actor, entry.kind === "identidad" ? r.host : r.system), target = who(entry.target);
  // What the server does by itself when somebody comes in, or when an application is tried.
  if (Object.hasOwn(r.probe, entry.action)) return r.probe[entry.action];
  if (entry.action === "email_set") return r.emailSet(target);
  if (entry.action?.startsWith("email_cleared_")) return r.emailCleared(target);
  if (entry.kind === "rol") return entry.before ? r.role(actor, target, roleName(entry.before), roleName(entry.after)) : r.firstRole(actor, target, roleName(entry.after));
  const level = (id) => (A.levels[id] ?? id ?? A.levels.none).toLowerCase();
  if (entry.kind === "ajuste") return r.setting(actor, settingName(entry.key, config), plainValue(entry.before, roleName), plainValue(entry.after, roleName));
  if (entry.kind === "acceso") return r.level(actor, roleName(entry.role), access?.sections?.find((one) => one.id === entry.section)?.label ?? entry.section, level(entry.before), level(entry.after));
  if (entry.kind === "membresia") return r.type(actor, target, r.types[entry.before], r.types[entry.after] ?? entry.after);
  if (entry.action === "client_renamed" && entry.before && entry.after) return r.renamed(actor, r.clientVerbs.client_renamed, entry.before, entry.after);
  if (entry.kind === "cliente") return r.client(actor, r.clientVerbs[entry.action] ?? entry.action, entry.client?.name || r.someone);
  if (Object.hasOwn(r.agents, entry.action)) return r.agents[entry.action](actor, entry.program ? quoted(programName(entry.program)) : r.someone, target);
  if (entry.kind === "github" && Object.hasOwn(r.github, entry.action)) return r.github[entry.action](actor, entry.organisation);
  if (entry.kind === "permiso") {
    const thing = [...permits.apps, ...permits.tools].find((one) => one.id === entry.app) ?? { label: entry.app, byClient: true, names: {} };
    const value = (one) => (one == null ? (entry.scope === "persona" ? r.asRole : r.nothing) : one === true ? A.yes.toLowerCase() : one === false ? A.no.toLowerCase() : scope(thing, one) || A.yes.toLowerCase()).replace(/^de /, "");
    return r.permit(actor, entry.scope === "rol" ? r.roleOf(roleName(entry.role)) : entry.scope === "agente" ? r.agentOf(permits.agentList.find((one) => one.id === entry.target?.id)?.name ?? target) : r.personOf(target), thing.label, verb(thing, entry.operation).toLowerCase(), value(entry.before), value(entry.after));
  }
  if (entry.action === "problem_deleted" && entry.actor?.id && entry.actor.id === entry.target?.id) return `${actor} ${r.verbs.problem_deleted}`;
  return r.verbs[entry.action] ? `${actor} ${r.verbs[entry.action]} ${target}` : r.other(actor, entry.action, entry.target ? target : "");
}
/** What an agent read of a client in a day, with whose it is. The name of the agent is not in the sentence: it could be another one. */
export function readSentence({ person, client, known, questions }) {
  const k = r.reads, did = !questions ? k.known(client.name, known) : !known ? k.asked(client.name, questions) : k.both(client.name, known, questions);
  return `${k.whose(person?.name)} ${did}`;
}
