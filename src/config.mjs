import { open, readFile } from "node:fs/promises";
import { constants } from "node:fs";
import { fileURLToPath } from "node:url";
import { INTERNAL_ORIGIN, ISSUER, PUBLIC_ORIGIN, RESOURCE, loginScope } from "./oauth-client.mjs";
import { UUID } from "./roles.mjs";
import { loadIdentityConfig } from './identity/config.mjs';
import { parseRegistryServices } from "./clientes.mjs";
import { parseServices } from "./permisos.mjs";
import { parseSecretos } from "./eventos.mjs";
import { OidcClient, ISSUER as OIDC_ISSUER, INTERNAL_ORIGIN as OIDC_INTERNAL_ORIGIN } from "./auth-oidc/client.mjs";
import { PuertaAltas } from "./auth-oidc/puerta-altas.mjs";
import { PlaneOidcLink, PLANE_ISSUER } from "./plane-oidc-link.mjs";
import { INSTALLATION } from "./installation.mjs";

// The new frame at /next/ (#946): off, the route does not exist. The switch (#952) makes the canonical addresses
// lead to it, and only counts with the frame on: any other combination is "off".
export function frameSettings(env) {
  for (const name of ["OIKSYS_BFF_NEW_FRAME", "OIKSYS_BFF_FRAME_DEFAULT"]) if (![undefined, "0", "1"].includes(env[name])) throw new Error("Invalid " + name);
  const newFrame = env.OIKSYS_BFF_NEW_FRAME === "1";
  return { newFrame, frameDefault: newFrame && env.OIKSYS_BFF_FRAME_DEFAULT === "1" };
}

