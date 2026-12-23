import { createHash, randomBytes, randomUUID } from 'node:crypto';

const ID = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;
const VERSION = /^[1-9][0-9]{0,3}$/;
const SECRET = /^oks_pat_[A-Za-z0-9_-]{43}$/;
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function cursor(value, kind) {
  if (value === null || value === undefined) return null;
  try {
    if (typeof value !== 'string' || value.length > 256 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const raw = Buffer.from(value, 'base64url');
    if (raw.toString('base64url') !== value) throw new Error();
    const decoded = JSON.parse(raw.toString('utf8'));
    if (!Array.isArray(decoded) || decoded.length !== 2 || !Number.isSafeInteger(decoded[0]) || decoded[0] < 0
      || typeof decoded[1] !== 'string' || !(kind === 'tokens' ? UUID.test(decoded[1]) : /^[1-9][0-9]{0,18}$/.test(decoded[1]) && BigInt(decoded[1]) <= 9223372036854775807n)) throw new Error();
    return decoded;
  } catch { fail(400, 'invalid_cursor'); }
}
const encodeCursor = (at, id) => Buffer.from(JSON.stringify([at, String(id)])).toString('base64url');

export function createPersonalTokens(db, now = Date.now) {
  async function create(person, { hours = 8, scope = null } = {}, authorized = null) {
    if (!Number.isInteger(hours) || hours < 1 || hours > 24 || (scope !== null &&
      (!Array.isArray(scope) || scope.length > 50 || scope.some(pair => !pair || Object.keys(pair).sort().join(',') !== 'id,version'
        || !ID.test(pair.id) || !VERSION.test(pair.version)) || new Set(scope.map(pair => `${pair.id}@${pair.version}`)).size !== scope.length))) fail(400, 'invalid_request');
    const secret = 'oks_pat_' + randomBytes(32).toString('base64url');
    const id = randomUUID(), prefix = secret.slice(0, 12), at = now(), expires = at + hours * 3600000;
    await db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (authorized && !await authorized(tx)) fail(403, 'forbidden');
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('personal-token:'||$1))", [person]);
      const [{ count }] = await tx.query('SELECT count(*)::int AS count FROM personal_tokens WHERE person_id=$1 AND revoked_at IS NULL AND expires_at>$2', [person, at]);
      if (count >= 3) fail(409, 'token_limit');
      await tx.run('INSERT INTO personal_tokens VALUES ($1,$2,$3,$4,$5,$6,NULL,$7)', [id, hash(secret), prefix, person, at, expires, scope === null ? null : JSON.stringify(scope)]);
      await tx.run("INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,status,at) VALUES ($1,$2,$3,$3,'create',201,$4)", [id, prefix, person, at]);
    });
    return { id, prefix, created_at: at, expires_at: expires, scope, token: secret };
  }
  async function list(person = null, { limit = 50, after = null } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) fail(400, 'invalid_request');
    const pos = cursor(after, 'tokens');
    const owner = person === null ? '$1::text IS NULL' : 'person_id=$1';
    const rows = await db.query(`SELECT id,prefix,person_id,created_at,expires_at,revoked_at,scope FROM personal_tokens
      WHERE ${owner} AND ($2::bigint IS NULL OR (created_at,id)<($2,$3))
      ORDER BY created_at DESC,id DESC LIMIT $4`, [person, pos?.[0] ?? null, pos?.[1] ?? null, limit + 1]);
    const more = rows.length > limit, items = rows.slice(0, limit).map(row => ({ ...row, scope: row.scope === null ? null : JSON.parse(row.scope) }));
    return { items, next: more ? encodeCursor(items.at(-1).created_at, items.at(-1).id) : null };
  }
  async function revoke(id, actor, owner = null, authorized = null) {
    return db.tx(async tx => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      if (authorized && !await authorized(tx)) fail(403, 'forbidden');
      const [row] = await tx.query('UPDATE personal_tokens SET revoked_at=$1 WHERE id=$2 AND revoked_at IS NULL AND ($3::text IS NULL OR person_id=$3) RETURNING id,prefix,person_id', [now(), id, owner]);
      if (!row) return false;
      await tx.run("INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,status,at) VALUES ($1,$2,$3,$4,'revoke',200,$5)", [row.id, row.prefix, row.person_id, actor, now()]);
      return true;
    });
  }
  async function lookup(secret, includeInactive = false) {
    if (typeof secret !== 'string' || !SECRET.test(secret)) return null;
    const [row] = await db.query('SELECT id,prefix,person_id,expires_at,revoked_at,scope FROM personal_tokens WHERE token_hash=$1', [hash(secret)]);
    if (!row || !includeInactive && (row.revoked_at !== null || row.expires_at <= now())) return null;
    return { ...row, scope: row.scope === null ? null : JSON.parse(row.scope) };
  }
  async function takeRate(token) {
    return db.tx(async tx => {
      const at = now();
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('personal-token-rate:'||$1))", [token.id]);
      await tx.run('DELETE FROM personal_token_rates WHERE token_id=$1 AND used_at<=$2', [token.id, at - 60000]);
      const [{ count }] = await tx.query('SELECT count(*)::int AS count FROM personal_token_rates WHERE token_id=$1', [token.id]);
      if (count >= 60) return false;
      await tx.run('INSERT INTO personal_token_rates(token_id,used_at) VALUES ($1,$2)', [token.id, at]);
      return true;
    });
  }
  async function auditUse(token, capability, status) {
    await db.run("INSERT INTO personal_token_audit(token_id,prefix,person_id,actor_id,action,capability,status,at) VALUES ($1,$2,$3,$3,'use',$4,$5,$6)",
      [token.id, token.prefix, token.person_id, capability, status, now()]);
  }
  async function audit(person = null, { limit = 50, after = null } = {}) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) fail(400, 'invalid_request');
    const pos = cursor(after, 'audit');
    const owner = person === null ? '$1::text IS NULL' : 'a.person_id=$1';
    const rows = await db.query(`SELECT a.id::text AS id,a.token_id,a.prefix,a.person_id,a.actor_id,a.action,a.capability,a.status,a.at FROM personal_token_audit a
      WHERE ${owner} AND ($2::bigint IS NULL OR (a.at,a.id)<($2,$3::bigint))
      ORDER BY a.at DESC,a.id DESC LIMIT $4`, [person, pos?.[0] ?? null, pos?.[1] ?? null, limit + 1]);
    const more = rows.length > limit, items = rows.slice(0, limit), last = items.at(-1);
    return { items, next: more ? encodeCursor(last.at, last.id) : null };
  }
  return { create, list, revoke, lookup, takeRate, auditUse, audit };
}
