// Draft #631: durable BFF consent state. No identity comes from an MCP request.
import { createHash } from 'node:crypto';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REQUEST = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;
const VERSION = /^[A-Za-z0-9._-]{1,64}$/;
const SLUG = /^[A-Za-z0-9_-]{1,100}$/;
const DAY = 86_400_000;
const PLANE_ACK_SUMMARY = createHash('sha256').update('{"schema":"oiksys-plane-mcp-credential.v1","status":"revoked"}').digest('hex');
const failure = (code, status = 503) => Object.assign(new Error(code), { code, status });
const check = (ok, code = 'invalid_request', status = 400) => { if (!ok) throw failure(code, status); };
const requestHash = value => createHash('sha256').update(value).digest('hex');
const id = value => typeof value === 'string' && UUID.test(value);
const noBindingFields = ['user_id', 'identity_issuer', 'identity_subject', 'identity_generation',
  'plane_user_id', 'plane_link_generation', 'link_issuer', 'link_subject', 'plane_link_id', 'workspace_slug',
  'handoff_at', 'handoff_expires_at', 'connection_id', 'receipt_id', 'accepted_at', 'consent_version',
  'consent_hash', 'completed_receipt_id', 'completed_at', 'revocation_id', 'plane_ack_at',
  'plane_ack_summary', 'plane_ack_received_at'];
const noBindingValid = row => row.state === 'terminal' && row.final_kind === 'no_binding'
  && row.terminal_at !== null && row.plane_revoke_pending === false
  && noBindingFields.every(key => row[key] === null);
const hasAssignedEvidence = (row, receipts) => ['connection_id', 'receipt_id', 'completed_receipt_id',
  'accepted_at', 'completed_at', 'revocation_id', 'plane_ack_at', 'plane_ack_summary', 'plane_ack_received_at']
  .some(key => row[key] !== null) || row.plane_revoke_pending !== false || receipts.length > 0;
const text = value => typeof value === 'string' && value.length > 0 && value.length <= 2048;
// Shared by selection and the locked update: staged records must not occupy
// the batch ahead of handoffs which can actually expire.
const EXPIRABLE = `b.state='pending' AND b.final_kind IS NULL AND b.handoff_expires_at <= $1 AND b.connection_id IS NULL
  AND b.receipt_id IS NULL AND b.completed_receipt_id IS NULL AND b.accepted_at IS NULL
  AND b.completed_at IS NULL AND b.plane_revoke_pending=false AND b.revocation_id IS NULL
  AND b.plane_ack_at IS NULL AND b.plane_ack_summary IS NULL AND b.plane_ack_received_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM mcp_consent_receipts r WHERE r.request_hash=b.request_hash)`;

export class ConsentBindings {
  constructor({ db, current, now = Date.now }) {
    if (!db || typeof current !== 'function') throw new Error('consent_binding_unavailable');
    Object.assign(this, { db, current, now });
  }

