# Permissions by person, application, client and action: `oiksys.permisos.v1`

Who may do what, on which clients. Whoever administers decides it in Administración, person by person or by role, the portal's server
keeps it, and the modules and the connector ask it. **Each API that gives or changes data asks again on every request:**
that the proxy, the menu or the connector already looked is not enough. If in doubt, no.

Which sections of the portal a role sees is [`oiksys.access.v1`](oiksys-access-v1.md); who administers is a
[setting](oiksys-config-v1.md); who may open each tool is
[a permission of its own](oiksys-permisos-herramientas-v1.md).

## A permission

A permission is **an application and an action, with a scope of clients**.

| Application | What it governs | By client |
|---|---|---|
| `clientes` | Seeing a client, including its card and contacts. It is also [the limit](#the-list-clientes-is-the-limit) of the others that are by client | yes |
| `plane` | The work in Plane: projects, orders and files | yes |
| `context` | [What the company knows of a client](oiksys-context-v1.md) | yes |
| `anuncios`, `crm`, `tableros` | Each of those modules | yes |
| `mcp` | What the person's own agent may do through the connector | no |
| `reception` | Recepción | no |
| `agente` | The company's agents | no |
| Those of the installation | What [each one declares](oiksys-modulo-v1.md#installation-applications) | as declared |

- **The actions** are `leer`, `editar` and `borrar`. `clientes` only has `leer`; `context` has `leer`, `editar` and
  `confirmar`; `agente` has `usar`, `contexto`, `crear` and `administrar`; an application of the installation has its own.
  **None implies another.** The texts of `context` take the last two only together with `leer`, and `clientes · leer`.
- **The scope** is `"*"`, every client, today's and tomorrow's; or a list of clients, without repeats: up to 1,000 in
  `clientes` and up to 500 in the others. An empty list is «nothing». An application that is not by client only takes `"*"`, yes, or `[]`, no.
- **An agent never has more than its person.** What it may do in an application is what the person may do there **and** in
  `mcp`. Taking `mcp · editar` away leaves the agent only reading, and changes nothing for the person on the web.

### Who decides

1. Whoever is unknown, removed or not classified, and whoever is a guest: **no**.
2. The person's own exception for that application and action. It **replaces** what the role says, to give more or less,
   and does not follow later changes of the role. One that cannot be read is a no, and does not fall back to the role.
3. The template of the person's role today. **Every role starts with `mcp · leer`,** and so does somebody of the team without
   a role yet: they may connect an agent of their own, to read. It opens no data, because the agent still needs what its
   person has in each application. It is taken away like any other. In an application of the installation, neither an exception nor a template
   counts if the role is not one of those that it admits.
4. Otherwise, **no**. A new role starts with nothing else.

A question about a client is a yes with `"*"` or with that client in the list. A question without a client is a yes only
with `"*"`.

### The first owner of a new company

Creating the first account in an empty directory gives that person `clientes · leer` and `context · leer`, `editar` and
`confirmar`, each for `"*"` (including future clients). The account, the four personal exceptions and their four audit
entries by `bff:install` commit together. The role templates and everyone else's access stay as they were.

An owner can narrow or withdraw these grants in Administración. Starting, updating, recovering an account or restoring a
backup never adds them again. A later owner receives no automatic grant. Removing someone from the owners leaves their
personal grants in place while they remain on the team. Review those grants separately when handing over: a former first
owner who stays as an administrator, and whose role has an application for all clients, can still give an agent of the
company every client in it until an owner takes the four grants away. An agent that the first owner connects as themselves
reads the same clients as they do.

The [usual rules for questions](oiksys-requests-v1.md) apply. The first owner can draft and approve an answer to another
person's question addressed to their role. They cannot answer their own question or one addressed to another role.

### The list «Clientes» is the limit

The four rules above say what a person has in an application. **In every application by client, that is then cut to their
`clientes · leer`,** with its exception and its template like any other. An application may give less than the list, never
more. So one change, in the list, takes a client away from a person in all of them, and in any that they are given later.
It counts from the next question, with the 15 seconds that a service may keep an answer.

| In the application | In the list | What they have |
|---|---|---|
| `"*"` | `"*"` | `"*"` |
| `"*"` | Some clients | Those clients, as a list. One that is created later is not among them |
| Some clients | `"*"` | Those clients |
| Some clients | Some clients | The ones that are in both |
| Anything | Nothing | Nothing |

- The project of Plane of a client counts as that client. One that belongs to nobody cannot be in the list: it is left where
  it was given by itself, and it does not come with `"*"` unless the list is `"*"` too. **From the moment it is linked to a
  client, it follows the list like that client:** whoever had it by itself, and has not that client in their list, loses it.
- `fuente` goes on saying who decided in that application: `persona`, or `rol`.
- **It does not reach** the projects that a person has in Plane, which Plane decides, nor
  [the company's agents](#agents-with-permissions-of-their-own), which have only what is given to them.

**A company that was in use before this rule** loses nothing with the update. The first time that the portal starts with it,
before it answers anybody, it writes in each list the clients that the role, or the person with something of their own,
already reached in some application. It does it once, all or nothing, and the log says it was `bff:clients-list`. A list
written there may have more than 1,000 clients: it counts, and nobody can save another until it is shorter. Whoever has a list
of their own, also one written there, keeps it when the one of their role changes. The page of permissions names them before
saving, and says above which roles and people have a client in an application that is not in their list. The names of the
clients that somebody only reached in an application appear from then on in their list. If the portal cannot do it, it
answers 503 `membership_unavailable` to everything until it can.

[What is known of a client](oiksys-context-v1.md) already asked for the list, so nobody gains it with a longer one: where the
list grows, the permissions of `context` are cut, in the same step, to the clients that were in the list before. Whoever had
all in `context` is left with those by name: one that is added to the list later is given to them in both. About a client
that is new in the list, that person gets 403 instead of 404: they see that it exists, and nothing of what is known.

### A client has two identifiers

A list, and a question, may name a client by its `cl_…` of the [registry](oiksys-client-registry-v1.md) or, except in
`clientes`, by the UUID of its Plane project. They are the same client:

- The UUID of a project that is or was of a client counts as that client. One that belongs to nobody only matches itself.
- A `cl_…` that is not in the registry is a no, also with `"*"`. In a stored list it matches nothing and does not spoil
  the rest.
- An archived client still matches in `comprobar`, and never appears in `clientes`. In the application `clientes` it is a
  no in both.

Whoever reads the lists applies the same rule, or denies.

### Client directory

`clientes · leer` lets a role or a person see that a client exists, with its name and its `cl_…`, in every installation.
It opens the client page and [card, including contacts](oiksys-client-card-v1.md). Each application still needs its own permission. It takes only `cl_…`, or `"*"`. A client that is taken
away from it is only seen by whoever is [a member of its project in Plane](oiksys-bff-my-clients-v1.md).

## Administration

Only whoever administers (`can_manage_roles`).

**Only an owner changes access for administrators.** This includes the template of every role in the current
[`administran.roles` setting](oiksys-config-v1.md), personal exceptions for anyone assigned one of those roles, and
the exceptions of every configured owner. It applies to clients, applications and tools, including removal of an
exception to restore an inherited grant. The phone from which somebody speaks to their agent
(`POST /api/admin/whatsapp-binding`) follows the same rule: to put, confirm or take away the one of an owner or of whoever
administers is for an owner, and 403 `forbidden` for anybody else. A person keeps their stored assignment while disabled
or classified as a guest. The server checks the caller and the targets under the same lock as role and settings changes, before writing any part of
the batch. Existing assignments, invitations and grants stay in place.

Administrators can still invite other people into ordinary roles and grant them clients. The portal records who invited
each person and who granted access. It cannot tell whether somebody controls a second address and signs in as that
other person. A personal agent reads with its person's grants. A company agent has separate grants. Previewing a menu
as another role does not change the person or their permissions.

`GET /api/admin/permisos`:

```json
{"schema_version": "oiksys.permisos.v1", "version": 4,
 "apps": [{"id": "anuncios", "label": "Anuncios", "por_cliente": true},
          {"id": "citas", "label": "Citas", "por_cliente": true, "roles": ["paid"]}],
 "actions": ["leer", "editar", "borrar"],
 "app_actions": {"agente": ["usar", "contexto", "crear", "administrar"], "clientes": ["leer"],
  "context": ["leer", "editar", "confirmar"]},
 "action_labels": {"context": {"leer": "Leer", "editar": "Escribir", "confirmar": "Confirmar"}},
 "agent_apps": ["plane", "anuncios", "crm", "tableros"],
 "roles": [{"id": "paid", "label": "Paid"}],
 "team_default": {"mcp": {"leer": "*"}},
 "templates": {"paid": {"anuncios": {"leer": "*", "editar": ["cl_…"]}}},
 "exceptions": {"<user_id>": {"anuncios": {"borrar": []}}},
 "invalid": [{"role": "paid", "app": "tableros", "action": "leer"}, {"user_id": "<user_id>", "app": "crm", "action": "leer"}],
 "agents": [{"agent_id": "ag_…", "name": "Resumen semanal", "state": "active"}],
 "agent_grants": {"ag_…": {"anuncios": {"leer": ["cl_…"]}}}}
```

- `team_default` is what every role starts with. `templates` already has it, until somebody takes it away.
- `app_actions` replaces `actions` for the applications it names. `action_labels` has the names of the actions of `context`
  and of the applications of the installation.
- `roles`, only in an application of the installation, are the roles that `roles.json` admits in it. A permission of that
  application for another role, or for a person who has another one or none, is accepted, saved and listed, and gives
  nothing until the role is admitted. Whoever shows permissions says so and does not offer it.
- `invalid` lists the permissions that cannot be read, of a person (`user_id`) or of a role (`role`). They deny until somebody
  saves them again or takes them away, and the rest of what that person has goes on. Administración names each one.
- With tools on it also carries [their permissions](oiksys-permisos-herramientas-v1.md#administration-apiadminpermisos).

`PUT /api/admin/permisos`, with `Origin` and `X-CSRF-Token`: `{"version": 4, "changes": […]}`, from 1 to 200 changes in
256 KiB, each to a different place. All of them are saved, or none. A list of 1,000 clients takes about 32 KiB.

```json
{"kind": "rol", "role": "paid", "app": "anuncios", "action": "editar", "clients": "*"}
{"kind": "persona", "user_id": "<user_id>", "app": "anuncios", "action": "borrar", "clients": []}
{"kind": "agente", "agent_id": "ag_…", "app": "anuncios", "action": "leer", "clients": ["cl_…"]}
```

`"clients": null` leaves a role with nothing there, and a person with what their role says. An authorised caller
can also remove an exception for somebody who left.

When handing over clients after a departure, the same PUT also sends
`"handover": {"from": "<uuid>", "roles": {"<uuid>": "member", "<recipient uuid>": "member"}, "revision": 7}`.
It names the disabled person, the roles shown for them and every recipient, and the registry revision.
The page disables the account first, independently. Failure of the handover never restores access.
Reactivating the person who left does not remove any clients or application permissions given to the recipients.

- The same administrator rules apply. Both sides must be ordinary team members with a role. A disabled
  recipient, guest, administrator, agent or role cannot receive a handover.
- For each recipient, the page adds the active clients to `clientes.leer`. Existing actions now apply within
  that list. A separate, initially unchecked choice per recipient and client adds the missing actions only.
  These are personal exceptions, preserving all other scopes. Project membership in Plane and channel
  membership in Slack are separate. No agent settings or consent change.
- Under the permissions lock, the server checks the version, revision and roles, and verifies that the changes
  only add clients from the departed person's stored assignment. Each extra action must be by client, admitted
  for both roles, granted to the departing person after the list limit, and apply to a client added for that
  recipient in this same batch. A mismatch rejects the whole batch (`409 version_conflict` for stale choices).
  [The log](oiksys-team-v1.md#the-log-get-apiadminaudit-oiksysauditv1) records the source and additions with each change.

For `kind: "agente"`, an owner can grant any scope. Other administrators may add only clients they can read in that
application when saving, after the limit of «Clientes». Only an effective `"*"` lets them add `"*"`. They can keep or
remove any existing grant, including one made by an owner. A client's current and past Plane projects count as that
client. The same rule covers a [first link](oiksys-client-registry-v1.md#administration-panel) that gives an agent a new client.

| Answer | When |
|---|---|
| 200 `{"version"}` | Saved. It counts from the next question |
| 400 `invalid_permissions` | An application, action or role that does not exist, a badly formed scope, no changes or repeated ones, or a permission for somebody who is not of the team |
| 400 `too_many_clients`, with `max` | A list is longer than what that application takes |
| 400 `agent_action_not_enabled` | `editar` or `borrar` for an agent |
| 403 `own_permissions` | A non-owner tries to change an administrator's exceptions or the template of a role that administers |
| 403 `agent_grant_out_of_scope` | A change would give an agent more access than the administrator can grant. The whole batch is refused |
| 403 `forbidden` | Whoever writes does not administer, looked at again when saving |
| 409 `version_conflict`, with `version` | Somebody changed something after it was read. Read it again |
| 503 `updating`, with `Retry-After: 30` | The proxy answers it, and nothing is saved. OikSys is being updated and the portal is already open, but the release is not confirmed: if it went back, a permission for an action that only the new applications have would stay without anybody being able to take it away, and close the way to their updates (T) with the real proxy |

These errors are `{"error": "<code>"}`. Each change is written in the log of the panel with who, when, the previous value
and the new one. `version` goes up with each.

With Plane and [the classification of Plane](oiksys-identity-v1.md#team-or-guest) in force, a person of Plane may get
exceptions before they first sign in. If they then turn out to be a guest, the exceptions are removed.

## Questions from a service

Only through the internal listener of the proxy, `http://proxy:8081`: from the public one `/internal/*` is a 404. The
service sends `Authorization: Bearer <credential>`. Whoever operates the installation writes the credentials in the
private file of `OIKSYS_PERMISOS_SERVICES_FILE`, which holds only the SHA-256 of each. Without the file these addresses
are 404.

```json
{"mcp": {"token_sha256": "<hex>", "apps": ["*"], "scopes": ["identidad:person"]},
 "anuncios": {"token_sha256": "<hex>", "apps": ["anuncios"], "client_registry": "read", "directorio": "read"}}
```

| Key | What it lets the service do |
|---|---|
| `apps` | Ask about those applications. `["*"]` is all except `agente`, and gives none of the other keys |
| `client_registry: "read"` | Read the [registry of clients](oiksys-client-registry-v1.md) |
| `directorio: "read"` | Read the [directory of addresses](oiksys-directorio-v1.md) |
| `scopes`: `identidad:person` | Ask [who is behind a connection](oiksys-mcp-person-v1.md) |
| `scopes`: `identidad:resolve` | Ask [who a user of Plane is](oiksys-identity-v1.md#who-a-user-of-plane-is) |
| `scopes`: `mcp-connect-consent` | Only `mcp`: the consent of [the connections](oiksys-mcp-connect-v1.md) |
| `scopes`: `apps:read` | Only `mcp`: [read tasks through the installed application](oiksys-app-reads-v1.md) for a person's connection |
| `scopes`: `apps:propose` | Only `mcp` can prepare [a list of changes](oiksys-proposals-v1.md) for a person's decision |
| `scopes`: `context:read` | Only `mcp`: read [what is known of a client](oiksys-context-v1.md#for-the-agent-of-a-person) for the agent of a person |
| `scopes`: `context:propose` | Only `mcp`: [leave texts about a client waiting](oiksys-proposed-texts-v1.md#for-the-agent-of-a-person) for the person of an agent. It keeps none |
| `scopes`: `requests:agent` | Only `mcp`: [ask, read and draft a request](oiksys-requests-v1.md#for-the-agent-of-a-person) for the agent of a person. It approves nothing |
| `jev: "productor"` | Write [the state of the reading of ads](oiksys-jev-lectura-v1.md) |
| `agent_subjects: "write"` | Only `agente`: register agents, below |

An application that is no longer installed is ignored, with a line in the server's output. A service that loses its
last listed application loses its credential for everything. The same applies to the application's own service,
identified by the same ID in its application list, installation policy, module folder or module and peer settings.
This includes wildcard credentials when only the folder remains.

**Delete the application's credential first.** Once every reference is gone, the portal cannot distinguish a
leftover credential with other scopes from an independent service. At startup it names dropped credentials
and lists active services without a matching built-in or installed application. Check that list against the
services you run. Other services keep their existing scopes and the registry and permissions APIs through
the configured proxy, even if no module receives passes.

### The three questions

**Everything a person may do**, only in the applications of the service. `<user_id>` is the `sub` of
[`oiksys.identity.v1`](oiksys-identity-v1.md). It is what they have, already cut to the list `clientes`.

```text
GET /internal/permisos/v1/personas/<user_id>
{"schema_version": "oiksys.permisos.v1", "user_id": "<uuid>", "member_type": "team", "role": "paid",
 "permisos": {"anuncios": {"leer": "*", "editar": ["cl_…"]}}}
```

- Only what is granted is there: an action that is missing is a no, and no list is empty.
- **A list here may be longer than what can be saved,** because an application with `"*"` gets the whole list `clientes`, in
  each action. With 1,000 clients that is 32 KiB for each. The connector takes 10,000 clients in a list and 4 MB in all. Beyond
  that it denies everything to that person, and its log says so: `permissions_too_long`.
- **A service with `["*"]` receives applications it does not know,** such as those of the installation, and ignores them. If
  it does not understand what it reads of one that it does know, it throws away the whole answer and denies. The connector
  does this for people and for agents.

- **An application that [keeps personal keys](oiksys-way-out-v1.md), and [the bot of the company](oiksys-telegram-v1.md), also gets `agents_generation`,** the UUID that changes when the access of this person ends,
  or `null` if nobody has that `<user_id>`. The keys it keeps are good for one generation.
  And `name`, the one that person has in OikSys, or `null` for whoever is not of the team now. No other service gets either.
- **The one that [keeps the mailboxes](oiksys-mail-v1.md) also gets `email`,** the address that this person of the team proved in the company's own
  sign-in ([when it is valid](oiksys-directorio-v1.md#when-an-address-is-valid)). It is `null` if there is none, or if two active people proved the
  same one. No other service gets it here.
  And `manage_people`, whether they administer now. A mailbox of the company can take longer to connect than the pass of whoever connects it lasts, and it is asked again before anything is kept.

`member_type` is `client` for a guest and `null` for somebody unknown, removed or not classified, both with empty
`permisos`.

**One yes or no**, the one that opens a client's data. `cliente` is optional.

```text
GET /internal/permisos/v1/comprobar?persona=<user_id>&app=<app>&accion=<action>&cliente=<client>
{"schema_version": "oiksys.permisos.v1", "permitido": true, "fuente": "rol"}
```

`fuente` is who decided: `persona`, `rol`, which includes what every role starts with, or `ninguna`.

**Which clients**, to draw a list without asking one by one. It does not open any of them: that is `comprobar`. Only for
an application by client.

```text
GET /internal/permisos/v1/clientes?persona=<user_id>&app=<app>&accion=<action>
{"schema_version": "oiksys.permisos.v1", "user_id": "<uuid>", "app": "crm", "accion": "leer", "todos": false,
 "clientes": ["cl_…"], "registro_version": 41, "permisos_version": 7}
```

- `clientes` has the active clients of the registry, always as `cl_…` and sorted. With `"*"`, `todos` is `true` and they
  are all there.
- `registro_version` is the `revision` of the registry. `permisos_version` goes up with anything that can change
  somebody's scope: a permission, a role or the state of a person. The same pair is the same list. It is not the
  `version` of the panel.
- Somebody unknown, removed or a guest gets 200 with none.
- **With `con=proyectos`** there is also `proyectos`, `{"cl_…": "<uuid>"}`: the project of Plane that each client of `clientes` has
  now. One without a project is not there. Neither are the projects that it had before. **Only an installed application that
  [keeps personal keys](oiksys-way-out-v1.md) may ask for it, and for itself:** any other gets 403 `app_forbidden`.
  For `plane-tasks` and `leer` only, `office` gives the ID of [the company's own context](oiksys-context-v1.md)
  when exactly one client in this person's `clientes` is named `La oficina`. Otherwise the field is absent. This identifies
  an office that needs no project without changing either `clientes` or `proyectos`.

- **With `con=otros`** there is also `otros`, a list of clients: of the active ones that this person reads (`leer`) in that application, those where
  somebody else of the team reads and has the action too. So an application where one person decides on what another one did can say that there is
  nobody else yet. It says neither who nor how many. **Only an installed application may ask for it, and for itself:** any other gets 403
  `app_forbidden`. A portal of before answers 400, and then the application does not know.

**Checking a company account before reading it**, without a person's pass:

```text
GET /internal/permisos/v1/clientes?app=<app>&con=activos
{"schema_version":"oiksys.permisos.v1","app":"adverts","clientes":["cl_…"]}
```

Only the service named for that installed application, with the application in its scope and an accepted way out with
`clave.de: "empresa"`. Other services get 403, including one with access to every application under another name.
Only those two parameters. The IDs are all the active registry entries, without names or projects. This list checks
whether a tie is still active. It grants no access to a person. The reader asks afresh for every run and skips the
account if its client is absent. If the list is unavailable or malformed, the reader reads no account and shows
the failed night to the administrator. It retries that day, so a short backup outage clears itself. Any other value of `con` is 400.

The three answers, and that of an agent, carry a strong `ETag`, `"<hash of the body>"`, and are 304 with the same
`If-None-Match`. Whatever is between the portal and the service leaves it as it is: with a weak one (`W/"…"`) the connector
rejects the answer about everything a person or an agent may do. **A service keeps an answer 15 seconds at most.** If the
portal does not answer, or answers something it does not understand, it denies: it never uses an old one.

| Answer | When |
|---|---|
| 400 `invalid_request` | A parameter is missing, unknown, repeated or badly formed |
| 401 `invalid_service` | No valid credential |
| 403 `app_forbidden` | The application is not among those of the service, or it has none |
| 404 `not_found` | It does not come through the proxy, or no credentials are configured |
| 405 `method_not_allowed` | Another method |
| 503 `unavailable` | The permissions or the registry cannot be read |

These errors are `{"error": {"code": "…"}}`.

## Agents with permissions of their own

An agent that does not act for a person is a subject here, with an ID `ag_` and 20 characters of `a-z2-7`. It has only
what is given to it: `leer`, in the applications of `agent_apps`. Those are `plane`, `anuncios`, `crm` and `tableros`, and
the ones of the installation that admit agents.

- `PUT /internal/permisos/v1/agentes/<agent_id>` with `{"name", "state"}` registers it or changes it: 204. `state` is
  `active`, `paused` or `deleted`, and `name` has 256 bytes at most. Only the service `agente` with
  `agent_subjects: "write"`; another gets 403 `forbidden`. Deleting an agent removes its permissions, and its ID is never
  used again: 400.
- `GET` of the same address gives `agent_id`, `state` and `permisos`, with the rules of those of a person.
  `state` is `null` if it does not exist.
- `comprobar` takes `agente=<agent_id>` instead of `persona`. Unknown, paused or deleted is a no. `fuente` is `agente` or
  `ninguna`.

## Taking one client away

When a person’s own `clientes.leer` grant changes, the same local transaction compares their effective clients before
and after, including the role and wildcard. During a suspension only this comparison uses the assigned list the
person would have on return. All access checks still deny the suspended person. For each active client lost with
a current or former Plane link it records the person, generation, client, last linked project, link version, workspace and time for [administrator follow-up](oiksys-team-v1.md#taking-one-client-away).
Restoring a grant removes its pending check. Repeating a withdrawal after a return starts a new check. This does not
change any grant, write to Plane, or call another service. It does not record bulk role edits or application-only changes.
