import { IDENTITY_MODULES, INSTALLED } from "../modules.mjs";
import { createHash, createPrivateKey, createPublicKey, randomUUID, sign, verify } from 'node:crypto';
import { INSTALLATION } from '../installation.mjs';

export const IDENTITY_ISSUER = INSTALLATION.identityIssuer;
export const IDENTITY_TYPE = 'oiksys.identity.v1+jwt';
export const IDENTITY_TTL = 15;
// Probe (it came with Tableros): an assertion of the signing process so that a deployment kit can check that the JWK published
// by the core is that of the key the active BFF has loaded. Its audience is that of no module, it carries no type of
// person or roles and lasts 5 s: it authorizes nothing anywhere.
export const PROBE_AUDIENCE = 'oiksys-sonda';
export const PROBE_TTL = 5;
export { IDENTITY_MODULES };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function check(value) { if (!value) throw new Error('invalid_identity'); }
function decode(value) {
  check(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value));
  const bytes = Buffer.from(value, 'base64url');
  check(bytes.toString('base64url') === value);
  const parsed = JSON.parse(bytes.toString('utf8'));
  check(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
  return parsed;
}
function rsaKey(key) {
  check(key.asymmetricKeyType === 'rsa' && key.asymmetricKeyDetails.modulusLength >= 2048);
  return key;
}
function claimsValid(claims, now, audiences) {
  check(Array.isArray(audiences));
  check(claims.iss === IDENTITY_ISSUER && audiences.includes(claims.aud) && UUID.test(claims.sub));
  check(['team', 'client'].includes(claims.member_type));
  check(claims.email === null || (typeof claims.email === 'string' && claims.email.length <= 320
    && /^[^\s@]+@[^\s@]+$/.test(claims.email)));
  check(typeof claims.email_verified === 'boolean' && typeof claims.language === 'string'
    && /^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(claims.language));
  check(HASH.test(claims.authorization_version) && UUID.test(claims.jti));
  if (claims.membership_check !== undefined) {
    const target = claims.membership_check;
    check(claims.aud === 'clave:plane-tasks' && claims.member_type === 'team' && claims.canal === undefined
      && claims.approval === undefined && UUID.test(target?.person) && target.person !== claims.sub && UUID.test(target.generation)
      && (target.project === undefined || UUID.test(target.project)));
  }
  // One piece of a list that its person approved (oiksys.proposals.v1). The portal asks for it by itself, without a session.
  if (claims.canal === 'approved') {
    check(claims.member_type === 'team' && UUID.test(claims.approval) && UUID.test(claims.approved_part) && UUID.test(claims.connection_id)
      && claims.approved_item === undefined && claims.approved_receiver === undefined && claims.herramienta === undefined && claims.intento === undefined
      && INSTALLED.get(claims.aud)?.manifest.agent_operations?.some(op => op.tipo === 'accion' && op.id + '@' + op.version === claims.operation));
  } else if (claims.approved_part !== undefined) check(false);
  else if (claims.approval !== undefined || claims.approved_item !== undefined || claims.approved_receiver !== undefined) {
    check(claims.canal === undefined && claims.aud === 'plane-tasks' && claims.member_type === 'team'
      && (claims.approved_receiver === undefined || UUID.test(claims.approved_receiver) && claims.approved_receiver !== claims.sub)
      && UUID.test(claims.approval) && typeof claims.approved_item === 'string'
      && claims.approved_item.split('.').length === 2 && claims.approved_item.split('.').every(id => UUID.test(id)));
  }
  if (claims.canal === 'approved') { /* above */ }
  else if (claims.canal === 'agent') {
    check(claims.member_type === 'team' && INSTALLED.get(claims.aud)?.manifest.agent_operations?.some(op => op.id + '@' + op.version === claims.operation)
      && UUID.test(claims.connection_id) && claims.herramienta === undefined && claims.intento === undefined);
  } else if (claims.canal === 'token_personal') {
    check(claims.member_type === 'team' && claims.herramienta === undefined && claims.intento === undefined);
  } else if (claims.canal !== undefined || claims.herramienta !== undefined) {
    check(claims.canal === 'herramienta' && UUID.test(claims.herramienta)
      && (claims.member_type === 'team' || UUID.test(claims.intento ?? '')));
  }
  if (claims.intento !== undefined) check(claims.canal === 'herramienta' && UUID.test(claims.intento));
  check([claims.iat, claims.nbf, claims.exp].every(Number.isSafeInteger)
    && claims.nbf === claims.iat && claims.iat <= now && claims.exp > now
    && claims.exp > claims.iat && claims.exp - claims.iat <= IDENTITY_TTL);
}

export function verifyIdentity(token, { publicKey, kid, audiences, now = Date.now() }) {
  try {
    check(typeof token === 'string' && token.length <= 8192);
    const parts = token.split('.'); check(parts.length === 3);
    const header = decode(parts[0]);
    check(Object.keys(header).sort().join(',') === 'alg,kid,typ'
      && header.alg === 'RS256' && header.typ === IDENTITY_TYPE && header.kid === kid);
    check(/^[A-Za-z0-9_-]+$/.test(parts[2]));
    const signature = Buffer.from(parts[2], 'base64url');
    check(signature.toString('base64url') === parts[2]);
    check(verify('RSA-SHA256', Buffer.from(parts.slice(0, 2).join('.')),
      rsaKey(publicKey.type === 'public' ? publicKey : createPublicKey(publicKey)), signature));
    const claims = decode(parts[1]); claimsValid(claims, Math.floor(now / 1000), audiences);
    return claims;
  } catch { throw new Error('invalid_identity'); }
}

