# oiksys-team.v1: the API of the module Equipo y Administración

Module `modulos/equipo/` (#205). It is reached through the internal proxy with `forward_auth` (`aud=equipo`,
`member_type=team`), and the module checks the assertion again in everything except `GET /api/equipo/salud`. Errors:
`{"error":{"code":"…"}}`, `Cache-Control: private, no-store`.

## `GET /api/equipo/v1/personas` (read-only)

Plane's directory for the screen Personas of the panel.

- **Who:** only those with `capabilities.manage_people === true` in `me` of
  [`oiksys.identity.v1`](oiksys-identity-v1.md), which the module asks for on each read with the same assertion. If they
  do not have it (or the BFF does not give the field): 403 `forbidden`. `me` with 401: 401. `me` down, or not matching
  the assertion (subject, `authorization_version`, `member_type`): 503 `identity_unavailable`.
- **From where:** Plane, through `nexo-people.v1`, with the service principal `oiksys-equipo`. The person's assertion
  never goes out to Plane. Plane not configured, down, refusing the credential, answering outside the contract (UUID,
  role, state, repeated ids, a name with `@`) or slow: **424** `plane_unavailable`, with no more detail. It is 424 and not
  503 because the proxy turns every 502/503/504 of a module into `module_unavailable`: the panel has to tell «Plane is
  down» from «Equipo is down».
- **Time:** the module answers before the 5 s that the proxy waits (`module_proxy`): `me`, 1.5 s; Plane, 2 s to connect
  and 3 s in all. Otherwise the proxy would give `module_unavailable` and Personas would close as a whole.
- No parameters (400). Another method: 404.

- **Guest clients:** they are filtered **here, on the server**, with `capabilities.see_clients` of `me`
  (`personas.incluir_clientes` in force, checked on each request). Without it, no Plane `guest` leaves the module.
  `include_clients` says which one was applied.

```json
{"schema_version": "oiksys-team.personas.v1", "include_clients": false,
 "plane": {"people": [{"id": "<UUID of User>", "display_name": "…|null", "first_name": "…|null",
                       "last_name": "…|null", "role": "admin|member|guest|unknown", "active": true}]}}
```

