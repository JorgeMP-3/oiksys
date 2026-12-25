# `oiksys.access.v1`: the access of each role to each section

From the BFF, for the Administration panel (oiksys#140). The **sections** are still in the build
(the installation’s `roles.json`: rail, shell and `nav.json`). Only the **level** of each role changes here, in the sections that
the BFF itself serves and checks with `canSee` (`/api/sections/*`): `home`, `plan`, `results`, `studio` and `paid`.
That level is kept in the `bff` database (`role_access`), over the seed.

External modules check access through `identity.v1` in the proxy. Administración uses `can_manage_roles`. Webs has
a fixed section level in the installation. Its page and session API require that level as well as Webs' own permissions.
The panel displays these fixed levels read-only.

## Reading and writing

`GET /api/admin/access`, only with `can_manage_roles` (otherwise 403; with parameters, 400):

```json
{"schema_version": "oiksys.access.v1", "version": 3,
 "sections": [{"id": "home", "label": "Inicio", "editable": true}, {"id": "ads", "label": "Anuncios", "editable": false}, …], "roles": [{"id": "admin", "label": "Administrador"}, …],
 "access": {"admin": {"home": "full", …}, …}, "seed": {"admin": {"home": "full", …}, …}}
```

The levels are `full`, `partial` and `none`; `full` and `partial` let people in. The `client` role is not shown or
edited here: guests are governed by «Los clientes pueden entrar».

`PUT /api/admin/access` with CSRF: `{"version": 3, "changes": [{"role", "section", "level"}]}` (1 to 200 changes, with
no role and section repeated). Answers:

| Answer | When |
|---|---|
| 200 `{"version"}` | Saved. It counts from each person's next request |
| 400 `invalid_access` | Unknown role or level, a section that is not the BFF's, an empty list or a repeated one |
| 403 `forbidden` | Whoever writes no longer may: their role, that their session goes on and their OIDC anchor are checked again inside the transaction (as in `/api/admin/identities`). Signing out, being removed or losing the link halfway through the body does not let them write |
| 403 `own_role` | A role other than `admin` tries to change its own access (an owner may) |
| 409 `version_conflict` | Another change came first; it brings the current `version` |

Everything happens in one transaction under the `bff.ajustes` lock, the same as the settings and the roles. Every change
that takes effect leaves a row in `role_access_audit`, which cannot be changed or deleted. Those rows appear in the log
(`oiksys.audit.v1`, `kind: "acceso"`, with `role`, `section`, `before` and `after`). The `version` counts those rows.

## Without the database

If the BFF cannot read `role_access`, `canSee` uses the seed of the installation’s `roles.json`. The seed never opens more than it
already did. A row with a role or a level that no longer exists, or with a section that is not the BFF's, does not
count. No row can change the access to a module or to Administración.

The [personal menu](oiksys-work-v1.md#1-the-page-the-server-writes) reads the current levels directly.
If that read fails, the server returns 503 for the marked page. It never writes a personal menu from the seed alone.

## Migration and going back

Migration 7 only adds `role_access` and `role_access_audit`. The new binary needs schema 7; the previous one (minimum 6)
still accepts the database. Going back to a previous binary keeps the data but **ignores** what was edited: every role
returns to the seed. If a section was closed from the panel, going back opens it again as the seed says, and that has to
be weighed first.

## Installation matrix

The build, server and profile proposals use the same `roles.json` beside `site.json`. See [the example](../../deploy/example/roles.json).
Old installations without this file keep the example matrix. An unreadable or malformed matrix stops startup and build.

- Keep `version: 1`. IDs start with a lowercase ASCII letter and contain up to 41 lowercase letters, digits, underscores or hyphens. Keep them stable, as assignments and grants refer to them. Never recycle an ID.
- Each role has an `id`, a Spanish `label` and an `access` map from section IDs to `full`, `partial` or `none`. An omitted level gives no access. Keep `admin` for an owner without an assignment and `client` for guests. Only the other roles and `admin` can be assigned. `administrators` lists the initial roles that can administer, empty by default. An explicit setting takes precedence.
- Each team role can have a `menu` listing distinct active section IDs, `clients` and `tool:<name>` in order. Include `home` and leave out `administration`, which has a fixed place. Only accessible entries are shown. A personal view can change their order.
- `departments` lists IDs for profile proposals. `departmentLabels` can give Spanish names, otherwise the role label is used.
- Keep the `home` section. Use existing page IDs for `ready`, local application paths for `module`, and `soon` for a closed section. Future sections stay out of the menu, views and editable levels, and the BFF denies their section reads. Removing a section removes its entry and excludes it from editing. Module permissions remain independent.
- Optional `areas` groups menu sections by ID with a Spanish `label` and an ordered `entries` list. Use `[]` for a flat menu. Keep `home` and `plan` at the top and `administration` at the foot.
- Distribute the public `/roles.json` with the kit beside the file selected by `OIKSYS_KIT_INSTALLATION`, or point `OIKSYS_INSTALLATION_DIR` at the installation. Empty directory settings are ignored. Only an absent file falls back to the packaged example IDs. An unreadable or malformed file stops group publication. Refresh the standalone snapshot with `node devkit/scripts/roles.mjs` after changing the example. A kit test checks it against the installation.

- A team member **without an assigned role** retains access to installed, active `home`, `results`, `studio`, `paid` and `webs`. The client and tool lists still require their own permissions. The frame can show module links for that person based on explicit read grants. An assignment referring to a removed role gives no role-based access, including group tools.
- Optional `menuLabels` maps an exact section label to its shorter display name. Changing the section label immediately ends the old alias. The example uses these aliases to preserve its existing menu. Both written onboarding guides follow the menu names and areas.
