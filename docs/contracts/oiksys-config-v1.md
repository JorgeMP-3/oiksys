# Settings for the Administration panel: `oiksys.config.v1`

The Administration panel configures the whole app and its users, but it **keeps nobody's configuration**. Each owner
(the BFF, the MCP, each module) keeps its own settings and serves them with this contract. The panel asks for them from
the browser, with the session of whoever administers, and if an owner does not answer only its block says «no
disponible».

Secrets, deployments, the edge and the host **never** go through here. Neither do the fixed owners: they stay in their
file, so that a wrong setting never leaves the app with nobody to administer it.

## Where it is served

| Owner | Path | State |
|---|---|---|
| BFF | `GET` and `PUT /api/admin/config` | Done |
| Each module | `GET` and `PUT /api/<module>/v1/config`, behind the proxy with `forward_auth` | When the module implements it |

## `GET`

It answers 403 if whoever asks does not administer. If they do, it answers 200 with:

```json
{
  "schema_version": "oiksys.config.v1",
  "owner": "bff",
  "version": 3,
  "can_edit": true,
  "settings": [
    { "key": "administran.roles", "type": "roles", "label": "Quién administra", "help": "…",
      "options": [{ "value": "admin", "label": "Administrador" }], "default": ["admin", "management", "administration"],
      "value": ["admin", "management", "administration"] },
    { "key": "personas.incluir_clientes", "type": "boolean", "label": "Clientes en el directorio", "help": "…",
      "default": false, "value": false }
  ]
}
```

- **Types:**
  - `boolean`;
  - `roles`: a list, with no repeats, of values of `options`.

  A new type is added here before it is used, so that the panel knows how to draw it.
- **`value`** is the value in force. With no saved row it is `default`. Saved role lists keep only current team roles, even when none remain. An invalid saved list becomes empty. A malformed boolean uses its default.
- **`version`:** counts the audited changes of the owner.
- **`group`** (optional, additive): the tab of the panel where the setting goes. Today `clientes` (the tab Clientes) and
  `jev` (the tab Lectura de Jev, #634); with no `group` it goes in Ajustes. A panel that does not know it draws them all
  together, as before.

## `PUT`

Body: `{ "version": 3, "values": { "personas.incluir_clientes": true } }`. It carries `Origin` and `X-CSRF-Token`, like
the other writes of the BFF.

| Answer | When |
|---|---|
| **200** `{ "version": 4 }` | Everything was saved, in one transaction |
| **400** `{ "error": "invalid_settings", "key"? }` | Unknown key, a value of the wrong type or empty `values` |
| **403** | Whoever asks does not administer, or the CSRF is missing |
| **409** `{ "error": "version_conflict", "version": 4 }` | Somebody changed something after the read: read again and retry. It never overwrites |
| **503** `{ "error": "iam_unavailable" }` | The MFA exception of a person who would come to need it could not be removed; the change is not saved |

Each changed key leaves an audit row with who, the key, the previous value, the new one and when (in the BFF,
`settings_audit`).

## The settings of the BFF

| Key | At first | What it does |
|---|---|---|
| `administran.roles` | `administrators` in the installation matrix, empty when omitted. The example uses `admin`, `management`, `administration` | The roles that confirm roles, add and remove people and change settings (`can_manage_roles` in `/auth/session`). Owners always administer. A client never does. It counts from the next request, without closing sessions |
| `mfa.roles` | `[]` | Roles that must use a second factor, besides those who administer. If IAM cannot remove the exception of the group, a new obligation is not saved. When it is lifted, the exception is synchronized afterwards and retried |
| `personas.incluir_clientes` | `false` | Whether Plane's guest clients appear in the list of people (`/api/admin/roles`). Group `clientes` |
| `clientes.pueden_entrar` | `true` | Whether guest clients see their data in OikSys. With `false`, the `/auth/session` of a guest gives `client_access: false` and `projects: []` (for the notice and the way out) and the rest of `/api/` gives them 403; it counts from their next request. The team notices nothing and the client's Plane account does not change. Plane says who is a guest: if Plane does not answer, its last classification (#226) counts until the first request with Plane back; «Dar de baja» (`/api/admin/identities`, `desactivar`) closes at once the sessions of the own login, only where it is offered (linked team members, never oneself or the owners); it does not close sessions that are only Plane's, and for a client with the own login the panel offers no individual removal and does not revoke the session. Group `clientes` (oiksys#133) |
| `jev.imagenes` | `true` | Whether Jev sees the image of each ad in the reading of the host's producer. Group `jev` (Administración → «Lectura de Jev»). It counts from the next pass: the producer reads it when it starts ([`oiksys.jev-lectura.v1`](oiksys-jev-lectura-v1.md), #634) |
| `jev.fotogramas` | `false` | Whether Jev sees frames of each video. It needs `jev.imagenes`: a `PUT` that leaves them without images gives 400 with `key: "jev.fotogramas"`. Group `jev` |

## Changing slot and going back

Migration 4 only adds `settings` and `settings_audit`: the previous binary (minimum schema 3) still accepts the
database, and the new one needs at least 4. Before changing who administers, the change of traffic and the stop of the
old slot must have finished, including its requests in progress.

Going back to a binary older than #207 keeps the data but **ignores the settings**: it grants administration to `admin`
and `management` again, and stops granting it to `administration`. If the policy has already been changed, going back
does not keep the permissions; weigh it before doing it.

The BFF accepts `OIKSYS_BFF_PERSON_CACHE_TTL_MS`, either a non-negative integer in milliseconds for all four routes (default `0`, disabled), or four comma-separated non-negative integers for notices, notifications, inbox and plan, in that order (for example `0,1000,0,0` caches only notifications). The per-process cache applies only to Inicio's notices, notifications, inbox and plan reads; browser responses remain private and no-store. Writes handled by the process clear its entries. Permission changes made outside that process are reflected by the existing permissions, registry and settings revisions where available; remaining changes are bounded by the TTL. `deploy/bff/compose.yaml` passes it to each slot (`0` when the line is absent); in production it is changed with the frame kit, `kit-frame.toml` with `STEP=person-cache` and `VALUE`, which validates the value with this same rule and rolls back to the exact previous `config.env` (`deploy/bff/README.md`, «Frame kit steps»).

## Local directory settings

Without `installation.plane` the BFF exposes the administrator and MFA role settings and the two `clientes` settings. The guest rules above use the local directory exclusively. No Plane sign-in, project or ad-analysis setting is required. The panel omits unsupported blocks, reads `/api/admin/membership` to classify people and checks for `capabilities.invitations` before it reads invitations. Failed reads leave the corresponding controls unavailable.