The panel reads the OikSys part from the BFF, with the session of whoever administers: `GET /api/admin/people`
(`oiksys.people.v1`, reading), only `{id, display_name, role, is_guest}` for each person, with no proposals or flags, and
a name with `@` comes out empty. 403 without `can_manage_roles`, 400 with parameters, 405 with another method. The guest
clients, apart and always (they do not depend on `personas.incluir_clientes`), come from `GET /api/admin/clients`
(`oiksys.clients.v1`, oiksys#133): `{"schema_version": "oiksys.clients.v1", "clients": [{"id", "display_name"}]}`, with
the same rules of access, parameters and names. The two are matched in the browser (`web/panel-model.js`, `peopleView`
and `compare`):

| Mismatch | When |
|---|---|
| `solo_plane` | Active in Plane and not in OikSys |
| `solo_oiksys` | In OikSys and not in Plane |
| `baja_plane` | In OikSys and deactivated in Plane |

Only a 424 `plane_unavailable` lets the people of OikSys be seen unmatched, with a line of error (`.ox-error.is-line`)
and «Reintentar». If OikSys has nobody, it does not say «Nadie en el directorio»: there may be people only in Plane, so
the error «No se ha podido consultar Plane» appears with «Reintentar». Any other error of either read (401, 403,
identity, schema) closes the block with no data.

Plane's guests (`guest`) already arrive filtered by the server according to `include_clients`. Whoever is deactivated in
Plane and does not exist in OikSys is not shown.

## Removing a person from OikSys and Plane

The panel confirms the removal and calls `POST /api/equipo/v1/bajas` with `{"user_id":"<UUID of OikSys>"}` before it asks
the BFF for `desactivar`. Equipo gets the target and the generation of the link from the BFF's identity service, stores
an intention and returns `oiksys-team.baja.v1`. It accepts neither the Plane UUID nor the key from the browser. Only one
intention per person may have a write pending; duplicates of that kind give 409. Checks and recoveries stay visible
without preventing another removal from being prepared. The removal in OikSys is still the BFF's order.

After the BFF's 200, `POST /api/equipo/v1/bajas/{id}/confirmar` with `{}` checks authorization, state and link again,
after locking the intention, in the transaction that marks it to be sent. Only the actor who prepared the intention may
confirm it. If the person is active or the link changed, it cancels without calling Plane; if the BFF does not answer, it
fails closed and keeps the intention. If the person is removed and the link is the same, Equipo saves `enviando` and
calls Plane with a unique key and the roles that the actor may touch. The BFF does not wait for Plane.

`GET /api/equipo/v1/bajas` shows the open intentions to whoever keeps `manage_people`, with the filter of guests in
force. `POST .../{id}/reintentar` needs a new confirmation and uses another key only after a definite result or a
`closed` close; it checks the removal and the link again. `POST .../{id}/cancelar` first resolves with `close` a key that
was sent or is uncertain, and cancels only if the result allows it. Recovering a Plane membership is manual. After a
confirmed removal, Equipo keeps `verificar_bff` until it has checked the state and the link in the BFF; if it cannot read
them, it stays pending and visible when the authorization returns. If it finds a reactivation or a change of link, it
keeps `reactivada`, and Personas offers to recover the membership in Plane.

`POST .../{id}/comprobar` repeats the pending check; `POST .../{id}/recuperada` only closes it as `resuelta` if the BFF
says that the person is active and Plane confirms that the membership first affected is active or does not exist; it does
not require the historical generation. A definite absence reported by Plane during the removal does not create an
impossible recovery. Both actions need `manage_people` and respect `see_clients`. There is no lock between the BFF and
Plane: a window remains between the read and the POST; the later check finds the changes that have already happened when
it is made. Every path requires the assertion `aud=equipo` and asks for `me` again; the methods that change something need
the CSRF protection of the proxy. With no database or source of identity, 503; with no permission, 403; with no person,
404; an invalid request, 400; a conflict of state, 409.

The states `preparada`, `enviando`, `desconocida`, `no_aplicada`, `rechazada`, `verificar_bff`, `reactivada`, `hecha`,
`cancelada` and `resuelta` are kept in Equipo's own database. The intention and its transitions are audited. After an
uncertain answer only `close` is repeated, not the write; the uncertain keys are reconciled at the start and then
periodically. An absence or inactivity confirmed by Plane's answer under the contract counts as done; an outage or a 404
of the path does not. See oiksys#424, oiksys#434 and oiksys#435.

## The log of the panel (`oiksys.audit.v1`, oiksys#137)

`GET /api/admin/audit[?limit=N][&before=<cursor>]`, from the BFF, read-only: it reads `role_audit`, `settings_audit`,
`role_access_audit` (`kind: "acceso"`, with `role`, `section`, `before` and `after`; see
[`oiksys.access.v1`](oiksys-access-v1.md)) and `oiksys_identity_audit`. It stores nothing new. The rules of access are
those of `oiksys.clients.v1`: 403 without `can_manage_roles` and 405 with another method. It gives 400 with any parameter
other than `limit` (1–200, 50 by default) or `before` (the `next` of the previous page), or with a repeated one.

```json
{"schema_version": "oiksys.audit.v1", "next": "1761900000000:rol:12" | null, "entries": [
  {"at": 1761900000000, "kind": "rol", "action": "role_confirmed", "actor": {"id", "display_name"}, "target": {"id", "display_name"}, "before": null, "after": "paid"},
  {"at": …, "kind": "ajuste", "action": "setting_changed", "actor": {…}, "target": null, "key": "clientes.pueden_entrar", "before": true, "after": false},
  {"at": …, "kind": "identidad", "action": "user_disabled", "actor": {…}, "target": {…}}]}
```

- The entries go from the newest to the oldest, with `at` in milliseconds. `next` is opaque.
- The `id` of a person is the one that was audited: for identity, that of OikSys, even if it is linked with Plane later.
  `display_name` is the last known name for that id or, if there is none, for its Plane UUID; empty if it is not known or
  if it has an `@`.
- Mail addresses and the `issuer` or `subject` of the login never come out.
- `action` of identity: `user_disabled`, `user_active`, `identity_linked`, `identity_unlinked`, `user_created`,
  `user_created_from_plane`, `user_adopted`, `plane_linked`, `emergency_issued` and `emergency_login`. In the last two
  the actor is `null`: the order is run from the host and identifies nobody; the target is the administrator. The panel
  shows an action it does not know as it is.
