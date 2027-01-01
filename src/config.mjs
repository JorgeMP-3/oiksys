import { MATRIX } from "./installation-roles.mjs";
import { lstat, open } from "node:fs/promises";
import { constants, existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { INTERNAL_ORIGIN, ISSUER, PUBLIC_ORIGIN, RESOURCE, SCOPE } from "./oauth-client.mjs";
import { UUID } from "./roles.mjs";
import { loadIdentityConfig } from './identity/config.mjs';
import { parseRegistryServices } from "./clients.mjs";
import { parseServices } from "./permissions.mjs";
import { parseSecrets } from "./events.mjs";
import { OidcClient, ISSUER as OIDC_ISSUER, INTERNAL_ORIGIN as OIDC_INTERNAL_ORIGIN } from "./auth-oidc/client.mjs";
import { AccountsGateway } from "./auth-oidc/accounts-gateway.mjs";
import { PlaneOidcLink, PLANE_ISSUER } from "./plane-oidc-link.mjs";
import { INSTALLATION, SERVICES, SITE, installationFile } from "./installation.mjs";
import { BUILT_IN_IDS, INSTALLED } from "./modules.mjs";
import { availableName } from "../devkit/modules/application.mjs";
import { currentSettings } from "./settings.mjs";

// The built portal. A setting that names the folder above it, as when there was one output for each name, still works.
const builtPortal = (dir = fileURLToPath(new URL("../dist/", import.meta.url))) =>
  existsSync(join(dir, "oiksys")) ? join(dir, "oiksys") : dir;

export async function privateFile(path) {
  if (!path) throw new Error("A required private file is missing");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error("A private file must be a regular file that only its owner can read");
    return { data: await file.readFile(), identity: `${info.dev}:${info.ino}` };
  } finally { await file.close(); }
}
// A remaining directory is enough to identify a disabled application. Never
// open an unlisted manifest or interpret an unreadable entry as absent.
async function hasModuleEntry(name) {
  if (!availableName(name)) return false;
  try { await lstat(installationFile(join("modules", name))); return true; }
  catch (error) { return error.code !== "ENOENT"; }
}

