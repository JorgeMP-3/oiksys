# My permissions: `oiksys.bff-my-permissions.v1`

`GET /api/bff/v1/my-permissions` is capability `bff.my-permissions@1`. It is a **self-read** (`acceso: propio` in
`oiksys-capacidades.v1` §3, decided on #749). It needs no app permission.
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

- One entry per built-in app of `permisos.v1` except the private `agente` service. An installed application
  appears only for eligible roles. Its `label` names it and its `action_labels` names each action in Spanish.
  `actions` contains the exact action IDs for that application. New entries are additive within v1.
- `clientes` reports direct directory access with and without Plane. Only `leer` can be granted. For compatibility the
  `editar` and `borrar` scopes stay empty.
- For a per-client app, `all` is a global grant and `clients` holds the **active** OikSys client ids (`cl_…`) the grant
  opens. The scope is computed as in `GET /internal/permisos/v1/clientes`, including the Plane UUID bridge for legacy applications. With no
  grant, it is `{"all": false, "clients": []}`. For an app without client scope, `all` says whether the action is
  granted and `clients` is always `[]`. Client names come from `bff.my-clients@1`. `bff.clientes@1` remains specific to Anuncios.
- Everything is read in one snapshot. If the person, their role template, an exception or the client registry cannot
  be read, the response is 503, never a partial answer or an assumed grant.
- **Only the caller's own data:** no names, emails or person identifiers (the caller's own included), no role and no
  grant source (`persona`/`rol`).
- Team only: no session gives 401, a guest gets 403, and a query parameter gives 400. `Cache-Control: private, no-store`.
