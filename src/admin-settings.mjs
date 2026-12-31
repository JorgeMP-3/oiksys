// Settings of the platform through oiksys.config.v1. The Administration panel gathers these and those of each
// module, but each owner keeps its own: only the BFF's live here. The fixed owners are not a setting: they stay in
// their file and are not changed from the panel, so that there is always somebody to administer.
import A from "../public/_frame/v1/es-admin.js";
import { OURS, programs, programState } from "./agent-programs.mjs";
import T from "../public/_frame/v1/es.js";
import { invited } from "../public/_frame/v1/client-words.js";
import { CLIENT_NOUN, SERVICES } from "./installation.mjs";
import { MATRIX } from "./installation-roles.mjs";
export const SCHEMA = "oiksys.config.v1";
export const DEFAULT_ADMIN_ROLES = MATRIX.administrators ?? [];

/** `ours`: which programs of the portal itself the agents of the people have here (`OURS`). Of another one there is no switch. */
export function descriptor(matrix, noun = CLIENT_NOUN, ours = []) {
  const person = (client, other) => invited(client, other, noun);
  const roles = matrix.roles.filter(role => role.id !== "client").map(role => ({ value: role.id, label: role.label }));
  return [
    { key: "administran.roles", type: "roles", label: "Quién administra", default: (matrix.administrators ?? []).filter(id => roles.some(r => r.value === id)),
      help: T.local.adminRolesSetting, options: roles },
    { key: "mfa.roles", type: "roles", label: "Segundo factor obligatorio por puesto", default: [],
      help: "También se exige siempre a quien administra.", options: roles },
    { key: "personas.incluir_clientes", type: "boolean", label: person("Clientes en el directorio", "Personas invitadas en el directorio"), default: false, group: "clientes",
      help: SERVICES.plane ? person("Si los clientes invitados de Plane aparecen en la lista de personas.", "Si las personas invitadas de Plane aparecen en la lista de personas.") : T.local.directorySetting },
    // Clients apart. With false, a guest does not see their data in OikSys; Plane does not change.
    { key: "clientes.pueden_entrar", type: "boolean", label: person("Los clientes pueden entrar", "Las personas invitadas pueden entrar"), default: true, group: "clientes",
      help: SERVICES.plane ? person("Si los clientes invitados ven sus proyectos en OikSys. Con «no», ven «Tu acceso no está activo»; su cuenta de Plane no cambia.", "Si las personas invitadas ven sus proyectos en OikSys. Con «no», ven «Tu acceso no está activo»; su cuenta de Plane no cambia.") : T.local.guestSetting },
    ...[...programs].filter(([id]) => !OURS.has(id) || ours.includes(id)).map(([, { key, label, actions, bot, proposals }]) => ({ key, label, type: "boolean", default: false,
      group: "agent_programs", proposals: proposals === true, help: A.settings.programs[1], ...(actions ? { actions } : {}), ...(bot ? { bot } : {}) })),
    ...(!SERVICES.plane ? [] : [
    // A single button: it is switched on in the release that opens the own sign-in and switched off from
    // here without deploying. With the own sign-in closed it does nothing: the front page goes on with «Entrar con
    // Plane».
    { key: "entrada.un_boton", type: "boolean", label: "Un solo botón: «Entrar»", default: false,
      help: "Con la entrada propia abierta, la portada muestra solo «Entrar», con la cuenta de OikSys. «Entrar con Plane» deja la portada y queda en /auth/login para administrar en una emergencia. Con «no», los dos botones." },
    // Jev's reading by the host's producer (oiksys.jev-lectura.v1): it reads it when each pass starts. At first:
    // images yes, frames no, because they cost more. The budgets and the limits stay on the host.
    { key: "jev.imagenes", type: "boolean", label: "Imágenes de los anuncios", default: true, group: "jev",
      help: "El análisis mira la imagen de cada anuncio además de sus cifras. Vale desde la pasada siguiente." },
    { key: "jev.fotogramas", type: "boolean", label: "Fotogramas de los vídeos", default: false, group: "jev",
      help: "El análisis mira fotogramas de cada vídeo. Necesita las imágenes y tiene su propio techo de gasto. Vale desde la pasada siguiente." },
    ]),
  ];
}

function valid(setting, value) {
  if (setting.type === "boolean") return typeof value === "boolean";
  return Array.isArray(value) && value.length <= setting.options.length && new Set(value).size === value.length
    && value.every(id => setting.options.some(option => option.value === id));
}

