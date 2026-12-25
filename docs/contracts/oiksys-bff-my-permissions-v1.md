# My permissions: `oiksys.bff-my-permissions.v1`

`GET /api/bff/v1/my-permissions` is capability `bff.my-permissions@1`. It is an own read (`acceso: propio` in
[`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)) and needs no permission of an app.
It returns the caller's effective grants under
[`oiksys.permisos.v1`](oiksys-permisos-v1.md), so a tool can show or hide things. Each API still checks its own permission
on every request: this read grants nothing.

```json
{"schema_version": "oiksys.bff-my-permissions.v1",
 "apps": [
   {"id": "anuncios", "per_client": true,
    "actions": {"leer": {"all": false, "clients": ["cl_…"]}, "editar": {"all": false, "clients": []},
                "borrar": {"all": false, "clients": []}}},
   {"id": "mcp", "per_client": false,
    "actions": {"leer": {"all": true, "clients": []}, "editar": {"all": false, "clients": []},
                "borrar": {"all": false, "clients": []}}}
 ]}
```

- One entry per app of `permisos.v1` (`plane`, `anuncios`, `crm`, `tableros`, `mcp`, `reception`) and per action (`leer`, `editar`,
  `borrar`). Without Plane an additional `clientes` entry reports directory access. Only `leer` can be granted and both write scopes stay empty. Adding an app or an action is additive within v1.
- For a per-client app, `all` is a global grant and `clients` holds the **active** OikSys client ids (`cl_…`) the grant
  opens. The scope is computed as in `GET /internal/permisos/v1/clientes`, including the Plane UUID bridge. With no
  grant, it is `{"all": false, "clients": []}`. For an app without client scope, `all` says whether the action is
  granted and `clients` is always `[]`. Client names come from `bff.clientes@1`.
- Everything is read in one snapshot. If the person, their role template, an exception or the client registry cannot
  be read, the response is 503, never a partial answer or an assumed grant.
- **Only the caller's own data:** no names, emails or person identifiers (the caller's own included), no role and no
  grant source (`persona`/`rol`).
- Team only: no session gives 401, a guest gets 403, and a query parameter gives 400. `Cache-Control: private, no-store`.
