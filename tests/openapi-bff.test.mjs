import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { API as PROBLEMS } from '../public/_frame/v1/problems-model.js';

const read = file => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const operations = doc => new Set(Object.entries(doc.paths).flatMap(([path, item]) =>
  Object.keys(item).map(method => `${method.toUpperCase()} ${path}`)));

// Recognized service declarations and exceptions: shell by session or role, module identity, signed webhook, retired
// routes and perimeter guards.
const ROUTER_LINES = {
  "drafts": {
    "routes: path => path === \"/internal/app-reads/v1/pages\" && (body => store ? store.ask(connected(body, \"action\", \"input\")) : hidden()) });": "Private pages, extracted by bffRoutes.",
  },
  "preview": {
    "const API = \"/api/bff/v1/private-pages\", NAME = \"mi-herramienta\";": "Private pages, extracted by bffRoutes.",
    "const [, id, version, alias, capability] = /^\\/api\\/bff\\/v1\\/private-pages\\/([a-f0-9-]+)(?:\\/([a-f0-9-]+)\\/(vera|leo|mine)\\/([a-z0-9._@-]+))?$/.exec(path) ?? [];": "Private pages, extracted by bffRoutes.",
  },
  "server": {
    'if (drafts && path === "/api/bff/v1/private-pages") {': "The author's list, checked by bffRoutes.",
    'const [, id, revision] = /^([a-f0-9-]+)\\/([a-f0-9-]+)$/.exec(path.slice("/api/bff/v1/private-pages/".length)) ?? [];': "The exact draft and revision for erasure, checked by bffRoutes.",
    'if (drafts && path.startsWith("/api/bff/v1/private-pages/")) {': "The author's draft and its declared reads: checked by bffRoutes.",
    'if (/^\\/api\\/herramientas\\/v1\\/[^/]+\\/acciones\\//.test(path) && !actionsEnabled) return json(res, 404, { error: { code: \'not_found\' } });': "Disabled actions flag guard; not a route.",
    'const actionRoute = /^\\/api\\/herramientas\\/v1\\/([^/]+)\\/acciones\\/(vista-previa|confirmar)$/.exec(path);': "Team action broker: session and tool authorization; pending OpenAPI representation.",
    'if ((path === "/api/views/v1" || path.startsWith("/api/views/v1/")) && !config.views) throw new OAuthError(404, "not_found");': "Views flag guard; shell presentation, not a capability.",
    'if (path === "/api/views/v1" || path.startsWith("/api/views/v1/")) {': "Views routes use team sessions and role gates; shell presentation, not a capability (docs/capability-authorization.md, «Views API»).",
    'const route = path.slice("/api/views/v1".length);': "Views route dispatch; shell presentation, not a capability.",
    "if (path === \"/api/bff/v1/buscar\" && !config.search) return json(res, 404, { error: { code: \"not_found\" } });": "Draft search flag.",
    "if (req.url?.split(\"?\")[0] === \"/internal/client-registry/v1/clients\") return internalRegistry(req, res);": "Service register: extracted by bffRoutes.",
    "if (path.startsWith(\"/api/\") || path === \"/auth/session\" || path === \"/auth/logout\") {": "Perimeter guard; it declares no capability.",
    "if (path === \"/api/webs\" || path.startsWith(\"/api/webs/\")) {": "Webs was retired: no reads or writes.",
    "if (path === \"/api/whatsapp-binding\") {": "WhatsApp binding with a person session: extracted by bffRoutes.",
    "if (path === \"/api/profile\") {": "Shell with a session and access by role; pending OpenAPI representation.",
    "if (path === \"/api/inicio/avisos\") {": "Shell with a session and access by role; pending OpenAPI representation.",
    "if (path === \"/api/herramientas/v1\") {": "Menu of the shell with a session and a permission per tool: extracted by bffRoutes.",
    "const editTool = path.match(/^\\/api\\/herramientas\\/v1\\/([a-z][a-z0-9-]{1,30}[a-z0-9])\\/edicion$/)?.[1];": "Published version for the kit: extracted by bffRoutes.",
    "const requestedTool = path.match(/^\\/api\\/herramientas\\/v1\\/([^/]+)$/)?.[1];": "Guard of the relay by tool and session: extracted by bffRoutes.",
    "path === \"/api/sections/studio/format-approvals\")) return json(res, 410, { error: { code: \"section_retired\" } });": "Retired section response only (410), outside the BFF application API.",
    "if (SERVICES.plane && ([\"/api/sections/studio\", \"/api/sections/results\", \"/api/sections/planner\"].includes(path) ||": "Retired section response only (410), outside the BFF application API.",
    "const section = path.match(/^\\/api\\/sections\\/(paid|inbox|notifications|notices|plan)$/)?.[1];": "Shell with a session and access by role; pending OpenAPI representation.",
    "return json(res, 410, { error: { code: \"section_retired\", replacement: \"/api/sections/plan\" } });": "Retired section response only (410), outside the BFF application API.",
    "if (path === \"/api/sections/today\" && req.method === \"GET\" && SERVICES.plane)": "Retired section response only (410), outside the BFF application API.",
    "if (clean.startsWith(\"/internal/\")) return res.writeHead(404).end(\"No encontrado\");": "Perimeter guard; it declares no capability.",
    "if (path === \"/api/capacidades/v1\" && !config.capabilities) return json(res, 404, { error: { code: \"not_found\" } });": "Discovery for the shell with a session and permissions: extracted by bffRoutes.",
    "if (path === \"/api/capacidades/v1\") {": "Discovery for the shell with a session and permissions: extracted by bffRoutes.",
    "const match = path.match(/^\\/internal\\/capacidades\\/v1\\/personas\\/([0-9A-Fa-f-]{36})$/);": "Discovery for a service: extracted by bffRoutes."
  },
  "permisos": {
    "const PREFIX = \"/internal/permisos/v1/\", PERSON = /^\\/internal\\/permisos\\/v1\\/personas\\/([0-9A-Fa-f-]{36})$/;": "Service prefix: extracted by bffRoutes."
  },
  "directorio": {
    "const PREFIX = \"/internal/directorio/v1/\", PATH = PREFIX + \"destinatarios\", NAMES_PATH = PREFIX + \"nombres\";": "Service prefix: extracted by bffRoutes."
  },
  "identity": {
    "const PREFIX = '/internal/identity/v1/plane/';": "Service prefix: extracted by bffRoutes."
  },
  "jev": {
    "const PREFIX = \"/internal/jev/v1/\", SETTINGS_PATH = PREFIX + \"ajustes\", STATE_PATH = PREFIX + \"estado\";": "Service prefix: extracted by bffRoutes."
  },
  "identityRoutes": {
    "const key = application !== module, place = rawPath.split('/')[rawPath.startsWith('/api/') ? 3 : 2];": "Which of the two passes of an installed application this address has: an identity guard, without a new BFF endpoint.",
    "if (rawPath !== target.pathname || /%|\\/\\//.test(rawPath) || (key ? !/^(?:\\/api)?\\/[^/]+\\/_key\\//.test(rawPath) : place?.toLowerCase() === '_key')": "The addresses of the key and the rest, each with its own pass: an identity guard, without a new BFF endpoint.",
    "|| (!key && !INSTALLED.get(application).page && !rawPath.startsWith('/api/'))) fail(403, 'module_forbidden');": "Identity guard for API-only applications, without a new BFF endpoint.",
    "? /^\\/api\\/m\\/([a-z][a-z0-9-]{1,30}[a-z0-9])\\//.exec(rawPath)?.[1] : null;": "B2 module identity is an internal guard, not a capability.",
    "const VERIFY = '/internal/auth/v1/verify', ME = '/internal/identity/v1/me', PROBE = '/internal/identity/v1/sonda';": "Signed identity and navigation guard: pending OpenAPI representation.",
    "const PERSON = '/internal/identity/v1/people/';": "Internal read of a signed identity: pending OpenAPI representation.",
    "if (['GET', 'HEAD'].includes(method) && !target.pathname.startsWith('/api/')) signInNext = safeNext(target.pathname);": "Selects a safe return path for a module page. The API prefix only excludes API requests from the redirect.",
    "&& !target.pathname.startsWith('/api/')": "Signed identity and navigation guard: pending OpenAPI representation."
  },
  "eventsOutbox": {
    'if (url.pathname !== "/internal/eventos/v1/salida/oiksys") return false;': "Internal outbox: extracted by bffRoutes."
  },
  "changes": {
    'const CARD = "/api/bff/v1/proposal-card", WITHDRAW = "/internal/proposals/v1/withdraw";': "Private proposal card, and what an agent takes back: extracted by bffRoutes.",
    'const PREPARE = "/internal/proposals/v1/prepare", MAIL_GONE = "/internal/proposals/v1/mail-gone", OWN = "/api/bff/v1/proposals";': "Lists of changes with one yes, extracted by bffRoutes."
  },
  "appReads": {
    'const LIST = "/internal/app-reads/v1/list";': "Permitted application reads: extracted by bffRoutes.",
    'const READ = "/internal/app-reads/v1/read";': "Application read by a person’s agent: extracted by bffRoutes.",
    'const FIND = "/internal/app-reads/v1/search";': "The search of a person’s agent: extracted by bffRoutes.",
    'const ACTIVITY = "/internal/app-reads/v1/activity";': "The company record for an administrator’s agent: extracted by bffRoutes.",
    'const GUIDES = "/internal/app-reads/v1/guides";': "The guides of a person for their agent: extracted by bffRoutes.",
    'const LOOK = "/internal/app-reads/v1/home";': "What a person’s agent reads of Inicio: extracted by bffRoutes.",
    'const LEAVE = "/internal/app-reads/v1/leave";': "What a person’s agent leaves in Inicio: extracted by bffRoutes.",
    'const APP = "plane-tasks", MINE = "plane-tasks.mine@1", HOME = "/api/tareas/v1/inicio";': "The installed application is the upstream."
  },
  "agents": {
    'const match = /^\\/api\\/bff\\/v1\\/agents\\/([^/]+)\\/reads\\/([^/]+)$/.exec(path);': "Consent on an own connection: checked by bffRoutes.",
    'const proposal = /^\\/api\\/bff\\/v1\\/agents\\/([^/]+)\\/proposals\\/([^/]+)$/.exec(path);': "Consent on an own connection: checked by bffRoutes.",
    'response = await fetchImpl(origin + "/internal/connections/v1/" + path, { redirect: "manual", signal: AbortSignal.timeout(timeout),': "The portal asks the connector: not a route of the BFF.",
    'const OWN = "/api/bff/v1/agents", ADMIN = "/api/admin/agents";': "The agents of each person: checked by bffRoutes."
  },
  "context": {
    'const ROUTE = /^\\/api\\/bff\\/v1\\/clients\\/([^/]+)\\/context(?:\\/([^/]+)(\\/confirm)?)?$/;': "What is known of a client, in the portal: extracted by bffRoutes.",
    'const CHANGES = "/api/bff/v1/context-changes", UNCONFIRMED = "/api/bff/v1/context-unconfirmed";': "What others changed of what a person wrote, and what nobody has confirmed: extracted by bffRoutes.",
    'const READ = "/internal/context/v1/read";': "What is known of a client, for an agent: extracted by bffRoutes."
  },
  "clientCard": {
    'const ROUTE = /^\\/api\\/bff\\/v1\\/clients\\/([^/]+)\\/(?:card|sharing|contacts\\/([^/]+)|logo\\/([^/]+)\\.png)$/;': "The card of a client, its sharing, contacts and logo: extracted by bffRoutes."
  },
  "myClients": {
    'logo: row?.logo_id ? { src: `/api/bff/v1/clients/${client}/logo/${row.logo_id}.png`, width: row.logo_width, height: row.logo_height, on: row.logo_on } : null,': "The address of the logo, for whoever asks for the clients."
  },
  "photos": {
    'const view = row => ({ src: `/api/bff/v1/people/${row.user_id}/photo/${row.id}.png`, width: row.width, height: row.height });': "The address of a photo, for whoever asks for the people.",
    'const MINE = "/api/bff/v1/my-photo", ONE = /^\\/api\\/bff\\/v1\\/people\\/([^/]+)\\/photo\\/([^/]+)\\.png$/;': "The photo of each person: extracted by bffRoutes."
  },
  "agentReads": {
    'const OWN = "/api/bff/v1/agent-reads", EVERYBODY = "/api/admin/agent-reads";': "What the agents have read: extracted by bffRoutes."
  },
  "requests": {
    'const ROUTE = /^\\/api\\/bff\\/v1\\/(?:clients\\/([^/]+)\\/(request-areas|colleagues)|requests(?:\\/([^/]+)(?:\\/(draft|approve|seen|opened)|\\/(messages)\\/([^/]+))?)?)$/;': "One request: extracted by bffRoutes."
  },
  "handedIn": {
    'const ROUTE = /^\\/api\\/admin\\/handed-in(?:\\/(look|publish|return|withdraw|[0-9a-f]{64}))?$/, METHODS = { list: "GET", look: "POST", publish: "POST", return: "POST", withdraw: "POST", trial: "GET" };': "The tools handed in: checked by bffRoutes.",
    'export const TURN = "/api/bff/v1/handed-in";': "What waits in Inicio of each person: extracted by bffRoutes.",
    'export const accessOf = (digest) => `/api/admin/handed-in/${digest}`;': "One of them, for the page that asks it."
  },
  "toolConnection": {
    'const ROUTE = /^\\/api\\/admin\\/handed-in\\/connection(?:\\/(begin|finish|disconnect))?$/, METHODS = { state: "GET", begin: "POST", finish: "POST", disconnect: "POST" };': "Connecting GitHub: checked by bffRoutes."
  },
  "invented": {
    'const ANSWERS = { ...ADS, ...OWN }, BASE = "/api/bff/v1/handed-in";': "The invented reads of a trial: checked by bffRoutes.",
    'const ROUTE = /^\\/api\\/bff\\/v1\\/handed-in\\/([0-9a-f]{64})\\/([a-z]+)\\/([a-z0-9-]+(?:\\.[a-z0-9-]+)+)$/;': "The same."
  },
  "proposedTexts": {
    'const ALL = "/api/bff/v1/proposed-texts", ROUTE = /^\\/api\\/bff\\/v1\\/clients\\/([^/]+)\\/proposed-texts(?:\\/([^/]+)(\\/keep)?)?$/;': "What an agent proposed to be known of a client: extracted by bffRoutes.",
    'const PLACE = /^\\/internal\\/proposed-texts\\/v1\\/([a-z]+)$/;': "The same, for the agent: extracted by bffRoutes."
  },
  "leftWaiting": {
    'export const LEFT_SCHEMA = "oiksys.left-waiting.v1", LEAVE = HOME + ".leave@1", LEFT = "/api/bff/v1/left-waiting";': "What an agent left in Inicio: extracted by bffRoutes."
  },
  "unsent": {
    'const OWN = "/api/bff/v1/unsent", KINDS = ["change", "send", "request", "say"], MOST = 16_000;': "What a person has written in Inicio and not sent: extracted by bffRoutes."
  },
  "requestsAgent": {
    'const ROUTE = /^\\/internal\\/requests\\/v1\\/([a-z]+)$/;': "One request, for the agent of a person: extracted by bffRoutes."
  },
  "eventos": {
    "export const RECEIVE_PATH = \"/internal/eventos/v1/recibir\";": "Signed webhook: pending OpenAPI representation."
  }
};