// Service credentials to read the registry of clients (oiksys.client-registry.v1): the same file as
// oiksys.permisos.v1. With no file, the reading for services does not exist; it needs the peer «proxy» of the
// identity.
async function serviceConfig(env, identity, others) {
  const off = { permissions: null, clientRegistry: null };
  if (env.OIKSYS_PERMISOS_SERVICES_FILE === undefined) return off;
  const file = await privateFile(env.OIKSYS_PERMISOS_SERVICES_FILE);
  if (others.includes(file.identity)) throw new Error("Each private file must be a different file");
  const source = file.data.toString("utf8");
  const services = parseServices(source);
  const independent = [];
  for (const name of services.keys()) {
    const installed = BUILT_IN_IDS.has(name) || INSTALLED.has(name);
    if (identity?.inactiveApplications?.has(name) || (!installed && await hasModuleEntry(name))) {
      console.error("Dropping service credential " + name + " because its application is disabled");
      services.delete(name);
    } else if (!installed) independent.push(name);
  }
  if (independent.length) console.error("Service credentials without an installed application: " + independent.join(", "));
  if (!services.size) return off;
  if (!identity) throw new Error("OIKSYS_PERMISOS_SERVICES_FILE needs the identity of the modules");
  const registry = parseRegistryServices(source);
  for (const name of registry.keys()) if (!services.has(name)) registry.delete(name);
  return { permissions: { services }, clientRegistry: { services: registry } };
}
export async function loadClientRegistryConfig(env = process.env, identity, others = []) {
  return (await serviceConfig(env, identity, others)).clientRegistry;
}
// Notices of Eventos in Inicio (oiksys.eventos.v1): only with OIKSYS_BFF_EVENTOS=1, which requires the identity
// of the modules (the peer «proxy») and the private file with the secrets of the BFF's subscriptions, apart from the
// rest. Off (0 or undefined), null: the path that receives and that of Inicio give 404 and no file is read.
export async function loadEventsConfig(env = process.env, identity, others = []) {
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_EVENTOS)) throw new Error("Invalid OIKSYS_BFF_EVENTOS");
  if (env.OIKSYS_BFF_EVENTOS !== "1") return null;
  if (!identity) throw new Error("OIKSYS_BFF_EVENTOS needs the identity of the modules");
  const file = await privateFile(env.OIKSYS_BFF_EVENTOS_SECRETOS_FILE);
  if (others.includes(file.identity)) throw new Error("Each private file must be a different file");
  return { secrets: parseSecrets(file.data.toString("utf8")) };
}
// Tools of the team in /m/<name>/: only with OIKSYS_BFF_HERRAMIENTAS=1, which requires the directory with the published
// bundles mounted read-only (OIKSYS_BFF_HERRAMIENTAS_DIR, an absolute path). Off (0 or undefined), null: /m/* and
// /api/herramientas/v1 give 404 and the menu does not change.
export function loadToolsConfig(env = process.env) {
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_ACCIONES_EQUIPO)) throw new Error("Invalid OIKSYS_BFF_ACCIONES_EQUIPO");
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_HERRAMIENTAS_B2)) throw new Error("Invalid OIKSYS_BFF_HERRAMIENTAS_B2");
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_HERRAMIENTAS)) throw new Error("Invalid OIKSYS_BFF_HERRAMIENTAS");
  if (env.OIKSYS_BFF_HERRAMIENTAS !== "1") return null;
  const dir = env.OIKSYS_BFF_HERRAMIENTAS_DIR;
  if (typeof dir !== "string" || !dir.startsWith("/") || dir.includes("..")) throw new Error("Invalid OIKSYS_BFF_HERRAMIENTAS_DIR");
  return { dir, ...(env.OIKSYS_BFF_HERRAMIENTAS_B2 === "1" ? { b2: true } : {}),
    ...(env.OIKSYS_BFF_ACCIONES_EQUIPO === "1" ? { actions: true } : {}) };
}
// Whoever runs the server turned the tools of the team off (`oiksys tools-off`): with the published pages open or closed, and
// the applications of GitHub that the installer knows of, `organisation/name`. Not turned off, null. One that could not be
// read makes the whole list null, which is not «none».
const LEFT = /^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([a-z0-9][a-z0-9-]{0,99})$/;
export function loadToolsOff(env = process.env) {
  const state = env.OIKSYS_TOOLS_OFF;
  if (state === undefined || state === "") return null;
  if (!["kept", "closed"].includes(state)) throw new Error("Invalid OIKSYS_TOOLS_OFF");
  const found = (env.OIKSYS_TOOLS_LEFT ?? "?").split(" ").filter(Boolean).map((one) => LEFT.exec(one));
  return { state, left: found.every(Boolean) ? found.map(([, organisation, application]) => ({ organisation, application })) : null };
}
// The password arrives in a private file; the rest, from the environment with the values of oiksys-db.
export async function loadDatabaseConfig(env = process.env) {
  env = currentSettings(env);
  const host = env.OIKSYS_PG_HOST ?? "oiksys-db", port = Number(env.OIKSYS_PG_PORT ?? 5432);
  const database = env.OIKSYS_PG_DATABASE ?? "bff", user = env.OIKSYS_PG_USER ?? "bff";
  if (!/^[a-z0-9.-]+$/i.test(host) || !Number.isInteger(port) || port < 1 || port > 65535
      || !/^[a-z_][a-z0-9_]*$/.test(database) || !/^[a-z_][a-z0-9_]*$/.test(user)) throw new Error("Invalid PostgreSQL connection");
  const password = (await privateFile(env.OIKSYS_PG_PASSWORD_FILE)).data.toString("utf8").trim();
  if (!password) throw new Error("Empty PostgreSQL password");
  return { host, port, database, user, password };
}
// Own login: off if there is no client secret. The issuer comes from the installation (src/installation.mjs)
// and, like the internal origin, can be set from the environment; the callback cannot, because the BFF only serves its
// own origin. OIKSYS_OIDC_ENTRADA: with the own login loaded, «1» opens the sign-in (button and /auth/oidc/*); without
// it, or with «0», the sign-in stays closed and only the administration of links goes on (/api/admin/identities).
export async function loadOidcConfig(env = process.env, others = []) {
  env = currentSettings(env);
  if (![undefined, "0", "1"].includes(env.OIKSYS_OIDC_ENTRADA)) throw new Error("Invalid OIKSYS_OIDC_ENTRADA");
  if (env.OIKSYS_OIDC_CLIENT_SECRET_FILE === undefined) {
    if (env.OIKSYS_OIDC_ENTRADA === "1") throw new Error("OIKSYS_OIDC_ENTRADA=1 needs the own login");
    return null;
  }
  const file = await privateFile(env.OIKSYS_OIDC_CLIENT_SECRET_FILE);
  if (others.includes(file.identity)) throw new Error("Each private file must be a different file");
  return { signIn: env.OIKSYS_OIDC_ENTRADA === "1", client: new OidcClient({ secret: file.data.toString("utf8").trim(),
    issuer: env.OIKSYS_OIDC_ISSUER ?? OIDC_ISSUER, internalOrigin: env.OIKSYS_OIDC_INTERNAL_ORIGIN ?? OIDC_INTERNAL_ORIGIN }) };
}
// Credentials of the services that ask oiksys.permisos.v1: with no file, the API for services does not exist. It
// needs the identity of the modules, which gives the peer «proxy».
export async function loadPermissionsConfig(env = process.env, identity, others = []) {
  return (await serviceConfig(env, identity, others)).permissions;
}
// Link of the login with Plane (oidc-link.v1): off without the token. It needs the own login (the subject comes
// from it) and the CA of Equipo's TLS channel. The token is checked at the start and read again on each request.
export async function loadPlaneLinkConfig(env = process.env, { oidc, workspace } = {}, others = []) {
  const vars = ["OIKSYS_BFF_PLANE_LINK_TOKEN_FILE", "OIKSYS_BFF_PLANE_LINK_CA_FILE", "OIKSYS_BFF_PLANE_LINK_URL", "OIKSYS_BFF_PLANE_LINK_ISSUER"];
  if (env.OIKSYS_BFF_PLANE_LINK_TOKEN_FILE === undefined) {
    if (vars.some(name => env[name] !== undefined)) throw new Error("Incomplete link with Plane: OIKSYS_BFF_PLANE_LINK_TOKEN_FILE is missing");
    return null;
  }
  if (!oidc) throw new Error("The link with Plane needs the own login");
  const tokenPath = env.OIKSYS_BFF_PLANE_LINK_TOKEN_FILE, file = await privateFile(tokenPath);
  if (others.includes(file.identity)) throw new Error("Each private file must be a different file");
  if (!file.data.toString("utf8").trim()) throw new Error("Empty token of the link with Plane");
  for (const name of ["OIKSYS_BFF_PLANE_LINK_CA_FILE", "OIKSYS_BFF_PLANE_LINK_URL"]) if (!env[name]) throw new Error("Missing " + name);
  const caFile = await open(env.OIKSYS_BFF_PLANE_LINK_CA_FILE, constants.O_RDONLY | constants.O_NOFOLLOW);
  let ca;
  try { if (!(await caFile.stat()).isFile()) throw new Error("Invalid CA of Plane"); ca = await caFile.readFile("utf8"); }
  finally { await caFile.close(); }
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("Invalid CA of Plane");
  return { appIssuer: oidc.client.issuer, client: new PlaneOidcLink({ url: env.OIKSYS_BFF_PLANE_LINK_URL, workspace,
    issuer: env.OIKSYS_BFF_PLANE_LINK_ISSUER ?? PLANE_ISSUER, ca,
    token: async () => (await privateFile(tokenPath)).data.toString("utf8") }) };
}
// Independent, closed-by-default consent binding. Keys are public; the private signing key remains with MCP.
export async function loadMcpConsentBindingConfig(env, { identity, permissions, planeLink, oidc } = {}) {
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_MCP_CONSENT_BINDING)) throw new Error('Invalid MCP consent binding flag');
  if (env.OIKSYS_MCP_CONSENT_BINDING !== '1') return null;
  if (!identity || !permissions || !planeLink || !oidc || !env.OIKSYS_MCP_CONSENT_JWKS_FILE
      || !permissions.services.get('mcp')?.scopes.includes('mcp-connect-consent')) throw new Error('MCP consent binding unavailable');
  const handle = await open(env.OIKSYS_MCP_CONSENT_JWKS_FILE, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > 16384 || (info.mode & 0o022) !== 0
        || (process.getuid && info.uid !== process.getuid())) throw new Error('Invalid MCP consent keys');
    const value = JSON.parse(await handle.readFile('utf8'));
    if (!value || Object.keys(value).join(',') !== 'keys' || !Array.isArray(value.keys)
        || value.keys.length < 1 || value.keys.length > 2
        || value.keys.some(key => key?.kty !== 'RSA' || !/^[A-Za-z0-9_-]{1,64}$/.test(key.kid ?? '')
          || !/^[A-Za-z0-9_-]+$/.test(key.n ?? '') || !/^[A-Za-z0-9_-]+$/.test(key.e ?? '')
          || ![undefined, 'RS256'].includes(key.alg) || ![undefined, 'sig'].includes(key.use)
          || Object.keys(key).some(name => !['kty', 'kid', 'n', 'e', 'alg', 'use'].includes(name)))
        || new Set(value.keys.map(key => key.kid)).size !== value.keys.length) throw new Error('Invalid MCP consent keys');
    return { receiptKeys: value.keys };
  } finally { await handle.close(); }
}