  // Identity changes and consent operations take the same lock before any row
  // locks. This keeps disable and receipt/proof atomic without a lock inversion.
  tx(fn) {
    return this.db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('oiksys.identity-map'))");
      return fn(tx);
    });
  }

  async unlinkedHandoff(request) {
    check(typeof request === 'string' && REQUEST.test(request));
    const hash = requestHash(request);
    return this.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['mcp-consent:' + hash]);
      const [row] = await tx.query('SELECT * FROM mcp_consent_bindings WHERE request_hash=$1 FOR UPDATE', [hash]);
      if (row) {
        const receipts = await tx.query('SELECT 1 FROM mcp_consent_receipts WHERE request_hash=$1 LIMIT 1', [hash]);
        check(noBindingValid(row) && !receipts.length, 'unavailable', 503);
        return;
      }
      await tx.query("INSERT INTO mcp_consent_bindings (request_hash, state, terminal_at, final_kind) VALUES ($1, 'terminal', $2, 'no_binding')",
        [hash, this.now()]);
    });
  }

  async cancelRequest(request) {
    check(typeof request === 'string' && REQUEST.test(request));
    const hash = requestHash(request);
    return this.tx(async tx => {
      const row = await this._locked(tx, request);
      const receipts = await tx.query('SELECT 1 FROM mcp_consent_receipts WHERE request_hash=$1 LIMIT 1', [hash]);
      const assigned = hasAssignedEvidence(row, receipts);
      if (assigned) {
        check(!row.final_kind, 'unavailable', 503);
        throw failure('binding_present', 409);
      }
      check(['pending', 'terminal'].includes(row.state), 'unavailable', 503);
      if (row.final_kind) {
        check(row.state === 'terminal' && row.terminal_at !== null && ['no_binding', 'revoked'].includes(row.final_kind)
          && (row.final_kind !== 'no_binding' || noBindingValid(row)), 'unavailable', 503);
        return { status: row.final_kind };
      }
      check(row.state !== 'terminal' || row.terminal_at !== null, 'unavailable', 503);
      await tx.query("UPDATE mcp_consent_bindings SET state='terminal', terminal_at=COALESCE(terminal_at,$2), final_kind='revoked' WHERE request_hash=$1", [hash, this.now()]);
      return { status: 'revoked' };
    });
  }

  async expireUnassigned() {
    return this.tx(async tx => {
      const candidates = await tx.query(`SELECT b.request_hash FROM mcp_consent_bindings b
        WHERE ${EXPIRABLE} ORDER BY b.request_hash LIMIT 100`, [this.now()]);
      let expired = 0;
      for (const { request_hash: hash } of candidates) {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['mcp-consent:' + hash]);
        expired += await tx.run(`UPDATE mcp_consent_bindings b SET state='terminal', terminal_at=$1, final_kind='revoked'
          WHERE b.request_hash=$2 AND ${EXPIRABLE}`, [this.now(), hash]);
      }
      return expired;
    });
  }

  // Only server-side authenticated handoff calls this method with a resolved binding.
  async handoff(request, resolved, expiry) {
    check(typeof request === 'string' && REQUEST.test(request));
    const fields = ['user_id', 'identity_issuer', 'identity_subject', 'identity_generation', 'plane_user_id',
      'plane_link_generation', 'link_issuer', 'link_subject', 'plane_link_id', 'workspace_slug'];
    check(resolved && fields.every(k => text(resolved[k])) && id(resolved.user_id)
      && ['identity_generation', 'plane_user_id', 'plane_link_generation', 'plane_link_id'].every(k => id(resolved[k]))
      && SLUG.test(resolved.workspace_slug) && Number.isSafeInteger(expiry) && expiry > this.now());
    const hash = requestHash(request), now = this.now();
    const result = await this.tx(async tx => {
      // Also serialize the first insert, where no row exists yet to lock.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['mcp-consent:' + hash]);
      const [row] = await tx.query('SELECT * FROM mcp_consent_bindings WHERE request_hash=$1 FOR UPDATE', [hash]);
      if (row) {
        check(row.state === 'pending' && Number(row.handoff_expires_at) > now
          && fields.every(k => String(row[k]) === resolved[k]), 'receipt_conflict', 409);
        if (!await this._live(tx, row)) return null;
        return Number(row.handoff_expires_at);
      }
      check(await this.current(tx, resolved), 'unavailable', 503);
      await tx.query(`INSERT INTO mcp_consent_bindings
        (request_hash, user_id, identity_issuer, identity_subject, identity_generation, plane_user_id,
         plane_link_generation, link_issuer, link_subject, plane_link_id, workspace_slug, handoff_at, handoff_expires_at, state)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending')`,
      [hash, ...fields.map(k => resolved[k]), now, expiry]);
      return expiry;
    });
    if (result === null) throw failure('unavailable', 503);
    return result;
  }

  async _locked(tx, request) {
    check(typeof request === 'string' && REQUEST.test(request));
    const hash = requestHash(request);
    await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ['mcp-consent:' + hash]);
    const [row] = await tx.query('SELECT * FROM mcp_consent_bindings WHERE request_hash=$1 FOR UPDATE', [hash]);
    check(row, 'unavailable', 503);
    return row;
  }

  async _live(tx, row) {
    if (await this.current(tx, row)) return true;
    await tx.query("UPDATE mcp_consent_bindings SET state='terminal', terminal_at=$2, plane_revoke_pending=(connection_id IS NOT NULL) WHERE request_hash=$1",
      [row.request_hash, this.now()]);
    return false;
  }

  async accept(claims) {
    const { request, connection_id: conn, receipt_id: receipt, accepted_at: accepted, consent_version: version,
      consent_hash: digest } = claims;
    check(id(conn) && id(receipt) && Number.isSafeInteger(accepted) && typeof version === 'string' && VERSION.test(version)
      && typeof digest === 'string' && HASH.test(digest));
    const result = await this.tx(async tx => {
      const row = await this._locked(tx, request);
      check(row.state !== 'terminal', 'receipt_conflict', 409);
      if (!await this._live(tx, row)) return null;
      check(this.now() <= accepted * 1000 + DAY, 'receipt_conflict', 409);
      if (row.state === 'pending' && this.now() >= Number(row.handoff_expires_at)) {
        await tx.query("UPDATE mcp_consent_bindings SET state='terminal', terminal_at=$2, plane_revoke_pending=(connection_id IS NOT NULL) WHERE request_hash=$1",
          [row.request_hash, this.now()]);
        return { expired: true };
      }
      const matches = row.connection_id === conn && row.receipt_id === receipt && Number(row.accepted_at) === accepted
        && row.consent_version === version && row.consent_hash === digest;
      if (row.state === 'accepted' || row.state === 'completed') {
        check(matches, 'receipt_conflict', 409);
        return { status: 'accepted' };
      }
      check(row.state === 'pending' && accepted >= Math.floor(Number(row.handoff_at) / 1000)
        && accepted * 1000 < Number(row.handoff_expires_at) && this.now() <= accepted * 1000 + DAY,
      'receipt_conflict', 409);
      try {
        await tx.query("INSERT INTO mcp_consent_receipts (receipt_id, request_hash, kind) VALUES ($1,$2,'accepted')", [receipt, requestHash(request)]);
        await tx.query(`UPDATE mcp_consent_bindings SET state='accepted', connection_id=$2, receipt_id=$3,
          accepted_at=$4, consent_version=$5, consent_hash=$6 WHERE request_hash=$1`,
        [requestHash(request), conn, receipt, accepted, version, digest]);
      } catch (error) { if (error.code === '23505') throw failure('receipt_conflict', 409); throw error; }
      return { status: 'accepted' };
    });
    if (!result) throw failure('unavailable', 503);
    if (result.expired) throw failure('receipt_conflict', 409);
    return result;
  }

  async complete(claims) {
    const { request, connection_id: conn, receipt_id: receipt, accepted_at: accepted, completed_at: completed } = claims;
    check(id(conn) && id(receipt) && Number.isSafeInteger(accepted) && Number.isSafeInteger(completed));
    const result = await this.tx(async tx => {
      const row = await this._locked(tx, request);
      check(row.state !== 'terminal' && row.connection_id === conn && Number(row.accepted_at) === accepted,
        'receipt_conflict', 409);
      if (!await this._live(tx, row)) return null;
      check(this.now() <= completed * 1000 + DAY, 'receipt_conflict', 409);
      if (row.state === 'completed') {
        check(row.completed_receipt_id === receipt && Number(row.completed_at) === completed, 'receipt_conflict', 409);
        return { status: 'completed' };
      }
      check(row.state === 'accepted' && accepted <= completed && completed * 1000 < Number(row.handoff_expires_at)
        && this.now() <= completed * 1000 + DAY, 'receipt_conflict', 409);
      try {
        await tx.query("INSERT INTO mcp_consent_receipts (receipt_id, request_hash, kind) VALUES ($1,$2,'completed')", [receipt, requestHash(request)]);
        await tx.query("UPDATE mcp_consent_bindings SET state='completed', completed_receipt_id=$2, completed_at=$3 WHERE request_hash=$1",
          [requestHash(request), receipt, completed]);
      } catch (error) { if (error.code === '23505') throw failure('receipt_conflict', 409); throw error; }
      return { status: 'completed' };
    });
    if (!result) throw failure('unavailable', 503);
    return result;
  }

  async status(request, conn, receipt) {
    check(id(conn) && id(receipt));
    return this.tx(async tx => {
      const row = await this._locked(tx, request);
      check(row.connection_id === conn && (row.receipt_id === receipt || row.completed_receipt_id === receipt), 'unavailable', 503);
      if (row.state !== 'terminal' && !await this._live(tx, row)) return { status: 'terminal' };
      return { status: row.state === 'terminal' ? 'terminal' : row.state === 'completed' ? 'accepted' : row.state };
    });
  }

  async proof(request, conn, signer) {
    check(id(conn) && typeof signer === 'function');
    const result = await this.tx(async tx => {
      const row = await this._locked(tx, request);
      check(row.connection_id === conn && ['accepted', 'completed'].includes(row.state), 'unavailable', 503);
      if (!await this._live(tx, row)) return null;
      // After the handoff deadline, an unresolved completion is reconciled first.
      check(row.state === 'completed' || this.now() < Number(row.handoff_expires_at), 'unavailable', 503);
      return { proof: signer({ userId: row.user_id, request, connectionId: conn, workspace: row.workspace_slug,
        linkIssuer: row.link_issuer, linkSubject: row.link_subject, planeUserId: row.plane_user_id,
        linkId: row.plane_link_id, now: this.now() }) };
    });
    if (!result) throw failure('unavailable', 503);
    return result;
  }

  async acknowledgePlaneRevocation({ connection_id: conn, revocation_id: revocation, plane_ack_at: ackAt, ack_summary: summary }) {
    check(id(conn) && id(revocation) && Number.isSafeInteger(ackAt) && ackAt > 0
      && typeof summary === 'string' && HASH.test(summary));
    return this.tx(async tx => {
      const [row] = await tx.query('SELECT * FROM mcp_consent_bindings WHERE connection_id=$1 FOR UPDATE', [conn]);
      check(row && row.state === 'terminal', 'receipt_conflict', 409);
      if (row.revocation_id) {
        check(row.revocation_id === revocation && Number(row.plane_ack_at) === ackAt
          && row.plane_ack_summary === summary, 'receipt_conflict', 409);
        return { status: 'acknowledged' };
      }
      check(row.plane_revoke_pending === true, 'receipt_conflict', 409);
      check(ackAt <= Math.floor(this.now() / 1000) && summary === PLANE_ACK_SUMMARY);
      try {
        await tx.query(`UPDATE mcp_consent_bindings SET revocation_id=$2, plane_ack_at=$3,
          plane_ack_summary=$4, plane_ack_received_at=$5, plane_revoke_pending=false WHERE request_hash=$1`,
        [row.request_hash, revocation, ackAt, summary, this.now()]);
      } catch (error) { if (error.code === '23505') throw failure('receipt_conflict', 409); throw error; }
      return { status: 'acknowledged' };
    });
  }

  async scrubTerminals() {
    // Keep only non-reusable identifiers after retention, never while Plane revocation is pending.
    return this.db.run(`UPDATE mcp_consent_bindings SET user_id=NULL, identity_issuer=NULL, identity_subject=NULL,
      identity_generation=NULL, plane_user_id=NULL, plane_link_generation=NULL, link_issuer=NULL, link_subject=NULL,
      plane_link_id=NULL, workspace_slug=NULL, handoff_at=NULL, handoff_expires_at=NULL, accepted_at=NULL,
      consent_version=NULL, consent_hash=NULL, completed_at=NULL
      WHERE state='terminal' AND plane_revoke_pending=false AND user_id IS NOT NULL
        AND ((connection_id IS NULL AND terminal_at <= $1) OR plane_ack_received_at <= $1)`,
    [this.now() - 30 * DAY]);
  }

  async revoke(request, conn) {
    check(id(conn));
    return this.tx(async tx => {
      const row = await this._locked(tx, request);
      if (row.final_kind) {
        const receipts = await tx.query('SELECT 1 FROM mcp_consent_receipts WHERE request_hash=$1 LIMIT 1', [row.request_hash]);
        check(row.state === 'terminal' && row.terminal_at !== null && ['no_binding', 'revoked'].includes(row.final_kind)
          && !hasAssignedEvidence(row, receipts) && (row.final_kind !== 'no_binding' || noBindingValid(row)), 'unavailable', 503);
        throw failure('request_finalized', 409);
      }
      check(!row.connection_id || row.connection_id === conn, 'receipt_conflict', 409);
      if (row.state !== 'terminal' || !row.connection_id) {
        try {
          await tx.query(`UPDATE mcp_consent_bindings SET state='terminal', connection_id=$2,
            terminal_at=COALESCE(terminal_at,$3), plane_revoke_pending=true WHERE request_hash=$1`,
          [requestHash(request), conn, this.now()]);
        } catch (error) { if (error.code === '23505') throw failure('receipt_conflict', 409); throw error; }
      }
      return { status: 'terminal' };
    });
  }
}

