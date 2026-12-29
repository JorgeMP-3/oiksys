# The tools the team hands in: `oiksys-handed-in.v1`

How a tool goes from its private repository to the portal: what the collector leaves, what whoever administers sees, and
what publishing does. The kit's side is in [`publishing.md`](../../devkit/publishing.md), and the plan it belongs to in
[Tools from GitHub](../tools-from-github.md). **Only for tools that read.** Today it works in the example company. An
installed portal has no collector, and these addresses answer 404.

## Who has what

| | Has the key | Reaches the Git host | Writes the folder of tools | Decides who may |
|---|---|---|---|---|
| The collector, `deploy/herramientas/collector.mjs` | Yes | Yes, only its API, and only to read | `.handed-in/` | No |
| The publisher, `deploy/herramientas/publish.mjs` | No | No | The published tools | No |
| The portal | **No** | No | No | Yes |

The key is in a file that only the collector can read. The portal can tell it «look now», and it answers how it went. It
is in no answer, page, log or file of the folder.

## What the collector leaves

```text
<OIKSYS_BFF_HERRAMIENTAS_DIR>/.handed-in/index.json    each repository, its versions, and why one cannot be published
<OIKSYS_BFF_HERRAMIENTAS_DIR>/.handed-in/<digest>/     the built page and the manifest of a version
```