export async function privateFile(path) {
  if (!path) throw new Error("Falta archivo externo requerido");
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const info = await file.stat();
    if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error("Archivo externo debe ser privado y regular");
    return { data: await file.readFile(), identity: `${info.dev}:${info.ino}` };
  } finally { await file.close(); }
}
// Credenciales de servicio para leer el registro de clientes (oiksys.client-registry.v1, #261): el mismo fichero que
// oiksys.permisos.v1 (#255). Sin fichero, la lectura de servicio no existe; necesita el peer «proxy» de la identidad.
export async function loadClientRegistryConfig(env = process.env, identity, others = []) {
  if (env.OIKSYS_PERMISOS_SERVICES_FILE === undefined) return null;
  if (!identity) throw new Error("OIKSYS_PERMISOS_SERVICES_FILE sin la identidad de módulos");
  const file = await privateFile(env.OIKSYS_PERMISOS_SERVICES_FILE);
  if (others.includes(file.identity)) throw new Error("Los externos no pueden compartir inode");
  return { services: parseRegistryServices(file.data.toString("utf8")) };
}
// Avisos de Eventos en el Inicio (oiksys.eventos.v1, #672): solo con OIKSYS_BFF_EVENTOS=1, que exige la identidad de
// módulos (el peer «proxy») y el fichero privado de secretos de las suscripciones del BFF, aparte de los demás.
// Apagado (0 o sin definir), null: la ruta de recibir y la del Inicio dan 404 y no se lee ningún fichero.
export async function loadEventosConfig(env = process.env, identity, others = []) {
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_EVENTOS)) throw new Error("OIKSYS_BFF_EVENTOS inválido");
  if (env.OIKSYS_BFF_EVENTOS !== "1") return null;
  if (!identity) throw new Error("OIKSYS_BFF_EVENTOS sin la identidad de módulos");
  const file = await privateFile(env.OIKSYS_BFF_EVENTOS_SECRETOS_FILE);
  if (others.includes(file.identity)) throw new Error("Los externos no pueden compartir inode");
  return { secretos: parseSecretos(file.data.toString("utf8")) };
}
// Herramientas del equipo en /m/<nombre>/ (corte 3 de módulos del equipo): solo con OIKSYS_BFF_HERRAMIENTAS=1, que exige
// el directorio montado de solo lectura con los bundles publicados (OIKSYS_BFF_HERRAMIENTAS_DIR, ruta absoluta). Apagado
// (0 o sin definir), null: /m/* y /api/herramientas/v1 dan 404 y el menú no cambia.
export function loadHerramientasConfig(env = process.env) {
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_ACCIONES_EQUIPO)) throw new Error("OIKSYS_BFF_ACCIONES_EQUIPO inválido");
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_HERRAMIENTAS_B2)) throw new Error("OIKSYS_BFF_HERRAMIENTAS_B2 inválido");
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_HERRAMIENTAS)) throw new Error("OIKSYS_BFF_HERRAMIENTAS inválido");
  if (env.OIKSYS_BFF_HERRAMIENTAS !== "1") return null;
  const dir = env.OIKSYS_BFF_HERRAMIENTAS_DIR;
  if (typeof dir !== "string" || !dir.startsWith("/") || dir.includes("..")) throw new Error("OIKSYS_BFF_HERRAMIENTAS_DIR inválido");
  return { dir, ...(env.OIKSYS_BFF_HERRAMIENTAS_B2 === "1" ? { b2: true } : {}),
    ...(env.OIKSYS_BFF_ACCIONES_EQUIPO === "1" ? { acciones: true } : {}) };
}
// La contraseña llega en un fichero privado; el resto, por entorno con los valores de oiksys-db.
export async function loadDatabaseConfig(env = process.env) {
  const host = env.NEXO_PG_HOST ?? "oiksys-db", port = Number(env.NEXO_PG_PORT ?? 5432);
  const database = env.NEXO_PG_DATABASE ?? "bff", user = env.NEXO_PG_USER ?? "bff";
  if (!/^[a-z0-9.-]+$/i.test(host) || !Number.isInteger(port) || port < 1 || port > 65535
      || !/^[a-z_][a-z0-9_]*$/.test(database) || !/^[a-z_][a-z0-9_]*$/.test(user)) throw new Error("Conexión a Postgres inválida");
  const password = (await privateFile(env.NEXO_PG_PASSWORD_FILE)).data.toString("utf8").trim();
  if (!password) throw new Error("Contraseña de Postgres vacía");
  return { host, port, database, user, password };
}
// Login propio (#153): apagado si no hay secreto del cliente. El issuer sale de la instalación (src/installation.mjs) y,
// como el origen interno, se puede fijar por entorno; el callback no, porque el BFF solo sirve su propio origen.
// NEXO_OIDC_ENTRADA: con el login propio cargado, «1» abre la entrada (botón y /auth/oidc/*); sin ella, o con «0»,
// la entrada queda cerrada y solo sigue la administración de vínculos (/api/admin/identities).
export async function loadOidcConfig(env = process.env, others = []) {
  if (![undefined, "0", "1"].includes(env.NEXO_OIDC_ENTRADA)) throw new Error("Flag de entrada propia inválido");
  if (env.NEXO_OIDC_CLIENT_SECRET_FILE === undefined) {
    if (env.NEXO_OIDC_ENTRADA === "1") throw new Error("NEXO_OIDC_ENTRADA=1 sin el login propio");
    return null;
  }
  const file = await privateFile(env.NEXO_OIDC_CLIENT_SECRET_FILE);
  if (others.includes(file.identity)) throw new Error("Los externos no pueden compartir inode");
  return { entrada: env.NEXO_OIDC_ENTRADA === "1", client: new OidcClient({ secret: file.data.toString("utf8").trim(),
    issuer: env.NEXO_OIDC_ISSUER ?? OIDC_ISSUER, internalOrigin: env.NEXO_OIDC_INTERNAL_ORIGIN ?? OIDC_INTERNAL_ORIGIN }) };
}
// Credenciales de los servicios que consultan oiksys.permisos.v1 (#255): sin fichero, la API de servicio no existe.
// Necesita la identidad de módulos, que da el peer «proxy».
export async function loadPermisosConfig(env = process.env, identity, others = []) {
  if (env.OIKSYS_PERMISOS_SERVICES_FILE === undefined) return null;
  if (!identity) throw new Error("OIKSYS_PERMISOS_SERVICES_FILE sin la identidad de módulos");
  const file = await privateFile(env.OIKSYS_PERMISOS_SERVICES_FILE);
  if (others.includes(file.identity)) throw new Error("Los externos no pueden compartir inode");
  return { services: parseServices(file.data.toString("utf8")) };
}
// Vínculo del login con Plane (oidc-link.v1, L3 de #506): apagado sin el token. Necesita el login propio (de él sale
// el subject) y la CA del canal TLS de Equipo. El token se comprueba al arrancar y se relee en cada petición.
export async function loadPlaneLinkConfig(env = process.env, { oidc, workspace } = {}, others = []) {
  const vars = ["OIKSYS_BFF_PLANE_LINK_TOKEN_FILE", "OIKSYS_BFF_PLANE_LINK_CA_FILE", "OIKSYS_BFF_PLANE_LINK_URL", "OIKSYS_BFF_PLANE_LINK_ISSUER"];
  if (env.OIKSYS_BFF_PLANE_LINK_TOKEN_FILE === undefined) {
    if (vars.some(name => env[name] !== undefined)) throw new Error("Vínculo con Plane a medias: falta OIKSYS_BFF_PLANE_LINK_TOKEN_FILE");
    return null;
  }
  if (!oidc) throw new Error("El vínculo con Plane necesita el login propio");
  const tokenPath = env.OIKSYS_BFF_PLANE_LINK_TOKEN_FILE, file = await privateFile(tokenPath);
  if (others.includes(file.identity)) throw new Error("Los externos no pueden compartir inode");
  if (!file.data.toString("utf8").trim()) throw new Error("Token del vínculo con Plane vacío");
  for (const name of ["OIKSYS_BFF_PLANE_LINK_CA_FILE", "OIKSYS_BFF_PLANE_LINK_URL"]) if (!env[name]) throw new Error("Falta " + name);
  const caFile = await open(env.OIKSYS_BFF_PLANE_LINK_CA_FILE, constants.O_RDONLY | constants.O_NOFOLLOW);
  let ca;
  try { if (!(await caFile.stat()).isFile()) throw new Error("CA de Plane inválida"); ca = await caFile.readFile("utf8"); }
  finally { await caFile.close(); }
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) throw new Error("CA de Plane inválida");
  return { appIssuer: oidc.client.issuer, client: new PlaneOidcLink({ url: env.OIKSYS_BFF_PLANE_LINK_URL, workspace,
    issuer: env.OIKSYS_BFF_PLANE_LINK_ISSUER ?? PLANE_ISSUER, ca,
    token: async () => (await privateFile(tokenPath)).data.toString("utf8") }) };
}
// Independent, closed-by-default consent binding. Keys are public; the private signing key remains with MCP.
export async function loadMcpConsentBindingConfig(env, { identity, permisos, planeLink, oidc } = {}) {
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_MCP_CONSENT_BINDING)) throw new Error('Invalid MCP consent binding flag');
  if (env.OIKSYS_MCP_CONSENT_BINDING !== '1') return null;
  if (!identity || !permisos || !planeLink || !oidc || !env.OIKSYS_MCP_CONSENT_JWKS_FILE
      || !permisos.services.get('mcp')?.scopes.includes('mcp-connect-consent')) throw new Error('MCP consent binding unavailable');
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

