# `nexo-sections-v1`: what the portal reads through the connector

The portal reads its sections from Plane with the credential of [`nexo-oauth-v1`](nexo-oauth-v1.md). The connector
checks the request, passes it to Plane as that person and returns the answer untouched. **Plane decides who sees what
and calculates every figure**; the connector adds, removes and translates nothing.

## Transition to [v2](nexo-sections-v2.md)

The only caller was the portal on the internal network. It no longer requests the separate today feed. The previous version and this record keep the original interface for installations going back. See v2 for the retired addresses and how a stale request is answered.

## Request

- Internal origin only, `http://plane-mcp:8000`. `GET`, no final slash (an extra one is a 404, never a redirect).
- `Authorization: Bearer` with scope `nexo`. No cookies and no token in the address.
- `workspace=<slug>` is required. A repeated or unknown parameter, or one that suggests another identity (`user_id`,
  `view_as`, roles), is 400. A filter never widens permissions.
- UUIDs are Plane's. Links are relative to Plane and the portal opens them at the installation's `plane` address.
- Answers are `Cache-Control: no-store`.

| Section | Schema | Parameters besides `workspace` |
|---|---|---|
| `/nexo/me` | `nexo-me.v1` | none |
| `/nexo/hoy` | `nexo-hoy.v1` | none |
| `/nexo/notificaciones` | `nexo-notificaciones.v1` | none |
| `/nexo/avisos` | `nexo-avisos.v1` | none |
| `/nexo/plan` | `nexo-plan.v1` | `areas` |
| `/nexo/hoy-jev` | `nexo-hoy-jev.v1` | `project_id` |
| `/nexo/recepcion` | `nexo-recepcion.v1` | `project_id` or `project_ids`, `cursor_items` |
| `/nexo/resultados` | `nexo-resultados.v1` | `project_id`, `from`, `to`, `compare_from`, `compare_to`, `granularity` |
| `/nexo/estudio` | `nexo-estudio.v2` | department filters, `kind`, `cursor_pending`, `cursor_to_review`, `cursor_performance` |
| `/nexo/estudio-aporta-ia` | `nexo-estudio-aporta-ia.v1` | department filters, `kind` |
| `/nexo/estudio-orientacion` | `nexo-estudio-orientacion.v1` | department filters, `kind` |
| `/nexo/paid` | `nexo-paid.v1` | department filters, `cursor_ready_to_publish`, `cursor_stats`, `cursor_alerts`, `cursor_offer_alerts` |
| `/nexo/planificador` | `nexo-planificador.v1` | `month`, `type`, `project_id` or `project_ids`, `cursor_current`, `cursor_previous` |

An answer with another `schema_version`, another workspace or, in `/nexo/me`, another person is discarded: 503.

**Department filters:** `project_ids` (comma-separated UUIDs, no repeats; without it, every project the person can see)
or `project_id`; `assignee_ids` or `mine=1`, which means the person themselves; `from` and `to`, both ISO dates,
inclusive, 180 days at most and the last 30 by default. `kind` is `all`, `design` or `video`.

**Pages:** 50 elements for each list. `next_cursor` is an object with one key for each list, an opaque string or
`null`; send it back in `cursor_<list>` with the same filters. A cursor belongs to a person, a section and its filters.

**Size:** below 65536 bytes. What does not fit is 409 `read_limit`: nothing is cut.

## Errors

`{"error": {"code": "..."}}`, never the text of an exception, a token or a provider's answer.

| HTTP | `code` | Meaning |
|---|---|---|
| 400 | `invalid_workspace`, `invalid_request`, `invalid_cursor` | Wrong parameters or cursor |
| 401 | `invalid_token` | Expired or revoked, or for another resource. If Plane says so, the connection is cut |
| 403 | `forbidden` | A valid person whose role does not reach the section. The session goes on |
| 404 | `not_found` | Someone else's workspace or project, or an unknown route |
| 405 | `method_not_allowed` | There are no writes here |
| 409 | `read_conflict`, `read_limit` | The data changed while reading, or it does not fit |
| 429 | `rate_limited` | `PLANE_MCP_LIMITE_NEXO_MIN` reads a minute for each person |
| 503 | `section_unavailable` | The section is missing, off or failed. Never shown as «nothing to do» |

`null` is «not known», never zero. A part that cannot be read is `{"state": "unavailable", "reason": "..."}` in its
place and the rest of the answer stays.

## Sections

`…` stands for the usual fields: `work_item` is `{id, key, name, href}` and `project` is `{id, identifier, name}`.

### `me`

```json
{"schema_version": "nexo-me.v1",
 "user": {"id": "11111111-1111-4111-8111-111111111111", "display_name": "Ana Ejemplo", "is_superuser": false},
 "workspace": {"slug": "ejemplo", "role": 15},
 "projects": [{"id": "22222222-2222-4222-8222-222222222222", "name": "Cliente", "identifier": "ABC", "role": 15}]}
```

