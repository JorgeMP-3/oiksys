# Identity of the modules

Contract between the BFF, the proxy and the modules (#142). The structure was first recorded in oiksys#86.

## Header: `oiksys.forward-auth.v1`

The [standalone installation](../install.md) has no upstream modules. The proxy forwards `/equipo/`
to the portal. The portal checks the session and the right to manage roles before serving the
administration page. Deactivation acts directly on the local identity map. No module identity is
issued and the proxy publishes no internal listener.

Caddy removes `X-Oiksys-*` and the external identity headers before `forward_auth`.
In `/api/crm/servicio/v1/*`, the internal proxy sets `X-Oiksys-Origen-IP` to the direct IP of the socket, not to a header of the client.
The GET subrequest to `/internal/auth/v1/verify` keeps the original cookie, Origin and CSRF, and sets `X-Oiksys-Module`
from the path, and `X-Forwarded-Method` and `X-Forwarded-Uri` to the real method and path.
The BFF authenticates with its session and asks `/nexo/me`; it does not authenticate with the header it receives.

[Installation applications](../one-file-per-module.md) add team-only audiences when signing is configured.
Each uses its own ID and the path in its manifest, including for its API. An API-only application has no page route.
Verify and `/me` check a current grant and an eligible role, including on assertion reuse. An installed application
receives no legacy Plane projects. Its `clientes` lists active registry clients in its `leer` scope and is empty
without a per-client read action. The service checks its specific action and client independently.

The first allowed list is **`anuncios`, `tableros`, `equipo`, `crm`, `issues`** (#205, #263, #280). The proxy assigns
`anuncios` to `/anuncios/*` and `/api/anuncios/*`, `tableros` to `/tableros/*` and `/api/tableros/*`, `equipo` to
`/equipo/*` and `/api/equipo/*`, `crm` to `/crm/*` and `/api/crm/*`, and `issues` (Incidencias) to `/issues/*` and
`/api/issues/*` (also the roots with no final slash). It first removes any external `X-Oiksys-Module`.
The BFF requires an allowed module **and** the matching path before it signs; `aud` is that module.
`verify` ignores the query that Caddy's subrequest keeps: only `X-Forwarded-Uri` sets the public path. `/me` still
refuses queries; none of them chooses a subject or permissions.
`createIdentitySigner`/`loadIdentitySigner` accept policies from configuration such as
`modules: {anuncios:["team"], tableros:["team"]}`, with names and types validated and no wildcards.
Each module declares the types of person it admits. The BFF answers 403 to a type that is not admitted, before it issues
an assertion or reaches the module. The module must check `member_type` too.
Extending the list needs the same path in Caddy and the matching peers in the BFF; no request extends it. Each consumer
verifies only its own audience.

Success is **204**, `Cache-Control: private, no-store` and **`X-Oiksys-Identity: <JWT>`**.
Caddy copies only that header to the module and removes Cookie/Authorization before the upstream.
Only the GET with the **exact original** URI `/api/<module>/salud` is exempt: capitals, double slashes, a query or
encoded segments do not get around forward-auth. Ingestion between services is dealt with in the separate listener.
The JWT is not returned to the browser or logged. There is no bypass for read or MCP tokens.

| JWT | Value / validation |
| --- | --- |
| Protected header | `alg=RS256`, `typ=oiksys.identity.v1+jwt`, the `kid` of the installed key. RSA of at least 2048 bits; refuse any other algorithm, type or key. |
| `iss`, `aud`, `sub` | `https://oiksys.example`, the allowed module set by the proxy (`anuncios`, `tableros`, `equipo`, `crm` or `issues`), the stable native UUID of the person. The consumer refuses the audience of another module. |
| `member_type` | `team` or `client`. Until the planned transition below, `client` = a guest with role **5 of the workspace**; the other valid native roles (10, 15, 20) give `team`. It does not come from the role of the project or from the BFF's display role. An unknown role → 503. Added within v1. |
| `email`, `email_verified`, `language` | `null`, `false`, `es`. `/nexo/me` gives no profile yet; it is not deduced from the browser or the domain. |
| `authorization_version` | Hexadecimal SHA256 of the normalized snapshot of the person and the clients they can read. An opaque reference, not a permission chosen by the client. |
| `iat`, `nbf`, `exp` | Whole Unix seconds; `nbf=iat`. At most 15 s from the start of the query to the source, with no tolerance that extends the expiry. Refuse a future or expired one. |
| `jti` | A random UUID for each assertion. It carries no list of clients and no Plane/OAuth tokens. |
| `canal`, `herramienta` | Optional and always paired: `canal: "herramienta"` and the tool UUID. They identify the tool that proposed an action and grant no permission. A client identity is accepted only for an attempt-bound recovery query, never for an apply. |
| `intento` | Optional UUID of the confirmed team action attempt, present only with `canal: "herramienta"`. It binds recovery to that unfinished attempt, independently of the original session. |

The Python verifier of Anuncios must fix the algorithm, issuer, audience, type and public key, and check the types and
time limits besides the signature. `createIdentitySigner().jwk` exports only the public key (`kty/n/e/kid/alg/use`), to
be mounted apart in the module. There is no discovery chosen by the JWT. Whoever operates the installation supplies the
permanent private key, outside the repository; `loadIdentitySigner` requires its own regular file, private and with no
symlink. The tests generate theirs. To rotate, publish the old and the new public JWK together for a time.

## Reading: `oiksys.identity.v1`

`GET /internal/identity/v1/me`, over the authorized internal network, receives `X-Oiksys-Identity`. The modules ask for
it at **`http://proxy:8081/internal/identity/v1/me`** (#164), which reaches the active slot of the BFF; they never know
the IP of a slot. On the public listener it is still 404.

**For `/me` the valid assertion (`aud` of the module, ≤15 s) and the restriction of peers by `isInternalRequest` are
enough; it carries no further service credential.** It only reveals the snapshot of the person of that request. The
future `/clients/{id}/members`, with no human assertion, does need a service credential of the module, limited to its
directory; it is not implemented.

| Field | Value |
| --- | --- |
| `schema_version` | `oiksys.identity.v1` |
| `user` | `{id, member_type:"team"\|"client", email:null, email_verified:false, language:"es"}`. The policy of each module is applied before this snapshot is created. |
| `clients` | **Deprecated** by the planned transition below; retained unchanged until retirement. The full list, sorted and with no duplicates, of `{id:UUID, level:"read"}`, from the visible projects of `/nexo/me`. No Plane role becomes `edit/admin`. |
| `capabilities` | `{manage_people: bool, see_clients: bool}`. Added within v1 (#205, oiksys#128). `manage_people` equals the BFF's `can_manage_roles`: the owners and the roles of `administran.roles`. It is part of the hash of `authorization_version`. It is also checked on each use against what is in force in the BFF's database (#225): `me` lowers it to `false` as soon as it is withdrawn, with the same assertion, and never raises it; `verify` does not reuse an assertion whose capability is no longer the current one and issues another. `see_clients` (#225) equals `manage_people && personas.incluir_clientes` in force: it says whether that person may be sent the guest clients of the directory, and follows the same rules, so a change of the setting counts on the next request in both directions. Equipo requires it for the directory, the removals and what comes from Plane; no module deduces it from `clients` or from the Plane role. |
| `authorization_version` | Exactly that of the JWT. |
| `valid_until` | RFC3339 date in UTC, equal to `exp`. |

The module applies the filter by client before it reads any data; a client that is not theirs or does not exist → 404.
The JSON comes from the snapshot of the original exchange, not from a `user_id` or scope supplied by the module.
It is kept briefly in `identity_snapshots`, in the same database as the sessions (PostgreSQL, shared by the two
instances of the BFF); signing out or the expiry of the session invalidates its reading at once. Expired snapshots are
deleted on the way into these paths. After 15 s the session and the source must be checked again; an expired cache is
not extended because Plane is down. There is no mail directory here.
The BFF reuses the same assertion and snapshot per session and module until `min(valid_until, exp)`, without signing
another or extending the expiry. Concurrent requests share the read of Plane in progress; each use checks the active
local session, and Origin/CSRF where they apply. A revocation in Plane is seen on renewal (15 s at most); signing out is
immediate. The expired cache is removed; a source that is down after the expiry gives 503.
Modules must not turn `read` into a permission to edit because they hold an assertion.

`401`: invalid session or assertion. `403`: module/path or Origin/CSRF denied. `404`: peer not authorized. `400`:
parameters or format not allowed. `405`: a method other than GET. `503`: source or state unavailable. JSON
`{"error":{"code":"…"}}`, private/no-store and with no diagnostic data.
For a module page (`GET` or `HEAD` with a safe local return path), `verify` returns a private, no-store 302 to
sign-in with that path in `next` when the session is missing or ends during verification. API calls keep the 401.

The `verify` 403 of the `agente` audience has one distinct code, `second_factor_required` (#1544; approved for Hermes's
panel only, oiksys#977): only on Hermes's panel (`/agentes/hermes`, `/agentes/hermes/*`), only when the session
lacks the proof of the second factor that the panel asks, and only if that person holds `agente · administrar`. A request
for a page (GET or HEAD whose `Sec-Fetch-Mode` is `navigate` or whose `Accept` names `text/html`, the rule of «sin acceso»)
gets the same 403 as a small HTML page without scripts that reads «Completa el segundo factor para entrar», with
`Cache-Control: private, no-store` and its own restrictive CSP; any other request gets the usual shape,
`{"error":{"code":"second_factor_required"}}`. The proxy's `forward_auth` hands either to the browser unchanged. Every other
403 stays `forbidden`, ordinary Agentes (`/agentes/*` outside Hermes, `/api/agentes/*`) included, and `/me` never uses it.
A 503 does not become a login, and these modules do not decide to end a session because of it.

## Planned additive transition: BFF identity and clients

Cut 1 changes the authority without breaking v1. The existing fields and old response shape remain valid during migration; this section describes planned behavior, not a deployment. The portal record precedes this contract change.

- `GET /api/admin/membership` adds `is_owner` to each person. The panel omits the guest option for configured owners.
  `PUT /api/admin/membership` refuses `member_type: "client"` for any configured owner (400 `invalid_membership`),
  including changes made by another administrator. A failed refresh cannot invalidate the result of a confirmed update.
- `member_type` retains its `team` / `client` values in the JWT and `user`. The BFF stores each person's classification, managed and audited in Administración. With `OIKSYS_BFF_MIEMBRO_LOCAL=1`, it is authoritative for module admission and the guest exclusion in `oiksys.permisos.v1`. An unclassified person is not represented as `team` or silently classified: deny team features and reject identity issuance with 403 until an administrator classifies them. A classification change applies on the next request, including existing sessions: `verify` must not reuse a stale assertion or snapshot; `/me` rejects an already issued assertion whose classification no longer matches. This overrides the 15-second reuse rule above for membership changes. Seed once from current values, compare before and after, and resolve every unexplained change before switching. The database migration is additive.
- Add optional `clientes: [{id: "cl_…", nivel: "read"}]` to `/me`. For the mapped audience application, include only active clients in [the registry](oiksys-client-registry-v1.md) for which the person has `leer` in [the panel](oiksys-permisos-v1.md); resolve grants using that contract's bridge. Unknown or archived clients are excluded, including under `*`. An empty grant gives an empty list; guests have no grants under permissions v1. Sort by ID without duplicates. `nivel` grants no edit or admin action: each destination API still checks its own action and scope. No Plane call is needed to build the list.
- Audience mapping for `clientes`: `anuncios` → `anuncios`, `crm` → `crm`, `tableros` → `tableros`. For `equipo`, `issues` and `eventos` there is no corresponding client-scoped application: in state `1` emit `clientes: []` without querying an unsupported application; in `0` and `sombra` omit the field as for all audiences. This empty list does not alter module admission or the consumer's own authorization. Other audiences have no implicit mapping and follow the same empty/omitted rule until an additive mapping is specified.
- `clients` remains unchanged: Plane project UUIDs with `level: "read"`. It is **deprecated**, not removed or reinterpreted; old consumers and the old response shape remain supported. A `cl_` is never a Plane UUID. Plane work retains the explicit `plane_user_id` link and Plane's native authorization. With both flags at `1`, an active Authentik-only person classified locally as team receives `member_type: "team"`, the granted `clientes` for a mapped audience and an empty legacy `clients`, without connecting Plane.
- `OIKSYS_BFF_MIEMBRO_LOCAL`: `0` (default) serves current classification without local shadow computation; `sombra` computes and compares local classification but serves the current result; `1` serves local classification. In `sombra`, record comparison failures and block activation; a shadow-only failure never changes the served response. In `1`, unreadable required classification data fails closed. Roll back with the flag.
- `OIKSYS_BFF_CLIENTES_PANEL`: `0` (default) omits `clientes` and does not compute it; `sombra` computes and compares it but omits it; `1` emits it alongside `clients`. In `sombra`, record computation or comparison failures and block activation; a shadow-only failure never changes the served response. In `1`, unreadable required permissions or registry data fails closed for mapped audiences. Compare using the explicit registry mapping, reporting per-person counts only for each side and for clients missing from the other, including unresolved mappings. Review and explain all differences before `1`; unexplained differences and comparison failures block switching. Roll back with the flag. Compatibility and shadow checks precede activation; no new value widens a permission.

### Consumer migration and retirement

Owners and code references are from the Plane dependency inventory; cuts are the migration order in #883, not claims of completed work. Each owner verifies old and new shapes in #887.

| Consumer | Owner | Cut / action |
| --- | --- | --- |
| Anuncios (identity reader) | Módulos | 2: move client reads to `cl_`; audit elevated-level checks separately. |
| CRM (list) | Módulos | 2: panel and registry list; retain per-action checks. |
| Tableros | Módulos | 2: migrate and verify in its own repository. |
| Shell ([client selector](../../public/shell.js#L531)) and Webs ([picker](../../public/webs.js#L112)) | Plataforma | 3: migrate selectors and Webs authorization. |
| Administración / Equipo ([picker](../../modulos/equipo/web/admin-model.js#L423)) | Plataforma | 3: use active registry clients; retain Plane member integration separately. |
| Issues (identity) | Módulos | 1D: verify compatibility and membership; inventory found no Plane-list authorization to migrate. |
| Eventos (identity) | Plataforma | 1D: verify compatibility and membership; already uses panel-scoped lists. |
| `/m/` tools and capabilities ([admission](../../src/herramientas.mjs#L125)) | Catálogo | 1D compatibility; 3 audit each capability's panel and `cl_` scope. |

Retire `clients` only after every consumer has accepted the additive shape, migrated any UUID-list use to `clientes` or its own panel-scoped registry lookup, and its owner has recorded a retirement date and confirmed the migration. Consumers with no list dependency still require compatibility verification. Removal is a separately reviewed contract change, not automatic at flag activation.

## The person, for a removal in Equipo

`GET /internal/identity/v1/people/{user_id}` is an internal read for Equipo, which checks the removal and the link
before it asks for the deactivation in Plane. It only accepts the peer `equipo` with a current assertion `aud=equipo`
whose session is still active and which keeps `manage_people`; a guest is only given with `see_clients`. The proxy
passes on the assertion and determines the peer from the direct connection. It accepts no query parameters or other
methods. If the identity or the database fails, it fails closed.

The answer, with no name or address, has `schema_version: "oiksys.identity.persona.v1"`, `user_id`, `status` (`active`
or `disabled`), `plane_user_id` and `plane_link_generation`. The last two are UUIDs or both `null`. A target that does
not exist or is not visible gives 404; an invalid assertion, 401; no capability, 403. It removes nobody and brings no
logic of Equipo into the BFF.

## Probe of the key: `GET /internal/identity/v1/sonda`

It lets a deployment kit check, with nobody's session, that the JWK published among the modules' keys is that of the key
that **the process of the active BFF** has loaded. It answers `204` with `X-Oiksys-Identity`: an assertion signed with
that key and its `kid`, with `aud=oiksys-sonda`, a random `sub` and `jti`, `email` `null`, **no `member_type` or
roles**, a fixed `authorization_version` and **5 s** of life.

- **Only from inside the BFF's container** (`127.0.0.1`/`::1`, with `docker exec`). From any other address, the proxy
  and the modules included, `404`, as if it did not exist. Neither listener of the proxy forwards it (`/internal/*` is
  404 on the public one and the internal one only passes `/me`). Another method, `405`; with a query, `400`.
- **It authorizes nothing:** no module has that audience (the signer does not start if a module is called
  `oiksys-sonda`), and `/me` refuses it with `401`. It reads no sessions, database or Plane, and leaves no trace.
- Whoever uses it verifies it with the module's verifier, changing **only** the expected audience.

## Optional hook in the BFF

`createIdentityHandler({sessions, signer, authenticate, isInternalRequest, now})` returns `async (req,res) → boolean`:
`true` means that the request was answered. `authenticate(req,res)` must return the checked native session (`id`,
`csrf`, `user.id`, `user.projects`), reusing the authentication of the BFF. `isInternalRequest(req, purpose)` must allow
only the peer of the proxy (`proxy`) or the peers of the module named by the validated audience (`anuncios` or
`tableros`); it is required, with no permissive fallback. A peer of another module cannot exchange that assertion. The
public perimeter denies `/internal/*`.

The BFF makes that call before its public router, reusing `authenticated()`. **With no modules configured, the handler
and its table of snapshots are not created, no identity key is opened and those paths are not enabled.** The existing
login, session, roles and paths keep their behaviour.

The installation supplies the signing key and the proxy peer. Built-in audiences require an explicit policy
and peer. Each [installed application](../one-file-per-module.md) gets a team-only policy and defaults to
its ID as the DNS peer. Removing its key or folder disables it on restart. The portal reports and ignores
stale policies and peer overrides for applications outside the active catalogue.

| Setting | Content |
| --- | --- |
| `OIKSYS_IDENTITY_MODULES` | JSON of policies: `{"anuncios":["team"],"tableros":["team"],"equipo":["team"],"crm":["team"],"issues":["team"]}`. Absent, empty or `{}` enables no built-in audience. |
| `OIKSYS_IDENTITY_KEY_FILE`, `OIKSYS_IDENTITY_KID` | Path of an external private RSA key and its identifier; the modules receive only the matching public JWK. |
| `OIKSYS_IDENTITY_PEERS` | JSON with `proxy`, the enabled built-ins and any application peer overrides, each with a non-empty list of specific IPs or container names (`proxy`, `anuncios-a`, `anuncios-b`…). No CIDR, wildcards, URLs or listening IP. |

The peers are checked against `socket.remoteAddress`, normalizing mapped IPv4 and IPv6; a normalized IP or a name cannot
belong to more than one purpose (proxy or module). `X-Forwarded-For`, Host and other headers grant no trust. **The only
exception (#164):** `X-Oiksys-Peer`, which only the internal listener of the proxy sets after deleting the incoming one,
is believed only if the socket is a `proxy` peer; then the module's list is applied to that IP. With another socket it is
ignored and the socket decides. The names are resolved with Docker's DNS and a cache of 5 s; a stopped slot does not
resolve, and that is normal, but if nothing matches and some name does not resolve, the answer is 503: a failure to
resolve never allows. Incomplete or invalid data stop the BFF from starting with identity enabled. The private key is
loaded at the start and stays out of logs, browser and repository.

Do not activate this proxy against a BFF that does not have the hook yet.

## Transport from the BFF to the Plane MCP

With the portal and the MCP on different machines, the BFF reaches the MCP over the private network. `OAuthClient` keeps
the fixed internal authority **`http://plane-mcp:8000`** and its list of allowed paths; the MCP requires
**`Host: plane-mcp:8000`** in its internal readers and does not accept `X-Forwarded-Host` instead. That transport must
connect to that destination keeping that Host, with no destination chosen by the browser, no redirects and no public
fallback. The public OAuth issuer, resource and callbacks stay the same. Setting it up is part of each installation's
deployment.

The MCP principal is the OikSys person in `sub`; a Plane UUID is never an MCP principal. See [oiksys.mcp-person.v1](oiksys-mcp-person-v1.md).

## Full module audiences (B2)

When `OIKSYS_BFF_HERRAMIENTAS_B2=1`, the proxy checks `/api/m/<nombre>/*` with the BFF, except the exact URI `GET /api/m/<nombre>/salud`. The BFF resolves the active published B2 and checks the same publication level and panel grant on its immutable UUID as `/m/<nombre>/` before issuing `aud: herramienta:<uuid>`. Guests receive 403, a missing publication or grant 404, and unreadable permissions or registry 503. Mutating requests use the ordinary origin and CSRF checks. The audience must be configured in `OIKSYS_IDENTITY_B2_PEERS`, a JSON object mapping each UUID to its own array of peer IPs or names; an unconfigured audience is denied. Peers cannot overlap other purposes.

For this audience, `/internal/identity/v1/me` returns the normal snapshot with `clients: []` and `clientes` always present. For `alcance: cliente`, `clientes` is the sorted, deduplicated active OikSys client IDs granted `leer` in the manifest's `clientes_de` application; the BFF reads the panel and client registry regardless of `OIKSYS_BFF_CLIENTES_PANEL`. For `persona` or `herramienta`, `clientes` is empty. An unreadable manifest, registry or panel is 503. The BFF takes the application from the published manifest, never the request.

## Personal-token assertions (additive)

With `OIKSYS_BFF_TOKEN_PERSONAL=1`, a team person's read through
`/api/kit/v1/capacidades/<id>/<version>` may carry an assertion with the additional claim
`canal: "token_personal"`. Its snapshot is bound to the personal token, never to a browser session. Its expiry is
at most 15 seconds and never after the personal token expires. `/internal/identity/v1/me` rechecks the token and the
person on every call, so revocation, expiry or disabling the person invalidates an already issued assertion.
`clients` is empty; `clientes` comes from the panel and registry for the audience. Owners continue to enforce their
own permissions. This exception does not admit tokens at any other route. See
`oiksys.personal-token.v1`.
Creation and use require both local membership and panel client modes to be `1`; otherwise they return
`503 token_no_disponible` and existing token-bound assertions cannot resolve. Activation also requires each catalogue
owner to authorize using `clientes`.

`bff.my-pieces` needs the viewer's Plane session, which a personal token does not carry. Its kit broker returns
`503 plane_session_required`; the shell-session route remains available.

## Own accounts in an installation without Plane

When `installation.plane` is omitted, the own OIDC login must be open. The BFF enforces local membership and panel client scopes. A verified issuer and subject must resolve to an active, previously linked account. Successful login may add a display name to the directory. It never grants team membership. Administrators still need MFA. Setup of the first owner is an [offline operation](../without-plane.md#first-sign-in) on a fresh directory, outside the authentication routes.

An emergency sign-in uses the same live membership as a regular request. Issuing a link, redeeming it and using
the resulting session each require an active team administrator. The command only reads the current membership mode.
It never changes the installation or falls back to the old guest flag when local membership is required.

The current `local_membership` row is authoritative on each request. Only `team` can use team permissions. `client` is a guest. A missing row keeps the guest landing page and gives no module assertion, role grants, tools or client data, even for an owner identifier. The permissions API keeps its unknown value for that person. A missing or unreadable local membership mode fails closed. An old Plane identity or project list is never a fallback in this mode.

`/auth/session` keeps `user.plane_role: null`, `user.projects: []`, `plane_connected: false` and `plane_connectable: false`. See the [installation flags](oiksys-frame-v1.md#installations-with-optional-services). A configured Plane that is unreachable or has no link for a particular person retains its original v1 semantics. Local accounts can be invited or deactivated with the existing administration APIs. Plane-specific identity orders are unavailable here.
