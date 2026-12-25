// Verify only the flat signed receipt forms in the proposed consent contract.
import { createPublicKey, verify } from 'node:crypto';
import { INSTALLATION } from './installation.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REQUEST = /^[A-Za-z0-9_-]{43}$/;
const HASH = /^[0-9a-f]{64}$/;
const VERSION = /^[A-Za-z0-9._-]{1,64}$/;
const B64 = /^[A-Za-z0-9_-]+$/;
const fail = () => { throw new Error('invalid_receipt'); };
const check = condition => { if (!condition) fail(); };

// Receipts are flat scalar JSON objects. Parse keys individually to reject duplicates,
// including equivalent escaped names, without imposing an object key order.
export function parseFlat(text) {
  if (typeof text !== 'string' || text.length > 9000) fail();
  JSON.parse(text); // Reject non-JSON whitespace and malformed syntax before duplicate-key scanning.
  let i = 0;
  const ws = () => { while (/\s/.test(text[i] ?? '') && i < text.length) i++; };
  const stringToken = () => {
    const start = i;
    check(text[i++] === '"');
    while (i < text.length) {
      if (text[i] === '\\') { i += 2; continue; }
      if (text[i++] === '"') return text.slice(start, i);
    }
    fail();
  };
  ws(); check(text[i++] === '{'); ws();
  const out = Object.create(null);
  if (text[i] === '}') { i++; ws(); check(i === text.length); return out; }
  while (i < text.length) {
    const key = JSON.parse(stringToken()); ws(); check(text[i++] === ':'); ws();
    check(!Object.hasOwn(out, key));
    let encoded;
    if (text[i] === '"') encoded = stringToken();
    else {
      const start = i;
      while (i < text.length && ![',', '}'].includes(text[i])) i++;
      encoded = text.slice(start, i).trim();
    }
    const value = JSON.parse(encoded);
    check(value === null || ['string', 'number', 'boolean'].includes(typeof value));
    out[key] = value; ws();
    if (text[i] === '}') { i++; ws(); check(i === text.length); return out; }
    check(text[i++] === ','); ws();
  }
  fail();
}

function decode(value) {
  check(typeof value === 'string' && B64.test(value));
  const raw = Buffer.from(value, 'base64url');
  check(raw.toString('base64url') === value);
  return parseFlat(raw.toString('utf8'));
}

export function verifyConsentReceipt(token, keys, now = Date.now()) {
  try {
    check(typeof token === 'string' && token.length <= 8192 && Array.isArray(keys) && keys.length > 0 && keys.length <= 2);
    const parts = token.split('.'); check(parts.length === 3 && B64.test(parts[2]));
    const header = decode(parts[0]);
    check(Object.keys(header).sort().join(',') === 'alg,kid,typ' && header.alg === 'RS256'
      && header.typ === 'oiksys.mcp-consent-receipt.v1+jwt' && typeof header.kid === 'string');
    const matched = keys.filter(key => key?.kid === header.kid && key.kty === 'RSA');
    check(matched.length === 1);
    const key = createPublicKey({ key: matched[0], format: 'jwk' });
    check(key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength >= 2048);
    const signature = Buffer.from(parts[2], 'base64url');
    check(signature.toString('base64url') === parts[2] && verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), key, signature));
    const claims = decode(parts[1]);
    const common = ['iss', 'aud', 'receipt_id', 'request', 'connection_id', 'decision', 'accepted_at', 'iat', 'exp'];
    const extra = claims.decision === 'accepted' ? ['consent_version', 'consent_hash']
      : claims.decision === 'completed' ? ['completed_at'] : fail();
    check(Object.keys(claims).sort().join(',') === [...common, ...extra].sort().join(','));
    check(claims.iss === INSTALLATION.mcp && claims.aud === 'oiksys-bff-mcp-consent'
      && typeof claims.receipt_id === 'string' && UUID.test(claims.receipt_id)
      && typeof claims.connection_id === 'string' && UUID.test(claims.connection_id)
      && typeof claims.request === 'string' && REQUEST.test(claims.request));
    check([claims.accepted_at, claims.iat, claims.exp].every(Number.isSafeInteger)
      && claims.accepted_at <= claims.iat && claims.iat <= Math.floor(now / 1000)
      && claims.exp > Math.floor(now / 1000) && claims.exp > claims.iat && claims.exp - claims.iat <= 300);
    if (claims.decision === 'accepted') check(typeof claims.consent_version === 'string' && VERSION.test(claims.consent_version)
      && typeof claims.consent_hash === 'string' && HASH.test(claims.consent_hash));
    else check(Number.isSafeInteger(claims.completed_at) && claims.accepted_at <= claims.completed_at && claims.completed_at <= claims.iat);
    return claims;
  } catch { throw new Error('invalid_receipt'); }
}
