import { createHash, timingSafeEqual } from 'node:crypto';
import { parseFlat } from './mcp-consent-receipt.mjs';

const PREFIX = '/internal/agent-delegation/v1/';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const fields = (object, required) => Object.keys(object).sort().join(',') === [...required].sort().join(',');
const reply = (res, status, body) => res.writeHead(status, { 'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(body));
async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw Error();
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > 1024) throw Error(); chunks.push(chunk); }
  return parseFlat(Buffer.concat(chunks).toString('utf8'));
}
export function createWhatsAppDelegationService({ store, proxyKey, clientHeader }) {
  return async (req, res) => {
    const path = (req.url ?? '').split('?')[0];
    if (!path.startsWith(PREFIX)) return false;
    const fail = (status, code) => reply(res, status, { error: { code } });
    try {
      const expected = await proxyKey?.();
      const presented = req.headers['x-oiksys-delegation-proxy-key'];
      if (typeof expected !== 'string' || !/^[\x21-\x7e]{32,512}$/.test(expected) || typeof presented !== 'string'
          || !timingSafeEqual(createHash('sha256').update(expected).digest(), createHash('sha256').update(presented).digest())) {
        fail(403, 'forbidden'); return true;
      }
      if (!store || !clientHeader) { fail(404, 'not_found'); return true; }
      if (req.method !== 'POST') { fail(405, 'method_not_allowed'); return true; }
      const name = path.slice(PREFIX.length);
      if (!['resolve', 'check'].includes(name)) { fail(404, 'not_found'); return true; }
      const claimed = req.headers[clientHeader];
      if (!(name === 'resolve' ? claimed === 'bridge' : claimed === 'bridge' || claimed === 'mcp')) { fail(403, 'forbidden'); return true; }
      if (req.url !== path) { fail(400, 'invalid_request'); return true; }
      let data; try { data = await body(req); } catch { fail(400, 'invalid_request'); return true; }
      if (name === 'resolve') {
        if (!fields(data, ['sender']) || typeof data.sender !== 'string' || !/^\+[1-9][0-9]{7,14}$/.test(data.sender)) { fail(400, 'invalid_request'); return true; }
        const found = await store.resolve(data.sender);
        if (!found) fail(403, 'forbidden'); else reply(res, 200, found);
      } else {
        if (!fields(data, ['person_id','binding_id','binding_version']) || !uuid.test(data.person_id ?? '') || !uuid.test(data.binding_id ?? '') || !Number.isSafeInteger(data.binding_version) || data.binding_version < 1) { fail(400, 'invalid_request'); return true; }
        if (!await store.check(data.person_id, data.binding_id, data.binding_version)) fail(403, 'forbidden');
        else reply(res, 200, { eligible: true });
      }
    } catch { if (!res.headersSent) fail(503, 'unavailable'); else res.end(); }
    return true;
  };
}
