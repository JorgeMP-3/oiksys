# `oiksys-views.v1` · person-defined views of the portal

> **Status:** built. Storage and API are in the BFF (migration 27) and the editor «Mi vista» in
> `public/_frame/v1/views.js`. On by default.

**On also opens the sharing.** With views on, any member of the team can share a view of their own (`shared: true`), and
then the whole team sees its name, its description and its author, and can follow or copy it. There is no setting that
leaves views on and the sharing off.

**An installation turns them off** with `OIKSYS_BFF_VIEWS=0` in the environment of the BFF, and a restart: every route
of §5 answers 404, `GET /auth/session` carries no `views`, Mi perfil has no «Mi vista» and everybody has the built-in
view. What was saved stays in the database and is there again when they are turned on. A company without Plane has no
views: its session never carries `views`, whatever the setting says.

A **view** is an arrangement of the portal: which menu entries a person sees first and in what order, and which
blocks make up their Inicio. People create views, share them, and follow or copy the views of others, so the portal
does not depend on anyone knowing in advance what each role does each day.

**A view never grants access.** Permissions come from the panel of Administration and every API checks them again.
A view only orders what the person may already see.

Owner: the BFF of OikSys App (`bff` database). The connector does not use views.

## 1. Terms

| Term | Meaning |
|---|---|
| Entry | A destination of the menu, with a stable ID. A section of the shell (`home`, `clients`, `plan`, `results`, `studio`, `paid`, `webs`), a module (`ads`, `boards`, `crm`) or a team tool (`tool:<id>`, the stable tool ID) |
| Block | A piece of Inicio with a stable ID, published by its owner: for example `ads.clients` (the Ads summary of the person's clients) or `work.today` (what the person has to do today) |
| View | A named list of entries and a named list of blocks, both in order |
| Author | The person who created the view. Only the author, or a person who can manage roles, changes or deletes it |
| Who can manage roles | The BFF's existing `can_manage_roles` (the owner, or a role listed in `administran.roles`). No second rule |
| Shared view | A view that every member of the team can see, follow and copy |
| Active view | The view that applies to a person now (§3) |

Administration, Help, the profile and signing out are part of the frame, not entries: no view can move or hide them.

## 2. The view

```json
{
  "id": "0d4c1f0e-6f1b-4e0c-9a55-6a2f1b9d7c11",
  "name": "Paid Media",
  "description": "Lo que mira Paid Media cada mañana",
  "author": { "id": "person-id", "name": "Ana" },
  "shared": true,
  "menu": ["home", "ads", "crm", "boards", "tool:6f2e…"],
  "inicio": ["ads.clients", "work.today"],
  "revision": 3,
  "updated_at": "2026-11-11T11:02:00Z"
}
```

| Field | Rule |
|---|---|
| `name` | 1 to 60 characters, unique among the author's views |
| `description` | Optional, up to 280 characters |
| `shared` | `false` by default. Any member of the team may share their own view |
| `menu` | 1 to 40 entry IDs, no repeats. `home` is always present. Closing Inicio in the panel hides its data blocks but keeps this fixed entry editable as part of the view |
| `inicio` | 0 to 12 block IDs, no repeats |
| `revision` | Starts at 1 and grows with every change; a write carries the revision it read |

A view holds presentation only: **no client data, no permission data, no free text beyond its name and description.**
An ID the catalogue does not know is rejected on write and ignored on read (a module or a tool may have been retired).

- **Every answer is filtered for the reader.** Every answer that carries a view (`GET /`, `GET /active`, copy, the
  409 body, the answer to a write) lists only the IDs of the reader's own catalogue.
- **A write is validated against the writer's own catalogue.** An ID outside it is rejected with 400, the same
  answer as an ID that does not exist. What the writer cannot see is therefore dropped when they replace a view;
  followers who do have it find it in its area (§4).
- `name` and `description` are free text that the whole team reads, including people limited to some clients:
  they are rendered as plain text only, and client names do not belong there.

## 3. Which view applies

The BFF resolves the active view on every read, in this order:

1. The view the person chose (their own, or a shared one they follow), if it still exists and is theirs or still
   shared.
2. The starting view that Administration mapped to the person's role: the installed role ID in `role_assignments.role`, read from the database on each request. The catalogue excludes closed or future sections, including Webs.
3. The installation's default view.
4. The built-in view uses the installed role's ordered `menu`, filtered by the catalogue. It keeps the default blocks
   for existing readers. When the role has no order, all the entries in the catalogue are available.

Following a shared view means pointing at it: the follower receives its changes. Copying makes a new private view
whose author is the person who copied it.

## 4. What the person sees

In the [proposed interface](oiksys-work-v1.md), the server intersects this order with the current personal catalogue
on every page. Only the tool IDs that are still accessible are translated into names. Omitted entries stay in Todo.
Inicio is one list and does not render the saved blocks. The editor still accepts them for existing pages.

For the previous frame, given the active view and the person:

- **Menu:** the entries of `menu`, in order, **minus those the person may not see** (same rule as the frame today:
  the access of their role to the section, and the tools the tools API returns for them). For a module entry
  (`ads`, `boards`, `crm`) the signal is the same role matrix the frame uses today; it is a display hint only: the
  proxy and the module still decide who gets in.
- **What the view does not list stays in its area.** The API answers those entries in `more`. The frame does not
  fold them into a group of their own: the entries of `menu` go first, at the top, in the view's order (`home`
  always first), and every other entry the person may see stays in its work area (Estudio, Paid Media,
  Herramientas), in the frame's order. A view arranges; it never takes away a destination the person has, and it
  does not flatten the menu. With the built-in view the menu is the frame's own, unchanged.
