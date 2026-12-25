import { IamGateError } from "./auth-oidc/puerta-altas.mjs";
import { UUID } from "./roles.mjs";

// Every caller keeps bff.ajustes until it finishes: so a delayed demotion does not undo a promotion.
export class MfaSync {
  constructor({ db, roles, puerta: iamGate, issuer, now = Date.now }) {
    Object.assign(this, { db, roles, puerta: iamGate, issuer, now });
  }
  async subject(tx, userId) {
    return (await tx.query(`SELECT i.subject FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id
      WHERE i.issuer=$1 AND i.user_id=$2 AND u.status='active'`, [this.issuer, userId]))[0]?.subject ?? null;
  }
  async required(tx, userId, role, values) {
    const effective = this.roles.effectiveRole({ id: userId, is_guest: false }, role, values["administran.roles"]);
    // Whoever configures OikSys's agents (agente · administrar) needs it like an administrator (#1530).
    return effective.can_manage_roles || values["mfa.roles"].includes(role)
      || (await tx.query("SELECT 1 FROM mfa_required_people WHERE user_id=$1", [userId])).length > 0
      || await this.roles.permisos?.administersAgents(tx, userId, role) === true;
  }
  async beforeRequired(tx, userId) {
    const subject = await this.subject(tx, userId);
    if (subject) {
      if (!this.puerta) throw new Error("iam_unavailable");
      const response = await this.puerta.orden("grupo-mfa", { subject, opcional: false });
      if (response?.ok !== true) throw new Error("iam_invalid_response");
    }
  }
  async queue(tx, userId) {
    await tx.run(`INSERT INTO mfa_sync_queue (user_id,next_attempt) SELECT id,$2 FROM oiksys_users WHERE id=$1
      ON CONFLICT (user_id) DO UPDATE SET attempts=0,next_attempt=excluded.next_attempt`, [userId, this.now()]);
  }
  async people() {
    return (await this.db.query("SELECT user_id FROM mfa_required_people ORDER BY user_id")).map(row => row.user_id);
  }
  async setPerson(actor, userId, required, authorized) {
    if (typeof userId !== "string" || !UUID.test(userId) || typeof required !== "boolean") return { status: 400, body: { error: "invalid_request" } };
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (!await authorized(tx)) return { status: 403, body: { error: "forbidden" } };
      const [user] = await tx.query("SELECT status FROM oiksys_users WHERE id=$1", [userId]);
      const mode = await this.roles.membership?.current(tx);
      const [identity] = mode === '1' ? [] : await tx.query("SELECT is_guest FROM identities WHERE user_id=$1", [userId]);
      const guest = mode === '1' ? await this.roles.membership.resolve(userId, null, tx, true, mode) : identity ? Boolean(identity.is_guest) : null;
      if (!user || user.status !== "active" || guest !== false) return { status: 400, body: { error: "invalid_person" } };
      if (required) {
        try { await this.beforeRequired(tx, userId); }
        catch { return { status: 503, body: { error: "iam_unavailable" } }; }
        await tx.run("INSERT INTO mfa_required_people (user_id) VALUES ($1) ON CONFLICT DO NOTHING", [userId]);
      } else await tx.run("DELETE FROM mfa_required_people WHERE user_id=$1", [userId]);
      await this.queue(tx, userId);
      await tx.run("INSERT INTO mfa_people_audit (at,actor,user_id,required) VALUES ($1,$2,$3,$4)", [this.now(), actor.id, userId, required]);
      return { status: 200, body: { user_id: userId, required } };
    });
  }
  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
    const rows = await this.db.query("SELECT user_id FROM mfa_sync_queue WHERE next_attempt <= $1 ORDER BY next_attempt LIMIT 20", [this.now()]);
    for (const { user_id: userId } of rows) await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      const [job] = await tx.query("SELECT * FROM mfa_sync_queue WHERE user_id=$1 FOR UPDATE", [userId]);
      if (!job || job.next_attempt > this.now()) return;
      const subject = await this.subject(tx, userId);
      const [person] = await tx.query("SELECT role FROM role_assignments WHERE user_id=$1", [userId]);
      if (subject) {
        const values = await this.roles.settings.values(tx);
        const required = await this.required(tx, userId, person?.role ?? null, values);
        try {
          const response = await this.puerta.orden("grupo-mfa", { subject, opcional: !required });
          if (response?.ok !== true) throw new IamGateError(503, "iam_unavailable");
        }
        catch (error) {
          if (!(error instanceof IamGateError)) throw error;
          await tx.run("UPDATE mfa_sync_queue SET attempts=attempts+1,next_attempt=$2 WHERE user_id=$1",
            [userId, this.now() + Math.min(3600000, 30000 * 2 ** Math.min(job.attempts, 7))]);
          return;
        }
      }
      await tx.run("DELETE FROM mfa_sync_queue WHERE user_id=$1", [userId]);
    });
    } finally { this.draining = false; }
  }
}