// Extracts the operations from the routing of the BFF, including those with no capability.
function bffRoutes(routers) {
  const {server, permisos, directorio, identity, jev, eventsOutbox} = routers;
  const found = new Set(), add = (method, path) => found.add(`${method} ${path}`);
  function capture(source, regex, name) { const m = source.match(regex); assert.ok(m, name); return m[1]; }
  function literal(source, variable) {
    const line = source.split('\n').find(x => x.includes(`const ${variable} = path.match(`));
    assert.ok(line, variable); const re = capture(line, /path\.match\((\/.*\/)\)/, variable);
    return new Function(`return ${re}`)();
  }
  // Any new path literal makes it necessary to update the extractor or a reasoned exception.
  for (const [file, source] of Object.entries(routers)) for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (file === 'server' && line === 'if (path === "/api/bff/v1/work-notices") {') {
      const block = source.slice(source.indexOf(line)).split('\n        }')[0];
      for (const [, method] of block.matchAll(/req\.method [!=]== "([A-Z]+)"/g)) add(method, '/api/bff/v1/work-notices');
      continue;
    }
    if (file === 'server' && line === 'if (path === "/api/company/v1" || path === "/api/company/v1/back") {') {
      add("GET", "/api/company/v1"); add("PUT", "/api/company/v1"); add("POST", "/api/company/v1/back");
      continue;
    }
    if (file === 'server' && (line.includes('personal-tokens') || line.includes('/api/kit/v1/') || line.includes('\\/api\\/kit\\/v1\\/') || line.includes('cap.ruta ==='))) continue;
    if (line.startsWith('//') || !['/api', '/internal', '\\/api', '\\/internal'].some(prefix => line.includes(prefix))) continue;
    if (Object.hasOwn(ROUTER_LINES[file] ?? {}, line)) continue;
    if (file === 'permisos' && line.includes('\\/agentes\\/')) continue;
    if (file === 'server' && ['if (path === "/api/bff/v1/buscar") {', 'if (path === "/api/bff/v1/clientes") {', 'if (path === "/api/bff/v1/administrators") {', 'if (path === "/api/bff/v1/people") {', 'if (path === "/api/bff/v1/my-tools") {', 'if (path === "/api/bff/v1/my-name") {', 'if (path === "/api/bff/v1/my-team") {', 'if (path === "/api/bff/v1/my-pieces") {', 'if (path === "/api/bff/v1/my-permissions") {', 'if (path === "/api/bff/v1/profile-permissions") {', 'if (path === "/api/bff/v1/my-clients") {', 'if (path === "/api/bff/v1/my-arrival") {', 'if (path === "/api/bff/v1/my-contacts") {', 'if (path === "/api/bff/v1/archived-clients") {', 'if (path === "/api/bff/v1/csp-informes") {'].includes(line)) continue;
    if (file === 'server' && /^const (registryPath|invitationPath|adoptedResendPath) = path\.match\(\/.*\/\);$/.test(line)) continue;
    if (file === 'server') {
      const remainder = line.replace(/\bpath\s*===\s*(["'])\/api\/admin\/[^"']+\1/g, '');
      if (!['/api', '/internal', '\\/api', '\\/internal'].some(prefix => remainder.includes(prefix))) continue;
    }
    assert.fail(`${file}: routing not recognized: ${line}`);
  }
  const code = server.split('\n').filter(line => !line.trimStart().startsWith('//') && !line.includes('personal-tokens')).join('\n');
  assert.match(server, /const match = \/\^\\\/api\\\/kit/);
  assert.match(server, /const personalRoute = path === '\/api\/bff\/v1\/personal-tokens'/);
  assert.match(server, /const adminTokens = path === '\/api\/admin\/personal-tokens'/);
  for (const [method, path] of [
    ['GET', '/api/kit/v1/capacidades/{id}/{version}'],
    ['GET', '/api/bff/v1/personal-tokens'], ['POST', '/api/bff/v1/personal-tokens'],
    ['DELETE', '/api/bff/v1/personal-tokens/{id}'], ['GET', '/api/admin/personal-tokens'],
    ['DELETE', '/api/admin/personal-tokens/{id}'],
  ]) add(method, path);
  assert.ok(server.includes('consent = agents && readConsent(path);'));
  const readRoute = new RegExp(capture(routers.agents, /const match = \/(.*)\/\.exec\(path\)/, 'consent route'));
  assert.ok(readRoute.test('/api/bff/v1/agents/{id}/reads/{stamp}'));
  assert.ok(routers.agents.includes('if (!["PUT", "DELETE"].includes(method))'));
  for (const method of ['PUT', 'DELETE']) add(method, '/api/bff/v1/agents/{id}/reads/{stamp}');
  const prepareRoute = new RegExp(capture(routers.agents, /const proposal = \/(.*)\/\.exec\(path\)/, 'proposal consent'));
  assert.ok(prepareRoute.test('/api/bff/v1/agents/{id}/proposals/{stamp}'));
  for (const method of ['PUT', 'DELETE']) add(method, '/api/bff/v1/agents/{id}/proposals/{stamp}');
  assert.ok(server.includes('if (listRoute(path))') && routers.changes.includes('path === PREPARE &&'));
  assert.ok(routers.changes.includes('path === CARD') && routers.changes.includes('if (method !== "GET")'));
  add('GET', capture(routers.changes, /const CARD = "([^"]+)"/, 'one proposal as seen by its person'));
  add('POST', capture(routers.changes, /const PREPARE = "([^"]+)"/, 'prepare a list of changes'));
  assert.ok(routers.changes.includes('path === WITHDRAW &&'));
  add('POST', capture(routers.changes, /, WITHDRAW = "([^"]+)"/, 'what an agent takes back'));
  assert.ok(routers.changes.includes('path === MAIL_GONE &&'));
  add('POST', capture(routers.changes, /, MAIL_GONE = "([^"]+)"/, 'a mailbox that was disconnected'));
  for (const [,method] of routers.changes.matchAll(/if \(method === "([A-Z]+)"\)/g)) add(method, capture(routers.changes, /, OWN = "([^"]+)"/, 'lists of changes'));
  add('POST', capture(routers.appReads, /const LIST = "([^"]+)"/, 'application reads available to an agent'));
  add('POST', capture(routers.appReads, /const READ = "([^"]+)"/, 'application read for an agent'));
  add('POST', capture(routers.appReads, /const FIND = "([^"]+)"/, 'search for an agent'));
  add('POST', capture(routers.appReads, /const ACTIVITY = "([^"]+)"/, 'the company record for an agent'));
  add('POST', capture(routers.appReads, /const GUIDES = "([^"]+)"/, 'the guides for an agent'));
  add('POST', capture(routers.appReads, /const LOOK = "([^"]+)"/, 'Inicio for an agent'));
  add('POST', capture(routers.appReads, /const LEAVE = "([^"]+)"/, 'what an agent leaves in Inicio'));
  for (const m of capture(routers.leftWaiting, /if \(!\[([^\]]+)\]\.includes\(method\)\)/, 'methods of what was left').matchAll(/"([A-Z]+)"/g)) add(m[1], capture(routers.leftWaiting, / LEFT = "([^"]+)"/, 'what was left in Inicio'));
  // The agents of each person: two addresses, a list in each and one that is ended.
  assert.match(server, /if \(agentsRoute\(path\)\) \{/);
  assert.match(routers.agents, /const OWN = "\/api\/bff\/v1\/agents", ADMIN = "\/api\/admin\/agents";/);
  assert.match(routers.agents, /if \(method !== \(id === null \? "GET" : "DELETE"\)\)/);
  assert.match(routers.agents, /export const CLAUDE = OWN \+ "\/claude\.mcpb";/);
  assert.match(routers.agents, /if \(path === CLAUDE\) \{\s+if \(method !== "GET"\)/);
  add('GET', '/api/bff/v1/agents/claude.mcpb');
  for (const base of ['/api/bff/v1/agents', '/api/admin/agents']) { add('GET', base); add('DELETE', base + '/{id}'); }
  // The tools the team has handed in: five addresses, with one method each, and what waits in Inicio.
  assert.match(server, /if \(handedInRoute\(path\)\) \{/);
  const handed = routers.handedIn.match(/METHODS = \{ list: "([A-Z]+)", look: "([A-Z]+)", publish: "([A-Z]+)", return: "([A-Z]+)", withdraw: "([A-Z]+)", trial: "([A-Z]+)" \}/); assert.ok(handed);
  ['', '/look', '/publish', '/return', '/withdraw', '/{digest}'].forEach((part, i) => add(handed[i + 1], '/api/admin/handed-in' + part));
  // With which organisation of GitHub they arrive, and the three steps of whoever connects it.
  assert.match(server, /if \(connectionRoute\(path\)\) \{/);
  const connection = routers.toolConnection.match(/METHODS = \{ state: "([A-Z]+)", begin: "([A-Z]+)", finish: "([A-Z]+)", disconnect: "([A-Z]+)" \}/); assert.ok(connection);
  ['', '/begin', '/finish', '/disconnect'].forEach((part, i) => add(connection[i + 1], '/api/admin/handed-in/connection' + part));
  assert.match(server, /if \(path === TURN\) \{[\s\S]{0,260}req\.method !== "GET"/);
  add('GET', capture(routers.handedIn, /TURN = "([^"]+)"/, 'handed-in tools in Inicio'));
  assert.match(server, /const invented = inventedRoute\(path\);[\s\S]{0,360}req\.method !== "GET"/);
  const draft = capture(routers.preview, /const API = "([^"]+)"/, 'private draft');
  const draftRoute = server.split('if (drafts && path.startsWith("' + draft + '/")) {')[1];
  assert.match(server.split('if (drafts && path === "' + draft + '") {')[1], /^\s*if \(req\.method !== "GET"\)/);
  assert.match(draftRoute, /^\s*if \(req\.method === "DELETE"\)[\s\S]{1,460}drafts\.erase\(session, id, revision\)[\s\S]{1,200}req\.method !== "GET"/);
  add('GET', draft);
  add('DELETE', draft + '/{id}/{revision}');
  add('POST', capture(routers.drafts, /path === "([^"]+)"/, 'private pages for an agent'));
  add('GET', draft + '/{id}');
  add('GET', draft + '/{id}/{version}/{person}/{capability}');
  add('GET', capture(routers.invented, /BASE = "([^"]+)"/, 'invented reads of a trial') + '/{digest}/{person}/{capability}');
  // What is known of a client: the methods of its three addresses, and the read for an agent.
  assert.match(server, /if \(cardRoute\(path\) \|\| photoRoute\(path\)\) \{/);
  const { clientCard, photos } = routers, card = clientCard.match(/contact \? \[([^\]]+)\] : logo \? \[([^\]]+)\] : \[([^\]]+)\]/); assert.ok(card);
  const cardParts = new RegExp(capture(clientCard, /const ROUTE = \/(.*)\/;/, 'card routes'));
  for (const [rest, methods] of [['/contacts/{id}', card[1]], ['/logo/{id}.png', card[2]], ['/card', card[3]], ['/sharing', card[3]]]) {
    assert.ok(cardParts.test('/api/bff/v1/clients/{client}' + rest));
    for (const m of methods.matchAll(/"([A-Z]+)"/g)) add(m[1], '/api/bff/v1/clients/{client}' + rest);
  }
  const onePhoto = '/api/bff/v1/people/{person}/photo/{id}.png';
  assert.ok(new RegExp(capture(photos, /ONE = \/(.*)\/;/, 'a photo')).test(onePhoto));
  add(capture(photos, /if \(path !== MINE\) \{\s+if \(method !== "([A-Z]+)"\)/, 'method of a photo'), onePhoto);
  for (const m of capture(photos, /if \(!\[([^\]]+)\]\.includes\(method\)\)/, 'methods of my photo').matchAll(/"([A-Z]+)"/g)) add(m[1], capture(photos, /const MINE = "([^"]+)"/, 'my photo'));
  assert.match(server, /if \(contextRoute\(path\) \|\| requestsRoute\(path\) \|\| proposedTextsRoute\(path\) \|\| unsentRoute\(path\) \|\| leftRoute\(path\)\) \{/);
  const known = routers.context.match(/text === undefined \? \[([^\]]+)\] : confirming \? \[([^\]]+)\] : \[([^\]]+)\]/); assert.ok(known);
  ['', '/{id}/confirm', '/{id}'].forEach((rest, i) => { for (const m of known[i + 1].matchAll(/"([A-Z]+)"/g)) add(m[1], '/api/bff/v1/clients/{client}/context' + rest); });
  for (const name of ['CHANGES', 'UNCONFIRMED']) add(capture(routers.context, /if \(path === CHANGES \|\| path === UNCONFIRMED\) return method !== "([A-Z]+)"/, 'method of ' + name), capture(routers.context, new RegExp(`${name} = "([^"]+)"`), name));
  add(capture(routers.context, /req\.method !== "([A-Z]+)"/, 'method of the read for an agent'), capture(routers.context, /const READ = "([^"]+)"/, 'read for an agent'));
  // What the agents have read, one's own and everybody's: two addresses that are only read.
  assert.match(server, /if \(agentReadsRoute\(path\)\) \{/);
  for (const name of ['OWN', 'EVERYBODY']) add(capture(routers.agentReads, /if \(method !== "([A-Z]+)"\) fail\(405/, 'method of the reads'), capture(routers.agentReads, new RegExp(`${name} = "([^"]+)"`), name));
  // One request: the areas and the lists are read, and the rest is of one of them.
  const does = routers.requests.match(/const DOES = \{ draft: \{([^}]+)\}, messages: \{([^}]+)\}, seen: \{([^}]+)\}, opened: \{([^}]+)\}, approve: \{([^}]+)\}, request: \{([^}]+)\}, list: \{([^}]+)\} \};/); assert.ok(does);
  ['requests/{id}/draft', 'requests/{id}/messages/{message}', 'requests/{id}/seen', 'requests/{id}/opened', 'requests/{id}/approve', 'requests/{id}', 'requests'].forEach((route, i) => { for (const m of does[i + 1].matchAll(/([A-Z]+):/g)) add(m[1], '/api/bff/v1/' + route); });
  for (const what of ['request-areas', 'colleagues']) add('GET', '/api/bff/v1/clients/{client}/' + what);
  // Written in Inicio and not sent.
  for (const m of capture(routers.unsent, /if \(!\[([^\]]+)\]\.includes\(method\)\) fail\(405/, 'methods of what was not sent').matchAll(/"([A-Z]+)"/g)) add(m[1], capture(routers.unsent, /const OWN = "([^"]+)"/, 'what was not sent'));
  // The same, for an agent: one address for each action, all of them with the method of the read of the context.
  const actions = routers.requestsAgent.match(/const ACTIONS = \{\n([\s\S]+?)\n\};/); assert.ok(actions);
  for (const [, name] of actions[1].matchAll(/^ {2}([a-z]+): \[/gm)) add('POST', '/internal/requests/v1/' + name);
  // What an agent proposed to be known of a client: what waits is read, and each one is kept or thrown away.
  const [, reads, keeps, throws] = routers.proposedTexts.match(/given === undefined \? "([A-Z]+)" : keeps \? "([A-Z]+)" : "([A-Z]+)"/);
  add(reads, capture(routers.proposedTexts, /ALL = "([^"]+)"/, 'the clients with something proposed'));
  add(reads, '/api/bff/v1/clients/{client}/proposed-texts'); add(keeps, '/api/bff/v1/clients/{client}/proposed-texts/{id}/keep'); add(throws, '/api/bff/v1/clients/{client}/proposed-texts/{id}');
  const leaves = routers.proposedTexts.match(/const ACTIONS = \{\n([\s\S]+?)\n\};/); assert.ok(leaves);
  for (const [, name] of leaves[1].matchAll(/^ {2}([a-z]+): \[/gm)) add('POST', '/internal/proposed-texts/v1/' + name);
  const capabilitiesService = literal(server, 'match');
  assert.ok(capabilitiesService.test('/internal/capacidades/v1/personas/00000000-0000-4000-8000-000000000001'));
  const serviceStart = code.indexOf('async function capabilitiesService('), serviceEnd = code.indexOf('\n  }', serviceStart);
  add(capture(code.slice(serviceStart, serviceEnd), /req\.method !== "([A-Z]+)"/, 'method of the service capabilities'), '/internal/capacidades/v1/personas/{persona}');
  for (const match of code.matchAll(/\bpath\s*===\s*(["'])(\/api\/admin\/[^"']+)\1/g)) {
    const start = match.index, lineEnd = code.indexOf('\n', start);
    const line = code.slice(start, lineEnd), blockEnd = code.indexOf('\n        }', start);
    const block = /\)\s*\{\s*$/.test(line) && blockEnd > start ? code.slice(start, blockEnd) : line;
    const methods = new Set([...block.matchAll(/req\.method\s*[!=]==?\s*(["'])([A-Z]+)\1/g)].map(m => m[2]));
    for (const group of block.matchAll(/\[([^\]]+)\]\.includes\(req\.method\)/g))
      for (const m of group[1].matchAll(/["']([A-Z]+)["']/g)) methods.add(m[1]);
    assert.ok(methods.size, `unknown method for ${match[2]}`);
    for (const method of methods) add(method, match[2]);
  }
  const profilePath = '/api/profile';
  const profileStart = code.indexOf(`if (path === "${profilePath}") {`);
  const profileEnd = code.indexOf('\n        }', profileStart);
  assert.ok(profileStart >= 0 && code.slice(profileStart, profileEnd).includes('"PATCH"'));
  assert.match(routers.profile, /\["GET", "PUT", "PATCH", "DELETE"\]\.includes\(method\)/);
  add('PATCH', profilePath);
  const bindingPath = '/api/whatsapp-binding';
  const bindingStart = code.indexOf(`if (path === "${bindingPath}") {`), bindingEnd = code.indexOf('\n        }', bindingStart);
  const bindingBlock = code.slice(bindingStart, bindingEnd);
  assert.ok(bindingStart >= 0 && bindingEnd > bindingStart);
  for (const method of ['GET', 'POST']) {
    assert.ok(bindingBlock.includes(`req.method ${method === 'GET' ? '===' : '!=='} '${method}'`));
    add(method, bindingPath);
  }
  const capabilities = capture(code, /if \(path === "(\/api\/capacidades\/v1)"\) \{/, 'route of the capabilities');
  const capStart = code.indexOf(`if (path === "${capabilities}") {`), capEnd = code.indexOf('\n        }', capStart);
  add(capture(code.slice(capStart, capEnd), /req\.method !== "([A-Z]+)"/, 'method of the capabilities'), capabilities);
  const searchPath = capture(code, /if \(path === "(\/api\/bff\/v1\/buscar)"\) \{/, 'search route');
  const searchStart = code.indexOf(`if (path === "${searchPath}") {`), searchEnd = code.indexOf('\n        }', searchStart);
  add(capture(code.slice(searchStart, searchEnd), /req\.method !== "([A-Z]+)"/, 'search method'), searchPath);
  const bffClients = capture(code, /if \(path === "(\/api\/bff\/v1\/clientes)"\) \{/, 'route of the clients');
  const bffStart = code.indexOf(`if (path === "${bffClients}") {`), bffEnd = code.indexOf('\n        }', bffStart);
  add(capture(code.slice(bffStart, bffEnd), /req\.method !== "([A-Z]+)"/, 'method of the clients'), bffClients);
  // Self-reads.
  for (const own of ['my-tools', 'my-name', 'my-team', 'my-permissions', 'profile-permissions', 'my-clients', 'my-contacts', 'archived-clients', 'my-pieces', 'my-arrival', 'administrators', 'people']) {
    const ownPath = capture(code, new RegExp(`if \\(path === "(\\/api\\/bff\\/v1\\/${own})"\\) \\{`), own);
    const ownStart = code.indexOf(`if (path === "${ownPath}") {`), ownEnd = code.indexOf('\n        }', ownStart);
    add(capture(code.slice(ownStart, ownEnd), /req\.method !== "([A-Z]+)"/, `${own} method`), ownPath);
  }
  const csp = capture(code, /if \(path === "(\/api\/bff\/v1\/csp-informes)"\) \{/, 'route of the CSP reports');
  const cspStart = code.indexOf(`if (path === "${csp}") {`), cspEnd = code.indexOf('\n      }', cspStart);
  add(capture(code.slice(cspStart, cspEnd), /req\.method !== "([A-Z]+)"/, 'method of the CSP reports'), csp);
  const toolsBase = capture(server, /if \(path === "(\/api\/herramientas\/v1)"\) \{/, 'menu of the tools');
  const menuStart = server.indexOf(`if (path === "${toolsBase}") {`);
  const menuEnd = server.indexOf('\n        }', menuStart);
  add(capture(server.slice(menuStart, menuEnd), /req\.method !== "([A-Z]+)"/, 'method of the menu'), toolsBase);
  assert.ok(literal(server, 'editTool').test(`${toolsBase}/ejemplo/edicion`));
  const editStart = server.indexOf('if (editTool !== undefined) {');
  add(capture(server.slice(editStart, server.indexOf('\n        }', editStart)), /req\.method !== "([A-Z]+)"/, 'method of the kit download'), `${toolsBase}/{nombre}/edicion`);
  const toolRegex = literal(server, 'requestedTool');
  assert.ok(toolRegex.test(`${toolsBase}/ejemplo`));
  const accessStart = server.indexOf('if (requestedTool !== undefined) {');
  const accessEnd = server.indexOf('\n        }', accessStart);
  add(capture(server.slice(accessStart, accessEnd), /req\.method !== "([A-Z]+)"/, 'method of the tool'), `${toolsBase}/{nombre}`);
  const registry = literal(server, 'registryPath');
  const registryBase = capture(registry.source, /^\^((?:\\\/|[a-z-])+)/, 'base of the register').replaceAll('\\/', '/');
  const allowed = server.match(/!clientId\s*\?\s*\[([^\]]+)\]\s*:\s*links\s*\?\s*\[([^\]]+)\]\s*:\s*\[([^\]]+)\]/); assert.ok(allowed);
  const link = capture(registry.source, /\\\/([a-z-]+)\)/, 'links');
  [registryBase, `${registryBase}/{id}/${link}`, `${registryBase}/{id}`].forEach((path, i) => {
    assert.ok(registry.test(path.replace('{id}', 'cl_01234567890123456789012345')));
    for (const m of allowed[i + 1].matchAll(/"([A-Z]+)"/g)) add(m[1], path);
  });
  const adopted = literal(server, 'adoptedResendPath');
  const adoptedBase = capture(adopted.source, /^\^((?:\\\/|[a-z-])+)/, 'adopted enrollment base').replaceAll('\\/', '/');
  const adoptedGuard = server.match(/!personId\s*&&\s*req\.method\s*!==\s*"([A-Z]+)".*?personId\s*&&\s*req\.method\s*!==\s*"([A-Z]+)"/); assert.ok(adoptedGuard);
  const adoptedAction = capture(adopted.source, /\\\/([a-z-]+)\)\?/, 'adopted resend action');
  const adoptedPath = `${adoptedBase}/{id}/${adoptedAction}`;
  assert.ok(adopted.test(adoptedBase)); assert.ok(adopted.test(adoptedPath.replace('{id}', '01234567-0123-0123-0123-0123456789ab')));
  add(adoptedGuard[1], adoptedBase); add(adoptedGuard[2], adoptedPath);
  const inv = literal(server, 'invitationPath');
  const invBase = capture(inv.source, /^\^((?:\\\/|[a-z-])+)/, 'base of the invitations').replaceAll('\\/', '/');
  const guard = server.match(/!invitationId\s*&&\s*!\[([^\]]+)\]\.includes\(req\.method\).*?invitationId\s*&&\s*req\.method\s*!==\s*"([A-Z]+)"/); assert.ok(guard);
  for (const m of guard[1].matchAll(/"([A-Z]+)"/g)) add(m[1], invBase);
  for (const action of capture(inv.source, /\(([^()]*\|[^()]*)\)/, 'actions').split('|')) {
    const path = `${invBase}/{id}/${action}`;
    assert.ok(inv.test(path.replace('{id}', '01234567-0123-0123-0123-0123456789ab'))); add(guard[2], path);
  }
  const regBody = server.slice(server.indexOf('async function internalRegistry('), server.indexOf('async function staticFile('));
  add(capture(regBody, /req\.method !== "([A-Z]+)"/, 'verb of the register'), capture(server, /req\.url\?\.split\("\?"\)\[0\] === "(\/internal\/client-registry[^" ]+)"/, 'route of the register'));
  const prefix = s => capture(s, /const PREFIX = ["']([^"']+)["']/, 'prefix');
  const get = s => capture(s, /req\.method !== ["']([A-Z]+)["']/, 'verb');
  const pp = prefix(permisos), personRegex = capture(permisos, /PERSON = (\/.*?\/);/, 'regex PERSON');
  const person = new Function(`return ${personRegex}`)();
  const personPath = `${pp}${capture(person.source, /\\\/v1\\\/([a-z-]+)\\\//, 'PERSON')}/{user_id}`;
  assert.ok(person.test(personPath.replace('{user_id}', '01234567-0123-0123-0123-0123456789ab'))); add(get(permisos), personPath);
  assert.match(permisos, /const agentId = .*agentes/);
  assert.match(permisos, /agentId && req.method === "PUT"/);
  add('GET', pp + 'agentes/{agent_id}'); add('PUT', pp + 'agentes/{agent_id}');
  for (const m of permisos.matchAll(/path\s*(?:===|!==)\s*PREFIX\s*\+\s*"([a-z-]+)"/g)) add(get(permisos), pp + m[1]);
  for (const m of directorio.matchAll(/(?:PATH|NAMES_PATH) = PREFIX \+ "([a-z-]+)"/g)) add(get(directorio), prefix(directorio) + m[1]);
  add(get(identity), `${prefix(identity)}{uuid}`);
  const names = Object.fromEntries([...jev.matchAll(/(SETTINGS_PATH|STATE_PATH) = PREFIX \+ "([a-z-]+)"/g)].map(m => [m[1], m[2]]));
  const methods = jev.match(/path === SETTINGS_PATH \? "([A-Z]+)" : path === STATE_PATH \? "([A-Z]+)"/); assert.ok(methods);
  add(methods[1], prefix(jev) + names.SETTINGS_PATH); add(methods[2], prefix(jev) + names.STATE_PATH);
  add(capture(eventsOutbox, /req\.method !== "([A-Z]+)"/, 'outbox method'),
      capture(eventsOutbox, /url\.pathname !== "([^"]+)"/, 'outbox path'));
  assert.ok(server.includes('problemRoute = path === PROBLEMS || path.startsWith(PROBLEMS + "/")'));
  const {problems} = routers;
  assert.ok(problems.includes('if (!route) return list(') && problems.includes('if (!route) return save('));
  assert.ok(problems.includes('method === "GET"') && problems.includes('method === "POST"'));
  add('GET', PROBLEMS);
  add('POST', PROBLEMS);
  add('GET', PROBLEMS + capture(problems, /if \(route === "([^"]+)"\) return home/, 'problems inbox'));
  const detail = new RegExp(capture(problems, /const \[, id, message\] = \/(.*)\/\.exec\(route\)/, 'problem detail'));
  for (const suffix of ['/{id}', '/{id}/pictures/{message}.png']) {
    assert.ok(detail.test(suffix));
    add('GET', PROBLEMS + suffix);
  }
  const writes = capture(problems, /const \[, id, action\] = .*\\\/\(([a-z|]+)\)\$\/\.exec\(route\)/, 'problem writes');
  for (const action of writes.split('|')) add('POST', PROBLEMS + '/{id}/' + action);
  return found;
}
const readRouters = async () => Object.fromEntries(await Promise.all([
  ['drafts', 'src/private-pages.mjs'], ['preview', 'src/private-preview.mjs'],
  ['server', 'src/server.mjs'], ['problems', 'src/problems.mjs'], ['profile', 'src/profile.mjs'], ['permisos', 'src/permissions.mjs'], ['agents', 'src/agents.mjs'], ['appReads', 'src/app-reads.mjs'], ['changes', 'src/proposals.mjs'], ['handedIn', 'src/handed-in.mjs'], ['toolConnection', 'src/tool-connection.mjs'], ['invented', 'src/invented.mjs'], ['context', 'src/context.mjs'], ['clientCard', 'src/client-card.mjs'], ['myClients', 'src/my-clients.mjs'], ['photos', 'src/photos.mjs'], ['agentReads', 'src/agent-reads.mjs'], ['requests', 'src/requests.mjs'], ['unsent', 'src/unsent.mjs'], ['requestsAgent', 'src/requests-agent.mjs'], ['proposedTexts', 'src/proposed-texts.mjs'], ['leftWaiting', 'src/left-waiting.mjs'], ['directorio', 'src/directory.mjs'],
  ['identity', 'src/identity/resolve-plane.mjs'], ['jev', 'src/jev.mjs'],
  ['identityRoutes', 'src/identity/routes.mjs'], ['eventos', 'src/events.mjs'], ['eventsOutbox', 'src/events-outbox.mjs'],
].map(async ([name, file]) => [name, await read(file)])));

test('an installed application cannot claim an API prefix from the BFF routers or their specification', async () => {
  const { availableName } = await import('../devkit/modules/application.mjs');
  const spec = JSON.parse(await read('openapi/bff.v1.json'));
  // Include routes outside OpenAPI and regex-based guards in the same inventory as bffRoutes.
  const routers = await readRouters();
  const sources = [...Object.keys(spec.paths), ...Object.values(routers)];
  const prefixes = new Set(sources.flatMap(source => [...source.replaceAll('\\/', '/').matchAll(/\/api\/([a-z][a-z0-9-]*)/g)].map(m => m[1])));
  for (const prefix of prefixes) assert.equal(availableName(prefix), false, '/api/' + prefix + ' must be reserved');
});

test('the OpenAPI of the BFF matches the routers it stands for', async () => {
  const [spec, routers] = await Promise.all([read('openapi/bff.v1.json').then(JSON.parse), readRouters()]);
  assert.deepEqual(bffRoutes(routers), operations(spec));
});

test('mutations of routes, methods and unknown routing are detected', async () => {
  // Read the unchanged routers first. A stale exception would otherwise make every mutation look detected.
  const original = await readRouters();
  const expected = [...bffRoutes(original)].sort().join('\n');
  const mutations = [
    ['a different invented viewer', r => r.preview = r.preview.replace('(vera|leo|mine)', '(vera|other)')],
    ['a card without its write', r => r.clientCard = r.clientCard.replace('["GET", "PUT"]', '["GET"]')],
    ['another address of the photos', r => r.photos = r.photos.replace('\\/people\\/', '\\/persons\\/')],
    ['consent route', r => r.agents = r.agents.replace('\\/reads\\/', '\\/other\\/')],
    ['action consent', r => r.agents = r.agents.replace('\\/proposals\\/', '\\/other\\/')],
    ['list of changes path', r => r.changes = r.changes.replace('/proposals/v1/prepare', '/proposals/v2/prepare')],
    ['list of changes method', r => r.changes = r.changes.replace('method === "POST"', 'method === "PUT"')],
    ['consent dispatch', r => r.server = r.server.replace('readConsent(path)', 'readConsent(url.href)')],
    ['new problem action', r => r.problems = r.problems.replaceAll('(messages|seen|delete)', '(messages|seen|delete|archive)')],
    ['undocumented identity route', r => r.identityRoutes += "\nconst EXTRA = '/internal/identity/v1/extra';"],
    ['new API path on the sign-in line', r => r.identityRoutes = r.identityRoutes.replace(
      'signInNext = safeNext(target.pathname);', "signInNext = safeNext(target.pathname); if (path === '/api/extra') return true;")],
    ['action flag guard', r => r.server = r.server.replace('acciones\\//.test(path) && !actionsEnabled', 'acciones\\//.test(path) && !otherFlag')],
    ['action broker route', r => r.server = r.server.replace('(vista-previa|confirmar)$/.exec(path)', '(vista-previa|confirmar|otra)$/.exec(path)')],
    ['regex of the register', r => r.server = r.server.replace('client-registry(?:', 'registro-renombrado(?:')],
    ['regex PERSON', r => r.permisos = r.permisos.replace('v1\\/personas\\/', 'v1\\/persona\\/')],
    ['verb of the register', r => r.server = r.server.replace('if (req.method !== "GET") return reply(405', 'if (req.method !== "POST") return reply(405')],
    ['administration route', r => r.server = r.server.replace('        const section = path.match(', '        if (path === "/api/admin/nueva") {\n          if (req.method !== "GET") throw new OAuthError(405);\n        }\n        const section = path.match(')],
    ['template with an administration base', r => r.server = r.server.replace('        const section = path.match(', "        const adminBase = '/api/admin';\n        if (path === `${adminBase}/nueva` && req.method === 'GET') return json(res, 200, {});\n        const section = path.match(")],
    ['inline administration route', r => r.server = r.server.replace('        const section = path.match(', "        if (path === '/api/admin/nueva' && req.method === 'GET') return json(res, 200, {});\n        const section = path.match(")],
    ['unknown administration prefix', r => r.server = r.server.replace('        const section = path.match(', "        if (path.startsWith('/api/admin/nueva/')) return json(res, 200, {});\n        const section = path.match(")],
    ['unknown administration regex', r => r.server = r.server.replace('        const section = path.match(', '        const nueva = path.match(/^\\/api\\/admin\\/nueva$/);\n        const section = path.match(')],
  ];
  for (const [name, mutate] of mutations) {
    const changed = {...original}; mutate(changed); assert.notDeepEqual(changed, original, `${name}: mutation not applied`);
    let matched = false;
    try { matched = [...bffRoutes(changed)].sort().join('\n') === expected; } catch { /*  guard not recognized  */ }
    assert.equal(matched, false, `${name}: not detected`);
  }
});

test('every operation keeps its identity and declares a real authorization', async () => {
  const spec = JSON.parse(await read('openapi/bff.v1.json'));
  const administrators = spec.paths['/api/bff/v1/administrators'].get;
  assert.deepEqual(administrators.security, [{ sesion: [] }]);
  assert.ok(administrators['x-oiksys-sin-capacidad']);
  assert.equal(administrators['x-oiksys-capacidad'], undefined);
  const ids = new Set();
  for (const [path, item] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(item)) {
    const cap = op['x-oiksys-capacidad'];
    assert.ok(!ids.has(op.operationId)); ids.add(op.operationId);
    if (!cap) { assert.ok(op['x-oiksys-sin-capacidad']?.length > 30, `${op.operationId}: a reason is missing`); continue; }
    assert.equal(op.operationId, cap.id);
    assert.equal(cap.dueno, 'bff'); assert.equal(cap.version, '1');
    const names = ['bff.my-name', 'bff.my-team'].includes(cap.id), own = names || ['bff.my-tools', 'bff.my-permissions', 'bff.my-clients', 'bff.my-pieces'].includes(cap.id);
    if (cap.id === 'bff.clientes' || own) assert.deepEqual(op.security, [{ sesion: [] }]);
    assert.deepEqual(cap.permisos, cap.id === 'bff.clientes' ? ['anuncios:leer'] : []); assert.ok(cap.documento && cap.contrato && op.responses);
    assert.equal(cap.acceso, cap.id === 'bff.clientes' ? 'persona' : own ? 'propio' : path.startsWith('/internal/') ? 'servicio' : 'administracion');
    if (own) {
      assert.deepEqual([cap.por_cliente, cap.datos_personales, cap.visibilidad, method], [false, names, 'equipo', 'get']);
      assert.equal(op.responses['200'].content['application/json'].schema.properties.schema_version.const, cap.contrato);
    }
    if (cap.acceso === 'servicio') assert.ok(cap.alcance_servicio);
    if (method !== 'get') assert.ok(cap.accion);
    // oiksys-capacidades-v1 §5: «estable» only with at least one real consumer.
    if (cap.estabilidad === 'estable') assert.ok(cap.consumidores.length, `${cap.id}: stable with no consumer`);
  }
  // The shell consumers are the frame: each one really reads its route, in code (not in a comment).
  const frame = await Promise.all(['clients-reads', 'profile-state', 'shell'].map(name => read(`public/_frame/v1/${name}.js`)));
  const shellRoutes = Object.entries(spec.paths).filter(([, item]) => Object.values(item)
    .some(op => op['x-oiksys-capacidad']?.consumidores.includes('shell'))).map(([path]) => path);
  assert.deepEqual(shellRoutes.sort(), ['/api/bff/v1/my-clients', '/api/bff/v1/my-permissions', '/api/bff/v1/my-tools']);
  for (const path of shellRoutes) assert.ok(calledIn(frame, path), `the frame does not read ${path}`);
  // Negative case: a comment alone is not a consumer.
  const clients = frame[0].replace('read("/api/bff/v1/my-clients")', 'read("/api/bff/v1/no-such-route")');
  assert.notEqual(clients, frame[0]);
  assert.equal(calledIn([clients], '/api/bff/v1/my-clients'), false);
});

// A route is called when it appears as a string literal in code, with comments removed.
function calledIn(sources, path) {
  const quoted = new RegExp(`["'\`]${path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}["'\`?]`);
  return sources.some(source => quoted.test(source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:"'`\\])\/\/.*$/gm, '$1')));
}

// Views operations as «METHOD /route» («/» is the root), from the dispatch in src/server.mjs.
function viewsDispatched(server) {
  const expression = server.match(/const methods = (route === "" \|\| route === "\/" [\s\S]*?: \[\]);/)?.[1];
  assert.ok(expression, 'the dispatch of Views was not found');
  const ops = [];
  let rest = expression.replace(/\s+/g, ' ');
  const take = (re, on) => { const m = rest.match(re); assert.ok(m, `dispatch of Views not recognized: ${rest}`); on(m); rest = rest.slice(m[0].length); };
  const methods = list => JSON.parse(list);
  take(/^route === "" \|\| route === "\/" \? (\[[^\]]*\]) : /, m => methods(m[1]).forEach(x => ops.push(`${x} /`)));
  while (/^route === "/.test(rest)) take(/^route === "(\/[a-z]+)" \? (\[[^\]]*\]) : /, m => methods(m[2]).forEach(x => ops.push(`${x} ${m[1]}`)));
  take(/^match \? \(match\[2\] \? (\[[^\]]*\]) : (\[[^\]]*\])\) : \[\]$/, m => {
    methods(m[1]).forEach(x => ops.push(`${x} /{id}/copy`)); methods(m[2]).forEach(x => ops.push(`${x} /{id}`));
  });
  return ops.sort();
}

// Views operations listed in the «Views API» table of capability-authorization.md.
function viewsDocumented(doc) {
  const start = doc.indexOf('## Views API');
  assert.ok(start >= 0, '«Views API» is missing');
  const section = doc.slice(start, doc.indexOf('\n## ', start + 1) === -1 ? undefined : doc.indexOf('\n## ', start + 1));
  return [...section.matchAll(/`(GET|PUT|POST|DELETE) (\/[^`]*)`/g)]
    .map(([, method, route]) => `${method} ${route === '/api/views/v1' ? '/' : route}`).sort();
}

test('the routes of Views are in the authorization table', async () => {
  const doc = await read('docs/capability-authorization.md');
  const server = await read('src/server.mjs');
  const dispatched = viewsDispatched(server);
  assert.equal(dispatched.length, 9);
  assert.deepEqual(viewsDocumented(doc), dispatched);
  // Negative cases: removing one operation fails, also when another method shares its path.
  for (const op of dispatched) {
    const cell = op === 'GET /' ? 'GET /api/views/v1' : op;
    const pruned = doc.replace(new RegExp('`' + cell.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&') + '`(, )?'), '');
    assert.notEqual(pruned, doc, `${op}: not in the table`);
    assert.notDeepEqual(viewsDocumented(pruned), dispatched, `${op}: removing it is not detected`);
  }
  assert.notDeepEqual(viewsDispatched(server.replace('route === "/active" ? ["GET", "PUT"]', 'route === "/active" ? ["GET", "PUT", "DELETE"]')), dispatched);
});

// The operations with a row under «Operations of the catalogue» of docs/capability-authorization.md.
function documentedOperations(doc) {
  const start = doc.indexOf('\n## Operations of the catalogue\n');
  assert.ok(start >= 0, 'the section «Operations of the catalogue» is missing');
  const section = doc.slice(start, doc.indexOf('\n## ', start + 4));
  return section.split('\n').filter(line => line.startsWith('| `'))
    .flatMap(line => [...line.split(' | ')[0].matchAll(/`([A-Z]+ \/[^`]*)`/g)].map(([, operation]) => operation)).sort();
}

test('every operation of the catalogue has exactly one row that says which check protects it', async () => {
  const doc = await read('docs/capability-authorization.md');
  const expected = [...operations(JSON.parse(await read('openapi/bff.v1.json')))].sort();
  assert.deepEqual(documentedOperations(doc), expected);
  assert.notDeepEqual(documentedOperations(doc.replace('`PUT /api/admin/mfa`', '')), expected, 'removing one is noticed');
});

test('OpenAPI shows the example catalogue without restricting installations to it', async () => {
  const { APPS } = await import('../src/permissions.mjs');
  const spec = JSON.parse(await read('openapi/bff.v1.json'));
  const ids = APPS.filter(app => app.id !== 'agente').map(app => app.id), perClient = APPS.filter(app => app.por_cliente).map(app => app.id);
  const param = (path, name) => spec.paths[path].get.parameters.find(p => p.name === name).schema.examples;
  const appSchema = doc => doc.paths['/api/bff/v1/my-permissions'].get.responses['200'].content['application/json']
    .schema.properties.apps.items;
  assert.deepEqual(appSchema(spec).properties.id.examples, ids);
  assert.deepEqual(appSchema(JSON.parse(await read('devkit/catalogue/capabilities.openapi.json'))), appSchema(spec));
  assert.deepEqual(appSchema(JSON.parse(await read('deploy/example/capabilities.json')).catalogo), appSchema(spec));
  assert.deepEqual(param('/internal/permisos/v1/comprobar', 'app'), APPS.map(a => a.id));
  // «clientes» only answers for per-client apps (src/permissions.mjs).
  assert.deepEqual(param('/internal/permisos/v1/clientes', 'app'), perClient);
});


test('the contracts include the errors and the bodies of the existing writes', async () => {
  const spec = JSON.parse(await read('openapi/bff.v1.json'));
  const excluded = new Set(['profile.permissions', 'bff.people', 'company.read', 'company.save', 'company.restore', 'context.read', 'context.changes', 'context.unconfirmed', 'handed-in.turn', 'handed-in.invented', 'agent.mailGone', 'context.write', 'context.confirm', 'context.delete', 'context.readForAgent', 'request.areas', 'request.list', 'request.read', 'request.ask', 'request.draft', 'request.discard', 'request.approve', 'request.say', 'request.unsay', 'request.seen', 'request.opened', 'request.delete', 'requestAgent.areas', 'requestAgent.ask', 'requestAgent.list', 'requestAgent.read', 'requestAgent.draft', 'requestAgent.message', 'requestAgent.waiting', 'agent.allowRead', 'agent.stopRead', 'agent.allowProposal', 'agent.stopProposal', 'agent.myProposals', 'agent.decideProposal', 'agent.prepareFinish', 'agent.prepareHandover', 'agent.myLists', 'agent.decideList', 'agent.prepareList', 'agent.listReads', 'agent.readApp', 'agent.search', 'agent.guides', 'agent.home', 'agent.listOwn', 'agent.ownReads', 'agent.allReads', 'agent.endOwn', 'agent.listAll', 'agent.endAny', 'personalToken.read', 'personalToken.listOwn', 'personalToken.create', 'personalToken.revokeOwn', 'personalToken.listAll', 'personalToken.revokeAny', 'agent-subject.read', 'agent-subject.write', 'bff.administrators', 'membership.list', 'membership.update', 'identidades.administrar', 'mfa.persona_editar', 'roles.persona_editar', 'invitaciones.crear', 'invitaciones.resend', 'invitaciones.cancel', 'invitaciones.retry', 'capacidades.disponibles', 'herramientas.menu', 'herramientas.acceso', 'csp.recibir', 'csp.consultar', 'readBffEventOutbox', 'search.find', 'adoptedEnrollments.list', 'adoptedEnrollments.resend', 'whatsapp.admin_list', 'whatsapp.admin_update', 'whatsapp.self_read', 'whatsapp.self_update', 'profile.patch_proposal']);
  const requiredBodies = {
    'problems.create': ['request_id', 'kind', 'title'], 'problems.reply': ['request_id', 'revision'],
    'problems.seen': ['last'], 'problems.delete': ['revision'],
    'permisos.administracion_editar': ['version', 'changes'],
    'acceso.administracion_editar': ['version', 'changes'],
    'configuracion.administracion_editar': ['version', 'values'],
    'clientes.crear': ['name'], 'clientes.editar': ['version'],
    'jev.estado': ['schema_version', 'generado_en', 'pasada', 'ajustes', 'presupuestos', 'experimentos', 'resultado'],
  };
  for (const id of ['agent.privatePages', 'privatePage.version', 'privatePage.invented', 'privatePage.list', 'privatePage.erase']) excluded.add(id);
  excluded.add('context.colleagues');
  excluded.add('handed-in.edit');
  excluded.add('unsent.list'); excluded.add('unsent.keep');
  excluded.add('agent.activity');
  excluded.add('agent.downloadClaude');
  excluded.add('agent.proposalCard'); excluded.add('agent.withdrawList');
  excluded.add('workNotices.read'); excluded.add('workNotices.choose');
  excluded.add('departures.list'); excluded.add('departures.update');
  for (const operation of ['clientCard.directory', 'clientRegistry.archived', 'clientCard.read', 'clientCard.write', 'clientCard.sharing', 'clientCard.share', 'clientCard.writeContact', 'clientCard.removeContact', 'clientCard.logo', 'photos.mine', 'photos.put', 'photos.remove', 'photos.picture']) excluded.add(operation);
  for (const operation of ['proposedText.list', 'proposedText.read', 'proposedText.keep', 'proposedText.discard', 'proposedTextAgent.look', 'proposedTextAgent.propose', 'leftWaiting.list', 'leftWaiting.done', 'agent.leave']) excluded.add(operation);
  for (const operation of ['list', 'home', 'read', 'picture', 'create', 'reply', 'seen', 'delete']) excluded.add('problems.' + operation);
  for (const operation of ['connection', 'connect', 'connected', 'disconnect']) excluded.add('handed-in.' + operation);
  excluded.add('bff.my-arrival');
  function resolve(schema) {
    return schema.$ref ? schema.$ref.slice(2).split('/').reduce((value, key) => value[key], spec) : schema;
  }
  for (const [path, item] of Object.entries(spec.paths)) for (const [method, op] of Object.entries(item)) {
    assert.equal(Boolean(op['x-oiksys-sin-capacidad']), excluded.has(op.operationId));
    const requiredErrors = op.operationId === 'readBffEventOutbox' ? ['400', '401', '404', '405', '410', '503'] : op.operationId === 'csp.recibir' ? ['400', '405', '413', '415', '429', '503'] : ['401', '403', '405', '503'];
    if (path.startsWith('/internal/')) requiredErrors.push('400', '404');
    if (path.startsWith(PROBLEMS)) {
      requiredErrors.push('422');
      if (op.requestBody) requiredErrors.push('413');
      if (path.includes('{id}')) requiredErrors.push('404');
      if (['problems.create', 'problems.reply'].includes(op.operationId)) {
        assert.ok(op.responses['201']);
        requiredErrors.push('409', '429');
      }
    } else if (op.requestBody && !path.startsWith('/internal/')) requiredErrors.push('400', '413', '415');
    if (['clientes.crear', 'clientes.editar', 'permisos.administracion_editar', 'acceso.administracion_editar', 'configuracion.administracion_editar', 'invitaciones.crear', 'invitaciones.resend', 'invitaciones.cancel', 'invitaciones.retry'].includes(op.operationId)) requiredErrors.push('409');
    for (const status of requiredErrors) assert.ok(op.responses[status], `${op.operationId}: missing ${status}`);
    if (op.operationId === 'agent-subject.write') { assert.ok(op.responses['204']); continue; }
    const ok = op.responses[['clientes.crear', 'personalToken.create'].includes(op.operationId) ? '201' : (op.operationId.startsWith('invitaciones.') || op.operationId === 'adoptedEnrollments.resend') && method === 'post' ? '202' : '200'];
    for (const parameter of path.matchAll(/\{([^}]+)\}/g))
      assert.ok(op.parameters?.some(p => p.name === parameter[1] && p.in === 'path' && p.required), `${op.operationId}: path parameter`);
    if (path.endsWith('.png')) { assert.ok(ok.content['image/png'].schema); continue; }
    if (path.endsWith('.mcpb')) { assert.equal(ok.content['application/octet-stream'].schema.format, 'binary'); continue; }
    if (op.operationId === 'personalToken.read') { assert.ok(ok.content['application/json'].schema); continue; }
    const response = resolve(ok.content['application/json'].schema);
    assert.ok(response.type === 'object' && Object.keys(response.properties).length, `${op.operationId}: a response with no fields`);
    if (op.operationId in requiredBodies) {
      const body = resolve(op.requestBody.content['application/json'].schema);
      assert.deepEqual(body.required, requiredBodies[op.operationId], `${op.operationId}: body`);
      for (const field of requiredBodies[op.operationId]) assert.ok(body.properties[field], `${op.operationId}: missing ${field}`);
    }
  }
});

test('the new responses identify their schema and the pending routes explain their limit', async () => {
  const spec = JSON.parse(await read('openapi/bff.v1.json'));
  const ids = new Set(['identidades.listar', 'mfa.personas', 'roles.personas', 'invitaciones.listar',
    'clientes.crear', 'clientes.editar', 'jev.estado']);
  const matched = new Set();
  for (const item of Object.values(spec.paths)) for (const op of Object.values(item)) {
    if (!ids.has(op.operationId)) continue;
    matched.add(op.operationId);
    const response = op.responses[op.operationId === 'clientes.crear' ? '201' : '200'];
    const ref = response.content['application/json'].schema.$ref;
    const schema = ref.slice(2).split('/').reduce((value, key) => value[key], spec);
    assert.ok(schema.required.includes('schema_version'));
    assert.equal(schema.properties.schema_version.const, op['x-oiksys-capacidad'].contrato);
  }
  assert.deepEqual(matched, ids);
  const withoutCapability = Object.values(spec.paths).flatMap(item => Object.values(item)).filter(op => op['x-oiksys-sin-capacidad']);
  for (const op of withoutCapability.filter(op => /^(identidades\.administrar|mfa\.persona_editar|roles\.persona_editar|invitaciones\.(crear|resend|cancel|retry))$/.test(op.operationId)))
    assert.match(op['x-oiksys-sin-capacidad'], /IAM/);
  assert.equal(spec.paths['/internal/jev/v1/estado'].put['x-oiksys-capacidad'].alcance_servicio, 'jev:productor');
  assert.match(spec.paths['/api/capacidades/v1'].get['x-oiksys-sin-capacidad'], /product decision/);
  assert.match(spec.paths['/api/herramientas/v1'].get['x-oiksys-sin-capacidad'], /bff\.my-tools/);
  assert.match(spec.paths['/api/herramientas/v1/{nombre}'].get['x-oiksys-sin-capacidad'], /access control/);
});

test('the proxy of an installed company lets through every address that an agent uses, and nothing else beside them', async () => {
  const { paths } = JSON.parse(await read('openapi/bff.v1.json'));
  const asked = Object.keys(paths).filter(path => path.startsWith('/internal/') && paths[path].post);
  const [, open] = /@agent \{\s+method POST\s+path (.+)/.exec(await read('deploy/server/Caddyfile'));
  assert.deepEqual(open.trim().split(/\s+/).sort(), asked.sort());
});