- **Inicio:** the blocks of `inicio`, in order, minus those whose owner denies the person. A denied block is
  omitted, not shown as an error. Each block asks its owner's API with the person's session, and that API decides.

So two people who follow the same view may see different menus and different blocks.

## 5. API (BFF)

All under `/api/views/v1`, with the session of the portal; writes carry the CSRF token. Guests (clients) get 403:
views are for the team. With `OIKSYS_BFF_VIEWS=0` every route answers 404 and the frame uses the built-in
view.

«Team» means the identity resolves to not-guest now; a guest or an unknown membership gets 403. Every write checks
again, inside its transaction, that the person is still team, the session is live and the OIDC anchor holds (the
checks of `currentActor`), and for the last three rows that `can_manage_roles` still holds.

| Route | Who | What |
|---|---|---|
| `GET /active` | Team | `{ schema: "oiksys-views.v1", view, source, more }`: the resolved view already filtered for this person (§4), where it came from (`chosen`, `role`, `installation`, `builtin`) and the entries of «Más» |
| `PUT /active` | Team | `{ view_id }` follows one of the person's views or a shared one; `{ view_id: null }` returns to the default |
| `GET /` | Team | The person's own views, the shared ones and which is the default for the installation and for their role |
| `GET /catalogue` | Team | The entries and blocks this person may use. Section titles use the same installed menu labels as the frame |
| `POST /` | Team | Creates a view (`name`, `description`, `menu`, `inicio`, `shared`) |
| `POST /<id>/copy` | Team | Copies a view the person can see into a private one |
| `PUT /<id>` | Author, or who can manage roles | Replaces the view; `revision` must match or the answer is 409 with the current view. A view that is an installation or role default cannot be un-shared (409) until the default is moved |
| `DELETE /<id>` | Author, or who can manage roles | Deletes it. Its followers fall back to §3. A view that is an installation or role default cannot be deleted (409) until the default is moved |
| `PUT /defaults` | Who can manage roles | `{ installation: view_id \| null, roles: { "<role id>": view_id \| null } }`. Only shared views can be defaults. Who changed a default and when is kept, as `role_access_audit` does for the matrix |

Errors follow the BFF's existing shape. Limits: 50 views per person; a body above 16 KiB is rejected.

## 6. Storage

In the `bff` database, with its own numbered migration:

| Table | Columns |
|---|---|
| `views` | `id`, `author_id`, `name`, `description`, `shared`, `menu` (JSON), `inicio` (JSON), `revision`, `created_at`, `updated_at` |
| `view_choices` | `person_id` (primary key), `view_id` |
| `view_defaults` | `scope` (`installation` or `role:<id>`, primary key), `view_id` |
| `view_defaults_audit` | `actor_id`, `scope`, `previous_view`, `new_view`, `changed_at`; append-only (§5, `PUT /defaults`) |

