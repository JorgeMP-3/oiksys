import T from "../es.mjs";
import { MODULE_PATHS, CLIENT_MODULES, INSTALLED, ROUTES, applicationOf } from "../modules.mjs";
import { posix } from 'node:path';
import { createHash } from 'node:crypto';
import { equalSecret, safeNext } from '../session-store.mjs';
import { REFUSED_PAGE, applicationAt, throughDoor } from '../applications.mjs';
import { searchRateLimit } from '../search-rate-limit.mjs';
import { IDENTITY_ISSUER, IDENTITY_MODULES } from './jwt.mjs';
import { INSTALLATION } from '../installation.mjs';
import { probePerson } from './probe.mjs';

const VERIFY = '/internal/auth/v1/verify', ME = '/internal/identity/v1/me', PROBE = '/internal/identity/v1/sonda';
const PERSON = '/internal/identity/v1/people/';
// Agentes paths: the proxy matches them decoded, case-insensitive and with merged slashes, so only the canonical
// form is accepted (null: ambiguous, refused with 400); 'hermes' is Hermes's panel, which always needs the factor.
export function agentsPath(pathname) {
  let normal;
  try { normal = decodeURIComponent(pathname); } catch { return null; }
  normal = posix.normalize(normal.toLowerCase().replace(/\/{2,}/g, '/'));
  if (normal !== pathname) return null;
  return /^\/agentes\/hermes(?:\/|$)/.test(normal) ? 'hermes' : 'agentes';
}
// The probe can only be asked for from inside the BFF's container (the kit's docker exec): the proxy, the modules and
// the network arrive from another address and get 404, as if it did not exist. Besides, neither listener of the proxy
// ever forwards it (`@internal`).
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
// An assertion with less life than this is not reused: it would reach the module expired (exp is in seconds and the
// module gives no margin) and would give 401. Another is issued; the one there was is never extended.
export const REUSE_MARGIN = 3_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHADOW_TIMEOUT = 2_000;
function runShadow(compute) {
  setImmediate(() => {
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('shadow_timeout')), SHADOW_TIMEOUT); timer.unref(); });
    Promise.race([Promise.resolve().then(compute), timeout])
      .then(result => console.info('identity_client_shadow', JSON.stringify(result.counts)))
      .catch(() => console.error('identity_client_shadow_failed'))
      .finally(() => clearTimeout(timer));
  });
}
// What the browser says it wants something of an application for. Its page is only opened in the frame of the portal, and
// nothing of it is loaded by a page of the portal. A browser that does not say it (before 2023) gets nothing.
const FROM_A_PAGE = new Set(['empty', 'script', 'style', 'image', 'font', 'audio', 'video', 'track', 'json', 'text']);
function behindDoor(req, method, uri) {
  const { origin, 'sec-fetch-dest': dest, 'sec-fetch-site': site } = req.headers, reading = ['GET', 'HEAD'].includes(method);
  if (dest === 'document' && reading && applicationAt(uri.split('?', 1)[0])) throw Object.assign(new Error('outside_the_frame'), { status: 403, location: uri });
  if (dest !== 'iframe' && (!FROM_A_PAGE.has(dest) || site === 'same-origin')) fail(403, 'forbidden');
  // An opaque origin is written «null». Any other page that had found the door out would write its own.
  if (origin === undefined ? !reading : origin !== 'null') fail(403, 'forbidden');
}
// The lists an application gives to Inicio and to the page of a client: the only thing of it the portal asks for with the
// session of the browser, and only to read it.
const LISTS = new Map(ROUTES.map(({ id, lists }) => [id, lists]));
// Everything an application asks for costs the portal work that the others wait for. A person who opens a page with many
// pieces does not reach these numbers.
const DOOR_PACE = { burst: 300, perSecond: 50 }, SERVER_PACE = { burst: 300, perSecond: 100 };
// The only 403 code verify tells apart: the forward_auth of the proxy hands it to the browser as is.
export const SECOND_FACTOR_REQUIRED = 'second_factor_required';
const fail = (status, code) => { throw Object.assign(new Error(code), { status, code }); };
// Hermes's panel only (the own agent): a holder of
// agente · administrar whose session lacks the second factor reads why, in a page of its own when the browser navigates.
// Same 403 and no script; any other request gets the JSON code. Everyone else keeps the generic refusal.
export const SECOND_FACTOR_MESSAGE = T.secondFactor.message;
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function secondFactorPage(addFactor = INSTALLATION.secondFactor) {
  return T.secondFactor.page(SECOND_FACTOR_MESSAGE, escapeHtml(addFactor));
}
const SECOND_FACTOR_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const json = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8',
  'cache-control': 'private, no-store' }).end(JSON.stringify(body));

