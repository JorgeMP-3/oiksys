# The automatic reading of ads: `oiksys.jev-lectura.v1`

«Jev» reads the ads of each client with a model and leaves its notes. The program that does it, **the producer**, runs
apart, in passes. This contract is what it exchanges with the portal's server: it **reads** two switches when a pass
starts and **leaves** what it spent when the pass ends. Whoever administers sees both in Administración → «Ajustes» →
«Análisis de anuncios». It exists only in an installation with Plane.

| Data | Who owns it |
|---|---|
| Images and frames, yes or no | The portal: `jev.imagenes` and `jev.fotogramas` of [`oiksys.config.v1`](oiksys-config-v1.md) |
| Budgets, limits and what was spent | The producer. The portal only shows them and cannot change them |

A change of a switch counts from the next pass.

## For the producer: `/internal/jev/v1/*`

Only through the internal listener (the peer `proxy`), with the credential of a service whose entry in
`OIKSYS_PERMISOS_SERVICES_FILE` has `"jev": "productor"`: `{"token_sha256": "…", "apps": [], "jev": "productor"}`. That
scope opens nothing else, and no other scope opens this.

| Route | Answer |
|---|---|
| `GET /internal/jev/v1/ajustes` | 200 `{"schema_version": "oiksys.jev-lectura.v1", "version": 7, "ajustes": {"imagenes": true, "fotogramas": false}}`. `version` is that of `oiksys.config.v1` |
| `PUT /internal/jev/v1/estado` | 200 `{"schema_version": "oiksys.jev-recibo.v1", "recibido_en": <ms>}`. It replaces the whole previous state, is not in the log of the panel and changes no setting |

Errors, `{"error": {"code": "…"}}`:

| Answer | When |
|---|---|
| 400 `invalid_request` | It carries parameters |
| 400 `invalid_estado` | The document does not comply, is over 4 KiB or is not `application/json`. Nothing is saved |
| 401 `invalid_service` | No valid credential |
| 403 `scope_forbidden` | The service does not have `jev: "productor"` |
| 404 `not_found` | Not the internal listener, no file of services, or another route |
| 405 `method_not_allowed` | Another method |
| 503 `unavailable` | The database does not answer. The producer goes on with the last good answer it had |

### The state: `oiksys.jev-estado.v1`

Only totals: no person, client or ad, and no secret. One key too many is a 400.

```json
{
  "schema_version": "oiksys.jev-estado.v1",
  "generado_en": "2026-11-05T14:35:10+01:00",
  "pasada": { "id": "2026-11-05T14:30:00+01:00", "perfil": "analysis-jev.v2-images.v1" },
  "ajustes": { "origen": "bff", "imagenes": true, "fotogramas": false },
  "presupuestos": [
    { "id": "mensual", "gastado_nano": 1234000000, "limite_nano": 38000000000, "techo_nano": null },
    { "id": "visual_mensual", "gastado_nano": 400000000, "limite_nano": 15000000000, "techo_nano": 15000000000 },
    { "id": "visual_diario", "gastado_nano": 20000000, "limite_nano": 500000000, "techo_nano": 500000000 }
  ],
  "experimentos": [
    { "id": "fotogramas", "gastado_nano": 1000000000, "techo_nano": 1000000000 }
  ],
  "resultado": { "estado": "budget_exhausted", "clientes": 8, "agotadas": 2, "fallidas": 0 }
}
```

- **`generado_en`:** ISO with a zone. At most 5 minutes ahead of the server and 26 h old.
- **`pasada`:** `id`, up to 64 of `[A-Za-z0-9:._+-]`; `perfil`, the version of the reading, up to 64 of `[a-z0-9._-]`.
- **`ajustes`:** the switches that pass used. `origen` says where it took them from: `bff`, this server; `ultimo_bueno`,
  the last good answer of this server; `config_json`, the producer's own file, if it never had an answer.
- **Amounts:** whole nano-USD (10⁻⁹ USD), from 0 to 10¹². `limite_nano` is the budget in force; `techo_nano`, the
  highest it may be set to, or `null` if there is none.
- **`presupuestos`:** at most one of each: `mensual`, `visual_mensual` and `visual_diario`.
- **`experimentos`:** at most `fotogramas`, whose limit is a total, not monthly.
- **`resultado.estado`:** `ok`; `aviso`, some reading failed; `budget_exhausted`, some reading had no budget left.
  `clientes` is 1,000 at most, and neither `agotadas` nor `fallidas` can be more than `clientes`.

A new budget or experiment is added here and in `src/jev.mjs` before the producer sends it.

## For the panel: `GET /api/admin/jev`

With the session of whoever administers; 403 for the rest.

```json
{ "schema_version": "oiksys.jev-lectura.v1", "frescura_horas": 26, "reciente": true,
  "generado_en": "2026-11-05T14:35:10+01:00", "estado": { "…": "the document above" } }
```

Without a state, or with one more than 26 h old, `reciente` is `false` and `estado` is `null`: the panel says «sin datos
recientes del productor» and when the last one was, never old figures.
