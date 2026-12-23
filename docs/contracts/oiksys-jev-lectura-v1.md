# Jev's reading, from the host's producer: `oiksys.jev-lectura.v1`

#634. The producer of readings on the host (the timers `analysis-ai-reading` and `analysis-jev-reading`) **reads** from
the BFF the switches of Jev's reading when each pass starts and **leaves** its state of spending when it ends. Whoever
administers sees them and changes them in Administración → «Lectura de Jev».

**One source for each piece of data:**

| Data | Source |
|---|---|
| Images and frames, yes or no | The BFF (`oiksys.config.v1`, group `jev`), audited |
| Budgets, limits in the code and what was spent | The producer, which publishes them in its state |

Nobody synchronizes one with the other.

## The settings, in `oiksys.config.v1`

| Key | At first | What it does |
|---|---|---|
| `jev.imagenes` | `true` | Jev sees the image of each ad (`images_enabled` of the producer) |
| `jev.fotogramas` | `false` | Jev sees frames of each video (`video_frames_enabled`). It needs `jev.imagenes`: a `PUT` that leaves the frames without the images gives `400 invalid_settings` with `key: "jev.fotogramas"` |

- **At first:** they are the values the host's `config.json` had when this was made. A newly deployed BFF does not
  change what the producer does.
- **When they count:** each change is audited in `settings_audit` and appears in the log like any setting. It counts
  from the **next pass**; the one in progress does not change.

## Service: `/internal/jev/v1/*`

- **Way in:** only the internal listener of the proxy (`:8081`), from the IP of the host (`OIKSYS_JEV_PRODUCTOR_IP`; by
  default `0.0.0.0`, that is, nobody). The proxy lets through only the two verbs below, removes `Cookie` and limits the
  body to 4 KiB.
- **Credential:** in the BFF, an entry of its own in the file of services (`OIKSYS_PERMISOS_SERVICES_FILE`):
  `{"jev-productor": {"token_sha256": "…", "apps": [], "jev": "productor"}}`.
  - With `jev: "productor"`, `apps` may be empty.
  - That scope gives no permissions, directory, client registry or Plane resolver, and no other scope gives this one.

| Path | Answer |
|---|---|
| `GET /internal/jev/v1/ajustes` | `200 {"schema_version": "oiksys.jev-lectura.v1", "version": 7, "ajustes": {"imagenes": true, "fotogramas": false}}`. `version` is that of `oiksys.config.v1` |
| `PUT /internal/jev/v1/estado` | `200 {"schema_version": "oiksys.jev-recibo.v1", "recibido_en": <ms>}`. It replaces the whole previous state (idempotent). It is **not audited** and changes no setting |

Errors, with the body `{"error": {"code": "…"}}`:

| Code | When |
|---|---|
| **404** | Outside the internal listener, or with no file of services |
| **405** | Another verb |
| **401** | No valid Bearer |
| **403** | `scope_forbidden`: the credential does not have `jev: "productor"` |
| **400** | `invalid_request` (with a query) or `invalid_estado`: the document does not comply, is over 4 KiB or is not `application/json`. Nothing is saved |
| **503** | The database does not answer. The producer falls back to the last good answer |

### The state document (`oiksys.jev-estado.v1`)

Only totals: nothing personal, no name of a client or an ad, and no secret. The keys are exact: one key too many is 400.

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

- **`generado_en`:** ISO with a zone. It cannot be more than 5 minutes ahead of the BFF or older than the freshness
  (26 h).
- **`pasada`:**
  - `id`: the slot, with `[A-Za-z0-9:._+-]`, 64 at most;
  - `perfil`: the Jev contract it used (`[a-z0-9._-]`).
- **`ajustes.origen`:** where that pass took the switches from:
  - `bff`;
  - `ultimo_bueno`: the last answer of the BFF, saved by the producer;
  - `config_json`: the file of the host, if there was never an answer.
- **Amounts:** whole nano-USD (10⁻⁹ USD), from 0 to 10¹². It is the unit of the producer's ledger.
  - `limite_nano`: the budget in force, the smaller of the configured one and the limit in the code;
  - `techo_nano`: the limit in the code, or `null` if there is none.
- **Budgets, a closed list:**
  - `mensual`: Jev's general one;
  - `visual_mensual` and `visual_diario`: the visual reading.
- **Experiments, a closed list:** `fotogramas` (its limit is a total, not monthly).
- A new budget or experiment **is added here and in `src/jev.mjs` before** the producer sends it.
- **`resultado.estado`:**
  - `ok`;
  - `aviso`: some reading failed;
  - `budget_exhausted`: some reading of Jev came out with no budget. `agotadas` says how many.

  `agotadas` and `fallidas` cannot be more than `clientes`.

## Panel: `GET /api/admin/jev`

With the session of whoever administers; 403 for the rest.

```json
{ "schema_version": "oiksys.jev-lectura.v1", "frescura_horas": 26, "reciente": true,
  "generado_en": "2026-11-05T14:35:10+01:00", "estado": { "…": "the document above" } }
```

More than 26 h after `generado_en`, or with no state, `reciente` is `false` and `estado` is `null`: the panel says «sin
datos recientes del productor» and the time of the last one, never old figures.

## If the BFF does not answer

The producer saves each good answer of `GET /ajustes` in `~/.local/state/analysis-jev/ajustes-bff.json`.

- **If the BFF does not answer,** it uses that file. If that does not exist either, it uses the switches of the host's
  `config.json`.
- **How it is known:** it says so in `OIKSYS-RESULTADO` and in `ajustes.origen` of the next state.
- **Why there is a file:** if the last good answer were always the `config.json`, switching something off in the panel
  would be undone when the BFF went down.
- **It is not a second source:** it is the last answer of the only one.

## Going back

- **The producer:** return to the previous one, which reads only the `config.json`. First copy the panel's current
  values to the `config.json`, so that the next day's reading stays the same.
- **The BFF:** migration 14 only adds `jev_estado`. The previous binary (minimum schema 13) accepts the database and
  ignores the two settings and the state.
