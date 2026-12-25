# Events the portal sends: its outbox

Each change of a client in the registry is published as an event, and the application Eventos reads them one page at a
time. The event is written in the same transaction as the change: there is no change without its event, nor the other
way round. `OIKSYS_BFF_EVENTOS_SALIDA=1` turns it on; off, which is the default, no event is written and the route is 404.

`GET /internal/eventos/v1/salida/oiksys?desde=<cursor>&limite=<n>`, only through the internal listener (the peer
`proxy`), with `Authorization: Bearer …`, whose SHA-256 is in `OIKSYS_BFF_EVENTOS_SALIDA_SHA256`.

```json
{ "schema_version": "oiksys.eventos.salida.v1", "cursor": "…", "hay_mas": false,
  "horizon": { "blocked_count": 0, "blocked_age_s": 0, "oldest_unread_age_s": 0 },
  "eventos": [{
    "schema_version": "oiksys.eventos.v1", "id": "ev_…", "tipo": "oiksys.cliente.cambiado", "version_tipo": 2,
    "emisor": "oiksys", "origen": "salida",
    "entidad": { "tipo": "cliente", "id": "cl_…", "cliente": "cl_…" }, "secuencia": 3,
    "actor": { "tipo": "persona", "id": "<uuid>", "via": "web" },
    "ocurrido_en": "2026-11-05T13:35:10.000Z", "correlacion": null,
    "datos": { "acciones": ["client_renamed"], "estado": "active", "link_version": 2, "proyecto_plane": "<uuid>" } }] }
```

- `desde` is the `cursor` of the previous page; without it, from the oldest event kept. `limite`, from 1 to 500, 100 by
  default. The cursor is opaque. A page never skips an event: one that is still being written waits for a later page.
- `secuencia` is the `version` of the client. `datos` has no name. A change that no person made has
  `actor: {"tipo": "desconocido", "id": null, "via": "servicio"}`.
- Events are kept for 30 days. A cursor older than what is kept gives 410 `cursor_expired`: whoever reads takes the
  whole registry again ([`oiksys.client-registry.v1`](oiksys-client-registry-v1.md)) and starts without a cursor.

**`horizon` (optional)** says whether events are waiting after the returned cursor because another transaction of the
database is still open. `blocked_count`, how many, where 100 means 100 or more; `blocked_age_s`, the age of the first
one, in seconds; `oldest_unread_age_s`, that of the first one not read yet. They are zero if there are none, and the
ages are approximate.

Errors, `{"error": {"code": "…"}}`: 400 `invalid_request`, 401 `invalid_service`, 404 `not_found`, 405
`invalid_request`, 410 `cursor_expired` and 503 `unavailable`.

## Recovery

The [installer's cold backup](../install.md#back-up-and-restore) preserves the PostgreSQL cluster and its
transaction counter. Resume with the opaque cursor saved at the backup point, subject to the same retention
limit. If the cursor's transaction ID is at or above the restored snapshot's upper bound (`xmax`), the
reader gets 410 `cursor_expired`. Once the counter passes that ID, a stale cursor can silently skip new
events. If the reader advanced after the backup, reconcile it with the restored registry before resuming.

The outbox orders events by transaction ID and then by sequence within a transaction. It waits until the
transaction ID is below the snapshot's oldest open transaction. A sequence alone can advance past a writer
that commits late. A logical dump cannot preserve this transaction history on a new cluster. Since migration
34 the outbox records the cluster identifier even when all events have been pruned. If that record is absent
or belongs to another cluster, the portal refuses startup and an active reader gets 503 `unavailable`.
Discarding the cursor cannot repair this condition.
