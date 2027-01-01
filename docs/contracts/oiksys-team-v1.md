# People in OikSys and in Plane: `oiksys-team.v1`

What Administración asks to match the people of OikSys with those of Plane, to remove somebody from both and to show
its log. Sections 1 and 2 are answered by the service of the module Equipo, which exists only in an installation with
Plane and **is not in this repository**: here are the pages that use it (`public/_frame/v1/admin*.js`), and they rely on this.
Without Plane, Administración works with the portal alone.

## Who answers and how

Every route `/api/equipo/v1/*` arrives through the installation's proxy with the signed identity of
[`oiksys.identity.v1`](oiksys-identity-v1.md) (`aud=equipo`, `member_type=team`). The service checks it, and asks `me`
again on each request, because only that says whether the person still has `manage_people` and `see_clients`. Writes also
need the CSRF protection of the proxy. Errors are `{"error": {"code": "…"}}`: 400 a request that is not valid, 401 no
identity, 403 without permission, 404 no such person, 409 a state that does not allow it, 503 without a database or a
source of identity. Answers are private and are not stored.

## 1. `GET /api/equipo/v1/personas`

The directory of Plane, only for whoever has `manage_people`, without parameters:

```json
{"schema_version": "oiksys-team.personas.v1", "include_clients": false,
 "plane": {"people": [{"id": "<UUID in Plane>", "display_name": "…", "first_name": "…", "last_name": "…",
                       "role": "admin", "active": true}]}}
```

- `role` is `admin`, `member`, `guest` or `unknown`. A name may be `null`.
- Guests come only if the setting `personas.incluir_clientes` is on, and `include_clients` says so. The service leaves
  them out; the browser does not hide them.
- If Plane is down or its answer is not valid, **424** `plane_unavailable`. It is not a 5xx because the proxy turns those
  into «the module is down», and then nothing would be seen. It answers within 5 seconds.

The page joins it with `GET /api/admin/people` (section 3) by the ID of the person, and says who is only in Plane, only
in OikSys or deactivated in Plane. With the 424, or any other failure, it shows the people of OikSys and says that Plane
does not answer. With a 404 the installation has no such service, and nothing is said of it.

## 2. Removing somebody from OikSys and from Plane

