import { UUID } from './roles.mjs';
import { IamGateError } from './auth-oidc/puerta-altas.mjs';

const MAX_ATTEMPTS = 5;
// Longer than the IAM client's 15 s deadline, so a live claim is never taken twice.
const LEASE_MS = 60000;
export class AdoptedResendError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const requireValue = (condition, status, code) => { if (!condition) throw new AdoptedResendError(status, code); };

// Adoption is valid only while the exact identity generation is still linked and the person is active.
const ELIGIBLE = `SELECT a.user_id, a.issuer, a.subject, a.link_generation
  FROM oiksys_adoptions a JOIN oiksys_users u ON u.id=a.user_id
  JOIN oiksys_identities i ON i.user_id=a.user_id AND i.issuer=a.issuer AND i.subject=a.subject
    AND i.generation=a.link_generation
  WHERE a.undone_at IS NULL AND u.status='active' AND i.last_seen IS NULL AND a.issuer=$1`;

export class AdoptedResends {
  constructor({ db, puerta: iamGate, issuer, now = Date.now }) {
    this.db = db; this.puerta = iamGate; this.issuer = issuer; this.now = now;
  }
  async list() {
    return this.db.query(`SELECT a.user_id, COALESCE(r.state, 'ready') AS state, r.id AS request_id
      FROM (${ELIGIBLE}) a LEFT JOIN LATERAL (
        SELECT id, state FROM adopted_resend_requests WHERE user_id=a.user_id ORDER BY sequence DESC LIMIT 1
      ) r ON true ORDER BY a.user_id`, [this.issuer]);
  }
  async audit(tx, actor, user, id, action) {
    await tx.run('INSERT INTO adopted_resend_audit (at,actor,user_id,request_id,action) VALUES ($1,$2,$3,$4,$5)',
      [this.now(), actor, user, id, action]);
  }
  async resend(actor, userId, requestId, authorized) {
    requireValue(actor?.can_manage_roles === true, 403, 'forbidden');
    requireValue(typeof userId === 'string' && UUID.test(userId) && typeof requestId === 'string' && UUID.test(requestId), 400, 'invalid_request');
    userId = userId.toLowerCase(); requestId = requestId.toLowerCase();
    // Enqueue only: the IAM call takes longer than the proxy waits for response headers (#1433), so the 30 s
    // drain sends it with the same UUID and retry rules once the pending row and its audit entry are committed.
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      requireValue(await authorized(tx), 403, 'forbidden');
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      const [prior] = await tx.query('SELECT user_id FROM adopted_resend_requests WHERE id=$1 FOR UPDATE', [requestId]);
      if (prior) { requireValue(prior.user_id === userId, 409, 'request_conflict'); return; }
      const [adopted] = await tx.query(`${ELIGIBLE} AND a.user_id=$2 FOR UPDATE OF a, i, u`, [this.issuer, userId]);
      requireValue(adopted, 409, 'not_eligible');
      const [pending] = await tx.query("SELECT id FROM adopted_resend_requests WHERE user_id=$1 AND state='pending'", [userId]);
      requireValue(!pending, 409, 'resend_in_progress');
      const now = this.now();
      await tx.run(`INSERT INTO adopted_resend_requests (id,user_id,issuer,subject,link_generation,actor,state,next_attempt,created,updated)
        VALUES ($1,$2,$3,$4,$5,$6,'pending',$7,$7,$7)`,
        [requestId, userId, adopted.issuer, adopted.subject, adopted.link_generation, actor.id, now]);
      await this.audit(tx, actor.id, userId, requestId, 'adopted_resend_requested');
    });
  }
  // The IAM call (~7 s live, 15 s deadline) runs outside any transaction, so it never holds the global settings
  // or identity-map locks (#1437). A claim leases the row: it stays `pending` (the contract's state) but its
  // next_attempt moves LEASE_MS ahead and attempts goes up, which together stamp the claim. If the process dies
  // before recording the result, the lease expires and the drain sends again with the same UUID; the gate is
  // idempotent on `solicitud`, so a replay sends no second mail.
  async process(id, { due = false } = {}) {
    const claim = await this.claim(id, due);
    if (!claim) return;
    let failure = null;
    try {
      const result = await this.puerta.orden('reenviar', { subject: claim.subject, solicitud: claim.id });
      // Like the resend of an invitation: the gateway may add when the link expires.
      if (result?.ok !== true) throw new IamGateError(503, 'iam_invalid_response');
    } catch (error) {
      if (!(error instanceof IamGateError)) throw error; // unexpected: the lease brings it back
      failure = error;
    }
    await this.record(claim, failure);
  }
  async claim(id, due) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      const [row] = await tx.query('SELECT * FROM adopted_resend_requests WHERE id=$1 FOR UPDATE', [id]);
      if (!row || row.state !== 'pending' || (due && Number(row.next_attempt) > this.now())) return null;
      if (!await this.eligible(tx, row) || row.attempts >= MAX_ATTEMPTS) {
        await tx.run("UPDATE adopted_resend_requests SET state='rejected', updated=$2 WHERE id=$1", [id, this.now()]);
        await this.audit(tx, row.actor, row.user_id, id, 'adopted_resend_rejected');
        return null;
      }
      const lease = this.now() + LEASE_MS;
      await tx.run('UPDATE adopted_resend_requests SET attempts=attempts+1, next_attempt=$2, updated=$3 WHERE id=$1',
        [id, lease, this.now()]);
      return { ...row, prior: row.attempts, attempts: row.attempts + 1, lease };
    });
  }
  eligible(tx, row) {
    return tx.query(`${ELIGIBLE} AND a.user_id=$2 AND a.subject=$3 AND a.link_generation=$4 FOR UPDATE OF a, i, u`,
      [row.issuer, row.user_id, row.subject, row.link_generation]).then(rows => rows.length > 0);
  }
  async record(claim, failure) {
    await this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      const [row] = await tx.query('SELECT state, attempts, next_attempt FROM adopted_resend_requests WHERE id=$1 FOR UPDATE', [claim.id]);
      // Only the current claim records: after its lease expired another one owns the row, or already recorded it.
      if (row?.state !== 'pending' || row.attempts !== claim.attempts || Number(row.next_attempt) !== claim.lease) return;
      const { id, actor, user_id: user } = claim;
      if (!failure) {
        // The gate accepted it and checks eligibility itself, so a change during the call does not undo the send.
        await tx.run("UPDATE adopted_resend_requests SET state='sent', updated=$2 WHERE id=$1", [id, this.now()]);
        await this.audit(tx, actor, user, id, 'adopted_resent');
        return;
      }
      const rejected = failure.code === 'iam_rejected' || claim.attempts >= MAX_ATTEMPTS || !await this.eligible(tx, claim);
      await tx.run('UPDATE adopted_resend_requests SET state=$2, next_attempt=$3, updated=$4 WHERE id=$1',
        [id, rejected ? 'rejected' : 'pending', this.now() + Math.min(3600000, 30000 * 2 ** Math.min(claim.prior, 7)), this.now()]);
      await this.audit(tx, actor, user, id, rejected ? 'adopted_resend_rejected' : 'adopted_resend_retry_scheduled');
    });
  }
  async drain() {
    if (this.draining) return;
    this.draining = true;
    try {
      const rows = await this.db.query("SELECT id FROM adopted_resend_requests WHERE state='pending' AND next_attempt <= $1 ORDER BY next_attempt LIMIT 10", [this.now()]);
      for (const row of rows) await this.process(row.id, { due: true });
    } finally { this.draining = false; }
  }
}
