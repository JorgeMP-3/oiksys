import { open, constants } from 'node:fs/promises';
import { isIP } from 'node:net';
import { lookup } from 'node:dns/promises';
import { BUILT_IN_IDS, INSTALLED } from "../modules.mjs";
import { createIdentitySigner } from './jwt.mjs';

export async function loadIdentitySigner({ privateKeyFile, kid, modules }) {
  const file = await open(privateKeyFile, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || (info.mode & 0o077) !== 0 || info.size > 16384
      || (process.getuid && info.uid !== process.getuid())) throw new Error('invalid_identity_key_file');
    return createIdentitySigner({ privateKey: await file.readFile(), kid, modules });
  } finally { await file.close(); }
}

function address(value) {
  if (typeof value !== 'string') return null;
  if (value.startsWith('::ffff:') && isIP(value.slice(7)) === 4) value = value.slice(7);
  if (isIP(value) === 4 && value !== '0.0.0.0') return value;
  if (isIP(value) === 6 && !value.includes('%')) {
    const normalized = new URL(`http://[${value}]`).hostname;
    if (normalized !== '[::]') return normalized;
  }
  return null;
}

// Name of a container or service in Docker's network (anuncios-a, proxy…): it is not a fixed IP.
const NAME = /^[a-z0-9][a-z0-9_-]{0,62}$/;
const unavailable = () => Object.assign(new Error('peer_unresolved'), { status: 503 });

// Behind the proxy (#164) the socket is always the proxy: only it can say, in X-Oiksys-Peer, which IP the call came
// from. Any other peer decides by its socket and its header is ignored. The names are resolved with Docker's DNS and a
// short cache. A stopped slot does not resolve, and that is normal; but if nothing matches and some name could not be
// resolved, the answer is 503: it never permits.
export function createPeerCheck(peers, { resolve = name => lookup(name, { all: true }), ttl = 5_000, failureTtl = 1_000, now = Date.now } = {}) {
  const cache = new Map(), table = new Map([...peers].map(([purpose, values]) =>
    [purpose, { ips: new Set(values.map(address).filter(Boolean)), names: values.filter(value => !address(value)) }]));
  async function resolved(name) {
    const hit = cache.get(name);
    if (hit && hit.until > now()) return hit.values;
    let values = null;
    try { values = new Set((await resolve(name)).map(entry => address(entry.address)).filter(Boolean)); } catch { /* no resuelve */ }
    if (!values?.size) values = null;
    cache.set(name, { values, until: now() + (values ? ttl : failureTtl) });
    return values;
  }
  async function allowed(purpose, ip) {
    const { ips, names } = table.get(purpose);
    if (ips.has(ip)) return true;
    let failed = false;
    for (const name of names) {
      const ips = await resolved(name);
      if (ips?.has(ip)) return true;
      if (!ips) failed = true;
    }
    if (failed) throw unavailable();
    return false;
  }
  return async (req, purpose) => {
    const socket = address(req.socket.remoteAddress);
    if (!socket || !table.has(purpose)) return false;
    if (purpose === 'proxy') return allowed('proxy', socket);
    const forwarded = req.headers?.['x-oiksys-peer'];
    const peer = forwarded !== undefined && table.has('proxy') && await allowed('proxy', socket) ? address(forwarded) : socket;
    return peer ? allowed(purpose, peer) : false;
  };
}

export async function loadIdentityConfig(env = process.env, report = console.error) {
  const modules = JSON.parse(env.OIKSYS_IDENTITY_MODULES?.trim() || "{}");
  if (!modules || typeof modules !== 'object' || Array.isArray(modules)) throw new Error('invalid_identity_modules');
  // Only legacy built-ins can be enabled by settings. Native applications always
  // take their policy from the current installation, even after folder and key removal.
  function inactive(setting, id) {
    report("Ignoring " + setting + "." + JSON.stringify(id) + " because the application is not enabled in roles.json");
  }
  for (const id of Object.keys(modules)) {
    if (BUILT_IN_IDS.has(id)) continue;
    if (!INSTALLED.has(id)) inactive("OIKSYS_IDENTITY_MODULES", id);
    delete modules[id];
  }
  if (!Object.keys(modules).length && !(INSTALLED.size && env.OIKSYS_IDENTITY_KEY_FILE)) return undefined;
  const peers = JSON.parse(env.OIKSYS_IDENTITY_PEERS ?? '{}');
  if (!peers || typeof peers !== "object" || Array.isArray(peers)) throw new Error("invalid_identity_peers");
  for (const id of Object.keys(peers)) {
    if (id === "proxy" || BUILT_IN_IDS.has(id) || INSTALLED.has(id)) continue;
    inactive("OIKSYS_IDENTITY_PEERS", id);
    delete peers[id];
  }
  for (const id of INSTALLED.keys()) {
    modules[id] = ["team"];
    // The operator owns DNS and may override this service name for a rolling release.
    if (!Object.hasOwn(peers, id)) peers[id] = [id];
  }
  if (env.OIKSYS_BFF_HERRAMIENTAS_B2 === '1') {
    const tools = JSON.parse(env.OIKSYS_IDENTITY_B2_PEERS || '{}');
    if (!tools || typeof tools !== 'object' || Array.isArray(tools)) throw new Error('invalid_identity_peers');
    for (const [id, values] of Object.entries(tools)) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Error('invalid_identity_peers');
      const audience = 'herramienta:' + id;
      modules[audience] = ['team']; peers[audience] = values;
    }
  }
  const purposes = ['proxy', ...Object.keys(modules)].sort();
  if (!peers || Array.isArray(peers) || Object.keys(peers).sort().join(',') !== purposes.join(',')) throw new Error('invalid_identity_peers');
  const allowed = new Map(), used = new Set();
  for (const purpose of purposes) {
    const values = peers[purpose];
    if (!Array.isArray(values) || !values.length || values.length > 32 || values.some(value => !address(value) && !NAME.test(value ?? ''))) throw new Error('invalid_identity_peers');
    // No IP (normalized) or name can serve two purposes (#193).
    for (const key of new Set(values.map(value => address(value) ?? `name:${value}`))) {
      if (used.has(key)) throw new Error('invalid_identity_peers');
      used.add(key);
    }
    allowed.set(purpose, values);
  }
  const signer = await loadIdentitySigner({ privateKeyFile: env.OIKSYS_IDENTITY_KEY_FILE,
    kid: env.OIKSYS_IDENTITY_KID, modules });
  return { signer, isInternalRequest: createPeerCheck(allowed) };
}
