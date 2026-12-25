# My clients: `oiksys.bff-my-clients.v1`

`GET /api/bff/v1/my-clients` is capability `bff.my-clients@1`: the clients the signed-in person of the team may see,
for the list of «Clientes» and the page of one client in the new frame
(decided on 12-11; oiksys-app#948). It is the
`clients.visible` of the interface plan. `GET /api/bff/v1/clientes` (`oiksys.bff-clientes.v1`, Ads only) does not change.

```json
{"schema_version": "oiksys.bff-my-clients.v1",
 "plane_membership_known": true,
 "clients": [{"id": "cl_…", "name": "Nombre comercial", "plane_project_id": "0f8e…-uuid"},
             {"id": "cl_…", "name": "Otro cliente", "plane_project_id": null}]}
```

- **Who is listed.** An active client of the registry (`oiksys.client-registry.v1`) for which the caller holds, now, at
  least one grant that already exists:
  1. `anuncios · leer` for that client in the panel (`oiksys.permisos.v1`);
  2. `crm · leer` for that client in the panel;
  3. membership of the Plane project the registry links to that client **now** (its current link, never
     `plane_history`): the project is in the caller's own `projects`, as `/auth/session` gives them.
  4. An explicit `clientes · leer` grant for that client, with or without Plane. This grants no application data.
  Nothing else lists a client: no role, no ownership, no «all clients» shortcut beyond what the panel itself answers.
- **`plane_project_id`** is the linked project's ID only when rule 3 holds for the caller; otherwise `null`, also for a
  client listed by rule 1, 2 or 4 whose project the caller is not a member of. The caller therefore never learns a
  project ID their session does not already carry.
- **`directory_only`** is an optional presentation hint. It is true when only rule 4 lists the client
  in this response. The frame can show its reference without requesting application blocks.
  Clients visible under any earlier rule keep their previous response shape. This hint never authorizes a read.
- **`plane_membership_known`** says whether rule 3 could be applied in this answer: `true` when the request's identity
  came from Plane (the caller's `projects` are the real ones); `false` when it did not: a session without Plane
  credentials, or a connected session answered with the OikSys identity because Plane did not respond (its
  `projects` are then empty). With `false` the list is still exact for rules 1, 2 and 4. Where Plane is installed,
  a client visible only through Plane may be missing and the page warns the caller. When the session explicitly
  declares `installed.plane: false`, rules 1, 2 and 4 apply. The page shows the list without a missing-link
  warning and makes no project reads. The flag alone never indicates which services are installed.
- **It carries no figures and grants nothing.** No totals, no permission levels, no people, no state other than being
  active, no history of the link. The page asks each owner (Anuncios, Plane) for its block, and each owner checks the
  permission again; this read is never used to decide access.
- **Order:** deterministic: by `name` lowered with `toLocaleLowerCase("es")` and compared by code point, then by
  `id`. An empty list means no visible client.
- **One reading.** The registry and all applicable panel lists are read in one snapshot
  of the permissions store, so the answer is never partial or mixed from two moments.
- **A session without Plane credentials** (OIDC only, or emergency) uses panel permissions alone. This read
  adds no Plane request of its own: it uses the `projects` the session's identity already carries in that request
  (what resolving the identity of a session with Plane already does is unchanged), and it never answers
  `plane_link_required`.
- **Team only:** no session gives 401; a tool-probe session (`sonda`) gets 401 from the BFF's probe gate, as in
  `my-tools` and `my-permissions`; a guest (a client's own account) gets 403; a query parameter gives 400, another
  method 405. If any read (registry,
  `anuncios · leer`, `crm · leer`, `clientes · leer`) fails it gives 503, never a guessed or partial list.
  With the client registry off it answers as `GET /api/bff/v1/clientes` does. `Cache-Control: private, no-store`.
- Within v1, fields are only added; consumers ignore the ones they do not know.

## How it is checked

- Two people with different grants get different lists; a client appears for a person through each rule alone
  (only Ads, only CRM, only the Plane project, or only the directory) and for nobody without one.
- An inactive client is never listed. A client whose project the caller is not a member of has `plane_project_id: null`
  even when the panel grants them Ads, CRM or directory access for it.
- Guest 403; anonymous 401; `?x=1` 400; a failing registry or permission store 503.
- The route is in the BFF's OpenAPI (`tests/openapi-bff.test.mjs`) and in
  `docs/capability-authorization.md`.
