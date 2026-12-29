# `oiksys.access.v1`: the access of each role to each section

What each role sees comes from the installation's `roles.json` (below). From the Administration panel, whoever
administers can change the **level** of a role in the sections whose data the portal's server checks itself
(`/api/sections/*`): `home`, `plan`, `results`, `studio` and `paid`. What was changed is kept in the database and wins
over the file.

The other sections are shown and cannot be changed here. A module checks its own permission
([`oiksys.identity.v1`](oiksys-identity-v1.md)), Administración asks for `can_manage_roles`, and Webs asks for the level
of the file and for its own permissions.

## Reading and writing

`GET /api/admin/access`, only with `can_manage_roles` (otherwise 403) and without parameters (400):

```json
{"schema_version": "oiksys.access.v1", "version": 3,
 "sections": [{"id": "home", "label": "Inicio", "editable": true}, {"id": "ads", "label": "Anuncios", "editable": false}],
 "roles": [{"id": "admin", "label": "Administrador"}],
 "access": {"admin": {"home": "full"}}, "seed": {"admin": {"home": "full"}}}
```

`access` is what is in force and `seed`, what the file says. The levels are `full`, `partial` and `none`; the first two
let people in. The role `client` is not here: the setting `clientes.pueden_entrar` governs the guests
([`oiksys.config.v1`](oiksys-config-v1.md)).

`PUT /api/admin/access`, with `Origin` and `X-CSRF-Token`: `{"version": 3, "changes": [{"role", "section", "level"}]}`,
from 1 to 200 changes. All are saved or none.

| Answer | When |
|---|---|
| 200 `{"version"}` | Saved. It counts from each person's next request |
| 400 `invalid_access` | A role, section or level that is unknown or not editable, an empty list, or a role and section repeated |
| 403 `forbidden` | Whoever writes does not administer, or stopped doing so, signed out or lost their link before it was saved |
| 403 `own_role` | A non-owner tries to change section access for any role in the current `administran.roles` setting |
| 409 `version_conflict`, with `version` | Another change came first. Read it again |

Errors are `{"error": "<code>"}`. Each change is written in the log of the panel (`oiksys.audit.v1`, `kind: "acceso"`)
and raises `version`.

If the database cannot be read, the file decides. A saved row with a role, a section or a level that no longer exists
does not count.

The [personal menu](oiksys-work-v1.md#1-the-page-the-server-writes) reads the current levels directly. If that read fails, the
page gives 503: a menu is never written from the file alone.

## Assigning a role

`PUT /api/admin/roles` takes `{"user_id", "role"}` from an administrator with Origin and CSRF checks. Only a
configured owner may assign a role in `administran.roles` or change the role of an owner or administrator.
The server checks the current assignment and requested role together when saving. A refusal returns 403
`forbidden` and leaves the assignment and its history unchanged. This includes changing one's own role.

## Installation matrix

The build, server and profile proposals use the same `roles.json` beside `site.json`. See [the example](../../deploy/example/roles.json).
Without this file, the example's is used. An unreadable or malformed one stops the start and the build.

- Keep `version: 1`. IDs start with a lowercase ASCII letter and contain up to 41 lowercase letters, digits, underscores or hyphens. Keep them stable, as assignments and grants refer to them. Never recycle an ID.
- Each role has an `id`, a Spanish `label` and an `access` map from section IDs to `full`, `partial` or `none`. An omitted level gives no access. Keep `admin` for an owner without an assignment and `client` for guests. Only the other roles and `admin` can be assigned. `administrators` lists the initial roles that can administer, empty by default. An explicit setting takes precedence.
- Each team role can have a `menu` listing distinct active section IDs, `clients` and `tool:<name>` in order. Include `home` and leave out `administration`, which has a fixed place. Only accessible entries are shown. A personal view can change their order. `/roles.json`, which whoever has signed in can read, gives `menu` without the tools: a tool is told only to who may open it.
- `departments` lists IDs for profile proposals. `departmentLabels` can give Spanish names, otherwise the role label is used.
- Keep the `home` section. Use existing page IDs for `ready`, local application paths for `module`, and `soon` for a closed section. Future sections stay out of the menu, views and editable levels, and the BFF denies their section reads. Removing a section removes its entry and excludes it from editing. Module permissions remain independent.
- Optional `areas` groups menu sections by ID with a Spanish `label` and an ordered `entries` list. Use `[]` for a flat menu. Keep `home` and `plan` at the top and `administration` at the foot.
- Distribute the public `/roles.json` with the kit beside the file selected by `OIKSYS_KIT_INSTALLATION`, or point `OIKSYS_INSTALLATION_DIR` at the installation. Empty directory settings are ignored. Only an absent file falls back to the packaged example IDs. An unreadable or malformed file stops group publication. Refresh the standalone snapshot with `node devkit/scripts/roles.mjs` after changing the example. A kit test checks it against the installation.

- A team member **without an assigned role** retains access to installed, active `home`, `results`, `studio`, `paid` and `webs`. The client and tool lists still require their own permissions. The frame can show module links for that person based on explicit read grants. An assignment referring to a removed role gives no role-based access, including group tools.
- Optional `menuLabels` maps an exact section label to its shorter display name. Changing the section label immediately ends the old alias. The example uses these aliases to preserve its existing menu, and Administración names the pages with them. The written guides «Tu primer día» and «La interfaz nueva» follow the menu names too.