- **A version is a tag, `v0.1.0`.** The collector writes down its commit and brings its files once. It runs none.
- **`digest`** is the SHA-256 of the paths and the bytes of that copy, the same one with which a tool is
  [registered](oiksys-caja-v1.md#what-is-published). It is checked each time the copy is opened or published.
- **The same number never changes.** A tag that moves to another commit is not brought again: the first copy stays, and
  the page says `moved`.
- **A repository is known by the number the Git host gives it,** never by its name.
- **A fault of one repository stays in it.** Its row says it, the versions it had are kept, the repositories after it
  arrive, and the next look tries again. After each one, the collector asks the host whether it still answers.
- When the host does not answer or refuses the key, it stops there: what there was stays, and `state` says why.
- Nothing is brought from an archived repository. The first 1,000 repositories and the first 300 tags of each one are
  read, in the order of the host.

## The addresses

With the session of whoever administers (`can_manage_roles`): 403 for anybody else, and 404 without a collector.
`/auth/session` carries `handed_in: true` only for whoever administers a company with one, and the page asks nothing without it. The two
`POST` carry `Origin` and `X-CSRF-Token`.

| Address | What |
|---|---|
| `GET /api/admin/handed-in` | The list below |
| `POST /api/admin/handed-in/look` | Looks now, and answers with the list |
| `POST /api/admin/handed-in/publish` | `{"repository": 123, "digest": "<64 hex>"}`, with `"who"` if the row has it, and nothing else. Answers `{id, name, version, again}`; `again`, if it already was published |
| `GET /api/admin/handed-in/<digest>` | `{"schema_version": "oiksys-herramientas.acceso.v1", id, nombre, version}`, with the digest as `id`: the page of a trial asks before each read |
| `GET /m/<name>/~<digest>/` | That version, open in [the box](oiksys-caja-v1.md) before it is published |

```json
{
  "schema_version": "oiksys-handed-in.v1",
  "looked": 1798542000000,
  "state": "ok",
  "more": false,
  "tools": [{
    "repository": 773900570, "name": "gasto-por-cliente", "version": "0.2.0", "moved": false, "notices": [], "state": "update",
    "title": "Gasto por cliente", "text": "…", "owner": "Nora Ejemplo", "digest": "<64 hex>", "open": "/m/gasto-por-cliente/~<64 hex>/",
    "reads": ["anuncios.totales"], "everybody": false, "roles": [{"id": "studio", "label": "Estudio"}],
    "published": {"version": "0.1.0"}, "twins": [],
    "stops": {"roles": [{"id": "paid", "label": "Paid Media"}], "people": []},
    "begins": {"roles": [{"id": "studio", "label": "Estudio"}], "people": []}, "who": "<64 hex>"
  }]
}
```

- There is one row for each repository, with its last version. `looked` is `null` if it has never been looked at.
- `state` of the list: `ok`, `never`, `unreachable`, `key_refused` or `failed`. `more`: there are more repositories than
  fit, so one may be missing.
- `state` of a tool: `new`, `update`, `published` or `refused`. A refused one says its `reason`, and has neither `digest`
  nor `open` unless it is the name that clashes: `public`, `secret`, `personal`, `writes`, `other_version`, `too_big`,
  `strange_files`, `invalid`, `damaged`, `archived`, `nobody`, `no_version` (none arrived), `name_in_use` or `renamed`.
- `notices` is what did not arrive from that repository: `unread` (these `versions`, or none if not even the list could be
  read), `tag` (a later one that is not a version, like `v0.1`), `more_versions` or `archived`.
- `name` is the repository, and the page shows it on each card. `twins`: the other repositories whose tool, not refused,
  has the same name or the same title.
- `stops` and `begins`, only in an `update`: who stops having the tool if it is published, and who begins. `people` are
  the ones with a permission of their own; their `label` is `null` if they have no name that can be shown. `who` names
  that change, and is `null` if there is none.
- `owner` is what the manifest says. It proves nothing and gives no permission.

## Opening it

The box, its policies and its guard are the ones of a published tool. What changes:

- **Only whoever administers opens it,** and it reads with their permissions, also once it is published: publishing a tool
  does not give them the permission to use it. It has no actions.
- **Its files are the kept copy.** The build writes in them the address the tool will have, `/m/<name>/`. The portal
  answers them with the address of the trial in its place, and the policy lets it load nothing else. So a trial never
  mixes with the files of the version in use. The copy is not changed.
- Code, styles and images answer without a session, as those of a published tool do, to whoever knows the digest.

## Publishing it

`digest` names what was opened, so a version that arrives meanwhile is not published by mistake. In one transaction, the
role of whoever asks is read again, the version is registered, the tool is tied to its repository and the permission is
given. The link of the folder changes afterwards. If that is cut, asking again finishes it.

- **The first version gives the permission** to the roles of its manifest, or to all with `general`. It is the permission
  of [each tool](oiksys-permisos-herramientas-v1.md), and it is in the log. As there, only an owner gives it to a role
  that administers: 403 `own_permissions`, and nothing is published.
- **A later one is for whoever its manifest says.** If nobody stops having it nor begins, it touches no permission, also
  if the owner has changed it since. If somebody does, the page says who before the button, and `who` has to come back:
  without it, or if the answer would be another by now, 409 `who_changed` and nothing is published. Whoever begins gets
  the permission in the same transaction, except a role to which somebody had said no in the panel. If it changes what an
  administrator has, only an owner publishes it: 403 `own_permissions`.
- **A repository only changes its own tool.** Another one with the same name, or whose manifest says the name of a tool in
  use, gets 409 `name_in_use`.
- The rest of the 409: `public`, `archived`, `damaged`, `older_version` (a later one is in use), `nobody` (no role), and the refusals
  of the publisher. 404 if that repository has no such version.

Of each version published this way, `tool_bundles` keeps the commit, who published it and when.

## What it does not prove

That the page comes from the code beside it: whoever made the tool built it. Building it again is a later part of the
plan, and comes before any real data. Until then, only invented tools.

## What is missing before an installed company has a collector

Found by [the review of 29 December](https://github.com/JorgeMP-3/oiksys/pull/236#issuecomment-8186073843). Until then,
only the example company has one.

- **Building the page again from its code,** as above.
- **A limit to what the host answers.** Its size is what the host says of it, and nothing limits a whole look.
- **The socket of the collector.** Only the private folder around it protects it, and one left by a collector that was
  killed does not let the next one start.
- **A key in a big or a binary file.** In `dist/`, the check does not look in a file of more than 2 MB or with a NUL,
  tells `.ENV` from `.env`, and never looks at earlier commits.
- **What a copy costs.** The whole copy is read again to answer each of its files, and no copy is ever deleted.
- **Three rare cases.** A first publication cut half way is finished only by the same version. One published by hand with
  the same number and other files is shown as published from here. Of two who publish the same first version at once, one
  is told that the name is in use.
