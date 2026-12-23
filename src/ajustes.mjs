// Ajustes de la plataforma por oiksys.config.v1 (#205, C1a). El panel de administración reúne estos y los de
// cada módulo, pero cada dueño guarda los suyos: aquí solo viven los del BFF. Los propietarios fijos no son
// un ajuste: siguen en su fichero y no se cambian desde el panel, para que nunca falte quien administre.
export const SCHEMA = "oiksys.config.v1";
export const DEFAULT_ADMIN_ROLES = ["admin", "management", "administration"];

export function descriptor(matrix) {
  const roles = matrix.roles.filter(role => role.id !== "client").map(role => ({ value: role.id, label: role.label }));
  return [
    { key: "administran.roles", type: "roles", label: "Quién administra", default: DEFAULT_ADMIN_ROLES.filter(id => roles.some(r => r.value === id)),
      help: "Los roles que dan altas y bajas, confirman roles y cambian estos ajustes. Los propietarios administran siempre.", options: roles },
    { key: "mfa.roles", type: "roles", label: "Segundo factor obligatorio por rol", default: [],
      help: "También se exige siempre a quien administra.", options: roles },
    { key: "personas.incluir_clientes", type: "boolean", label: "Clientes en el directorio", default: false, group: "clientes",
      help: "Si los clientes invitados de Plane aparecen en la lista de personas." },
    // Clientes aparte (#205, oiksys#133). Con false, un invitado no ve sus datos en OikSys; Plane no cambia.
    { key: "clientes.pueden_entrar", type: "boolean", label: "Los clientes pueden entrar", default: true, group: "clientes",
      help: "Si los clientes invitados ven sus proyectos en OikSys. Con «no», ven «Tu acceso no está activo»; su cuenta de Plane no cambia." },
    // Un solo botón (corte final de L3, #506): se enciende en la release que abre la entrada propia (#416) y se
    // apaga desde aquí sin desplegar. Sin la entrada propia abierta no hace nada: la portada sigue con «Entrar con Plane».
    { key: "entrada.un_boton", type: "boolean", label: "Un solo botón: «Entrar»", default: false,
      help: "Con la entrada propia abierta, la portada muestra solo «Entrar», con la cuenta de OikSys. «Entrar con Plane» deja la portada y queda en /auth/login para administrar en una emergencia. Con «no», los dos botones." },
    // Lectura de Jev del productor del host (#634, oiksys.jev-lectura.v1): la lee al empezar cada pasada. De fábrica,
    // lo que tenía el config.json del host el 05-11: imágenes sí, fotogramas no, que cuestan más. Los presupuestos y los techos siguen en el host.
    { key: "jev.imagenes", type: "boolean", label: "Imágenes de los anuncios", default: true, group: "jev",
      help: "Jev ve la imagen de cada anuncio además de sus cifras. Vale desde la pasada siguiente." },
    { key: "jev.fotogramas", type: "boolean", label: "Fotogramas de los vídeos", default: false, group: "jev",
      help: "Jev ve fotogramas de cada vídeo. Necesita las imágenes y tiene su propio techo de gasto. Vale desde la pasada siguiente." },
  ];
}

function valid(setting, value) {
  if (setting.type === "boolean") return typeof value === "boolean";
  return Array.isArray(value) && value.length <= setting.options.length && new Set(value).size === value.length
    && value.every(id => setting.options.some(option => option.value === id));
}

export class SettingsStore {
  constructor(db, matrix, now = Date.now) {
    this.db = db; this.settings = descriptor(matrix); this.now = now;
  }
  async values(handle = this.db) {
    const rows = await handle.query("SELECT key, value FROM settings");
    const stored = new Map(rows.map(row => [row.key, JSON.parse(row.value)]));
    // Un valor guardado que ya no vale (p. ej. un rol que salió de la matriz) cae al de fábrica.
    return Object.fromEntries(this.settings.map(s => [s.key, stored.has(s.key) && valid(s, stored.get(s.key)) ? stored.get(s.key) : s.default]));
  }
  // La versión cuenta los cambios auditados: el PUT la compara para no pisar un cambio de otra persona.
  async version(handle = this.db) { return (await handle.query("SELECT count(*)::int AS n FROM settings_audit"))[0].n; }
  async read(actor) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    return this.db.tx(async tx => {
      // Los valores y su versión pertenecen a la misma foto, aunque otro administrador escriba.
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const values = await this.values(tx);
      return { status: 200, body: { schema_version: SCHEMA, owner: "bff", version: await this.version(tx), can_edit: true,
        settings: this.settings.map(s => ({ ...s, value: values[s.key] })) } };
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
      // Comparte bloqueo con las asignaciones: una revocación no deja autoridad en un PUT pendiente.
      const before = await this.values(tx);
      // Los fotogramas van sobre las imágenes (el productor da error si no): se comprueba con lo vigente, bajo el bloqueo.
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
