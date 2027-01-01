# Which check protects each operation

What the portal's server asks before it answers, and the test that proves it. Read in `src/` on 2026-12-25. Two tests keep it true: `tests/openapi-bff.test.mjs` fails if an operation of [`openapi/bff.v1.json`](../openapi/bff.v1.json) has no row here or a row has no operation, and `tests/capability-scope.test.mjs` tries the checks with invented people against the real server.

It covers this server only. A module checks again by itself, with the [permissions](contracts/oiksys-permisos-v1.md) of the person.

## What every request meets first

1. **The address.** Only the portal's own name, or `localhost`, is answered, except in the doors for other services. Vista serves only a retirement notice.
2. **The session.** Everything under `/api/` needs one. The person is read again on every request: that their sign-in is still linked and active, whether they are of the team or a guest, and their role. A session that is no longer valid is closed (401).
3. **The second factor.** With an OikSys sign-in, whoever administers and did not prove it gets 403 everywhere. A session that comes only from Plane, or from the emergency link, carries no proof, and is only refused where it says so below.
4. **Writes** also need the portal's `Origin` and the token of that same session in `X-CSRF-Token` (403).
5. **Guests** get 403 in all of `/api/` unless «Los clientes pueden entrar» is on.
6. **The session of an automatic check** (`src/identity/probe.mjs`) only reaches the addresses it was created for.

Without a session there are only the sign-in, the reports of the content policy, the reads with a personal key, and the doors for other services. Each one is below.

## The checks

| Check | What it asks | Where |
|---|---|---|
| **Administrator** | A role that administers, or being an owner. Never a guest | `can_manage_roles`, `src/roles.mjs` |
| **Administrator, again** | The same inside the transaction that writes, with the session, the team and the sign-in as they are at that moment. Whoever loses any of them while the request is on its way writes nothing | `currentActor`, `src/access.mjs` |
| **Team** | A person of the team, not a guest | `is_guest === false` in the route |
| **Own data** | Team, and the answer is made only from the person of the session. No parameter names another person | the route |
| **Section** | The role sees that section of the menu, as set in Administración. If that cannot be read, as the installation says | `canSee`, `src/roles.mjs` |
| **Tool** | The tool is published for that person, and Administración lets them use it. A guest, never | `mayUse`, `src/tools.mjs` |
| **Service** | The connection comes from the internal proxy, with the key of a service that has the scope of that door. From anywhere else the door does not exist (404) | `authenticatedService`, `src/permissions.mjs` |

If a permission on a client, an application or a tool cannot be read, the answer is 503, never a yes.

## Operations of the catalogue

«scope» is `tests/capability-scope.test.mjs`. It proves, for each capability of the catalogue, who is refused and who passes. It also proves that every operation under `/api/admin/` gives 401 without a session and 403 to a person of the team who does not administer and to a guest. The other names are files of `tests/`.

### Administración

All need **administrator**, and every write **administrator, again**. Only an **owner** manages other administrators'
accounts, invitations, roles or grants. This includes an administrator changing their own access. See
[`administrator-boundary`](../tests/administrator-boundary.test.mjs).