// The agents people have connected (oiksys.agent-connections.v1): off until the address of the connector, its credential
// and the two settings of connecting an agent are there.
export async function loadAgentsConfig(env, { ready, others = [] } = {}) {
  const { OIKSYS_AGENTS_ORIGIN: origin, OIKSYS_AGENTS_TOKEN_FILE: path } = env;
  if (!origin && !path) return null;
  if (!origin || !path) throw new Error("OIKSYS_AGENTS_ORIGIN and OIKSYS_AGENTS_TOKEN_FILE go together");
  let url = null;
  try { url = new URL(origin); } catch { /* invalid below */ }
  if (!url || !["http:", "https:"].includes(url.protocol) || url.origin !== origin) throw new Error("Invalid OIKSYS_AGENTS_ORIGIN");
  const file = await privateFile(path), token = file.data.toString("utf8").trim();
  if (others.includes(file.identity)) throw new Error("Each private file must be a different file");
  if (!/^[\x21-\x7e]{32,512}$/.test(token)) throw new Error("Invalid credential in OIKSYS_AGENTS_TOKEN_FILE");
  return ready ? { origin, token, address: SITE.mcpUrl } : null;
}

export async function loadWhatsAppBindingConfig(env, { identity, others = [] } = {}) {
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_BFF_WHATSAPP_BINDING)) throw new Error('Invalid WhatsApp binding flag');
  if (env.OIKSYS_BFF_WHATSAPP_BINDING !== '1') return null;
  if (!identity) throw new Error('WhatsApp binding unavailable');
  const file = await privateFile(env.OIKSYS_BFF_WHATSAPP_KEY_FILE);
  if (file.data.length < 32 || others.includes(file.identity)) throw new Error('Invalid WhatsApp binding key');
  return { key: file.data, keyIdentity: file.identity };

}

