// Acceso rol×sección (oiksys.access.v1, oiksys#140). Las secciones salen del build (content/roles.json); el acceso,
// de la base bff sobre esa semilla. Si la base no responde, vale la semilla: nunca se abre más de lo que abría.
export const ACCESS_SCHEMA = "oiksys.access.v1";
export const LEVELS = ["full", "partial", "none"];
// Solo las secciones que el propio BFF sirve y comprueba (/api/sections/*, canSee). Los módulos (Anuncios,
// Tableros, Administración…) quedan fijos: su entrada la decide identity.v1 en el proxy, y Administración,
// can_manage_roles. Llevar la matriz a los módulos sería otro corte, con cambio de contrato (cc1, 30-10).
export const BFF_SECTIONS = ["home", "plan", "results", "studio", "paid"];

// Quién es la persona ahora, dentro de la transacción de una escritura: invitado o no (no al empezar la petición), su
// rol, su sesión viva y su ancla OIDC. Devuelve su rol vigente, o null si ya no es del equipo. FOR SHARE hace que un
// logout o un paso a invitado esperen a la escritura o la dejen sin fila: nunca terminan entre esta comprobación y
// el INSERT (cx4, #247).
export async function currentPerson(tx, roles, identity, sessionId, at, anchorHolds) {
  const mode = await roles.membership?.current(tx);
  const [person] = mode === '1' ? [] : await tx.query("SELECT is_guest FROM identities WHERE user_id=$1 FOR SHARE", [identity.id]);
  const live = (await tx.query("SELECT 1 FROM sessions WHERE id=$1 AND expires>$2 FOR SHARE", [sessionId, at])).length === 1;
  const guest = mode === '1' ? await roles.membership.resolve(identity.id, null, tx, true, mode) : person ? Boolean(person.is_guest) : null;
  if (guest !== false || !live || !await anchorHolds()) return null;
  return roles.effective({ ...identity, is_guest: guest }, tx);
}
// Lo mismo, para quien administra: su rol vigente si en esta transacción puede gestionar roles, o null.
export async function currentActor(tx, roles, identity, sessionId, at, anchorHolds) {
  const me = await currentPerson(tx, roles, identity, sessionId, at, anchorHolds);
  return me?.can_manage_roles ? me : null;
}

export class AccessStore {
  // roles: el RoleStore, que dice quién administra con la misma foto de la transacción.
  constructor(db, seed, roles, now = Date.now) {
    this.db = db; this.seed = seed; this.roles = roles; this.now = now;
    this.sections = seed.sections.map(s => ({ id: s.id, label: s.label, editable: BFF_SECTIONS.includes(s.id) }));
    // «client» es automático para los invitados y se gobierna con «Los clientes pueden entrar»: no se edita aquí.
    this.editable = seed.roles.filter(r => r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  }
  seedFor(role) { return { ...(this.seed.roles.find(r => r.id === role)?.access ?? {}) }; }
  async matrix(handle = this.db) {
    const out = Object.fromEntries(this.seed.roles.map(r => [r.id, this.seedFor(r.id)]));
    for (const row of await handle.query("SELECT role, section, level FROM role_access"))
      if (this.editable.some(r => r.id === row.role) && BFF_SECTIONS.includes(row.section) && LEVELS.includes(row.level))
        out[row.role][row.section] = row.level;
    return out;
  }
  // El acceso de un rol para canSee. Sin base, la semilla.
  async forRole(role) {
    if (!role) return null;
    try { return (await this.matrix())[role] ?? this.seedFor(role); }
    catch { return this.seedFor(role); }
  }
  async version(handle = this.db) { return (await handle.query("SELECT count(*)::int AS n FROM role_access_audit"))[0].n; }
  async read(actor) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
      const access = await this.matrix(tx);
      return { status: 200, body: { schema_version: ACCESS_SCHEMA, version: await this.version(tx), sections: this.sections,
        roles: this.editable, access: Object.fromEntries(this.editable.map(r => [r.id, access[r.id]])),
        seed: Object.fromEntries(this.editable.map(r => [r.id, this.seedFor(r.id)])) } };
    });
  }
  // authorized(tx): todo lo que hace válido al actor, otra vez dentro de la transacción (invitado o no, rol, sesión y
  // ancla OIDC); devuelve su rol vigente o null. Salir, darse de baja o pasar a invitado con el cuerpo a medias no
  // deja escribir (R3 y siguientes de cx4, #247).
  async update(actor, body, authorized) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const changes = body?.changes, seen = new Set();
    if (!Number.isInteger(body?.version) || !Array.isArray(changes) || !changes.length || changes.length > 200)
      return { status: 400, body: { error: "invalid_access" } };
    for (const change of changes) {
      const key = `${change?.role}\u0000${change?.section}`;
      if (!this.editable.some(r => r.id === change?.role) || !BFF_SECTIONS.includes(change?.section)
        || !LEVELS.includes(change?.level) || seen.has(key)) return { status: 400, body: { error: "invalid_access" } };
      seen.add(key);
    }
    return this.db.tx(async tx => {
      // El mismo bloqueo que ajustes y roles: quién administra no cambia a mitad de esta escritura.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      // authorized devuelve el rol vigente del actor, leído en esta transacción, o null.
      const me = await authorized(tx);
      if (!me) return { status: 403, body: { error: "forbidden" } };
      // Un rol que no es admin no se cambia su propio acceso (cc1, 30-10).
      if (!me.is_owner && me.role !== "admin" && changes.some(c => c.role === me.role)) return { status: 403, body: { error: "own_role" } };
      const current = await this.version(tx);
      if (current !== body.version) return { status: 409, body: { error: "version_conflict", version: current } };
      const before = await this.matrix(tx);
      for (const c of changes) {
        if (before[c.role][c.section] === c.level) continue;
        await tx.run(`INSERT INTO role_access VALUES ($1, $2, $3, $4, $5) ON CONFLICT (role, section)
          DO UPDATE SET level=excluded.level, updated_by=excluded.updated_by, updated_at=excluded.updated_at`, [c.role, c.section, c.level, actor.id, this.now()]);
        await tx.run(`INSERT INTO role_access_audit (actor_id, role, section, previous_level, new_level, changed_at)
          VALUES ($1, $2, $3, $4, $5, $6)`, [actor.id, c.role, c.section, before[c.role][c.section] ?? "none", c.level, this.now()]);
      }
      return { status: 200, body: { version: await this.version(tx) } };
    });
  }
}
