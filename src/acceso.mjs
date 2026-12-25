// Access by role×section (oiksys.access.v1, oiksys#140). The sections come from the installation; the
// access, from the bff database over that seed. If the database does not answer, the seed counts: it never opens more
// than it did.
export const ACCESS_SCHEMA = "oiksys.access.v1";
export const LEVELS = ["full", "partial", "none"];
// Only the sections that the BFF itself serves and checks (/api/sections/*, canSee). The modules (Anuncios, Tableros,
// Administración…) stay fixed: identity.v1 decides their entry in the proxy, and can_manage_roles that of
// Administración. Taking the matrix to the modules would be another step, with a change of contract.
export const BFF_SECTIONS = ["home", "plan", "results", "studio", "paid"];

// Who the person is now, inside the transaction of a write: a guest or not (not when the request started), their role,
// their live session and their OIDC anchor. Returns their current role, or null if they are no longer in the team. FOR
// SHARE makes a sign-out, or becoming a guest, wait for the write or leave it with no row: they never finish between
// this check and the INSERT (#247).
export async function currentPerson(tx, roles, identity, sessionId, at, anchorHolds) {
  const mode = await roles.membership?.current(tx);
  const [person] = mode === '1' ? [] : await tx.query("SELECT is_guest FROM identities WHERE user_id=$1 FOR SHARE", [identity.id]);
  const live = (await tx.query("SELECT 1 FROM sessions WHERE id=$1 AND expires>$2 FOR SHARE", [sessionId, at])).length === 1;
  const guest = mode === '1' ? await roles.membership.resolve(identity.id, null, tx, true, mode) : person ? Boolean(person.is_guest) : null;
  if (guest !== false || !live || !await anchorHolds()) return null;
  return roles.effective({ ...identity, is_guest: guest }, tx);
}
// The same, for whoever administers: their current role if in this transaction they may manage roles, or null.
export async function currentActor(tx, roles, identity, sessionId, at, anchorHolds) {
  const me = await currentPerson(tx, roles, identity, sessionId, at, anchorHolds);
  return me?.can_manage_roles ? me : null;
}

export class AccessStore {
  // roles: the RoleStore, which says who administers with the same snapshot as the transaction.
  constructor(db, seed, roles, now = Date.now) {
    this.db = db; this.seed = seed; this.roles = roles; this.now = now;
    this.sections = seed.sections.map(s => ({ id: s.id, label: s.label, editable: s.status !== "soon" && BFF_SECTIONS.includes(s.id) }));
    // «client» is automatic for guests and is governed by «Los clientes pueden entrar»: it is not edited here.
    this.editable = seed.roles.filter(r => r.id !== "client").map(r => ({ id: r.id, label: r.label }));
  }
  seedFor(role) { return { ...(this.seed.roles.find(r => r.id === role)?.access ?? {}) }; }
  async matrix(handle = this.db) {
    const out = Object.fromEntries(this.seed.roles.map(r => [r.id, this.seedFor(r.id)]));
    for (const row of await handle.query("SELECT role, section, level FROM role_access"))
      if (this.editable.some(r => r.id === row.role) && this.sections.some(s => s.id === row.section && s.editable) && LEVELS.includes(row.level))
        out[row.role][row.section] = row.level;
    return out;
  }
  // The access of a role for canSee. With no database, the seed.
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
  // authorized(tx): everything that makes the actor valid, again inside the transaction (guest or not, role, session
  // and OIDC anchor); it returns their current role or null. Signing out, being removed or becoming a guest halfway
  // through the body does not let them write (#247).
  async update(actor, body, authorized) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    const changes = body?.changes, seen = new Set();
    if (!Number.isInteger(body?.version) || !Array.isArray(changes) || !changes.length || changes.length > 200)
      return { status: 400, body: { error: "invalid_access" } };
    for (const change of changes) {
      const key = `${change?.role}\u0000${change?.section}`;
      if (!this.editable.some(r => r.id === change?.role) || !this.sections.some(s => s.id === change?.section && s.editable)
        || !LEVELS.includes(change?.level) || seen.has(key)) return { status: 400, body: { error: "invalid_access" } };
      seen.add(key);
    }
    return this.db.tx(async tx => {
      // The same lock as settings and roles: who administers does not change in the middle of this write.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      // authorized returns the actor's current role, read in this transaction, or null.
      const me = await authorized(tx);
      if (!me) return { status: 403, body: { error: "forbidden" } };
      // A role other than admin does not change its own access.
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
