# `oiksys.permisos.v1`: each person's permissions by application, client and action

From the BFF (oiksys-app#255). OikSys's MCP and each module ask it; **each destination API checks the permission again**
with this contract: that the proxy or the MCP looked at it is not enough.

`oiksys.access.v1` does not change: it is still the access of each role to the sections that the BFF serves. Who
administers does not come from here either: it is still `can_manage_roles` (Ajustes → «Quién administra»).

## Model

A permission is **application × action → scope of clients**.

- **Application**: the built-in catalogue and the active [installation applications](../one-file-per-module.md) in `src/modules.mjs`. Adding one is additive within v1.

  | id | What it governs | By client |
  |---|---|---|
  | `clientes` | `leer` grants the active client’s name and reference in the directory. It grants no CRM, ad, task or tool data. It defaults to no access | yes |
  | `plane` | The design work in Plane (projects, orders, attachments) | yes |
  | `anuncios` | The module Anuncios | yes |
  | `crm` | The module CRM | yes |
  | `tableros` | The module Tableros | yes |
  | `mcp` | What the person's **agent** may do through the MCP | no |

  The MCP has no areas of its own: it acts on the applications above. What an agent may do in the app `P` is what its
  person may in `P` **and** in `mcp`. So removing `mcp · editar` leaves the agent reading only, without touching what the
  person does on the web. The consent the person gives to each agent still belongs to the MCP, and it can only narrow
  this, never widen it.
- **Action**: by default `leer`, `editar` or `borrar`. A catalogue entry can define its own set. Only `leer` applies to `clientes`. They are given separately and **none implies another**.
- **Scope**: `"*"` (every client) or a list of client IDs, sorted and with no repeats (500 at most). `[]` is «nothing» and
  is valid in any application. An application that is not by client (`mcp`) only admits `"*"` (yes) or `[]` (no). A
  legacy per-client list accepts OikSys registry IDs (`cl_` in canonical lowercase) and legacy Plane project UUIDs, including
  both aliases for the same client. Existing stored lists are not rewritten. Administración's registry picker saves `cl_`
  for newly selected clients. This is additive within `oiksys.permisos.v1`: the JSON shape and UUID behavior remain
  unchanged; no schema migration is needed.

### Client directory

Use **Administración → Permisos → Clientes → Leer** to share a directory entry with a role or person.
The permission is available in every installation. It takes an active registry ID (`cl_…`) for each client.
`"*"` includes future active clients. Lists with a Plane UUID and checks using a project ID are invalid (400).
A specific check for an unknown or archived client denies, including under `"*"`. No existing grant is migrated.

Tools see the direct scope in [my-permissions](oiksys-bff-my-permissions-v1.md). Services with `clientes`
in their allowed applications, including the connector with `apps: ["*"]`, use the same permission with
`app=clientes&accion=leer` on `comprobar` and `clientes`. The connector also checks its own MCP permission.
No directory grant gives an agent permission to read a project or a business application.
[My clients](oiksys-bff-my-clients-v1.md) combines the direct grant with the pre-existing routes to a client.
Removing the direct grant leaves those routes intact. Listing a client never adds it to an installed application's
identity. The application needs its own grant for that action and client, and the person's role must be eligible.

### The role as a template, exceptions by person

- **Template of a role**: for each role of the team (those of the installation’s `roles.json` except `client`), a scope by
  application and action. **No row, nothing**: the first template is empty.
- **Exception of a person**: for a person of the team, a scope that **replaces** that of their role in that application
  and action. Giving is an exception with more clients (or `"*"`); taking away, one with fewer or with `[]`. An exception
  fixes that scope: if the template changes later, the exception does not follow it.

### Resolution

For «may the person X do A on the client C in the app P?»:

1. X is not in the BFF, is removed in the own login or is a guest (a client of Plane) → **no**. Guests receive no
   permissions of this contract in v1; what they see still comes from `oiksys.identity.v1`.
2. There is an exception of X for (P, A) → it decides. An exception that exists but cannot be understood (an unreadable
   scope) **denies**: it never falls back to the template of the role. The panel sees it in `invalid` and repairs it when
   that destination is saved.
3. Otherwise, the template of X's current role for (P, A) → it decides. With no role there is no template.
4. Otherwise, **no**.

«It decides» means: yes if the scope is `"*"` or contains C. With no client (a question about the whole app, or an app
that is not by client), yes only if the scope is `"*"`. For legacy applications the bridge below accepts both client IDs and project UUIDs.

### Bridge of time 1: Plane UUID and `cl_` (oiksys-app#297)

For the legacy applications, stored lists and the client passed to `comprobar` accept either a Plane project UUID or a `cl_` from the
[client registry](oiksys-client-registry-v1.md) (#272). The registry bridge applies these rules:

- First, what is asked: a `cl_` that does not exist in the registry **denies**, also with `"*"`.
- Then, what is asked and each element of the list are reduced to a canonical key: a `cl_` is itself; a UUID that is in
  the `plane_history` of a client is the `cl_` of that client; a UUID that is nobody's is `plane:<uuid>` and only matches
  itself, as before the registry.
- A valid but unknown stored `cl_` matches nothing and does not make the whole scope invalid or cause 503. An
  unlinked registry client can be granted individually by its `cl_`. `comprobar` retains the legacy behavior for
  archived clients and orphan Plane UUIDs, including with `"*"`; the `clientes` list returns active clients only.
- Yes if the scope is `"*"` or the key of C is among those of the list. So a permission on a client counts under any of
  its names (its `cl_`, its current project or a previous one), and never opens another client.
- The registry is read in the same transaction as the permissions; if it cannot be, 503, and it never permits.

`personas/<id>` does not change: it gives the lists as they are stored. A service that decides with them without
`comprobar` reduces them with the same rule, or denies.

## Administration API

Only with `can_manage_roles` (otherwise 403). The same pattern as `oiksys.access.v1`.

`GET /api/admin/permisos` (no parameters; with them, 400):

```json
{"schema_version": "oiksys.permisos.v1", "version": 4,
 "apps": [{"id": "anuncios", "label": "Anuncios", "por_cliente": true}, …],
 "actions": ["leer", "editar", "borrar"],
 "roles": [{"id": "paid", "label": "Paid"}, …],
 "templates": {"paid": {"anuncios": {"leer": "*", "editar": ["<uuid>"]}}, …},
 "exceptions": {"<user_id>": {"anuncios": {"borrar": []}}},
 "invalid": [{"user_id": "<id>", "app": "crm", "action": "leer"}]}
```

The panel's `app_actions` overrides `actions` by application ID. `action_labels` maps each installed application's
action IDs to Spanish labels. `agent_apps` is the list eligible for explicit agent grants (only `leer`).
The local panel lists installed applications from this live map, including those with no menu or grants yet.
An application missing from the active catalogue has no effective grants. For installation applications a person
must also hold a role included by the installation. Grant rows are kept across restarts and deactivation.

`PUT /api/admin/permisos` with Origin and CSRF: `{"version": 4, "changes": [...]}`, 1 to 200 changes with no repeated
destination. Each change is one of:

```json
{"kind": "rol", "role": "paid", "app": "anuncios", "action": "editar", "clients": "*"}
{"kind": "persona", "user_id": "<id>", "app": "anuncios", "action": "borrar", "clients": []}
```

`"clients": null` deletes the row: for a role, it returns to «nothing»; for a person, to their template.

| Answer | When |
|---|---|
| 200 `{"version"}` | Saved. It counts from each service's next question |
| 400 `invalid_permissions` | An unknown app, action or role (or `client`), a person who does not exist or is a guest, a badly formed scope, a list in an app that is not by client, changes empty or repeated. «Exists» means being in the team (`identities`, not a guest) **or** being linked to Plane in the own login, active, with an OikSys id equal to their Plane UUID and not having signed in yet (`oiksys_users` with no row in `identities`; whoever has them different, 400): the first load leaves their exceptions ready in this way (#328). They do not count until the person signs in as team; if they first sign in as a guest, they appear as a client and the BFF deletes those exceptions, with its line in the audit (`actor_id` `bff:alta-invitada`). The check of the person is only for granting: **withdrawing** (`clients: null`) is accepted for any well-formed `user_id` |
| 403 `forbidden` | Whoever writes no longer administers: role, session and OIDC anchor are checked again inside the transaction |
| 403 `own_permissions` | Whoever writes touches their own exceptions, or a role other than `admin` touches its own template. An owner may. Nobody gives permissions to themselves |
| 409 `version_conflict` | Another change came first; it brings the current `version` |

Everything happens in one transaction under the `bff.ajustes` lock. Each change that takes effect leaves a row in
`permisos_audit`, which cannot be changed or deleted, and appears in the log (`oiksys.audit.v1`, `kind: "permiso"`,
`action: "permission_changed"`, with `scope` (`rol` or `persona`), `role` or `target`, `app`, `operation`, `before` and
`after`). The `version` counts those rows.

## Query API for services

Only through the **internal listener of the proxy** (`http://proxy:8081`, which forwards it to the active slot of the
BFF); on the public one it is 404, like all of `/internal/*`. With no browser session:

- the BFF only attends it if the connection comes from the peer `proxy` of `OIKSYS_IDENTITY_PEERS`;
- and with `Authorization: Bearer <credential of the service>`. Each service (`mcp`, `anuncios`…) has its own and a list of
  apps it may ask about. An app outside its list is 403. The BFF only keeps the SHA-256 of each credential, in an external
  file (`OIKSYS_PERMISOS_SERVICES_FILE`, private, regular and with no symlink):

  ```json
  {"mcp": {"token_sha256": "<hex>", "apps": ["*"]}, "anuncios": {"token_sha256": "<hex>", "apps": ["anuncios"]}}
  ```

  Without that file, the API for services does not exist (404). Whoever operates the installation puts the credentials;
  the tests generate theirs. The same file carries, for each entry, the scopes of other contracts:
  `client_registry: "read"` (`oiksys.client-registry.v1`), `scopes: ["identidad:resolve"]` (the resolver Plane→person) and
  `directorio: "read"` ([`oiksys.directorio.v1`](oiksys-directorio-v1.md)). None is deduced from `apps`.

On restart, the portal reports and ignores references to disabled installation applications in `apps`.
A service whose explicit list is now empty, or whose own listed application is disabled, loses its
credential for both the permission and registry APIs. Retire the corresponding configuration when removing
an application. Other services retain their active scopes. With a wildcard, the connector ignores applications
it does not support in both person and agent snapshots. Malformed grants for supported applications still deny.

`GET /internal/permisos/v1/personas/<user_id>`: the effective permissions of X, only what is granted and only for the apps
of the service. `<user_id>` is the `sub` of `oiksys.identity.v1`.

```json
{"schema_version": "oiksys.permisos.v1", "user_id": "<id>", "member_type": "team", "role": "paid",
 "permisos": {"anuncios": {"leer": "*", "editar": ["<uuid>"]}, "mcp": {"leer": "*"}}}
```

`GET /internal/permisos/v1/comprobar?persona=<id>&app=<app>&accion=<action>[&cliente=<id>]`, where `cliente` is a lowercase `cl_` ID. Legacy applications also accept a Plane project UUID.

```json
{"schema_version": "oiksys.permisos.v1", "permitido": true, "fuente": "rol"}
```

`GET /internal/permisos/v1/clientes?persona=<id>&app=<app>&accion=<action>` (oiksys-app#662, #663 and tableros#36): the
clients that X may `leer` (or `editar`, or `borrar`) in an app by client, to draw lists and walls without a call per
client. The three parameters are required and it admits no others (`cliente` neither); in an app that is not by client
(`mcp`), 400.

```json
{"schema_version": "oiksys.permisos.v1", "user_id": "<id>", "app": "crm", "accion": "leer", "todos": false,
 "clientes": ["cl_…"], "registro_version": 41, "permisos_version": 7}
```

- **Reduction:** that of the bridge above, with the registry read **in the same transaction** as the permissions. Each
  element of the scope is taken to its canonical key and only the `cl_` of **active** clients of the registry
  (`state: "active"`) come out, sorted and with no repeats. A UUID that is of no client does not come out, nor a `cl_` that
  does not exist, nor an archived client.
- **`todos: true`** when the scope is `"*"`. Even so, `clientes` brings the resolved list: the active clients of the
  registry at that `registro_version`, and only them (not «also those with no ID»). `"*"` is the same rule as in
  `comprobar` for active clients in the registry.
- **`registro_version`** is the `revision` of the registry (`oiksys.client-registry.v1`), and **`permisos_version`** the
  version of the **effective scope**: the rows of `permisos_cambios` (migration 15). They are the snapshots used for the
  reduction, so that a shadow mode does not mix them: **with the same pair, the same list**. `permisos_version` goes up, in
  the same transaction and whoever writes (triggers of the database), with everything that changes somebody's scope:
  templates of roles and exceptions (`permisos_rol`, `permisos_persona`), the assignment of a role (`role_assignments`) and
  the state of the person (added, or turned into a guest, in `identities`; added, removed or a Plane link in
  `oiksys_users`). What does not change it (signing in again, changing a name, confirming the same role) does not raise it.
  **It is not the `version` of the panel** (`GET /api/admin/permisos`, for the 409): they are different counters and are not
  compared. The fixed list of owners stays out: it is configuration and only changes with a deployment.
- An unknown, removed or guest person gives 200 with `todos: false` and `clientes: []`.
- `comprobar` is still **the door** on each read of a client: `clientes` is for lists and walls, and does not authorize
  opening one.

`fuente` is `persona`, `rol` or `ninguna`. An unknown, removed or guest person gives 200 with `permitido: false` and, in
`personas`, `permisos: {}` (`member_type` is `client` for a guest and `null` for the other two). A service with no
authorized app gets 403 `app_forbidden` in `personas` too.

The three answers carry `ETag` (a hash of the body) and `Cache-Control: private, no-cache`. With the same `If-None-Match`,
304 with no body. A service may keep an answer **15 s at most** (the same as an identity assertion) and revalidate it
afterwards with the ETag; it never uses an expired one if the BFF does not answer: then it denies. The same with an answer
of an unexpected shape: it denies.

Errors: 400 `invalid_request` (a parameter missing, extra or wrong), 401 `invalid_service` (no credential or it does not
match), 403 `app_forbidden` (also in `clientes`, with an app outside the service's list), 404 (a peer that is not the
proxy, or the API not configured), 405 (it is not GET), 503 (the database or the client registry down). JSON
`{"error":{"code":"…"}}`, with no diagnosis.

## Migration and going back

Migration 8 only adds `permisos_rol`, `permisos_persona` and `permisos_audit`; the column `clients` only admits `"*"` or a
JSON list. The new binary needs schema 8; the previous one (minimum 7) still accepts the database. Migration 15 only adds
`permisos_cambios` (append-only, with no personal data) and its triggers; the binary with `clientes` needs schema 15 and the
previous one (minimum 14) still accepts the database, and its writes raise the version too, because the triggers do it.
Going back to a previous binary keeps the data but switches the API off: the services that ask get 404 and, as they deny by
default, they let nothing be done that depends on it.

## Temporary bridge of the MCP's identity

While the agent authenticates in Plane, the MCP resolves its Plane UUID to the ID of the person with
`GET /internal/identity/v1/plane/<uuid>`, through the internal listener and with the service Bearer and its own scope
`identidad:resolve` (`scopes: ["identidad:resolve"]`; `apps: ["*"]` does not grant it). The BFF answers
`{"schema_version":"oiksys.plane-persona.v1","user_id":"<uuid>","generation":"<uuid>"}` only if the person and the Plane
link are active. The generation changes when the link is withdrawn or changed; 404 if it does not exist, 401
`invalid_service` for the credential, 403 `scope_forbidden` for the scope, 503 on a failure. The MCP's cache is no longer
than 15 s, and an expired answer authorizes nothing on a failure. This bridge is withdrawn when the agent authenticates
through IAM and the BFF resolves `(iss, sub)`; it changes neither `oiksys.access.v1` nor the shape of
`oiksys.permisos.v1`.

## Team tool use

Each approved tool has an immutable BFF-assigned UUID. Role grants and person exceptions use that ID; the role is the
template and a person exception overrides it. Unmatched legacy grants stay visible but grant nothing. Only a reviewed,
verified correspondence can link legacy grants to an ID. The owner module still checks its own data permissions.

With tools enabled, `GET /api/admin/permisos` returns `herramientas` with title, name, ID and state, and the existing
`herramientas_roles` and `herramientas_personas` maps keyed by ID. The `PUT` field `herramienta` accepts the ID;
`true` grants, `false` denies and `null` removes the row. Unpublished and orphan grants can only be removed. An orphan
uses an opaque `legacy:` key solely for removal; it never authorizes access. The existing version, transaction,
self-permission guard and audit apply. With tools disabled the fields are omitted; a registry failure returns 503.

The gate resolves the active bundle against the BFF registry, then calls
`PermisosStore.puedeUsarHerramienta(personaId, toolId, handle)`. Retirement denies access, renaming preserves the ID,
and reusing a name creates a new identity without grants. The publication kit verifies every approved bundle link on
activation and rollback. Migration 21 retains unmatched grants separately. The later BFF release requires a backup,
migration verification and rollback with tools off until an ID-aware guard is restored. See
oiksys#470.

The Plane-to-person bridge remains available for legacy Plane OAuth connections until their migration is complete. New MCP connections use the OikSys person in their verified assertion and the separately scoped [oiksys.mcp-person.v1](oiksys-mcp-person-v1.md) reader.

## Agent subjects (F57)

The additive agent interface keeps `schema_version: "oiksys.permisos.v1"`. The `agente` app is not client-scoped;
its actions are `usar`, `contexto`, `crear` and `administrar`, without implication between them. Admin GET includes
`app_actions: {"agente": [...]}`. The map also contains `"clientes": ["leer"]`. Apps absent from that map use `actions`. Role templates and person exceptions apply
normally. An action from another app is invalid.

Agent subjects are registered by the `agente` service with `PUT /internal/permisos/v1/agentes/<agent_id>` and body
`{"name": "...", "state": "active|paused|deleted"}`. IDs are `ag_` followed by 20 lowercase base32 characters.
Deletion removes the subject's grants with audit records in the same locked transaction and a deleted ID cannot be reused.
Admin GET includes `agents` and `agent_grants`. Admin PUT accepts `kind: "agente"`, `agent_id`, `app`, `action` and
`clients`, with the existing version and authorization rules. Only `leer` on `plane`, `anuncios`, `crm` and `tableros`
is enabled; `editar` and `borrar` return `agent_action_not_enabled`.

Services can read `GET /internal/permisos/v1/agentes/<agent_id>` filtered to their apps. `comprobar` accepts exactly
one of `persona` and `agente`; an active agent is checked against its own grants and the same client registry bridge.
Unknown, deleted and paused agents deny. Agent grant audit rows have scope `agente`.

## Local membership and role removal

For a company without Plane, the [local classification](oiksys-identity-v1.md#own-accounts-in-an-installation-without-plane) governs team access for both the portal and the connector. A role removed from the installation cannot authorize a tool through a persisted role grant. Explicit grants and revocations for a person are checked independently, after confirming current team membership.