export async function loadConfig(env = process.env) {
  env = currentSettings(env);
  const cacheTtlRaw = env.OIKSYS_BFF_PERSON_CACHE_TTL_MS ?? "0";
  const cacheTtls = cacheTtlRaw.split(",");
  if (![1, 4].includes(cacheTtls.length) || cacheTtls.some(value => !/^(0|[1-9][0-9]*)$/.test(value) || !Number.isSafeInteger(Number(value)))) throw new Error("Invalid OIKSYS_BFF_PERSON_CACHE_TTL_MS");
  const personCacheTtl = cacheTtls.length === 1 ? Number(cacheTtlRaw) : Object.fromEntries(
    ["notices", "notifications", "inbox", "plan"].map((name, i) => [`/api/sections/${name}`, Number(cacheTtls[i])]));
  // Hourly timing line for Inicio's four reads (C1b): on by default, numbers only; 0 turns it off.
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_HOME_TIMING)) throw new Error("Invalid OIKSYS_BFF_HOME_TIMING");
  const homeTiming = env.OIKSYS_BFF_HOME_TIMING !== "0";
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_ALTAS_RESEND)) throw new Error("Invalid OIKSYS_BFF_ALTAS_RESEND");
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_IAM_INVITER)) throw new Error("Invalid OIKSYS_BFF_IAM_INVITER");
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_IAM_COMPANY)) throw new Error("Invalid OIKSYS_BFF_IAM_COMPANY");
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_IAM_NOTICES)) throw new Error("Invalid OIKSYS_BFF_IAM_NOTICES");
  const adoptedResend = env.OIKSYS_BFF_ALTAS_RESEND === "1";
  if (![undefined, '0', 'sombra', '1'].includes(env.OIKSYS_BFF_MIEMBRO_LOCAL)) throw new Error('Invalid OIKSYS_BFF_MIEMBRO_LOCAL');
  if (![undefined, "0", "sombra", "1"].includes(env.OIKSYS_BFF_CLIENTES_PANEL)) throw new Error("Invalid OIKSYS_BFF_CLIENTES_PANEL");
  const clientsPanel = SERVICES.plane ? env.OIKSYS_BFF_CLIENTES_PANEL ?? "0" : "1";
  if (![undefined, "0", "1"].includes(env.OIKSYS_FORMAT_APPROVALS_ENABLED)) throw new Error("Invalid OIKSYS_FORMAT_APPROVALS_ENABLED");
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_CAPACIDADES)) throw new Error("Invalid OIKSYS_BFF_CAPACIDADES");
  const capabilities = env.OIKSYS_BFF_CAPACIDADES === "1";
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_PLANE_AUTOLINK)) throw new Error("Invalid OIKSYS_BFF_PLANE_AUTOLINK");
  const planeAutolink = env.OIKSYS_BFF_PLANE_AUTOLINK === "1";
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_BUSCADOR)) throw new Error("Invalid OIKSYS_BFF_BUSCADOR");
  const search = env.OIKSYS_BFF_BUSCADOR !== "0";
  if (!SERVICES.plane && (planeAutolink || env.OIKSYS_BFF_PLANE_LINK_URL || env.OIKSYS_BFF_PLANE_LINK_TOKEN_FILE))
    throw new Error("Plane integrations require installation.plane");
  // Person-defined views (oiksys-views.v1). Off: /api/views/v1 does not exist and the frame uses its built-in view.
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_VIEWS)) throw new Error("Invalid OIKSYS_BFF_VIEWS");
  const views = env.OIKSYS_BFF_VIEWS !== "0";
  for (const [name, expected] of Object.entries({ OIKSYS_PUBLIC_ORIGIN: PUBLIC_ORIGIN, OIKSYS_OAUTH_PUBLIC_ORIGIN: ISSUER,
    OIKSYS_OAUTH_ISSUER: ISSUER, OIKSYS_OAUTH_INTERNAL_ORIGIN: INTERNAL_ORIGIN, OIKSYS_OAUTH_CLIENT_ID: "nexo",
    OIKSYS_OAUTH_SCOPE: SCOPE, OIKSYS_OAUTH_RESOURCE: RESOURCE })) {
    if (env[name] !== undefined && env[name] !== expected) throw new Error("A fixed setting has another value: " + name);
  }
  const files = [env.OIKSYS_TOKEN_KEY_FILE, env.OIKSYS_OWNER_IDS_FILE];
  if (SERVICES.plane) files.push(env.OIKSYS_OAUTH_CLIENT_SECRET_FILE);
  if (files.some(path => !path) || new Set(files).size !== files.length) throw new Error("Distinct private files required");
  const loaded = await Promise.all(files.map(privateFile));
  if (new Set(loaded.map(file => file.identity)).size !== files.length) throw new Error("Each private file must be a different file");
  const key = loaded[0].data, secret = loaded[2]?.data.toString("utf8").trim();
  const ownerIds = JSON.parse(loaded[1].data.toString("utf8"));
  if (key.length !== 32 || !Array.isArray(ownerIds) || !ownerIds.length || ownerIds.some(id => !UUID.test(id))) throw new Error("Invalid session key or list of owners");
  const host = env.OIKSYS_HOST ?? "0.0.0.0", port = Number(env.OIKSYS_PORT ?? 8080);
  const workspace = SERVICES.plane ? env.OIKSYS_WORKSPACE ?? INSTALLATION.workspace : null;
  if (!Number.isInteger(port) || port < 1 || port > 65535 || (SERVICES.plane && !/^[\w-]+$/.test(workspace))) throw new Error("Invalid port or workspace");
  const identity = await loadIdentityConfig(env);
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_MCP_CONNECT)) throw new Error('Invalid OIKSYS_MCP_CONNECT');
  const mcpConnect = env.OIKSYS_MCP_CONNECT === '1';
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_BFF_MCP_PERSON)) throw new Error('Invalid OIKSYS_BFF_MCP_PERSON');
  const mcpPerson = env.OIKSYS_BFF_MCP_PERSON === '1';
  if (mcpConnect && !INSTALLATION.mcp) throw new Error("MCP connect requires mcpUrl");
  if (mcpConnect && !identity) throw new Error('MCP connect needs the identity of the modules');
  if (![undefined, "a", "b"].includes(env.OIKSYS_SLOT)) throw new Error("Invalid OIKSYS_SLOT");
  const oidc = await loadOidcConfig(env, loaded.map(file => file.identity));
  if (!SERVICES.plane && !oidc?.signIn) throw new Error("Enable OIDC sign-in without Plane");
  let accountsGateway = null;
  if (env.OIKSYS_BFF_IAM_TOKEN_FILE) {
    if (!oidc) throw new Error("The gate of new accounts needs the own login");
    if (!env.OIKSYS_BFF_IAM_ORIGIN) throw new Error("Missing OIKSYS_BFF_IAM_ORIGIN");
    const file = await privateFile(env.OIKSYS_BFF_IAM_TOKEN_FILE);
    const separate = [env.OIKSYS_OIDC_CLIENT_SECRET_FILE, env.OIKSYS_PG_PASSWORD_FILE,
      env.OIKSYS_PERMISOS_SERVICES_FILE, identity ? env.OIKSYS_IDENTITY_KEY_FILE : null].filter(Boolean);
    const otherFiles = await Promise.all(separate.map(privateFile));
    if ([...loaded, ...otherFiles].some(other => other.identity === file.identity))
      throw new Error("Each private file must be a different file");
    accountsGateway = new AccountsGateway({ token: file.data.toString("utf8").trim(), origin: env.OIKSYS_BFF_IAM_ORIGIN,
      namesInviter: env.OIKSYS_BFF_IAM_INVITER === "1", namesCompany: env.OIKSYS_BFF_IAM_COMPANY === "1",
      notices: env.OIKSYS_BFF_IAM_NOTICES === "1" });
  }
  const { clientRegistry, permissions } = await serviceConfig(env, identity, loaded.map(file => file.identity));
  const planeLink = await loadPlaneLinkConfig(env, { oidc, workspace }, loaded.map(file => file.identity));
  const mcpConsentBinding = await loadMcpConsentBindingConfig(env, { identity, permissions, planeLink, oidc });
  const whatsappBinding = await loadWhatsAppBindingConfig(env, { identity, others: loaded.map(file => file.identity) });
  const agents = await loadAgentsConfig(env, { ready: mcpConnect && mcpPerson, others: loaded.map(file => file.identity) });
  const delegationProxyKey = async () => {
    try { const proxy = await privateFile('/run/oiksys-delegation/proxy-key');
      return [whatsappBinding?.keyIdentity, ...loaded.map(file => file.identity)].includes(proxy.identity) ? null : proxy.data.toString('utf8').trim();
    } catch { return null; }
  };
  const events = await loadEventsConfig(env, identity, loaded.map(file => file.identity));
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_EVENTOS_SALIDA)) throw new Error("Invalid OIKSYS_BFF_EVENTOS_SALIDA");
  const eventsOutbox = env.OIKSYS_BFF_EVENTOS_SALIDA === "1" ? { hash: /^[0-9a-f]{64}$/.test(env.OIKSYS_BFF_EVENTOS_SALIDA_SHA256 ?? "") ? env.OIKSYS_BFF_EVENTOS_SALIDA_SHA256 : null } : null;
  const tools = loadToolsConfig(env), toolsOff = loadToolsOff(env);
  if (![undefined, '0', '1'].includes(env.OIKSYS_BFF_TOKEN_PERSONAL)) throw new Error('Invalid OIKSYS_BFF_TOKEN_PERSONAL');
  const personalTokens = env.OIKSYS_BFF_TOKEN_PERSONAL === '1';
  return { agents, pageDrafts: env.OIKSYS_PAGE_DRAFTS === "1", draftClients: env.OIKSYS_DRAFT_CLIENTS === "1", toolsOff, personalTokens, personCacheTtl, homeTiming, whatsappBinding, delegationProxyKey, adoptedResend, membershipMode: SERVICES.plane ? env.OIKSYS_BFF_MIEMBRO_LOCAL ?? '0' : '1', identity, oidc, accountsGateway, permissions, clientRegistry, clientsPanel, planeLink, planeAutolink, events, eventsOutbox, capabilities, search, views, tools, mcpConnect, mcpPerson, mcpConsentBinding, websDir: env.OIKSYS_WEBS_DIR ?? "/srv/nexo/webs", key, secret, ownerIds, host, port, workspace,
    database: await loadDatabaseConfig(env), slot: env.OIKSYS_SLOT ?? null, version: env.OIKSYS_VERSION ?? null,
    dist: builtPortal(env.OIKSYS_DIST_DIR),
    matrix: MATRIX };
}
