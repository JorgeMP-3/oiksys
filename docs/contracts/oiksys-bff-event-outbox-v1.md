# BFF event outbox diagnostics

`GET /internal/eventos/v1/salida/oiksys` may add `horizon` to the existing
`oiksys.eventos.salida.v1` response. Consumers must tolerate its absence. It describes
committed rows after the **returned** cursor in the same snapshot as the page:
`blocked_count` counts rows at or beyond the cluster snapshot horizon, capped at
100 (100 means 100 or more);
`blocked_age_s` is the age of the first blocked row in `(txid, seq)` order, or zero;
and `oldest_unread_age_s` is the age of the first unread row in that order, or zero.
Ages are whole seconds from each row's transaction timestamp, clamped to zero. They
are approximate: transaction start order can differ from XID order, so these ages
can differ from the strict minimum `creado_en` by the duration of a transaction.
The signal
uses only BFF data and requires no statistics role.

Eventos includes the blocked age in its source lag. Its existing `leido_en`
column stores the effective lag baseline rather than the literal polling time
when blocked; the baseline persists across restarts. At 60 seconds blocked it
reports `horizon_blocked`; when an unread row is at least 23 days old it reports
`retention_risk` and logs a warning. Both are cleared by a healthy subsequent
page. The health endpoint counts these as source errors. The warning leaves seven
days before the nominal 30-day retention, but cannot guarantee recovery if polling
stops or the warning is not acted on. A 410 still requires recovery from a fresh
snapshot. Other producers may omit the diagnostic.
