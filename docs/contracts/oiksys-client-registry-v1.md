# Registry of clients: `oiksys.client-registry.v1`

The list of the companies OikSys works for. Each client has an identifier of OikSys's own and, if it has one, a link to
its Plane project. The registry says **which clients exist and which Plane project each one is**, and nothing else. Its logo, its
colour and who to talk to there are in [its card](oiksys-client-card-v1.md). Ad accounts or boards belong to each module, which
points to this ID.

The portal's server (the BFF) owns it. Whoever administers edits it from the panel; the modules and the connector read
it. `oiksys.clients.v1` (`GET /api/admin/clients`) is something else: the *people* who are guests of a client.

## The ID

```text
cl_7m2k9d4q8x1v5b3n6r0t2w8y4c
```

- `cl_` and 26 characters of Crockford's base32 in lower case, from 128 random bits: `^cl_[0-9a-hjkmnp-tv-z]{26}$`.
- **Opaque:** it carries no date, order, name or anything from Plane. Nobody builds it or interprets it.
- **Stable and never reused:** it does not change with the name or the project. A client is not deleted, it is archived,
  and its ID still resolves.

## A client

```json
{
  "id": "cl_7m2k9d4q8x1v5b3n6r0t2w8y4c",
  "name": "Óptica Nortelia",
  "state": "active",
  "version": 3,
  "plane": { "project_id": "0f8e…-uuid", "link_version": 2, "linked_at": "2026-10-31T12:00:00Z" },
  "plane_history": ["0f8e…-uuid", "5a1c…-uuid"],
  "created_at": "2026-10-31T11:00:00Z",
  "updated_at": "2026-10-31T12:00:00Z"
}
```

| Field | Meaning |
|---|---|
| `name` | Visible name, 1–200 characters, without `@` or control characters. It need not be unique |
| `state` | `active` or `archived`. An archived client is still listed here |
| `version` | Starts at 1 and goes up with each `PATCH`. It prevents overwriting somebody else's change (409) |
| `plane` | The **current** link to a Plane project, or `null`. One project per client at most |
| `plane.link_version` | Counts the changes of this client's link: linking, unlinking or changing project |
| `plane_history` | Every Plane project this client has ever had, the current one included, sorted |

### The ownership of a project is for ever

Modules keep data under the UUID of a Plane project. If a project could pass from one client to another, a person with
access to the second would see the data of the first. So:

- **A project that has ever been linked to a client belongs to that client for ever,** also when it is no longer its
  current link and when the client is archived. Linking it to another gives 409 `plane_project_taken`.
- A client may change project, be unlinked and be linked again to any project of its own. Its ID stays, and the data
  under the previous project are still its own.
- A link made by mistake cannot be undone through this API.

**What whoever keeps a copy must do:** read it again after one minute and not use one older than five. With the rule
above, an old copy never gives a project to another client: at most it does not know a new link. A project that the copy
does not know is looked up again once and then denied. A module that ties its data to a client ID never changes that tie
by itself: if it does not match the registry, it denies.

## Reading, for services: modules and MCP

`GET /internal/client-registry/v1/clients`, without parameters:

```json
{ "schema_version": "oiksys.client-registry.v1", "revision": 41, "clients": [ "…each client, as above…" ] }
```

The whole registry, sorted by `id`, archived clients included and without pages. `revision` goes up with any change.

- **Only through the internal listener:** the connection comes from the peer `proxy` of `OIKSYS_IDENTITY_PEERS`. For
  anybody else the route does not exist.
- **With the credential of the service,** `Authorization: Bearer …`: the same one as in
  [`oiksys.permisos.v1`](oiksys-permisos-v1.md), from `OIKSYS_PERMISOS_SERVICES_FILE`. The service needs the key
  `"client_registry": "read"` there; no other scope gives it.

| Answer | When |
|---|---|
| 400 `invalid_request` | It carries parameters |
| 401 `invalid_service` | No valid credential |
| 403 `registry_forbidden` | The service does not have `client_registry: "read"` |
| 404 `not_found` | Not the internal listener, or no file of services |
| 405 `method_not_allowed` | Not a `GET` |
| 503 `unavailable` | The database does not answer |

**It is not a permission.** That a service knows a client does not let it show it. Before it shows a person a client,
its name or its data, it checks with `oiksys.permisos.v1` that the person may read that client in that application.
Otherwise it behaves as if the client did not exist.

## Bridge of permissions

A permission may name a client by its `cl_…` or by the UUID of a Plane project of its own. This is how the two are
compared, in `clientAllowed(scope, asked, index)` of `src/clients.mjs`. A service that reads the stored lists
(`GET /internal/permisos/v1/personas/<id>`) and decides by itself applies the same rule.