- It enters the nightly copy with the rest of `bff`. Losing it loses arrangements, not work.
- **The migration** is number 27. It only creates these four tables, with no trigger or change on an existing table. Rollback is
  the flag off and the previous image: the BFF accepts a schema newer than the one it requires, and the tables
  stay.
- **When a person leaves the team or becomes a guest**, their choice and their private views become unreachable at
  once (§5: every route requires team). Deleting them follows the existing leave flow of the BFF: the code that
  disables a person or moves them from team to client deletes their choice and their private views in the same
  transaction (no database trigger). A shared view stays, without an author, and whoever can manage roles may
  edit or delete it; an author who is not an active team person is answered as `author: null` even before the
  cleanup runs.
- **Role defaults** use the scope `role:<id>` with the BFF role ID (§3). When the roles of the panel
  (`oiksys.permisos.v1`) are in use, they get a different prefix; these rows are never reinterpreted.

## 7. The catalogue of entries and blocks

- **First version:** the BFF builds the catalogue from what it already knows: the sections of the shell, the
  installed modules and the published tools. The blocks are a short fixed list in the BFF, each with its owner route
  and the access it needs (the BFF's check of the role matrix; a display hint, the owner API still decides):

  | Block | Owner route | Shown to who sees |
  |---|---|---|
  | `work.notices` | `GET /api/sections/notices` | `home` |
  | `quick.access` | none: it draws the view's own `menu` (below) | `home` |
  | `work.today` | `GET /api/sections/plan` | `home` |
  | `plane.notifications` | `GET /api/sections/notifications` | `home` |
  | `org.work` | `GET /api/sections/studio` | `studio` |
  | `ads.clients` | `GET /api/anuncios/v1` (module) | `ads` |
  | `reception.inbox` | `GET /api/sections/inbox` | `home` |

  The built-in view lists them in this order, which is the panel of Inicio. `org.work` («Mi organización»: the
  team's open pieces per person, from the read of Estudio › Piezas) and this order (the notices first, as one strip)
  were added on 17-11 (oiksys-app#1234). Adding a block ID is additive:
  a stored view that does not name it is unchanged, and a view that names a block the BFF does not know drops it.

  `quick.access` («Accesos rápidos», oiksys-app#1257) is the one block with no owner route and no read of its own:
  it is a row of shortcuts to **the first entries of the active view's `menu`**, in the view's order, without
  `home` (the person is already there): at most 6, each with its icon and name, sections, modules and tools
  (`tool:<id>`) alike. They are the entries of §4, so one the person may not see is left out and the next one takes
  its place; with none left the block is not drawn. With the built-in view they are the first entries of the frame's
  own menu. The person chooses their shortcuts by ordering the menu of their view: there is no second stored list,
  no new field and no migration, and a view that does not name the block shows no shortcuts.
- **Later, additive:** each module declares its own entries and blocks (name, icon, route, group, access signal),
  and the BFF reads them instead of its fixed list. That declaration is part of the module contract and has its own
  review; this contract does not change when it arrives, because views only hold IDs.

## 8. What this contract does not do

- It does not grant, widen or narrow any permission, and it is not read by any API to decide access.
- It does not let a view place free content, scripts or links: only catalogued IDs.
- It does not emit events and is not exposed through the connector in v1.
- It does not let a person arrange the inside of a module.

## 9. How it will be checked

- Two people with different access follow one shared view and see different menus and blocks; the API of a block
  the person lacks still answers 403 when called directly.
- A view listing an entry the person lacks never makes it appear; an entry the person has and the view omits is
  still in its area.
- With no chosen view, no role default and no installation default, the person sees the built-in view.
- With the flag off, every route answers 404 and the frame behaves as before.
- A stale `revision` gets 409; someone who is neither author nor role manager gets 403 on change and delete.
- A person who stops being team between the start of a request and its write is refused inside the transaction.
- A reader never receives an ID outside their own catalogue, in any answer; a writer cannot store one.
- A view that someone made private again stops applying to its former followers; a default cannot be un-shared or
  deleted.
- The routes are added to [`docs/capability-authorization.md`](../capability-authorization.md) (verdicts `self` and
  `role gate`): they are shell presentation, not capabilities.