export async function loadWhatsAppBindingConfig(env, { identity, others = [] } = {}) {
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_BFF_WHATSAPP_BINDING)) throw new Error('Invalid WhatsApp binding flag');
  if (env.OIKSYS_BFF_WHATSAPP_BINDING !== '1') return null;
  if (!identity) throw new Error('WhatsApp binding unavailable');
  const file = await privateFile(env.OIKSYS_BFF_WHATSAPP_KEY_FILE);
  if (file.data.length < 32 || others.includes(file.identity)) throw new Error('Invalid WhatsApp binding key');
  return { key: file.data, keyIdentity: file.identity };

}

export async function loadConfig(env = process.env) {
  const cacheTtlRaw = env.OIKSYS_BFF_PERSON_CACHE_TTL_MS ?? "0";
  const cacheTtls = cacheTtlRaw.split(",");
  if (![1, 4].includes(cacheTtls.length) || cacheTtls.some(value => !/^(0|[1-9][0-9]*)$/.test(value) || !Number.isSafeInteger(Number(value)))) throw new Error("Invalid OIKSYS_BFF_PERSON_CACHE_TTL_MS");
  const personCacheTtl = cacheTtls.length === 1 ? Number(cacheTtlRaw) : Object.fromEntries(
    ["notices", "notifications", "inbox", "plan"].map((name, i) => [`/api/sections/${name}`, Number(cacheTtls[i])]));
  // Hourly timing line for Inicio's four reads (C1b): on by default, numbers only; 0 turns it off.
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_HOME_TIMING)) throw new Error("Invalid OIKSYS_BFF_HOME_TIMING");
  const homeTiming = env.OIKSYS_BFF_HOME_TIMING !== "0";
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_ALTAS_RESEND)) throw new Error("Invalid OIKSYS_BFF_ALTAS_RESEND");
  const altasResend = env.OIKSYS_BFF_ALTAS_RESEND === "1";
  if (![undefined, '0', 'sombra', '1'].includes(env.OIKSYS_BFF_MIEMBRO_LOCAL)) throw new Error('Invalid OIKSYS_BFF_MIEMBRO_LOCAL');
  if (![undefined, "0", "sombra", "1"].includes(env.OIKSYS_BFF_CLIENTES_PANEL)) throw new Error("Invalid OIKSYS_BFF_CLIENTES_PANEL");
  const clientesPanel = env.OIKSYS_BFF_CLIENTES_PANEL ?? "0";
  if (![undefined, "0", "1"].includes(env.NEXO_FORMAT_APPROVALS_ENABLED)) throw new Error("Flag de aprobación inválido");
  const formatApprovalsEnabled = env.NEXO_FORMAT_APPROVALS_ENABLED === "1";
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_CAPACIDADES)) throw new Error("OIKSYS_BFF_CAPACIDADES inválido");
  const capacidades = env.OIKSYS_BFF_CAPACIDADES === "1";
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_PLANE_AUTOLINK)) throw new Error("OIKSYS_BFF_PLANE_AUTOLINK inválido");
  const planeAutolink = env.OIKSYS_BFF_PLANE_AUTOLINK === "1";
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_BUSCADOR)) throw new Error("Invalid OIKSYS_BFF_BUSCADOR");
  const buscador = env.OIKSYS_BFF_BUSCADOR === "1";
  const { newFrame, frameDefault } = frameSettings(env);
  // Person-defined views (oiksys-views.v1, #981). Off: /api/views/v1 does not exist and the frame uses its built-in view.
  if (![undefined, "0", "1"].includes(env.OIKSYS_BFF_VIEWS)) throw new Error("Invalid OIKSYS_BFF_VIEWS");
  const views = env.OIKSYS_BFF_VIEWS === "1";
  for (const [name, expected] of Object.entries({ NEXO_PUBLIC_ORIGIN: PUBLIC_ORIGIN, NEXO_OAUTH_PUBLIC_ORIGIN: ISSUER,
    NEXO_OAUTH_ISSUER: ISSUER, NEXO_OAUTH_INTERNAL_ORIGIN: INTERNAL_ORIGIN, NEXO_OAUTH_CLIENT_ID: "nexo",
    NEXO_OAUTH_SCOPE: loginScope(formatApprovalsEnabled), NEXO_OAUTH_RESOURCE: RESOURCE })) {
    if (env[name] !== undefined && env[name] !== expected) throw new Error("Configuración fija inválida: " + name);
  }
  const files = [env.NEXO_TOKEN_KEY_FILE, env.NEXO_OAUTH_CLIENT_SECRET_FILE, env.NEXO_OWNER_IDS_FILE];
  if (files.some(path => !path) || new Set(files).size !== 3) throw new Error("Se requieren tres archivos externos distintos");
  const loaded = await Promise.all(files.map(privateFile));
  if (new Set(loaded.map(file => file.identity)).size !== 3) throw new Error("Los externos no pueden compartir inode");
  const key = loaded[0].data, secret = loaded[1].data.toString("utf8").trim();
  const ownerIds = JSON.parse(loaded[2].data.toString("utf8"));
  if (key.length !== 32 || !Array.isArray(ownerIds) || !ownerIds.length || ownerIds.some(id => !UUID.test(id))) throw new Error("Configuración externa inválida");
  const host = env.NEXO_HOST ?? "0.0.0.0", port = Number(env.NEXO_PORT ?? 8080);
  const workspace = env.NEXO_WORKSPACE ?? INSTALLATION.workspace;
  if (!Number.isInteger(port) || port < 1 || port > 65535 || !/^[\w-]+$/.test(workspace)) throw new Error("Listen/workspace inválido");
  const identity = await loadIdentityConfig(env);
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_MCP_CONNECT)) throw new Error('OIKSYS_MCP_CONNECT inválido');
  const mcpConnect = env.OIKSYS_MCP_CONNECT === '1';
  if (![undefined, '', '0', '1'].includes(env.OIKSYS_BFF_MCP_PERSON)) throw new Error('OIKSYS_BFF_MCP_PERSON invalid');
  const mcpPerson = env.OIKSYS_BFF_MCP_PERSON === '1';
  if (mcpConnect && !identity) throw new Error('MCP connect necesita identidad');
  if (![undefined, "a", "b"].includes(env.NEXO_SLOT)) throw new Error("Ranura inválida");
  const oidc = await loadOidcConfig(env, loaded.map(file => file.identity));
  let puertaAltas = null;
  if (env.OIKSYS_BFF_IAM_TOKEN_FILE) {
    if (!oidc) throw new Error("Puerta de altas sin login propio");
    if (!env.OIKSYS_BFF_IAM_ORIGIN) throw new Error("Falta OIKSYS_BFF_IAM_ORIGIN");
    const file = await privateFile(env.OIKSYS_BFF_IAM_TOKEN_FILE);
    const separate = [env.NEXO_OIDC_CLIENT_SECRET_FILE, env.NEXO_PG_PASSWORD_FILE,
      env.OIKSYS_PERMISOS_SERVICES_FILE, identity ? env.OIKSYS_IDENTITY_KEY_FILE : null].filter(Boolean);
    const otherFiles = await Promise.all(separate.map(privateFile));
    if ([...loaded, ...otherFiles].some(other => other.identity === file.identity))
      throw new Error("Los externos no pueden compartir inode");
    puertaAltas = new PuertaAltas({ token: file.data.toString("utf8").trim(), origin: env.OIKSYS_BFF_IAM_ORIGIN });
  }
  const clientRegistry = await loadClientRegistryConfig(env, identity, loaded.map(file => file.identity));
  const permisos = await loadPermisosConfig(env, identity, loaded.map(file => file.identity));
  const planeLink = await loadPlaneLinkConfig(env, { oidc, workspace }, loaded.map(file => file.identity));
  const mcpConsentBinding = await loadMcpConsentBindingConfig(env, { identity, permisos, planeLink, oidc });
  const whatsappBinding = await loadWhatsAppBindingConfig(env, { identity, others: loaded.map(file => file.identity) });
  const delegationProxyKey = async () => {
    try { const proxy = await privateFile('/run/oiksys-delegation/proxy-key');
      return [whatsappBinding?.keyIdentity, ...loaded.map(file => file.identity)].includes(proxy.identity) ? null : proxy.data.toString('utf8').trim();
    } catch { return null; }
  };
  const eventos = await loadEventosConfig(env, identity, loaded.map(file => file.identity));
  if (![undefined, "", "0", "1"].includes(env.OIKSYS_BFF_EVENTOS_SALIDA)) throw new Error("OIKSYS_BFF_EVENTOS_SALIDA inválido");
  const eventosSalida = env.OIKSYS_BFF_EVENTOS_SALIDA === "1" ? { hash: /^[0-9a-f]{64}$/.test(env.OIKSYS_BFF_EVENTOS_SALIDA_SHA256 ?? "") ? env.OIKSYS_BFF_EVENTOS_SALIDA_SHA256 : null } : null;
  const herramientas = loadHerramientasConfig(env);
  if (![undefined, '0', '1'].includes(env.OIKSYS_BFF_TOKEN_PERSONAL)) throw new Error('OIKSYS_BFF_TOKEN_PERSONAL inválido');
  const personalTokens = env.OIKSYS_BFF_TOKEN_PERSONAL === '1';
  return { personalTokens, personCacheTtl, homeTiming, whatsappBinding, delegationProxyKey, altasResend, membershipMode: env.OIKSYS_BFF_MIEMBRO_LOCAL ?? '0', identity, oidc, puertaAltas, permisos, clientRegistry, clientesPanel, planeLink, planeAutolink, eventos, eventosSalida, capacidades, buscador, newFrame, frameDefault, views, herramientas, mcpConnect, mcpPerson, mcpConsentBinding, websDir: env.NEXO_WEBS_DIR ?? "/srv/nexo/webs", formatApprovalsEnabled, key, secret, ownerIds, host, port, workspace,
    database: await loadDatabaseConfig(env), slot: env.NEXO_SLOT ?? null, version: env.NEXO_VERSION ?? null,
    dist: env.NEXO_DIST_DIR ?? fileURLToPath(new URL("../dist/", import.meta.url)),
    matrix: JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8")) };
}