export function createIdentitySigner({ privateKey, kid, modules = IDENTITY_MODULES }) {
  check(typeof kid === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(kid));
  check(modules && typeof modules === 'object' && !Array.isArray(modules));
  const names = Object.keys(modules);
  // An explicit empty policy denies every module in both issue and verify. MCP has its own audience.
  check(names.length <= 128 && names.every(name => (/^(?:clave:)?[a-z][a-z0-9-]{0,31}$/.test(name) || /^herramienta:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(name)) && name !== PROBE_AUDIENCE));
  const policies = new Map(names.map(name => {
    const types = modules[name];
    check(Array.isArray(types) && types.length > 0 && new Set(types).size === types.length
      && types.every(type => ['team', 'client'].includes(type)));
    return [name, Object.freeze([...types])];
  }));
  const audiences = Object.freeze(names);
  const key = rsaKey(privateKey?.type === 'private' ? privateKey : createPrivateKey(privateKey));
  const publicKey = createPublicKey(key);
  const signed = (claims, typ = IDENTITY_TYPE) => {
    const input = encode({ alg: 'RS256', typ, kid }) + '.' + encode(claims);
    return input + '.' + sign('RSA-SHA256', Buffer.from(input), key).toString('base64url');
  };
  return {
    modules: audiences,
    allowsMember: (module, type) => policies.get(module)?.includes(type) === true,
    // The portal itself, never a person. Accepted only for pending versions in Campañas.
    posterNotices(history = false, now = Date.now()) {
      check(policies.get('campaigns')?.includes('team'));
      const at = Math.floor(now / 1000);
      return signed({ iss: IDENTITY_ISSUER, aud: 'campaigns', iat: at, nbf: at, exp: at + 15, history }, 'oiksys.work-notices.v1+jwt');
    },
    jwk: { ...publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' },
    issue({ user, authorization_version, audience, startedAt, now = Date.now(), canal, herramienta: tool, intento, personalTokenExpires, connection_id, operation, approval, part, membershipCheck }) {
      const claims = { iss: IDENTITY_ISSUER, aud: audience, sub: user.id, member_type: user.member_type,
        email: user.email, email_verified: user.email_verified, language: user.language,
        authorization_version, iat: Math.floor(startedAt / 1000), nbf: Math.floor(startedAt / 1000),
        exp: Math.floor(startedAt / 1000) + IDENTITY_TTL, jti: randomUUID() };
      if (canal !== undefined || tool !== undefined) Object.assign(claims, { canal, herramienta: tool });
      if (canal === 'agent' || canal === 'approved') Object.assign(claims, { connection_id, operation });
      if (canal === 'approved') Object.assign(claims, { approval, approved_part: part });
      if (membershipCheck) claims.membership_check = membershipCheck;
      if (approval && canal === undefined) Object.assign(claims, { approval: approval.id, approved_item: approval.item, program_version: approval.program_version });
      if (canal === undefined && approval?.receiver_id) claims.approved_receiver = approval.receiver_id;
      if (intento !== undefined) claims.intento = intento;
      if (personalTokenExpires !== undefined) {
        check(canal === undefined && tool === undefined && intento === undefined);
        claims.exp = Math.min(claims.exp, Math.floor(personalTokenExpires / 1000));
        claims.canal = 'token_personal';
      }
      claimsValid(claims, Math.floor(now / 1000), audiences);
      return { token: signed(claims), claims };
    },
    // The generation says up to when the person's accesses are good: the connector gives it to the connection (oiksys.mcp-connect.v1).
    mcpConnect({ userId, agentsGeneration, request, now = Date.now() }) {
      check(UUID.test(userId) && UUID.test(agentsGeneration) && typeof request === 'string' && /^[A-Za-z0-9_-]{43}$/.test(request));
      const at = Math.floor(now / 1000);
      return signed({ iss: IDENTITY_ISSUER, aud: 'oiksys-mcp-connect', sub: userId, agents_generation: agentsGeneration, request,
        iat: at, nbf: at, exp: at + 60, jti: randomUUID() }, 'oiksys.mcp-connect.v1+jwt');
    },
    probe(now = Date.now()) {
      const at = Math.floor(now / 1000);
      return signed({ iss: IDENTITY_ISSUER, aud: PROBE_AUDIENCE, sub: randomUUID(), email: null, email_verified: false,
        language: 'es', authorization_version: createHash('sha256').update(PROBE_AUDIENCE).digest('hex'),
        iat: at, nbf: at, exp: at + PROBE_TTL, jti: randomUUID() });
    },
    verify: (token, now) => verifyIdentity(token, { publicKey, kid, audiences, now }),
  };
}