1. **What is asked.** A `cl_…` that is not in the registry is denied at once, also with `"*"`.
2. **Each name is reduced to one key:** a `cl_…` of the registry, to itself; a UUID in the `plane_history` of a client,
   to the ID of that client; a UUID of no client, to `plane:<uuid>`, which only matches itself; a `cl_…` that does not
   exist, to nothing.
3. **It is allowed** if the scope is `"*"` or if the key asked is among those of the list. The rest is denied.

So a client without a project can be permitted; two clients never share a key; and after a change of project, a list that
named the old one still gives access to the same client and to nobody else. If the registry cannot be read, the answer
is 503, never a yes.

## Administration panel

With the session of whoever administers (`can_manage_roles`; otherwise 403). The writes carry `Origin` and
`X-CSRF-Token`, and check again inside their transaction that this person still administers. No route takes parameters.

| Route | What it does |
|---|---|
| `GET /api/admin/client-registry` | The same answer as the read for services |
| `POST /api/admin/client-registry` | A new client: `{name, line?, plane_project_id?, reason?}`. 201 with the client |
| `PATCH /api/admin/client-registry/{id}` | A change: `{version, name?, state?, plane_project_id?, reason?}`. `plane_project_id: null` unlinks. 200 with the client |
| `GET /api/admin/client-registry/{id}/plane-links` | The history of the link, from the newest to the oldest |

The optional `line` is the first line of the [card](oiksys-client-card-v1.md), with the same limits and permissions.
Null and blank lines are omitted. All others are kept in the same transaction. An invalid line (400) or lack of access to write the
new card (403) returns `client_line` and creates nothing. Registering a client still grants no permission.

For administrators of the team, `GET /api/bff/v1/archived-clients` returns the archived entries and the corresponding
last archive record in the audit log. A later rename does not change it.

```json
{"schema_version":"oiksys.archived-clients.v1","clients":[{"id":"cl_…","name":"Taberna del Puerto","state":"archived","version":2,
 "archived":{"by":{"id":"<uuid>","display_name":"Marta Gil"},"at":"2026-12-30T12:00:00.000Z"}}]}
```

`archived` is null without a record and the display name can be empty. Private, never stored, no catalogue capability.
400 with parameters, 401 without a session, 403 without administration access, 405 for other methods, 503 on read failure.

The two writes answer with the client and `schema_version: "oiksys.client-registry.cliente.v1"`. `reason` is optional
text, up to 500 characters, kept with the link. OikSys does not ask Plane whether the project exists.

The first link of a project already granted to a company agent can give that agent a client. The first link of a
project to a client that an agent already has gives it that project. On both `POST` and `PATCH`,
[the same grant rule](oiksys-permisos-v1.md#administration) applies before linking, as if either were given by hand: a
project of no client is given only by an owner, or by whoever reads all, or that project, in that application.

```json
{ "schema_version": "oiksys.client-registry.links.v1", "client_id": "cl_…", "links": [
  { "link_version": 2, "project_id": null, "from": "…", "to": null, "actor": "<person UUID>", "reason": "…" },
  { "link_version": 1, "project_id": "uuid", "from": "…", "to": "…", "actor": "<person UUID>", "reason": null } ] }
```

Errors are `{"error": {"code": "…"}}`, plus the fields named here:

| Answer | When |
|---|---|
| 400 `invalid_client` | A name, state, project or reason that is not valid; an unknown field; a `PATCH` that changes nothing |
| 403 `agent_grant_out_of_scope` | The link would give an agent a client or a project that the administrator cannot read in that application. An owner can make the link |
| 404 `not_found` | No client with that ID |
| 409 `version_conflict` (with `version`) | Somebody changed the client after it was read. Read it again |
| 409 `plane_project_taken` (with `client_id`) | That project is, or has been, another client's |

Each change is written in the log of the panel (`oiksys.audit.v1`, `kind: "cliente"`): `client_created`,
`client_renamed`, `client_archived`, `client_restored`, `plane_linked` or `plane_unlinked`. With
`OIKSYS_BFF_EVENTOS_SALIDA=1`, it is also published as the event `oiksys.cliente.cambiado`
([outbox](oiksys-bff-event-outbox-v1.md)).

## Adding many clients at once

Whoever installs writes them in a list, with whom to call at each one: [`oiksys.lists.v1`](oiksys-lists-v1.md). What follows is for
clients that are projects of Plane.

`node src/seed-clients.mjs < clients.json`, where the portal's server runs, reads
`[{"plane_project_id": "<UUID>", "name": "…"}]`. It only rehearses; `--aplicar` saves. It can be repeated: a project that
already belongs to a client creates nothing, and a different name is reported. If the first load would turn a project
grant into a new client for a company agent, it stops with `agent_grant_out_of_scope`. An owner can link it first.
