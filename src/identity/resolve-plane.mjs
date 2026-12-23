// Puente temporal M2: el UUID de Plane no es la identidad de OikSys.
import { authenticatedService } from '../permisos.mjs';
import { UUID } from '../roles.mjs';

const PREFIX = '/internal/identity/v1/plane/';
const json = (res, status, body) => res.writeHead(status, {
  'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'private, no-cache' : 'private, no-store',
}).end(JSON.stringify(body));
const error = (res, status, code) => json(res, status, { error: { code } });

export function createPlaneIdentityService({ db, services, isProxy }) {
  return async (req, res) => {
    const url = req.url ?? '', path = url.split('?')[0];
    if (path !== PREFIX.slice(0, -1) && !path.startsWith(PREFIX)) return false;
    try {
      if (!services || !isProxy) { error(res, 404, 'not_found'); return true; }
      let proxy;
      try { proxy = await isProxy(req, 'proxy'); }
      catch (e) { error(res, e.status === 503 ? 503 : 404, e.status === 503 ? 'unavailable' : 'not_found'); return true; }
      if (proxy !== true) { error(res, 404, 'not_found'); return true; }
      if (req.method !== 'GET') { error(res, 405, 'method_not_allowed'); return true; }
      const service = authenticatedService(services, req.headers.authorization);
      if (!service) { error(res, 401, 'invalid_service'); return true; }
      if (!service.scopes.includes('identidad:resolve')) { error(res, 403, 'scope_forbidden'); return true; }
      const planeId = path.slice(PREFIX.length);
      if (url !== path || !UUID.test(planeId)) { error(res, 400, 'invalid_request'); return true; }
      const [row] = await db.query(`SELECT u.id, u.plane_link_generation FROM oiksys_users u
        WHERE u.plane_user_id=$1 AND u.status='active' AND u.plane_link_generation IS NOT NULL`, [planeId.toLowerCase()]);
      if (!row) { error(res, 404, 'not_found'); return true; }
      json(res, 200, { schema_version: 'oiksys.plane-persona.v1', user_id: row.id,
        generation: row.plane_link_generation });
    } catch {
      if (!res.headersSent) error(res, 503, 'unavailable');
      else res.end();
    }
    return true;
  };
}