// Plane down in a session: a mark in identity_snapshots with the time of the outage, and the snapshots with
// clients go away. The mark is not an assertion (its jti comes out in no token) and expires like the snapshots. Issuing
// with clients and withdrawing them go under the same lock per session: an issue that read Plane before the outage no
// longer saves its snapshot. The mark only moves forward: a degradation that arrives late with an earlier time does not
// overwrite that of a more recent outage.
const MARK = 'degraded:', LOCK = "SELECT pg_advisory_xact_lock(hashtext('identity:'||$1))";
export async function withdrawClients(db, sessionId, at) {
  await db.tx(async tx => {
    await tx.query(LOCK, [sessionId]);
    await tx.run(`INSERT INTO identity_snapshots VALUES($1,$2,$3,$4)
      ON CONFLICT (jti) DO UPDATE SET expires=EXCLUDED.expires, body=EXCLUDED.body
      WHERE (identity_snapshots.body::jsonb->>'degraded_at')::bigint < (EXCLUDED.body::jsonb->>'degraded_at')::bigint`, [MARK + sessionId, sessionId, at + 60_000, JSON.stringify({ degraded_at: at })]);
    await tx.run(`DELETE FROM identity_snapshots WHERE session_id=$1 AND body::jsonb->'clients' <> '[]'::jsonb`, [sessionId]);
  });
}

function readIdentity(identity) {
  // OikSys identity without Plane (the own login with no Plane connected, or Plane down): plane_role null and no
  // projects. It comes out with no clients, because Plane still says who sees which client: it never gives more access.
  const local = identity?.plane_role === null && Array.isArray(identity.projects) && identity.projects.length === 0;
  if (!UUID.test(identity?.id) || (!local && ![5, 10, 15, 20].includes(identity.plane_role))
    || !Array.isArray(identity.projects) || identity.projects.length > 500) fail(503, 'identity_unavailable');
  const ids = identity.projects.map(project => project.id);
  if (ids.some(id => !UUID.test(id)) || new Set(ids).size !== ids.length) fail(503, 'identity_unavailable');
  // /nexo/me has no profile fields. The additive Plane reader will supply them later. capabilities is part of the hash
  // of authorization_version: withdrawing the administration changes the version.
  const client = identity.local_membership ? identity.is_guest : local ? identity.is_guest !== false : identity.plane_role === 5;
  return { user: { id: identity.id, member_type: client ? 'client' : 'team', email: null, email_verified: false, language: 'es' },
    clients: ids.sort().map(id => ({ id, level: 'read' })),
    capabilities: { manage_people: identity.can_manage_roles === true, see_clients: false } };
}

