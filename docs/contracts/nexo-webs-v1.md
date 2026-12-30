# Webs: proposals of websites and their versions, `nexo-webs-v1`

> Retired 30 December 2026. See [v2](nexo-webs-v2.md) for old links, uploads, stored data and rollback. This document describes the former service.

The team uploads versions of a website it is making, looks at them at their own address and approves or discards them.
Webs exists only if the installation has `vista` in `site.json`, the address that shows them; without it, 404. Below,
`PORTAL` is `installation.origin` and `VISTA` is that address.

**What is uploaded is public:** whoever has the address of a version sees it, without signing in. Linking a web to a
client limits who sees it in the list, not who can open it.

## Who may do what

The section `webs` of the installation has to be open to the person's role
([`oiksys.access.v1`](oiksys-access-v1.md)). A guest never gets in. Then each action has its own rule, `read`, `create`,
`publish` or `decide`: `{"all_internal": boolean, "roles": string[], "user_ids": UUID[]}`.

- At first everybody in the team reads, and only `workspace_admin`, whoever administers the workspace in Plane, creates,
  publishes and decides. `roles` admits that one and the roles of the installation.
- An owner may do everything, and only an owner changes the rules.
- If the web has a `project_id`, reading it also asks that the person belongs to that Plane project. Whoever may not read
  a web gets 404 and can do nothing with it.

`Capabilities` says what the caller may do: `{can_read, can_add, can_publish, can_decide, can_admin, can_upload}`, where
`can_upload` is the same as `can_publish`.

## With a session: `/api/webs`

Writes carry `Origin: PORTAL`, `X-CSRF-Token` and JSON of 16 KiB at most. No parameters, no extra fields. Answers are
private and are not stored. Lists go from the newest to the oldest.

| Route | Body | Answer |
|---|---|---|
| `GET /api/webs` | | `{webs: [Web], capabilities}` |
| `POST /api/webs` | `{slug, name, project_id?, source: {type: "github"\|"upload", repository?}}` | 201 `{web, publish_token?}`: the token only if they may also publish |
| `GET /api/webs/<slug>` | | `{web, versions: [Version], capabilities}` |
| `GET /api/webs/<slug>/versions` | | `{versions: [Version], capabilities}` |
| `GET /api/webs/<slug>/versions/<label>` | | `{web, version, decisions: [Decision], capabilities}`, the decisions from the oldest |
| `POST /api/webs/<slug>/versions/<label>/decisions` | `{state: "aprobada"\|"descartada", comment, expected_state}` | `{version, decision}`. Approving publishes nothing and tells nobody |
| `POST /api/webs/<slug>/publish-token` | `{}` | `{publish_token}`. The previous one stops working |
| `DELETE /api/webs/<slug>/publish-token` | | `{revoked: true}` |
| `GET /api/webs/admin` | | Owner only: `{revision, permissions, storage_warning_bytes, storage, audit: [AdminEvent]}` |
| `PUT /api/webs/admin` | `{expected_revision, permissions, storage_warning_bytes, comment}` | The same. It replaces everything |

- `slug`: `[a-z0-9][a-z0-9-]{0,62}`, except `api`, `auth`, `shell`, `aplicaciones`, `healthz` and `admin`. `name`, 1 to
  120 characters. `repository`, only with `github`: `https://github.com/<owner>/<repository>`. `comment`, 1 to 1,000.
- A token is shown once and only its hash is kept. Changing the rule `publish` cancels every token.
- **A token publishes while the person who made it may.** On every upload the portal looks at whoever made the token in
  use: that they are active and of the team, that their role still sees the section, that they may still publish and that
  they may read that web. Otherwise it is 401. If they may again, the token works again; to end it, revoke it.
- A program has no session of Plane to ask with. What depends on Plane, who administers its workspace and who is in a
  project, is what Plane said the last time that person used the portal **with Plane connected**. If it has never said
  it, the answer is no. A visit without connecting it changes nothing, however many there are.
- **A token made before this was kept waits in the same way** (migration 36), until whoever made it connects Plane. Then
  the same token publishes again. If they cannot, somebody who may publish makes another. It touches the tokens of who
  publishes because they administer the workspace in Plane, and those of a web with `project_id`; never those of an owner.
