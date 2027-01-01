# Settings of the Administration panel: `oiksys.config.v1`

The panel shows and changes the settings of each piece, but keeps none: the owner of a setting stores it and serves it
with this contract. The panel asks from the browser, with the session of whoever administers. If an owner does not
answer, only its block says «no disponible».

Secrets, addresses and deployments never go through here. Neither do the fixed owners: they stay in their file, so that
no setting can leave the company with nobody to administer it.

| Owner | Route |
|---|---|
| The portal's server | `GET` and `PUT /api/admin/config` |
| A module | `GET` and `PUT /api/<module>/v1/config`, if it has settings |

## Company switches for agents

An installed program with a configured agent operation has a boolean `agent_program.<application ID>` in
group `agent_programs`. Its name is the outside program when there is one. For a [program with an MCP of its own](oiksys-outside-mcp-v1.md#what-programas-para-agentes-needs) it also has `actions`, the address where its actions are read and accepted. For [the bot of the company](oiksys-telegram-v1.md#2-the-bot-of-the-company) it has `bot`, the page where its key is put. `agent_program.oiksys`, «Búsqueda», is of the portal itself, for [the search of the agents](oiksys-agent-search-v1.md), and `agent_program.oiksys-home`, «Inicio», for [what they read of it](oiksys-agent-home-v1.md), both also without any application.
`agent_program.oiksys-activity`, «Actividad», governs [what was done](oiksys-agent-activity-v1.md) even with no application installed.
The personal grant starts off and cannot be given in a group. The portal initializes it on for
existing connections. A missing decision after a change, malformed value or unknown program is off. The
setting and its audit entry commit under the same administration lock as permissions and approval decisions.
For a program switch, `proposals` says whether it has a configured action that can prepare changes.
When the latest audit entry records a stop and the switch is off, the setting in the administrator's
GET includes `stopped: {by, at}` (actor ID and Unix milliseconds). An off switch without that evidence
has no attribution. Only an administrator's session can change it. The administration record shows actor, time, program and both values.

This affects [agents](oiksys-app-reads-v1.md#company-switches) and their pending changes only. It never writes
personal permissions, grants or connections. On reactivation every authority is checked again.

## `GET`

403 `{"error": "forbidden"}` if whoever asks does not administer. Otherwise 200:

```json
{
  "schema_version": "oiksys.config.v1",
  "owner": "bff",
  "version": 3,
  "can_edit": true,
  "settings": [
    { "key": "administran.roles", "type": "roles", "label": "Quién administra", "help": "…",
      "options": [{ "value": "admin", "label": "Administrador" }], "default": ["admin"], "value": ["admin"] },
    { "key": "personas.incluir_clientes", "type": "boolean", "label": "Clientes en el directorio", "help": "…",
      "group": "clientes", "default": false, "value": false }
  ]
}
```

- **`type`:** `boolean`, or `roles`: a list, without repeats, of values of `options`. A new type is added here before it
  is used, so that the panel can draw it.
- **`value`:** the one in force. If nothing was saved, or a saved boolean cannot be read, it is `default`. A saved list
  of roles keeps only the roles that still exist, even if none is left: it never goes back to `default`.
- **`version`:** goes up with each change saved by this owner.
- **`group`** (optional): the tab where the panel puts it, `clientes` or `jev`. Without it, or if the panel does not
  know it, «Ajustes».

`team_tools` (optional) is not a setting: it says what whoever runs the server decided about [the tools of the
team](oiksys-handed-in-v1.md#turned-off), and only an order there changes it. An installation that never enabled them does not have it.

```json
{ "team_tools": { "state": "kept", "left": [{ "organisation": "empresa-ejemplo", "application": "oiksys-empresa-ejemplo-34b2" }] } }
```

- **`state`:** `on`, or off with the published pages open (`kept`) or closed (`closed`).
- **`left`**, only while they are off: the applications of GitHub that the installer knows of, which may still exist there. `null` if one
  could not be read, which is not «none». A token put on the server is not here: `oiksys status` says it.

## `PUT`

`{"version": 3, "values": {"personas.incluir_clientes": true}}`, with `Origin` and `X-CSRF-Token`. Everything is saved in
one transaction or nothing is.

| Answer | When |
|---|---|
| 200 `{"version": 4}` | Saved |
| 400 `{"error": "invalid_settings", "key"?}` | An unknown key, a value of another type or no values |
| 403 | The caller no longer administers, the CSRF token is missing, or a non-owner includes `administran.roles` in the batch |
| 409 `{"error": "version_conflict", "version": 4}` | Somebody changed something after it was read. Read it again |
| 503 `{"error": "iam_unavailable"}` | Somebody would now need a second factor and the sign-in service could not require it |

Each change is written in the log of the panel with who, when, the previous value and the new one.

## The settings of the portal's server

| Key | At first | What it does |
|---|---|---|
| `administran.roles` | `administrators` of the installation's `roles.json`, or nobody | Only a configured owner can change which roles manage people, roles and settings (`can_manage_roles`). Owners always administer and guests never do. Changes count from the next request |
| `agent_program.<application ID>` | `true` at first start | Whether agents may use this program. Group `agent_programs` |
| `mfa.roles` | `[]` | The roles that must use a second factor, besides those who administer |
| `personas.incluir_clientes` | `false` | Whether guests appear in the list of people. Group `clientes` |
| `clientes.pueden_entrar` | `true` | Whether guests see their data. With `false`, their `/auth/session` gives `client_access: false` and no projects, and the rest of `/api/` gives 403, from their next request. Their account does not change. Group `clientes` |
| `entrada.un_boton` | `false` | With OikSys's own sign-in open, the front page shows only «Entrar». With `false`, also «Entrar con Plane». Only with Plane |
| `jev.imagenes` | `true` | Whether the reading of the ads sees the image of each one ([`oiksys.jev-lectura.v1`](oiksys-jev-lectura-v1.md)). Group `jev`. Only with Plane |
| `jev.fotogramas` | `false` | Whether it sees frames of each video. It needs `jev.imagenes`: without it, 400 with `key: "jev.fotogramas"`. Group `jev`. Only with Plane |

In an installation without Plane, the settings marked «Only with Plane» do not exist, and the server's own directory says
who is a guest.

## Not in the panel: the cache of Inicio

`OIKSYS_BFF_PERSON_CACHE_TTL_MS`, in the environment of the server, says for how long it may repeat the last answer of
Plane to the same person and session. One number of milliseconds for the four reads, or four separated by commas for
`/api/sections/notices`, `notifications`, `inbox` and `plan`, in that order. `0`, the default, turns it off. Anything
else stops the start. A write through this server empties it; a change made elsewhere is seen, at the latest, when the
time runs out. The browser is always told not to store the answer.