**Previous service only.** The portal now sends only step 2 on a new departure. It no longer creates or confirms a Plane removal.
It can still read older intentions. A standalone installation reads [membership through the way out](oiksys-way-out-v1.md#membership-checks)
and leaves the actual removal to the administrator. The following describes the previous service's protocol for existing records.

| Step | Request | What happens |
|---|---|---|
| 1 | `POST /api/equipo/v1/bajas` `{"user_id": "<UUID in OikSys>"}` | The intention is prepared, with the person's link to Plane as it is now. 409 if the person already has one in a state that blocks (below) |
| 2 | `POST /api/admin/identities`, `desactivar` | The portal removes the person from OikSys and ends their sessions. Only an owner can remove an administrator. The portal does not wait for Plane |
| 3 | `POST /api/equipo/v1/bajas/<id>/confirmar` `{}` | Only whoever prepared it. The service checks that the person is removed and the link is the same, and removes them from Plane. If not, it cancels without touching Plane |

`GET /api/equipo/v1/bajas` gives `{"schema_version": "oiksys-team.bajas.v1", "bajas": [{"id", "persona", "actor",
"estado", "resultado"}]}`, the open ones. The other routes answer `{"schema_version": "oiksys-team.baja.v1", "baja"}`.
All take `{}`:

| `POST /api/equipo/v1/bajas/<id>/…` | For |
|---|---|
| `reintentar` | Trying again after Plane refused or did nothing. Person and link are checked again |
| `cancelar` | Giving up, before activating the person again. If something was sent, the service first makes sure of its result |
| `comprobar` | Repeating a check that is pending |
| `recuperada` | Closing it when the person was activated again: only if their membership in Plane is active or does not exist |

| `estado` | Meaning |
|---|---|
| `preparada` | Nothing has been sent to Plane |
| `enviando`, `desconocida` | Sent, and it is not known yet whether it was done. The service goes on checking; it does not send it twice |
| `no_aplicada`, `rechazada` | Plane did not do it. It can be tried again |
| `verificar_bff` | Done in Plane; the person's state in OikSys is still to be checked |
| `reactivada` | The person was activated again, or their link changed, after the removal from Plane. **Their membership is recovered by hand in Plane** |
| `hecha`, `cancelada`, `resuelta` | Closed |

Only `preparada`, `enviando`, `desconocida`, `no_aplicada` and `rechazada` block: a person has one intention at most in
those states. One in `verificar_bff` or `reactivada` stays open and visible, and another removal can be prepared beside
it. An outage never counts as done.

## 3. What the portal's server answers

Only for whoever administers (`can_manage_roles`, otherwise 403), only `GET` (405) and without parameters (400), except
those of the log.

| Route | Answer |
|---|---|
| `GET /api/admin/people` | `{"schema_version": "oiksys.people.v1", "users": [{"id", "display_name", "role", "is_guest"}]}`. Guests, only with `personas.incluir_clientes` |
| `GET /api/admin/clients` | `{"schema_version": "oiksys.clients.v1", "clients": [{"id", "display_name"}]}`: the guests, always |

A name that contains `@` comes out empty.

### The log: `GET /api/admin/audit` (`oiksys.audit.v1`)

`limit`, from 1 to 200, 50 by default; `before`, the `next` of the previous page; and `about`, the ID of a person, for
only what was done to them. When a portal account and its linked Plane person have different IDs, either ID finds
entries targeting both. Each entry keeps the original `target`. Anything else is 400.

```json
{"schema_version": "oiksys.audit.v1", "next": "1761900000000:rol:12", "entries": [
  {"at": 1761900000000, "kind": "rol", "action": "role_confirmed", "actor": {"id": "…", "display_name": "Ana"},
   "target": {"id": "…", "display_name": "Luis"}, "before": null, "after": "paid"}]}
```

From the newest to the oldest, with `at` in milliseconds. `next` is opaque, and `null` on the last page. `actor` and
`target` may be `null`; their name is the last one known, or empty.

In Administración, `?ver=registro` groups these entries by day on the company clock. The latest stays above the list.
Filters and word search apply to the pages loaded so far, including the actor's name even for one's own changes.
«Ver más antiguas» continues with `next` and keeps the filters. [What agents did](oiksys-agent-reads-v1.md) opens separately.

| `kind` | `action` | Fields of its own |
|---|---|---|
| `rol` | `role_confirmed` | `before`, `after` |
| `ajuste` | `setting_changed` | `key`, `before`, `after` |
| `acceso` | `access_changed` | `role`, `section`, `before`, `after` |
| `permiso` | `permission_changed` | `scope`, `role?`, `app`, `operation`, `before`, `after`, `handover?` |
| `aplicacion` | `link_added`, `link_removed` or `application_saved` for other program settings | For a link added or removed, `program` is its name at that time or empty when unsafe to display. No URLs, contact details or previous lists. One entry per saved version. |
| `cliente` | `client_created`, `client_renamed`, `client_archived`, `client_restored`, `plane_linked`, `plane_unlinked` | `client: {id, name}`, `before`, `after` |
| `lista` | `list_loaded`: the clients and people that came in [from a list](oiksys-lists-v1.md) | `clients`, `people`: how many |
| `membresia` | `membership_changed` | `before`, `after` |
| `mfa` | `mfa_required`, `mfa_by_role` | |
| `agente` | `agent_ended`, `agent_end_requested` if the connector has not confirmed it: [the agents of a person](oiksys-agent-connections-v1.md) | `program` |
| `github` | `connect_requested`, `disconnect_requested`: an owner asked for it and nobody knows whether it was done. When it is known, it is an `ajuste`: [connecting GitHub](oiksys-handed-in-v1.md#connecting-github) | `organisation` |
| `problema` | `problem_deleted`: who deleted it and whose it was, and nothing of [what it said](oiksys-problems-v1.md#when-somebody-leaves-and-what-is-deleted) | |
| `identidad` | Below | |
| `invitacion`, `adopted_resend` | The steps of an invitation, and sending an enrolment again | |

For a [client handover](oiksys-permisos-v1.md#administration), each permission entry adds
`handover: {from: {id, display_name}, clients: ["cl_…"]}`. The actor gave the target that action
on exactly those clients because `from` left. The client IDs are the additions at the time, even
when `before` or `after` is null because the role supplied the grant.

The codes of `identidad` do not change:

- Accounts: `user_created`, `user_created_from_plane`, `user_adopted`, `user_active`, `user_disabled`,
  `identity_linked`, `identity_unlinked`, `plane_linked`, `email_set` and `email_cleared_<reason>`.
- Emergency sign-in: `emergency_issued` and `emergency_login`. Their `actor` is `null`, because the order is run on the
  host and identifies nobody; `target` is the administrator who gets in.
- Host recovery records `recovery_requested` and `recovery_sent` with a null actor. Restoring an owner can also record
  `identity_linked` and `user_active` with that same actor.
- Probes of the modules: `probe_created`, `probe_expired` and `probe_revoked`.
- Recovery: `recovery_requested` and `recovery_sent`, also run on the host, with `actor` `null`.

It never gives an email address or the identifier of the sign-in. The page names the author of an entry of `identidad`
without `actor` as whoever administers the server, and shows an `action` it does not know as it is.

What the agents of the people did is not here: it is [apart](oiksys-agent-reads-v1.md), in the same page.


## Following a departure · `oiksys.departures.v1`

Only a live team administrator may read or write `/api/admin/departures`, with the usual Origin and CSRF checks
for POST. The portal checks the session and role again inside the transaction. No personal token, tool or agent route.
No outside account or key in either direction. A company departure returns no client or project.

A successful `desactivar` already writes one `user_disabled` audit event and ends the person's sessions and
[agents](oiksys-agent-connections-v1.md). That event now also keeps the previous generation and the installation's
programs. A missing list, an outside failure or an interrupted browser cannot prevent the cut. The administrator's
link list is versioned separately under the same lock. At read time the portal uses the last list saved before the event.
A retry does not create an event. Reactivation hides the old departure. A later departure, even of that person, starts
again. A company agent retains its own grants. The company agent directory has no field for its human supervisor,
so the page reminds administrators to check these agents separately when they exist.

For each installed [outside MCP program](oiksys-outside-mcp-v1.md), the event keeps a manual reminder
`{id:"mcp:<application id>", kind:"link", name, personalKey:true}` when the team member has global `leer`
at the cut. The portal uses the effective permission, including personal exceptions, in the same transaction.
An unreadable permission leaves a reminder too. This is separate from the shared link list. It records the
program name even if the card is removed later. It cannot reconstruct earlier departures or grants withdrawn
before the cut. Losing a client alone creates no such reminder.

Disabling the person stops OikSys using their key. The way out removes it separately. The administrator
closes any outside account there and records `done` here. No request goes to the program to check or close
the account. The card supplies no membership management address, so the reminder has no link.

* GET returns `{schema_version, version, programs, cards, departures, projects, confirmedProjects}`.
  `programs` is the shared list. `cards` lists the possible `personalKey` reminders for installed programs, with the
  same four fields as in a departure. These are read-only and imply neither permission nor an outside account.
  For a particular person, replace `cards` with the result of `?leaving`, never add both.
  Each departure has `event` (audit ID as text),
  `user_id`, `at` (Unix milliseconds) and its own `programs`. A program has `id`, `kind` (integrated, connected or link),
  a name or the installation's mail/password identifier and, for outside services with known addresses, `url`, `manage` and an optional
  `responsible` (defaults to Administration). When Plane is connected, `application: {id, name, key}` identifies the installed
  Tareas application and the page where each person keeps their key. The [team menu](oiksys-work-v1.md#who-controls-access) receives only the current custom links,
  projected to the name and public destination by ID. `checked` and `failed` are milliseconds of the last attempt and first
  consecutive failure. A successful closure has `finished: {id, name}` of the administrator. For automatic closure
  the page credits Plane. The list shows open work first and keeps closed rows in the person's detail.
  An open Plane line has `due`: whether the page may look at it by itself now. It is true for whoever may take that person
  out, when nobody has looked in the last five minutes, or in the last one if that look could not tell.
* GET `?catalogue=1` returns `{schema_version, catalogue, cards}` for the administrator's applications page and guide.
  `catalogue` projects the same shared list to `id`, `kind` and optional `name`. No assignments, addresses, people or events.
  `cards` is the same list of possible reminders. This query and `leaving` are mutually exclusive.
* GET `?leaving=<person>` returns `{schema_version, leaving}`: the reminders with `personalKey` that taking that person out now
  would leave, which `programs` does not name. The page asks for them before anybody presses. It reads and writes nothing.
* POST `{action:"save",version,name,url,manage,responsible,responsible_id?,id?}` adds or edits one link. HTTPS only, no credentials,
  query or fragment. The installation's own links only allow changing the responsible person and the manual management
  address. `{action:"remove",version,id}` drops a custom link for future departures. Limits are 50 entries, 60 characters
  per label and 512 per address. A stale version gets 409.
  Optional `responsible_id` is the UUID of an active team member. On save, `responsible` must match that
  member's current display name (409 if the person left or the name changed). Without the ID the label
  is free text and replaces any previous assignment. Never resolve a label to a person. Only the
  administration reading includes the ID, both on the current program and in the snapshot of each
  departure. The assignment grants no access, sends no notice and never changes earlier departures.
* POST `{action:"done",event,program}` for a manual reminder, or `"check"` for Plane. Only a
  [conclusive negative](oiksys-way-out-v1.md#membership-checks) closes Plane automatically. The person who submitted it and the time remain recorded. A repeated close leaves the first untouched.
  Unknown or superseded work gets 409. Successful writes return `{saved:true}`, including a recorded inability to check.
  `why: "no_key"` is added when the reason is the key of whoever looks, and the page sends them to `application.key`.
  Read again for the outcome. No background use of personal keys.
* Only whoever may take that person out closes what is left of them. `done`, `check` and `confirm` follow the same rule as
  `desactivar`: of an administrator, only an owner. Any other administrator reads the lines, gets 409 and has no button.
* The page looks by itself only at the lines that are `due`, on opening Administration, after a departure and on returning
  to it, and adds `auto: true`. Those looks share what was read of a place and leave the administrator half of their
  minute in Plane. When that half is spent the answer is `{saved:false}`: nobody looked, nothing is written, the page
  stops there and the line waits for another visit. The button, and coming back from the page of Plane where somebody is
  taken out, look again whenever it was, without `auto`.
* «Marcar hecho» is sent six seconds later, or on leaving the page, and until then «Deshacer» takes it back. The portal
  receives nothing that was taken back. Once it is written there is no way back, as before.

### Confirming an inconclusive Plane check

Only after a failed check, an administrator who has checked separately in Plane can POST
`{action:"confirm", event, checked}` for the workspace or `{action:"confirm", id, checked}` for a client withdrawal.
The live access rules still apply. The last check must have failed and its exact timestamp must match.
A known active member, stale attempt or repeated confirmation gets 409. This records no action in Plane.
The immutable receipt includes the administrator ID, name and time. It is never credited to Plane.
The workspace program returns `finished: {id, name, at}`. The project moves from `projects` to `confirmedProjects`
with the same receipt while that withdrawal is still current and visible. Later withdrawals never reuse a receipt.
The upgrade rechecks earlier automatic closures, including those since step 55. They did not record whether the account ID was known. Manual confirmations are preserved.

## Taking one client away

* POST `{action:"preview", person, client}` checks a current, manageable grant while the administrator edits a
  person's client list. The portal resolves the current project itself. The answer is `{member:true, manage}` with the
  project members URL, `{member:false}` for confirmed absence, or `{member:null}` for an inconclusive read. An administrator who does
  not have that client in Tareas gets `{member:null, who}` without a request to Plane: `who` has the names of the
  administrators who may look, and may be empty. With `auto: true` it may use a list of up to 20 seconds before. No work is
  saved by a preview. Neither a slow answer nor a failed check delays saving the permission.
* GET includes `projects`, the pending [client withdrawals](oiksys-permisos-v1.md#taking-one-client-away).
  Each has `id`, `person`, `client`, client `name`, nullable project members URL `manage`, and nullable `checked` and `failed`
  in Unix milliseconds. POST `{action:"project",id}` checks only that recorded loss. It returns `{saved:true}` as
  for a workspace check. A complete negative read clears it. An inconclusive read keeps it with the first failure time.
* `project` and `confirm` need the client in Clientes and in Tareas, and whoever may take that person out, as above. An
  open row also has `due`, false for anybody else. `auto`, `why` and `{saved:false}` mean the same as for a departure.
* An administrator without the client in Tareas still sees that something is left: `manage`, `checked` and `failed` are null
  and `who` has the names of the administrators who may look. Without the client in Clientes, `client` and `name` are null
  too, and only whoever may take that person out sees the row: it says that a client is left and not which one. Neither of
  them can check or confirm it, nor sees what was confirmed. No self-checks. Hidden or stale
  requests get 409. The administrator, person, grant, generation and link must still match after a read.
* The reminder belongs to the project recorded when the client was withdrawn. It is hidden while the person
  is disabled or the client is archived and returns if the loss still applies. If the link changed or was removed,
  `previous: true` marks the original project URL. The portal cannot check another account generation or a
  detached project. The attempt stays inconclusive and can be confirmed by hand. Restoring the client clears
  the reminder. A new withdrawal gets a fresh ID.

Proved by `tests/departures.test.mjs`, `tests/project-departures.test.mjs`, `tests/departures-follow.test.mjs` and
`tests/departures-page.test.mjs` with an invented Plane.
