# What I may do: `oiksys.bff-my-permissions.v1`

`GET /api/bff/v1/my-permissions` is the capability `bff.my-permissions@1`: the permissions that the person has now under
[`oiksys.permisos.v1`](oiksys-permisos-v1.md), so that a tool can show or hide things. It needs no permission of an
application (`acceso: propio` in [`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)). **It grants nothing:** each API
checks its own permission on every request.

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

- There is one entry for each built-in application of `oiksys.permisos.v1`, also without any permission, except the
  private service `agente`. An application of the installation appears only for the roles it admits, with its own actions,
  its name in `label` and the name of each action in `action_labels`. `context` comes in the same way, with `leer`, `editar`
  and `confirmar`, and for everybody.
- **By client** (`per_client: true`): `all` says that the permission is for every client, and `clients` lists the active
  clients it opens, also with `all: true`. The names are in [`bff.my-clients@1`](oiksys-bff-my-clients-v1.md).
- **Not by client:** `all` says whether they may, and `clients` is always empty.
- `clientes` only has `leer`. Its `editar` and `borrar` are always empty.
- It carries no name, address, identifier or role of the person, nor where each permission comes from.

For Mi perfil only, a team session can ask for `GET /api/bff/v1/profile-permissions`. Every granted action then also has
`origin: {kind: "role" | "team" | "personal"}`, in the same snapshot. The team default applies where there is
no role. A personal exception includes `at` (last update in Unix milliseconds) and `by` (the writer's visible
name under the rules of [people](oiksys-bff-people-v1.md), or null). It describes who set the current scope,
not who first granted each individual client. No actor ID, address, history or role name. Probes cannot ask for
this variant and the tool capability continues to return scopes alone.

401 without a session, 403 for a guest, 400 with any parameters, 405 with another method, and 503 if the person, their list
`clientes` or the registry cannot be read: never a part. Any other permission that cannot be read is a no here, as it is in
every application, and [Administración](oiksys-permisos-v1.md) names it. The answer is private and is not stored.