Plane's roles: 5 guest, 10 viewer, 15 member, 20 administrator. A project's role is `null` if it is public and the
person does not belong to it. `is_superuser` is only information and gives nobody access to the portal.

### `hoy`

`{"schema_version": "nexo-hoy.v1", "workspace_slug": "ejemplo", "today": {"total": 0, "items": []}}`. The person's own
unfinished pieces that have a date, the first 20 by date. Each item: `id`, `name`, `client: {id, name}`, `href`,
`date`, `start_date`, `target_date`. If `total` is above 20 there are more.

### `notificaciones`

The 10 latest of the person's inbox in Plane, only about pieces they can see today:
`unread: {total, mentions}` (`total` without mentions), `href` and `items[]` with `id`, `kind`, `verb`, `value`,
`actor`, `work_item`, `project`, `created_at` and `read`. `value` is only a state or a priority, never the text of a
comment.

### `avisos`

One count for each notice of the home page: `inbox`, `to_review`, `ready_to_publish`, `alerts`, `offer_alerts`, and the
`period`. Each is `{count, more}` over the first page of its section, so `more: true` means «at least».

### `plan`

From zero to seven things to do today. `areas` is a comma-separated subset of `hoy,jev,ofertas,recepcion`: it only
narrows. The answer has `day`, `timezone`, `areas`, `state` (`available`, `partial`, `unavailable`), `sources` with the
state of each area, `more` and `items[]`: `id`, `rank`, `kind`, `priority`, `urgent`, `scope` (`personal` or `shared`),
`title`, `reason`, `date`, `href` and `source`. With `partial` or `unavailable`, an empty list is not «all done».

### `hoy-jev`

What Jev marks for review in the projects the person can see. Up to 50 `items[]`, without a cursor: `id`, `kind`
(`ad_review`, `proposal_approval`, `crm_gap_alert`, `ingestion_health`, `correction_brief`), `scope: "shared"`,
`project`, `priority`, `date`, `href`, `source` and `reason`. `availability` has the state of each kind: read it before
taking an empty list as no work.

### `recepcion`

Messages waiting to be classified: `total`, `filters` and `items[]` with `id`, `channel` (`email`, `whatsapp`),
`received_at`, `last_message_at`, `title`, `summary`, `sender`, `forwarded`, `project`, `unassigned` and `href`.
Personal data arrives masked: the sender is the domain of the email, or the profile and three digits. The cursor lasts
an hour. They are assigned in Plane, not here.

### `resultados`

One project, two periods. `report` is `analysis.crm.report.v1` as Plane gives it, or `null`, with
`available_dimensions` and `unavailable: [{dimension, reason}]`. `granularity=day|week` adds series. `crm_gap_alert`
only exists if it is on in Plane. Leads and opportunities are never added together.

### `estudio`, `estudio-aporta-ia` and `estudio-orientacion`

`estudio` has `generated_at`, `filters`, `next_cursor` and three lists:

- `pending`: open design or video work: `work_item`, `project`, `kind`, `phase`, `assignees`, `due_date`, `updated_at`.
- `to_review`: what waits for a review: `work_item`, `what` (`proposal`, `final_package`, `format`), `since`,
  `reviewers`, `href`.
- `performance`: pieces with linked ads: `work_item`, `creative`, `period`, `metrics`, `verdict` and `href`.

`estudio-aporta-ia` is `{schema_version, workspace_slug, aporta_ia}`: how pieces went with and without creative memory.
`estudio-orientacion` passes through `orientacion_creativa` from Plane. The portal requires
`orientacion_creativa.schema_version` to equal `grapheus.orientation-metrics.v1`.
Both sections are slow, so the portal requests each one separately when opened. Neither has cursors.

### `paid`

`platforms`, `generated_at`, `next_cursor` and four lists:

- `ready_to_publish`: approved and delivered, without a linked ad: `work_item`, `approved_at`, `formats`, `delivery`,
  `linked_ads`. Nothing is published from here.
- `stats`: `project`, `period`, `spend`, `leads`, `cpl`, `source`.
- `alerts`: `project`, `ad`, `verdict`, `value`, `since`, `href`. If it is off in Plane, an `unavailable` object.
- `offer_alerts`: active ads whose offer has expired or has no date: `work_item`, `project`, `state`, `valid_until`,
  `active_ads`, `ads` (10 at most).

### `planificador`

The month's pieces and those of the previous one, as Plane gives them: `nexo-planificador.v1`.

## Between the connector and Plane

`POST /auth/mcp/nexo/section/` with the connector's service principal and
`{"token_id", "token", "section", "workspace", "params"}`. Plane checks the credential on every call.
