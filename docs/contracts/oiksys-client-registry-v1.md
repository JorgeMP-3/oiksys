# Registry of clients: `oiksys.client-registry.v1`

> Each client has an identifier of OikSys's own, with an explicit and versioned link to the Plane project. The UUID of
> the Plane project stops being the ID of the client.

(#252, #261.)

**Name.** `oiksys.clients.v1` already exists and is something else: the list of the guest *people* of type client for the
panel (`GET /api/admin/clients`, #205). This contract is the registry of the *clients* (the companies), and that is why it
is called `oiksys.client-registry.v1`. The former is not renamed.

## Owner: the BFF

The registry lives in the `bff` database of OikSys's PostgreSQL and the BFF serves it. Why:

- The BFF already owns the person, their role and their links, Plane's included. The link client ↔ Plane project is of
  the same kind.
- The contract of permissions (#251) gives permissions «by application, client and action» and belongs to the BFF: the
  permission and the client it points to are checked in the same database and the same transaction.
- It is not logic of a module: the registry only says **which clients exist and which Plane project they correspond to**.
  The Meta accounts, the dealers of the CRM or the boards stay in their module, pointing to this ID.

The modules and the MCP **read** the registry; nobody else writes to it. Whoever administers edits it, from the panel.

## The ID

```text
cl_7m2k9d4q8x1v5b3n6r0t2w8y4c
```

- `cl_` followed by **26 characters** of Crockford's base32 alphabet in lower case (`0-9a-hjkmnp-tv-z`), from 128 random
  bits. Expression: `^cl_[0-9a-hjkmnp-tv-z]{26}$`.
- **Opaque:** it carries no date, order, name or anything derived from Plane. Nobody interprets it or builds it.
- **Stable:** it never changes, not even if the name or the Plane project do.
- **Never reused:** a client is not deleted; it is archived. Its ID still resolves.
- The prefix makes it impossible to mistake it for a Plane UUID, in a path, a log or a column. A consumer that receives a
  UUID where it expects this ID refuses it (400), and the other way round.

## A client

```json
{
  "id": "cl_7m2k9d4q8x1v5b3n6r0t2w8y4c",
  "name": "Concesionario Ejemplo",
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
| `name` | Visible name, 1–200 characters, with no `@`. It need not be unique |
| `state` | `active` or `archived`. An archived client is still listed and resolved; the modules decide what they show |
| `version` | It starts at 1 and goes up with each `PATCH` that changes something (name, state or link). It prevents overwriting edits (409) |
| `plane` | The **current** link to a Plane project, or `null` if there is none |
| `plane.link_version` | Counts the changes of this client's link: linking, unlinking or changing project. It starts at 1 with the first link; a client that was never linked has no `plane` |
| `plane_history` | Every Plane project this client has ever had, the current one included, sorted. With the rule of ownership (below), each one is **only** this client's for ever |

### The link with Plane

- **Zero or one current project per client.** A client with no Plane project is valid (a client that is only in the CRM,
  or one whose project does not exist yet). Whatever depends on Plane will not see it.
- **A client with two Plane projects does not fit in v1.** One of them is chosen as its own, and the other, if it really
  is another client, is added apart. If more than one current project per client were needed, `plane_projects[]` would be
  added; `plane` would still be the main one.
- **History:** each change of the link leaves a row with `link_version`, the project (or `null` when unlinking), from
  when, until when, who did it and why. It is never deleted.

### The ownership of a project is for ever

The modules keep the data of a client under the UUID of its Plane project (Anuncios, with the data from Analysis), and
`oiksys.identity.v1` authorizes by that UUID. If a project could pass from a client A to another B, the data that a module
already has under that UUID would hang from A in the module and from B in the registry, and a person with access to the
project in Plane would see A's as if they were B's. So that this cannot happen:

- **Invariant:** a Plane project that has ever been linked to a client **belongs to that client for ever**. It is never
  linked to another, even if it is no longer its current link and even if the client is archived. Trying gives 409
  `plane_project_taken` with the `client_id` that owns it. `plane_history` publishes it.
- **What can be done:**
  - Change the project of a client (from P to P2). The client keeps its ID, and P is still its own. The data a module has
    under P still belong to that client; nothing is moved or mixed.
  - Unlink a client (`null`). P is still its own.
  - Link P to the same client again.
- **A wrong link** (P was linked to A and was B's) is not corrected from the panel: it is an operation reserved to whoever
  operates the installation. First, check in each module that it has no data of P in the name of A, or decide what to do
  with them after a backup. The registry marks the row of the link as `voided` (it does not delete it), and only then is P
  free. v1 does not offer this operation through the API.
- **The modules tie their data to the ID once:** when a module associates its data of P with a client (in Anuncios,
  `oiksys_client_id`), that association never changes because of a change in the registry. The module never reassigns by
  itself. If the registry and the module do not match (with the invariant, only an error can cause it), two things are
  done:
  - **On each read, fail closed.** Before it serves a tied client, the module checks with its copy of the registry that
    the project of its key still belongs to that ID. If the registry gives another owner, or does not know the project, it
    reads it again once. If it still does not match, it denies (404, and does not list it) and logs it. If it has no
    registry configured, or its copy is more than 5 minutes old and cannot be read again, it answers 503 for the tied
    clients. A client not yet tied is served as before.
  - **When synchronizing:** its synchronization command finds the mismatch, says so, writes nothing and exits with an
    error.

  It is fixed by hand, with a backup and a comparison.
- **Cache:** whoever keeps a copy of the registry reads it again after a minute and does not use it when it is more than 5
  minutes old. With the invariant, an old copy never assigns a project to another client: at most it does not know a new
  link. Then it is read again once before denying, and if it still does not know it, that project is not resolved (fail
  closed).

## Reading, for services: modules and MCP

`GET /internal/client-registry/v1/clients`, only through the **internal listener** of the proxy
(`http://proxy:8081/internal/client-registry/v1/clients`); on the public one it is 404, like all of `/internal/*`. The
authentication is that of the service API of [`oiksys.permisos.v1`](oiksys-permisos-v1.md) (#255):

- the BFF only attends the connection that comes from the peer `proxy` (`OIKSYS_IDENTITY_PEERS`). The IP of a module is
  not enough;
- and with `Authorization: Bearer <credential of the service>`: **one credential per service**, the same it uses for
  `oiksys.permisos.v1`. The BFF only keeps its SHA-256, in the file of services of permissions
  (`OIKSYS_PERMISOS_SERVICES_FILE`), and this contract adds an optional key per service: `"client_registry": "read"`.
  Without that key, the service gets 403 `registry_forbidden`. Without that file, the path does not exist (404). Whoever
  operates the installation puts the credentials;
- the proxy deletes any `X-Oiksys-*` that comes from outside and keeps `Authorization` only on the internal listener. A
  forged peer or identity header authorizes nothing: the socket of the proxy plus the credential decide.

**Who receives it:** `anuncios`, `crm` and `mcp` (`tableros`, when it needs it). **The MCP** is on its own machine and
reaches the internal listener over the private network, like the gateway. The proxy admits `/internal/client-registry/*`
and `/internal/permisos/*` only from the IP of that machine (the same `remote_ip` rule as the ingestion), and the BFF also
requires its credential. Enabling it is part of each installation's deployment.

**Scope:** the whole registry (tens of rows: ID, name, state and Plane projects, with no business data), archived clients
included. **It is not a permission.** That a service knows a client does not allow it to show it to anybody. Before it
shows a person a client, its name or its data, the service checks with `oiksys.permisos.v1` (`comprobar` or `personas`)
that the person has `leer` on that client in that application (and, for the MCP, in `mcp` too). Otherwise it behaves as if
the client did not exist.

Only `GET` and no parameters (400 with any; 405 with another method). Errors: 401 `invalid_service`, 403
`registry_forbidden`, 404 (a peer that is not the proxy, or the API not configured), 503 (database down). JSON
`{"error":{"code":"…"}}`, `Cache-Control: private, no-store`.

```json
{
  "schema_version": "oiksys.client-registry.v1",
  "revision": 41,
  "clients": [ "Client", "…" ]
}
```

`revision` is a counter of the whole registry that goes up with any change: a service that keeps a copy refreshes it only
if it changed. Sorted by `id`. There is no pagination in v1.

## Bridge of permissions in time 1 (UUID ↔ `cl_`)

`oiksys.permisos.v1` names the clients today by the UUID of their Plane project, and so does `oiksys.identity.v1`. The CRM
names them by `cl_` from the first day. Until permissions and identity move to the own ID (time 2), the BFF acts as the
bridge, because it owns both contracts and resolves them in the same database. **This change belongs to
`oiksys.permisos.v1`**; the rule is set here.

- **`cliente` of `GET /internal/permisos/v1/comprobar` accepts both kinds** (additive): a Plane UUID, as today, or a
  `cl_…`.
- **First, what is asked.** A `cl_…` that does not exist in the registry is **denied at once**, before looking at the
  scope: `"*"` does not grant it either. An orphan Plane UUID (of no client) is evaluated, as today, and `"*"` grants it.
  It is the compatibility chosen with what `oiksys.permisos.v1` already does.
- **Then, each element is reduced to a canonical key,** both the one asked and those of the stored list:
  - a `cl_…` that exists in the registry → that same ID;
  - a UUID that is in the `plane_history` of a client → the ID of that client (by the invariant, one at most);
  - a UUID that is of no client → `plane:<uuid>`, which only matches itself;
  - a `cl_…` of the list that does not exist → it matches nothing.
- **Allowed** if the scope is `"*"` or if the canonical key of what is asked is among those of the list. Everything else
  is denied. In particular:
  - **a client without a Plane project** is permitted by `"*"` or by a list containing its `cl_`;
  - **a UUID that is of no client** never permits a `cl_…`, nor the other way round;
  - **two different clients** never share a key, so a permission on A never opens B;
  - **after a change of project** (from P to P2), a list that named P still gives access to the same client, and to nobody
    else.
- **Reference implementation:** `clientAllowed(scope, asked, registry)` in `src/clientes.mjs`, with its tests in
  `tests/clientes.test.mjs`. The bridge of `oiksys.permisos.v1` uses it as it is or reproduces its tests.
- `GET /internal/permisos/v1/personas/<id>` still gives the lists as they are stored. A service that uses them without
  `comprobar` reduces them with the same rule and the registry, and if it cannot (registry down), it denies.
- The resolution reads the registry in the same transaction as the permissions. If it cannot, 503: it never permits because
  of a failure.
- The tests the bridge must have: denial by default; crossed membership (a permission on A, a question about B, in the
  four combinations of UUID and `cl_`); a client with no link; an orphan UUID; a change of project P → P2; and a `cl_` that
  does not exist, **also with `"*"`**.

**`oiksys.identity.v1` does not change in time 1.** Its `clients` are still the UUIDs that Plane gives. A module that works
by `cl_` does not deduce permissions from that list: it asks `oiksys.permisos.v1`, as every API must (#255).

## Administration panel

With the session of whoever administers (`can_manage_roles`), like the rest of `/api/admin/*`. 403 if they do not
administer; the writes carry `Origin` and `X-CSRF-Token`.

| Path | What it does |
|---|---|
| `GET /api/admin/client-registry` | The same answer as the read for services |
| `POST /api/admin/client-registry` | A new client. Body `{name, plane_project_id?, reason?}`. 201 with the client and `schema_version: "oiksys.client-registry.cliente.v1"` |
| `PATCH /api/admin/client-registry/{id}` | A change. Body `{version, name?, state?, plane_project_id?, reason?}`; `plane_project_id: null` unlinks. 200 with the client and `schema_version: "oiksys.client-registry.cliente.v1"` |
| `GET /api/admin/client-registry/{id}/plane-links` | History of the link, from the newest to the oldest |

```json
{ "schema_version": "oiksys.client-registry.links.v1", "client_id": "cl_…", "links": [
  { "link_version": 2, "project_id": "uuid", "from": "…", "to": null, "actor": {"id", "display_name"}, "reason": "…" },
  { "link_version": 1, "project_id": "uuid", "from": "…", "to": "…", "actor": {…}, "reason": null } ] }
```

The errors are `{"error": {"code": "…"}}`, plus the fields named here.

| Answer | When |
|---|---|
| 400 `invalid_client` | A name that is empty, long or has `@`; an unknown state; a `plane_project_id` that is not a UUID; an unknown field; a `PATCH` with no changes |
| 404 `not_found` | The ID does not exist (or does not have the shape of a client ID) |
| 409 `version_conflict` (with `version`) | Somebody changed the client after the read. Read it again; it never overwrites |
| 409 `plane_project_taken` (with `client_id`) | That project is, or has ever been, another client's (see «The ownership of a project is for ever») |

`reason` is optional free text (up to 500 characters) that goes to the history.

Each change enters the log of the panel (`oiksys.audit.v1`), additively, with `kind: "cliente"` and `action` among
`client_created`, `client_renamed`, `client_archived`, `client_restored`, `plane_linked`, `plane_unlinked`.

The BFF does not check against Plane that the project exists: whoever administers chooses the UUID. Checking it with
Plane's API is a later, additive improvement.

## First load

The clients that Anuncios already has (with `clients.id` = the UUID of the Plane project) are added with
`src/sembrar-clientes.mjs`, inside the slot of the BFF: it reads from standard input a list `[{plane_project_id, name}]`
(taken from the `anuncios` database with a read-only query), and by default it only rehearses. It is idempotent: if that
project already belongs to a client (in its `plane_history`), it does not create another, and warns if the name differs.
Whoever operates the installation runs it, with the deployment of the BFF.

## Migration of the consumers

The ID comes in at two times, without ever rewriting the keys of the data that come from Analysis.

**Time 1.**

- **Anuncios:**
  - a migration that only adds `clients.oiksys_client_id` (unique, may be null);
  - a command that fills it from the registry: it looks for the internal key (the UUID the data arrived with) in the
    `plane_history` of each client. It ties the data to the client **once**: it never overwrites a different value, and if
    something does not match it says so, writes nothing and exits with an error;
  - `oiksys-ads.v1` only adds: `GET /clients` carries `oiksys_id`, and the paths `/clients/{client_id}/…` accept the
    OikSys ID too. **Both forms are resolved to the internal key before the authorization is checked**, and the check is
    always made on the internal key. A `cl_…` that is not in the database gives 404, like a client that cannot be seen;
  - with a database, each read of a tied client is confirmed with the registry, as «The ownership of a project is for
    ever» says. It is configured with `ANUNCIOS_REGISTRO_URL` and `ANUNCIOS_REGISTRO_CREDENCIAL` (a file with the service
    credential). Without them, a tied client gives 503;
  - `id` is still the Plane UUID until v2. The internal key of `clients` and its foreign keys **do not change**: they stay
    as an opaque internal key.
- **CRM:** it keeps the OikSys ID as the key of the client from the first day. It reads the registry with its service
  credential and checks each permission by `cl_` with the bridge of `oiksys.permisos.v1`.
- **Tableros:** it may go on with the UUID; it moves to `oiksys_id` when it wants, with no change of contract.

**Order:** the registry (this contract) comes in before the bridge, and the bridge before the CRM serves data to people.
While the bridge is missing, the CRM only serves readers that are services (Anuncios), and Anuncios first makes its own
check of the person.

**Time 2 (later steps).**

- `oiksys.permisos.v1` stores the lists by OikSys ID (a migration translates them with `plane_history`), and
  `oiksys.identity.v1` gives its clients by this ID.
- The ingestion of Anuncios (`oiksys-ads-ingesta.v1`) resolves the client through the registry, or the gateway sends the
  OikSys ID, additively.
- With that, Anuncios stops using the Plane UUID as an ID: `oiksys_client_id` becomes required in another migration, and
  `oiksys-ads.v2` serves the OikSys ID in `id`. The UUID stays only in the link.

## Outside v1

More than one current Plane project per client; voiding a wrong link through the API; checking the project against Plane's
API; merging clients; any business data of the client (accounts, contacts, contracts), which belong to each module.