| Operation | What it adds | Proved in |
|---|---|---|
| `GET /api/admin/handed-in`, `POST /api/admin/handed-in/look`, `POST /api/admin/handed-in/publish`, `POST /api/admin/handed-in/return`, `POST /api/admin/handed-in/withdraw`, `GET /api/admin/handed-in/{digest}` | Only whoever administers; publishing for administrator roles, and withdrawing what one of them has, only an owner | `handed-in` |
| `GET /api/admin/handed-in/connection`, `POST /api/admin/handed-in/connection/begin`, `POST /api/admin/handed-in/connection/finish`, `POST /api/admin/handed-in/connection/disconnect` | Whoever administers sees whether GitHub is connected. Only an owner connects or disconnects it, with origin and CSRF, and the owner is read again under the lock of the settings | `handed-in` |
| `GET /api/admin/access`, `PUT /api/admin/access` | Only owners change section access for roles that administer | scope, `access` |
| `GET /api/admin/config`, `PUT /api/admin/config` | Only owners change `administran.roles` | scope, `bff-oauth` |
| `GET /api/admin/permisos`, `PUT /api/admin/permisos` | Only owners change administrator templates or exceptions, including tools and removing an exception. Other administrators can add to a company agent only what they can read in that application | scope, `permissions`, `permissions-tools`, `permissions-bridge` |
| `GET /api/admin/client-registry`, `POST /api/admin/client-registry`, `PATCH /api/admin/client-registry/{id}`, `GET /api/admin/client-registry/{id}/plane-links` | A first Plane link that adds a client to a company agent follows the same rule | scope, `clients`, `bff-oauth`, `administrator-boundary` |
| `GET /api/admin/roles`, `PUT /api/admin/roles` | Only owners assign or remove administrator roles or change the role of an owner | scope, `bff-oauth` |
| `GET /api/admin/membership`, `PUT /api/admin/membership` | An owner cannot become a guest | scope, `membership` |
| `GET /api/admin/people`, `GET /api/admin/clients` | Names, never addresses | scope, `bff-oauth` |
| `GET /api/admin/audit`, `GET /api/admin/csp-informes`, `GET /api/admin/jev` | Read only | scope, `bff-oauth`, `jev` |
| `GET /api/admin/departures`, `POST /api/admin/departures` | Live administrator session. Plane also requires the administrator’s current account and a signed check. A project requires current Tareas read access to that client | `departures`, `project-departures` |
| `GET /api/admin/identities`, `POST /api/admin/identities` | Nobody can disable or unlink themselves or an owner. Only an owner links the account of an owner. Only host recovery can reclaim a missing first owner link | scope, `bff-oidc`, `without-plane`, `account-recovery` |
| `GET /api/admin/mfa`, `PUT /api/admin/mfa` | | scope, `mfa-sync` |
| `GET /api/company/v1`, `PUT /api/company/v1`, `POST /api/company/v1/back` | Whoever administers, checked again under the settings lock | `bff-oidc`, `company-store` |
| `GET /api/admin/invitations`, `POST /api/admin/invitations`, `POST /api/admin/invitations/{id}/resend`, `POST /api/admin/invitations/{id}/cancel`, `POST /api/admin/invitations/{id}/retry` | An OikSys sign-in that proved the second factor. A session that comes only from Plane is not enough | scope, `bff-oidc` |
| `GET /api/admin/adopted-enrollments`, `POST /api/admin/adopted-enrollments/{id}/resend` | The same as the invitations | scope, `bff-oidc` |
| `GET /api/admin/whatsapp-binding`, `POST /api/admin/whatsapp-binding` | The person still has to accept it | scope, `bff-oidc`, `whatsapp-bindings` |
| `GET /api/admin/personal-tokens`, `DELETE /api/admin/personal-tokens/{id}` | | scope, `personal-tokens` |
| `GET /api/admin/agents`, `DELETE /api/admin/agents/{id}` | Who ended whose is written before the connector is asked | `agents` |

### For each person

