# The clients I can see: `oiksys.bff-my-clients.v1`

`GET /api/bff/v1/my-clients` is the capability `bff.my-clients@1`: the clients that this person of the team may see,
whatever the reason. The list «Clientes» and the page of a client use it. For only those whose ads they may read there is
[`oiksys.bff-clientes.v1`](oiksys-bff-clientes-v1.md).

```json
{"schema_version": "oiksys.bff-my-clients.v1",
 "plane_membership_known": true,
 "clients": [{"id": "cl_…", "name": "Nombre comercial", "plane_project_id": "0f8e…-uuid", "line": "Panadería con tres tiendas",
              "logo": {"src": "/api/bff/v1/clients/cl_…/logo/<uuid>.png", "width": 320, "height": 320, "on": "any"},
              "colour": {"value": "#b23c14", "ink": "#ffffff", "on_light": "#b23c14", "on_dark": "#ce8269"}},
             {"id": "cl_…", "name": "Otro cliente", "plane_project_id": null, "directory_only": true}]}
```

An active client of the [registry](oiksys-client-registry-v1.md) is listed if the person has, now, one of these:

1. `anuncios · leer` on it, in [`oiksys.permisos.v1`](oiksys-permisos-v1.md), which only counts for a client that is in
   their list `clientes`;
2. `crm · leer` on it, in the same way;
3. membership of the Plane project that the registry links to it today, never a previous one;
4. `clientes · leer` on it, which shows the name and gives no data of any application.

The [first owner](oiksys-permisos-v1.md#the-first-owner-of-a-new-company) starts with `clientes · leer` for all clients. Ownership and
administration alone confer no access. Taking the client out of the list
`clientes` ends 1, 2 and 4 at once. Only 3 is left, which Plane decides.

| Field | Meaning |
|---|---|
| `plane_project_id` | The linked project, only if the person is a member of it (3). Otherwise `null`: nobody learns here of a project that is not theirs |
| `directory_only` | `true` when only 4 lists the client. Absent otherwise. A page can then show its name without asking any application |
| `line` | What it is, in the words of [its card](oiksys-client-card-v1.md). Absent when nobody has written it |
| `logo`, `colour` | What the client looks like, with the fields of [its card](oiksys-client-card-v1.md#in-the-portal). Each one is absent when it has none. The page then writes its initials, over a neutral grey. «La oficina» is the company itself, and has its logo. A `src` opens only in a page of the portal, with the session, and asks for the permission again |
| `plane_membership_known` | Whether 3 could be looked at. `false` if the session has no Plane, if Plane did not answer, or if the installation has none. The list is still exact for 1, 2 and 4 |

- With `false` in an installation with Plane, a client seen only through Plane may be missing, and the page says so.
  Without Plane (`installed.plane: false` in `/auth/session`) nothing is missing.
- **It grants nothing and decides nothing.** The page asks each application for its data, and each one checks the
  permission again.
- The order is by name, without regard to capitals, and then by `id`. An empty list means that they see none.
- The permissions and the registry are read at one moment.

- **One permission of an application that cannot be read is a no** and takes nobody else out: with `anuncios` or `crm` like
  that, the client stays by 3 or 4. Their list `clientes` is another matter: without it nobody knows whom they see, and it is
  503, not an empty list.

401 without a session, 403 for a guest, 400 with parameters, 405 with another method, and 503 if anything else cannot be
read: never a part of the list. The answer is private and is not stored.
