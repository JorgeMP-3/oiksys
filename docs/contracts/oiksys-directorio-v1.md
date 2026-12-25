# `oiksys.directorio.v1`: who receives the mail of a module

Implemented in the BFF, `src/directorio.mjs` (oiksys-app#446). An address only exists after a sign-in through the own
login with `email_verified: true`.

Anuncios needs to know, for each client, **which people to send the summary to and at which address**. Before, Analysis
decided it, in `analysis_digest_delivery.recipients`, with:
- the active members of the project with role 15 or 20, with no bots and with an address;
- without those who are denied the Analysis view in that project;
- only with an active membership of the workspace.

In OikSys the login gives the identity and the panel gives the permissions. So **the recipient is whoever has
`anuncios · leer` on that client in `oiksys.permisos.v1`**. The address comes only from the own login (decision 1),
never from Plane. A person is always identified by `(iss, sub)` or by their OikSys ID, **never by the address**.

The allowed actions for a client-scoped application come from its active permission catalogue, including the
[installation manifest](oiksys-modulo-v1.md#installation-applications).

## Reading, for services

The transport is that of the service API of `oiksys.permisos.v1`:
- the internal listener of the proxy (`http://proxy:8081`), with the peer `proxy` checked. In the proxy, the path
  `/internal/directorio/v1/*` goes in `@bff_services`, with the same filter of direct IP as `permisos` and the client
  registry (the slots of the CRM, `OIKSYS_MCP_IP` and `OIKSYS_BFF_SERVICE_PEERS`), only `GET`/`HEAD` and no cookies;
- `Authorization: Bearer` with the service credential of `anuncios` that is already in `OIKSYS_PERMISOS_SERVICES_FILE`;
- the service also needs **a scope of its own, `directorio:read`**, given service by service, like
  `client_registry:read`. It is written in the same way:
  `{"anuncios": {…, "client_registry": "read", "directorio": "read"}}`. Having `apps: ["*"]` does not give it: the MCP
  does not have it by default. Without it, 403 with its own code, `scope_forbidden`, different from `app_forbidden`.
  The key only admits `"read"`; another value invalidates the file, like any badly formed entry. `parseServices`
  (`src/permisos.mjs`) reads it; `parseRegistryServices` ignores it;
- and, as in `permisos`, the app asked for must be in its `apps`; otherwise 403 `app_forbidden`.

No new credential is needed, only the scope. The entry of `anuncios` is
`{"token_sha256": …, "apps": ["anuncios", "plane"], "client_registry": "read", "directorio": "read",
"scopes": ["identidad:resolve"]}`. A BFF older than this contract accepts that same entry and does nothing with the new
key.

`GET /internal/directorio/v1/destinatarios?app=anuncios&accion=leer`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios", "accion": "leer",
 "personas": [{"user_id": "<sub of identity.v1>", "display_name": "…|null",
               "email": "persona@empresa.example", "clientes": "*" | ["<client ID of permisos.v1>", …]}],
 "sin_correo": ["<user_id>", …]}
```

- It gives the people of the team, active in OikSys, to whom the resolution of `oiksys.permisos.v1` gives that action
  on at least one client. `clientes` is their effective scope, after the exceptions. Guests never appear, not even in
  `sin_correo`. In the code: each row of `identities` that is not a guest, resolved with the same function as
  `GET /internal/permisos/v1/personas/<id>` (`PermisosStore.person`) and in the same snapshot of the database; a person
  removed in `oiksys_users` does not appear. `personas` and `sin_correo` are sorted by `user_id`.
- **`clientes` carries the same client ID as `oiksys.permisos.v1`**, untranslated:
  - today, the UUID of the Plane project, which in Anuncios is `clients.id`;
  - when OikSys's own ID (`cl_…`) comes in, that ID, which in Anuncios is `clients.oiksys_client_id`.

  Anuncios matches it with the column of that format of ID. If an ID matches no `ads` client, **nothing is sent
  blindly**: the slot counts it as `cliente_desconocido` in its record. So on the day the ID changes the match does not
  fail silently. The change of format is a change of `permisos.v1`, and this contract follows it.
- `email` is the **verified** `email` claim of the OIDC, in lower case, with the life cycle below. The address
  identifies nobody: it is only where to send. Whoever has none goes to `sin_correo` and is not dropped silently:
  Anuncios counts it in the record of the slot. It is looked up by the OikSys ID (`oiksys_users.id`, the `user_id` of
  the list) in the link of that issuer. With no own login configured in the BFF, everybody goes to `sin_correo`.
- The address is not unique: two people may share one. Anuncios removes duplicates by address in each sending, and each
  address receives one summary per client and slot.
- There is one read for all the clients, not one per client. Anuncios matches them with the `ads` clients. It replaces
  `/clients/{id}/members`, which `oiksys.identity.v1` had foreseen.
- `ETag` and at most 15 s of cache, as in `permisos`: `Cache-Control: private, no-cache` and a strong `ETag` over the
  body; with the same `If-None-Match`, 304 with no body. The BFF does not store the list: it computes it on each
  request. If it cannot resolve the whole of it (the database, one person), 503 `unavailable`, never a partial list. If
  the BFF does not answer, that slot **is not sent**: never with an old list or to everybody.
- Errors, with `{"error": {"code": …}}` and `Cache-Control: private, no-store`: 404 outside the peer `proxy` or with no
  credentials configured, 405 if it is not `GET`, 401 `invalid_service`, 403 `scope_forbidden` without
  `directorio:read`, 400 `invalid_request` if parameters are missing, extra or repeated, the action does not exist or
  `app` is not by client, 403 `app_forbidden` if the app is not the service's and 503 `unavailable`. No error carries
  addresses or the message of the database.
- Names with `@` come out as `null`, as in `nexo-people.v1`. The address only comes out here, through the internal
  listener and towards a service with a credential. It never goes to the browser or to the log.
- **Anuncios does not store the addresses:** not in `digest_runs`, nor in its logs, nor in its database. It uses them
  only when it sends, with the cache of 15 s. The record of the slot carries OikSys IDs (`sin_correo`, sent, refused),
  never addresses.

The client in Anuncios (`anuncios.directorio_correo`) validates the whole answer and matches the IDs with an explicit
catalogue of clients. A valid `cl_` absent from Anuncios is ignored and counted in aggregate; a person with no local
clients is omitted. A malformed ID, an unknown Plane UUID, another invalid field, a failed or oversized response
invalidates the whole list; there is no stale fallback. This changes the consumer's local filtering, not the directory
API or its schema. It keeps the addresses only in memory and its errors do not include them. By itself it neither asks
the BFF nor sends mail: the sender (`anuncios.emisor_correo`) calls it once per slot, and if it fails nothing is sent.
It reads `ANUNCIOS_DIRECTORIO_URL`, empty until the BFF serves this path, with the credential of
`ANUNCIOS_REGISTRO_CREDENCIAL`. It only sends that credential to
`http://proxy:8081/internal/directorio/v1/destinatarios`: with another URL it does not read (`directorio_no_valido`), and
never through a proxy of the environment. It matches the IDs with every client of Anuncios, not only the `ads` ones: a
`shadow` client with permission is not an unknown client, but it is never sent. With nobody with a verified address (with
the own login closed, all of them in `sin_correo`) the sender does not send, and `correo emisor` does not give `listo`
(`destinatarios=sin_destinatarios`).

## Names, for services (#466)

`GET /internal/directorio/v1/nombres?app=anuncios`

```json
{"schema_version": "oiksys.directorio.v1", "app": "anuncios",
 "personas": [{"user_id": "<sub of identity.v1>", "display_name": "…"}]}
```

It lets a module say **who wrote something** that it stores only with the OikSys ID: the comments of Anuncios keep the
author as `{source: "oiksys", id}`, and the browser cannot read this directory.

- The same transport, credential and scope `directorio:read` as `destinatarios`, with the same errors. It only admits
  `app`, which must be an app by client of the service.
- It gives the people of the team, active in OikSys, to whom `oiksys.permisos.v1` gives **some** action of that app on
  at least one client: the same who would appear in `destinatarios` with some action. They are sorted by `user_id`.
  Guests and removed people never appear.
- Only the ID and the visible name, trimmed. Whoever has no name to show (empty, only spaces or with `@`) **does not
  appear**: `display_name` is always a text with something in it. **Never the address or the scope of clients.** It does
  not depend on the own login: without it, the names come out just the same.
- `ETag`, 304 and at most 15 s of cache, like `destinatarios`. Whoever no longer has any action of the app stops
  appearing, and their name with them: Anuncios then puts `name: null`, as for somebody with no name.
- Anuncios asks the same BFF as `permisos` (the path of `ANUNCIOS_PERMISOS_URL` replaced by this one), with
  `ANUNCIOS_REGISTRO_CREDENCIAL`, only when a thread has OikSys comments. If it does not answer, the path does not exist
  (an older BFF) or the document does not have this shape, the comments are read with no name: the name decides nothing.
  An invalid entry (an ID that is not a canonical UUID, an empty or repeated name) is ignored and the others count: one
  person does not leave the others without a name.

## The address: where it is kept and when it is deleted

The address is **tied to the native link `(iss, sub)` of the own login**, not to the person: it is a column of
`oiksys_identities` (`email`, with its `email_verified_at`), not of `oiksys_users`. So an old address does not go on
receiving summaries of clients, for example that of a mailbox that now belongs to somebody else, or one that the identity
provider no longer verifies. The rules:

1. **Only a sign-in from the issuer of the own login writes it**, the `issuer` configured in the BFF's OIDC client. No
   other link of the person touches it, and the directory does not read it from another.
2. **A sign-in with no `email` claim, or with `email_verified` other than `true`, deletes it** (`NULL`). It does not keep
   the previous one.
3. **If the link is removed or created again** (the `generation` of migration 6 changes), the address is deleted with
   it. The new link has none until its next verified sign-in.
4. **A removed person does not appear** (`oiksys_users.status = 'disabled'`), even if their link keeps the address.

Each write or deletion of the address goes to `oiksys_identity_audit`, without the address: only that it was set or
cleared, and why. The actor is the person themselves.

In the code (`IdentityMap.recordEmail`, migration 12): on each own sign-in with a link, before the session is created,
the BFF saves `email` and `email_verified_at` if the claim arrives with `email_verified: true` and the shape of an
address, or sets them to `NULL`. The write is tied to what that sign-in resolved: the person and the `generation` of the
link. If between the two the link was withdrawn or created again (for another person or the same one), or the person was
removed, nothing is written, the sign-in fails with 401 `identity_changed` and there is no session. The shape is the one
that `anuncios.directorio_correo` accepts (printable ASCII, 254 characters at most, a single `@`, a dot in the domain and
none of `<>(),;:"\[]`): that client invalidates the whole list if one address does not comply, so the BFF does not save
it and the person appears in `sin_correo`. If it cannot be saved, the sign-in fails (503) and there is no session. Only a
change is audited, with the actions `email_set`, `email_cleared_missing`, `email_cleared_unverified` and
`email_cleared_invalid`. Withdrawing the link deletes the row, and the address with it. The migration adds the two
columns at the end, with `NULL`: an older BFF goes on inserting links as always.

## Preferences belong to Anuncios

Unsubscribing and «only the morning one» are logic of Anuncios. They are kept in the `anuncios` database, with the
**OikSys ID** of the person as the key (`correo_preferencias(user_id, activo, solo_manana)`). The BFF only gives the
directory: who they are, their ID and their verified address. The rule is that of Analysis: with no row, both messages
are received.

- The person changes them in `GET`/`PUT /api/anuncios/v1/correo/preferencias`, with their identity assertion. The profile
  of the shell only has a link to that screen.
- The API of Anuncios answers `{ "activo": true, "solo_manana": false }` by default if there is no row. `PUT` requires
  exactly those two booleans and the origin of the application; it only changes the row of the authenticated person. With
  no identity or no database it fails closed.
- **Unsubscribing with one click** (`List-Unsubscribe-Post`, RFC 8058) arrives with no session: it is a `POST` from the
  mail program. It needs a public path exempt from `forward_auth`, like `/api/anuncios/salud`:
  `POST /api/anuncios/correo/baja/<token>`, with a token signed by Anuncios that can only unsubscribe the people included
  in that sending. **It is a change of the proxy.**
- The POST accepts `application/x-www-form-urlencoded` with `List-Unsubscribe=One-Click`; a valid token sets
  `activo=false` for the people included in the sending, without changing `solo_manana`. Each change that takes effect is
  audited by person and sending; repeating it with no reactivation creates no new events. With no key or database it
  answers 503; an invalid token changes no preferences. The file `ANUNCIOS_CORREO_BAJA_KEY_FILE` holds JSON with `actual`
  and `anteriores` (a list), each key in base64 of at least 32 bytes. The current one signs; all of them verify, so that a
  rotation keeps the links already sent. Whoever operates the installation puts that file; the configuration of the slot
  mounts it from `ANUNCIOS_CORREO_BAJA_KEY`. The token expires 90 days after the sending; then the path leads to the
  preferences, with a sign-in. The confirmation page warns if the mailbox is shared, without showing addresses. The access
  logs of Anuncios do not include the URL with the token.

The SMTP transport in `anuncios.smtp_correo` arrives switched off: with the flag at `0` it reads no files and opens no
network; it only accepts an explicit `1`. `ANUNCIOS_SMTP_FILE` points to a JSON with `host`, `port`, `usuario`,
`contrasena`, `remitente` and `seguridad` (`ssl` or `starttls`); whoever operates the installation puts the file through
`ANUNCIOS_SMTP_CONFIG`. It requires TLS and the signature for unsubscribing, and its errors include no addresses or
credentials. **The sender** (`python -m anuncios.correo enviar`) resolves the recipients with this directory, applies the
preferences, removes duplicates by mailbox and reserves (person, slot) in `correo_envios` before it opens SMTP. A
transport error may arrive after the server accepted the message: the transport tells it apart (`smtp_incierto`) and the
sender never retries it; it only repeats what did not reach the server (`smtp_no_disponible`).

An installation that comes from Analysis brings its unsubscribes and «only the morning one»
(`analysis_digest_preferences`, by `oiksys_users.plane_user_id`) once, with
`python -m anuncios.correo preferencias importar`, before it changes the sender.

## Before changing the sender

Compare before sending. In each slot, the list of recipients of Anuncios, client by client, against that of
`recipients(slot=…)` in Analysis (a read-only export). Each difference is corrected **in the panel**, not in the code,
until there is none.

`anuncios.comparar_destinatarios` compares the pairs `(person, client)` after applying the preferences of the slot. It
returns only counts and a state; it includes no addresses, names or IDs. It does not vouch for an empty list, or for a
link or client it cannot resolve. If two different projects of Analysis are assigned to the same client, it says
`proyectos_ambiguos`, never a zero; the aliases UUID and `cl_` of one client are allowed in the catalogue. The caller must
get each Plane→OikSys link from the BFF with its current `generation` (`GET /internal/identity/v1/plane/<uuid>`, scope
`identidad:resolve`). The proxy also admits it from `OIKSYS_IDENTITY_PLANE_PEERS`, where the fixed IPs of the slots of
Anuncios go.

## Decisions

1. **Where the address comes from.** The only source is the `email` claim of the OIDC, and only if `email_verified` is
   `true`. The BFF saves it in lower case on each own sign-in (in the native link, see above). `nexo-people.v1` carries no
   address, to keep the data to a minimum. So **sending from OikSys waits until the own login is open to the team**. Until
   then, whoever has no address appears in `sin_correo`.
2. **The template of `anuncios · leer` starts empty.** Until the panel fills it, there are no recipients. That is right,
   because it denies by default, but the comparison above will mark everything as a difference until then.
3. **Plane's role 10 (reader): a preference, not an action.** Analysis does not send them the mail, although they see the
   wall. In OikSys that is «has `anuncios · leer` but does not receive the mail». A separate action (`anuncios · correo`)
   **would not be additive**: the actions are fixed in `src/permisos.mjs` (`ACTIONS = ["leer", "editar", "borrar"]`), in
   the `CHECK (action IN (...))` of migration 8 and in the enumeration of `permisos.v1`. It would need a migration and a
   change of that contract. So it stays as a **preference of the person** in Anuncios.

   What this means for importing the preferences: besides bringing the unsubscribes and the «only the morning one», it
   **seeds `activo = false`** for whoever is out of the mail today because they are role 10 in all their `ads` projects.
   Otherwise, on being given `anuncios · leer` they would start to receive it, and the comparison would mark it as a
   difference. If somebody is role 10 in some clients and 15 or 20 in others, a preference by person is not enough: it is
   counted and taken to the comparison, and not decided in the import.
