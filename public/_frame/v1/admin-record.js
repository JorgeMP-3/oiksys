// OikSys frame v1 · the record of Administración, told: one sentence for each change. No DOM and no requests
// (tests/admin-record.test.mjs). An act this page does not know is said with its own name, never hidden.
import A from "./es-admin.js";
import { quoted } from "./agent-reads.js";
import { programName } from "./agents-model.js";
import { LIST, clientNamed } from "./admin-model.js";
import { seen } from "./search-words.js";
import { shortDay } from "./work-dates.js";

const r = A.record;
const people = new Set(["rol", "identidad", "invitacion", "adopted_resend", "mfa", "problema", "membresia"]);
function group(entry) {
  if (entry.kind === "agente" || entry.scope === "agente" || entry.key?.startsWith("agent_program.")) return "agents";
  if (entry.kind === "cliente") return "clients";
  if (people.has(entry.kind) || entry.scope === "persona") return "people";
}

/** Search only the changes already read. The actor is searchable even when the sentence says "you". */
export function daysOf(rows, { filter, query, sentence, who, timeZone, now = Date.now() }) {
  const words = seen(query).split(/\s+/).filter(Boolean), days = new Map();
  const date = new Intl.DateTimeFormat("sv-SE", { timeZone }), today = date.format(now);
  for (const entry of rows) {
    const day = date.format(entry.at);
    if (!days.has(day)) {
      const age = (Date.parse(today) - Date.parse(day)) / 86400000;
      const label = age === 0 || age === 1 ? shortDay(day, today) : new Intl.DateTimeFormat("es-ES", {
        timeZone, day: "numeric", month: "long", ...(age < 7 ? { weekday: "long" } : {}), ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: "numeric" } : {}),
      }).format(entry.at).replace(",", "");
      days.set(day, { day, label, title: label[0].toUpperCase() + label.slice(1), entries: [] });
    }
    if (filter !== "all" && group(entry) !== filter) continue;
    const { title, entries } = days.get(day), { text, detail } = sentence(entry);
    if (words.length) {
      const line = seen([title, text, detail, who(entry.actor, ""), entry.client?.name].join(" "));
      if (!words.every(word => line.includes(word))) continue;
    }
    entries.push({ entry, text, detail });
  }
  const all = [...days.values()];
  return { latest: all[0]?.label, days: all.filter(day => day.entries.length) };
}

/** Only two explicit lists differing in one place tell us that a single client was given or taken away. */
export function clientChange({ app, operation, scope, before, after }, state) {
  if (app !== LIST || operation !== "leer" || scope !== "persona" || !Array.isArray(before) || !Array.isArray(after) || Math.abs(before.length - after.length) !== 1) return null;
  const gave = after.length > before.length, smaller = new Set(gave ? before : after);
  const changed = (gave ? after : before).filter(id => !smaller.has(id));
  if (changed.length !== 1) return null;
  const [kind, name] = clientNamed(state, changed[0]);
  return ["known", "archived"].includes(kind) ? { gave, name, id: state.permits.owners.get(changed[0]) ?? changed[0] } : null;
}

function settingName(key, config) {
  const setting = config?.settings?.find(one => one.key === key);
  return setting?.group === "agent_programs" ? A.agentProgram(setting.label) : A.settingNames[key]?.[0] ?? setting?.label ?? key;
}
const plainValue = (value, roleName) => (value === true ? A.yes.toLowerCase() : value === false ? A.no.toLowerCase() : Array.isArray(value) ? A.list(value.map(roleName)) || r.noRoles : value == null ? r.nothing : String(value));
/**
 * @param {object} entry  a change, as GET /api/admin/audit gives it
 * @param {object} state  what was read of the settings, the pages and the permissions, and the names of people, roles and scopes
 */
export function sentenceOf(entry, state) {
  const result = describe(entry, state);
  return typeof result === "string" ? { text: result } : result;
}

/** The installer, the update and the person loading a list from the server have no entry in Personas. */
export function actorOf({ actor, kind }, who) {
  if (actor?.id === "bff:install") return r.install;
  if (actor?.id === "bff:clients-list") return r.update;
  if (actor?.id === "bff:list") return r.host;
  return who(actor, kind === "identidad" ? r.host : r.system);
}

