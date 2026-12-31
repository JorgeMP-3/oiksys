// Fixed server primitives supplied by the devkit. Do not edit the copy in a tool.
import { createPublicKey, verify } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

const TYPE = 'oiksys.identity.v1+jwt';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const CLIENT = /^cl_[0-9a-hjkmnp-tv-z]{26}$/;
const MAX_BODY = 256 * 1024;
const MAX_RESPONSE = 4 * 1024 * 1024;

export class ApiError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const invalidIdentity = () => new ApiError(401, 'unauthenticated');
function decode(part) {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw invalidIdentity();
  const b = Buffer.from(part, 'base64url');
  if (b.toString('base64url') !== part) throw invalidIdentity();
  const value = JSON.parse(b.toString('utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalidIdentity();
  return value;
}

export function verifyIdentity(token, { jwk, issuer, toolId, now = Date.now() }) {
  try {
    if (typeof token !== 'string' || token.length > 8192 || !UUID.test(toolId) || typeof issuer !== 'string' || !issuer || !jwk || jwk.kty !== 'RSA' || typeof jwk.kid !== 'string' || !jwk.kid || jwk.d) throw invalidIdentity();
    const parts = token.split('.');
    if (parts.length !== 3) throw invalidIdentity();
    const header = decode(parts[0]);
    if (Object.keys(header).sort().join(',') !== 'alg,kid,typ' || header.alg !== 'RS256' || header.typ !== TYPE || header.kid !== jwk.kid) throw invalidIdentity();
    const key = createPublicKey({ key: jwk, format: 'jwk' });
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails.modulusLength < 2048 || !/^[A-Za-z0-9_-]+$/.test(parts[2])) throw invalidIdentity();
    const signature = Buffer.from(parts[2], 'base64url');
    if (signature.toString('base64url') !== parts[2] || !verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, signature)) throw invalidIdentity();
    const c = decode(parts[1]);
    const t = Math.floor(now / 1000);
    if (c.iss !== issuer || c.aud !== `herramienta:${toolId}` || !UUID.test(c.sub) || c.member_type !== 'team' ||
      ![c.iat, c.nbf, c.exp].every(Number.isSafeInteger) || c.iat !== c.nbf || c.iat > t || c.exp <= t || c.exp <= c.iat || c.exp - c.iat > 15) throw invalidIdentity();
    return c;
  } catch { throw invalidIdentity(); }
}

export function scopeKey(scope, claims, clientId, clients) {
  if (scope === 'persona') return claims.sub;
  if (scope === 'herramienta') return 'shared';
  if (scope === 'cliente' && CLIENT.test(clientId ?? '') && Array.isArray(clients) && clients.includes(clientId)) return clientId;
  throw new ApiError(404, 'not_found');
}

export async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ApiError(413, 'payload_too_large');
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new ApiError(400, 'invalid_request'); }
}

export function createRouter({ name, identity, handle }) {
  const prefix = `/api/m/${name}/`;
  return createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith(prefix)) throw new ApiError(404, 'not_found');
      if (url.pathname === `${prefix}salud` && req.method === 'GET' && !url.search) return send(res, 200, { ok: true });
      if (!['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) throw new ApiError(405, 'method_not_allowed');
      const claims = verifyIdentity(req.headers['x-oiksys-identity'], identity);
      const result = await handle({ req, url, claims, route: url.pathname.slice(prefix.length - 1) });
      send(res, result.status ?? 200, result.body);
    } catch (e) {
      if (!res.headersSent) send(res, e instanceof ApiError ? e.status : 500, { error: { code: e instanceof ApiError ? e.code : 'internal_error' } });
      else res.destroy();
    }
  });
}
function send(res, status, value) {
  const data = Buffer.from(JSON.stringify(value));
  if (data.length > MAX_RESPONSE) throw new ApiError(500, 'response_too_large');
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, 'cache-control': 'no-store' });
  res.end(data);
}

// Database adapter: query(sql, parameters) and transaction(fn), supported by Postgres and PGlite.
export async function migrate(db, directory) {
  const files = (await readdir(directory)).filter((f) => f.endsWith('.sql')).sort();
  if (!files.length || files.some((f, i) => !new RegExp(`^${String(i + 1).padStart(4, '0')}_[a-z0-9_]+\\.sql$`).test(f))) throw new Error('invalid_migrations');
  await db.query('CREATE TABLE IF NOT EXISTS oiksys_migrations (name text PRIMARY KEY)');
  for (const file of files) {
    await db.transaction(async (tx) => {
      const applied = await tx.query('SELECT name FROM oiksys_migrations WHERE name = $1', [file]);
      if (applied.rows.length) return;
      await tx.query(await readFile(path.join(directory, file), 'utf8'));
      await tx.query('INSERT INTO oiksys_migrations (name) VALUES ($1)', [file]);
    });
  }
}

export function dailyRetention(clean) {
  const run = () => Promise.resolve().then(clean);
  const timer = setInterval(() => { run().catch(() => {}); }, 24 * 60 * 60 * 1000);
  timer.unref();
  return { run, stop: () => clearInterval(timer) };
}

export async function postgresDatabase(url) {
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, { max: 4 });
  const adapt = (client) => ({ query: async (statement, params = []) => ({ rows: await client.unsafe(statement, params) }) });
  return { ...adapt(sql), transaction: (fn) => sql.begin((tx) => fn(adapt(tx))), close: () => sql.end() };
}

/** The identifiers of the clients whose rows this person may see now, sorted. The portal says it in each request. */
export async function visibleClients({ meUrl, token, claims }) {
  let response, body;
  try {
    const endpoint = new URL(meUrl);
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.pathname !== '/internal/identity/v1/me' || endpoint.search || endpoint.hash || endpoint.username || endpoint.password) throw new Error();
    response = await fetch(endpoint, { headers: { 'x-oiksys-identity': token }, redirect: 'error', signal: AbortSignal.timeout(3000) });
    if (!response.ok) throw new Error();
    body = await response.json();
    if (body.schema_version !== 'oiksys.identity.v1' || body.user?.id !== claims.sub || body.authorization_version !== claims.authorization_version || !Number.isFinite(Date.parse(body.valid_until)) || Date.parse(body.valid_until) <= Date.now() || Date.parse(body.valid_until) > claims.exp * 1000 || !Array.isArray(body.clientes) || !Array.isArray(body.clients) || body.clients.length !== 0 || body.clientes.some((c, i, list) => !CLIENT.test(c?.id ?? '') || c.nivel !== 'read' || (i > 0 && list[i - 1].id >= c.id))) throw new Error();
  } catch { throw new ApiError(503, 'identity_unavailable'); }
  return body.clientes.map((c) => c.id);
}

export async function clientScope({ clientId, ...asked }) {
  return scopeKey('cliente', asked.claims, clientId, await visibleClients(asked));
}

/** The first of those rows, as many as `limit` and as fit in half an answer: if there are more, whoever asks says from which one. */
export function firstRows(rows, limit) {
  let n = 0, size = 0;
  while (n < Math.min(rows.length, limit) && (n === 0 || size < MAX_RESPONSE / 2)) size += Buffer.byteLength(JSON.stringify(rows[n++]));
  return rows.slice(0, n);
}

// In-memory Postgres for tests and the simulator; never used by the deployed server.
export async function testDatabase() {
  const { PGlite } = await import('@electric-sql/pglite');
  const pg = new PGlite();
  const adapt = (client) => ({ query: (statement, params = []) => client.query(statement, params) });
  return { ...adapt(pg), transaction: (fn) => pg.transaction((tx) => fn(adapt(tx))), close: () => pg.close() };
}