export class SettingsStore {
  constructor(db, matrix, now = Date.now, noun = CLIENT_NOUN, ours = []) {
    this.db = db; this.matrix = matrix; this.now = now; this.ours = ours; this.call(noun);
  }
  /** Its texts with the company's word for a client, that can change while the portal runs. */
  call(noun) { this.settings = descriptor(this.matrix, noun, this.ours); }
  async values(handle = this.db) {
    const rows = await handle.query("SELECT key, value FROM settings WHERE key NOT LIKE 'company.%'");
    const stored = new Map(rows.map(row => [row.key, row.key.startsWith("agent_program.") ? row.value === "true" : JSON.parse(row.value)]));
    // Removing one role cannot restore administrator defaults that the company already withdrew.
    return Object.fromEntries(this.settings.map(s => {
      if (!stored.has(s.key)) return [s.key, s.default];
      const value = stored.get(s.key);
      if (s.type === "roles") return [s.key, s.options.filter(o => Array.isArray(value) && value.includes(o.value)).map(o => o.value)];
      return [s.key, valid(s, value) ? value : s.default];
    }));
  }
  // The version counts the audited changes: the PUT compares it so as not to overwrite somebody else's change.
  async version(handle = this.db) { return (await handle.query("SELECT count(*)::int AS n FROM settings_audit"))[0].n; }
  async read(actor) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    return this.db.tx(async tx => {
      // The values and their version belong to the same snapshot, even if another administrator writes.
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const values = await this.values(tx);
      for (const [id, { key }] of programs) values[key] = (await programState(tx, id)).enabled;
      // Only a recorded stop can be attributed. A switch may also be off because its value is unreadable.
      const stopped = [...programs.values()].map(({ key }) => key).filter(key => values[key] === false);
      const rows = stopped.length ? await tx.query(`SELECT DISTINCT ON (key) key, actor_id, changed_at, new_value
        FROM settings_audit WHERE key = ANY($1) ORDER BY key, id DESC`, [stopped]) : [];
      const stops = new Map(rows.filter(row => row.new_value === "false").map(row => [row.key, { by: row.actor_id, at: Number(row.changed_at) }]));
      return { status: 200, body: { schema_version: SCHEMA, owner: "bff", version: await this.version(tx), can_edit: true,
        settings: this.settings.map(s => ({ ...s, value: values[s.key], ...(stops.has(s.key) ? { stopped: stops.get(s.key) } : {}) })) } };
    });
  }
  async update(actor, body, authorized = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const changes = body?.values;
    if (!Number.isInteger(body?.version) || !changes || typeof changes !== "object" || Array.isArray(changes) || !Object.keys(changes).length)
      return { status: 400, body: { error: "invalid_settings" } };
    for (const [key, value] of Object.entries(changes)) {
      const setting = this.settings.find(s => s.key === key);
      if (!setting || !valid(setting, value)) return { status: 400, body: { error: "invalid_settings", key } };
    }
    if (Object.hasOwn(changes, "mfa.roles") && !this.mfa)
      return { status: 503, body: { error: "iam_unavailable" } };
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (authorized && !await authorized(tx)) return { status: 403, body: { error: "forbidden" } };
      if (!actor.is_owner && Object.hasOwn(changes, "administran.roles"))
        return { status: 403, body: { error: "forbidden" } };
      // It shares the lock with the assignments: a revocation leaves no authority in a pending PUT.
      const before = await this.values(tx);
      // The frames go on top of the images (otherwise the producer fails): it is checked against what is in force,
      // under the lock.
      const jev = { ...before, ...changes };
      if (jev["jev.fotogramas"] === true && jev["jev.imagenes"] !== true)
        return { status: 400, body: { error: "invalid_settings", key: "jev.fotogramas" } };
      const [assigned] = actor.is_owner ? [] : await tx.query("SELECT role FROM role_assignments WHERE user_id=$1", [actor.id]);
      if (actor.is_guest || (!actor.is_owner && !before["administran.roles"].includes(assigned?.role)))
        return { status: 403, body: { error: "forbidden" } };
      const current = await this.version(tx);
      if (current !== body.version) return { status: 409, body: { error: "version_conflict", version: current } };
      if (this.mfa && (changes["administran.roles"] || changes["mfa.roles"])) {
        const after = { ...before, ...changes };
        const people = await tx.query("SELECT user_id,role FROM role_assignments");
        const synchronize = [];
        for (const person of people) {
          const wasRequired = await this.mfa.required(tx, person.user_id, person.role, before);
          const willRequire = await this.mfa.required(tx, person.user_id, person.role, after);
          if (!wasRequired && willRequire) {
            try { await this.mfa.beforeRequired(tx, person.user_id); }
            catch { return { status: 503, body: { error: "iam_unavailable" } }; }
          }
          if (wasRequired !== willRequire) synchronize.push(person.user_id);
        }
        for (const userId of synchronize) await this.mfa.queue(tx, userId);
      }
      for (const [key, value] of Object.entries(changes)) {
        await tx.run(`INSERT INTO settings VALUES ($1, $2, $3, $4) ON CONFLICT (key)
          DO UPDATE SET value=excluded.value, updated_by=excluded.updated_by, updated_at=excluded.updated_at`, [key, JSON.stringify(value), actor.id, this.now()]);
        await tx.run("INSERT INTO settings_audit (actor_id, key, previous_value, new_value, changed_at) VALUES ($1, $2, $3, $4, $5)",
          [actor.id, key, JSON.stringify(before[key]), JSON.stringify(value), this.now()]);
      }
      return { status: 200, body: { version: await this.version(tx) } };
    });
  }
}