// `revalidate(session)`, if given, is called before an assertion already issued is delivered or read: whatever closes a
// session without deleting its row yet (a removal in the map of the own login) counts on the next request.
// `capabilities(userId)`, if given, returns the current capability reading only the BFF's database: withdrawing
// the administration counts on the next request, without waiting for the 15 s assertion to expire.
export function createIdentityHandler({ sessions, signer, authenticate, isInternalRequest, revalidate, secondFactor, secondFactorHolder, capabilities, membership, membershipMode, clientsPanel = '0', panelClients, applicationAllowed, clientNames, b2, personalTokenActive, now = Date.now }) {
  const doorPace = searchRateLimit(now, DOOR_PACE), serverPace = searchRateLimit(now, SERVER_PACE);
  // `secondFactor(session, userId, hermes)`: false when that person must not enter Agentes from that session without the
  // second factor. Asked on every assertion of the agente audience, fresh or cached; without it, Agentes stays
  // closed. `hermes`: Hermes's panel (/agentes/hermes/), where the proof is required whatever the grant says right now.
  // `secondFactorHolder(userId)`: true when that person holds what the factor protects. Asked only after a refusal
  // on verify, so the browser learns that the factor is what is missing (`second_factor_required`, same 403) only from the
  // MFA branch and only if the person holds the grant. A lookup error or anything else keeps the generic refusal.
  const checkApplication = async (audience, user) => {
    const id = applicationOf(audience);
    if (INSTALLED.has(id) && await applicationAllowed?.(id, user) !== true) fail(403, 'module_forbidden');
  };
  const agentsGate = async (session, userId, hermes = false, visible = false) => {
    if (typeof secondFactor !== 'function') fail(503, 'identity_unavailable');
    if (await secondFactor(session, userId, hermes) === true) return;
    let holder = false;
    if (visible && typeof secondFactorHolder === 'function') try { holder = await secondFactorHolder(userId) === true; } catch { /* generic */ }
    fail(403, holder ? SECOND_FACTOR_REQUIRED : 'module_forbidden');
  };
  if (typeof authenticate !== 'function' || typeof isInternalRequest !== 'function') throw new Error('identity_adapter_required');
  // Snapshots in the shared database: /me finds the assertion even if the other instance issued it. The local cache
  // only reuses the same assertion; each use checks the session in the database again.
  const db = sessions.db;
  const cache = new Map(), pending = new Map();
  const prune = async () => {
    await db.run('DELETE FROM identity_snapshots WHERE expires<=$1', [now()]);
    for (const [key, entry] of cache) if (entry.expires <= now()) cache.delete(key);
  };
  async function fresh(req, res, module, local, tool, provenance) {
    const startedAt = now();
    const sourceMode = membershipMode ? await membershipMode() : null;
    const session = local.tokens?.provider === 'sonda'
      ? { ...local, user: await probePerson(db, local, now()) } : await authenticate(req, res, local.behindDoor ? local.id : null);
    if (!session || session.id !== local.id || !UUID.test(session.user?.id)) fail(401, 'authentication_required');
    // An unclassified account may see the guest landing page but cannot obtain a module assertion.
    if (sourceMode === 'local' && membership && await membership(session.user.id) === null) fail(403, 'module_forbidden');
    const value = readIdentity(session.user);
    if (membershipMode && await membershipMode() !== sourceMode) fail(503, 'identity_unavailable');
    // see_clients comes from the setting in force (personas.incluir_clientes), and only for whoever administers.
    if (capabilities) value.capabilities.see_clients = value.capabilities.manage_people && (await capabilities(value.user.id)).see_clients === true;
    if (!signer.allowsMember(module, value.user.member_type)) fail(403, 'module_forbidden');
    await checkApplication(module, value.user.id);
    // Installed applications only get registry IDs, never the person's Plane projects, nor who administers the company. The
    // page of the key is of OikSys, and there whoever administers names the accounts.
    const application = applicationOf(module), installed = INSTALLED.has(application);
    if (installed) value.clients = [];
    if (INSTALLED.has(module)) value.capabilities = { manage_people: false, see_clients: false };
    let shadow;
    if (installed || clientsPanel !== '0' || tool?.datos_propios.alcance === 'cliente') {
      const mappedModule = tool?.datos_propios.alcance === 'cliente' ? tool.datos_propios.clientes_de : application;
      const mapped = CLIENT_MODULES.includes(mappedModule);
      const compute = async () => {
        if (!mapped) return { clientes: [] };
        const result = await panelClients(value.user.id, mappedModule, value.clients, !tool && clientsPanel === 'sombra', value.user.member_type === 'client');
        if (value.user.member_type === 'client') result.clientes = [];
        return result;
      };
      if (clientsPanel === 'sombra' && !tool && !installed) {
        if (mapped) shadow = compute;
      } else {
        const result = await compute();
        value.clientes = result.clientes.map(id => ({ id, nivel: 'read' }));
      }
    }
    if (tool) {
      value.clients = [];
      value.clientes = tool.datos_propios.alcance === 'cliente'
        ? [...new Set(value.clientes.map(client => client.id))].sort().map(id => ({ id, nivel: 'read' })) : [];
    }
    const version = createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const { token, claims } = signer.issue({ user: value.user, authorization_version: version, audience: module, startedAt, now: now(),
      ...(provenance ? { canal: 'herramienta', herramienta: provenance } : {}) });
    const snapshot = { schema_version: 'oiksys.identity.v1', ...value, ...(tool ? { _tool: { nombre: tool.nombre, id: tool.id, datos_propios: tool.datos_propios } } : {}), ...(membershipMode ? { _membership_mode: sourceMode } : {}),
      authorization_version: version, valid_until: new Date(claims.exp * 1000).toISOString() };
    if (!await sessions.active(local.id)) fail(401, 'authentication_required');
    const insert = handle => handle.run('INSERT INTO identity_snapshots VALUES($1,$2,$3,$4)', [claims.jti, local.id, claims.exp * 1000, JSON.stringify(snapshot)]);
    if (!value.clients.length) await insert(db);
    else await db.tx(async tx => {
      await tx.query(LOCK, [local.id]);
      const [mark] = await tx.query('SELECT body FROM identity_snapshots WHERE jti=$1', [MARK + local.id]);
      if (mark && JSON.parse(mark.body).degraded_at >= startedAt) fail(503, 'identity_unavailable');
      await insert(tx);
    });
    const entry = { token, jti: claims.jti, expires: Math.min(Date.parse(snapshot.valid_until), claims.exp * 1000), user: value.user.id,
      capabilities: value.capabilities, member_type: value.user.member_type, membership_mode: sourceMode, shadow };
    if (!provenance) cache.set(local.id + ':' + module, entry);
    return entry;
  }
  async function handleIdentity(req, res) {
    const path = req.url?.split('?')[0];
    const target = path?.startsWith(PERSON) ? path.slice(PERSON.length) : null;
    if (![VERIFY, ME, PROBE].includes(path) && target === null) return false;
    let forbiddenLocation, signInNext, framed = false;
    try {
      if (path === PROBE) {
        if (!LOOPBACK.has(req.socket.remoteAddress)) fail(404, 'not_found');
        if (req.method !== 'GET') fail(405, 'method_not_allowed');
        if (req.url !== path) fail(400, 'invalid_request');
        res.writeHead(204, { 'x-oiksys-identity': signer.probe(now()), 'cache-control': 'private, no-store' }).end();
        return true;
      }
      let claims;
      if (path === ME || target !== null) {
        // That another module's stopped slot does not resolve cannot bring down this one's /me: it is noted and we go
        // on. Only if nobody matches and some name did not resolve, 503; a failure never permits.
        let caller = null, unresolved = false;
        for (const module of signer.modules) {
          try { if (await isInternalRequest(req, applicationOf(module)) === true) { caller = applicationOf(module); break; } }
          catch (error) { if (error.status !== 503) throw error; unresolved = true; }
        }
        if (!caller) fail(unresolved ? 503 : 404, unresolved ? 'identity_unavailable' : 'not_found');
        if (INSTALLED.has(caller) && !serverPace(caller)) fail(429, 'rate_limited');
        try { claims = signer.verify(req.headers['x-oiksys-identity'], now()); }
        catch { fail(401, 'invalid_identity'); }
      }
      if (await isInternalRequest(req, path === VERIFY ? 'proxy' : applicationOf(claims.aud)) !== true) fail(404, 'not_found');
      if (target !== null && claims.aud !== 'equipo') fail(404, 'not_found');
      if (req.method !== 'GET') fail(405, 'method_not_allowed');
      // forward_auth preserves the original query; authority comes only from forwarded URI/session.
      if ((path === ME || target !== null) && req.url !== path) fail(400, 'invalid_request');
      if (target !== null && !UUID.test(target)) fail(400, 'invalid_request');
      // What comes through a door is counted before anything is asked of the database.
      const behind = path === VERIFY && INSTALLED.has(req.headers['x-oiksys-module']) && typeof req.headers['x-forwarded-uri'] === 'string'
        ? throughDoor(req.headers['x-forwarded-uri']) : null;
      const visitor = behind && sessions.applicationSession(behind.door, req.headers['x-oiksys-module']);
      framed = Boolean(behind) && req.headers['sec-fetch-dest'] === 'iframe';
      if (visitor && !doorPace(visitor + ':' + req.headers['x-oiksys-module'])) fail(429, 'rate_limited');
      await prune();
      if (path === VERIFY) {
        const method = req.headers['x-forwarded-method'], uri = req.headers['x-forwarded-uri'];
        let module = req.headers['x-oiksys-module'];
        const own = module === 'herramienta';
        if (!own && !signer.modules.includes(module)) fail(403, 'module_forbidden');
        if (!['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(method)
          || typeof uri !== 'string' || uri.length > 8192 || /[\s\\]/.test(uri) || !uri.startsWith('/') || uri.startsWith('//')) fail(400, 'invalid_request');
        const asked = behind?.uri ?? uri;
        if (asked.startsWith('//')) fail(400, 'invalid_request');
        const target = new URL(asked, IDENTITY_ISSUER), application = applicationOf(module);
        const rawPath = asked.split('?')[0];
        const toolName = own && rawPath === target.pathname && !rawPath.includes('//') && !rawPath.includes('%')
          ? /^\/api\/m\/([a-z][a-z0-9-]{1,30}[a-z0-9])\//.exec(rawPath)?.[1] : null;
        if (target.origin !== IDENTITY_ISSUER || (own ? !toolName || !b2 : !new RegExp(`^/(?:api/)?${Object.hasOwn(MODULE_PATHS, application) ? MODULE_PATHS[application] : application}(?:/|$)`).test(target.pathname))) fail(own ? 404 : 403, own ? 'not_found' : 'module_forbidden');
        if (INSTALLED.has(application)) {
          // The addresses of the key have their own pass, which is good nowhere else, and the one of the application is not good there.
          const key = application !== module, place = rawPath.split('/')[rawPath.startsWith('/api/') ? 3 : 2];
          if (rawPath !== target.pathname || /%|\/\//.test(rawPath) || (key ? !/^(?:\/api)?\/[^/]+\/_key\//.test(rawPath) : place?.toLowerCase() === '_key')
            || (!key && !INSTALLED.get(application).page && !rawPath.startsWith('/api/'))) fail(403, 'module_forbidden');
        }
        if (behind) behindDoor(req, method, asked);
        else if (INSTALLED.has(module) && (method !== 'GET' || !LISTS.get(module).includes(rawPath))) fail(404, 'not_found');
        // The raw path first: the URL parser already resolved dot segments that the proxy cleans differently.
        if (module === 'agente' && (rawPath !== target.pathname || agentsPath(rawPath) === null)) fail(400, 'invalid_request');
        const cookies = (req.headers.cookie ?? '').split(';').filter(part => part.slice(0, part.indexOf('=')).trim() === '__Host-nexo');
        const found = behind ? visitor && await sessions.byId(visitor) : cookies.length === 1 ? await sessions.get(cookies[0].slice(cookies[0].indexOf('=') + 1)) : null;
        const local = found && behind ? { ...found, behindDoor: true } : found;
        if (local?.tokens?.provider === 'sonda') {
          if (method !== 'GET' || local.tokens.module !== module || !local.tokens.paths?.includes(uri)
            || !await probePerson(db, local, now())) fail(401, 'authentication_required');
        }
        // forward_auth delivers this response directly. A session can also end while issuing or revalidating a pass.
        if (['GET', 'HEAD'].includes(method) && !target.pathname.startsWith('/api/')) signInNext = safeNext(target.pathname);
        if (behind) signInNext = null; // The page around the frame is the one that goes to the sign-in.
        if (!local || local.expires <= now()) {
          if (!behind) await authenticate(req, res); // Run the BFF's invalid-session cleanup.
          fail(401, 'authentication_required');
        }
        if (!behind && Object.hasOwn(IDENTITY_MODULES, application) && ['GET', 'HEAD'].includes(method)
          && !target.pathname.startsWith('/api/')
          && (req.headers['sec-fetch-mode'] === 'navigate' || /(?:^|,)\s*text\/html\s*(?:;|,|$)/i.test(req.headers.accept ?? '')))
          forbiddenLocation = `/_shell/sin-acceso/${application}/`;
        // Behind a door the address itself is what no other page knows, and behindDoor() has looked at who asks.
        if (!behind && !['GET', 'HEAD', 'OPTIONS'].includes(method)
          && (req.headers.origin !== IDENTITY_ISSUER || !equalSecret(req.headers['x-csrf-token'], local.csrf)
            || (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin'))) fail(403, 'csrf_failed');
        let tool, toolUser;
        if (own) {
          tool = await b2.resolve(toolName);
          if (!tool || tool.tipo !== 'modulo-completo') fail(404, 'not_found');
          const current = await authenticate(req, res);
          if (current.user.is_guest || current.user.role === 'client') fail(403, 'module_forbidden');
          if (!await b2.allowed(current.user, tool)) fail(404, 'not_found');
          toolUser = current.user.id;
          module = 'herramienta:' + tool.id;
          if (!signer.modules.includes(module)) fail(404, 'not_found');
        }
        const key = local.id + ':' + module;
        let entry = own ? null : cache.get(key);
        const issue = async () => {
          if (own) return fresh(req, res, module, local, tool);
          if (!pending.has(key)) pending.set(key, fresh(req, res, module, local, tool).finally(() => pending.delete(key)));
          return pending.get(key);
        };
        // An assertion whose snapshot is no longer there (the BFF withdrew it, or the other instance did) is not
        // reused.
        if (entry && !(await db.query('SELECT 1 FROM identity_snapshots WHERE jti=$1', [entry.jti])).length) { cache.delete(key); entry = null; }
        if (!entry || entry.expires - now() < REUSE_MARGIN) entry = await issue();
        if (membershipMode) {
          const mode = await membershipMode();
          if (entry.membership_mode !== mode) { cache.delete(key); entry = await issue(); }
          if (entry.membership_mode !== mode) fail(503, 'identity_unavailable');
        }
        if (membership) {
          const guest = await membership(entry.user);
          if (guest === null) fail(403, 'module_forbidden');
          if (guest !== undefined && (guest ? 'client' : 'team') !== entry.member_type) { cache.delete(key); entry = await issue(); }
          if (guest !== undefined && (guest ? 'client' : 'team') !== entry.member_type) fail(503, 'identity_unavailable');
        }
        // An assertion whose capabilities are no longer the current ones is not reused: another is issued. So what is
        // granted also arrives on the next request (turning on personas.incluir_clientes, for example).
        if (capabilities && !INSTALLED.has(module)) {
          const live = await capabilities(entry.user);
          if (live.manage_people !== entry.capabilities.manage_people
            || (entry.capabilities.manage_people && live.see_clients !== entry.capabilities.see_clients)) { cache.delete(key); entry = await issue(); }
        }
        // Reusing the exact assertion never extends its lifetime; logout still invalidates it.
        if (entry.expires <= now()) fail(503, 'identity_unavailable');
        if (!await sessions.active(local.id)) fail(401, 'authentication_required');
        if (revalidate && !await revalidate(local)) { cache.delete(key); fail(401, 'authentication_required'); }
        // The reason is shown only on Hermes's panel: ordinary Agentes keeps the generic refusal.
        if (module === 'agente') { const hermes = agentsPath(rawPath) === 'hermes'; await agentsGate(local, entry.user, hermes, hermes); }
        await checkApplication(module, entry.user);
        if (own && (entry.user !== toolUser || (await b2.resolve(toolName))?.id !== tool.id)) fail(404, 'not_found');
        res.writeHead(204, { 'x-oiksys-identity': entry.token, 'cache-control': 'private, no-store' }).end();
        if (entry.shadow) { const shadow = entry.shadow; entry.shadow = null; runShadow(shadow); }
      } else {
        const tokenClaim = claims.canal === 'token_personal';
        if (claims.canal !== undefined && !tokenClaim && claims.canal !== 'herramienta') fail(401, 'invalid_identity');
        const [row] = claims.intento
          ? await db.query(`SELECT s.body, s.team_action_attempt, i.is_guest AS current_guest FROM identity_snapshots s
              JOIN team_action_attempts a ON a.confirmation_id=s.team_action_attempt
              JOIN team_action_confirmations c ON c.id=a.confirmation_id
              JOIN oiksys_users u ON u.id::text=c.person_id::text
              LEFT JOIN identities i ON i.user_id=u.id
              WHERE s.jti=$1 AND s.expires>$2 AND s.team_action_attempt=$3 AND c.person_id=$4 AND c.tool_id=$5
              AND c.owner=$6 AND u.status='active' AND a.status IN ('en_curso','incierto')`,
            [claims.jti, now(), claims.intento, claims.sub, claims.herramienta, claims.aud])
          : tokenClaim ? await db.query('SELECT body, personal_token_id AS token_id FROM identity_snapshots WHERE jti=$1 AND expires>$2 AND personal_token_id IS NOT NULL', [claims.jti, now()])
          : await db.query(`SELECT s.body, s.session_id FROM identity_snapshots s JOIN sessions active ON active.id=s.session_id
            WHERE s.jti=$1 AND s.expires>$2 AND active.expires>$2`, [claims.jti, now()]);
        if (!row) fail(401, 'invalid_identity');
        if (claims.intento && (!membershipMode || await membershipMode() !== 'local')
          && (row.current_guest === null || row.current_guest === undefined || (row.current_guest ? 'client' : 'team') !== claims.member_type)) fail(401, 'invalid_identity');
        if (tokenClaim && (!personalTokenActive || !await personalTokenActive(row.token_id))) fail(401, 'invalid_identity');
        if (!tokenClaim && !claims.intento && revalidate) {
          const owner = await sessions.byId(row.session_id);
          if (!owner || !await revalidate(owner)) fail(401, 'invalid_identity');
        }
        const value = JSON.parse(row.body);
        await checkApplication(claims.aud, claims.sub);
        const application = applicationOf(claims.aud);
        if (INSTALLED.has(application) && CLIENT_MODULES.includes(application)) {
          // The ones of now: a pass is used again for some seconds, and a client may have been registered or taken away since.
          const { clientes } = await panelClients(claims.sub, application, [], false, false);
          // Its page cannot ask the portal for them: the name of a client goes with it when this person sees it in Clientes.
          const names = await clientNames?.(claims.sub) ?? new Map();
          value.clientes = clientes.map(id => ({ id, nivel: 'read', ...(names.has(id) ? { nombre: names.get(id) } : {}) }));
        }
        if (claims.aud.startsWith('herramienta:')) {
          if (!b2 || !value._tool || claims.aud !== 'herramienta:' + value._tool.id) fail(503, 'identity_unavailable');
          const current = await b2.resolve(value._tool.nombre);
          if (!current || current.id !== value._tool.id || current.tipo !== 'modulo-completo'
            || JSON.stringify(current.datos_propios) !== JSON.stringify(value._tool.datos_propios)) fail(503, 'identity_unavailable');
          if (typeof b2.granted !== 'function') fail(503, 'identity_unavailable');
          const granted = await b2.granted(value.user.id, current.id);
          if (typeof granted !== 'boolean') fail(503, 'identity_unavailable');
          if (!granted) fail(404, 'not_found');
          if (current.datos_propios.alcance === 'cliente') {
            const live = new Set((await panelClients(value.user.id, current.datos_propios.clientes_de, [], false, false)).clientes);
            value.clientes = value.clientes.filter(client => live.has(client.id));
          }
        }
        delete value._tool;
        if (claims.aud === 'agente') await agentsGate(row.session_id ? await sessions.byId(row.session_id) : null, value.user.id);
        if (membershipMode && (value._membership_mode ?? 'legacy') !== await membershipMode()) fail(401, 'invalid_identity');
        delete value._membership_mode;
        if (membership) {
          const guest = await membership(value.user.id);
          if (guest === null || guest !== undefined && (guest ? 'client' : 'team') !== value.user.member_type) fail(401, 'invalid_identity');
        }
        if (value.user.id !== claims.sub || value.authorization_version !== claims.authorization_version
          || Date.parse(value.valid_until) !== claims.exp * 1000) fail(401, 'invalid_identity');
        // The snapshot may be up to 15 s old: with what is in force the capability can only go down, never up.
        if (capabilities) {
          const live = await capabilities(value.user.id), manage = value.capabilities?.manage_people === true && live.manage_people === true;
          value.capabilities = { manage_people: manage, see_clients: manage && value.capabilities?.see_clients === true && live.see_clients === true };
        }
        if (target !== null) {
          if (typeof capabilities !== 'function') fail(503, 'identity_unavailable');
          if (value.capabilities?.manage_people !== true) fail(403, 'forbidden');
          const targetLocal = membership ? await membership(target) : undefined;
          const [person] = await db.query(`SELECT u.id, u.status, u.plane_user_id, u.plane_link_generation, ${targetLocal !== undefined ? 'NULL AS is_guest' : 'i.is_guest'}
            FROM oiksys_users u LEFT JOIN identities i ON i.user_id=u.id WHERE u.id=$1`, [target]);
          const targetGuest = targetLocal !== undefined ? targetLocal : person?.is_guest;
          if (!person || targetGuest !== false && value.capabilities?.see_clients !== true) fail(404, 'not_found');
          if (!['active', 'disabled'].includes(person.status) || !((person.plane_user_id === null && person.plane_link_generation === null)
              || UUID.test(person.plane_user_id ?? '') && UUID.test(person.plane_link_generation ?? ''))) fail(503, 'identity_unavailable');
          json(res, 200, { schema_version: 'oiksys.identity.persona.v1', user_id: person.id, status: person.status,
            plane_user_id: person.plane_user_id ?? null, plane_link_generation: person.plane_link_generation ?? null });
        } else json(res, 200, value);
      }
    } catch (error) {
      // Opened by itself, as a link somebody was sent: the page of the portal with that place in it.
      if (error.location && !res.headersSent) {
        res.writeHead(302, { location: error.location, 'cache-control': 'private, no-store' }).end();
        return true;
      }
      if (framed && !res.headersSent) {
        res.writeHead([400, 401, 403, 404, 429].includes(error.status) ? error.status : 503,
          { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' }).end(REFUSED_PAGE);
        return true;
      }
      if (signInNext && (error.status === 401 || error.code === 'invalid_grant') && !res.headersSent) {
        res.writeHead(302, { location: '/?' + new URLSearchParams({ next: signInNext }), 'cache-control': 'private, no-store' }).end();
        return true;
      }
      if (error.code === 'module_forbidden' && forbiddenLocation && !res.headersSent) {
        res.writeHead(302, { location: forbiddenLocation, 'cache-control': 'private, no-store' }).end();
        return true;
      }
      const status = [400, 401, 403, 404, 405, 429].includes(error.status) ? error.status : 503;
      // forward_auth sends the browser's own headers: a page (GET or HEAD asking for HTML, as for «sin acceso») gets the page,
      // any other request the code.
      if (status === 403 && error.code === SECOND_FACTOR_REQUIRED && !res.headersSent
          && ['GET', 'HEAD'].includes(req.headers['x-forwarded-method'])
          && (req.headers['sec-fetch-mode'] === 'navigate' || /(?:^|,)\s*text\/html\s*(?:;|,|$)/i.test(req.headers.accept ?? ''))) {
        res.writeHead(403, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store',
          'content-security-policy': SECOND_FACTOR_CSP, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' })
          .end(req.headers['x-forwarded-method'] === 'HEAD' ? undefined : secondFactorPage());
        return true;
      }
      const code = status === 403 && error.code === SECOND_FACTOR_REQUIRED ? SECOND_FACTOR_REQUIRED
        : ({400:'invalid_request',401:'authentication_required',403:'forbidden',404:'not_found',405:'method_not_allowed',429:'rate_limited'})[status] ?? 'identity_unavailable';
      if (!res.headersSent) json(res, status, { error: { code } });
      else res.end();
    }
    return true;
  }
  handleIdentity.issueForTool = async (req, res, module, session, toolId) => {
    if (!signer.modules.includes(module) || !UUID.test(toolId) || !await sessions.active(session.id)
      || (revalidate && !await revalidate(session))) fail(403, 'module_forbidden');
    return (await fresh(req, res, module, session, undefined, toolId)).token;
  };
  handleIdentity.issueForAttempt = async (row, person, mode) => {
    const [attempt] = await db.query(`SELECT a.status, u.status AS person_status FROM team_action_attempts a
      JOIN team_action_confirmations c ON c.id=a.confirmation_id JOIN oiksys_users u ON u.id::text=c.person_id::text
      WHERE a.confirmation_id=$1 AND c.person_id=$2 AND c.tool_id=$3 AND c.owner=$4`, [row.id, person.id, row.tool_id, row.owner]);
    if (!attempt || attempt.person_status !== 'active' || !['en_curso', 'incierto'].includes(attempt.status)
      || typeof person.is_guest !== 'boolean'
      || (mode !== 'consultar' && (person.is_guest || !signer.allowsMember(row.owner, 'team')))) fail(401, 'invalid_identity');
    await checkApplication(row.owner, person.id);
    const clients = CLIENT_MODULES.includes(row.owner)
      ? (await panelClients(person.id, row.owner, [], false, person.is_guest)).clientes : [];
    const live = !person.is_guest && capabilities ? await capabilities(person.id) : { manage_people: false, see_clients: false };
    const value = { user: { id: person.id, member_type: person.is_guest ? 'client' : 'team', email: null, email_verified: false, language: 'es' },
      clients: [], clientes: clients.map(id => ({ id, nivel: 'read' })), capabilities: live };
    const authorization_version = createHash('sha256').update(JSON.stringify(value)).digest('hex');
    const startedAt = now(), { token, claims } = signer.issue({ user: value.user, authorization_version, audience: row.owner,
      startedAt, now: now(), canal: 'herramienta', herramienta: row.tool_id, intento: row.id });
    const snapshot = { schema_version: 'oiksys.identity.v1', ...value,
      ...(membershipMode ? { _membership_mode: await membershipMode() } : {}), authorization_version,
      valid_until: new Date(claims.exp * 1000).toISOString() };
    await db.run('INSERT INTO identity_snapshots (jti,team_action_attempt,expires,body) VALUES ($1,$2,$3,$4)',
      [claims.jti, row.id, claims.exp * 1000, JSON.stringify(snapshot)]);
    return token;
  };
  return handleIdentity;
}
