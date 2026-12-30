# nexo-sections-v2

From 30 December 2026 the portal and connector use [the v1 request, schemas and errors](nexo-sections-v1.md) for all remaining sections, at the same URLs. Roll out the new portal first. The old connector can serve it.

| Retired portal read | Retired connector read | Use instead |
|---|---|---|
| /api/sections/today | /nexo/hoy | /api/sections/plan and /nexo/plan, with the permitted areas |
| /api/sections/planner | /nexo/planificador | Use the project tracker for monthly work. The separate daily plan stays. |
| /api/sections/results | /nexo/resultados | Read figures from the advertising or sales application. |
| /api/sections/studio | None | Use the project tracker. The private /nexo/estudio read still serves [my-pieces](../../../docs/contracts/oiksys-bff-my-pieces-v1.md). |

The old format write also ends under [nexo-oauth-v2](nexo-oauth-v2.md).

An authenticated request for a retired read gets HTTP 410 with error code `section_retired`. For today the portal also names the replacement in `error.replacement`. These calls never reach Plane. A retired tool such as `mi_dia` stays outside discovery and reports its retirement when a connected agent uses an old list. The daily plan still includes the `hoy` area.
