# Personal deferrals and local to-dos in `oiksys-work.v1`

**Draft, awaiting the owner's decision on local to-dos.** This is the persistent subset of the
[interface proposal](https://github.com/JorgeMP-3/oiksys/pull/22). The other sources keep their own APIs.
The portal owns these seven operations. They use its existing session, client registry, permissions and
PostgreSQL database (migration 34), with no separate service or scheduler.

## Common rules

Every request requires a current **team** session with **Inicio**. A guest, an unclassified person and a
tool probe cannot use it. Every answer is private (`Cache-Control: private, no-store`). A success is a JSON
object with `schema_version: "oiksys-work.v1"` and the fields below. Writes require JSON, the portal
origin and the session's `x-csrf-token`. Send a write once. After a lost answer read again before deciding
what to do. Each write checks the live session, identity, team, role and grants after reading the body.
Reads use one snapshot. Writes share the locks of Administration and lock the row they change.

## Personal deferrals

| Request | Body | Result |
|---|---|---|
| `GET /api/work/v1/later` | | 200 with `items: [{source, id, until}]`, only this person and only future days |
| `POST /api/work/v1/{source}/{id}/later` | `{until}` | 200 with `id` and `revision` |

- A day is a real Gregorian date `YYYY-MM-DD`. `until` is strictly after today, or `null` to bring the item
  back now. The installation can set `installation.timeZone` in `site.json` to an IANA zone. The default is
  `Europe/Madrid`, as in the two examples. The next read at or after local midnight omits the expired mark.
  The source row and its revision never change. Explicit removal is idempotent.
- The key is the person, the source (1–64 ASCII letters, digits, dot, underscore or hyphen, starting with a
  letter or digit), and the source's stable ID (1–512 characters, nonblank, no control characters, encoded as
  one URL segment). A new source needs no registration. It must not reuse IDs or use sensitive data as an ID.
  The server stores only the key and day. An external key is opaque, never a way to ask whether a row exists.
  The page matches marks only to rows the source returns now. For an external row `revision` is `null`.
- `todos` belongs to the portal. It checks that the item still belongs in this person's open queue, on both
  read and write, and returns the item's unchanged revision. An assignment never transfers the mark.

## Local work

Only installations **without Plane** expose these operations. The frame offers `later` for Inicio in either
installation. Without Plane it also names `todos` in `sources`, `can` and the client's `blocks`.

| Request | Body | Result |
|---|---|---|
| `GET /api/work/v1/people` | | 200 with `people: [{id, name, client_ids}]` |
| `GET /api/work/v1/todos` | | 200 with `items`, the person's open work |
| `GET /api/work/v1/todos?client={id}` | | 200 with `items`, the client's work including finished items |
| `POST /api/work/v1/todos` | `{title, due, client_id, assignee_id}` | 201 with `item` |
| `POST /api/work/v1/todos/{id}/assign` | `{revision, person_id}` | 200 with `id` and the new `revision` |
| `POST /api/work/v1/todos/{id}/done` | `{revision, done}` | 200 with `id` and the new `revision`. Send `false` to undo |

The title is plain text, 1–200 characters after trimming, without control characters. The other creation
fields are optional and default to `null`. The due date is a day, including a past day. A row is:

```json
{
  "id": "…", "title": "Entregar la barra", "note": "", "due": "2026-12-25",
  "client": { "id": "cl_…", "name": "…" }, "assignee": { "id": "…", "name": "…" },
  "done": false, "revision": 1, "can": ["done", "assign"]
}
```

- A client and an assignee can each be `null`. Client work is shared among those who can open Inicio and
  currently see that active client in [my-clients](oiksys-bff-my-clients-v1.md). Private work without a
  client stays between its creator and assignee. Administration alone never opens another person's work.
- Recipients are active team members with a sign-in link for this installation and access to Inicio.
  `client_ids` contains only the active clients both people see. Recheck both before saving.
- The assignee sees open work in Inicio. If unassigned or the assignee loses access, the eligible creator
  sees it as unassigned. If neither can see it, open client work goes to the remaining eligible readers
  of that client. For work without a client only a configured owner with access to Inicio may recover it.
  Temporary loss of eligibility does not rewrite an assignment. Disabling an account permanently releases
  its open assignments and bumps their revisions.
- Archiving a client archives its work with it. The original client link, content and completion state
  remain. Restoration brings it back under current permissions. Both transitions invalidate stale forms.
  No client work ever becomes private work. If nobody has permission, it waits for an eligible reader.

## Failures

| Status | Meaning |
|---|---|
| 401 | No live session |
| 403 | `forbidden`, or `recipient_unavailable` for an ineligible recipient |
| 404 | `not_found`, including a hidden client or row, before checking the revision |
| 405 | `method_not_allowed` |
| 409 | `{"error":{"code":"changed","by":"…"},"item":{"title":"…","due":null,"revision":2,"people":[]}}`. The name is optional. The current assignee, if any, is in `people` |
| 422 | `invalid_request` |
| 503 | `unavailable` when a read or transaction failed. `result_unknown` if commit might have succeeded |

Work errors use `error.code`. A failure before dispatch (such as an expired session) uses the portal's
ordinary error body. Tests are in `tests/work-storage.test.mjs`, `tests/work-later.test.mjs` and
`tests/openapi-bff.test.mjs`.
