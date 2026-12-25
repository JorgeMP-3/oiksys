import { DEFAULT_ADMIN_ROLES } from './admin-settings.mjs';
import { effectiveRole } from './roles.mjs';

export async function administrators(db, membership, roles) {
  return db.tx(async tx => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const mode = await membership.current(tx);
    const people = await tx.query(`SELECT u.id, i.name, i.is_guest, a.role FROM oiksys_users u
      JOIN identities i ON i.user_id=u.id LEFT JOIN role_assignments a ON a.user_id=u.id WHERE u.status='active'
      AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=u.id)`);
    let memberships, failure;
    if (mode !== '0') {
      try { memberships = new Map((await tx.query('SELECT user_id, member_type FROM local_membership')).map(row => [row.user_id, row])); }
      catch (error) { if (mode === '1') throw error; failure = error; }
    }
    const preloaded = { query: async (_sql, [id]) => {
      if (failure) throw failure;
      const row = memberships.get(id);
      return row ? [row] : [];
    } };
    const adminRoles = await roles.setting('administran.roles', DEFAULT_ADMIN_ROLES, tx);
    const names = [];
    for (const person of people) {
      if (typeof person.name !== 'string' || !person.name.trim() || person.name.includes('@')) continue;
      const guest = await membership.resolve(person.id, person.is_guest, preloaded, false, mode);
      if (guest === false && effectiveRole({ id: person.id, is_guest: false }, person.role, roles.owners, adminRoles).can_manage_roles)
        names.push({ name: person.name.trim() });
    }
    names.sort((a, b) => a.name.localeCompare(b.name, 'es'));
    return { schema_version: 'oiksys.bff-administrators.v1', administrators: names.slice(0, 10) };
  });
}
