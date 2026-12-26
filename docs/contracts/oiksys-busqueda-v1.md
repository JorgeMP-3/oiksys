# The search: `oiksys-busqueda.v1`

`GET /api/bff/v1/buscar?q=…&fuentes=clientes,herramientas` finds clients and tools by their name, among those the person
may see now. It is on by default; `OIKSYS_BFF_BUSCADOR=0` and a restart turn it off. Nothing is stored in either case.

| Parameter | Rule |
|---|---|
| `q` | Required. 2 to 100 characters without the spaces around it. Capitals do not matter |
| `fuentes` | Optional. `clientes`, `herramientas` or both, separated by a comma and without repeats. Without it, both |

```json
{"schema_version": "oiksys-busqueda.v1",
 "fuentes": [{"fuente": "clientes", "estado": "ok", "resultados": [
   {"tipo": "cliente", "id": "cl_…", "titulo": "Nombre comercial", "url": "/next/clientes/?cliente=cl_…"}]}]}
```

- **`estado`:** `ok`; `parcial` if there were more than the 10 that are given; `error` if the source failed or took more
  than one second. An `error` has no results and does not touch the other source. Finding nothing is `ok` with an empty
  list: it never says that something exists and cannot be seen.
- **`tipo`** is `cliente` or `herramienta`, and `url` is where it opens.
- `estado: "sin_permiso"` and a text `contexto` in a result are reserved. No source sends them.

| Source | What it looks in | Where it leads |
|---|---|---|
| `clientes`, with Plane | Active clients with `anuncios · leer` or `clientes · leer` | `/anuncios/?cliente=<id>` with the first, `/next/clientes/?cliente=<id>` with only the second |
| `clientes`, without Plane | Those of [`bff.my-clients@1`](oiksys-bff-my-clients-v1.md) | `/next/clientes/?cliente=<id>` |
| `herramientas` | The published tools that the person [may use](oiksys-permisos-herramientas-v1.md). None if tools are off | `/m/<nombre>/` |

There is no index: each search looks at the permissions of the moment, and the page it leads to checks them again.

| Answer | When |
|---|---|
| 400 | `q` is missing or has another length, or a parameter is unknown, repeated or badly formed |
| 401 | No session |
| 403 | A guest |
| 404 `{"error": {"code": "not_found"}}` | The search is off |
| 405 | Not a `GET` |
| 429 `{"error": {"code": "rate_limited"}}`, `Retry-After: 1` | More than 10 at once or 5 per second in a session. Each process of the server counts its own |

The answer is private and is not stored. `GET /auth/session` carries `search: true` when the search is on and the person
is of the team, and nothing otherwise. A page shows its box only then.

## What the box adds by itself

The pages of this person are found in the browser, by the start of a word of their name (`search-model.js`). A page is also
found by the name it had before («Estudio» for Piezas, «Bandeja» for Inicio), and the views of Ayuda by theirs. The result
always shows the name of today, and a page that the person does not have is not found by any name.

Pieces and people are not sources of this read. The box takes them from what the person already reads, once, with the
first search (`search-more.js`). When the menu has Piezas, from `GET /api/sections/studio`: the pieces, and the people who
have one, who lead to their pieces. In a company without Piezas, for whoever has Administración, the people of
`GET /api/work/v1/people`, who lead to their record there. Whoever has neither finds no people. A 403, a 404 or a 409 says
nothing; any other failure is named, like that of a source, in the line under the results. When Piezas has more than its
first answer (`next_cursor`), that line says so. Accents and capitals do not count, here or in the sources of the server.
