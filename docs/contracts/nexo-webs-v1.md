# Webs API v1

Base: `/api/webs`, private JSON with no cache. The NEXO session is verified on every request; writes need
`Origin: https://oiksys.example`, `X-CSRF-Token` and JSON. Errors are `{error:{code}}`
(400/401/403/404/405/409/413/415/503).

For a session, the installation must first expose the active `webs` section. An assigned role needs `full` or
`partial`. Team members without a role keep the existing policy below. The menu, views, page and session API
apply this gate. A publishing token and published Vista files have their own rules.

Permissions are kept in the BFF's database (PostgreSQL) and only an owner UUID of the BFF can change them. The owner
keeps every capability. Guests do not get in. By default, internal people read, and `workspace_admin` (Plane's native
workspace.role=20) may create, publish and decide. Confirmed BFF roles and explicit UUIDs can be added or removed from
administration; role proposals of a profile never count. Each action has its own rule. Reading needs the `read`
permission and, if the web has a client, belonging to its project_id; the owner sees all of them. To manage a web with
a session, the person must also be able to read it. The static files of Vista are public: linking a client limits the
catalogue and the audit, it does not make published content private.

`Capabilities`: `{can_read,can_add,can_publish,can_decide,can_admin,can_upload}` (booleans).
`can_upload` is an alias of `can_publish`. `can_admin` is only for the owner.

- `GET /api/webs/admin` → `{revision,permissions,storage_warning_bytes,storage:Storage,audit:[AdminEvent]}`, owner only.
- `PUT /api/webs/admin` → the same result. Body:
  `{expected_revision:number,permissions:{read:Rule,create:Rule,publish:Rule,decide:Rule},storage_warning_bytes:number,comment:string}`.
  It replaces everything; the comment is required, 1–1000 characters; a race gives 409.
  `Rule`: `{all_internal:boolean,roles:string[],user_ids:UUID[]}`.
  Accepted roles: `workspace_admin` and the BFF roles `admin`, `management`, `studio`, `paid`, `accounts`, `agile`,
  `administration`, `client` (guests are still excluded).
  The threshold is a positive integer of bytes, **5000000000** at first (5 GB, decimal).
  `Storage`: `{used_bytes,warning_bytes,warning:boolean,retention:"keep_all"}`; it adds up the logical sizes of the
  registered versions; there is a warning when used_bytes > warning_bytes. All of them are kept: no version is deleted
  automatically. Every change is audited, append-only, with who, when, before, after and the comment.
  Changing the `publish` rule revokes every existing token; they are generated again afterwards.
  `AdminEvent`: `{id,actor_id,created_at,action,web_id:null|string,before_value,after_value,comment}`.
  It includes new webs and the creation and revocation of tokens, never tokens or hashes.

- `GET /api/webs` → `{webs:[Web],capabilities:Capabilities}`.
- `POST /api/webs` → 201 `{web:Web,publish_token:string}`. Exact body:
  `{slug,name,project_id?:UUID|null,source:{type:"github"|"upload",repository?:"https://github.com/owner/repo"}}`.
  The slug is lower case, `[a-z0-9][a-z0-9-]{0,62}`, except api/auth/shell/aplicaciones/healthz/admin.
  The name has 1–120 characters. The token is optional: it is issued only if the creator has the publish permission; it
  is shown once, and the database keeps only its hash.
- `GET /api/webs/<slug>` → `{web:Web,versions:[Version],capabilities:Capabilities}`.
- `GET /api/webs/<slug>/versions` → `{versions:[Version],capabilities:Capabilities}`.
- `GET /api/webs/<slug>/versions/<label>` → `{web:Web,version:Version,decisions:[Decision],capabilities:Capabilities}`.
- `POST /api/webs/<slug>/versions/<label>/decisions` → `{version:Version,decision:Decision}`.
  Exact body: `{state:"aprobada"|"descartada",comment:string,expected_state:"propuesta"|"aprobada"|"descartada"}`.
  The comment is required, 1–1000 characters. The expected state avoids races; a conflict gives 409.
  The change of state is audited; no approval publishes or notifies anything.
- `POST /api/webs/<slug>/publish-token` → `{publish_token:string}`. Publish permission, body `{}`; it rotates the token
  and the previous one stops working.
- `DELETE /api/webs/<slug>/publish-token` → `{revoked:true}`, publish permission, no body.
- `POST /api/webs/<slug>/ingest?label=<label>&source_type=commit|branch|upload&source_ref=<ref>`
  → 201 `{version:Version}`. The body is a tar.gz, `Content-Type: application/gzip`.
  From a command line: `Authorization: Bearer <token of this web>`, with no session or CSRF; it refuses Origin (it is
  not an endpoint for browsers with a bearer). The page can also upload with a session that has the publish permission,
  Origin/CSRF and the same binary body. The label has the format of the slug, 80 characters at most; the ref has 1–200
  characters, and for a commit it is the full hexadecimal SHA (40 or 64 characters). With upload the ref is optional.
  25 MiB compressed, 100 MiB of expanded tar, 10000 entries. The format is ustar
  (`tar --format=ustar -czf ... -C dist .`). Only regular static files and directories: no links, hidden paths,
  traversal or special tar types. It needs an index.html at the root. A repeated label gives 409 and never overwrites.
  There is no ZIP, GitHub synchronization, running of builds or scroll bridge in this version.

`Web`: `{id,slug,name,project_id:null|UUID,source:{type,repository?:string},created_by:UUID,created_at:ISO,updated_at:ISO}`.

`Version`: `{id,web_id,label,source:{type,ref},created_at:ISO,state:"propuesta"|"aprobada"|"descartada",size_bytes:number,sha256:string,preview_url:string}`.
The fingerprint is computed over the sorted names and bytes, whatever the metadata of the tar.
`preview_url` is exactly `https://vista.oiksys.example/<slug>/<label>/`.

`Decision`: `{id,actor_id:UUID,created_at:ISO,version_id,from_state,to_state,comment}`.
The audit is append-only; the detail of a version gives all of them, oldest first. Lists of webs and versions go from
the newest to the oldest.

The exception for operation, `GET /healthz` (exact path, no query), answers before the Host filter, also on Vista and
with the internal Host `plane-mcp:8000`; it reads no session and sets no cookie. Every other path follows the isolation
by Host. Vista is decided by Host before cookies and authentication. It serves only GET/HEAD of the allowed files of
registered versions; paths with no extension resolve to `pagina.html` or `pagina/index.html` (Astro). Anything else is
404, never with Set-Cookie, and with its own CSP that has no NEXO connections, forms, frames or workers. The BFF
computes the SHA-256 of inline scripts when it serves the HTML. NEXO accepts frames only from
https://vista.oiksys.example.

Retention: nothing is deleted automatically and accepted versions are kept. The versions live in a private read-write
volume, the folder of `NEXO_WEBS_DIR`, which both instances of the BFF share; the database is OikSys's PostgreSQL.