// Resolve only from the authenticated BFF identity and the configured Plane link service.
export function createBindingResolver({ db, oidcIssuer, workspace, plane }) {
  if (!db || !text(oidcIssuer) || !SLUG.test(workspace ?? '') || !plane || typeof plane.list !== 'function'
      || plane.workspace !== workspace || !text(plane.issuer)) throw new Error('consent_binding_unavailable');
  const resolve = async (tx, person) => {
    const found = await tx.query(`SELECT u.id AS user_id, u.plane_user_id, u.plane_link_generation,
      i.issuer AS identity_issuer, i.subject AS identity_subject, i.generation AS identity_generation
      FROM oiksys_users u JOIN oiksys_identities i ON i.user_id=u.id
      WHERE u.id=$1 AND u.status='active' AND i.issuer=$2 FOR UPDATE OF u, i`, [person, oidcIssuer]);
    if (found.length !== 1) return null;
    const row = found[0];
    if (!id(row.user_id) || !id(row.plane_user_id) || !id(row.plane_link_generation) || !id(row.identity_generation)) return null;
    // The existing oidc-link client has no link_id yet: it must return 503 until its additive contract is implemented.
    const links = await plane.list();
    if (!Array.isArray(links)) throw new Error('consent_binding_unavailable');
    const matching = links.filter(link => link.subject === row.identity_subject && link.plane_user_id === row.plane_user_id);
    if (matching.length > 1) throw new Error('consent_binding_unavailable');
    if (!matching.length) return null;
    // A pre-link_id Plane response is unavailable, not evidence of unlinking.
    if (!id(matching[0].link_id) || typeof matching[0].eligible !== 'boolean') throw new Error('consent_binding_unavailable');
    if (!matching[0].eligible) return null;
    return { ...row, link_issuer: plane.issuer, link_subject: row.identity_subject,
      plane_link_id: matching[0].link_id, workspace_slug: workspace };
  };
  return {
    resolve: person => db.tx(tx => resolve(tx, person)),
    resolveInTransaction: (tx, person) => resolve(tx, person),
    current: async (tx, expected) => {
      const actual = await resolve(tx, expected.user_id);
      return actual !== null && Object.keys(actual).every(key => String(actual[key]) === String(expected[key]));
    },
  };
}