- **What came after can be told without a clock.** The `id` of a `Decision` goes up with each one, and `revision` with each
  change of the settings; versions, decisions and `audit` are only added to. A page with several requests on their way joins
  the answers by them and never goes back, whatever order they come in. A list says the `state` of a version and not its
  decisions: when it does not agree with what is known, the version is read again before anything is decided.
- **A decision is accepted on any version, also when there is a newer one,** and the answer does not say so. Whoever offers the
  decision asks for the versions right before sending it, and says first that there is a newer one. What is uploaded between
  that question and the decision cannot be told apart.
- **A change whose answer is lost may have been saved,** also when what comes is a failure without a code: it is of what is between.
  Until something asked for afterwards tells it, whoever sent it says that nobody knows. A decision is recognised by its `comment`
  and `to_state`, with an `id` above the last one known; a version, by its `label` and `source`; a web, by its `slug` and `name`. **No
  read says which publication key there is:** another is made or revoked, which does no harm.
- `storage_warning_bytes` only warns, with `storage: {used_bytes, warning_bytes, warning, retention: "keep_all"}`.

```text
Web         {id, slug, name, project_id, source: {type, repository?}, created_by, created_at, updated_at}
Version     {id, web_id, label, source: {type, ref}, created_at, state, size_bytes, sha256, preview_url}
Decision    {id, actor_id, created_at, version_id, from_state, to_state, comment}
AdminEvent  {id, actor_id, created_at, action, web_id, before_value, after_value, comment}
```

`state` is `propuesta`, `aprobada` or `descartada`. `preview_url` is `VISTA/<slug>/<label>/`. `sha256` is that of the
names and contents of the files, whatever else the archive says. Decisions and events of administration are never
changed or deleted, and neither shows a token.

## Uploading a version

`POST /api/webs/<slug>/ingest?label=<label>&source_type=commit|branch|upload&source_ref=<ref>` → 201 `{version}`, with
`Content-Type: application/gzip` and a tar.gz: `tar --format=ustar -czf … -C dist .`

- From a program, with `Authorization: Bearer <the token of this web>` and without cookies or `Origin`; 401 if the token
  is not the one in use, or if whoever made it may not publish (below, which of them). From the page, with the session of somebody who may
  publish, `Origin` and the CSRF token.
- `label`, `[a-z0-9][a-z0-9-]{0,79}`. `source_ref`, up to 200 characters: with `commit`, the whole hash of 40 or 64;
  with `upload`, optional.
- 25 MiB compressed, 100 MiB once open and 10,000 entries. Only ordinary files of a website and folders, without links,
  hidden names or paths that leave the folder, and with an `index.html` at the root.
- A version is never replaced: a repeated `label` is 409. Nothing is deleted by itself.

## Looking at one: `VISTA/<slug>/<label>/…`

Only `GET` and `HEAD` of the files of an uploaded version. A path without an extension looks for `<path>.html` and
`<path>/index.html`. Everything else is 404. This address knows no session and sets no cookie, asks search engines not
to list it, and its pages can use only their own files: no other site, forms, frames or workers. Only `PORTAL` may put
them in a frame.

## Errors

`{"error": {"code": "…", "message"?}}`. `message` says in Spanish what to do, for whoever reads why a publication failed:

| Answer | `code` |
|---|---|
| 400 | `invalid_request`, `invalid_json`, `invalid_archive` |
| 401, 403, 404, 405 | `authentication_required`, `forbidden` or `csrf_failed`, `not_found`, `method_not_allowed` |
| 401, uploading with the token in use, with `message` | `token_waits_for_plane`: whoever made it has to connect Plane, and the same token works. `token_without_permission`: they may not publish, and another person has to make one |
| 409 | `slug_exists`, `version_exists`, `state_conflict` (its state changed, or is already that one), `settings_conflict` |
| 413, 415 | `body_too_large`; `json_required`, `gzip_required` |
| 429 | `ingest_busy`: another upload is being opened. Try again |
| 503 | `webs_unavailable` |

The files are in the folder of `OIKSYS_WEBS_DIR` and the rest in the portal's database: a backup needs both.
