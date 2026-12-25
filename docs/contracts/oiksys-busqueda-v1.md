# oiksys-busqueda.v1

The search of the portal (oiksys#491). On by default. Sources in this version: clients and tools. Plane work items are out of this version, pending decision (oiksys-app#848).

**An installation turns it off** with `OIKSYS_BFF_BUSCADOR=0` in the environment of the BFF, and a restart. The route then answers 404, `GET /auth/session` carries no `search`, and no page shows the box. Nothing is stored, so nothing is lost by turning it off or on.

`GET /api/bff/v1/buscar?q=...&fuentes=clientes,herramientas` requires a team session. `q` is trimmed and must contain 2–100 characters; matching is case-insensitive. `fuentes` is an optional comma-separated selection, without duplicates; omitted selects both. Unknown, repeated or malformed parameters return 400. `OIKSYS_BFF_BUSCADOR` accepts `0` or `1` (the default), and the route returns 404 while off. Unauthenticated requests return 401; guests receive 403. Only GET is supported. While the flag is on, `GET /auth/session` carries `search: true` for a team session; the field is absent for guests and while the flag is off (absent means off). Interfaces show their search box only on that signal.

Authenticated GET requests are limited per session, in memory per BFF instance: a burst of 10 and a refill of 5 per second. Excess requests return 429 with `Retry-After: 1` and `{"error":{"code":"rate_limited"}}`. Idle entries expire after two seconds; at capacity, the least recently used entry is evicted to admit a new session.

A 200 response is private and not cached:

```json
{"schema_version":"oiksys-busqueda.v1","fuentes":[{"fuente":"clientes","estado":"ok","resultados":[{"tipo":"cliente","id":"cl_00000000000000000000000001","titulo":"Example","url":"/anuncios/?cliente=cl_00000000000000000000000001"}]}]}
```

Each section has `fuente`, `estado` (`ok`, `parcial`, `error`, `sin_permiso`) and `resultados`. Results have `tipo`, `id`, `titulo`, original `url`, and optional `contexto`. `parcial` means the source exceeded 10 results; `error` has no results and does not affect the other source. The common time budget is 1 second per concurrent source. Empty authorized sets return `ok` with no results, without disclosing inaccessible items. `sin_permiso` is reserved for a future source that can safely report source-wide denial. There is no index; source permissions are rechecked on every request and again by the destination.

With Plane installed, the clients adapter keeps the `bff.clientes@1` scope and destination for Anuncios. It also checks `clientes:leer` in the same registry snapshot. Matches visible through the directory alone link to `/next/clientes/?cliente=<cl_id>`. A client visible through both grants appears once. Without Plane the adapter uses `bff.my-clients@1`, checks the same active clients as Inicio and links to the client page.

The tools adapter has **no catalog capability** yet; it reads the active published registry and applies publication restrictions and `PermisosStore.puedeUsarHerramienta` to each tool. Its destination is `/m/<nombre>/`. An unavailable source returns `error` without exposing its exception or partial data. Retired, unpublished and ungranted tools are excluded. No module data is copied.
