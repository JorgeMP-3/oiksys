# The card of a client: `oiksys.client-card.v1`

What a client looks like, what it is and who to talk to there: its logo, its colour, one line («Panadería con tres tiendas») and
the people of that company whom the team calls or writes to. The portal's server keeps it and decides on every request.

- **All of it is as private as the client.** That includes the colour, the logo and its address. For whoever does not see the
  client, every route answers as for one that does not exist, also when they lose it with the page open.
- **A contact is a person outside, with their data.** Only the last version is kept. When it is removed, its row is deleted, and
  what stays is its identifier, which says nothing of anybody. No log has a name, a telephone or an address.
- An archived client gives nothing to anybody. Its card stays kept.

## Who may

| To | It takes |
|---|---|
| Read all of it | Seeing the client: being given it in [`my-clients`](oiksys-bff-my-clients-v1.md), for whatever reason |
| Write the card, and write or remove a contact | Seeing it, and `context · leer` and `context · editar` on it: the same as for [what is known of the client](oiksys-context-v1.md#who-may) |

Administering gives nothing by itself. No new permission exists for this. Whoever could already write what is known of a client can
write its card too.

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the
fields shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/my-contacts` | | Everyone to call across the clients this person may see |
| `GET /api/bff/v1/clients/<client>/card` | | The card and its contacts |
| `PUT /api/bff/v1/clients/<client>/card` | `{"version", "line", "colour", "logo"}` | Writes the three |
| `PUT /api/bff/v1/clients/<client>/contacts/<id>` | `{"version", "name", "role", "phone", "email"}` | Writes a new contact, with `version: 0`, or changes one |
| `DELETE /api/bff/v1/clients/<client>/contacts/<id>` | `{"version"}` | Removes it. It cannot be undone |
| `GET /api/bff/v1/clients/<client>/logo/<id>.png` | | The picture. Its address comes in the card and in `my-clients`: nobody builds it |

```json
{"schema_version": "oiksys.client-card.v1",
 "client": {"id": "cl_…", "name": "Panadería Calamiga"},
 "may_write": true,
 "card": {"version": 2, "line": "Panadería con tres tiendas",
  "logo": {"src": "/api/bff/v1/clients/cl_…/logo/<uuid>.png", "width": 320, "height": 320, "on": "any"},
  "colour": {"value": "#b23c14", "ink": "#ffffff", "on_light": "#b23c14", "on_dark": "#ce8269"},
  "changed": {"by": {"id": "<uuid>", "display_name": "Marta Gil"}, "at": "2026-12-30T18:40:00.000Z"}},
 "contacts": [{"id": "<uuid>", "version": 1, "name": "Rosa Calamiga", "role": "la dueña", "phone": "+34 600 000 000",
  "email": "rosa@calamiga.example", "changed": {"by": {"id": "<uuid>", "display_name": "Marta Gil"}, "at": "2026-12-30T18:41:00.000Z"}}]}
```

| Field | Meaning |
|---|---|
| `line`, `logo`, `colour` | `null` when it has none. Then the page writes the initials of the client, over a neutral grey. «La oficina» is the company itself, and has its logo |
| `logo.on` | Over which ground it is seen: `light`, `dark` or `any`. A white logo without a ground of its own is lost on a white page |
| `colour.value` | The one that somebody chose |
| `colour.ink` | What is read over it: white or black |
| `colour.on_light`, `colour.on_dark` | The same colour as a text or a line over the grounds of the portal, moved only as much as it needs. All three reach 4.5 to 1 |
| `version` | The last one. `0` in a card that nobody has written |
| `changed` | Who left it as it is, and when. The name can be empty, and is never an address |
| `contacts` | In the order in which they were first written. Only `name` is always there; the others are `null` when nobody wrote them |
| `blocks` | Optional on GET only. Sources of [personal messages](oiksys-work-v1.md#installed-applications) available to the current person for this client. Only the connection is checked. No message goes into the card or the directory. |
| `may_write` | What this person may do now, to show a button or not. The server checks it again on each write |

**The directory** answers `{"schema_version":"oiksys.my-contacts.v1","may_write":["cl_…"],"contacts":[{"client_id":"cl_…","name":"Rosa Calamiga","role":null,"phone":"600 000 000","email":null}]}`.
The same contacts as on the cards, in the same order within each client, without editing metadata. `may_write` lists visible clients whose cards this person may edit, including cards with no contacts. The server checks
visibility and reads the rows in one snapshot. No parameters. Private, never stored. No catalogue capability or agent read.
A failed read returns 503, never an empty directory.

**What is sent as `logo`:** `null`, for none; `{"id": "<uuid>"}`, the one it has, to keep it; or `{"png": "<base64>"}`, a new one. The
browser draws it first (`readLogo`, `/_frame/v1/company-logo.js`): 640 × 320 at most and 300,000 bytes. **The file is never served
as it came:** the server decodes it and writes another from its pixels, only for whoever may write in that client, and one at a time for each
person. Each new logo has another address, and the one before stops existing. A `src` opens only in a page of the portal, with the session.

**What is written:** `line` has up to 100 characters, `name` and `role` up to 80, in one line, and what cannot be seen is refused, as
[in a text](oiksys-context-v1.md#in-the-portal). An empty one is `null`, and `name` cannot be. `colour` is `#rrggbb`. `phone` has from 3 to
20 digits, with spaces, `+`, `(`, `)`, `.`, `/` and `-`, 40 characters at most. `email` is one address, without what would add something to
a `mailto:`. The page makes the `<id>` of a new contact, once for each form (`crypto.randomUUID()`).

**Two people at once.** `version` is the last one that the person has seen. If there is a later one nothing is written: 409, with the number of the
last one. A save whose answer was lost is sent again as it was and answers 200, without writing. A contact that was removed does not come
back with a late retry: 404. The card has one version, and each contact its own, so writing a telephone does not clash with changing the logo.

Writing answers 200 with `{"schema_version", "card"}` or `{"schema_version", "contact"}`, as it is now. Removing, with
`{"schema_version", "removed": "<uuid>"}`.

| Answer | When |
|---|---|
| 400 `invalid_request`, with `field` | That field is not valid. Without `field`: parameters, a field missing or extra, or an `<id>` that is not a UUID |
| 400 `picture_invalid` | The logo is not a PNG of those sizes |
| 401 | No session |
| 403 `forbidden` | A guest, a write without its origin or its CSRF, or whoever sees the client and may not write |
| 404 `not_found` | The client does not exist, is archived or is not for this person, without saying which. The contact or the logo does not exist, or is of another client |
| 405, 413, 415 | Another method, a body that is too large, a body that is not JSON |
| 409 `version_conflict`, with `version` | There is a later version. Read it again before writing |
| 503 | It cannot be read or kept. It never means that there is nothing |

## Giving a person this client from its page

The first steps of a client use the ordinary card and context writes above. A separate read and write let a person who already
administers permissions and sees that client change one assignment in [the permission store](oiksys-permisos-v1.md). Both use
the portal session and accept no query. The write requires the same origin and CSRF header as the card.

`GET /api/bff/v1/clients/<client>/sharing` returns the current permission version, the client and the other active people of
the team. It excludes guests and disabled people. `created_by_me_at` is the creation time only if this person created the client,
otherwise `null`. The page omits this entire section when the read is unavailable.

```json
{"schema_version":"oiksys.client-sharing.v1","client":{"id":"cl_…","name":"Panadería Calamiga"},
 "created_by_me_at":null,"version":19,
 "people":[{"id":"<uuid>","display_name":"Marta Gil","role":null,"inherited":true,"sees":false,"all":false,"editable":true,
            "in_plane_project":false,"opens":[{"id":"context","label":"Lo que sabemos","actions":[{"id":"leer","label":"Leer"}]}]}]}
```

- `sees` is the person's effective `clientes · leer` for this client. It is independent of the last known Plane membership.
- `in_plane_project` is true if Plane is enabled and the last stored projects include the current project of this client.
  It is a warning that the card and contacts can remain visible after removal, never proof of current membership. No project ID is returned.
- For an editable person, `opens` lists the application actions that having this client in the directory lets through, also before it is added.
  It uses the role and personal exceptions for this client, including project aliases. An action label is null for a standard action without its own label.
  No other clients are listed. For a read-only person `opens` is empty. The page shows the effects before giving access and after a successful change.
- `all` means every client including future ones. Such a person is always read-only here. `inherited` means no personal exception for this action.
- `editable` also requires a usable display name, a readable assignment and the same authority over that person as in Administración.

`PUT /api/bff/v1/clients/<client>/sharing` takes exactly
`{"version","user_id","display_name","role","client_name","give","inherit"}`. Send the version and names just read.
`give` is a boolean, the new value of `sees`. The server derives the personal exception by adding or removing only this client.
The page warns before replacing an inherited list because the personal list then stops tracking the role.
When undoing a change to an inherited assignment, set `inherit: true` to restore the role only if its current list exactly matches
the result. Otherwise send `false`. A success returns `{"schema_version":"oiksys.client-sharing.v1","version":20}`.
The check under the permission lock, audit, version and removal record are those of Administración.

A malformed request gives 400, an unauthorized change 403, a hidden or archived client 404. A change to the names, version,
assignment or role, including an already applied change, gives 409. Read again before another decision. A change to a grant
for all clients is available only in Administración.

## For the agent of a person

It gets the line and the contacts with [what is known of the client](oiksys-context-v1.md#for-the-agent-of-a-person), in the same answer
and with the same permission, and never the logo or the colour. So the agent of somebody who sees the client and may not read what is
known of it gets nothing, although the page of that person has the contacts. The record keeps the identifier and the version of
each contact given, and never its words.

**To write to a contact** the agent only says the name, and OikSys takes the address from here, only for a client that its person sees. The agent learns that
a letter waits, or one refusal for everything that is not one contact with an address, and [its person reads the rest](oiksys-mail-v1.md#writing-first).
For that, being able to see the client is enough, as on its page.

## What removing does not reach

The backups made before still carry the contact, and what a person or an agent had already read, copied or sent is theirs
([the same as with a text](oiksys-context-v1.md#what-deleting-does-not-reach)).
