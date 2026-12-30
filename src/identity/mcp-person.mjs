// Service-only person reader for oiksys.mcp-person.v1.
import { holdsAddress } from '../characters.mjs';
import { authenticatedService } from '../permissions.mjs';
import { UUID } from '../roles.mjs';

const PREFIX = '/internal/identity/v1/people/';
const reply = (res, status, body) => res.writeHead(status, {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store',
}).end(JSON.stringify(body));
const error = (res, status, code) => reply(res, status, { error: { code } });

/** `company`: what the company is called now. */
export function createMcpPersonService({ db, membership, company, enabled, services, isProxy }) {
  return async (req, res) => {
    const url = req.url ?? '', path = url.split('?')[0];
    if (!path.startsWith(PREFIX) || !path.endsWith('/mcp')) return false;
    try {
      if (!enabled || !services || !isProxy) { error(res, 404, 'not_found'); return true; }
      let proxy;
      try { proxy = await isProxy(req, 'proxy'); }
      catch (e) { error(res, e.status === 503 ? 503 : 404, e.status === 503 ? 'unavailable' : 'not_found'); return true; }
      if (proxy !== true) { error(res, 404, 'not_found'); return true; }
      if (req.method !== 'GET') { error(res, 405, 'method_not_allowed'); return true; }
      const service = authenticatedService(services, req.headers.authorization);
      if (!service) { error(res, 401, 'invalid_service'); return true; }
      if (!service.scopes.includes('identidad:person')) { error(res, 403, 'scope_forbidden'); return true; }
      const person = path.slice(PREFIX.length, -4);
      if (url !== path || !UUID.test(person)) { error(res, 400, 'invalid_request'); return true; }
      const [row] = await db.query(`SELECT u.id, u.status, u.plane_user_id, u.plane_link_generation,
        u.agents_generation, i.name, i.is_guest FROM oiksys_users u LEFT JOIN identities i ON i.user_id=u.id WHERE u.id=$1`, [person.toLowerCase()]);
      if (!row || row.status !== 'active') { error(res, 404, 'not_found'); return true; }
      const guest = await membership.resolve(row.id, row.is_guest ?? null);
      if (guest !== true && guest !== false) { error(res, 503, 'unavailable'); return true; }
      if (!UUID.test(row.agents_generation ?? '')) throw new Error('invalid_generation');
      let plane = null;
      if (row.plane_user_id !== null || row.plane_link_generation !== null) {
        if (!UUID.test(row.plane_user_id ?? '') || !UUID.test(row.plane_link_generation ?? '')) throw new Error('invalid_link');
        plane = { linked: true, plane_user_id: row.plane_user_id, generation: row.plane_link_generation };
      }
      // Names in the legacy snapshot can contain email addresses; the service contract excludes email.
      const name = typeof row.name === 'string' && !holdsAddress(row.name) ? row.name : '';
      reply(res, 200, { schema_version: 'oiksys.mcp-person.v1', user_id: row.id, status: 'active',
        member_type: guest ? 'client' : 'team', display_name: name, agents_generation: row.agents_generation, plane, company: company() });
    } catch {
      if (!res.headersSent) error(res, 503, 'unavailable');
      else res.end();
    }
    return true;
  };
}
