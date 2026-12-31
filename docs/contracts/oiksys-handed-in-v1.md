# The tools the team hands in: `oiksys-handed-in.v1`

How a tool goes from its private repository to the portal: what the collector leaves, what whoever administers sees, and
what publishing does. The kit's side is in [`publishing.md`](../../devkit/publishing.md), and the plan it belongs to in
[Tools from GitHub](../tools-from-github.md). **Only for tools that read.** The example company uses a local stand-in. An installed portal
answers 404 at these addresses until the operator enables [handed-in tools](../install.md#tools-handed-in-by-the-team), and again when they [turn them off](#turned-off).

## Who has what

| | Has the key | Reaches the Git host | Writes the folder of tools | Decides who may |
|---|---|---|---|---|
| The collector, `deploy/herramientas/collector.mjs` | Yes | Yes, only its API: it reads, and asks for its own passes | `.handed-in/` | No |
| The installed rebuilder, `deploy/rebuild/server.mjs` | No | No | No | No |
| The publisher, `deploy/herramientas/publisher.mjs` | No | No | The published tools | No |
| The portal | **No** | No | No | Yes |

Only the collector mounts the organisation key. The server stores it in a mode-0400 file inside the private
installation, including in its private backup. Each new key is staged inside the installation in a private
directory. After a cut, `start` removes any unfinished staging before backups resume. The portal can ask the
collector to look now and receive a status. The key stays out of responses, pages, logs and trial files.
The same goes for the key of the application that an owner [connects from Administración](#connecting-github).

## From the kit

`proponer` retains the commit from which the work started in the local `.oiksys-repository.json`. Saving a draft does not advance it. The confirmation covers the destination, the starting point, the source including the audience and the built tree. A new delivery requires the expected tip of `main` and an atomic fast-forward of the branch with a new tag. A retry of an identical tag and tree succeeds without another commit. The record is written beside and renamed, so a cut leaves the one of before. One that cannot be read is said and never replaced: the folder keeps its work, and what follows is a fresh copy without `--reunir`.

A push that Git refuses is looked at again before anything is said, up to three times. If the commit is there, it arrived. If the branch has moved to something else, somebody was first: «Hay otra entrega», or «Hay otro borrador» for a draft. Anything else is said with the words of Git.

`guardar` separately remembers the last draft saved or cloned in this folder. A copy from a publication alone has seen no draft. A save extends exactly that remembered draft, or creates one if none exists. If it has changed, the person keeps their local work and is told to compare both copies. Retrying identical files records the existing commit.

For a colleague, the private ZIP carries a versioned `oiksys-transfer-v2` header in `PROPUESTA.md`: tool reference, tree, source commit, expected tip and previous proposed tree (`-` for absent fields), then optionally base64url of a JSON pair of requester and restored version. A maker without an account can continue if the last file they prepared has exactly the tree now at the tip. The colleague confirms the header and tree together. Older files must be proposed again. These are safeguards against accidentally losing work. They grant no authority and cannot prevent a writer bypassing the kit.

## Changing a published tool

`GET /api/herramientas/v1/{nombre}/edicion` downloads a private, uncached JSON file. It requires a team session and current use of the tool, or administration. Guests and probe sessions have no access. An administrator may request `?version=0.1.0` for a previously published version, including while withdrawn. A private, present, unarchived repository and an unchanged tag pinned to the published source are required. No access or missing publication gives 404. Bad parameters give 400.

- `schema_version: "oiksys-edit.v1"`, `name`, `repository`, `requested` (the signed-in display name or null), `published: {version, commit}` and `restore` (same shape or null). The live link, or last withdrawn link for an administrator, chooses the publication. A pending registration is never the starting point.
- `reviewed` is SHA-256 of JSON.stringify of the most recently reviewed tip (published commit, or the latest returned delivery's commit). This lets the agent compare with Git without revealing a trial digest, an unpublished source identifier, a return note or any credentials. An unmatched tip stops the kit until the other proposal has been decided and a fresh file obtained.
- `continuar` reads only known source files into a new directory, gives them a higher number and optionally runs Git's three-way file merge with a local copy. Restoration reads the selected source. Both require a new proposal, build, trial and explicit publication. When it joins, it names what the local copy has and is not of the tool, which stays where it was. Two paths that differ only in capitals or in how an accent is encoded are one file on many computers: it names both, stops before writing and leaves no directory. A changed publication that no longer matches the delivery's recorded base gives 409 `base_changed` on update. This also covers a returned version published while another is being prepared.
- A file is a reference for the kit. It grants no Git or portal rights. The collector still only reads. Anyone able to write Git directly can bypass the kit's merge check. A human must review the source.

## What the collector leaves

```text
<OIKSYS_BFF_HERRAMIENTAS_DIR>/.handed-in/index.json    each repository, its versions, and why one cannot be published
<OIKSYS_BFF_HERRAMIENTAS_DIR>/.handed-in/<digest>/     the built page and the manifest of a version
```

- **A version is a tag, `v0.1.0`.** The collector pins its commit and fetches files only when it needs a copy. It runs none.
- **`digest`** is the SHA-256 of the paths and the bytes of that copy, the same one with which a tool is
  [registered](oiksys-caja-v1.md#what-is-published). Publication checks every byte. When serving files, a bounded cache reuses a digest only while every path, inode,
  size, change time and modification time still match. The portal checks the registry and permissions on every use.
- **The same number never changes.** A tag that moves to another commit is not brought again: the first copy stays, and
  the page says `moved`.
- `index.json` says whose the repositories are (`organisation`), so that what was read of another organisation is never said of this one.
- **Each version has a `source` in the index:** `own`, the SHA-256 of what its maker wrote, with the manifest without its number, and `kit`, the one of `oiksys/` and of the built page. The portal never reads the source, and it compares these two to say whether a version [is the earlier one](#the-addresses) that it names. A version that was looked at before this has none.
- **A repository is known by the number the Git host gives it,** never by its name.
- **A fault of one repository stays in it.** Its row says it, the versions it had are kept, the repositories after it
  arrive, and the next look tries again. After each one, the collector asks the host whether it still answers.
- When the host does not answer or refuses the key, it stops there: what there was stays, and `state` says why.
- Nothing is brought from an archived repository. The first 1,000 repositories and the first 300 tags of each one are
  read, in the order of the host.
- The collector checks the files and commit messages of the tag and all its ancestors, including merge parents.
  Recognised credentials, private filenames in any case and secrets in binary and large files stop that version.
  This is a pattern check. It cannot recognise every secret or client name. It cannot remove a secret already in Git.
- Each look has a 70 second request deadline, 5,000 requests and 120 MB of response bytes. A JSON reply has at most
  4 MB. A version may visit 500 commits. Each tree allows 2,000 entries, 5 MB per file and 40 MB in all. File bytes
  must match both the declared length and Git blob ID. The collector drains outstanding requests on failure.

### Space for trials

All repositories share 256 MiB of retained trials, up to three versions each. A look admits at most 128 MiB
more, with 64 MiB allowed for one version being checked. The current and replacement indexes have a limit of
32 MB each. Together these fit within 512 MiB. Each copy is charged for its directories and files, using the
larger of allocated blocks and file length with a minimum of 4 KiB per entry. On an installation, the separate
checkout in memory is bounded by the collector's 96 MiB temporary filesystem. During a rebuild the staged
copy is already included in the 64 MiB reservation. The compiler has a separate 128 MiB filesystem in memory.
Together these allowances stay below 768 MiB including the two temporary filesystems.

Before fetching a version and again before staging it, the collector requires 512 MiB free for other services
plus the 64 MiB stage and 32 MB index, and at least 8,192 free inodes where reported. A small disk can hit this
reserve before the shared quota. The next look releases older trials to make room. If even the index replacement
cannot fit, the last complete index stays in place. `oiksys status` reports the directory's actual KiB.

A complete listing removes the copies of deleted repositories. A limited listing cannot prove a deletion.
A successful index replacement precedes reclamation. After a cut, the next look removes leftover staging and
unreferenced copies before downloading. Published versions and interrupted publications have independent copies
outside this quota. Their permissions stay in force.

A pass that reaches the arrival limit rotates the starting repository on the next look. When one repository consumes the request, time or
byte budget, the next look begins after that repository, even when it had no accepted version. First copies take precedence over second and third
copies, newest arrivals first within a round. A reclaimed trial answers 404. Its version number and original
commit remain pinned. A missing latest trial can come back only from that commit with the same digest.

## The addresses

With the session of whoever administers (`can_manage_roles`): 403 for anybody else, and 404 without a collector.
`/auth/session` carries `handed_in: true` only for whoever administers a company with one, and the page asks nothing without it. The
`POST` carry `Origin` and `X-CSRF-Token`.

| Address | What |
|---|---|
| `GET /api/admin/handed-in` | The list below |
| `POST /api/admin/handed-in/look` | Looks now, and answers with the list |
| `POST /api/admin/handed-in/publish` | `{"repository": 123, "digest": "<64 hex>"}`, with `"who"` if the row has it, and nothing else. Answers `{id, name, version, again}`; `again`, if it already was published |
| `POST /api/admin/handed-in/return` | `{"repository": 123, "digest": "<64 hex>", "reason": "…", "reader": "<id>" or null}`: [returning it](#returning-it). Answers `{version, reader}`, with the name |
| `POST /api/admin/handed-in/withdraw` | `{"repository": 123, "version": "0.1.0"}`, with `"holds"` if the row has it: [withdrawing it](#withdrawing-it). Answers `{id, name, version}` |
| `GET /api/admin/handed-in/connection`, and `POST …/begin`, `…/finish` and `…/disconnect` | [Connecting GitHub](#connecting-github) |
| `GET /auth/github/created` and `GET /auth/github/installed` | The two returns from the pages of GitHub. They answer 303 with another address, always |
| `GET /api/bff/v1/handed-in` | [What waits in Inicio](#in-inicio), for each person of the team |
| `GET /api/admin/handed-in/<digest>` | `{"schema_version": "oiksys-herramientas.acceso.v1", id, nombre, version}`, with the digest as `id`: the page of a trial asks before each read |
| `GET /m/~<digest>/` | That version, open in [the box](oiksys-caja-v1.md) before it is published. `?como=vera` or `?como=leo`: [as an invented person](#as-an-invented-person) |
| `GET /api/bff/v1/handed-in/<digest>/<person>/<capability>` | What that version reads there: the invented answer |

```json
{
  "schema_version": "oiksys-handed-in.v1",
  "looked": 1798542000000,
  "state": "ok",
  "more": false,
  "tools": [{
    "repository": 773900570, "name": "gasto-por-cliente", "version": "0.2.0", "moved": false, "notices": [], "state": "update",
    "title": "Gasto por cliente", "text": "…", "owner": "Nora Ejemplo", "arrived": 1798541990000, "digest": "<64 hex>", "open": "/m/~<64 hex>/",
    "reads": ["anuncios.totales"], "everybody": false, "roles": [{"id": "studio", "label": "Estudio"}],
    "published": {"version": "0.1.0"}, "twins": [], "reader": {"state": "one", "id": "…", "name": "Nora Ejemplo"}, "returned": null,
    "stops": {"roles": [{"id": "paid", "label": "Paid Media"}], "people": []},
    "begins": {"roles": [{"id": "studio", "label": "Estudio"}], "people": []}, "who": "<64 hex>"
  }]
}
```

- There is one row for each repository, with its last version. `looked` is `null` if it has never been looked at.
- `state` of the list: `ok`, `never`, `unreachable`, `key_refused`, `not_connected`, `disk_low` or `failed`. `more`: there are more repositories than
  fit, so one may be missing.
- `state` of a tool: `new`, `update`, `published`, `withdrawn` or `refused`. A refused one says its `reason`, and has neither `digest`
  nor `open` unless it is the name that clashes: `public`, `secret`, `personal`, `writes`, `other_version`, `too_big`,
  `strange_files`, `invalid`, `build_pending`, `build_failed`, `build_mismatch`, `copy_evicted` (trial reclaimed), `damaged`, `archived`, `nobody`, `no_version` (none arrived), `gone` (in use, and its repository is deleted), `name_in_use` or `renamed`.
- `notices` is what did not arrive from that repository: `unread` (these `versions`, or none if not even the list could be
  read), `tag` (a later one that is not a version, like `v0.1`), `more_versions`, `archived`, `disk_low`, `copy_turn` or `look_limit`. The last three name the first deferred `version` and retry automatically.
- `name` is the repository, and the page shows it on each card. `twins`: the other repositories whose tool, not refused,
  has the same name or a title that looks the same. Spaces, capitals, accents, invisible signs and letters of another
  alphabet do not make two titles different.
- `stops` and `begins`, in an `update` and with `unfinished`: who stops having the tool if it is published, and who begins. `people` are
  the ones with a permission of their own; their `label` is `null` if they have no name that can be shown. `who` names
  that change, and is `null` if there is none.
- `has` and `holds`, only with something `published`: who has it now, and the name of that, for withdrawing it.
- `unfinished`, only in a `new` or an `update`: the version whose first publication [was cut](#publishing-it). Nobody has it, so `published` is `null` and `stops` is empty.
- `withdrawn` is `{version, at, by}` while the tool is withdrawn, also in an `update`. There, `begins` is everybody who will have it.
- `owner` is what the manifest says. It proves nothing and gives no permission, so the pages say it as «Según su archivo, responde «…»». It is `null`, and the pages write «—», [if it cannot be shown as a name](#the-names-that-are-claimed). `owner_before`, only in an
  `update`: `{name, same_name}`, who made the version in use, or the `unfinished` one, by its own file, if it is not the same name and address, and `null` if it is. Whoever administers reads both
  names before publishing. `same_name` is true if only the address is another. The responsible person can differ from the requester or submitter.
- `history` is the accepted deliveries in a private, available repository, newest first. Each has `version`, `requested`, `submitted`, `owner`, `restore` (a version number), `restored`, `published` (null or `{by, at}`) and `recoverable`. Unknown names and source versions are null. The collector reads the kit’s `Delivery:` JSON line on the tag commit and the responsible person from its manifest. These names are claims. The publisher comes from the authenticated registration in `tool_bundles`. A moved tag is ineligible for recovery. A reclaimed trial keeps its history. Older entries may have no attribution.
- `restore` is what the delivery says, and only a version of this tool that was published before: any other is `null`. `restored` is what comparing both sources says: `same`, `kit` (what its maker wrote is the same, and the folder `oiksys/` or the built page is not), `changed`, or `null` without `restore` or when one of the two was looked at before there was a `source`. The pages say «Recupera la versión …» only with `same`. With `changed` they say «Parte de la versión …, con cambios».
- `reader` and `returned`, only in a `new` or an `update`: who would read why it is returned, and what was said if it was
  (`{reason, at, by, reader}`, with names). `arrived` is when its copy came.

### The names that are claimed

`owner`, `owner_before.name`, `requested` and `submitted` come from a file or from a delivery: whoever wrote it chose the words. The pages always write them between «», so a name that is a sentence is read as a name. One that could get out of the marks or be read as something else is `null`, and the pages write «—»: with «», ≪≫, 《》, < or >, with an address, over 120 characters or in several lines, with a character that turns the text round, or with nothing that is seen. Characters that nobody sees are taken out of the rest.

## Opening it

The box, its policies and its guard are the ones of a published tool. What changes:

- **Its address is its own, `/m/~<digest>/`,** and never below the one of a tool. The policy of a published page lets it load whatever is
  below `/m/<name>/`, so only the files of the version in use are served there. The policy of a trial covers only that trial. The address
  of before, `/m/<name>/~<digest>/`, answers 404 and does not lead to the new one: a browser does not look at the path of a policy again after a redirect.
- **Only whoever administers opens it,** and it reads with their permissions, also once it is published: publishing a tool
  does not give them the permission to use it. It has no actions.
- **Its files are the kept copy.** The build writes in them the address the tool will have, `/m/<name>/`. The portal
  answers them with the address of the trial in its place, and the policy lets it load nothing else. So a trial never
  mixes with the files of the version in use. The copy is not changed.
- Code, styles and images answer without a session, as those of a published tool do, to whoever knows the digest.
- **A trial shows how the tool behaves there.** A tool can tell from its address that it is being tried, and do something else once it is published, so whoever publishes it is also trusting its maker.

### As an invented person

Whoever administers tries a version as **Vera** or as **Leo**, who are invented and have no client in common, and as themselves.
It is not a way to look as a real person of the company.

- **The page of an invented person has no address of a real read.** Its box is given, for each capability that the manifest declares,
  the address of its invented answer, with the parameters of the capability in the query. A `como` that is not one of the two opens
  nothing, so that real data is never taken for invented.
- **The answers are those of the kit** (`devkit/simulator/`), also in a company with real clients: the portal carries only the files
  that write them. What answers receives neither the database, nor the session, nor a way out (`src/invented.mjs`).
- **What has no invented answer** answers 503 `no_invented_answer`, and the page says above the box what is missing, before anything
  is opened. So does a read of an installed application, whose answers only that application knows.
- Only whoever administers, on each read, and only while that version is kept.

## Publishing it

`digest` names what was opened, so a version that arrives meanwhile is not published by mistake. In one transaction, the
role of whoever asks is read again, the version is registered, the tool is tied to its repository and the permission is
given. The publisher prepares a checked copy before commit and switches the link afterwards.
Two concurrent requests for the same first version share its identity. The last to finish answers `again: true`.
A live version with the same number and different files is refused as `other_version`.

**A first publication that was cut between these steps is in use for nobody,** and its row says `unfinished`. Only an accepted request puts something in use:

- **Whatever is refused moves nothing.** The page, the permissions and the registration of the one that was cut stay as they were.
- **The same version** is finished by whoever publishes it again. If it would go to exactly the roles of its manifest, `who` is `null`, as in any `new` one. If the
  permissions changed since, `begins` says who will have it and `who` has to come back.
- **A later version** takes its place, and the one that was cut is never in use: nobody published it, and it cannot be recovered. The same goes for a later version that is cut with another one in use. `begins` is everybody who will have it, and `who` always has to come back.
- In both, whoever does not own the company cannot finish what gives something to those who administer: 403 `own_permissions`.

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

Of each version published this way, `tool_bundles` keeps the commit, who approved it and when. `published_at` is below zero until the version is in use, and the history and the files for the agent only count a version as published from then on. So one that was cut on the way, or that another one overtook, is «Sin publicar» for good, whatever is published afterwards. The one in use always has its record, also with two requests at once or with the answer of the publisher lost.

## Returning it

Whoever administers returns the last version of a tool, with the reason, up to 1,000 characters. **Returned is not refused:** it leaves
their Inicio, its card says so with the reason, and it can still be published.

- **Who reads the reason.** `reader` is `{state, id, name}`: `one`, if a single active person of the team signs in with the address that the manifest
  says (`dueno.correo`, against the verified one of [their account](oiksys-directorio-v1.md)) and the company has a name for them; `nobody` or `many` in any other case.
  The page says that name, or that nobody can be told apart, before anything is sent. The request carries the identifier, or `null`. If it is another by
  then, 409 `reader_changed` and nothing is kept.
- **It gives no permission.** That person reads the reason, the title and the version in their Inicio, and cannot open the trial.
- With `null`, the reason stays only on the card, for whoever administers to pass on.
- 400 `invalid_reason` without one. 409 `another_version` (a later one arrived), `already_returned` or `already_published`. A publication and a return of the
  same version wait for each other, and the second one sees what the first one did.
- It is kept in `oiksys_tool_returns`, one row for each version, with who returned it and when.

## Withdrawing it

In a company with a collector, whoever administers can open **Herramientas** from **Aplicaciones**.
Aplicaciones also shows new deliveries with their trial, declared readers, warnings and first publication,
and offers withdrawal beside a published tool the administrator can use. Both pages use the same endpoints,
digest, reader checks and permissions. In Aplicaciones there are six seconds to undo before sending.
The tool's mark accompanies the name claimed in the file. The name alone never identifies a person in the directory.

Withdrawing takes the tool away from everybody. It leaves every menu, its address does not open, and a page that was
open reads nothing more: [the box](oiksys-caja-v1.md) asks before each read, and closes. **Nothing is deleted.**

- **Its registration becomes `retired`**, with `withdrawn_at` and `withdrawn_by`. Its files, its versions, the link to the last one and
  the permission of each role and person stay as they were, and cannot be changed meanwhile. It is in the database, so a restart, an update
  and a restored copy keep it. The previous versions of the program read `retired` as not published.
- **Publishing it again** (`POST …/publish`, with the same version or a later one) gives it back its identity and its permissions. With the same
  version nothing else is written. A later one goes by the rules of [a change](#publishing-it), and the tool is withdrawn until its last step.
- **Its name stays its own.** Another repository gets `name_in_use`.
- **The limit is that of publishing.** If somebody who administers has it, only an owner withdraws it or publishes it again: 403 `own_permissions`.
- 409 `another_version` if the version in use is another by now, and `who_changed` if who has it is. 404 `not_published`.

## In Inicio

`GET /api/bff/v1/handed-in` answers `{schema_version, arrived, returned}`. 404 without a collector, and 403 for a guest.

- **`arrived`**, only for whoever administers and empty for the rest: the tools in `new` or `update` that have not been returned, as in the list. One that is withdrawn is not there, and its next version is.
  They are in their Inicio, where they are read, opened, published and returned.
- **`returned`**, what was returned to whoever asks: `{id, version, title, reason, at, by}`. The `id` is of the note and leads to nothing: whoever the file names may not be who made the tool,
  and with the digest they could get its files. Nobody gets what was returned to another
  person. It is in their Inicio, and leaves by itself when a later version arrives or that one is published.

An installed company looks for new versions every five minutes, and the example, whose host is on the same computer, every five seconds. Inicio reads its sources again when somebody comes back to the page, and every two minutes.

## Connecting GitHub

An owner of the company connects its organisation in **Administración**, in «Ajustes», «GitHub», without a terminal and without copying a key. They
create an application of GitHub that belongs to the organisation, from [a manifest](https://docs.github.com/en/apps/sharing-github-apps/registering-a-github-app-from-a-manifest),
and install it. Whoever administers and is not an owner sees whether it is connected, and nobody else sees anything.

| Step | Who | What |
|---|---|---|
| `POST …/connection/begin` `{"organisation": "…"}` | An owner | Answers `{action, manifest}`: the address in GitHub, with a `state`, and what the form carries |
| «Create GitHub App», in GitHub | The person | GitHub sends the browser to `/auth/github/created?code=…&state=…` |
| `GET /auth/github/created` | The same session | The collector exchanges the code. 303 to the page of GitHub where it is installed |
| «Install», in GitHub | The person | GitHub sends the browser to `/auth/github/installed`. 303 to the page, without anything of that address |
| `POST …/connection/finish` | An owner | The collector asks GitHub whether it is installed, gets a pass, reads the list, and only then is it the one in use |
| `POST …/connection/disconnect` `{"organisation": "…"}` | An owner | The key is erased, and nothing more is read |

- **What is asked of GitHub is filled in:** `contents: read`, the `metadata: read` that goes with it, no events, no webhook, and `public: false`, which lets only
  that organisation install it. The collector refuses the application if GitHub says that it belongs to another one or may do more.
- **The code is worth the key for an hour,** so it is treated as the key. It goes from the return to the collector and to nowhere else. The return never draws a page: whatever
  happens, the browser is sent to an address without it, with `no-referrer` and `no-store`. The proxy keeps no address in its log, and the portal writes none.
- **The `state` counts once, for an hour,** in the session that began and for that organisation. The database keeps only its hash. The role of the owner is read again in each step.
- **Nothing that comes in an address is believed.** [`installation_id` can be forged](https://docs.github.com/en/apps/creating-github-apps/registering-a-github-app/about-the-setup-url), so nobody reads it.
  The collector asks GitHub, as the application.
- **The key only exists in the collector,** in a private folder that only it mounts: `connection.json`, the one in use, and `pending.json`, one created and not installed yet (0600 in 0700).
  Its other two secrets, for calls and for people, are discarded. Its passes last an hour and are only in memory.
- **What fails or is cut leaves what there was.** Each step is one rename. Until the new one has read the list, the one in use goes on, and beginning again takes the place of the half done one.
  If the answer to the exchange is lost, the application exists in GitHub without a key: the page says where it is deleted.
- **The last decision counts.** Connecting takes the place of the token of `oiksys tools`. Disconnecting does not bring it back. Running `oiksys tools <organisation>` with a token takes the application away.
- **Disconnecting touches nothing in GitHub** and nothing that is published. The application goes on existing there until somebody deletes it, and the page says where while it is so.
- Another organisation can be connected. The tools in use of the one before stay, and can be withdrawn.
- Connecting and disconnecting are in the record of Administración, as the setting `herramientas.github`: who, when, and the organisation before and after. **Who asks is written before the collector is told.** If its
  answer is lost, or the database fails after it, the record says who asked for it and that nobody knows how it ended (`tool_connection_audit`). It is completed as soon as somebody looks at the connection and it is what was asked for.

`GET …/connection` answers `{schema_version, by, organisation, all, looked, state, pending, left, can_connect}`. `by` is `app`, `server` (the token of `oiksys tools`) or `null`.
`all` is false if only some repositories were chosen, and `null` while nobody knows. `looked` and `state` are of that organisation. `pending` is one that is not installed, and `left` one that was
disconnected. An owner also gets `manage` and `install`, the two addresses in GitHub.

409 says what happened: `not_installed`, `nothing_pending`, `refused`, `other_permissions`, `other_organisation`, `not_connected`, `another_organisation`, `strange_answer` or `unreachable`. 400 `invalid_organisation`. 403 for
whoever is not an owner. 503 `collector_down`. A return that goes wrong says the same words to the page, and `code_refused`, `expired`, `session`, `forbidden` or `down`.

**Nobody has tried it with the real GitHub.** The stand-in follows its guides of 30 December 2026. They do not say whether an address of return in a private network is accepted, nor what is asked if the person has
not signed in to GitHub before. Hence the page asks them to do it first.

## Rebuilding on an installed server

The installed collector sends the [kit's list of source files](../../devkit/bin/pack.mjs) from that commit over a
private Unix socket. It leaves out `dist/`, the expected fingerprint, Git metadata and everything outside that list.
The server image contains the dependencies of its own light-tool template, installed from the frozen lockfile with
install scripts disabled. The job uses the release's Vite and UI plugins. It skips package scripts, installs, and
discovery of Vite and PostCSS configuration. The example company has no rebuild service.

The ordinary kit build was byte-for-byte reproducible in separate directories and in the isolated image.
After the compiler exits, the supervisor checks the resulting tree independently. It refuses links, special files
and oversized output. It returns only `failed` or the SHA-256 of every served file in sorted path order, with
each file prefixed by the JSON array of its relative path and byte length and a newline. Vite's private `.vite/`
metadata is ignored. The collector compares the whole page, including extra or missing assets. Only a match yields
`rebuilt: true` and a trial. The trial's own digest also covers the original manifest.

- `build_mismatch` means the submitted page differs from what its source produced.
- `build_failed` means missing input, a build failure or invalid output. An older delivery that lacks the source,
  uses extra packages or needs a different kit may fail either check. Use the current kit and its dependencies,
  increment the version and run `./devkit proponer` again. The same number always keeps its result.
- `build_pending` closes an older cached trial immediately on upgrade, including bookmarked trials and publication
  requests. While the tag is listed, the collector retries its original commit and requires the original digest
  even if the tag moved. If the commit is unavailable, submit a new version. A lost connection to the builder is
  retried. It can never count as a match.

Already published copies and grants survive upgrades. A later delivery takes the place of an interrupted publication
without activating its page. A successful comparison establishes reproducibility. The code
itself can still be harmful. Use invented data only and [review what it does](oiksys-caja-v1.md#known-limit).

### What the compiler can do

[Private page drafts](oiksys-private-pages-v1.md#what-runs) can use this same isolated rebuilder through a separate request for a fixed light template. They do not use the collector or publisher.


**Assume arbitrary code execution.** For example, a Tailwind `@plugin` directive in CSS can load JavaScript from
the repository. Every job runs as UID and GID 65534 without capabilities or permission to gain privileges. The
container has no external network, database, Docker socket, site, key or tool folders. Its only shared volume holds
the supervisor's socket (0660 in a 0710 folder, root and the collector group). The compiler cannot enter that
folder. Only the supervisor can change UID and GID. It discards the compiler's output streams.

The read-only image has a 128 MiB scratch filesystem in memory, at most 8,192 inodes, one CPU, 1 GiB of RAM,
no swap and 64 tasks. The supervisor runs one build at a time, checks for surviving processes before reading
the result and clears the workspace with a fresh unprivileged process. Cleanup restores the original permissions
of the scratch mount even when the previous job left no files. A cut in the input, a 35-second timeout, surviving
processes or a failed cleanup ends the container and discards the scratch filesystem. Docker restarts it. The next
request allows up to four seconds for a missing or closed listener to return within its 40-second deadline.
A build already submitted is never repeated on a lost reply. No build state enters a backup.

On a disposable Linux host with local Docker, run `node deploy/server/test/rebuilder.mjs` as root from a committed
checkout. It checks a successful build after each of a read-only workspace, an interrupted input and a leftover process.

## Installed services

`oiksys tools` turns on the two writers, with the name of an organisation to read it with a token, or without it for an owner to [connect it](#connecting-github). Both run without a network. They listen on separate private
Unix sockets (0600 in 0700 folders) mounted read-only by the portal. A listener replaces a stale socket only after
checking its type, owner, inode and refusal of a connection. The collector accepts only `POST /look`
and the four steps of [the connection](#connecting-github). The publisher
accepts only `POST /publish` with a prepare or activate command, a tool identifier, name, version, previous version
and digest. It receives no session or database credentials. Only the portal decides who can publish.

The collector makes its requests without redirects through a third socket. All of them read, except two of the application: the exchange of
its code and asking for a pass. On a regular installation it negotiates
TLS itself through a fixed byte relay to `api.github.com:443`. In a lab the socket goes to the stand-in and there is
no relay. The portal can still serve what was published if the host becomes unavailable. On startup and every five
minutes the installed collector also looks by itself. Concurrent looks share a single pass.

### Turned off

`oiksys tools-off` takes away the collector, the rebuilder, the publisher and the relay. The folder of the installation keeps
everything and changes its name, and that name is the decision:

| Folder | The addresses of this contract | The published tools |
|---|---|---|
| `tools` | Answer | Are served |
| `tools-kept`, with `--keep-pages` | 404, and `/auth/session` carries no `handed_in` | Are served, from the same folder and with the same permissions |
| `tools-closed`, with `--close-pages` | 404 | 404, as in an installation that never enabled them |

- **One rename is the whole change.** The mark of maintenance carries the name that was ordered, so `start` finishes it after a cut.
  The containers that mount the folder are removed before it: Docker would make the old one again, empty.
- **The portal is told,** by the installer, with `OIKSYS_TOOLS_OFF` and `OIKSYS_TOOLS_LEFT`. Whoever administers reads it as
  [`team_tools`](oiksys-config-v1.md#get), and «Ajustes» says it in one row.
- **The database is not touched:** registrations, withdrawals and permissions are the ones of before. With the pages closed,
  the panel of permissions does not show them, and saving another permission leaves them alone.
- **A release from before this looks only for `tools`,** and so do the timers that it leaves on the server. It finds nothing, so it serves neither.
- **The key and the application stay in the folder,** for `oiksys tools` to use them again. GitHub is not told. The order names
  each application that `connection.json` and `pending.json` know of, and the organisation of the token. It never shows what else is in those files.
  The same goes for a folder that is not used: put aside, or left by a release from before that enabled them again.
- **The collector writes those two files, and the folders belong to the programs that use them.** Whatever is left there, or whatever mode a folder has,
  the portal opens: a file that cannot be read is one application «that could not be read», and each start makes the folders private again.
- **A copy brings back the folder that it has.** `restore` says before the portal opens that the pages open with it, and with `--close-pages` it
  comes back as `tools-closed`.

Backup, restore, update and rollback keep the same files, database grants and key. A release without the necessary
services cannot replace one using them. [Rehearse the full path](../install.md#rehearse-tools-on-a-disposable-host).
