# The view that each person arranges: `oiksys-views.v1`

A **view** says which entries of the menu a person sees first, and which blocks make up their Inicio. Each person makes
theirs in «Mi vista», shares them, and follows or copies those of others.

**A view never gives access.** It orders what the person may already see; no API reads it to decide.

On by default. `OIKSYS_BFF_VIEWS=0` and a restart turn it off: these addresses are 404, everybody has the portal's own
arrangement, and what was saved comes back when it is turned on. On, any member of the team can share: there is no
setting for only that.

`GET /auth/session` carries `views: true` when a page should offer them: they are on, the installation has Plane, and the
person is of the team. Without Plane no page uses them.

## A view

```json
{"id": "<uuid>", "name": "Paid Media", "description": "Lo que mira Paid Media cada mañana",
 "author": {"id": "<user_id>", "name": "Ana"}, "shared": true,
 "menu": ["home", "ads", "crm", "tool:<uuid>"], "inicio": ["ads.clients", "work.today"],
 "revision": 3, "updated_at": "2026-12-25T10:00:00.000Z"}
```

| Field | Rule |
|---|---|
| `name` | 1 to 60 characters in one line, unique among those of its author |
| `description` | Up to 280 characters in one line. It may be empty |
| `shared` | `false` by default. The whole team reads the name and the description of a shared one: no client belongs there |
| `menu` | 1 to 40 entries, without repeats. `home` always |
| `inicio` | 0 to 12 blocks, without repeats |
| `author` | `null` if they are no longer of the team. Its `name` is `""` if the person is only known by an address: an address is never shown |
| `revision` | Goes up with each change |

- An **entry** is a section or a module of the [installation's `roles.json`](oiksys-access-v1.md#installation-matrix), or a
  tool: `tool:<uuid>`. Administración, the profile, the help and signing out are not entries: no view moves or hides them.
- `paid`, Resumen, is not an entry any more: what it had is in Resultados and in Piezas, and its permission alone offers
  both, `results` and `studio`. A view that was saved with it, or is still written with it, has `results` in its place,
  once.
- The **blocks**, in the order of the portal's own arrangement:

  | Block | What it shows | For whoever sees |
  |---|---|---|
  | `work.notices` | «Avisos» | `home` |
  | `quick.access` | «Accesos rápidos»: the first six entries of the view after `home` | `home` |
  | `work.today` | «Te toca hoy» | `home` |
  | `plane.notifications` | «Notificaciones» | `home` |
  | `org.work` | «Mi organización» | `studio` |
  | `ads.clients` | «Tus clientes» | `ads` |
  | `reception.inbox` | «Por clasificar» | `home` |

**Each reader gets only what they may see.** An entry or a block that is not theirs is not in any answer, so two people
who follow the same view may see different things. When writing, one that is not theirs is the same error as one that does
not exist: whoever replaces a view of somebody else loses from it what they cannot see.

## Which one applies

The first of these that exists, looked at on each read:

1. The one the person chose: theirs, or a shared one that they follow.
2. The one given to their role.
3. The one given to the whole installation.
4. The portal's own: everything they may see, in the order of the frame. Where the role of the installation has a `menu`,
   its entries in that order.

To follow a view is to point at it: its changes arrive. To copy it is to have a private one of one's own.

What a view does not list stays where the frame has it. A view never takes away a place the person has.

In the [interface of `oiksys-work.v1`](oiksys-work-v1.md) the server writes the menu of the person in this order on each
page, and what a view does not list is in «Todo». Its Inicio is one list: it draws none of the blocks of a view, which
are kept and still accepted.

## The API

Under `/api/views/v1`, only for the team. Changes need `Origin` and `X-CSRF-Token`, and look at the person again when
saving. Every answer carries `schema: "oiksys-views.v1"`.

| Request | Who | Answer |
|---|---|---|
| `GET /active` | The team | `view`, the one that applies; `source`, `chosen`, `role`, `installation` or `builtin`; and `more`, the entries that it does not list. With `builtin`, `view.id` is `null` |
| `PUT /active` with `{"view_id"}` | The team | Follows one of theirs or a shared one. `null` goes back to the one that would apply. The answer of `GET /active` |
| `GET /` | The team | `own`, `shared` (those of others), `active`, and `defaults`: that of the installation and that of their role, or of every role for whoever administers |
| `GET /catalogue` | The team | `entries` and `blocks` that the person may use, and `limits` |
| `POST /` | The team | 201 with `view`. It takes `name`, `description`, `menu`, `inicio` and `shared` |
| `POST /<id>/copy` | The team | 201 with `view`: a private one, with another name |
| `PUT /<id>` | Its author, or whoever administers | `view`. The same fields, and the `revision` that was read |
| `DELETE /<id>` | Its author, or whoever administers | `deleted: true`. Whoever followed it goes back to the one that would apply |
| `PUT /defaults` with `{"installation"?, "roles"?}` | Whoever administers | `defaults`. Only shared views; `null` removes one. It is logged |

| Answer | When |
|---|---|
| 400 `invalid_view`, `invalid_defaults` | A field that does not follow the rules, or an entry or a block that is not theirs |
| 403 | A guest, or whoever is neither the author nor administers |
| 404 `not_found` | It does not exist, or is private and of somebody else |
| 409 `revision_conflict`, with `view` | Somebody changed it after it was read |
| 409 `name_exists`, `view_limit` | They already have one with that name, or 50 |
| 409 `view_is_default` | It is given to a role or to the installation: it cannot be deleted or made private until that changes |

The errors of a view are `{"error": {"code": "…"}}`. A body has 16 KiB at most.

- A view that is made private stops applying to whoever followed it.
- When a person leaves the team, their private views and their choice are deleted. The shared ones stay without an author,
  and whoever administers can change or delete them.
