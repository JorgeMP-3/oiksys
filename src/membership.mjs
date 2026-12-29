import { SERVICES } from "./installation.mjs";

// The legacy boolean is retained independently from the local classification.
export class Membership {
  constructor(db, mode = '0', report = counts => console.warn(JSON.stringify({ event: 'membership_shadow', ...counts })), ownerIds = []) {
    if (!['0', 'sombra', '1'].includes(mode)) throw new Error('Invalid membership mode');
    this.db = db;
    this.mode = mode;
    this.owners = new Set(ownerIds.map(id => id.toLowerCase()));
    this.report = report;
    this.counts = { compared: 0, differences: 0, failures: 0 };
  }

  async current(handle = this.db) {
    const [row] = await handle.query('SELECT mode FROM local_membership_mode WHERE id=1');
    if (!row || !['0', 'sombra', '1'].includes(row.mode) || (!SERVICES.plane && row.mode !== '1')) throw new Error('membership_mode_unavailable');
    return row.mode;
  }

  async resolve(userId, legacy, handle = this.db, lock = false, effectiveMode = null) {
    const mode = effectiveMode ?? await this.current(handle);
    if (mode === '0') return legacy;
    try {
      const [row] = await handle.query(`SELECT member_type FROM local_membership WHERE user_id=$1${lock ? ' FOR SHARE' : ''}`, [userId]);
      const local = row ? row.member_type === 'client' : null;
      if (row && !['team', 'client'].includes(row.member_type)) throw new Error('Invalid membership');
      if (mode === '1') return local;
      this.counts.compared++;
      if (local !== legacy) this.counts.differences++;
    } catch (error) {
      if (mode === '1') throw error;
      this.counts.failures++;
    }
    try { this.report({ ...this.counts }); } catch { /* Reporting cannot affect shadow traffic. */ }
    return legacy;
  }

  async prepare() {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.local_membership_mode'))");
      const [current] = await tx.query('SELECT mode FROM local_membership_mode WHERE id=1 FOR UPDATE');
      if (!current) throw new Error('membership_mode_missing');
      if (current.mode === this.mode) return false;
      await tx.run("INSERT INTO permisos_cambios (tabla) VALUES ('local_membership_mode')");
      await tx.run('UPDATE local_membership_mode SET mode=$1 WHERE id=1', [this.mode]);
      return true;
    });
  }

  async list() {
    return this.db.query(`SELECT p.user_id, coalesce(i.name, '') AS name, m.member_type, a.role
      FROM (SELECT user_id FROM identities UNION SELECT id AS user_id FROM oiksys_users) p
      LEFT JOIN identities i ON i.user_id=p.user_id LEFT JOIN local_membership m ON m.user_id=p.user_id
      LEFT JOIN role_assignments a ON a.user_id=p.user_id
      WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=p.user_id)
      ORDER BY i.name, p.user_id`);
  }

  async change(actor, userId, type, authorized, now = Date.now, beforeChange = async () => {}, afterChange = async () => {}) {
    if (!actor.can_manage_roles || typeof userId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(userId)
        || !['team', 'client'].includes(type) || (type === 'client' && this.owners.has(userId))) return { status: 400, body: { error: 'invalid_membership' } };
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      const live = await authorized(tx);
      if (!live) return { status: 403, body: { error: 'forbidden' } };
      const exists = await tx.query(`SELECT 1 FROM (SELECT user_id FROM identities UNION SELECT id FROM oiksys_users) p
        WHERE p.user_id=$1 AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=p.user_id)`, [userId]);
      if (!exists.length) return { status: 404, body: { error: 'not_found' } };
      const [before] = await tx.query('SELECT member_type FROM local_membership WHERE user_id=$1 FOR UPDATE', [userId]);
      if (before?.member_type !== type) {
        try { await beforeChange(tx, userId, before?.member_type ?? null, type); }
        catch { return { status: 503, body: { error: 'membership_unavailable' } }; }
        await tx.run(`INSERT INTO local_membership (user_id, member_type) VALUES ($1,$2)
          ON CONFLICT (user_id) DO UPDATE SET member_type=excluded.member_type`, [userId, type]);
        await tx.run('INSERT INTO local_membership_audit (actor_id,user_id,previous_type,new_type,changed_at) VALUES ($1,$2,$3,$4,$5)',
          [actor.id, userId, before?.member_type ?? null, type, now()]);
        await afterChange(tx, userId, before?.member_type ?? null, type);
      }
      return { status: 200, body: { user_id: userId, member_type: type } };
    });
  }
}

export async function seedMembership(db, now = Date.now) {
  return db.tx(async tx => {
    await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
    await tx.query('LOCK TABLE identities IN SHARE MODE');
    if ((await tx.query('SELECT 1 FROM local_membership_seed')).length || (await tx.query('SELECT 1 FROM local_membership LIMIT 1')).length)
      throw new Error('membership_seed_already_started');
    const [before] = await tx.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE NOT i.is_guest)::int AS team,
      count(*) FILTER (WHERE i.is_guest)::int AS client FROM identities i
      WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=i.user_id)`);
    await tx.run(`INSERT INTO local_membership (user_id,member_type)
      SELECT i.user_id, CASE WHEN i.is_guest THEN 'client' ELSE 'team' END FROM identities i
      WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=i.user_id)`);
    const [after] = await tx.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE member_type='team')::int AS team,
      count(*) FILTER (WHERE member_type='client')::int AS client FROM local_membership`);
    const [comparison] = await tx.query(`SELECT count(*)::int AS differences FROM identities i FULL JOIN local_membership m ON m.user_id=i.user_id
      WHERE NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=coalesce(i.user_id,m.user_id))
      AND (i.user_id IS NULL OR m.user_id IS NULL OR m.member_type <> CASE WHEN i.is_guest THEN 'client' ELSE 'team' END)`);
    if (comparison.differences || before.total !== after.total || before.team !== after.team || before.client !== after.client)
      throw new Error('membership_seed_mismatch');
    await tx.run('INSERT INTO local_membership_seed (id,seeded_at) VALUES (1,$1)', [now()]);
    return { before, after, differences: comparison.differences };
  });
}
