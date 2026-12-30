# The search: `oiksys-busqueda.v1`

`GET /api/bff/v1/buscar?q=…` finds clients and tools by name and answers in «Lo que sabemos» by title and text,
among those the person may read now. It is on by default. `OIKSYS_BFF_BUSCADOR=0` and a restart turn it off.

| Parameter | Rule |
|---|---|
| `q` | Required. 2 to 100 characters after trimming. Each space-separated term must occur as a substring, in any order, ignoring case and accents |
| `fuentes` | Optional. Any of `clientes`, `herramientas`, `respuestas`, separated by commas without repeats. All by default |

```json
{"schema_version": "oiksys-busqueda.v1", "permisos": "yV3…",
 "fuentes": [{"fuente": "clientes", "estado": "ok", "resultados": [
   {"tipo": "cliente", "id": "cl_…", "titulo": "Nombre comercial", "url": "/next/clientes/?cliente=cl_…"}]}]}
```

- **`estado`:** `ok`; `parcial` if there were more than the 10 that are given; `error` if the source failed or took more
  than one second. An `error` has no results and does not touch the other sources. Finding nothing is `ok` with an empty
  list: it never says that something exists and cannot be seen.
- **`tipo`** is `cliente`, `herramienta` or `respuesta`, and `url` is where it opens. `estado: "sin_permiso"` remains reserved.
- **`permisos`** is a mark of what this person may do at that moment, and of which active clients. With the same permissions
  it is the same text; whatever else it says is not to be read. It changes only with what is theirs: nothing in it tells that
  somebody else, or a client they do not see, has changed. It is absent if it could not be read within the second.
- The box asks without `fuentes` so it also works against an older server that knows only the first two.
  An absent `respuestas` group then means an older server. An explicit error is always reported.

| Source | What it looks in | Where it leads |
|---|---|---|
| `clientes`, with Plane | Active clients with `anuncios · leer` or `clientes · leer` | `/anuncios/?cliente=<id>` with the first, `/next/clientes/?cliente=<id>` with only the second |
| `clientes`, without Plane | Those of [`bff.my-clients@1`](oiksys-bff-my-clients-v1.md) | `/next/clientes/?cliente=<id>` |
| `herramientas` | The published tools that the person [may use](oiksys-permisos-herramientas-v1.md). None if tools are off | `/m/<nombre>/` |
| `respuestas` | [The texts of active clients](oiksys-context-v1.md) with both `clientes · leer` and `context · leer` on that client | `/next/clientes/?cliente=<client>&texto=<id>&version=<version>` |

There is no index. The answers are read in the same snapshot as the permissions, before applying the limit.
The client page checks again when opened.

An answer appears once per text, in client name and ID order, then creation time and text ID. All terms must occur in
one version's title and body together. The latest version wins. Only if it does not match can the last confirmed version
shown below it match (`anterior: true`). Deleted texts, other versions, questions and drafts never count.

- `id` is the text UUID. `titulo` combines the client name and the matching title. `contexto` is plain text from the
  matching sentence, shortened around a match if long, or the start of the body for a title alone.
- For a body match the URL adds `&desde=<start>&hasta=<end>` with zero-based UTF-16 offsets, end exclusive.
  The page marks that range only in the version it just read. The URL carries no search terms.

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

## What waits for the person

The same box finds what [Inicio](oiksys-work-v1.md) has for this person: their tasks, appointments and pieces to approve, and
the notices of the portal. `search-waiting.js` reads it in the browser from the same sources, so each one is found only by whom
its application gives it to, and it does not find what does not wait for them: a task without a date, an appointment of next month.

- A row is found by all the words, in any order, in what is read of it: its name, its client, its state and its day. Those that
  have every word in the name go first. Ten per application, and it says when there were more. Those of an application open in
  it; those of the portal, in Inicio.
- **A key does not ask an application.** The sources are read with the first search of a page, and again when somebody searches
  after 30 seconds. Until they answer again, what they had said counts.
- **Each source by itself.** What has answered is shown, the line names those still being looked in («Buscando todavía en
  Tareas») and what comes late goes at the end, so nothing moves under a finger. If one fails, the line says where it could
  not look and that there is nothing in the rest, never «Sin resultados».
- **What was read with other permissions is dropped before it is looked through.** `permisos` of the answer to that same text is
  what says so. Without `permisos` nothing that waits is shown, and it says that it could not look there.
- Closing the box empties it. Opening it again asks again.

## The pages

The pages of this person are found in the browser, by the start of a word of their name (`search-model.js`). A page is also
found by the name it had before («Guías» for Ayuda), and the views of Ayuda by theirs, where there is something in them. A guide is offered only
when Ayuda opens it. The result always shows the name of
today, and a page that the person does not have is not found by any name.
