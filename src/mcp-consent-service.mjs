// Closed internal HTTP boundary for the proposed consent binding of the BFF.
import { authenticatedService } from './permissions.mjs';
import { parseFlat, verifyConsentReceipt } from './mcp-consent-receipt.mjs';

const PREFIX = '/internal/mcp-connect/v1/';
const routes = new Set(['consent-receipts', 'authorization-complete', 'consent-status', 'revoke', 'plane-proof', 'revocation-ack', 'request-cancel']);
const respond = (res, status, body) => res.writeHead(status, {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
}).end(JSON.stringify(body));
const err = (res, status, code) => respond(res, status, { error: { code } });
const fields = (object, required) => Object.keys(object).sort().join(',') === [...required].sort().join(',');

async function body(req) {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type'] ?? '')) throw new Error('invalid_request');
  let size = 0; const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 9000) throw new Error('invalid_request');
    chunks.push(chunk);
  }
  return parseFlat(Buffer.concat(chunks).toString('utf8'));
}

export function createConsentBindingService({ enabled, store, services, isProxy, receiptKeys, signer, now = Date.now }) {
  return async (req, res) => {
    const url = req.url ?? '', path = url.split('?')[0];
    if (!path.startsWith(PREFIX)) return false;
    const name = path.slice(PREFIX.length);
    if (!enabled || !routes.has(name)) { err(res, 404, 'not_found'); return true; }
    try {
      if (!store || !services || !isProxy || !receiptKeys || !signer) { err(res, 503, 'unavailable'); return true; }
      let internal;
      try { internal = await isProxy(req, 'proxy'); } catch { err(res, 503, 'unavailable'); return true; }
      if (internal !== true) { err(res, 404, 'not_found'); return true; }
      if (req.method !== 'POST') { err(res, 405, 'method_not_allowed'); return true; }
      const service = authenticatedService(services, req.headers.authorization);
      if (!service) { err(res, 401, 'invalid_service'); return true; }
      if (service.name !== 'mcp' || !service.scopes.includes('mcp-connect-consent')) {
        err(res, 403, 'scope_forbidden'); return true;
      }
      if (url !== path) { err(res, 400, 'invalid_request'); return true; }
      let data;
      try { data = await body(req); } catch { err(res, 400, 'invalid_request'); return true; }
      let result;
      if (name === 'consent-receipts' || name === 'authorization-complete') {
        if (!fields(data, ['receipt'])) { err(res, 400, 'invalid_request'); return true; }
        let claims;
        try { claims = verifyConsentReceipt(data.receipt, receiptKeys, now()); }
        catch { err(res, 400, 'invalid_request'); return true; }
        if (claims.decision !== (name === 'consent-receipts' ? 'accepted' : 'completed')) {
          err(res, 400, 'invalid_request'); return true;
        }
        result = name === 'consent-receipts' ? await store.accept(claims) : await store.complete(claims);
      } else if (name === 'revocation-ack') {
        if (!fields(data, ['connection_id', 'revocation_id', 'plane_ack_at', 'ack_summary'])) { err(res, 400, 'invalid_request'); return true; }
        result = await store.acknowledgePlaneRevocation(data);
      } else if (name === 'request-cancel') {
        if (!fields(data, ['request'])) { err(res, 400, 'invalid_request'); return true; }
        result = await store.cancelRequest(data.request);
      } else if (name === 'consent-status') {
        if (!fields(data, ['request', 'connection_id', 'receipt_id'])) { err(res, 400, 'invalid_request'); return true; }
        result = await store.status(data.request, data.connection_id, data.receipt_id);
      } else {
        if (!fields(data, ['request', 'connection_id'])) { err(res, 400, 'invalid_request'); return true; }
        result = name === 'revoke' ? await store.revoke(data.request, data.connection_id)
          : await store.proof(data.request, data.connection_id, signer);
      }
      respond(res, 200, result);
    } catch (error) {
      if (['binding_present', 'request_finalized'].includes(error?.code)) {
        respond(res, 409, { error: error.code }); return true;
      }
      const allowed = new Set(['invalid_request', 'receipt_conflict', 'unavailable']);
      const code = allowed.has(error?.code) ? error.code : 'unavailable';
      err(res, code === 'invalid_request' ? 400 : code === 'receipt_conflict' ? 409 : 503, code);
    }
    return true;
  };
}
