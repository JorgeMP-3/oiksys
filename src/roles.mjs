// Display roles; they never change the token or the memberships of Plane.
import { DEFAULT_ADMIN_ROLES } from "./admin-settings.mjs";
import { holdsAddress } from "./characters.mjs";
import { forgetPerson } from "./views.mjs";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function effectiveRole(identity, assigned, owners, adminRoles = DEFAULT_ADMIN_ROLES) {
  if (identity.is_guest) return { role: "client", is_owner: false, can_manage_roles: false };
  const owner = owners.has(identity.id), role = assigned ?? (owner ? "admin" : null);
  return { role, is_owner: owner, can_manage_roles: owner || adminRoles.includes(role) };
}
export class RoleStore {
  // settings: the settings of the platform (src/admin-settings.mjs). Who administers comes from there.
  constructor(db, matrix, ownerIds, now = Date.now, settings = null) {
    if (!Array.isArray(ownerIds) || !ownerIds.length || ownerIds.some(id => !UUID.test(id))) throw new Error("Invalid fixed list of owners");
    this.db = db; this.matrix = matrix; this.owners = new Set(ownerIds); this.now = now; this.settings = settings;
  }
  async setting(key, fallback, handle = this.db) { return this.settings ? (await this.settings.values(handle))[key] : fallback; }
  adminRoles(handle = this.db) { return this.setting("administran.roles", DEFAULT_ADMIN_ROLES, handle); }
  // After checking the caller under bff.ajustes, check both sides of the change. Use stored
  // assignments even for disabled people and guests: restoring access revives their role.
  async mayManage(tx, actorId, { people = [], roles = [] }) {
    if (this.owners.has(actorId)) return true;
    if (people.some(id => id === actorId || this.owners.has(id))) return false;
    const admins = await this.adminRoles(tx);
    if (roles.some(role => admins.includes(role))) return false;
    return !people.length || !(await tx.query(
      "SELECT 1 FROM role_assignments WHERE user_id = ANY($1) AND role = ANY($2) LIMIT 1", [people, admins])).length;
  }
  effectiveRole(identity, assigned, adminRoles = DEFAULT_ADMIN_ROLES) {
    return effectiveRole(identity, assigned, this.owners, adminRoles);
  }
  async effective(identity, handle = this.db) {
    const [row] = identity.is_guest ? [] : await handle.query("SELECT role FROM role_assignments WHERE user_id=$1", [identity.id]);
    return this.effectiveRole(identity, row?.role, await this.adminRoles(handle));
  }
  async seen(identity, localGuest = undefined) {
    // Plane's last answer: kept for earlier versions of the portal.
    const row = [identity.id, identity.display_name ?? "", Boolean(identity.is_guest), identity.plane_role ?? null,
      JSON.stringify((identity.projects ?? []).map(project => project.id))];
    const upsert = `INSERT INTO identities (user_id, name, is_guest, plane_role, plane_projects) VALUES ($1, $2, $3, $4, $5)
      ON CONFLICT (user_id) DO UPDATE SET name=excluded.name, is_guest=excluded.is_guest,
        plane_role=excluded.plane_role, plane_projects=excluded.plane_projects`;
    // Whoever first signs in as a guest does not keep what was seeded in advance: with no row in identities,
    // their exceptions could only come from the seeding, and if one day they became team they would revive without
    // anybody giving them. They are withdrawn through permisos (the same lock, audit and version as a PUT): either the
    // exception comes in first and is withdrawn here, or permisos.update sees the row and gives 400.
    const fresh = (localGuest === undefined ? identity.is_guest : localGuest === true) && this.permissions
      && !(await this.db.query("SELECT 1 FROM identities WHERE user_id=$1", [identity.id])).length;
    const legacyGuest = localGuest === undefined && identity.is_guest === true;
    if (!fresh && !legacyGuest) await this.db.run(upsert, row);
    else await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      const [known] = await tx.query("SELECT is_guest FROM identities WHERE user_id=$1 FOR UPDATE", [identity.id]);
      if (legacyGuest && known?.is_guest === false) await forgetPerson(tx, [identity.id]);
      await tx.run(upsert, row);
      if (fresh && !known) await this.permissions.withdrawSeeded(tx, identity.id);
    });
    const effectiveIdentity = localGuest === undefined ? identity : { ...identity, is_guest: localGuest, local_membership: true };
    return { ...effectiveIdentity, ...await this.effective(effectiveIdentity) };
  }
  // levels: the access of the role given by the database (src/access.mjs); without it, the installation matrix.
  canSee(identity, section, levels = null) {
    if (!this.matrix.sections.some(item => item.id === section && item.status !== "soon")) return false;
    if (!identity.role) return ["home", "results", "studio", "paid", "webs"].includes(section) && !identity.is_guest;
    return ["full", "partial"].includes((levels ?? this.matrix.roles.find(role => role.id === identity.role)?.access)?.[section]);
  }
  async list(actor) {
    if (!actor.can_manage_roles) return null;
    const adminRoles = await this.adminRoles();
    const clients = await this.setting("personas.incluir_clientes", false);
    const mode = await this.membership?.current();
    const rows = await this.db.query(`SELECT i.user_id, i.name, ${mode === '1' ? 'NULL AS is_guest' : 'i.is_guest'}, a.role, p.data FROM identities i
      LEFT JOIN role_assignments a ON a.user_id=i.user_id LEFT JOIN profiles p ON p.user_id=i.user_id
      ${clients || mode === '1' ? "" : "WHERE NOT i.is_guest "}ORDER BY i.name, i.user_id`);
    const resolved = [];
    for (const row of rows) {
      const guest = mode === '1' ? await this.membership.resolve(row.user_id, null, this.db, false, mode) : row.is_guest;
      if (guest === null || (guest && !clients)) continue;
      const profile = row.data === null ? null : JSON.parse(row.data);
      resolved.push({ id: row.user_id, display_name: row.name, is_guest: guest,
        ...this.effectiveRole({ id: row.user_id, is_guest: guest }, row.role, adminRoles),
        proposal: profile && { proposed_role: profile.proposed_role ?? null, proposed_department: profile.proposed_department ?? null } });
    }
    return resolved;
  }
  // Current capability of a person by their OikSys id, only with the database: with no row, nobody administers.
  async canManage(userId) {
    const mode = await this.membership?.current();
    const [row] = mode === '1' ? [] : await this.db.query("SELECT is_guest FROM identities WHERE user_id=$1", [userId]);
    const guest = mode === '1' ? await this.membership.resolve(userId, null, this.db, false, mode) : row ? Boolean(row.is_guest) : null;
    return guest === false && (await this.effective({ id: userId, is_guest: false })).can_manage_roles;
  }
  // oiksys.people.v1, reading: just enough to match with Plane. A name with @ (a guest's address used as a name)
  // does not come out.
  async directory(actor) {
    const users = await this.list(actor);
    return users && users.map(u => ({ id: u.id, display_name: typeof u.display_name === "string" && !holdsAddress(u.display_name) ? u.display_name : "",
      role: u.role ?? null, is_guest: u.is_guest === true }));
  }
  // oiksys.clients.v1: the guest clients apart from the team, always and only for whoever
  // administers. The minimum: id and name; a name with @ (the address used as a name) comes out empty.
  async clients(actor) {
    if (!actor.can_manage_roles) return null;
    const mode = await this.membership?.current();
    const rows = await this.db.query(mode === '1' ? "SELECT user_id, name FROM identities ORDER BY name, user_id" : "SELECT user_id, name FROM identities WHERE is_guest ORDER BY name, user_id");
    const result = [];
    for (const row of rows) if (mode !== '1' || await this.membership.resolve(row.user_id, null, this.db, false, mode) === true)
      result.push({ id: row.user_id, display_name: typeof row.name === "string" && !holdsAddress(row.name) ? row.name : "" });
    return result;
  }
  async confirm(actor, userId, role, authorized = null) {
    if (!actor.can_manage_roles) return { status: 403, body: { error: "forbidden" } };
    if (typeof userId !== "string") return { status: 400, body: { error: "invalid_role_assignment" } };
    const mode = await this.membership?.current();
    const [target] = mode === '1' ? [] : await this.db.query("SELECT * FROM identities WHERE user_id=$1", [userId]);
    const targetGuest = mode === '1' ? await this.membership.resolve(userId, null, this.db, false, mode) : target ? Boolean(target.is_guest) : null;
    // «client» is the role of a guest (effectiveRole gives it): it is never assigned to a person of the team.
    if (targetGuest !== false || role === "client" || !this.matrix.roles.some(r => r.id === role))
      return { status: 400, body: { error: "invalid_role_assignment" } };
    return this.db.tx(async tx => {
      // The same lock as the settings serializes the authorization with both ways of revoking it.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (authorized && !await authorized(tx)) return { status: 403, body: { error: "forbidden" } };
      if (!(await this.effective(actor, tx)).can_manage_roles) return { status: 403, body: { error: "forbidden" } };
      if (!await this.mayManage(tx, actor.id, { people: [userId], roles: [role] }))
        return { status: 403, body: { error: "forbidden" } };
      if (await this.membership?.current(tx) === '1' && await this.membership.resolve(userId, null, tx, true, '1') !== false)
        return { status: 400, body: { error: "invalid_role_assignment" } };
      // The earlier role is read under the same row lock as the write: the audit does not cross over.
      const [previous] = await tx.query("SELECT role FROM role_assignments WHERE user_id=$1 FOR UPDATE", [userId]);
      if (this.mfa) {
        const values = await this.settings.values(tx);
        const before = await this.mfa.required(tx, userId, previous?.role ?? null, values);
        const after = await this.mfa.required(tx, userId, role, values);
        if (!before && after) {
          try { await this.mfa.beforeRequired(tx, userId); }
          catch { return { status: 503, body: { error: "iam_unavailable" } }; }
        }
        if (before !== after) await this.mfa.queue(tx, userId);
      }
      await tx.run(`INSERT INTO role_assignments VALUES ($1, $2, $3, $4) ON CONFLICT (user_id)
        DO UPDATE SET role=excluded.role, confirmed_by=excluded.confirmed_by, updated_at=excluded.updated_at`, [userId, role, actor.id, this.now()]);
      await tx.run("INSERT INTO role_audit (actor_id, target_id, previous_role, new_role, confirmed_at) VALUES ($1, $2, $3, $4, $5)",
        [actor.id, userId, previous?.role ?? null, role, this.now()]);
      await this.permissions?.changed?.(tx);
      return { status: 200, body: { user_id: userId, role } };
    });
  }
}
