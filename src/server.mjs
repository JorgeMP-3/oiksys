import { programs, personalPrograms, teamLinks, handleDepartures, leavingQuery } from "./departures.mjs";
import { personCache } from "./person-cache.mjs";
import { homeTiming, homeTimingRoute } from "./home-timing.mjs";
import { AsyncLocalStorage } from "node:async_hooks";
import { conditionalEtag } from "./conditional-etag.mjs";
import { WhatsAppBindings } from './whatsapp-bindings.mjs';
import { createWhatsAppDelegationService } from './whatsapp-delegation-service.mjs';
import { visibleClients, searchAdapters, search, SEARCH_SOURCES } from "./search.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";
import { createOutboxService } from "./events-outbox.mjs";
import { probePerson } from './identity/probe.mjs';
import { cspCollector } from "./csp-reports.mjs";
import { previewGone } from "./retired-previews.mjs";
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { join, extname, posix, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { SessionStore, equalSecret, randomToken, safeNext } from "./session-store.mjs";
import { aroundModule, writeFrame } from "./frame-person.mjs";
import { personMenu, preferences } from "./person-menu.mjs";
import { FRAME_ROOT, frameRoute, usualLocation } from "./frame-entry.mjs";
import { RoleStore, UUID } from "./roles.mjs";
import { OURS, PORTAL, preparePrograms } from "./agent-programs.mjs";
import { SettingsStore } from "./admin-settings.mjs";
import { CompanyError, companyService, roleMenus } from "./company.mjs";
import { Invitations, InvitationError } from "./invitations.mjs";
import { AdoptedResends, AdoptedResendError } from "./adopted-resends.mjs";
import { MfaSync } from "./mfa-sync.mjs";
import { OAuthClient, OAuthError, ISSUER, PUBLIC_ORIGIN, CALLBACK, RESOURCE, SCOPE } from "./oauth-client.mjs";
import { readRequest as boxRequest } from '../public/herramientas/rele.js';
import { handleProfile } from "./profile.mjs";
import { loadConfig } from "./config.mjs";
import { Membership } from "./membership.mjs";
import { sectionParams } from "./sections.mjs";
import { CSP, REPORTING_ENDPOINTS, publicAssets, staticResponse } from "./serve.mjs";
import { createIdentityHandler, withdrawClients } from './identity/routes.mjs';
import { mailContacts } from './mail-reply.mjs';
import { CONFIGURED, publicRoles } from "./installation-roles.mjs";
import { IDENTITY_MODULES, CLIENT_MODULES, INSTALLED } from './modules.mjs';
import { connect, ready } from "./db.mjs";
import { OidcError } from "./auth-oidc/client.mjs";
import { startLogin, finishLogin, FLOW_TTL } from "./auth-oidc/flow.mjs";
import { IdentityMap, IdentityError } from "./auth-oidc/identity-map.mjs";
import { wanted as wantedPlaneLinks, diff as diffPlaneLinks, apply as applyPlaneLinks } from "./plane-oidc-link.mjs";
import { auditLog, auditQuery } from "./audit-log.mjs";
import { emergencyPerson, redeem } from "./auth-oidc/emergency.mjs";
import { ClientRegistry, RegistryError, registryService } from "./clients.mjs";
import { AccessStore, currentActor, currentPerson } from "./access.mjs";
import { ViewsStore, forgetPerson } from "./views.mjs";
import { PermissionsStore, authenticatedService, createPermissionsService } from "./permissions.mjs";
import { availableCapabilities, packagedCatalogue, readCatalogue } from "./capabilities.mjs";
import { myPermissions } from "./my-permissions.mjs";
import { myName, myTeam } from "./my-team.mjs";
import { myPieces } from "./my-pieces.mjs";
import { myArrival } from "./my-arrival.mjs";
import { myClients } from "./my-clients.mjs";
import { createPersonalTokens } from "./personal-tokens.mjs";
import { AgentActivity } from "./agent-activity.mjs";
import { AgentHome } from "./agent-home.mjs";
import { LeftWaiting, handleLeft, leftRoute } from "./left-waiting.mjs";
import { AgentSearch } from "./agent-search.mjs";
import { AgentGuides } from "./agent-guides.mjs";
import { AppReads, createAppReadService } from "./app-reads.mjs";
import { homePortal } from "./home-portal.mjs";
import { Agents, agentsRoute, CLAUDE, connectorClient, handleAgents, readConsent } from "./agents.mjs";
import { claudeBundle } from "./claude/bundle.mjs";
import { Proposals, createListService, createMailGoneService, handleList, listRoute } from "./proposals.mjs";
import { holdsAddress } from "./characters.mjs";
import { ContextError, ContextStore, contextRoute, createContextService, handleContext } from "./context.mjs";
import { CARD_BODY, ClientCards, cardRoute, handleCard } from "./client-card.mjs";
import { messageBlocks } from "./client-messages.mjs";
import { PHOTO_BODY, handlePhoto, photoRoute, photosOf } from "./photos.mjs";
import { RequestStore, handleRequests, requestsRoute } from "./requests.mjs";
import { Unsent, handleUnsent, unsentRoute } from "./unsent.mjs";
import { WorkNotices } from "./work-notices.mjs";
import { posterSource } from "./poster-notices.mjs";
import { telegramNotices } from "./telegram-notices.mjs";
import { AgentReads, agentReadsRoute, handleAgentReads } from "./agent-reads.mjs";
import { AgentRequests, createRequestsService } from "./requests-agent.mjs";
import { ProposedTexts, createProposedTextsService, handleProposedTexts, proposedTextsRoute } from "./proposed-texts.mjs";
import { problemError, problemStore } from "./problems.mjs";
import { API as PROBLEMS, LIMITS as PROBLEM_LIMITS } from "../public/_frame/v1/problems-model.js";
import { administrators } from "./administrators.mjs";
import { askedPeople, peopleOf } from "./people.mjs";
import { createPlaneIdentityService } from "./identity/resolve-plane.mjs";
import { ConsentBindings, createBindingResolver } from "./mcp-consent-binding.mjs";
import { consentHandoffAssertion } from "./mcp-consent-handoff.mjs";
import { createConsentBindingService } from "./mcp-consent-service.mjs";
import { createMcpPersonService } from "./identity/mcp-person.mjs";
import { createDirectoryService } from "./directory.mjs";
import { JevStore, createJevService } from "./jev.mjs";
import { EventsStore, createEventsService } from "./events.mjs";
import { PrivatePages, createDraftService, pruneDrafts } from "./private-pages.mjs";
import { preview } from "./private-preview.mjs";
import { PEOPLE, inventedAnswer, inventedBox, inventedPerson, inventedRoute, unanswered } from "./invented.mjs";
import HANDED from "../public/_frame/v1/es-handed-in.js";
import { HandedIn, TURN, accessOf, handedInRoute, handleHandedIn, trialAddress } from "./handed-in.mjs";
import { PAGE as CONNECTION_PAGE, ToolConnection, connectionReturn, connectionRoute, handleConnection, pageAt } from "./tool-connection.mjs";
import { FILE_CSP, NO_LOOKUPS, OPEN_FONT, PAPER, PublishedTools, readBoxCatalogue, boxConfig, withGuard, admissibleDocument, paperCsp, paperPage, toolCsp, toolPageCsp, toolPage, toolInFrame, trialNotice, mayUse } from "./tools.mjs";
import { INSTALLATION, SERVICES, TIME_ZONE, builtNoun } from "./installation.mjs";
import { TeamActions } from "./team-actions.mjs";

const COOKIE = "__Host-nexo", FLOW = "__Host-nexo-flow", MCP_FLOW = "__Host-mcp-connect", OIDC = "oidc";
const FACE = "__Host-nexo-face";
function cookie(name, value, age) { return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`; }
function cookies(req) {
  const values = new Map();
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("="), key = part.slice(0, at).trim(), value = part.slice(at + 1);
    if (at > 0) values.set(key, values.has(key) ? null : value);
  }
  return values;
}
// What reaches the log of an unexpected failure: where, and the error's name and code. Never its message, the
// request or a person (a message may carry a URL or a value).
export function reportUnexpected(where, error, log = console.error) {
  log(`BFF unexpected ${where}: ${String(error?.name ?? "Error").slice(0, 60)}${error?.code ? " " + String(error.code).slice(0, 60) : ""}`);
}
// Last resort of the process: an error nobody caught is logged and the BFF keeps serving the other requests.
// A rejected promise nobody awaited is logged and the process goes on. After an uncaught exception the process state
// is unknown: log the same line and exit non-zero, so Docker starts a clean one.
export function installLastResort(target = process, log = console.error, exit = code => process.exit(code)) {
  target.on("unhandledRejection", error => reportUnexpected("rejection", error, log));
  target.on("uncaughtException", error => { reportUnexpected("exception", error, log); exit(1); });
}
function json(res, status, body) { res.writeHead(status, { "content-type": "application/json; charset=utf-8" }).end(JSON.stringify(body)); }
async function requestBody(req, limit = 16384) {
  let size = 0; const chunks = [];
  for await (const chunk of req) { size += chunk.length; if (size > limit) throw new OAuthError(413, "body_too_large"); chunks.push(chunk); }
  if (!size) return null;
  if (!req.headers["content-type"]?.startsWith("application/json")) throw new OAuthError(415, "json_required");
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { throw new OAuthError(400, "invalid_json"); }
}
export function nativeIdentity(value, workspace) {
  if (value?.schema_version !== "nexo-me.v1" || !UUID.test(value.user?.id ?? "")
      || value.workspace?.slug !== workspace || ![5, 10, 15, 20].includes(value.workspace.role)) throw new OAuthError(503, "identity_unavailable");
  return { id: value.user.id, display_name: typeof value.user.display_name === "string" ? value.user.display_name : "",
    plane_role: value.workspace.role, is_guest: value.workspace.role === 5,
    projects: (Array.isArray(value.projects) ? value.projects : []).filter(p => UUID.test(p.id ?? "")).map(p => ({ id: p.id, name: String(p.name ?? ""), identifier: String(p.identifier ?? ""), role: p.role })) };
}
// Reads of Inicio: whoever sees Inicio sees them. The notices of a department, only if the role sees it.
const HOME = ["inbox", "notifications", "notices", "plan"];
// The refusals a person can solve by themselves keep their reason on the way out. Any other stays generic.
const NAMED_REASONS = Object.freeze({ mfa_required: 403, reauthentication_required: 403, token_limit: 409 });
const PLAN_SOURCE_AREA = {hoy:"hoy", "hoy-jev":"jev", paid:"ofertas", recepcion:"recepcion"};
// Jev is not asked for: Plane switched its source off in r1063 (ANALYSIS_NEXO_HOY_JEV_ENABLED=0), so asking only
// brought back «Jev no responde ahora». Jev's alerts reach Inicio from Anuncios.
export function planAreas(canSee) { return ["hoy", ...(canSee("paid") ? ["ofertas"] : []), "recepcion"]; }
function checkedPlan(value, workspace, areas) {
  if(value?.schema_version!=="nexo-plan.v1" || value.workspace_slug!==workspace
      || !["available","partial","unavailable"].includes(value.state)
      || !Array.isArray(value.items) || value.items.length>7 || !Array.isArray(value.areas)
      || value.areas.join(",")!==areas.join(",") || !value.sources || typeof value.sources!=="object"
      || Object.keys(value.sources).some(area=>!areas.includes(area))
      || value.items.some((item,index)=>item.rank!==index+1 || !areas.includes(PLAN_SOURCE_AREA[item.source?.section])))
    throw new OAuthError(503,"section_unavailable");
  return value;
}
const NOTICE_DEPARTMENT = { to_review: "studio", ready_to_publish: "paid", alerts: "paid", offer_alerts: "paid" };
export function noticesFor(value, canSee) {
  const out = { ...value };
  for (const [key, department] of Object.entries(NOTICE_DEPARTMENT)) if (!canSee(department)) delete out[key];
  return out;
}
// A single app: with no session only the sign-in is served, and what can be seen with no data (code, styles,
// images, fonts and the manifest). The pages lead to the sign-in remembering which was asked for; the rest, and always
// that of guias/ (videos and their index), answers 401. With a session, that of guias/ goes with a private cache so
// that no shared cache gives it to somebody who has not signed in.
const ENTRY_ASSET = /\.(?:css|js|svg|png|webp|woff2|ttf|webmanifest)$/, TEAM_DATA = /^\/guias\//;
const MODULE_FRAME = "/_frame/v1/module.html";
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".woff2": "font/woff2", ".ttf": "font/ttf", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp",
  ".mp4": "video/mp4", ".vtt": "text/vtt; charset=utf-8", ".webmanifest": "application/manifest+json" };
function requestHost(req) {
  const count = req.rawHeaders.filter((_,i) => i % 2 === 0 && req.rawHeaders[i].toLowerCase() === "host").length;
  const host = req.headers.host ?? "";
  if (count !== 1 || !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host)) return null;
  return host.toLowerCase().replace(/:443$/, "");
}

export const portalHost = host => Boolean(host && (host === INSTALLATION.host || /^(?:localhost|127\.0\.0\.1)(?::[0-9]+)?$/.test(host)));
function portalHeaders(res) {
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Content-Security-Policy", CSP);
  res.setHeader("Reporting-Endpoints", REPORTING_ENDPOINTS);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
}

// Lease of the refresh: longer than the time for the request of tokens (20 s), so that nobody else inherits it halfway.
export const REFRESH_LEASE = 30_000;
const pause = ms => new Promise(done => setTimeout(done, ms));
// Only a refresh that did not go out can be repeated: 503 and the session stays. If the AS refused it or its result is
// uncertain (5xx, timeout, connection cut), the refresh may have been spent: 401, with no retry.
const unsent = error => error instanceof OAuthError && error.code === "upstream_unreachable";

export function createBffServer(config, { fetchImpl = fetch, now = Date.now, profileHandler = handleProfile, db: injected, catalogue = packagedCatalogue, toolPermission: toolPermissionOverride, setTimer = setInterval, clearTimer = clearInterval, timingLog, renderFrame = writeFrame, collector = null } = {}) {
  // The menu of a role changes with the company while the portal runs, so the matrix is this server's own.
  const matrix = structuredClone(config.matrix), noun = builtNoun(config.dist);
  // All the state lives in PostgreSQL: two instances with the same key share sessions, CSRF and flows.
  const cspReports = cspCollector(now);
  const allowSearch = searchRateLimit(now);
  const timingContext = new AsyncLocalStorage();
  const cache = personCache({ ttl: config.personCacheTtl ?? 0, now });
  const homeTimes = homeTiming({ enabled: config.homeTiming === true, now, ...(timingLog ? { log: timingLog } : {}) });
  const timed = async (name, operation) => {
    const timing = timingContext.getStore();
    if (!timing) return operation();
    const start = performance.now();
    try { return await operation(); }
    finally {
      const duration = performance.now() - start;
      timing.entries.push(`${name};dur=${duration.toFixed(2)}`);
      if (name === "plane") timing.plane = (timing.plane ?? 0) + duration;
    }
  };
  const instrumentDb = source => ({
    ...source,
    query: (...args) => timed("oiksys-db", () => source.query(...args)),
    run: (...args) => timed("oiksys-db", () => source.run(...args)),
    tx: callback => source.tx(tx => callback(instrumentDb(tx)))
  });
  const db = instrumentDb(injected ?? connect(config.database));
  const membership = new Membership(db, SERVICES.plane ? config.membershipMode ?? '0' : '1', undefined, config.ownerIds);
  const store = new SessionStore({ db, key: config.key, now });
  const personalTokens = createPersonalTokens(db, now);
  const settings = new SettingsStore(db, matrix, now, noun, config.agents ? [...OURS].filter(id => id !== PORTAL || config.search) : []);
  const roles = new RoleStore(db, matrix, config.ownerIds, now, settings);
  roles.membership = membership;
  const sectionAccess = new AccessStore(db, matrix, roles, now);
  const views = new ViewsStore({ db, matrix, roles, access: sectionAccess, now, noun });
  // Permissions by person (oiksys.permisos.v1). The API for services only exists with credentials and with the
  // peer «proxy» of the identity of the modules: it arrives through the internal listener.
  const permissions = new PermissionsStore(db, matrix, roles, now, noun);
  const registry = new ClientRegistry(db, now, Boolean(config.eventsOutbox), permissions);
  // The company as its people see it (oiksys-company.v1): the pages that are served, and what the server says by itself.
  const company = companyService({ db, matrix, dist: config.dist, accounts: config.accountsGateway, now,
    turned: ({ noun, company: { menus } }) => {
      for (const says of [settings, views, permissions]) says.call(noun);
      for (const role of matrix.roles) if (Object.hasOwn(menus, role.id)) { if (menus[role.id]) role.menu = menus[role.id]; else delete role.menu; }
    } });
  const permissionsService = createPermissionsService({ store: permissions, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null, issuer: () => config.oidc?.client?.issuer ?? null });
  // What the company knows of a client (oiksys.context.v1): the page and the agent of a person ask the same store.
  const context = new ContextStore(db, permissions, now), cards = new ClientCards(context);
  const requests = new RequestStore(db, permissions, context, permissions.editable, now);
  const proposedTexts = new ProposedTexts(context, cards, requests);
  const agentReads = new AgentReads(context, TIME_ZONE, async person => (changes ? changes.list(person) : { proposals: [] }));
  const problems = problemStore(db, now);
  const agentRequests = new AgentRequests(requests);
  const contextService = createContextService({ store: context, cards, requests: agentRequests, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const requestsService = createRequestsService({ store: agentRequests, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const proposedTextsService = createProposedTextsService({ store: proposedTexts, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const agents = config.agents ? new Agents({ db, permissions, address: config.agents.address, now, cuts: context.cuts,
    client: connectorClient({ ...config.agents, fetchImpl }) }) : null;
  const appReads = agents && new AppReads({ context, agents, signer: config.identity?.signer, fetchImpl, noun: () => company.live().noun });
  if (agents) agents.reads = appReads;
  if (appReads && config.search) appReads.search = new AgentSearch(appReads, { now, waits: config.searchWaits, adapters: () => searchAdapters({ permissions, context, tools: publishedTools, toolPermission }) });
  // The guides of Ayuda that are for that person, decided as in their page.
  if (appReads) appReads.guides = new AgentGuides(appReads, { now, dist: () => company.live().dist, session: identity => ({ views: Boolean(config.views), capabilities: sessionGives(identity) }),
    page: identity => pageFor({ user: identity, plane_connected: SERVICES.plane, search: config.search, views: null }) });
  if (appReads) appReads.left = new LeftWaiting(appReads, { key: config.key, timeZone: TIME_ZONE, now });
  // In the transaction of each permission and each role: what somebody has lost goes with it.
  if (appReads) permissions.changed = tx => appReads.left.lost(tx);
  // What each read of Inicio is answered to an agent: the same as to the page, for the same person. Nothing of a session is here, and nothing that writes.
  if (appReads) appReads.activity = new AgentActivity(appReads, { did: agentReads, requests, membership, timeZone: TIME_ZONE });
  if (appReads) appReads.home = new AgentHome(appReads, { now, timeZone: TIME_ZONE, did: agentReads, requests,
    page: identity => pageFor({ user: identity, plane_connected: SERVICES.plane, search: false, views: null }),
    portal: homePortal({ db, membership, permissions, context, requests, proposedTexts, problems, changes: () => changes, left: () => appReads.left, handedIn: () => handedIn }) });
  if (appReads && config.pageDrafts) appReads.pages = new PrivatePages(appReads, { origin: PUBLIC_ORIGIN,
    page: identity => pageFor({ user: identity, plane_connected: SERVICES.plane, search: false, views: null }) });
  const draftService = createDraftService({ store: appReads?.pages, pace: config.draftPace, services: config.permissions?.services,
    isProxy: config.identity?.isInternalRequest });
  // A list of changes of any program that declares them (oiksys.proposals.v1).
  const changes = appReads?.actions.size ? new Proposals(appReads, { hold: config.proposalHold, requests }) : null;
  // What each person has written in Inicio and not sent (oiksys.unsent.v1). No service of an agent has it.
  const unsentWords = new Unsent({ requests, changes });
  const listService = createListService({ store: changes, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const mailGoneService = createMailGoneService({ store: changes, left: appReads?.left, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  // Finish the upgrades to membership, client lists and read consent before answering anyone.
  const membershipReady = membership.prepare().then(() => permissions.prepareList()).then(() => company.open())
    .then(() => preparePrograms(db, now)).then(() => appReads?.prepare()).then(() => true, () => false);
  const appReadService = createAppReadService({ store: appReads, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const planeIdentityService = createPlaneIdentityService({ db, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null });
  const consentResolver = config.mcpConsentBinding ? createBindingResolver({ db, oidcIssuer: config.oidc.client.issuer,
    workspace: config.workspace, plane: config.planeLink.client }) : null;
  const consentStore = consentResolver ? new ConsentBindings({ db, current: consentResolver.current, now }) : null;
  const consentService = createConsentBindingService({ enabled: Boolean(config.mcpConsentBinding), store: consentStore,
    services: config.permissions?.services ?? null, isProxy: config.identity?.isInternalRequest ?? null,
    receiptKeys: config.mcpConsentBinding?.receiptKeys ?? null, now });
  const whatsapp = config.whatsappBinding ? new WhatsAppBindings(db, config.whatsappBinding.key, now) : null;
  // A missing proxy credential closes the internal service; the mTLS listener is installed separately.
  const whatsappService = createWhatsAppDelegationService({ store: whatsapp, proxyKey: config.delegationProxyKey, clientHeader: 'x-oiksys-service-client' });
  const mcpPersonService = createMcpPersonService({ db, membership, company: () => company.live().company.name, enabled: config.mcpPerson,
    services: config.permissions?.services ?? null, isProxy: config.identity?.isInternalRequest ?? null });
  // oiksys.directorio.v1: the same credential and the same peer as permisos, with a scope of its own. The
  // address is only that of the issuer of the own login configured; without the own login, everybody comes out in
  // sin_correo.
  const directoryService = createDirectoryService({ store: permissions, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null, issuer: () => config.oidc?.client?.issuer ?? null });
  // Jev's reading by the host's producer (oiksys.jev-lectura.v1): the same credential and the same peer as
  // permisos, with a scope of its own, `jev: "productor"`. The panel reads the state with /api/admin/jev.
  const jev = new JevStore(db, settings, now);
  const jevService = createJevService({ store: jev, services: config.permissions?.services ?? null,
    isProxy: config.identity?.isInternalRequest ?? null, authenticate: authenticatedService });
  // Notices of Eventos in Inicio (oiksys.eventos.v1): with config.events (OIKSYS_BFF_EVENTOS=1). They are
  // received through the internal listener with the signature of the subscription; each person's permission is checked
  // when Inicio is read.
  const outboxService = createOutboxService({ db, config: config.eventsOutbox, isProxy: config.identity?.isInternalRequest });
  const events = new EventsStore(db, permissions, now);
  const eventsService = createEventsService({ store: events, events: config.events ?? null,
    isProxy: config.identity?.isInternalRequest ?? null, now });
  // Never serve former uploads as portal files, even if stored under dist.
  const retiredWebsDir = resolve(config.websDir ?? "/srv/nexo/webs");
  // Tools of the team in /m/<name>/: with config.tools (OIKSYS_BFF_HERRAMIENTAS=1). The BFF only reads the
  // directory mounted read-only; publishing or going back does not deploy it again. The permission for each tool is
  // PermissionsStore.mayUseTool(personId, toolId).
  const publishedTools = config.tools ? new PublishedTools({ dir: config.tools.dir, b2: config.tools.b2, db, now }) : null;
  const toolPermission = toolPermissionOverride ?? (typeof permissions.mayUseTool === "function"
    ? (id, name) => permissions.mayUseTool(id, name) : async () => false);
  // What the team hands in through its repositories (oiksys-handed-in.v1). `collector` is what is beside the portal, has the
  // key of the Git host and writes the folder of tools: without it, none of this exists.
  const handedIn = publishedTools && collector ? new HandedIn({ dir: config.tools.dir, db, collector, permissions, published: publishedTools, now }) : null;
  const toolConnection = handedIn && collector.connection ? new ToolConnection({ db, collector, index: () => handedIn.index(), flows: store, origin: PUBLIC_ORIGIN, now }) : null;
  // The published tools this person can use now (level and panel permission); a tool probe session sees only its tool.
  // The internal view order needs stable IDs. Public tools omit them. Shared by the shell menu and bff.my-tools@1.
  const usableTools = async (identity, session, { includeId = false, catalogue = false, tx } = {}) => {
    const tools = (await publishedTools.published(tx)).filter(m => session.tokens.provider !== "sonda" || m.id === session.tokens.toolId);
    if (!tools.length) return [];
    const grants = toolPermissionOverride ? null : await permissions.allowedTools(identity.id, tx);
    const permission = (id, tool) => grants ? grants.has(tool) : toolPermissionOverride(id, tool, tx);
    const allowed = await Promise.all(tools.map(m => mayUse(identity, m, permission)));
    return tools.filter((_, i) => allowed[i]).map(m => ({
      ...(includeId || catalogue ? { id: m.id } : {}), ...(catalogue && { responsible: m.responsible }),
      nombre: m.nombre, titulo: m.titulo, descripcion: m.descripcion, ruta: m.ruta,
    }));
  };
  // The capabilities that the box attends come from the same snapshot of the catalogue as /api/capacidades/v1.
  // With no readable snapshot, none; it is tried again on the next page.
  let boxCatalogue = null;
  const currentBoxCatalogue = async () => {
    if (boxCatalogue) return boxCatalogue;
    const snapshot = await Promise.resolve().then(catalogue).catch(() => null);
    return snapshot ? (boxCatalogue = readBoxCatalogue(snapshot)) : new Map();
  };
  const oauth = SERVICES.plane && new OAuthClient({ secret: config.secret, fetchImpl: (...args) => timed("plane", () => fetchImpl(...args)), now });
  // Own login: only with config.oidc. Without it, the paths /auth/oidc/* do not exist and an OIDC session
  // already created stops being valid on its next request.
  const identities = config.oidc ? new IdentityMap({ db, now, owners: roles.owners }) : null;
  const invitations = identities && config.accountsGateway ? new Invitations({ db, gateway: config.accountsGateway, roles,
    issuer: config.oidc.client.issuer, now }) : null;
  const adoptedResends = invitations && config.adoptedResend === true ? new AdoptedResends({ db, gateway: config.accountsGateway,
    issuer: config.oidc.client.issuer, now }) : null;
  const mfa = identities ? new MfaSync({ db, gateway: config.accountsGateway, roles, issuer: config.oidc.client.issuer, now }) : null;
  settings.mfa = roles.mfa = mfa;
  // With the sign-in closed (OIKSYS_OIDC_ENTRADA=0), the links are administered but nobody starts an own sign-in.
  const signInOpen = Boolean(identities) && config.oidc.signIn === true;
  const rememberFace = !SERVICES.plane && Boolean(config.accountsGateway);
  const notices = signInOpen && config.accountsGateway?.notices
    ? new WorkNotices({ requests, sectionAccess, gateway: config.accountsGateway, issuer: config.oidc.client.issuer,
      posters: posterSource(config.identity?.signer, fetchImpl), telegram: telegramNotices({ permissions, signer: config.identity?.signer, fetchImpl }) }) : null;
  let revoking = null;
  // Tokens that the AS already gave but could not be stored or queued (database down): they are retried here, first by
  // queueing them and, if the database is still down, by revoking them directly at the AS.
  const orphans = [];
  async function discard(tokens) {
    try { await oauth.revoke(tokens); } catch { orphans.push(tokens); }
  }
  async function flushRevocations() {
    if (!oauth) return;
    // Avoids two overlapping drains in this process; between instances, each row has its owner.
    if (revoking) return revoking;
    revoking = (async () => {
      for (const tokens of orphans.splice(0)) {
        try { await store.queueRevoke({ id: "orphan:" + randomToken(), tokens }); }
        catch { await discard(tokens); }
      }
      const owner = randomToken();
      for (let sent = 0; sent < 20; sent++) {
        const row = await store.claimRevocation(owner);
        if (!row) break;
        try {
          if (row.tokens?.provider !== "sonda") await oauth.revoke(row.tokens);
          await store.revoked(row.id, owner);
        }
        catch {
          // It lasts for the next drain, even after a restart; with the AS failing this pass does not go on.
          await store.retryRevocation(row.id, owner).catch(() => {});
          break;
        }
      }
    })().finally(() => { revoking = null; });
    return revoking;
  }
  async function cancelFlow(flow) {
    if (!flow?.state) return;
    await store.cancelFlow(flow.state, now() + 300_000);
  }
  // An OIDC session keeps nobody's tokens: queueRevoke deletes it without queueing anything, deciding with the current
  // row and not with this copy (it may have connected Plane meanwhile).
  const retire = session => store.queueRevoke(session);
  async function endSession(session, res, clearFlow = false) {
    // If the database fails here, the cookie stays: a passing failure does not close the session.
    if (session) { await retire(session); cache.dropSession(session.id); }
    res.setHeader("set-cookie", [cookie(COOKIE, "", 0), ...(clearFlow ? [cookie(FLOW, "", 0)] : [])]);
  }
  async function access(session) {
    let current = session;
    // With no mutex in memory: whoever claims the lease in the database refreshes; the others wait for its result.
    for (let wait = 0; ; wait += 100) {
      // An expired lease with an owner is a refresh with an uncertain result: the session is closed, without repeating
      // it.
      if (current.refreshOwner && current.refreshUntil <= now()) throw new OAuthError(401, "refresh_uncertain");
      if (current.tokens.expires_at > now() + 30_000) return current.tokens;
      const owner = randomToken();
      if (await store.claimRefresh(current.id, current.generation, owner, REFRESH_LEASE)) {
        let tokens;
        try { tokens = await oauth.refresh(current.tokens); }
        catch (error) {
          // It is only released if the request did not go out: it can be repeated. If it went out (lost answer, 5xx,
          // timeout) the AS may have consumed the refresh: the owner stays and its lease expires at once, so that
          // nobody claims it and repeats it while this instance withdraws the session.
          if (unsent(error)) {
            await store.releaseRefresh(current.id, owner).catch(() => {});
            throw new OAuthError(503, "refresh_unavailable");
          }
          await store.abandonRefresh(current.id, owner).catch(() => {});
          throw new OAuthError(401, "refresh_failed");
        }
        // The local identity is tied through /me, never from the opaque token.
        tokens.user = current.tokens.user;
        if (current.tokens.oidc) tokens.oidc = current.tokens.oidc;
        // The AS already rotated: this result cannot be asked for again. It insists on storing it and, if it cannot, it
        // is discarded (revoked) and the session stays uncertain: nobody will repeat the old refresh.
        let saved;
        for (let attempt = 1; saved === undefined && attempt <= 3; attempt++) {
          try { saved = await store.finishRefresh(current.id, owner, tokens); }
          catch { if (attempt < 3) await pause(100 * attempt); }
        }
        if (saved === true) return tokens;
        if (saved === false) {
          // The sign-out won meanwhile: the new tokens are revoked with an id of their own and the session does not
          // return.
          try { await store.queueRevoke({ id: current.id + ":" + owner, tokens }); } catch { await discard(tokens); }
          throw new OAuthError(401, "session_expired");
        }
        // 503, so as not to delete the cookie with the database down, but with its own code: it is not Plane down, and
        // a connected session is not degraded by it. The next request sees the expired lease and closes it.
        await store.abandonRefresh(current.id, owner).catch(() => {});
        await discard(tokens);
        throw new OAuthError(503, "refresh_unsaved");
      }
      if (wait >= REFRESH_LEASE + 5_000) throw new OAuthError(503, "refresh_unavailable");
      await pause(100);
      current = await store.byId(current.id);
      if (!current) throw new OAuthError(401, "session_expired");
    }
  }
  // Each request returns to the map: withdrawing the link or deactivating the person closes the session at once. With
  // no connection to Plane there is no /nexo/me. Use the enforced local classification when enabled, or the last
  // guest flag from Plane in legacy mode. Projects and the Plane role stay empty. The person of this
  // session's OIDC anchor, or null if it is no longer valid: link (iss, sub), active person and, with Plane connected,
  // the same Plane user. With `map` over a transaction, it is checked inside it. People an administrator's order may
  // touch: those it names and the owner of the login (issuer, subject).
  async function planeLinkPeople(body) {
    const ids = new Set([body?.user_id, body?.plane_user_id].filter(id => typeof id === "string" && UUID.test(id)));
    if (typeof body?.issuer === "string" && typeof body?.subject === "string") {
      for (const { user_id } of await db.query("SELECT user_id FROM oiksys_identities WHERE issuer = $1 AND subject = $2", [body.issuer, body.subject])) ids.add(user_id);
    }
    return ids;
  }
  async function planeLinks(ids) {
    const rows = [];
    for (const id of ids) rows.push(...await identities.list(id));
    return wantedPlaneLinks(rows, config.planeLink.appIssuer);
  }

  async function anchorPerson(tokens, transactionMap) {
    const map = transactionMap ?? identities;
    const anchor = tokens.oidc ?? { issuer: tokens.issuer, subject: tokens.subject, user_id: tokens.user?.id, generation: tokens.linkGeneration };
    const person = map && await map.resolve(anchor.issuer, anchor.subject, { anchor, lock: Boolean(transactionMap) });
    return person && (!tokens.oidc || person.plane_user_id === tokens.user?.id) ? person : null;
  }
  // Who a session is in OikSys. With only Plane's sign-in, the person that account is linked to; null if there is none.
  async function ownId({ user, tokens }, handle = db) {
    const [person] = await handle.query(tokens.provider === OIDC || tokens.oidc || tokens.provider === "emergency"
      ? "SELECT id FROM oiksys_users WHERE id=$1 AND status='active'"
      : "SELECT id FROM oiksys_users WHERE plane_user_id=$1 AND status='active' AND plane_link_generation IS NOT NULL", [user.id]);
    return person?.id ?? null;
  }
  // A session that is only Plane's has no anchor.
  async function anchorHolds(tokens, transactionMap) {
    if (tokens.provider === "emergency") return Boolean(await emergencyPerson(transactionMap?.db ?? db, roles, tokens.user?.id));
    return (tokens.provider !== OIDC && !tokens.oidc) || Boolean(await anchorPerson(tokens, transactionMap));
  }
  // Whoever sends an enrolment mail proves the second factor in an OikSys sign-in, also with Plane connected. A session
  // that only comes from Plane, or an emergency one, carries no proof.
  const provedSecondFactor = ({ tokens }) => (tokens.oidc ?? (tokens.provider === OIDC ? tokens : null))?.mfa === true;
  // Agentes (/agentes/, Hermes's panel and /api/agentes): whoever holds agente · administrar enters only from a
  // session that proved the second factor, whatever its provider. A Plane-only session and an emergency one carry no
  // proof, so they still administer and recover everything else but not Agentes. Asked by identity.v1 on every verify of
  // the agente audience, also on a cached assertion; a lookup error throws and closes only Agentes (503). Hermes's panel
  // asks the proof of everyone: its own gate reads the grant later, and a grant landing in between must not open it.
  async function agentsSecondFactor(session, userId, hermes = false) {
    const tokens = session?.tokens ?? {};
    if (tokens.provider === OIDC ? tokens.mfa === true : tokens.oidc?.mfa === true) return true;
    if (hermes) return false;
    return (await permissions.check(userId, "agente", "administrar")).permitido !== true;
  }
  // Only after the refusal above: a holder is told the factor is what is missing; on Hermes, whoever lacks the
  // grant keeps the generic refusal, which its own panel gate would give anyway.
  const agentsFactorHolder = async userId => (await permissions.check(userId, "agente", "administrar")).permitido === true;
  // The OikSys person of an OIDC session, without Plane: that of a pure OIDC session and that of one with Plane
  // connected when Plane does not answer. In legacy mode, no history means guest. Without Plane the local
  // directory alone can grant team membership. Neither path adds projects or a Plane role.
  async function oidcIdentity(session) {
    const tokens = session.tokens, person = await anchorPerson(tokens);
    if (!person) throw new OAuthError(401, "identity_changed");
    const mode = await membership.current();
    // For the interface: «Conectar Plane» is only offered to whoever the map links to a Plane user.
    session.planeConnectable = SERVICES.plane && Boolean(person.plane_user_id);
    const [seen] = await db.query(mode === '1' ? "SELECT name FROM identities WHERE user_id=$1" : "SELECT name, is_guest FROM identities WHERE user_id=$1", [person.id]);
    // Before enforcement only Plane's last answer classifies (oiksys.identity.v1): who has never entered through Plane
    // stays a guest for data, whatever Administración says, and may still connect Plane (connectBlocked).
    const identity = { id: person.id, display_name: seen?.name ?? tokens.name ?? "", plane_role: null,
      is_guest: seen ? Boolean(seen.is_guest) : true, projects: [] };
    const resolved = await membership.resolve(identity.id, identity.is_guest, db, false, mode);
    if (mode === '1') {
      if (resolved === null && SERVICES.plane) throw new OAuthError(403, 'unclassified');
      // Without a classification keep the historical guest experience, even for an owner ID.
      identity.is_guest = resolved !== false; identity.local_membership = true;
    }
    const effective = { ...identity, ...await roles.effective(identity) };
    if (effective.can_manage_roles && (tokens.oidc?.mfa ?? tokens.mfa) !== true)
      throw new OAuthError(403, "mfa_required");
    return effective;
  }
  async function checkAnchor(tokens) {
    if (!await anchorHolds(tokens)) throw new OAuthError(401, "identity_changed");
  }
  async function anchored(session, res) {
    try { await checkAnchor(session.tokens); }
    catch (error) { if (error.status === 401) await endSession(session, res); throw error; }
  }
  async function authenticated(req, res) {
    const session = await store.get(cookies(req).get(COOKIE));
    if (!session || session.expires <= now()) { await endSession(session, res); throw new OAuthError(401, "authentication_required"); }
    try {
      if (session.tokens.provider === "sonda") {
        const token = session.tokens;
        if (token.module !== "herramienta" || req.method !== "GET" || !token.paths?.includes(req.url)
            || !await probePerson(db, session, now())) throw new OAuthError(401, "authentication_required");
        const active = await publishedTools?.active(token.file);
        if (!active || active.manifest.id !== token.toolId) throw new OAuthError(401, "authentication_required");
        session.user = await probePerson(db, session, now());
        return session;
      }
      if (session.tokens.provider === "emergency") {
        session.user = await emergencyPerson(db, roles, session.tokens.user?.id);
        if (!session.user) throw new OAuthError(401, "identity_changed");
        return session;
      }
      if (session.tokens.provider === OIDC) { session.user = await oidcIdentity(session); return session; }
      if (!SERVICES.plane) throw new OAuthError(401, "identity_changed");
      if (session.tokens.oidc) await checkAnchor(session.tokens);
      let native;
      try {
        session.tokens = await access(session);
        native = nativeIdentity(await oauth.section("me", session.tokens, config.workspace), config.workspace);
      } catch (error) {
        // Plane down: an OIDC session with Plane connected still comes in with its OikSys person, and only what
        // comes from Plane fails. A 401 of Plane still closes the session. A refresh already rotated that could not be
        // stored is not an outage: the session is uncertain.
        if (!session.tokens.oidc || error.status !== 503 || error.code === "refresh_unsaved") throw error;
        session.user = await oidcIdentity(session);
        // The assertions with Plane clients, already issued or being issued, stop being valid: verify issues another
        // with no clients and /me does not find them.
        await withdrawClients(db, session.id, now());
        return session;
      }
      if (native.id !== session.tokens.user?.id) throw new OAuthError(401, "identity_changed");
      // With Plane connected to an OIDC session, the person is still that of the map: the Plane UUID only checks
      // /nexo/me; roles, profile and identity.v1 go with the OikSys id.
      const identity = session.tokens.oidc ? { ...native, id: session.tokens.oidc.user_id } : native;
      const mode = await membership.current();
      const resolved = await membership.resolve(identity.id, identity.is_guest, db, false, mode);
      if (mode === '1') {
        if (resolved === null) throw new OAuthError(403, 'unclassified');
      }
      session.user = await roles.seen(identity, mode === '1' ? resolved : undefined);
      if (session.tokens.oidc && session.user.can_manage_roles && session.tokens.oidc.mfa !== true)
        throw new OAuthError(403, "mfa_required");
      // Per request, never stored: this identity, and its projects, came from Plane's /me (bff.my-clients@1).
      session.planeIdentity = true;
      return session;
    } catch (error) {
      // A passing failure (503) never deletes the cookie or the session.
      if (error.status === 401 || error.code === "invalid_grant") await endSession(session, res);
      throw error;
    }
  }
  // A local session may still be in date when authentication ends it, for instance on a failed refresh.
  // Only for page navigation, use the same entry route as when there was no session to begin with.
  async function pageSession(req, res) {
    try { return await authenticated(req, res); }
    catch (error) {
      if (error instanceof OAuthError && (error.status === 401 || error.code === "invalid_grant")) return null;
      throw error;
    }
  }
  // Clients switched off from the panel (clientes.pueden_entrar): may this person connect Plane themselves?
  // Before enforcement the panel's classification only denies: a known client is who Plane last said is a guest
  // (identities) or who Administración classifies as a client. Who has never entered through Plane and is not a client
  // in Administración may connect: connecting is how Plane says what they are, and the session stays a guest for data
  // until then. In mode 1 the local classification decides on its own.
  async function connectBlocked(userId) {
    if ((await settings.values())["clientes.pueden_entrar"] === true) return false;
    const mode = await membership.current();
    if (mode === '1') return await membership.resolve(userId, null, db, false, mode) !== false;
    const [row] = await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [userId]);
    const [local] = await db.query("SELECT member_type FROM local_membership WHERE user_id=$1", [userId]);
    return Boolean(row?.is_guest) || local?.member_type === "client";
  }
  // Why /auth/plane/connect would refuse this session, or null. /auth/session serves plane_connectable from this same
  // decision, so the page never offers a connection the endpoint refuses (a session already connected to Plane, also
  // while Plane is down, is never connectable).
  async function connectRefusal(session) {
    if (session.user.is_guest && await connectBlocked(session.user.id)) return [403, "clients_disabled"];
    if (session.tokens.provider !== OIDC) return [409, "plane_already_connected"];
    const person = await anchorPerson(session.tokens);
    return person?.plane_user_id ? null : [409, "plane_not_linked"];
  }
  // An identity.v1 assertion already issued to an OIDC session looks at the map again before it is used: a
  // removal, or switching the own login off, do not wait for the 15 s cache to expire.
  async function stillAnchored(session) {
    if (session.tokens.provider === "sonda") return Boolean(await probePerson(db, session, now()));
    if (session.tokens.provider === "emergency") {
      if (await emergencyPerson(db, roles, session.tokens.user?.id)) return true;
      await retire(session); return false;
    }
    if (!SERVICES.plane && session.tokens.provider !== OIDC) return false;
    if (session.tokens.provider !== OIDC && !session.tokens.oidc) return true;
    try {
      // A refresh with an uncertain result (an expired lease with an owner) closes the session here too.
      if (session.refreshOwner && session.refreshUntil <= now()) throw new OAuthError(401, "refresh_uncertain");
      if (session.tokens.oidc) await checkAnchor(session.tokens); else await oidcIdentity(session);
      return true;
    } catch (error) {
      if (error.status !== 401) throw error;
      await retire(session);
      return false;
    }
  }
  async function tokenPerson(id) {
    const [row] = await db.query(`SELECT u.id,u.status,i.name,m.member_type FROM oiksys_users u
      LEFT JOIN identities i ON i.user_id=u.id JOIN local_membership m ON m.user_id=u.id
      JOIN local_membership_mode mode ON mode.id=1 AND mode.mode='1' WHERE u.id=$1`, [id]);
    if (!row || row.status !== 'active' || row.member_type !== 'team') return null;
    return { id, is_guest: false, display_name: row.name ?? '', plane_role: null, projects: [], ...await roles.effective({ id, is_guest: false }) };
  }
  async function activeToken(id) {
    if (!config.personalTokens || config.clientsPanel !== '1' || await membership.current() !== '1') return false;
    const [row] = await db.query('SELECT person_id FROM personal_tokens WHERE id=$1 AND revoked_at IS NULL AND expires_at>$2', [id, now()]);
    return Boolean(row && await tokenPerson(row.person_id));
  }
  async function kitRead(req, res, url) {
    res.setHeader('Cache-Control', 'private, no-store');
    const reject = (status, code) => json(res, status, { error: { code } });
    const match = /^\/api\/kit\/v1\/capacidades\/([a-z][a-z0-9-]*\.[a-z][a-z0-9-]*)\/([1-9][0-9]{0,3})$/.exec(url.pathname);
    const auth = /^Bearer (oks_pat_[A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '');
    if (!auth) return reject(401, 'authentication_required');
    const token = await personalTokens.lookup(auth[1], true);
    if (!token) return reject(401, 'authentication_required');
    const capability = match ? `${match[1]}@${match[2]}` : null;
    const reply = async (code, body) => {
      await personalTokens.auditUse(token, capability, code);
      return res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'private, no-store' }).end(body);
    };
    const send = (code, error) => reply(code, JSON.stringify({ error: { code: error } }));
    if (config.clientsPanel !== '1' || await membership.current() !== '1') return send(503, 'token_no_disponible');
    if (token.revoked_at !== null || token.expires_at <= now()) return send(401, 'authentication_required');
    if (!await tokenPerson(token.person_id)) return await membership.current() !== '1' ? send(503, 'token_no_disponible') : send(401, 'authentication_required');
    let status = 503;
    try {
      if (!await personalTokens.takeRate(token)) { status = 429; return send(status, 'rate_limited'); }
      if (req.method !== 'GET') { status = 405; return send(status, 'method_not_allowed'); }
      if (!match || url.pathname !== req.url.split('?')[0]) { status = 403; return send(status, 'forbidden'); }
      const packaged = await catalogue(), valid = readCatalogue(packaged).capacidades;
      const cap = valid.find(c => c.id === match[1] && c.version === match[2]);
      const rules = readBoxCatalogue(packaged).get(capability);
      if (!cap || !rules || token.scope && !token.scope.some(c => c.id === match[1] && c.version === match[2])) {
        status = 403; return send(status, 'forbidden');
      }
      const params = Object.create(null);
      for (const [key, value] of url.searchParams) {
        if (Object.hasOwn(params, key)) { status = 400; return send(status, 'invalid_request'); }
        params[key] = value;
      }
      const checked = boxRequest({ capacidades: { [cap.id]: rules } }, { v: 1, id: 'kit', capacidad: cap.id, params }, 'http://proxy:8081');
      if (checked.answer) { status = checked.answer.status; return send(status, checked.answer.code); }
      const identity = await tokenPerson(token.person_id);
      if (!identity) { status = await membership.current() !== '1' ? 503 : 401; return send(status, status === 503 ? 'token_no_disponible' : 'authentication_required'); }
      if (cap.dueno === 'bff') {
        let value;
        if (cap.ruta === '/api/bff/v1/my-pieces') { status = 503; return send(status, 'plane_session_required'); }
        else if (cap.ruta === '/api/bff/v1/my-permissions') value = await myPermissions(permissions, identity.id);
        else if (cap.ruta === '/api/bff/v1/clientes') value = { schema_version: 'oiksys.bff-clientes.v1', clients: await visibleClients(permissions, identity.id) };
        else if (cap.ruta === '/api/bff/v1/my-clients') value = await myClients(permissions, identity, false);
        else if (cap.ruta === '/api/bff/v1/my-tools' && publishedTools) value = { schema_version: 'oiksys.bff-my-tools.v1', tools: (await usableTools(identity, { tokens: {} })).map(t => ({ name: t.nombre, title: t.titulo, description: t.descripcion, path: t.ruta })) };
        else { status = 404; return send(status, 'not_found'); }
        const body = JSON.stringify(value);
        if (Buffer.byteLength(body) > 4 * 1024 * 1024) { status = 502; return send(status, 'respuesta_invalida'); }
        status = 200; return reply(status, body);
      }
      if (!config.identity?.signer?.allowsMember(cap.dueno, 'team')) { status = 503; return send(status, 'identity_unavailable'); }
      const person = await permissions.snapshot(tx => permissions.checkCatalogue(identity.id, tx));
      // The same as with a session: no pass for an application the person may not use, nor for a read of it that asks
      // for a permission they do not have.
      if (INSTALLED.has(cap.dueno) && (!Object.hasOwn(person.permisos, cap.dueno)
        || !cap.permisos.every(name => { const [app, action] = name.split(':'); return person.permisos[app]?.[action] !== undefined; }))) {
        status = 403; return send(status, 'forbidden');
      }
      const clients = CLIENT_MODULES.includes(cap.dueno)
        ? (await permissions.identityClients(identity.id, cap.dueno, [], false, false)).clientes : [];
      const value = { user: { id: identity.id, member_type: 'team', email: null, email_verified: false, language: 'es' }, clients: [],
        // Whoever administers proves it with the second factor of a session, and a token has none.
        clientes: clients.map(id => ({ id, nivel: 'read' })), capabilities: { manage_people: false, see_clients: false } };
      const version = createHash('sha256').update(JSON.stringify(value)).digest('hex');
      const { token: assertion, claims } = config.identity.signer.issue({ user: value.user, authorization_version: version, audience: cap.dueno,
        startedAt: now(), now: now(), personalTokenExpires: token.expires_at });
      const snapshot = { schema_version: 'oiksys.identity.v1', ...value, _membership_mode: await membership.current() === '1' ? 'local' : 'legacy', authorization_version: version, valid_until: new Date(claims.exp * 1000).toISOString() };
      if (!await activeToken(token.id)) { status = 401; return send(status, 'authentication_required'); }
      await db.run('DELETE FROM identity_snapshots WHERE expires<=$1', [now()]);
      await db.run('INSERT INTO identity_snapshots (jti,personal_token_id,expires,body) VALUES ($1,$2,$3,$4)', [claims.jti, token.id, claims.exp * 1000, JSON.stringify(snapshot)]);
      const response = await fetchImpl(checked.url, { method: 'GET', redirect: 'manual', headers: { 'x-oiksys-identity': assertion, accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (response.status >= 300 && response.status < 400) { status = 502; return send(status, 'respuesta_invalida'); }
      const chunks = []; let size = 0;
      for await (const chunk of response.body ?? []) { size += chunk.length; if (size > 4 * 1024 * 1024) { status = 502; return send(status, 'respuesta_invalida'); } chunks.push(chunk); }
      const body = Buffer.concat(chunks).toString('utf8');
      try { JSON.parse(body); } catch { status = 502; return send(status, 'respuesta_invalida'); }
      status = response.status;
      return reply(status, body);
    } catch { status = 503; return send(status, 'unavailable'); }
  }
  const identityHandler = config.identity?.signer?.modules?.length ? createIdentityHandler({ sessions: store, signer: config.identity.signer,
    authenticate: authenticated, isInternalRequest: config.identity.isInternalRequest, revalidate: stillAnchored,
    secondFactor: agentsSecondFactor, secondFactorHolder: agentsFactorHolder,
    b2: config.tools?.b2 && publishedTools ? { resolve: async name => (await publishedTools.active(name))?.manifest,
      allowed: (user, tool) => mayUse(user, tool, toolPermission),
      granted: (userId, toolId) => toolPermission(userId, toolId) } : null,
    membershipMode: async () => await membership.current() === '1' ? 'local' : 'legacy',
    membership: async id => {
      const mode = await membership.current();
      if (mode !== '1') return undefined;
      const [probe] = await db.query('SELECT expires FROM sonda_principales WHERE id=$1', [id]);
      return probe && probe.expires > now() ? false : membership.resolve(id, null, db, false, mode);
    },
    applicationAllowed: (app, userId) => permissions.snapshot(async tx => {
      const person = await permissions.person(userId, tx);
      return person?.member_type === "team" && Object.hasOwn(person.permisos, app);
    }),
    clientMessages: (person, client, app) => permissions.snapshot(async tx => {
      if (!(await permissions.check(person, app, "leer", null, tx)).permitido
          || !(await permissions.check(person, "clientes", "leer", client, tx)).permitido) return null;
      const [user] = await tx.query("SELECT agents_generation FROM oiksys_users WHERE id=$1", [person]);
      const [row] = await tx.query("SELECT name FROM oiksys_clients WHERE id=$1 AND state='active'", [client]);
      if (!row) return null;
      return { agents_generation: user.agents_generation, contacts: await mailContacts(tx, client), ...(app === "slack" ? { client_name: row.name } : {}) };
    }),
    clientsPanel: config.clientsPanel ?? '0', panelClients: (...args) => permissions.identityClients(...args),
    personalTokenActive: activeToken, appReads, changes,
    capabilities: async userId => {
      const manage = await roles.canManage(userId);
      return { manage_people: manage, see_clients: manage && await roles.setting("personas.incluir_clientes", false) === true };
    }, now }) : null;
  const actionPerson = async id => {
    const [row] = await db.query(`SELECT u.id,u.status,i.name,i.is_guest FROM oiksys_users u
      LEFT JOIN identities i ON i.user_id=u.id WHERE u.id=$1`, [id]);
    if (!row || row.status !== 'active') return null;
    const guest = await membership.resolve(id, row.is_guest === null || row.is_guest === undefined ? null : Boolean(row.is_guest));
    if (guest !== true && guest !== false) return null;
    return { id, is_guest: guest, display_name: row.name ?? '', plane_role: null, projects: [], ...await roles.effective({ id, is_guest: guest }) };
  };
  const teamActions = publishedTools && identityHandler && config.identity?.signer ? new TeamActions({ db, registry: publishedTools,
    granted: toolPermission, catalog: currentBoxCatalogue, sign: identityHandler.issueForTool,
    signAttempt: async (row, mode) => {
      const person = await actionPerson(row.person_id);
      if (!person) throw new Error('person_unavailable');
      return identityHandler.issueForAttempt(row, person, mode);
    }, personById: actionPerson, secretStore: store, fetchImpl, proxyOrigin: 'http://proxy:8081', enabled: () => config.tools.actions === true, now }) : null;
  const actionsEnabled = Boolean(teamActions && config.tools?.actions);
  // Reading the registry of clients, for services (oiksys.client-registry.v1): only through the internal listener
  // (the connection comes from the peer «proxy») and with the credential of the service, the same as
  // oiksys.permisos.v1. Without the file of services or the identity of the modules, the path does not exist.
  async function internalRegistry(req, res) {
    const reply = (status, code, body) => res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "private, no-store" })
      .end(JSON.stringify(body ?? { error: { code } }));
    try {
      if (!config.identity || !config.clientRegistry) return reply(404, "not_found");
      let proxy;
      try { proxy = await config.identity.isInternalRequest(req, "proxy"); }
      catch (error) { return error.status === 503 ? reply(503, "unavailable") : reply(404, "not_found"); }
      if (proxy !== true) return reply(404, "not_found");
      if (req.method !== "GET") return reply(405, "method_not_allowed");
      const service = registryService(config.clientRegistry.services, req.headers.authorization);
      if (!service) return reply(401, "invalid_service");
      if (!service.read) return reply(403, "registry_forbidden");
      if (req.url.includes("?")) return reply(400, "invalid_request");
      return reply(200, null, await registry.list());
    } catch { if (!res.headersSent) reply(503, "unavailable"); else res.end(); }
  }
  async function capabilitiesService(req, res) {
    const path = (req.url ?? "").split("?")[0];
    const match = path.match(/^\/internal\/capacidades\/v1\/personas\/([0-9A-Fa-f-]{36})$/);
    if (!match) return false;
    res.setHeader("Cache-Control", "private, no-store");
    const error = (status, code) => json(res, status, { error: { code } });
    try {
      if (!config.capabilities || !config.permissions?.services || !config.identity?.isInternalRequest) { error(404, "not_found"); return true; }
      let proxy;
      try { proxy = await config.identity.isInternalRequest(req, "proxy"); }
      catch (e) { error(e.status === 503 ? 503 : 404, e.status === 503 ? "unavailable" : "not_found"); return true; }
      if (proxy !== true) { error(404, "not_found"); return true; }
      if (req.method !== "GET") { error(405, "method_not_allowed"); return true; }
      const service = authenticatedService(config.permissions.services, req.headers.authorization);
      if (!service) { error(401, "invalid_service"); return true; }
      if (service.name !== "mcp") { error(403, "forbidden"); return true; }
      if (req.url !== path) { error(400, "invalid_request"); return true; }
      const person = match[1].toLowerCase();
      if (!UUID.test(person) || (await db.query("SELECT 1 FROM sonda_principales WHERE id=$1", [person])).length
          || (await permissions.snapshot(tx => permissions.person(person, tx)))?.member_type !== "team") {
        error(404, "not_found"); return true;
      }
      json(res, 200, await availableCapabilities(await catalogue(), permissions, person));
    } catch { if (!res.headersSent) error(503, "unavailable"); else res.end(); }
    return true;
  }
  // An outage prevents reading projects on this request. It does not remove a session's Plane credentials.
  const planeConnected = session => SERVICES.plane && session.tokens.provider !== OIDC && session.tokens.provider !== "emergency";
  // What the session says that this person may do in Ayuda and in Mi perfil. Their agent is told by the same.
  const sessionGives = identity => ({ invitations: Boolean(invitations),
    // Present only while they are on: the page asks for the person's tokens on this signal.
    ...(config.personalTokens && !identity.is_guest ? { personal_tokens: true } : {}),
    ...(agents && identity.is_guest === false ? { agents: true } : {}) });
  // Same signals as /auth/session. AccessStore.forRole has a legacy fallback to the installation seed.
  // Never apply that fallback to a personal document after an administrator may have closed a section.
  async function pageFor({ user, plane_connected, search, views: useViews }) {
    if (user?.is_guest !== false || user.role === "client") return null;
    const levels = user.role ? (await sectionAccess.matrix())[user.role] ?? {} : null;
    // Match the scope in identity.v1. In shadow mode the built-in modules still receive only the Plane project list. An
    // installed application always goes by its own grant.
    const panel = config.clientsPanel === "1", granted = panel || INSTALLED.size ? await permissions.readableModules(user.id).catch(() => new Set()) : new Set();
    const readable = panel ? granted : new Set([...user.projects?.length ? CLIENT_MODULES.filter(id => !INSTALLED.has(id)) : [], ...[...granted].filter(id => INSTALLED.has(id))]);
    // An application of a manifest is seen with its own grant, as its pages ask (applicationAllowed). It never uses Plane.
    const grants = !INSTALLED.size ? {} : await permissions.snapshot(async tx => {
      const person = await permissions.person(user.id, tx);
      return person?.member_type === "team" ? person.permisos : {};
    }).catch(() => ({}));
    const applications = new Set(Object.keys(grants));
    const own = await preferences(
      () => publishedTools ? usableTools(user, { tokens: {} }, { catalogue: true }) : [],
      () => useViews ? views.menuOrder(user) : undefined,
      () => teamLinks(db), undefined,
      async () => (await photosOf(db, [user.id])).get(user.id) ?? null);
    return personMenu({ matrix, user, see: id => roles.canSee(user, id, levels), readable, applications,
      connected: plane_connected, workspace: config.workspace, search, teamTasks: grants["plane-tasks"]?.leer === "*", pieces: [grants.campaigns?.editar ?? []].flat().length > 0,
      events: config.events, gallery: Boolean(publishedTools), changes: Boolean(changes), leftWaiting: Boolean(appReads?.left),
      handedIn: Boolean(handedIn), noun: company.live().noun, ...own });
  }
  const pageOf = async session => {
    const page = await pageFor({ user: session.user, plane_connected: planeConnected(session), views: config.views, search: config.search });
    if (page && config.pageDrafts && session.user.is_guest === false && session.user.role !== "client" && (session.tokens.provider === OIDC || session.tokens.oidc)) page.data.private_pages = true;
    return page;
  };
  async function staticFile(req, res, path, team = false, session = null) {
    // The recordings are not written again with the company: they are the ones of the installation.
    const { dist, assets } = path.endsWith(".mp4") ? company.base : company.live(), root = await realpath(dist);
    let file = resolve(root, "." + path);
    if (file !== root && !file.startsWith(root + sep)) return res.writeHead(404).end();
    try {
      if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
      file = await realpath(file);
      if (!file.startsWith(root + sep)) return res.writeHead(404).end();
      const websRoot = await realpath(retiredWebsDir).catch(() => retiredWebsDir);
      if (file === websRoot || file.startsWith(websRoot + sep)) return res.writeHead(404).end();
      // The fonts a company's theme may bring and those of the frame, for the frame of a tool (an opaque origin: fonts always go
      // with CORS). Only the .woff2 of those two folders: nothing else of /_frame/ is opened to another origin.
      if (publishedTools && OPEN_FONT.test(path)) res.setHeader("Access-Control-Allow-Origin", "*");
      // Whoever opens the address of a drawing of the company opens a drawing: nothing in it runs or asks for anything.
      if (path.startsWith("/brand/") && path.endsWith(".svg")) res.setHeader("Content-Security-Policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox");
      const found = assets.get(file), asset = found && team ? { ...found, cache: found.cache.endsWith("no-cache") ? "private, no-cache" : "private, max-age=3600, must-revalidate" } : found;
      // A restart can change the set of installed modules since the static build, and the company the menu of a role.
      const dynamicRoles = path === "/roles.json" && (CONFIGURED.length || company.live().id > 1);
      const data = dynamicRoles ? Buffer.from(publicRoles(matrix)) : asset?.data ?? await readFile(file);
      if (session && extname(file) === ".html" && data.includes("<!--ok:data-->")) {
        if (data.includes("<!--ok:box-->")) return errorPage(req, res, 404); // half a page: the server fills it in
        if (session.tokens.provider === "sonda") return res.writeHead(403).end();
        const page = await pageOf(session);
        if (!page || !await store.active(session.id)) return res.writeHead(403).end();
        // Always a fresh, complete document, including on a conditional, Range or HEAD request.
        const text = data.toString("utf8"), named = new URL(req.url, "http://localhost").searchParams;
        // An owner sends from here a form to GitHub, to connect the tools: only from this page, and only there.
        if (toolConnection?.formOrigin && session.user.is_owner === true && path === CONNECTION_PAGE) res.setHeader("Content-Security-Policy", CSP.replace("form-action 'self'", `form-action 'self' ${toolConnection.formOrigin}`));
        const html = Buffer.from(renderFrame(path === MODULE_FRAME ? aroundModule(text, page, { current: named.get("current") ?? "", at: named.get("at") ?? "" }) : text, { ...page, list: !named.has("cliente") }));
        res.writeHead(200, { "content-type": MIME[".html"], "content-length": html.length, "cache-control": "private, no-store" });
        return res.end(req.method === "HEAD" ? undefined : html);
      }
      if (path === "/roles.json" && req.method === "GET") {
        res.setHeader("Content-Type", MIME[".json"]);
        res.setHeader("Accept-Ranges", "bytes");
        if (conditionalEtag(req, res, data)) return;
      }
      return staticResponse(req, res, data, MIME[extname(file)] ?? "application/octet-stream", dynamicRoles ? undefined : asset);
    } catch (error) {
      if (session && error.code !== "ENOENT" && error.code !== "ENOTDIR") throw error;
      await errorPage(req, res, 404);
    }
  }
  // Use the public error pages for navigations. Keep the status and the private, uncached response.
  async function errorPage(req, res, status) {
    const navigation = ["GET", "HEAD"].includes(req.method) && (req.headers["sec-fetch-mode"] === "navigate" || /\btext\/html\b/.test(req.headers.accept ?? ""));
    const page = navigation || status === 403 ? await readFile(join(company.live().dist, status + ".html")).catch(() => null) : null;
    if (!page) return res.writeHead(status).end(status === 404 ? "No encontrado" : undefined);
    res.writeHead(status, { "content-type": "text/html; charset=utf-8", "content-length": page.length, "cache-control": "private, no-store" });
    res.end(req.method === "HEAD" ? undefined : page);
  }
  const drafts = config.pageDrafts && preview({ db, now, origin: PUBLIC_ORIGIN, catalogue: currentBoxCatalogue,
    pages: config.draftClients && config.mcpPerson && ["context:read", "identidad:person"].every(scope => config.permissions?.services?.get("mcp")?.scopes.includes(scope)) ? appReads?.pages : null,
    sessionOf: pageSession, sheet: sheetOfPaper, render: async (session, fill) => {
      const page = await pageOf(session), built = page && await readFile(join(company.live().dist, "_frame/v1/tool.html"), "utf8").catch(() => null);
      return built && renderFrame(fill(built), page);
    } });
  // /m/<name>/: the page with the box (session and permission of whoever is looking), in the new frame for the team;
  // /m/<name>/<file>.html: the document of the tool (the same); the rest of its files, public like the code of the
  // shell. Everything of the tool goes with its isolated CSP (sandbox, no network). What is not published, or they may
  // not see, gives the same 404: with the page of the portal for whoever opens the address of the tool.
  async function serveTool(req, res, url, name, rest) {
    const notFound = () => !rest || rest === "/" ? errorPage(req, res, 404)
      : res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("No encontrado");
    if (drafts && name.startsWith("~draft-")) return drafts.serve(req, res, url, name, rest, notFound);
    if (!publishedTools || !name) return notFound();
    if (handedIn && name.startsWith("~")) return serveTrial(req, res, name.slice(1), rest, notFound);
    const active = await publishedTools.active(name);
    if (!active) return notFound();
    if (!rest) return res.writeHead(302, { location: `/m/${name}/` }).end();
    const isPage = rest === "/", isDocument = isPage || /\.html$/i.test(rest);
    // The document of the tool is only served to be loaded in a frame of this same house (the box): opened alone in a
    // tab, or from another place, it does not exist. So it never runs outside the sandbox of the frame.
    if (isDocument && !isPage && (req.headers["sec-fetch-dest"] !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin")) return notFound();
    let session = null;
    if (isDocument) {
      const local = await store.get(cookies(req).get(COOKIE));
      session = local && local.expires > now() && await pageSession(req, res);
      if (!session) {
        if (!isPage) return notFound();
        return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: `/m/${name}/` }) }).end();
      }
      if (!await mayUse(session.user, active.manifest, toolPermission)) return notFound();
    }
    if (isPage) {
      res.setHeader("Content-Security-Policy", toolPageCsp(CSP, PUBLIC_ORIGIN, name));
      const own = boxConfig(active.manifest, await currentBoxCatalogue(), { actionsEnabled });
      const page = await pageOf(session), built = page && await readFile(join(company.live().dist, "_frame/v1/tool.html"), "utf8").catch(() => null);
      const html = Buffer.from(built ? renderFrame(toolInFrame(built, active.manifest, own), page) : toolPage(active.manifest, own));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": html.length, ...(built ? { "cache-control": "private, no-store" } : {}) });
      return res.end(req.method === "HEAD" ? undefined : html);
    }
    if (rest === `/${PAPER}`) return sheetOfPaper(req, res, name);
    // Its frame never needs to go to another file: going to one or another of many would be a way of saying something.
    if (!isDocument && /^i?frame$/.test(req.headers["sec-fetch-dest"] ?? "")) return notFound();
    const file = await publishedTools.file(name, rest.slice(1));
    if (!file || file.manifest.id !== active.manifest.id || file.manifest.version !== active.manifest.version) return notFound();
    // A document with a declarative shadow root, or that is not clean UTF-8, is not served (admissibleDocument).
    const text = isDocument ? admissibleDocument(file.data) : null;
    if (isDocument && text === null) return notFound();
    // The document, isolated and with no network, with the guard before it. The rest, inert if opened alone (an SVG
    // with a script does not run or navigate) and without the browser guessing another type.
    res.setHeader("Content-Security-Policy", isDocument ? toolCsp(PUBLIC_ORIGIN, name) : FILE_CSP);
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (isDocument) for (const [header, value] of Object.entries(NO_LOOKUPS)) res.setHeader(header, value);
    if (isDocument) file.data = Buffer.from(withGuard(text));
    if (!isDocument) {
      // Code and styles: public, like those of the shell. The frame has an opaque origin and Vite asks for them with
      // CORS.
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", /^\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css)$/.test(rest) ? "public, max-age=31536000, immutable" : "public, no-cache");
    }
    res.writeHead(200, { "content-type": file.type, "content-length": file.data.length });
    return res.end(req.method === "HEAD" ? undefined : file.data);
  }
  // The empty sheet that a page of that folder is printed on: ours, with none of the tool's files. For whoever may open the page.
  function sheetOfPaper(req, res, name, html = paperPage) {
    for (const [header, value] of Object.entries({ "Content-Security-Policy": paperCsp(PUBLIC_ORIGIN, name), "X-Content-Type-Options": "nosniff", ...NO_LOOKUPS })) res.setHeader(header, value);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": Buffer.byteLength(html) });
    return res.end(req.method === "HEAD" ? undefined : html);
  }
  // /m/~<digest>/: a version that has been handed in, for whoever administers to open it before publishing it. The
  // same box and the same policies, with the permissions of whoever is looking, and no actions. Nothing leads here from
  // below the address of a tool: a browser does not look at the path of its policy again after a redirect.
  async function serveTrial(req, res, digest, inside, notFound) {
    const isPage = inside === "/", isDocument = isPage || /\.html$/i.test(inside);
    const bundle = await handedIn.trial(digest);
    if (!bundle) return notFound();
    const base = trialAddress(digest);
    if (!inside) return res.writeHead(302, { location: base }).end();
    const destination = req.headers["sec-fetch-dest"] ?? "";
    if (isDocument ? !isPage && (destination !== "iframe" || req.headers["sec-fetch-site"] !== "same-origin") : /^i?frame$/.test(destination)) return notFound();
    let session = null;
    if (isDocument) {
      const local = await store.get(cookies(req).get(COOKIE));
      session = local && local.expires > now() && await pageSession(req, res);
      if (!session && isPage) return res.writeHead(302, { location: "/" }).end();
      if (!session?.user.can_manage_roles) return notFound();
    }
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (isPage) {
      // As one of the invented people, or as whoever is looking. A name that is not one of them opens nothing: it would look like one.
      const { searchParams: asked } = new URL(req.url, "http://localhost"), as = asked.has("como") ? inventedPerson(asked.get("como")) : null;
      if (asked.has("como") && (!as || asked.getAll("como").length > 1)) return notFound();
      const page = await pageOf(session), built = page && await readFile(join(company.live().dist, "_frame/v1/tool.html"), "utf8").catch(() => null);
      if (!built) return notFound();
      const manifest = { ...bundle.manifest, id: digest, ruta: base }, readable = await currentBoxCatalogue();
      const mine = { ...boxConfig(manifest, readable), acceso: accessOf(digest) }, own = as ? inventedBox(mine, readable, digest, as) : mine;
      const notice = trialNotice({ version: manifest.version, address: base, turn: asked.get("desde") === "inicio" ? digest : null, people: PEOPLE, as, missing: as ? unanswered(manifest).map(id => HANDED.what[id] ?? id) : [] });
      res.setHeader("Content-Security-Policy", toolPageCsp(CSP, PUBLIC_ORIGIN, `~${digest}`));
      const html = Buffer.from(renderFrame(toolInFrame(built, manifest, own, notice), page));
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "content-length": html.length, "cache-control": "private, no-store" });
      return res.end(req.method === "HEAD" ? undefined : html);
    }
    if (inside === `/${PAPER}`) return sheetOfPaper(req, res, `~${digest}`);
    const file = await handedIn.file(bundle, digest, inside.slice(1)), text = file && isDocument ? admissibleDocument(file.data) : null;
    if (!file || (isDocument && text === null)) return notFound();
    res.setHeader("Content-Security-Policy", isDocument ? toolCsp(PUBLIC_ORIGIN, `~${digest}`) : FILE_CSP);
    res.setHeader("Cache-Control", "private, no-store");
    if (isDocument) for (const [header, value] of Object.entries(NO_LOOKUPS)) res.setHeader(header, value);
    else res.setHeader("Access-Control-Allow-Origin", "*");
    const data = isDocument ? Buffer.from(withGuard(text)) : file.data;
    res.writeHead(200, { "content-type": file.type, "content-length": data.length });
    return res.end(req.method === "HEAD" ? undefined : data);
  }
  const server = createServer((req, res) => {
    // A request target that cannot be read as a URL (a raw «GET //») is not an address: 400 before any service
    // parses it. Every handler below may then build its URL from req.url.
    let pathname;
    try { pathname = new URL(req.url ?? "", "http://localhost").pathname; }
    catch { return res.writeHead(400, { "cache-control": "private, no-store" }).end(); }
    const host = requestHost(req);
    if (INSTALLATION.vistaHost && host === INSTALLATION.vistaHost) return previewGone(res);
    if (drafts && (req.method === "GET" || req.method === "HEAD")) {
      try { if (pathname.includes("%")) pathname = decodeURIComponent(pathname); }
      catch { return res.writeHead(400, { "cache-control": "private, no-store" }).end(); }
      if (/^\/m\/~draft-[^/]+\/.+/.test(pathname) && portalHost(host)) {
        const status = drafts.refuseFile(pathname, req.headers);
        if (status) return res.writeHead(status, { "cache-control": "private, no-store" }).end();
      }
    }
    const target = req.method === "GET" && /^\/(?:auth\/session|roles\.json|api\/profile|api\/herramientas\/v1|api\/sections\/(?:notices|notifications|inbox|plan|paid)|api\/bff\/v1\/buscar)(?:\?|$)/.test(req.url ?? "");
    const timing = target ? { start: performance.now(), entries: [] } : null;
    if (timing) {
      const writeHead = res.writeHead;
      res.writeHead = function (...args) {
        timing.total = performance.now() - timing.start;
        this.setHeader("Server-Timing", [`total;dur=${timing.total.toFixed(2)}`, ...timing.entries].join(", "));
        return writeHead.apply(this, args);
      };
      // Selected section reads also feed the hourly aggregate (C1b): route literal, status and durations only.
      const route = homeTimes.enabled ? homeTimingRoute(req.url) : null;
      if (route) res.once("finish", () => {
        try { homeTimes.record(route, { status: res.statusCode, totalMs: timing.total, planeMs: timing.plane ?? null, cacheHit: timing.cache === "hit" }); }
        catch { /* Never let the aggregate touch a response. */ }
      });
    }
    const writing = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (writing) { cache.beginWrite(); res.once("finish", () => cache.endWrite()); res.once("close", () => { if (!res.writableFinished) cache.endWrite(); }); }
    return timingContext.run(timing, async () => {
    if (!await membershipReady) return json(res, 503, { error: { code: 'membership_unavailable' } });
    if (await whatsappService(req, res)) return;
    if (await consentService(req, res)) return;
    if (await capabilitiesService(req, res)) return;
    if (SERVICES.plane && await planeIdentityService(req, res)) return;
    if (await mcpPersonService(req, res)) return;
    if (identityHandler && await identityHandler(req, res)) return;
    if (req.url?.split("?")[0] === "/internal/client-registry/v1/clients") return internalRegistry(req, res);
    if (await permissionsService(req, res)) return;
    if (await appReadService(req, res)) return;
    if (await draftService(req, res)) return;
    if (await listService(req, res)) return;
    if (await mailGoneService(req, res)) return;
    if (await contextService(req, res)) return;
    if (await requestsService(req, res)) return;
    if (await proposedTextsService(req, res)) return;
    if (await directoryService(req, res)) return;
    if (await jevService(req, res)) return;
    if (await outboxService(req, res)) return;
    if (await eventsService(req, res)) return;
    // The deploy kit probes /healthz with its internal Host before switching traffic.
    if (req.method === "GET" && req.url === "/healthz") {
      res.setHeader("Cache-Control", "private, no-store");
      // Readiness: the database answers and its schema is the one this version needs. Slot and version for the proxy.
      try { return (await ready(db)) ? json(res, 200, { status: "ok", slot: config.slot ?? null, version: config.version ?? null, company: company.live().id }) : json(res, 503, { status: "unavailable" }); }
      catch { return json(res, 503, { status: "unavailable" }); }
    }
    if (!portalHost(host)) return res.writeHead(404).end();
    portalHeaders(res);
    let problemRoute = false;
    let consent;
    try {
      if (!req.url.startsWith("/") || req.url.startsWith("//") || req.url.length > 8192) throw new OAuthError(400, "invalid_url");
      const url = new URL(req.url, PUBLIC_ORIGIN), path = decodeURIComponent(url.pathname);
      if ((path.startsWith('/api/kit/v1/') || path === '/api/bff/v1/personal-tokens' || path.startsWith('/api/bff/v1/personal-tokens/')
        || path === '/api/admin/personal-tokens' || path.startsWith('/api/admin/personal-tokens/')) && !config.personalTokens)
        return json(res, 404, { error: { code: 'not_found' } });
      if (agentsRoute(path) && !agents) return json(res, 404, { error: { code: "not_found" } });
      consent = agents && readConsent(path);
      if (consent && req.method === "PUT") appReads.granting.add(consent);
      if (path.startsWith('/api/kit/v1/')) return await kitRead(req, res, url);
      if ((path === "/api/views/v1" || path.startsWith("/api/views/v1/")) && !config.views) throw new OAuthError(404, "not_found");
      const probeCookie = cookies(req).get(COOKIE);
      if (probeCookie) {
        const probeSession = await store.get(probeCookie);
        if (probeSession?.tokens?.provider === "sonda" && (probeSession.tokens.module !== "herramienta"
            || req.method !== "GET" || !probeSession.tokens.paths?.includes(req.url)))
          throw new OAuthError(401, "authentication_required");
      }
      if (path === "/api/bff/v1/csp-informes") {
        if (req.method !== "POST") throw new OAuthError(405, "method_not_allowed");
        if (url.search && url.search !== "?m") throw new OAuthError(400, "invalid_request");
        await cspReports.receive(req, res, { tool: url.search === "?m" });
        return json(res, 200, { recibido: true });
      }
      if (path === "/api/webs" || path.startsWith("/api/webs/")) {
        if (!INSTALLATION.vistaHost) throw new OAuthError(404, "not_found");
        return json(res, 410, { error: { code: "webs_retired" } });
      }
      if (path === "/api/bff/v1/buscar" && !config.search) return json(res, 404, { error: { code: "not_found" } });
      if (path === "/api/capacidades/v1" && !config.capabilities) return json(res, 404, { error: { code: "not_found" } });
      // The MCP's request travels in a signed cookie if the person has to sign in to the shell first.
      if (path === "/auth/mcp/connect" || path === "/auth/mcp/continue") {
        if (!config.mcpConnect || !config.identity?.signer?.mcpConnect) throw new OAuthError(404, "not_found");
        if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
        let pending;
        if (path === "/auth/mcp/connect") {
          if ([...url.searchParams.keys()].join() !== "request") throw new OAuthError(400, "invalid_request");
          const request = url.searchParams.get("request");
          if (!/^[A-Za-z0-9_-]{43}$/.test(request ?? "")) throw new OAuthError(400, "invalid_request");
          pending = { purpose: "mcp-connect", request, expires: now() + 900_000 };
        } else {
          if (url.search) throw new OAuthError(400, "invalid_request");
          pending = store.readFlow(cookies(req).get(MCP_FLOW));
          if (pending?.purpose !== "mcp-connect" || !Number.isSafeInteger(pending.expires)
              || pending.expires <= now() || !/^[A-Za-z0-9_-]{43}$/.test(pending.request ?? ""))
            throw new OAuthError(400, "invalid_request");
        }
        const current = await store.get(cookies(req).get(COOKIE));
        if (!current || current.expires <= now()) {
          res.setHeader("set-cookie", cookie(MCP_FLOW, store.signFlow(pending), 900));
          return res.writeHead(302, { location: "/?" + new URLSearchParams({ next: "/auth/mcp/continue" }) }).end();
        }
        const session = await authenticated(req, res);
        const linked = session.tokens.provider === OIDC || session.tokens.oidc;
        const [person] = await db.query(linked
          ? "SELECT id, agents_generation FROM oiksys_users WHERE id=$1 AND status='active'"
          : "SELECT id, agents_generation FROM oiksys_users WHERE plane_user_id=$1 AND status='active' AND plane_link_generation IS NOT NULL",
          [session.user.id]);
        // After reading the generation: if the access ended before, it is already the next one, and this session cannot
        // have it. A withdrawn sign-in leaves its session in the table, so its anchor is asked again too.
        if (!person || !await store.active(session.id) || !await anchorHolds(session.tokens)) throw new OAuthError(401, "identity_changed");
        const assertion = consentStore ? await consentHandoffAssertion({ db, personId: person.id, sessionId: session.id,
          pending, resolver: consentResolver, now, signer: config.identity.signer.mcpConnect,
          anchor: async tx => {
            const map = new IdentityMap({ db: tx, now });
            if (linked) return (await anchorPerson(session.tokens, map))?.id === person.id;
            return await anchorHolds(session.tokens, map) && (await tx.query(
              "SELECT 1 FROM oiksys_users WHERE id=$1 AND plane_user_id=$2 AND status='active' AND plane_link_generation IS NOT NULL",
              [person.id, session.user.id])).length === 1;
          } })
          : config.identity.signer.mcpConnect({ userId: person.id, agentsGeneration: person.agents_generation, request: pending.request, now: now() });
        res.setHeader("set-cookie", cookie(MCP_FLOW, "", 0));
        return res.writeHead(302, { location: INSTALLATION.mcp + "/oauth/connect/receive#assertion=" + assertion }).end();
      }
      // Connecting Plane to an OIDC session: the same Plane sign-in, but its return stays in this session.
      if (!SERVICES.plane && (path === "/auth/login" || path === "/auth/plane/connect" || (path === "/auth/callback" && req.method === "GET")))
        throw new OAuthError(404, "not_found");
      let connect = null;
      if (identities && path === "/auth/plane/connect" && req.method === "GET") {
        const session = await authenticated(req, res);
        const refused = await connectRefusal(session);
        if (refused) throw new OAuthError(...refused);
        connect = session.id;
      }
      if ((path === "/auth/login" || connect) && req.method === "GET") {
        const state = randomToken(), verifier = randomToken(), expires = now() + 300_000;
        await cancelFlow(store.readFlow(cookies(req).get(FLOW)));
        await store.newFlow(state, expires);
        const next = safeNext(url.searchParams.get("next"));
        const flow = store.signFlow({ state, verifier, expires, ...(next ? { next } : {}), ...(connect ? { connect } : {}) });
        res.setHeader("set-cookie", cookie(FLOW, flow, 300));
        const target = new URL("/oauth/authorize", ISSUER);
        target.search = new URLSearchParams({ response_type: "code", client_id: "nexo", redirect_uri: CALLBACK,
          code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
          state, scope: SCOPE, resource: RESOURCE });
        return res.writeHead(302, { location: target.href }).end();
      }
      // The code is delivered in the fragment of the link; the browser exchanges it without passing it through the URL.
      if (path === "/auth/callback" && req.method === "POST") {
        if (url.search || req.headers.origin !== PUBLIC_ORIGIN || (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin"))
          throw new OAuthError(403, "forbidden");
        const body = await requestBody(req);
        if (!body || Object.keys(body).length !== 1 || typeof body.emergency !== "string") throw new OAuthError(400, "invalid_request");
        const oldSession = await store.get(cookies(req).get(COOKIE));
        const session = await redeem({ db, roles, key: config.key, code: body.emergency, oldSession, now });
        if (!session) throw new OAuthError(400, "invalid_callback");
        res.setHeader("cache-control", "no-store");
        res.setHeader("set-cookie", cookie(COOKIE, session.cookie, Math.floor(store.ttl / 1000)));
        return json(res, 200, { authenticated: true });
      }
      if (path === "/auth/callback" && req.method === "GET") {
        const flow = store.readFlow(cookies(req).get(FLOW));
        res.setHeader("set-cookie", cookie(FLOW, "", 0));
        if (!flow || flow.v || flow.expires <= now() || !equalSecret(flow.state, url.searchParams.get("state"))
            || url.searchParams.get("iss") !== ISSUER || ["state", "iss", "code", "error"].some(k => url.searchParams.getAll(k).length > 1)
            || !await store.consumeFlow(flow.state)) throw new OAuthError(400, "invalid_callback");
        try {
          const code = url.searchParams.get("code");
          if (url.searchParams.has("error") || !code) throw new OAuthError(400, "login_cancelled");
          const tokens = await oauth.exchange(code, flow.verifier);
          let seen;
          try {
            const identity = nativeIdentity(await oauth.section("me", tokens, config.workspace), config.workspace);
            // Logout may have cancelled this flow while the AS or /me was pending.
            if (flow.expires <= now() || await store.flowCancelled(flow.state)) throw new OAuthError(400, "login_cancelled");
            tokens.user = { id: identity.id };
            if (flow.connect) {
              // Only the OIDC session that asked for it, and only with the Plane user that the map gives to that
              // person.
              const current = await store.get(cookies(req).get(COOKIE));
              if (!current || current.id !== flow.connect || current.tokens.provider !== OIDC || current.expires <= now()) throw new OAuthError(401, "session_changed");
              const { issuer, subject } = current.tokens, person = await anchorPerson(current.tokens);
              if (!person) throw new OAuthError(401, "identity_changed");
              if (person.plane_user_id !== identity.id) throw new OAuthError(403, "plane_mismatch");
              tokens.oidc = { issuer, subject, user_id: person.id, generation: person.generation, mfa: current.tokens.mfa === true, ...(current.tokens.reauthenticatedAt ? { reauthenticatedAt: current.tokens.reauthenticatedAt } : {}) };
              if (await store.update(current.id, tokens) !== 1) throw new OAuthError(401, "session_changed");
              seen = { ...identity, id: person.id };
            } else seen = identity;
          } catch (error) {
            const orphan = { id: randomToken(), tokens };
            await store.queueRevoke(orphan); throw error;
          }
          // The team row in identities (roles.seen) only goes after the session is stored: it is what activates the
          // exceptions seeded in advance. If the connection or the sign-in are not stored, or a sign-out takes
          // the session first (update ≠ 1), nobody is added. If it fails here, with the session already stored, their
          // next request writes it again (authenticated → roles.seen).
          if (flow.connect) {
            const mode = await membership.current();
            await roles.seen(seen, mode === '1' ? await membership.resolve(seen.id, null, db, false, mode) : undefined);
            return res.writeHead(303, { location: safeNext(flow.next) ?? "/" }).end();
          }
          const old = await store.get(cookies(req).get(COOKIE));
          if (old) await retire(old);
          const session = await store.create(tokens);
          res.setHeader("set-cookie", [cookie(FLOW, "", 0), cookie(COOKIE, session.cookie, Math.floor(store.ttl / 1000))]);
          const mode = await membership.current();
          await roles.seen(seen, mode === '1' ? await membership.resolve(seen.id, null, db, false, mode) : undefined);
          return res.writeHead(303, { location: safeNext(flow.next) ?? "/" }).end();
        } catch (error) {
          if (flow.automaticConnect && flow.connect) {
            const current = await store.get(cookies(req).get(COOKIE));
            if (current?.id === flow.connect && current.tokens.provider === OIDC && current.expires > now())
              return res.writeHead(303, { location: safeNext(flow.next) ?? "/" }).end();
          }
          throw error;
        }
      }
      // Which sign-ins the front page offers, with no session or anybody's data: the button of the own login only comes
      // out if it is on. `unico`: with the own sign-in open and the setting entrada.un_boton, the front page
      // only offers «Entrar»; «Entrar con Plane» stays in /auth/login as an emergency way in for the administration.
      if (path === "/auth/metodos" && req.method === "GET")
        return json(res, 200, { plane: SERVICES.plane, propio: signInOpen, unico: signInOpen && (!SERVICES.plane || (await settings.values())["entrada.un_boton"] === true) });
      // Off or with the sign-in closed, /auth/oidc/* does not exist: 404, without sending anybody to the front page or
      // to the identity provider.
      if (!signInOpen && path.startsWith("/auth/oidc/")) throw new OAuthError(404, "not_found");
      if (signInOpen && path === "/auth/oidc/login" && req.method === "GET") {
        const browser = cookies(req);
        await cancelFlow(store.readFlow(browser.get(FLOW)));
        const { flow, location } = startLogin(config.oidc.client, now(), url.searchParams.get("reauth") === "1",
          rememberFace && browser.get(FACE) === "1");
        await store.newFlow(flow.state, flow.expires);
        const next = safeNext(url.searchParams.get("next"));
        res.setHeader("set-cookie", cookie(FLOW, store.signFlow({ ...flow, ...(next ? { next } : {}) }), 300));
        return res.writeHead(302, { location }).end();
      }
      // The standalone accounts service sends here whoever goes on with an invitation, before asking for a password, and
      // gets them back with the state it gave. Whoever stops there and opens the portal finds the way in, not the session
      // of the person before.
      if (signInOpen && !SERVICES.plane && path === "/auth/oidc/leave" && req.method === "GET") {
        const state = url.searchParams.get("state");
        if (!config.oidc.client.asksToLeave(state, url.searchParams.get("proof"), now())) throw new OAuthError(400, "invalid_request");
        await cancelFlow(store.readFlow(cookies(req).get(FLOW)));
        await endSession(await store.get(cookies(req).get(COOKIE)), res, true);
        return res.writeHead(303, { location: INSTALLATION.login + "/if/flow/company-activate/?" + new URLSearchParams({ state }) }).end();
      }
      if (signInOpen && path === "/auth/oidc/callback" && req.method === "GET") {
        const flow = store.readFlow(cookies(req).get(FLOW));
        res.setHeader("set-cookie", cookie(FLOW, "", 0));
        // The flow is spent before the exchange, as in /auth/callback; finishLogin repeats and completes the checks.
        if (flow?.v !== "oidc1" || !equalSecret(flow.state, url.searchParams.get("state")) || !await store.consumeFlow(flow.state))
          throw new OAuthError(400, "invalid_callback");
        const claims = await finishLogin(config.oidc.client, flow, url.searchParams, now()).catch(error => {
          throw error instanceof OidcError ? new OAuthError(error.status === 400 ? 400 : 503, error.code) : error;
        });
        const person = await identities.resolve(claims.issuer, claims.subject);
        if (flow.expires <= now() || await store.flowCancelled(flow.state)) throw new OAuthError(400, "login_cancelled");
        // With no link there is no session and nobody is added: an administrator gives it, never the address
        // (oiksys.identity.v1). The sign-in page explains it.
        if (!person) {
          // Their session in the accounts service would answer every later sign-in of this browser, whoever it is, and
          // they have no way to sign out. End it. If the service does not answer, the next attempt tries again.
          if (!SERVICES.plane && config.accountsGateway)
            await config.accountsGateway.send("logout", { subject: claims.subject, sid: claims.sid ?? null }).catch(() => null);
          return res.writeHead(303, { location: "/?aviso=sin-vinculo" }).end();
        }
        const mode = await membership.current();
        const [directoryPerson] = mode === '1' ? [] : await db.query("SELECT is_guest FROM identities WHERE user_id=$1", [person.id]);
        const guest = mode === '1' ? await membership.resolve(person.id, null, db, false, mode) : directoryPerson ? Boolean(directoryPerson.is_guest) : null;
        // Administrators, and holders of agente · administrar, get the notice. For the latter a lookup error does
        // not refuse the login: the Agentes gate denies on its own.
        if (guest === false && claims.mfa !== true && ((await roles.effective({ id: person.id, is_guest: false })).can_manage_roles
            || await permissions.check(person.id, "agente", "administrar").then(r => r.permitido === true, () => false)))
          return res.writeHead(303, { location: "/?aviso=segundo-factor" }).end();
        // The address of the directory is set or deleted with this sign-in, before the session: if it cannot be
        // saved, there is no entry (503), so that an address the identity provider no longer verifies does not go on
        // receiving mail. Tied to the person and to the generation that resolve gave: if the link changed meanwhile,
        // there is no session.
        const attempt = Boolean(SERVICES.plane && config.planeAutolink && person.plane_user_id);
        const session = await identities.tx(async tx => {
          // Serialize the last link check and session creation with disabling and recovery.
          // A sign-in already in flight cannot cross a disable followed by a quick reactivation.
          if (!SERVICES.plane && (await tx.query(`SELECT 1 FROM oiksys_identity_audit WHERE user_id=$1
            AND action IN ('user_disabled','recovery_requested','recovery_sent') AND at >= $2 LIMIT 1`,
            [person.id, flow.expires - FLOW_TTL])).length) throw new OAuthError(401, "identity_changed");
          const map = new IdentityMap({ db: tx, now });
          try { await map.recordEmail(claims.issuer, claims.subject, claims, person); }
          catch (error) { throw error instanceof IdentityError ? new OAuthError(401, "identity_changed") : error; }
          const sessions = new SessionStore({ db: tx, key: config.key, now });
          const old = await sessions.get(cookies(req).get(COOKIE));
          if (old) await sessions.queueRevoke(old);
          // The local name is for display only. Keep the legacy guest flag closed.
          if (!SERVICES.plane) await tx.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,true) ON CONFLICT (user_id) DO NOTHING",
            [person.id, claims.name ?? ""]);
          return sessions.create({ provider: OIDC, issuer: claims.issuer, subject: claims.subject, linkGeneration: person.generation,
            ...(claims.sid ? { sid: claims.sid } : {}),
            user: { id: person.id }, name: claims.name, mfa: claims.mfa === true, ...(config.personalTokens && claims.reauthenticated_at !== null ? { reauthenticatedAt: claims.reauthenticated_at } : {}), ...(attempt ? { planeAutolinkAttempted: true } : {}) });
        });
        const issued = [cookie(FLOW, "", 0), cookie(COOKIE, session.cookie, Math.floor(store.ttl / 1000))];
        // Keep only the last successful method across sign-out, never a person or a credential.
        if (rememberFace && (claims.usedPasskey || cookies(req).has(FACE)))
          issued.push(claims.usedPasskey === true ? cookie(FACE, "1", 365 * 86400) : cookie(FACE, "", 0));
        res.setHeader("set-cookie", issued);
        const next = safeNext(flow.next) ?? "/";
        if (attempt) {
          try {
            const identity = await oidcIdentity(session);
            if (identity.is_guest && await connectBlocked(identity.id)) throw new OAuthError(403, "clients_disabled");
            const state = randomToken(), verifier = randomToken(), expires = now() + 300_000;
            await store.newFlow(state, expires);
            const pending = store.signFlow({ state, verifier, expires, next, connect: session.id, automaticConnect: true });
            const target = new URL("/oauth/authorize", ISSUER);
            target.search = new URLSearchParams({ response_type: "code", client_id: "nexo", redirect_uri: CALLBACK,
              code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256",
              state, scope: SCOPE, resource: RESOURCE });
            res.setHeader("set-cookie", [cookie(FLOW, pending, 300), cookie(COOKIE, session.cookie, Math.floor(store.ttl / 1000))]);
            return res.writeHead(303, { location: target.href }).end();
          } catch { /* The OIDC session remains available if starting the connection fails. */ }
        }
        return res.writeHead(303, { location: next }).end();
      }
      // Back from the pages of GitHub. The address may carry a code that is worth a key, so nothing is drawn at it: it always answers
      // with another address, without anything of this one.
      if (connectionReturn(path)) {
        if (!toolConnection) throw new OAuthError(404, "not_found");
        if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
        const away = location => res.writeHead(303, { location, "cache-control": "no-store", "referrer-policy": "no-referrer" }).end();
        try {
          const session = await authenticated(req, res), identity = session.user;
          if (identity.is_guest !== false || !identity.is_owner || session.tokens.provider === "sonda") return away(pageAt("forbidden"));
          // What it says of an installation is not read: GitHub is asked when the page finishes.
          if (path.endsWith("/installed")) return away(pageAt("installed"));
          return away(await toolConnection.created(session, url.searchParams, tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })))));
        } catch (error) { return away(pageAt(error.status === 401 ? "session" : "down")); }
      }
      if (path === "/auth/logout" && req.method === "POST") {
        // Signing out does not depend on the MCP answering or on the access token still being valid.
        const session = await store.get(cookies(req).get(COOKIE));
        if (!session) { await endSession(null, res); throw new OAuthError(401, "authentication_required"); }
        if (req.headers.origin !== PUBLIC_ORIGIN || !equalSecret(req.headers["x-csrf-token"], session.csrf)) throw new OAuthError(403, "csrf_failed");
        await cancelFlow(store.readFlow(cookies(req).get(FLOW)));
        if (!SERVICES.plane && session.tokens.provider === OIDC && config.accountsGateway) {
          // Keep the button retryable if IAM is down. Never report success with SSO still live.
          const result = await config.accountsGateway.send("logout", {
            subject: session.tokens.subject, sid: session.tokens.sid ?? null,
          }).catch(() => null);
          if (result?.ok !== true) throw new OAuthError(503, "iam_unavailable");
        }
        await endSession(session, res, true);
        json(res, 200, { logged_out: true });
        void flushRevocations().catch(() => {});
        return;
      }
      if (/^\/api\/herramientas\/v1\/[^/]+\/acciones\//.test(path) && !actionsEnabled) return json(res, 404, { error: { code: 'not_found' } });
      if (path.startsWith("/api/") || path === "/auth/session" || path === "/auth/logout") {
        problemRoute = path === PROBLEMS || path.startsWith(PROBLEMS + "/");
        const session = await authenticated(req, res);
        let identity = session.user;
        if (!["GET", "HEAD"].includes(req.method)) {
          if (req.headers.origin !== PUBLIC_ORIGIN || !equalSecret(req.headers["x-csrf-token"], session.csrf)) throw new OAuthError(403, "csrf_failed");
        }
        // Clients switched off from the panel (clientes.pueden_entrar): the guest keeps their session to see the
        // notice and sign out, but /auth/session does not bring their projects and the rest of /api/ gives 403. Plane
        // does not change.
        const clientAccess = !identity.is_guest || (await settings.values())["clientes.pueden_entrar"] === true;
        if (!clientAccess) {
          if (path !== "/auth/session") throw new OAuthError(403, "clients_disabled");
          identity = { ...identity, projects: [] };
        }
        // Access by section of the role (oiksys.access.v1): that of the database; without it, the seed of
        // the installation matrix.
        const levels = await sectionAccess.forRole(identity.role), see = section => roles.canSee(identity, section, levels);
        // The company as its people see it (oiksys-company.v1). Whoever reads it is checked again under the lock, as whoever writes.
        if (path === "/api/company/v1" || path === "/api/company/v1/back") {
          const back = path.endsWith("/back"), reads = req.method === "GET" && !back;
          if (identity.is_guest !== false || identity.can_manage_roles !== true) throw new OAuthError(403, "forbidden");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!reads && req.method !== (back ? "POST" : "PUT")) throw new OAuthError(405, "method_not_allowed");
          const request = { actor: { id: identity.id, display_name: holdsAddress(identity.display_name ?? "") ? "" : identity.display_name ?? "" },
            authorized: tx => currentActor(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))),
            catalogue: async tx => ({ roles: await roleMenus(tx, { matrix, access: sectionAccess, permissions, published: publishedTools, noun: company.live().noun, everyModule: config.clientsPanel !== "1" }) }) };
          try {
            if (reads) return json(res, 200, { ...await company.read(request), ...company.shown() });
            const body = await requestBody(req, 600_000);
            if (back !== Object.hasOwn(body ?? {}, "version")) throw new CompanyError(422, "invalid_request");
            return json(res, 200, { ...await company.save(body, request), ...company.shown() });
          } catch (error) {
            if (!(error instanceof CompanyError)) throw error;
            return json(res, error.status, { error: error.error });
          }
        }
        const personalRoute = path === '/api/bff/v1/personal-tokens' || path.startsWith('/api/bff/v1/personal-tokens/');
        const adminTokens = path === '/api/admin/personal-tokens' || path.startsWith('/api/admin/personal-tokens/');
        if (personalRoute || adminTokens) {
          if (identity.is_guest !== false || (adminTokens && !identity.can_manage_roles)) throw new OAuthError(403, 'forbidden');
          const base = adminTokens ? '/api/admin/personal-tokens' : '/api/bff/v1/personal-tokens';
          const authorized = tx => (adminTokens ? currentActor : currentPerson)(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
          if (path === base && req.method === 'GET') {
            const q = url.searchParams;
            if ([...q.keys()].some(k => !['part', 'cursor', 'limit'].includes(k) || q.getAll(k).length !== 1)) throw new OAuthError(400, 'invalid_request');
            const part = q.get('part') ?? 'both', after = q.get('cursor'), rawLimit = q.get('limit') ?? '50';
            if (!['both', 'tokens', 'audit'].includes(part) || part === 'both' && after !== null || !/^[1-9][0-9]{0,2}$/.test(rawLimit) || Number(rawLimit) > 200) throw new OAuthError(400, 'invalid_request');
            const owner = adminTokens ? null : identity.id, options = { limit: Number(rawLimit), after };
            try {
              const [tokenPage, auditPage] = await Promise.all([part !== 'audit' ? personalTokens.list(owner, options) : null, part !== 'tokens' ? personalTokens.audit(owner, options) : null]);
              return json(res, 200, { ...(tokenPage ? { tokens: tokenPage.items, tokens_next: tokenPage.next } : {}), ...(auditPage ? { audit: auditPage.items, audit_next: auditPage.next } : {}) });
            } catch (error) { if (error.status === 400) throw new OAuthError(400, error.code); throw error; }
          }
          if (url.search) throw new OAuthError(400, 'invalid_request');
          if (path === base && req.method === 'POST' && !adminTokens) {
            if (config.clientsPanel !== '1' || await membership.current() !== '1') return json(res, 503, { error: { code: 'token_no_disponible' } });
            const reauthenticatedAt = session.tokens.oidc?.reauthenticatedAt ?? session.tokens.reauthenticatedAt;
            if (!Number.isSafeInteger(reauthenticatedAt) || reauthenticatedAt > now() || now() - reauthenticatedAt > 900000) throw new OAuthError(403, 'reauthentication_required');
            const body = await requestBody(req) ?? {};
            if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(k => !['hours','scope'].includes(k))) throw new OAuthError(400, 'invalid_request');
            try { return json(res, 201, await personalTokens.create(identity.id, body, async tx => await membership.current(tx) === '1' && now() - reauthenticatedAt <= 900000 && await authorized(tx))); }
            catch (error) { if ([400,403,409].includes(error.status)) throw new OAuthError(error.status, error.code); throw error; }
          }
          const id = path.slice(base.length + 1);
          if (path.startsWith(base + '/') && UUID.test(id) && req.method === 'DELETE') {
            let revoked;
            try { revoked = await personalTokens.revoke(id, identity.id, adminTokens ? null : identity.id, authorized); }
            catch (error) { if (error.status === 403) throw new OAuthError(403, 'forbidden'); throw error; }
            if (!revoked) throw new OAuthError(404, 'not_found');
            return json(res, 200, { revoked: true });
          }
          throw new OAuthError(405, 'method_not_allowed');
        }
        if (path === "/api/bff/v1/work-notices") {
          res.setHeader("Cache-Control", "private, no-store");
          if (!notices) throw new OAuthError(404, "not_found");
          if (identity.is_guest !== false || !(session.tokens.provider === OIDC || session.tokens.oidc)) throw new OAuthError(403, "forbidden");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (req.method === "GET") return json(res, 200, await notices.preference(identity.id));
          if (req.method !== "PUT") throw new OAuthError(405, "method_not_allowed");
          const input = await requestBody(req, 256);
          // Where, only with them turned on and in a company that has Telegram.
          const chooses = notices.telegram && input?.enabled === true && ["mail", "telegram"].includes(input.way);
          if (typeof input?.enabled !== "boolean" || Object.keys(input).length !== (chooses ? 2 : 1)) throw new OAuthError(400, "invalid_request");
          const saved = await notices.choose(identity.id, input.enabled, input.way, tx => currentPerson(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))));
          if (!saved) throw new OAuthError(403, "forbidden");
          return json(res, 200, saved);
        }
        if (path === "/auth/session" && req.method === "GET") return json(res, 200, { authenticated: true, user: identity, workspace: { slug: config.workspace }, csrf_token: session.csrf, client_access: clientAccess,
          ...(!SERVICES.plane || !SERVICES.correo || !SERVICES.vault ? { installed: SERVICES } : {}),
          // A guest of a company without Plane is a client, or somebody whose account nobody has confirmed yet (null).
          ...(!SERVICES.plane && identity.is_guest ? { member_type: (await db.query("SELECT member_type FROM local_membership WHERE user_id=$1", [identity.id]))[0]?.member_type ?? null } : {}),
          plane_connected: planeConnected(session),
          plane_connectable: SERVICES.plane && Boolean(identities) && !await connectRefusal(session),
          // The frame shows its search box on this signal: present only while the search route is on and open to this person.
          ...(config.search && !identity.is_guest ? { search: true } : {}),
          // And its person's view (oiksys-views.v1) on this one: only while Views are on and for the team.
          ...(config.views && !identity.is_guest ? { views: true } : {}),
          // And the tools that have been handed in (oiksys-handed-in.v1): only with a collector, for whoever administers.
          ...(handedIn && !identity.is_guest && identity.can_manage_roles ? { handed_in: true } : {}),
          ...(config.planeAutolink ? { plane_autolink_attempted: Boolean(session.tokens.planeAutolinkAttempted) } : {}),
          login_propio: session.tokens.provider === OIDC || Boolean(session.tokens.oidc),
          capabilities: { ...sessionGives(identity), format_approvals: false,
            eventos_avisos: Boolean(config.events && see("home") && !identity.is_guest),
            herramientas: Boolean(publishedTools && !identity.is_guest),
            ...(notices && !identity.is_guest && (session.tokens.provider === OIDC || session.tokens.oidc) ? { work_notices: true } : {}) } });
        // The agents people have connected (oiksys.agent-connections.v1).
        if (agentsRoute(path)) {
          try {
            const result = await handleAgents(agents, { path, consent, search: url.search, method: req.method, identity, personId: () => ownId(session),
              authorized: async tx => Boolean(await currentActor(tx, roles, identity, session.id, now(),
                () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })))) });
            if (path === CLAUDE) {
              const file = await claudeBundle(result, company.live().company.name);
              return res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "private, no-store",
                "content-disposition": 'attachment; filename="claude.mcpb"', "x-content-type-options": "nosniff" }).end(file);
            }
            return json(res, 200, result);
          } catch (error) { throw [400, 403, 404, 405, 503].includes(error.status) ? new OAuthError(error.status, error.code) : error; }
        }
        if (listRoute(path)) {
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          try {
            const person = await ownId(session);
            return json(res, 200, await handleList(changes, { path, method: req.method, search: url.search, person, looking: identity.id,
              authorized: async tx => await ownId(session, tx) === person && (await tx.query("SELECT 1 FROM sessions WHERE id=$1 AND expires>$2", [session.id, now()])).length === 1,
              body: () => requestBody(req, 16_384) }));
          } catch (error) {
            if (error instanceof ContextError) return json(res, error.status, { error: { code: error.code } });
            throw error;
          }
        }
        if (contextRoute(path) || requestsRoute(path) || proposedTextsRoute(path) || unsentRoute(path) || leftRoute(path)) {
          if (session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          try {
            const [handle, store] = requestsRoute(path) ? [handleRequests, requests] : unsentRoute(path) ? [handleUnsent, unsentWords] : proposedTextsRoute(path) ? [handleProposedTexts, proposedTexts] : leftRoute(path) ? [handleLeft, appReads?.left] : [handleContext, context];
            const result = await handle(store, { path, search: url.search, method: req.method, identity, personId: () => ownId(session), body: () => requestBody(req),
              authorized: tx => currentPerson(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))) });
            if (store === requests && result.request && req.method === "GET") await notices?.opened(identity.id, result.request);
            return json(res, 200, result);
          } catch (error) {
            if (error instanceof ContextError || (error instanceof OAuthError && [400, 413, 415].includes(error.status)))
              return json(res, error.status, { error: { code: error instanceof ContextError ? error.code : error.status === 400 ? "invalid_request" : error.code }, ...error.extra });
            throw error;
          }
        }
        // What a client looks like and who to talk to there (oiksys.client-card.v1), and the photo of each person (oiksys.photos.v1).
        if (cardRoute(path) || photoRoute(path)) {
          if (session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          try {
            const [handle, store, most] = cardRoute(path) ? [handleCard, cards, CARD_BODY] : [handlePhoto, { db, permissions, now }, PHOTO_BODY];
            const result = await handle(store, { path, search: url.search, method: req.method, identity, planeKnown: session.planeIdentity === true, body: () => requestBody(req, most),
              authorized: tx => currentPerson(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))) });
            if (result.contacts && identityHandler) {
              const blocks = await messageBlocks(result, identity.id, permissions, app => identityHandler.issueForConnection(req, res, session, app), fetchImpl);
              if (blocks.length) result.blocks = blocks;
            }
            if (!result.image) return json(res, 200, result);
            return res.writeHead(200, { "content-type": "image/png", "content-security-policy": "default-src 'none'; sandbox", "cross-origin-resource-policy": "same-origin" }).end(result.image);
          } catch (error) {
            // A body that is too large is left half read and its connection ends: said here, so that nobody asks the next thing through it.
            if (error.status === 413) res.setHeader("connection", "close");
            if (error instanceof ContextError || (error instanceof OAuthError && [400, 413, 415].includes(error.status)))
              return json(res, error.status, { error: { code: error instanceof ContextError ? error.code : error.status === 400 ? "invalid_request" : error.code }, ...error.extra });
            throw error;
          }
        }
        // What the agents of the people have read of a client (oiksys.agent-reads.v1).
        if (agentReadsRoute(path)) {
          if (session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          try {
            return json(res, 200, await handleAgentReads(agentReads, { path, search: url.search, method: req.method, identity, personId: () => ownId(session) }));
          } catch (error) {
            if (error instanceof ContextError) return json(res, error.status, { error: { code: error.code } });
            throw error;
          }
        }
        // What people tell to whoever administers (oiksys-problems.v1).
        if (problemRoute) {
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          const body = req.method === "POST" ? await requestBody(req, PROBLEM_LIMITS.body) : null;
          const result = await problems.perform(req.method, path.slice(PROBLEMS.length), url.searchParams, body, identity,
            tx => currentPerson(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))));
          if (result.image) {
            res.writeHead(200, { "content-type": "image/png", "content-security-policy": "default-src 'none'; sandbox" });
            return res.end(req.method === "HEAD" ? undefined : result.image);
          }
          if (result.retry) res.setHeader("Retry-After", String(result.retry));
          return json(res, result.status, result.body);
        }
        if (path === "/api/bff/v1/clientes") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          const clients = await visibleClients(permissions, identity.id);
          return json(res, 200, { schema_version: "oiksys.bff-clientes.v1", clients });
        }
        // Self-reads (acceso: propio, oiksys-capacidades.v1 §3): only the caller's own data, no app
        // permission, no person identifiers. Team only, like every team read; 503 if anything cannot be read.
        if (path === "/api/bff/v1/my-pieces") {
          if (!SERVICES.plane) throw new OAuthError(404, "not_found");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          const params = {};
          for (const [key, value] of url.searchParams) {
            if (!['cursor_pending', 'cursor_to_review'].includes(key) || Object.hasOwn(params, key) || !value || value.length > 4096) throw new OAuthError(400, "invalid_request");
            params[key] = value;
          }
          res.setHeader("Cache-Control", "private, no-store");
          try { return json(res, 200, await myPieces({ oauth, db, workspace: config.workspace, tokens: session.tokens, params })); }
          catch (error) { if (error.status === 400) throw new OAuthError(400, "invalid_request"); throw new OAuthError(503, "unavailable"); }
        }
        if (path === "/api/bff/v1/my-tools") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          if (!publishedTools) throw new OAuthError(404, "not_found");
          let tools;
          try { tools = (await usableTools(identity, session)).map(t => ({ name: t.nombre, title: t.titulo, description: t.descripcion, path: t.ruta })); }
          catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, { schema_version: "oiksys.bff-my-tools.v1", tools });
        }
        // bff.my-clients@1: the clients the caller may see; same setting as /clientes (none).
        if (path === "/api/bff/v1/my-clients") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          // The probe gate in authenticated() already answers 401 to a probe session here; this keeps it closed if that changes.
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          let result;
          try { result = await myClients(permissions, identity, session.planeIdentity === true); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        // Who invited this person and who gave them their clients, only to themselves (docs/contracts/oiksys-bff-my-arrival-v1.md).
        if (path === "/api/bff/v1/my-arrival") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          let result;
          try { result = await myArrival({ permissions, membership, roles, now }, identity, session.planeIdentity === true); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/bff/v1/my-contacts") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          try { return json(res, 200, await cards.directory(identity, session.planeIdentity === true)); }
          catch { throw new OAuthError(503, "unavailable"); }
        }
        if (path === "/api/bff/v1/archived-clients") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || !identity.can_manage_roles || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          try { return json(res, 200, await registry.archived(context)); }
          catch { throw new OAuthError(503, "unavailable"); }
        }
        if (path === "/api/bff/v1/administrators") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          let result;
          try { result = await administrators(db, membership, roles, identity); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        // The names of the people whose identifier an application gives (docs/contracts/oiksys-bff-people-v1.md).
        if (path === "/api/bff/v1/people") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          const ids = askedPeople(url.searchParams);
          if (!ids) throw new OAuthError(400, "invalid_request");
          let result;
          try { result = await peopleOf(db, membership, ids); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/bff/v1/my-name") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, myName(identity));
        }
        if (path === "/api/bff/v1/my-team") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          let result;
          try { result = await myTeam(requests, membership, roles, identity); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/bff/v1/my-permissions") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          let result;
          try { result = await myPermissions(permissions, identity.id); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/bff/v1/profile-permissions") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          let result;
          try { result = await myPermissions(permissions, identity.id, { explain: true }); } catch { throw new OAuthError(503, "unavailable"); }
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/bff/v1/buscar") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (!allowSearch(session.id)) {
            res.setHeader("Retry-After", "1");
            return json(res, 429, { error: { code: "rate_limited" } });
          }
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          const params = url.searchParams;
          if ([...params.keys()].some(k => !["q", "pregunta", "fuentes"].includes(k)) || params.getAll("q").length !== 1 || ["pregunta", "fuentes"].some(k => params.getAll(k).length > 1)) throw new OAuthError(400, "invalid_request");
          const query = params.get("q").trim(), question = params.get("pregunta")?.trim();
          const selected = params.has("fuentes") ? params.get("fuentes").split(",") : SEARCH_SOURCES;
          if ([query, question ?? query].some(text => text.length < 2 || text.length > 100) || !selected.length || new Set(selected).size !== selected.length || selected.some(s => !SEARCH_SOURCES.includes(s))) throw new OAuthError(400, "invalid_request");
          const adapters = searchAdapters({permissions, context, tools: publishedTools, toolPermission}).filter(a => selected.includes(a.fuente));
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, await search(adapters, {identity, session, query, question}, config.searchWaits?.source, () => permissions.mark(identity.id)));
        }
        if (path === "/api/capacidades/v1") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          const result = await availableCapabilities(await catalogue(), permissions, identity.id);
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, result);
        }
        if (path === "/api/profile") {
          const body = ["PUT", "POST", "PATCH"].includes(req.method) ? await requestBody(req) : null;
          const value = await profileHandler({ method: req.method, body, userId: identity.id, db, csrfToken: session.csrf, identity });
          return json(res, value.status, value.body);
        }
        if (path === "/api/admin/departures") {
          if (identity.is_guest !== false || !identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (!["GET", "POST"].includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          const asked = req.method === "GET" ? leavingQuery(url.search) : url.search ? null : {};
          if (!asked) throw new OAuthError(400, "invalid_request");
          const result = await handleDepartures({ db, permissions, actor: identity.id, now, fetchImpl, ...asked,
            input: req.method === "GET" ? undefined : await requestBody(req, 4096),
            authorized: tx => currentActor(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))),
            issue: target => identityHandler.issueForMembership(req, res, session, target) });
          return json(res, result.status, result.body);
        }
        // Links of the own login: only whoever administers roles, and the actor kept in the audit is the
        // person of this session (Origin and CSRF already checked above), never a UUID that comes in the body.
        if (path === "/api/admin/identities") {
          if (!identities) throw new OAuthError(404, "not_found");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (req.method === "GET") return json(res, 200, { schema_version: "oiksys.identidades.v1", identities: await identities.list() });
          if (req.method !== "POST") throw new OAuthError(405, "method_not_allowed");
          const body = await requestBody(req);
          if (!SERVICES.plane && ["enlazar", "enlazar-plane", "adoptar", "deshacer-adopcion"].includes(body?.orden))
            throw new OAuthError(404, "not_found");
          // Everything that makes the actor valid, again when writing: their role, their session and their OIDC anchor.
          const authorized = async tx => Boolean(await currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))));
          let suspension;
          const sync = {
            programs: [...programs],
            before: async (tx, order, data, people) => {
              // Check before touching either the accounts service or the local directory.
              if (!await roles.mayManage(tx, identity.id, { people, roles: order === "enlazar" ? [data.role] : [] }))
                throw new IdentityError("forbidden");
              if (order === "desactivar") sync.programs.push(...await personalPrograms(tx, permissions, data.user_id));
              if (!SERVICES.plane && invitations && order === "activar") {
                try { await invitations.beforeActivation(tx, data.user_id, identity.id); }
                catch (error) {
                  if (error instanceof InvitationError) throw new IdentityError(error.code);
                  throw new OAuthError(503, "iam_unavailable");
                }
              }
              if (order === "enlazar") {
                if (typeof data.plane_user_id !== "string" || !UUID.test(data.plane_user_id)) throw new IdentityError("invalid_user");
                if ((data.nombre !== undefined && (typeof data.nombre !== "string" || data.nombre.length > 150 || /[\x00-\x1f]/.test(data.nombre)))
                    || (data.role !== undefined && !matrix.roles.some(r => r.id === data.role && r.id !== "client")))
                  throw new IdentityError("invalid_request");
                const mode = await membership.current(tx);
                const [existing] = mode === '1' ? [] : await tx.query("SELECT is_guest FROM identities WHERE user_id=$1 FOR UPDATE", [data.plane_user_id]);
                if (mode === '1' ? await membership.resolve(data.plane_user_id, null, tx, true, mode) === true : existing?.is_guest)
                  throw new IdentityError("invalid_user");
              }
              if (!mfa) return;
              let userId = null, subject = null;
              if (["enlazar", "adoptar"].includes(order) && data.issuer === mfa.issuer) {
                userId = data.plane_user_id; subject = data.subject;
              } else if (order === "activar") {
                userId = data.user_id;
                subject = (await tx.query("SELECT subject FROM oiksys_identities WHERE issuer=$1 AND user_id=$2", [mfa.issuer, userId]))[0]?.subject;
              }
              if (!userId || !subject) return;
              const currentRole = (await tx.query("SELECT role FROM role_assignments WHERE user_id=$1", [userId]))[0]?.role ?? null;
              const role = order === "enlazar" && data.role !== undefined ? data.role : currentRole;
              if (await mfa.required(tx, userId, role, await settings.values(tx))) {
                if (!mfa.gateway) throw new OAuthError(503, "iam_unavailable");
                const response = await mfa.gateway.send("grupo-mfa", { subject, opcional: false });
                if (response?.ok !== true) throw new OAuthError(503, "iam_unavailable");
              }
            },
            after: async (tx, order, data, result) => {
              if (result && ["desactivar", "deshacer-adopcion", "activar"].includes(order)) {
                const id = order === "deshacer-adopcion" ? data.plane_user_id : data.user_id;
                const [person] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [id]);
                await new SessionStore({ db: tx, key: config.key, now }).revokePerson(id, person.plane_user_id);
                if (!SERVICES.plane && invitations && order === "desactivar") suspension = await invitations.suspend(tx, id, identity.id);
              }
              if (order === "enlazar") {
                const userId = result.id;
                await tx.run("INSERT INTO identities (user_id,name,is_guest) VALUES ($1,$2,false) ON CONFLICT (user_id) DO NOTHING",
                  [userId, (data.nombre ?? "").trim()]);
                const mode = await membership.current(tx);
                if (mode === '1' ? await membership.resolve(userId, null, tx, true, mode) === true
                  : (await tx.query("SELECT is_guest FROM identities WHERE user_id=$1 FOR UPDATE", [userId]))[0]?.is_guest)
                  throw new IdentityError("invalid_user");
                if (data.role !== undefined) {
                  const [previous] = await tx.query("SELECT role FROM role_assignments WHERE user_id=$1 FOR UPDATE", [userId]);
                  if (previous?.role !== data.role) {
                    await tx.run(`INSERT INTO role_assignments (user_id,role,confirmed_by,updated_at) VALUES ($1,$2,$3,$4)
                      ON CONFLICT (user_id) DO UPDATE SET role=excluded.role,confirmed_by=excluded.confirmed_by,updated_at=excluded.updated_at`,
                    [userId, data.role, identity.id, now()]);
                    await tx.run("INSERT INTO role_audit (actor_id,target_id,previous_role,new_role,confirmed_at) VALUES ($1,$2,$3,$4,$5)",
                      [identity.id, userId, previous?.role ?? null, data.role, now()]);
                  }
                }
              }
              const userId = ["enlazar", "crear", "adoptar"].includes(order) ? result?.id : order === "activar" ? data.user_id : null;
              if (userId && mfa) await mfa.queue(tx, userId);
            },
          };
          // With the Plane link: that of the people touched, before and after the order already confirmed; the
          // difference is created or withdrawn in Plane. If Plane fails, the order is still done and the answer says
          // so; the kit that fills in links (src/auth-oidc/plane-links.mjs comparar) finds and corrects what is
          // missing.
          const touched = config.planeLink && await planeLinkPeople(body);
          const before = touched && await planeLinks(touched);
          let result;
          try { result = await identities.administer(body?.orden, body, identity.id, authorized, sync); }
          catch (error) {
            if (!(error instanceof IdentityError || error instanceof InvitationError && error.code === "forbidden")) throw error;
            return json(res, error.code === "forbidden" ? 403 : 400, { error: { code: error.code } });
          }
          if (suspension) await invitations.process(suspension);
          if (!touched) return json(res, 200, { orden: body?.orden, resultado: result });
          const after = await planeLinks(new Set([...touched, ...await planeLinkPeople(body)]));
          const plane = await applyPlaneLinks(config.planeLink.client, diffPlaneLinks(before, after));
          for (const r of plane) if (!r.ok) console.warn(JSON.stringify({ event: "plane_link_failed", op: r.op, user_id: r.user_id, error: r.error }));
          return json(res, 200, { orden: body?.orden, resultado: result, plane });
        }
        // Registry of clients (oiksys.client-registry.v1). The writes check the actor's membership, role, session
        // and anchor again inside their transaction, under bff.ajustes.
        const registryPath = path.match(/^\/api\/admin\/client-registry(?:\/([^/]+)(\/plane-links)?)?$/);
        if (registryPath) {
          const [, clientId, links] = registryPath;
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          const allowed = !clientId ? ["GET", "POST"] : links ? ["GET"] : ["PATCH"];
          if (!allowed.includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          // currentActor reads membership again (team or client now, not at the start of the request).
          const authorized = async tx => Boolean(await currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))));
          try {
            if (req.method === "GET") return json(res, 200, clientId ? await registry.history(clientId) : await registry.list());
            const body = await requestBody(req);
            if (req.method === "POST") {
              const { line, ...fields } = body ?? {};
              const first = line === undefined ? undefined : (tx, id, at) => cards.firstLine(tx, { identity, planeKnown: session.planeIdentity === true }, id, at, line);
              return json(res, 201, { ...await registry.create(identity.id, fields, authorized, undefined, first), schema_version: "oiksys.client-registry.cliente.v1" });
            }
            return json(res, 200, { ...await registry.update(identity.id, clientId, body, authorized), schema_version: "oiksys.client-registry.cliente.v1" });
          } catch (error) {
            if (error instanceof ContextError) return json(res, error.status === 400 ? 400 : 403, { error: { code: "client_line" } });
            if (!(error instanceof RegistryError)) throw error;
            return json(res, error.status, { error: { code: error.code }, ...error.extra });
          }
        }
        if (path === "/api/admin/mfa") {
          if (!mfa) throw new OAuthError(404, "not_found");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (req.method === "GET") return json(res, 200, { schema_version: "oiksys.mfa.v1", required_people: await mfa.people() });
          if (req.method !== "PUT") throw new OAuthError(405, "method_not_allowed");
          const body = await requestBody(req);
          const authorized = tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
          const result = await mfa.setPerson(identity, body?.user_id, body?.required, authorized);
          return json(res, result.status, result.body);
        }
        const adoptedResendPath = path.match(/^\/api\/admin\/adopted-enrollments(?:\/([0-9a-f-]+)\/resend)?$/);
        if (adoptedResendPath) {
          if (!adoptedResends) throw new OAuthError(404, "not_found");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (!provedSecondFactor(session)) throw new OAuthError(403, "mfa_required");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const [, personId] = adoptedResendPath;
          if ((!personId && req.method !== "GET") || (personId && req.method !== "POST"))
            throw new OAuthError(405, "method_not_allowed");
          try {
            if (!personId) return json(res, 200, { schema_version: "oiksys.adopted-enrollments.v1", people: await adoptedResends.list() });
            const body = await requestBody(req);
            if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).length !== 1 || !("request_id" in body))
              throw new AdoptedResendError(400, "invalid_request");
            const authorized = async tx => await currentActor(tx, roles, identity, session.id, now(),
              () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })))
              && roles.mayManage(tx, identity.id, { people: [personId] });
            await adoptedResends.resend(identity, personId, body.request_id, authorized);
            return json(res, 202, { ok: true });
          } catch (error) {
            if (!(error instanceof AdoptedResendError)) throw error;
            return json(res, error.status, { error: { code: error.code } });
          }
        }
        const invitationPath = path.match(/^\/api\/admin\/invitations(?:\/([0-9a-f-]+)\/(resend|cancel|retry))?$/);
        if (invitationPath) {
          if (!invitations) throw new OAuthError(404, "not_found");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (!provedSecondFactor(session)) throw new OAuthError(403, "mfa_required");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const [, invitationId, action] = invitationPath;
          if ((!invitationId && !["GET", "POST"].includes(req.method)) || (invitationId && req.method !== "POST"))
            throw new OAuthError(405, "method_not_allowed");
          const authorized = tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
          try {
            if (req.method === "GET") return json(res, 200, { schema_version: "oiksys.invitaciones.v1", invitations: await invitations.list() });
            if (!invitationId) return json(res, 202, await invitations.create(identity, await requestBody(req), authorized));
            if (action === "resend") await invitations.resend(identity, invitationId, authorized);
            else if (action === "retry") await invitations.retry(identity, invitationId, authorized);
            else await invitations.cancel(identity, invitationId, authorized);
            return json(res, 202, { ok: true });
          } catch (error) {
            if (!(error instanceof InvitationError)) throw error;
            return json(res, error.status, { error: { code: error.code, ...(error.field ? { field: error.field } : {}) } });
          }
        }
        if (path === "/api/admin/membership") {
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (req.method === 'GET') {
            const admins = await roles.adminRoles();
            return json(res, 200, { people: (await membership.list()).map(row => ({
              user_id: row.user_id, name: holdsAddress(row.name) ? '' : row.name, is_owner: membership.owners.has(row.user_id),
              ...(row.member_type === "client" && row.role ? { stored_role: row.role } : {}),
              owner_only: membership.owners.has(row.user_id) || admins.includes(row.role), member_type: row.member_type })) });
          }
          if (req.method !== 'PUT') throw new OAuthError(405, 'method_not_allowed');
          const body = await requestBody(req);
          const authorized = async tx => await currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })))
            && roles.mayManage(tx, identity.id, { people: [body.user_id] });
          const beforeChange = async (tx, userId, before, after) => {
            if (mfa) {
              if (after === 'team') {
                const [assigned] = await tx.query('SELECT role FROM role_assignments WHERE user_id=$1', [userId]);
                if (await mfa.required(tx, userId, assigned?.role ?? null, await settings.values(tx))) await mfa.beforeRequired(tx, userId);
              }
              await mfa.queue(tx, userId);
            }
          };
          const afterChange = async (tx, userId, before, after) => {
            if (before !== 'team' || after !== 'client') return;
            const [user] = await tx.query("SELECT plane_user_id FROM oiksys_users WHERE id=$1", [userId]);
            await forgetPerson(tx, [userId, user?.plane_user_id]);
          };
          const result = await membership.change(identity, body?.user_id, body?.member_type, authorized, now, beforeChange, afterChange);
          return json(res, result.status, result.body);
        }
        if (path === "/api/admin/roles") {
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (req.method === "GET") return json(res, 200, { schema_version: "oiksys.roles.v1", users: await roles.list(identity) });
          if (req.method === "PUT") {
            const body = await requestBody(req);
            const authorized = tx => currentActor(tx, roles, identity, session.id, now(),
              () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
            const result = await roles.confirm(identity, body?.user_id, body?.role, authorized);
            return json(res, result.status, result.body);
          }
        }
        // Guest clients apart, for the tab Clientes of the panel (oiksys.clients.v1).
        if (path === "/api/admin/clients") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          return json(res, 200, { schema_version: "oiksys.clients.v1", clients: await roles.clients(identity) });
        }
        if (path === "/api/admin/csp-informes") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          return json(res, 200, cspReports.read());
        }
        // The log of the panel, read-only (oiksys.audit.v1).
        if (path === "/api/admin/audit") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          const query = auditQuery(url.search);
          if (!query) throw new OAuthError(400, "invalid_request");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          return json(res, 200, await auditLog(db, query));
        }
        // A minimal directory for the screen Personas (oiksys.people.v1): no proposals or flags.
        if (path === "/api/admin/people") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          return json(res, 200, { schema_version: "oiksys.people.v1", users: await roles.directory(identity) });
        }
        if (path === "/api/admin/whatsapp-binding") {
          if (!whatsapp) throw new OAuthError(404, "not_found");
          if (!identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          res.setHeader("Cache-Control", "no-store");
          if (req.method === "GET") {
            const people = await db.query(`SELECT u.id AS person_id, coalesce(i.name,'') AS name, b.binding_id,b.state,b.version,b.last_four
              FROM oiksys_users u LEFT JOIN identities i ON i.user_id=u.id
              LEFT JOIN whatsapp_bindings b ON b.person_id=u.id AND b.state <> 'revoked'
              WHERE u.status='active' AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=u.id) ORDER BY i.name,u.id`);
            return json(res, 200, { people });
          }
          if (req.method !== "POST") throw new OAuthError(405, "method_not_allowed");
          const input = await requestBody(req, 1024);
          if (!input || !UUID.test(input.person_id ?? '') || !['enroll','confirm','revoke'].includes(input.action)) throw new OAuthError(400, 'invalid_request');
          // The phone of somebody speaks as them: whoever administers changes it only for the people they may manage.
          const authorized = async tx => await currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })))
            && roles.mayManage(tx, identity.id, { people: [input.person_id] });
          if (input.action === 'enroll') {
            if (typeof input.sender !== 'string' || !/^\+[1-9][0-9]{7,14}$/.test(input.sender)) throw new OAuthError(400, 'invalid_request');
            const result = await whatsapp.enroll(input.person_id, identity.id, input.sender, authorized);
            if (!result) throw new OAuthError(403, 'forbidden');
          } else if (input.action === 'confirm') {
            if (!UUID.test(input.binding_id ?? '') || !Number.isSafeInteger(input.version) || input.version < 1) throw new OAuthError(400, 'invalid_request');
            if (!await whatsapp.confirm(input.person_id, identity.id, input.binding_id, input.version, authorized)) throw new OAuthError(403, 'forbidden');
          } else if (!await whatsapp.revoke(input.person_id, identity.id, authorized, true)) throw new OAuthError(403, 'forbidden');
          return json(res, 200, { ok: true });
        }
        if (path === "/api/whatsapp-binding") {
          if (!whatsapp) throw new OAuthError(404, "not_found");
          if (identity.is_guest || !(session.tokens.provider === OIDC || session.tokens.oidc)) throw new OAuthError(403, 'forbidden');
          res.setHeader("Cache-Control", "no-store");
          if (req.method === 'GET') return json(res, 200, await whatsapp.status(identity.id));
          if (req.method !== 'POST') throw new OAuthError(405, 'method_not_allowed');
          const input = await requestBody(req, 1024);
          if (!input || !['opt_in','revoke'].includes(input.action)) throw new OAuthError(400, 'invalid_request');
          const authorized = async tx => {
            const [live] = await tx.query('SELECT 1 FROM sessions WHERE id=$1 AND expires>$2 FOR SHARE', [session.id, now()]);
            const mode = await membership.current(tx);
            const [legacy] = await tx.query('SELECT is_guest FROM identities WHERE user_id=$1 FOR SHARE', [identity.id]);
            const guest = await membership.resolve(identity.id, legacy ? Boolean(legacy.is_guest) : null, tx, true, mode);
            return !!live && guest === false && await anchorHolds(session.tokens, new IdentityMap({ db: tx, now }));
          };
          if (input.action === 'opt_in') {
            if (!UUID.test(input.binding_id ?? '') || !Number.isSafeInteger(input.version) || input.version < 1) throw new OAuthError(400, 'invalid_request');
            if (!await whatsapp.optIn(identity.id, input.binding_id, input.version, authorized)) throw new OAuthError(403, 'forbidden');
          } else if (!await whatsapp.revoke(identity.id, identity.id, authorized)) throw new OAuthError(403, 'forbidden');
          return json(res, 200, { ok: true });
        }
        // Settings of the platform for the Administration panel (oiksys.config.v1).
        if (path === "/api/admin/config") {
          if (!["GET", "PUT"].includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          const authorized = tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
          const result = req.method === "GET" ? await settings.read(identity) : await settings.update(identity, await requestBody(req), authorized);
          const team = handedIn ? { state: "on" } : config.toolsOff;
          return json(res, result.status, req.method === "GET" && result.status === 200 && team ? { ...result.body, team_tools: team } : result.body);
        }
        // Notices of Eventos in Inicio: only the clients this person may read, checked now. Off, 404.
        if (path === "/api/inicio/avisos") {
          if (!config.events) throw new OAuthError(404, "not_found");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (!see("home") || identity.is_guest) throw new OAuthError(403, "section_forbidden");
          try { return json(res, 200, await events.home(identity.id)); }
          catch { throw new OAuthError(503, "unavailable"); }
        }
        // State of Jev's reading for the panel (oiksys.jev-lectura.v1): read-only, only whoever administers. The
        // switches are changed through /api/admin/config (group «jev»), with their audit.
        if (path === "/api/admin/jev") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const result = await jev.read(identity);
          return json(res, result.status, result.body);
        }
        // Access by role×section, editable from the panel (oiksys.access.v1).
        if (path === "/api/admin/access") {
          if (!["GET", "PUT"].includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (req.method === "GET") { const result = await sectionAccess.read(identity); return json(res, result.status, result.body); }
          const body = await requestBody(req);
          const result = await sectionAccess.update(identity, body, tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))));
          return json(res, result.status, result.body);
        }
        // Each person's permissions by app, client and action, from the panel (oiksys.permisos.v1).
        if (path === "/api/admin/permisos") {
          if (!["GET", "PUT"].includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          if (req.method === "GET") { const result = await permissions.read(identity, publishedTools); return json(res, result.status, result.body); }
          const body = await requestBody(req, 262144);
          const result = await permissions.update(identity, body, tx => currentActor(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))), publishedTools);
          return json(res, result.status, result.body);
        }
        // What waits in Inicio of the tools that have been handed in, for each person (oiksys-handed-in.v1).
        if (path === TURN) {
          if (!handedIn) throw new OAuthError(404, "not_found");
          if (identity.is_guest !== false || session.tokens.provider === "sonda") throw new OAuthError(403, "forbidden");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, await handedIn.turn(identity));
        }
        if (drafts && path === "/api/bff/v1/private-pages") {
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const list = await drafts.list(session);
          if (!list) throw new OAuthError(404, "not_found");
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, 200, list);
        }
        if (drafts && path.startsWith("/api/bff/v1/private-pages/")) {
          if (req.method === "DELETE") {
            const [, id, revision] = /^([a-f0-9-]+)\/([a-f0-9-]+)$/.exec(path.slice("/api/bff/v1/private-pages/".length)) ?? [];
            if (url.search || !id || !await drafts.erase(session, id, revision)) throw new OAuthError(404, "not_found");
            return json(res, 200, { deleted: true });
          }
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          const answer = await drafts.answer(session, path, url.search, req.headers["x-private-draft-view"], req.headers["x-private-draft-offer"]);
          if (!answer) throw new OAuthError(404, "not_found");
          res.setHeader("Cache-Control", "private, no-store");
          return json(res, answer.status, answer.body);
        }
        // What a version reads while it is tried as an invented person: only invented answers, and only for whoever administers.
        const invented = inventedRoute(path);
        if (invented) {
          if (!handedIn) throw new OAuthError(404, "not_found");
          if (identity.is_guest !== false || !identity.can_manage_roles) throw new OAuthError(403, "forbidden");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          const tried = await handedIn.trial(invented.digest);
          if (!tried) throw new OAuthError(404, "not_found");
          res.setHeader("Cache-Control", "private, no-store");
          const answer = inventedAnswer({ ...invented, manifest: tried.manifest, catalogue: await currentBoxCatalogue(), search: url.search, now: new Date(now()) });
          return json(res, answer.status, answer.body);
        }
        // With which organisation of GitHub they arrive. Only an owner connects it or takes it away (oiksys-handed-in.v1).
        if (connectionRoute(path)) {
          if (url.search) throw new OAuthError(400, "invalid_request");
          res.setHeader("Cache-Control", "no-store");
          const result = await handleConnection(toolConnection, session, identity, { path, method: req.method, body: () => requestBody(req),
            authorized: tx => currentActor(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))) });
          return json(res, result.status, result.body);
        }
        // The tools the team has handed in: seeing them, looking again, publishing one and returning it (oiksys-handed-in.v1).
        if (handedInRoute(path)) {
          if (url.search) throw new OAuthError(400, "invalid_request");
          res.setHeader("Cache-Control", "no-store");
          const result = await handleHandedIn(handedIn, identity, { path, method: req.method, body: () => requestBody(req),
            authorized: tx => currentActor(tx, roles, identity, session.id, now(), () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now }))) });
          return json(res, result.status, result.body);
        }
        if (path === "/api/views/v1" || path.startsWith("/api/views/v1/")) {
          if (identity.is_guest !== false) throw new OAuthError(403, "forbidden");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const route = path.slice("/api/views/v1".length);
          const match = route.match(/^\/([^/]+)(\/copy)?$/);
          const methods = route === "" || route === "/" ? ["GET", "POST"] : route === "/active" ? ["GET", "PUT"]
            : route === "/catalogue" ? ["GET"] : route === "/defaults" ? ["PUT"]
            : match ? (match[2] ? ["POST"] : ["PUT", "DELETE"]) : [];
          if (!methods.length) throw new OAuthError(404, "not_found");
          if (!methods.includes(req.method)) throw new OAuthError(405, "method_not_allowed");
          const toolsFor = async (person, tx) => {
            if (!publishedTools) return [];
            if (tx) await publishedTools.registry.lock(tx);
            return (await usableTools(person, session, { includeId: true, tx })).map(m => ({ id: m.id, title: m.titulo, path: m.ruta }));
          };
          const tools = req.method === "GET" ? await toolsFor(identity) : toolsFor;
          const authorized = tx => currentPerson(tx, roles, identity, session.id, now(),
            () => anchorHolds(session.tokens, new IdentityMap({ db: tx, now })));
          const body = ["POST", "PUT"].includes(req.method) ? await requestBody(req, 16384) : null;
          let result;
          if (route === "/catalogue") result = await views.catalogueFor(identity, tools);
          else if (route === "/active") result = req.method === "GET" ? await views.active(identity, tools) : await views.choose(identity, body, authorized, tools);
          else if (route === "/defaults") result = await views.setDefaults(identity, body, authorized);
          else if (route === "" || route === "/") result = req.method === "GET" ? await views.list(identity, tools) : await views.create(identity, body, authorized, tools);
          else if (match[2]) result = await views.copy(identity, match[1], authorized, tools);
          else result = req.method === "PUT" ? await views.update(identity, match[1], body, authorized, tools) : await views.remove(identity, match[1], authorized, tools);
          return json(res, result.status, result.body);
        }
        const actionRoute = /^\/api\/herramientas\/v1\/([^/]+)\/acciones\/(vista-previa|confirmar)$/.exec(path);
        if (actionRoute) {
          res.setHeader('Cache-Control', 'private, no-store');
          if (!actionsEnabled) return json(res, 404, { error: { code: 'not_found' } });
          if (req.method !== 'POST') return json(res, 405, { error: { code: 'method_not_allowed' } });
          if (url.search || identity.is_guest || session.tokens.provider === 'sonda') return json(res, 403, { error: { code: 'caja_revocada' } });
          try {
            const input = await requestBody(req, 128 * 1024);
            const args = { person: identity, session, name: actionRoute[1], input, req, res };
            const result = actionRoute[2] === 'vista-previa' ? await teamActions.preview(args) : await teamActions.confirm(args);
            return json(res, 200, result);
          } catch (error) {
            const allowed = ['invalid_request', 'caja_revocada', 'caja_desactualizada', 'caja_demasiadas', 'vista_previa_desactualizada',
              'vista_previa_caducada', 'idempotencia_en_conflicto', 'no_aplicada', 'resultado_incierto', 'respuesta_invalida', 'unavailable'];
            return json(res, allowed.includes(error.code) ? error.status : 503, { error: { code: allowed.includes(error.code) ? error.code : 'unavailable' } });
          }
        }
        // The menu «Herramientas»: the published ones this person may use (level and permission of the panel).
        if (path === "/api/herramientas/v1") {
          if (!publishedTools) throw new OAuthError(404, "not_found");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const allowed = await usableTools(identity, session, { includeId: true });
          const editable = new Set(handedIn && identity.is_guest === false && session.tokens.provider !== "sonda" && allowed.length
            ? (await db.query("SELECT DISTINCT tool_id FROM tool_bundles WHERE tool_id = ANY($1) AND source_commit IS NOT NULL", [allowed.map(tool => tool.id)])).map(row => row.tool_id) : []);
          const body = JSON.stringify({ schema_version: "oiksys-herramientas.menu.v1", herramientas: allowed.map(({ id, ...tool }) =>
            editable.has(id) ? { ...tool, edicion: true } : tool) });
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          if (conditionalEtag(req, res, body)) return;
          return res.writeHead(200, { "content-type": "application/json; charset=utf-8" }).end(body);
        }
        const editTool = path.match(/^\/api\/herramientas\/v1\/([a-z][a-z0-9-]{1,30}[a-z0-9])\/edicion$/)?.[1];
        if (editTool !== undefined) {
          if (!handedIn || session.tokens.provider === "sonda") throw new OAuthError(404, "not_found");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          const version = url.searchParams.get("version");
          if (url.search && (url.searchParams.size !== 1 || !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(version))) throw new OAuthError(400, "invalid_request");
          const plan = await handedIn.edit(editTool, identity, version, manifest => mayUse(identity, manifest, toolPermission));
          if (!plan) throw new OAuthError(404, "not_found");
          res.setHeader("Cache-Control", "private, no-store");
          res.setHeader("Content-Disposition", `attachment; filename="${editTool}-${version ?? plan.published.version}.json"`);
          return json(res, 200, plan);
        }
        // May whoever is looking use this tool now, and in which version? The relay asks before each read, so that
        // withdrawing the permission or publishing another version also cuts off a box already open. What they may not:
        // 404.
        const requestedTool = path.match(/^\/api\/herramientas\/v1\/([^/]+)$/)?.[1];
        if (requestedTool !== undefined) {
          if (!publishedTools) throw new OAuthError(404, "not_found");
          if (req.method !== "GET") throw new OAuthError(405, "method_not_allowed");
          if (url.search) throw new OAuthError(400, "invalid_request");
          const active = await publishedTools.active(requestedTool);
          if (!active || !await mayUse(identity, active.manifest, toolPermission)) throw new OAuthError(404, "not_found");
          res.setHeader("Cache-Control", "no-store");
          return json(res, 200, { schema_version: "oiksys-herramientas.acceso.v1", id: active.manifest.id, nombre: active.manifest.nombre, version: active.manifest.version });
        }
        if (SERVICES.plane && (["/api/sections/studio", "/api/sections/results", "/api/sections/planner"].includes(path) ||
            path === "/api/sections/studio/format-approvals")) return json(res, 410, { error: { code: "section_retired" } });
        if (path === "/api/sections/today" && req.method === "GET" && SERVICES.plane)
          return json(res, 410, { error: { code: "section_retired", replacement: "/api/sections/plan" } });
        const section = path.match(/^\/api\/sections\/(paid|inbox|notifications|notices|plan)$/)?.[1];
        if (section && req.method === "GET") {
          if (!SERVICES.plane) throw new OAuthError(404, "not_found");
          if (!see(HOME.includes(section) ? "home" : section)) throw new OAuthError(403, "section_forbidden");
          if ([OIDC, "emergency"].includes(session.tokens.provider)) {
            if (identity.is_guest) throw new OAuthError(403, "section_forbidden");
            return json(res, 409, { error: { code: "plane_link_required", ...(identities && session.tokens.provider === OIDC && session.planeConnectable === true ? { connect: "/auth/plane/connect" } : {}) } });
          }
          const params = sectionParams(section, url.searchParams);
          const areas = section === "plan" ? planAreas(department=>see(department)) : null;
          if(areas)params.areas=areas.join(",");
          if (!cache.enabled(path)) {
            const value = await oauth.section(section, session.tokens, config.workspace, params);
            if (areas) checkedPlan(value, config.workspace, areas);
            return json(res, 200, section === "notices" ? noticesFor(value, department => see(department)) : value);
          }
          const version = await db.query(`SELECT
            (SELECT count(*) FROM permisos_cambios) AS permissions,
            (SELECT revision FROM oiksys_client_registry) AS registry,
            (SELECT count(*) FROM settings_audit) AS settings`);
          let result;
          try { result = await cache.read({ method: req.method, url, person: identity.id, session: session.id,
            role: identity.role, guest: identity.is_guest, version: [version, levels], headers: () => res.getHeaders() }, async () => {
            const value = await oauth.section(section, session.tokens, config.workspace, params);
            if (areas) checkedPlan(value, config.workspace, areas);
            return { status: 200, body: section === "notices" ? noticesFor(value, department => see(department)) : value };
          }); } catch (error) { timing?.entries.push("cache;desc=miss"); throw error; }
          if (result.cache && timing) { timing.entries.push(`cache;desc=${result.cache}`); timing.cache = result.cache; }
          return json(res, result.status, result.body);
        }
        throw new OAuthError(404, "not_found");
      }
      const enM = path.match(/^\/m\/([^/]*)(\/.*)?$/);
      const openOwn = drafts && config.draftClients && req.method === "POST" && enM?.[1].startsWith("~draft-") && enM[2] === "/";
      if (!openOwn && !["GET", "HEAD"].includes(req.method)) throw new OAuthError(405, "method_not_allowed");
      if ((publishedTools || drafts) && (enM || path === "/m")) return await serveTool(req, res, url, enM?.[1] ?? "", enM?.[2] ?? "");
      // It is decided on the path already normalized: «/x/..%2Froles.json» is «/roles.json».
      const clean = posix.normalize(path), local = await store.get(cookies(req).get(COOKIE)), live = Boolean(local && local.expires > now());
      const portalPage = !extname(clean) || extname(clean) === ".html", home = clean === "/" || clean === "/index.html";
      // /next/ is the entry page without a session and Inicio with one.
      const frame = frameRoute(clean, { live, search: url.search });
      if (frame?.status) return await errorPage(req, res, 404);
      if (frame?.location) return res.writeHead(302, { location: frame.location }).end();
      // The usual addresses of the pages, which people keep in bookmarks, lead to them. Decided on the request target as
      // it was written, before decoding and normalising: «/x/../noticias/» or «/noticias%2f» are not addresses of the
      // table and go on as before.
      const written = (req.url ?? "").split("?", 1)[0];
      const usual = home ? FRAME_ROOT + url.search : frame || written !== clean ? null : usualLocation(written, url.search);
      if (usual) return res.writeHead(302, { location: usual, "cache-control": "no-store" }).end();
      const session = live && portalPage && await pageSession(req, res);
      if (clean === "/pendiente/" && session) {
        const location = notices && session.user.is_guest === false && (session.tokens.provider === OIDC || session.tokens.oidc)
          ? await notices.destination(session.user.id) : FRAME_ROOT;
        return res.writeHead(302, { location, "cache-control": "private, no-store" }).end();
      }
      // The frame around a page of a module is asked by its script, which is told how it is and not sent anywhere.
      if (clean === MODULE_FRAME && (!session || session.user.is_guest)) return res.writeHead(session ? 403 : 401).end();
      if (!live || (portalPage && !session)) {
        if (frame) {
          // Without a session, or when checking it has just ended it: the entry page, which brings the person back.
          const entry = frameRoute(clean, { live: false, search: url.search });
          if (entry.location) return res.writeHead(302, { location: entry.location }).end();
          return await staticFile(req, res, entry.file);
        }
        // The internal paths of the BFF are not pages: without their configuration, they still do not exist.
        if (clean.startsWith("/internal/")) return res.writeHead(404).end("No encontrado");
        if (portalPage) {
          const next = safeNext(clean);
          return res.writeHead(302, { location: next ? "/?" + new URLSearchParams({ next }) : "/" }).end();
        }
        if (TEAM_DATA.test(clean) || !ENTRY_ASSET.test(clean)) return res.writeHead(401).end();
        return await staticFile(req, res, clean);
      }
      // With an OIDC session, a private file (what gives 401 with no session) returns to the map like an API: a
      // removal, and switching the own login off, already count on the first request, also with HEAD and Range.
      // With the clients switched off, a guest reads no private files (guides, videos…), by HEAD or Range
      // neither, and who a guest is gets decided with the current identity: authenticating asks Plane and updates
      // identities, so whoever has just become a guest does not read even the first file. Public styles and scripts
      // stay available to display the notice.
      if (!portalPage && (TEAM_DATA.test(clean) || !ENTRY_ASSET.test(clean))) {
        const closed = (await settings.values())["clientes.pueden_entrar"] !== true;
        if (local.tokens.provider === OIDC || local.tokens.provider === "emergency" || closed) {
          const session = await authenticated(req, res);
          if (closed && session.user.is_guest) return res.writeHead(403).end();
        } else if (local.tokens.oidc) await anchored(local, res);
      }
      // Choosing the HTML before painting avoids loading internal menus and readers for the guest.
      if (portalPage) {
        if ((clean === "/equipo" || clean.startsWith("/equipo/")) && !session.user.can_manage_roles)
          return await errorPage(req, res, 403);
        const deniedModule = clean.match(/^\/_shell\/sin-acceso\/([^/]+)(?:\/index\.html|\/)?$/)?.[1];
        if (session.user.is_guest) return await staticFile(req, res, Object.hasOwn(IDENTITY_MODULES, deniedModule ?? "") ? `/next/invitado/sin-acceso/${deniedModule}/` : "/next/invitado/");
        return await staticFile(req, res, clean, TEAM_DATA.test(clean), session);
      }
      return await staticFile(req, res, clean, TEAM_DATA.test(clean));
    } catch (error) {
      const status = error instanceof OAuthError && [400, 401, 403, 404, 405, 409, 413, 415, 429, 503].includes(error.status) ? error.status : 503;
      if (problemRoute && !res.headersSent) {
        const [code, reason] = ({ 401: [401, "authentication_required"], 403: [403, "forbidden"],
          400: [422, "invalid_request"], 415: [422, "invalid_request"], 413: [413, "too_large"] })[status] ?? [503, "unavailable"];
        return json(res, code, problemError(code, reason).body);
      }
      // Never log the URL/query, cookies, Basic, bearer, bodies or messages of the issuer.
      // A sign-in that another tab replaced, that waited longer than FLOW_TTL or that the accounts service did not answer
      // ends on the sign-in page, which says to press «Entrar» again. Not over an open session: that address would show
      // the home page of somebody else.
      if (!res.headersSent && signInOpen && !SERVICES.plane && [400, 401, 503].includes(status) && req.method === "GET"
          && req.url.split("?")[0] === "/auth/oidc/callback" && !await store.get(cookies(req).get(COOKIE)).catch(() => true))
        return res.writeHead(303, { location: "/?aviso=entrada-sin-acabar" }).end();
      if (!res.headersSent && error instanceof OAuthError && NAMED_REASONS[error.code] === status) json(res, status, { error: { code: error.code } });
      else if (!res.headersSent && status === 409) json(res, status, { error: { code: error.code === "read_limit" ? "read_limit" : "read_conflict" } });
      else if (!res.headersSent) json(res, status, { error: status === 401 ? "authentication_required" : status === 403 ? "forbidden" : "request_failed" });
      else res.end();
    } finally {
      if (consent) appReads.granting.delete(consent);
    }
    }).catch(error => {
      // Last resort: nothing a request does may reach the process as an unhandled rejection.
      reportUnexpected("request", error);
      if (res.headersSent || res.writableEnded) return res.destroy();
      res.writeHead(500, { "cache-control": "private, no-store" }).end();
    });
  });
  // The pruning of the notices of Eventos goes here, without looking at the flag: when it is off, what was received
  // earlier expires after 30 days too.
  const timer = setTimer(() => { flushRevocations().catch(() => {}); invitations?.drain().catch(() => {}); adoptedResends?.drain().catch(() => {}); if (mfa?.gateway) mfa.drain().catch(() => {});
    pruneDrafts(db, now()).catch(() => {});
    notices?.drain().catch(() => {}); requests.prune().catch(() => {}); proposedTexts.prune().catch(() => {}); appReads?.left.prune().catch(() => {});
    changes?.prune().catch(() => {}); changes?.follow().catch(() => {});
    events.prune().catch(() => {}); teamActions?.recoverPending().catch(() => {}); homeTimes.tick(); company.catchUp().catch(() => {}); if (consentStore) { consentStore.expireUnassigned().catch(() => {}); consentStore.scrubTerminals().catch(() => {}); } }, 30_000).unref();
  // What somebody had said yes to goes on when the portal opens again.
  server.once("listening", () => { problems.prune().catch(() => {}); changes?.follow().catch(() => {}); });
  server.on("close", () => { clearTimer(timer); homeTimes.close(); company.close();
    Promise.resolve(changes?.close()).catch(() => {}).then(() => { if (!injected) db.close().catch(() => {}); }); });
  Object.defineProperty(server, "noun", { get: () => company.live().noun });
  return Object.assign(server, { db, company, pageFor, membershipReady, sessionStore: store, roleStore: roles, permisosStore: permissions, flushRevocations, notices });
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.umask(0o077);
  loadConfig().then(async config => {
    const collector = config.tools && process.env.OIKSYS_TOOL_SERVICES === "1" ? (await import("./tool-services.mjs")).toolServices : null;
    const server = createBffServer(config, { collector });
    // It does not listen with a schema older than its own: the migrations go first, with `node src/db.mjs migrar`.
    if (!await ready(server.db) || !await server.membershipReady) { await server.db.close(); throw new Error("schema"); }
    installLastResort();
    server.listen(config.port, config.host, () => console.log("OikSys portal ready"));
    // `oiksys company` saves from another process (deploy/server/company.mjs).
    setInterval(() => server.company.catchUp().catch(() => {}), 3000).unref();
    const stop = () => server.close(() => process.exit(0));
    process.on("SIGTERM", stop); process.on("SIGINT", stop);
  }).catch(() => { console.error("OikSys could not start: check its settings and private files"); process.exitCode = 1; });
}