| Operation | Check | Proved in |
|---|---|---|
| `GET /api/bff/v1/my-permissions`, `GET /api/bff/v1/my-tools`, `GET /api/bff/v1/my-pieces` | **Own data** | scope |
| `GET /api/bff/v1/my-name`, `GET /api/bff/v1/my-team` | **Own data**: their own name, and the names of whom they can ask in the portal about a client that they read, by the rule of `request-areas`. Whoever administers gets the whole team, as in Administración | scope, `my-team` |
| `GET /api/bff/v1/profile-permissions` | **Own data**, team sessions only. Explains granted actions from the same snapshot with the visible names of the writers of personal exceptions. No probes or tool capability | `capabilities` |
| `GET /api/bff/v1/my-contacts` | **Own data**. The contacts of the active clients in the same snapshot as the visibility check of each card, with no tool or agent access | `client-card` |
| `GET /api/bff/v1/archived-clients` | **Administration**. Only a team member allowed to manage roles can read registry and audit information here | `client-card` |
| `GET /api/bff/v1/my-clients` | **Own data**: the active clients the person reaches through `clientes · leer`, `anuncios · leer`, `crm · leer` or the project of the client in Plane. It grants nothing: each module checks again | scope, `my-clients`, `without-plane` |
| `GET /api/bff/v1/clientes` | **Team**, and only the clients of `anuncios · leer` | scope |
| `GET /api/bff/v1/administrators` | **Team**. Ten names at most, nothing else | `administrators` |
| `GET /api/bff/v1/my-arrival` | **Own data**, for the team and not the probe of a tool: in one's first seven days, the name of who invited one and of who gave one each client that one sees now | `my-arrival` |
| `GET /api/bff/v1/people` | **Team**, and not the probe of a tool. Only the names of the identifiers that are asked for, 60 at most. A guest is absent | `peopleOf` |
| `GET /api/bff/v1/buscar` | **Team**. Clients as above (with Plane, `clientes`, otherwise `my-clients`), tools the person may use, and answers only with both `clientes · leer` and `context · leer` for the same active client | `search`, `search-answers`, `without-plane` |
| `GET /api/capacidades/v1` | **Team**, and only what their permissions let them read | `capabilities` |
| `GET /api/herramientas/v1/{nombre}/edicion` | **Tool**. Team member with use of this tool or an administrator. Only an administrator can choose a past publication | `handed-in` |
| `GET /api/herramientas/v1`, `GET /api/herramientas/v1/{nombre}` | **Tool**. One the person may not use is 404 | `tools`, `permissions-tools` |
| `GET /api/problems/v1`, `GET /api/problems/v1/home` | Team sessions see their own problems. Current administrators also see the team's problems | `problems-server` |
| `GET /api/problems/v1/{id}`, `GET /api/problems/v1/{id}/pictures/{message}.png` | The author or a current administrator. The picture must belong to this conversation | `problems-server` |
| `POST /api/problems/v1`, `POST /api/problems/v1/{id}/messages` | Any team member may report. Only the author or a current administrator can reply, solve or reopen | `problems-server` |
| `POST /api/problems/v1/{id}/seen` | Only the author can advance the read position | `problems-server` |
| `POST /api/problems/v1/{id}/delete` | Administrators or the author while nobody else has replied | `problems-server` |
| `PATCH /api/profile` | The person of the session, and only their proposal of role and department. It gives neither. Not for guests | `profile-http` |
| `GET /api/bff/v1/work-notices`, `PUT /api/bff/v1/work-notices` | A team member signed in with their own account, only their own mail preference. The write checks the session again, Origin and CSRF | `work-notices` |
| `GET /api/whatsapp-binding`, `POST /api/whatsapp-binding` | **Own data**, with an OikSys sign-in, checked again when writing | `bff-oidc` |
| `GET /api/bff/v1/personal-tokens`, `DELETE /api/bff/v1/personal-tokens/{id}` | **Own data** | `personal-tokens` |
| `PUT /api/bff/v1/agents/{id}/reads/{stamp}`, `DELETE /api/bff/v1/agents/{id}/reads/{stamp}` | Own session, origin and CSRF. Allow one declared read for this connection or withdrawal | `agents` |
| `PUT /api/bff/v1/agents/{id}/proposals/{stamp}`, `DELETE /api/bff/v1/agents/{id}/proposals/{stamp}` | Own session, origin and CSRF. Separate consent per proposal type and connection | `agents` |
| `GET /api/bff/v1/proposal-card` | Own team session only. Retained proposals of this person, with every client still in sight, including sources and mail contacts. No administrative override | `mail-replies`, `first-letter`, `proposals-tasks`, `agent-reads` |
| `GET /api/bff/v1/proposals` | **Own data**: the lists that one's own agents prepared. One that waits is only there while every client, permission and consent it needs is live. Of one that was approved, nothing of a client that the person no longer has | `proposals-company` |
| `GET /api/bff/v1/left-waiting`, `POST /api/bff/v1/left-waiting` | **Own data**, for the team: what one's own agent left in Inicio because it waits for their answer, while the line that left it and the one that read it are allowed and its person still has that program. Nobody else reads it or takes it away, not even whoever administers | `left-waiting`, `left-channel` |
| `POST /api/bff/v1/proposals` | Own session, origin and CSRF. The yes asks for all of it again, and for what was on the screen. Taking it back is of the same person, before it begins | `proposals-company`, `proposals-tasks` |
| `GET /api/bff/v1/unsent`, `PUT /api/bff/v1/unsent` | **Own data**: what one has written over what waits for oneself, and has not sent. Writing asks for the own session, origin and CSRF. Only what can still be sent is given or kept: a change of one's own that waits, and a question that one still reaches. Not for a guest, an agent or whoever administers. It sends nothing and decides nothing | `unsent`, `unsent-questions` |
| `GET /api/bff/v1/agents`, `DELETE /api/bff/v1/agents/{id}` | **Own data**. The connector refuses one that is not of that person | `agents` |
| `GET /api/bff/v1/agents/claude.mcpb` | Team session and current `mcp · leer`. Only the installation's address, no access | `agents` |
| `GET /api/bff/v1/clients/{client}/colleagues` | **Team**, with `clientes · leer` and `context · leer` on this active client. Only the [other current readers](contracts/oiksys-context-v1.md#who-else-sees-a-client) | `context` |
| `GET /api/bff/v1/clients/{client}/context`, `PUT /api/bff/v1/clients/{client}/context/{id}`, `POST /api/bff/v1/clients/{client}/context/{id}/confirm`, `DELETE /api/bff/v1/clients/{client}/context/{id}` | **Team**, with `clientes · leer` and `context · leer` on that client. Writing, confirming and deleting ask for more, again inside the transaction ([who may](contracts/oiksys-context-v1.md#who-may)) | `context` |
| `GET /api/bff/v1/proposed-texts`, `GET /api/bff/v1/clients/{client}/proposed-texts`, `POST /api/bff/v1/clients/{client}/proposed-texts/{id}/keep`, `DELETE /api/bff/v1/clients/{client}/proposed-texts/{id}` | **Own data**, for the team: only what one's own agents proposed, with the two permissions to read that client. Keeping one asks for `context · editar` too, again inside the transaction ([who may](contracts/oiksys-proposed-texts-v1.md#who-may)) | `proposed-texts` |
| `GET /api/bff/v1/clients/{client}/sharing`, `PUT /api/bff/v1/clients/{client}/sharing` | **Team**, administering permissions and seeing the client. A write checks the actor and target again under the permission lock. [Only this client](contracts/oiksys-client-card-v1.md#giving-a-person-this-client-from-its-page) | `client-sharing` |
| `GET /api/bff/v1/clients/{client}/card`, `GET /api/bff/v1/clients/{client}/logo/{id}.png` | **Team**, and that client among [the ones they see](contracts/oiksys-bff-my-clients-v1.md) now. Each picture asks again | `client-card` |
| `PUT /api/bff/v1/clients/{client}/card`, `PUT /api/bff/v1/clients/{client}/contacts/{id}`, `DELETE /api/bff/v1/clients/{client}/contacts/{id}` | **Team**, seeing that client, with `context · leer` and `context · editar` on it, again inside the transaction ([who may](contracts/oiksys-client-card-v1.md#who-may)) | `client-card` |
| `GET /api/bff/v1/my-photo`, `PUT /api/bff/v1/my-photo`, `DELETE /api/bff/v1/my-photo` | **Own data**, for the team | `photos` |
| `GET /api/bff/v1/people/{person}/photo/{id}.png` | **Team**, and only while the person of the photo is of the team too | `photos` |
| `GET /api/bff/v1/context-changes` | **Own data**, for the team: the texts that this person wrote and somebody else changed, only of the clients where they have the two permissions of the row above now | `context` |
| `GET /api/bff/v1/context-unconfirmed` | **Team**: the texts that nobody has confirmed as they are now, only of the clients where they have the two permissions to read and `context · confirmar` now | `context` |
| `GET /api/bff/v1/agent-reads` | **Own data**: what one's own agents have read, asked for and proposed, only of the clients that the person may read now, in the context or in each application, and what is of the person and of no client | `agent-reads` |
| `GET /api/admin/agent-reads` | **Whoever administers**: what everybody's agents have read, asked for and proposed, only of the clients that they may read now, in the context or in each application | `agent-reads` |
| `GET /api/bff/v1/handed-in` | **Team**: what was returned to them; what has arrived, only for whoever administers | `handed-in` |
| `GET /api/bff/v1/private-pages` | Private drafts open and an active session. Only the author's own pages | `private-pages` |
| `DELETE /api/bff/v1/private-pages/{id}/{revision}` | Author session, origin, CSRF and current working revision | `private-pages` |
| `GET /api/bff/v1/private-pages/{id}` | Author and displayed version. The portal can also check an offer or personal view | `private-pages` |
| `GET /api/bff/v1/private-pages/{id}/{version}/{person}/{capability}` | Same author and exact displayed version. Three reads with invented people or, after the author presses, limited to what the writing connection can read now | `private-pages` |
| `GET /api/bff/v1/handed-in/{digest}/{person}/{capability}` | **Only whoever administers**, and it answers nothing real: the invented reads of a trial as an invented person | `handed-in` |
| `GET /api/bff/v1/clients/{client}/request-areas`, `GET /api/bff/v1/requests`, `GET /api/bff/v1/requests/{id}`, `PUT /api/bff/v1/requests/{id}`, `DELETE /api/bff/v1/requests/{id}`, `PUT /api/bff/v1/requests/{id}/draft`, `DELETE /api/bff/v1/requests/{id}/draft`, `PUT /api/bff/v1/requests/{id}/messages/{message}`, `DELETE /api/bff/v1/requests/{id}/messages/{message}`, `POST /api/bff/v1/requests/{id}/seen`, `POST /api/bff/v1/requests/{id}/opened`, `POST /api/bff/v1/requests/{id}/approve` | **Team**, with `clientes · leer` and `context · leer` on that client. Then being who asked, or of the area that was asked with `context · editar` or `context · confirmar`, again inside the transaction. [One that an agent prepared](contracts/oiksys-requests-v1.md#a-question-that-waits-for-its-person) is only of its person until they send it, and [a message that an agent prepared](contracts/oiksys-requests-v1.md#the-conversation) too. «Visto» is only of who asked. An owner who reads what is known of that client may also erase a request that they do not see ([who may](contracts/oiksys-requests-v1.md#who-may)) | `requests` |
| `POST /api/bff/v1/personal-tokens` | **Own data**, having typed the password again in the last 15 minutes, as the account provider signs it | `personal-tokens`, `bff-oidc` |
| `GET /api/kit/v1/capacidades/{id}/{version}` | No session: a personal key that is alive, of an active person of the team, for that capability. Then the permissions of the person, and in an application of the installation, before asking it | `personal-tokens`, `personal-token-application` |
| `POST /api/bff/v1/csp-informes` | No session: any browser can send one. Limited in size and number, and it keeps no address of a page with an identifier. Of a page of a tool it keeps the rule that was broken and nothing else | `bff-oauth` |

### For other services

All need **service**. The scopes are written in the private file of `OIKSYS_PERMISOS_SERVICES_FILE`.

| Operation | Scope | Proved in |
|---|---|---|
| `GET /internal/permisos/v1/personas/{user_id}`, `GET /internal/permisos/v1/clientes`, `GET /internal/permisos/v1/comprobar` | `apps` limits each service to its applications. A guest has none. `con=activos` gives active IDs only to the matching installed company reader | scope, `permissions` |
| `GET /internal/permisos/v1/agentes/{agent_id}` | `apps`, the same | `permissions` |
| `PUT /internal/permisos/v1/agentes/{agent_id}` | `agent_subjects: "write"`, only for the service `agente` | `permissions` |
| `POST /internal/app-reads/v1/list` | Only `mcp` with `apps:read`. Only operations permitted now for that connection | `app-reads` |
| `POST /internal/proposals/v1/prepare` | Only `mcp` with `apps:propose`, a write connection, the consent for that change, and its person with every permission that its card asks for in each client that is named. Somebody who is named has to reach that client too. `replaces`, only what this same connection prepared and nobody has said yes to | `proposals-company`, `proposals-tasks`, `proposals-changed` |
| `POST /internal/proposals/v1/withdraw` | Only `mcp` with `apps:propose`, and a write connection: the one that prepared it, while nobody has said yes. It never says yes, and nothing is done with it | `proposals-changed`, `mail-changed` |
| `POST /internal/proposals/v1/mail-gone` | Only the application that keeps the mailboxes, with its own credential. It deletes what was prepared with that same application from a mailbox that is not connected any more, never what another one prepared, and reads nothing | `mail-gone` |
| `POST /internal/app-reads/v1/read` | Only `mcp` with `apps:read`. Live connection and consent, team, role, `mcp`, `clientes` and application read permissions. Recorded before delivery | `app-reads` |
| `POST /internal/app-reads/v1/search` | Only `mcp` with `apps:read`. Live connection and the consent for the search, team and `mcp`. Each thing with the permissions of its own page, asked before and after the search. Recorded before delivery | `agent-search`, `agent-search-portal` |
| `POST /internal/app-reads/v1/activity` | Only `mcp` with `apps:read`. Live team administrator, consent for this connection, current client and application permissions and company switches, checked again before release. Question and answer excerpts also require the effective permission for `my_requests` and access to that request. [Company activity](contracts/oiksys-agent-activity-v1.md) |
| `POST /internal/app-reads/v1/guides` | Only `mcp` with `apps:read`. Live connection, team and `mcp`. Only the guides that the person has in Ayuda, asked before and after. Nothing of a person nor of a client, so without a consent and not recorded | `agent-guides` |
| `POST /internal/app-reads/v1/pages` | Only `mcp` with `apps:read`. Live team connection and a separate grant. The author's own working copies only, access checked again after compilation | `private-pages` |
| `POST /internal/app-reads/v1/home` | Only `mcp` with `apps:read`. Live connection and the consent for Inicio, team and `mcp`. Each row with the permissions of its own page, and what is closed to that agent somewhere else, closed here. Asked before and after. Recorded before delivery | `agent-home`, `agent-home-page` |
| `POST /internal/app-reads/v1/leave` | Only `mcp` with `apps:read`. Live connection and the consent to leave things in Inicio, team and `mcp`. Only what that same connection read in the last hour, with a read that is still allowed. Recorded, without what it was | `left-waiting`, `left-channel` |
| `POST /internal/context/v1/read` | `context:read`, only for the service `mcp`. Then the connection has to be alive, and its person has to have `mcp · leer` and the two permissions to read that client | `context` |
| `POST /internal/proposed-texts/v1/look`, `POST /internal/proposed-texts/v1/propose` | `context:propose`, only for the service `mcp`. Then the connection has to be alive, and its person has to have `mcp · leer`, `mcp · editar` and `context · editar` on that client. Nothing here keeps what is proposed | `proposed-texts` |
| `POST /internal/requests/v1/areas`, `POST /internal/requests/v1/ask`, `POST /internal/requests/v1/list`, `POST /internal/requests/v1/read`, `POST /internal/requests/v1/draft`, `POST /internal/requests/v1/message`, `POST /internal/requests/v1/waiting` | `requests:agent`, only for the service `mcp`. Then the connection has to be alive, and its person has to have `mcp · leer`, `mcp · editar` to prepare a question, a message or a draft, and what [the request](contracts/oiksys-requests-v1.md#who-may) asks of a person. Nothing here sends a question or a message, nor approves | `requests-agent` |
| `GET /internal/client-registry/v1/clients` | `client_registry: "read"`: the whole registry | scope, `clients` |
| `GET /internal/directorio/v1/destinatarios`, `GET /internal/directorio/v1/nombres` | `directorio: "read"`, for its own applications | scope, `directory` |
| `GET /internal/capacidades/v1/personas/{persona}` | The service `mcp` | scope, `capabilities` |
| `GET /internal/identity/v1/plane/{uuid}` | `identidad:resolve` | scope, `identity-plane-service` |
| `GET /internal/jev/v1/ajustes`, `PUT /internal/jev/v1/estado` | `jev: "productor"` | scope, `jev` |
| `GET /internal/eventos/v1/salida/oiksys` | A key of its own, not one of that file | `events-client` |

The event `oiksys.cliente.cambiado` is not a door: it leaves through the last one, and whoever delivers it decides who receives it.

## Views API

`oiksys-views.v1` arranges the screen and gives access to nothing. All its routes need **team**. Every write checks the person again inside its transaction. With `OIKSYS_BFF_VIEWS` off, none of them exists, not even to ask for a session. Proved in `views`.

| Routes | Who | How |
|---|---|---|
| `GET /api/views/v1`, `GET /active`, `GET /catalogue`, `PUT /active`, `POST /`, `POST /{id}/copy` | The person | What each view and the catalogue show is filtered for whoever asks |
| `PUT /{id}`, `DELETE /{id}` | The author, or an administrator | A private view of another person is 404 |
| `PUT /defaults` | Administrator | |

## Outside the catalogue

They serve the portal's own pages, so they are not offered to tools or agents.

| Route | Check | Proved in |
|---|---|---|
| `GET /api/sections/…` | **Section**, and an account connected to Plane. The answer is what Plane shows that person | `bff-oauth`, `bff-oidc`, `roles-what-each-sees` |
| `POST /api/sections/studio/format-approvals` | Retired, no approvals | `bff-oauth` |
| `GET /api/inicio/avisos` | **Team**, the section Inicio, and for each notice the permission on its client, read at that moment | `events-bff` |
| `/api/webs/…` | [Retired](contracts/nexo-webs-v2.md). HTTP 410 where Vista was configured, otherwise 404 | `frame-contract-sections`, `bff-oidc` |
| `POST /api/herramientas/v1/{nombre}/acciones/…` | **Tool**, asked in the preview and again before applying it. Only the session that saw the preview can confirm it | `tools`, `team-actions` |
| `GET /api/profile`, `PUT /api/profile`, `DELETE /api/profile` | The person of the session, guests included | `profile-http` |
| `/m/{nombre}/` | **Tool** for its page and documents. Its styles and code are public, like those of the portal | `tools` |
| The pages of the portal | A session. Instead of the pages of the team, a guest gets «Tu proyecto» | `bff-oauth` |
| `/auth/mcp/…` | A session of an active person, for one request of the connector | `bff-oauth`, `mcp-consent-binding` |

## Doors that are not in the catalogue

| Route | Who passes | Proved in |
|---|---|---|
| `GET /internal/auth/v1/verify` | The proxy, for a person with a session who may enter that module. Entering is not a permission: the module asks for it | `identity` |
| `GET /internal/identity/v1/me` | The module the signed pass was made for, while the pass and the session last | `identity` |
| `GET /internal/identity/v1/people/{id}` | The service of Administración, for a person who administers | `identity` |
| `GET /internal/identity/v1/people/{id}/mcp` | **Service** with `identidad:person` | `mcp-person-service` |
| `POST /internal/mcp-connect/v1/…` | **Service** `mcp` with `mcp-connect-consent` | `mcp-consent-binding`, `mcp-request-cancel` |
| `POST /internal/agent-delegation/v1/…` | The proxy, with a key of its own, for the services it has already recognised by certificate | `whatsapp-bindings` |
| `POST /internal/eventos/v1/recibir` | The proxy, with the signature of the subscription | `events-bff` |
| `GET /internal/identity/v1/sonda` | The portal's own machine | `identity` |
| `GET /healthz` | Anyone. It says whether it is ready, and which version | `bff-oauth` |

## What these checks do not cover

- **Permissions can accept Plane project UUIDs** outside `clientes`. Under the [registry contract](contracts/oiksys-client-registry-v1.md#bridge-of-permissions), an unlinked UUID matches itself or a wildcard. See `tests/capability-scope.test.mjs` and the [migration plan](open-points.md#upkeep).
- **The sections that come from Plane are not checked client by client.** The portal checks the section, and Plane decides what each person sees.
