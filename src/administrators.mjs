import { holdsAddress } from './characters.mjs';
import { effectiveRole } from './roles.mjs';

/**
 * Whoever is of the team now, with an open account and a name that may be shown, in the transaction of whoever calls: their role, and
 * whether they administer. **Only for a server that has asked who may know it**: this is the whole team. With `out`, whoever has no access any more
 * comes too, after the rest and marked: they have no role and administer nothing.
 * @returns {Promise<{ id: string, name: string, role: string | null, can_manage_roles: boolean, out?: true }[]>}
 */
export async function teamNow(tx, membership, roles, { out = false } = {}) {
  const mode = await membership.current(tx);
  const people = await tx.query(`SELECT u.id, u.status, i.name, i.is_guest, a.role FROM oiksys_users u
    JOIN identities i ON i.user_id=u.id LEFT JOIN role_assignments a ON a.user_id=u.id WHERE u.status = ANY($1)
    AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=u.id)`, [out ? ['active', 'disabled'] : ['active']]);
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
  const adminRoles = await roles.adminRoles(tx), team = [];
  for (const person of people) {
    if (typeof person.name !== 'string' || !person.name.trim() || holdsAddress(person.name)) continue;
    if (await membership.resolve(person.id, person.is_guest, preloaded, false, mode) !== false) continue;
    if (person.status !== 'active') { team.push({ id: person.id, name: person.name.trim(), role: null, can_manage_roles: false, out: true }); continue; }
    const { role, can_manage_roles } = effectiveRole({ id: person.id, is_guest: false }, person.role, roles.owners, adminRoles);
    team.push({ id: person.id, name: person.name.trim(), role: role ?? null, can_manage_roles: can_manage_roles === true });
  }
  return team.sort((a, b) => Boolean(a.out) - Boolean(b.out) || a.name.localeCompare(b.name, 'es') || (a.id < b.id ? -1 : 1));
}

/** Of that team, who can give access to `caller`. Administrators need an owner to grant it to them, even if somebody else administers too. */
export const whoGives = (team, roles, caller) => team
  .filter(person => person.can_manage_roles && !(caller?.can_manage_roles && !caller.is_owner && !roles.owners.has(person.id)));

/** Whom `caller` can ask for access: ten names at most, and nothing else of them. */
export const toAsk = (team, roles, caller) => whoGives(team, roles, caller).map(({ name }) => ({ name })).slice(0, 10);

export async function administrators(db, membership, roles, caller) {
  return db.tx(async tx => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    return { schema_version: 'oiksys.bff-administrators.v1', administrators: toAsk(await teamNow(tx, membership, roles), roles, caller) };
  });
}
