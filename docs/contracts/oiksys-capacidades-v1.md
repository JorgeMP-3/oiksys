# `oiksys-capacidades.v1`: the catalogue of capabilities

A **capability** is one thing that can be read or done in OikSys through an API: one HTTP operation of one owner, with a
written contract. A tool of the connector, a page of the portal or a tool of the team *uses* capabilities; it is not one.

**The catalogue grants nothing.** It says what exists, who owns it, which permission it asks for and who uses it. The
API that answers checks the permission on each request.

- The connector carries a copy in `mcp/plane_mcp/catalogo/`, to list the reads that each person may use.
- The kit carries the team's part in `devkit/catalogue/capabilities.openapi.json`.
- The portal takes its copy from the installation (`deploy/example/capabilities.json`) and adds what it answers by itself in any
  company (below, «Own reads»). An installation without that file has only this. One that cannot be read or understood
  offers nothing.

The same word names two other things: the marks of a person in `oiksys.identity.v1` (`capabilities`) and the abilities
of Plane's service principals. Here it is always an operation of the catalogue.

## Where it is written

Each owner writes an OpenAPI 3.1 document for each version of its routes, with one operation for each capability.
`operationId` is the `id`, and the operation carries `x-oiksys-capacidad`:

| Field | Required | What it says |
|---|---|---|
| `id` | yes | `<area>.<name>`, lower case, without version. It is never reused and stays if the owner changes |
| `version` | yes | Major version, as a string: `"1"`. With `id`, the key |
| `dueno` | yes | The module that implements it, the only one that writes it |
| `contrato` | yes | The `schema` it returns |
| `documento` | yes | Link to its contract |
| `tipo` | yes | `lectura`, `accion` or `evento` |
| `permisos` | yes | `app:acción`; all are needed. Empty only with `acceso: propio`, or for an event without an app |
| `por_cliente` | yes | Whether the permission is checked on the client of the route |
| `acceso` | yes | `persona`, `administracion`, `servicio` or `propio` |
| `visibilidad` | yes | `equipo`, `oiksys` or `servicio` |
| `estabilidad` | yes | `prueba`, `estable` or `obsoleta` |
| `datos_personales` | yes | Whether the answer has data about people |
| `consumidores` | yes | Who uses it: `web`, `shell`, `panel`, `mcp:<tool>`, `modulo:<id>`, `timer:<name>`, `herramienta:<id>` |
| `entidades` | no | What it is about: `cliente`, `persona`, `anuncio`, `pieza`… |
| `alcance_servicio` | with `acceso: servicio` | The scope its credential needs |
| `puertas` | no | Other routes with the same answer, such as the service one of the connector |
| `accion` | with `tipo: accion` | `vista_previa`, `confirmacion`, `idempotencia`, `deshacer`, `auditoria`, `efecto_externo` |
| `sustituida_por`, `retirada_prevista` | with `obsoleta` | What replaces it and from when it may answer 410 |

Events go in `webhooks`, with exactly one `<app>:leer` and `acceso: servicio`. How they are delivered is
`oiksys-eventos.v1`, which comes with that piece.

**Own reads (`acceso: propio`).** «My tools», «my permissions»: a `GET` that gives any person of the team only their own
data, without names, emails or identifiers. They have `permisos: []` and `por_cliente: false`. An empty list with
`acceso: persona` is an error.

**One is in every company:** the portal adds [the clients of whoever looks](oiksys-bff-my-clients-v1.md), so that a tool always has
something to begin with. If the file of the installation has it too, at this address or at another, that one counts.

**Two of them, of the portal alone, give names of people:** [who is looking, and whom they may know of](oiksys-bff-my-team-v1.md).
They say so with `datos_personales: true`, which no other capability of a tool may have. The portal adds them to the catalogue of
each installation by itself. **They do not go in its `capabilities.json`:** a version of before would refuse the whole file.

**Usual answers:** 400 a wrong parameter; 401 no identity; 403 an identity that may not use it; 404 it does not exist
**or this person cannot see it**, without saying which; 424 something it depends on failed; 503 identity, permissions or
database are down. Nobody answers with an assumed permission. Errors are `{"error": {"code": "…"}}`. `null` is «not
known», never zero.

## Who sees what

| `visibilidad` | Who | It needs |
|---|---|---|
| `equipo` | The team's tools, and all of OikSys | A read, `estable`, `acceso` `persona` or `propio`, a public route `/api/…` and no personal data, except the two reads of names above |
| `oiksys` | The portal, the connector and the modules | Whatever does not meet the above and is not for services |
| `servicio` | Only the full index | `/internal/*` or service routes |

`permisos` says what the owner really checks. A tool of the team calls the same route as the portal, with the identity
of whoever opens it, never of who made it. Actions enter the team's part one by one.

## Versions

Within one version: new fields, new optional parameters that change nothing when absent, and stricter permissions. A new
version: removing or renaming a field, changing its type, unit or meaning, a new required parameter, another route, or
letting more people in. The old one stays until nobody uses it; then it answers
**410** `{"error": {"code": "retired", "replacement": {"id", "version"}}}`. The tools of the connector follow the same
rule: they are not renamed and do not change meaning.

A capability enters as `prueba` with its contract, its OpenAPI operation and a test that its API checks the permission
by itself. It is `estable` once deployed and used.

## Listing what a person may use

Both routes are off by default (`OIKSYS_BFF_CAPACIDADES=0`, 404) and have no parameters:

- `GET /api/capacidades/v1`, with the portal's session. A guest gets 403.
- `GET /internal/capacidades/v1/personas/<persona>`, for the connector's service credential only. The connector uses it
  with `OIKSYS_MCP_CAPACIDADES=1`. An unknown person or a guest is 404.

```json
{
  "schema_version": "oiksys.capacidades-disponibles.v1",
  "catalogo_sha": "<40 hex>",
  "capacidades": [{
    "id": "anuncios.totales", "version": "1", "dueno": "anuncios",
    "contrato": "oiksys-ads.totals.v1", "documento": "https://…",
    "descripcion": "Totales del cliente", "metodo": "GET",
    "ruta": "/api/anuncios/v1/clients/{client_id}/totals",
    "permisos": ["anuncios:leer"], "por_cliente": true,
    "alcance": {"todos": false, "clientes": ["cl_…"]}
  }]
}
```

Only reads with `visibilidad: equipo`. Permissions are intersected; a capability without any client left is not listed,
and an own read is listed for everyone in the team. One permission that cannot be read is a no, as in
[`oiksys.permisos.v1`](oiksys-permisos-v1.md). If the person's list `clientes`, the registry or the catalogue cannot be read, 503
and no partial list. It is information: each API checks again.