/** Actions shared with the short history of a person. Only the full record spells out an unknown action. */
export function personAction(entry, by, target, other = r.other) {
  // What the server does by itself when somebody comes in, or when an application is tried.
  if (Object.hasOwn(r.probe, entry.action)) return r.probe[entry.action];
  if (entry.action === "email_set") return r.emailSet(target);
  if (entry.action?.startsWith("email_cleared_")) return r.emailCleared(target);
  if (Object.hasOwn(r.agents, entry.action)) return r.agents[entry.action](by, entry.program ? quoted(programName(entry.program)) : r.someone, target);
  if (entry.action === "problem_deleted" && entry.actor?.id && entry.actor.id === entry.target?.id) return r.deleted(by);
  return Object.hasOwn(r.verbs, entry.action) ? r.said(by, r.verbs[entry.action], target) : other(by, entry.action, entry.target ? target : "");
}

function describe(entry, state) {
  const { config, access, permits, who, roleName, scope, verb, me } = state;
  const by = me && entry.actor?.id === me ? null : actorOf(entry, who), target = who(entry.target);
  const change = (what, before, after) => ({ text: r.changed(by, what), detail: r.values(before, after) });
  if (entry.kind === "rol") return entry.before ? change(r.role(target), roleName(entry.before), roleName(entry.after)) : r.firstRole(by, target, roleName(entry.after));
  const level = (id) => (A.levels[id] ?? id ?? A.levels.none).toLowerCase();
  if (entry.kind === "ajuste") return change(quoted(settingName(entry.key, config)), plainValue(entry.before, roleName), plainValue(entry.after, roleName));
  if (entry.kind === "acceso") return change(r.section(access?.sections?.find((one) => one.id === entry.section)?.label ?? entry.section, roleName(entry.role)), level(entry.before), level(entry.after));
  if (entry.kind === "membresia") {
    const before = r.types[entry.before] ?? entry.before, after = r.types[entry.after] ?? entry.after;
    return { text: r.type(by, target, after), detail: before ? r.values(before, after) : "" };
  }
  if (entry.action === "client_renamed" && entry.before && entry.after) return r.renamed(r.said(by, r.clientVerbs.client_renamed, entry.before), entry.after);
  if (entry.kind === "cliente") {
    const name = entry.client?.name || r.someone;
    return Object.hasOwn(r.clientVerbs, entry.action) ? r.said(by, r.clientVerbs[entry.action], name) : r.other(by, entry.action, name);
  }
  if (entry.kind === "lista") return r.list(by, entry.clients, entry.people);
  if (entry.kind === "aplicacion" && Object.hasOwn(r.applications, entry.action)) return r.applications[entry.action](by, entry.program ? quoted(entry.program) : null);
  if (entry.kind === "github" && Object.hasOwn(r.github, entry.action)) return r.github[entry.action](by, entry.organisation);
  if (entry.kind === "permiso") {
    if (entry.handover) {
      const thing = permits.apps.find(one => one.id === entry.app) ?? { label: entry.app, names: {} };
      const clients = A.list(entry.handover.clients.map(id => clientNamed(state, id)[1]));
      return r.handover(by, target, who(entry.handover.from), clients, entry.app === LIST ? null : thing.label, verb(thing, entry.operation));
    }
    const client = clientChange(entry, state);
    if (client) return (client.gave ? r.gave : r.took)(by, target, client.name);
    const thing = [...permits.apps, ...permits.tools].find((one) => one.id === entry.app) ?? { label: entry.app, byClient: true, names: {} };
    const value = (one) => one == null ? (entry.scope === "persona" ? r.asRole : r.nothing) : one === true ? A.yes.toLowerCase() : one === false ? A.no.toLowerCase() : scope(thing, one) || A.yes.toLowerCase();
    const whose = entry.scope === "rol" ? r.roleOf(roleName(entry.role)) : entry.scope === "agente" ? r.agentOf(permits.agentList.find((one) => one.id === entry.target?.id)?.name ?? target) : target;
    // A module may give a whole label in the first person. Keep it as a quote, outside the actor's sentence.
    const action = verb(thing, entry.operation);
    const what = action.includes(" ") ? r.permission(thing.label, quoted(action), whose) : r.what(thing.label, action.toLowerCase(), whose);
    return change(what, value(entry.before), value(entry.after));
  }
  return personAction(entry, by, target);
}
