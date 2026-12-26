# Personal deferrals and local to-dos in `oiksys-work.v1`

What the portal itself keeps of [`oiksys-work.v1`](oiksys-work-v1.md), which is what Inicio and Clientes read and write.
The other sources keep their own APIs.
The portal owns these twelve operations. They use its existing session, client registry, permissions and
PostgreSQL database (migrations 37 to 39), with no separate service or scheduler.

## Common rules

Every request requires a current **team** session with **Inicio**. A guest, an unclassified person and a
tool probe cannot use it. Every answer is private (`Cache-Control: private, no-store`). A success is a JSON
object with `schema_version: "oiksys-work.v1"` and the fields below. Writes require JSON, the portal
origin and the session's `x-csrf-token`. Send a write once. After a lost answer read again before deciding
what to do. Each write checks the live session, identity, team, role and grants after reading the body.
Reads use one snapshot. Writes share the locks of Administration and lock the row they change. One that cannot
start in two seconds, because an invitation is waiting for the accounts service, answers 503 `unavailable`
and saves nothing.

**A field that is not in the tables below is refused** with 422, and nothing is saved. Nobody is told that
something was kept when it was not.

## Personal deferrals

| Request | Body | Result |
|---|---|---|
| `GET /api/work/v1/later` | | 200 with `items: [{source, id, until}]`, only this person and only future days |
| `POST /api/work/v1/{source}/{id}/later` | `{until}` | 200 with `id` and `revision` |

- A day is a real Gregorian date `YYYY-MM-DD`. `until` is strictly after today, or `null` to bring the item
  back now. The day is that of the company: `installation.timeZone` in its
  [`site.json`](../../deploy/example/README.md#sitejson), or `Europe/Madrid` without it. The next read at or after local midnight omits the expired mark.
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
installation. Without Plane it also names `todos` in `sources`, `can` and the client's `blocks`, and `done` and `outcome` in `can`.

| Request | Body | Result |
|---|---|---|
| `GET /api/work/v1/people` | | 200 with `people: [{id, name, client_ids}]` |
| `GET /api/work/v1/todos` | | 200 with `items`, the person's open work, and `notices` |
| `GET /api/work/v1/todos?client={id}` | | 200 with `items`, the client's work including finished items |
| `GET /api/work/v1/todos?sent=1` | | 200 with `items` somebody else holds that this person created or sent to the current assignee, including finished work |
| `GET /api/work/v1/done` | | 200 with `items`: what this person finished in the last 14 days and may still see, the latest first, up to 200 |
| `GET /api/work/v1/outcome?source=todos&id={id}` | | 200 with `outcome`: who finished it and when. 404 while it waits, and for what this person may not see |
| `POST /api/work/v1/todos` | `{request_id, title, note, due, client_id, assignee_id}` | 201 with `item`, or 200 if that `request_id` was already saved |
| `POST /api/work/v1/todos/{id}/assign` | `{revision, person_id}` | 200 with `id` and the resulting `revision`. Use `null` to remove the assignee |
| `POST /api/work/v1/todos/{id}/done` | `{revision, done}` | 200 with `id` and the new `revision`. Send `false` to undo. If it already was so, nothing changes, neither who finished it nor when |
| `POST /api/work/v1/todos/{id}/edit` | `revision` and at least one of `title`, `note`, `due`, `client_id`, `assignee_id` | 200 with `id`, the new `revision` and the current `item` while the caller can see it |
| `POST /api/work/v1/todos/{id}/delete` | `{revision}` | 200 with `id` and final `revision`. Removes the row, deferrals and notices |
| `POST /api/work/v1/todo-notices/{id}/seen` | `{seen}` | 200 with `id` and `revision: null`. Send `false` to undo |

The title is plain text, 1–200 characters after trimming, without control characters. The note is plain
text up to 2,000 characters, empty by default. The other fields are optional. A missing client, date or
assignee defaults to `null`. The due date is a day, including a past day. A row is:

```json
{
  "id": "…", "title": "Entregar la barra", "note": "", "due": "2026-12-25",
  "client": { "id": "cl_…", "name": "…" }, "assignee": { "id": "…", "name": "…" },
  "done": false, "revision": 1, "can": ["done", "assign", "edit", "delete"]
}
```

- A client and an assignee can each be `null`. Client work is shared among those who can open Inicio and
  currently see that active client in [my-clients](oiksys-bff-my-clients-v1.md). Private work without a
  client stays between its creator, current assignee and the person who sent it to that assignee. Earlier
  assignments give no access. When the creator takes it back through `assign` or `edit`, only the creator
  can read it. Whoever has just given it back can undo that until somebody else changes it.
  Administration alone never opens another person's work.
- Recipients are active team members with a sign-in link for this installation and access to Inicio.
  An unreadable role template or personal exception rules out the recipient, just as it prevents them
  from reading their directory. `client_ids` contains only the active clients both people see. Recheck both before saving.
  A `name` that is an email address is replaced with the ID.
- The assignee sees open work in Inicio. If unassigned or the assignee loses access, the eligible creator
  sees it as unassigned. If neither can see it, open **client work** goes to the remaining eligible readers of
  that client. Open **private work** goes to its latest sender. If they cannot see it either, it waits for whoever
  has only lost access for a time (another role, Inicio switched off, a guest) and nobody else reads it. A configured
  owner with access to Inicio recovers it only once the accounts of everybody in it have been deactivated.
- Temporary loss of eligibility does not rewrite an assignment. Deactivating an account permanently releases
  its open assignments and bumps their revisions. Its finished work is released if it is reopened meanwhile.
- Archiving a client archives its work with it. The original client link, content and completion state
  remain. Restoration brings it back under current permissions. Both transitions invalidate stale forms.
  An archive never converts client work to private work. If nobody has permission, it waits for an eligible reader.
- **Only the creator can delete a to-do.** `can` includes `delete` only for that person. While their account
  is deactivated, nobody can delete the item. Whoever holds it can mark it done.
- The creator, latest sender and person responsible (including a recovery reader) may edit.
  **Only the creator may add a client to private work or remove the client to make it private again.**
  Adding a client shares the whole item, including its note, with everyone who can read work for that client.
  Other editors get 403 `forbidden` for either change, even if the creator has left.
- The editor and the chosen recipient must see the new client. If the current recipient cannot receive it,
  explicitly choose another or clear the assignment. For moves between clients, the creator must also be
  able to see the destination unless their account has been deactivated. A move that would hide the work from
  the creator gets 403 `forbidden`, even if they are temporarily a guest, lack Inicio or have lost the old client.
  A client change tells the recipient again.
- Omitted fields keep their values. An assignee who has lost access is not in the row, so an edit that sends
  `assignee_id: null` as it came, with the same client, keeps the assignment. `assign` with `null` removes it.
- After checking access, revision and recipient eligibility, `assign` to the stored assignee (including
  `null` when already unassigned) returns 200 without changing the revision, sender or notices.

### A lost response

For each new creation the page makes one UUID `request_id`. Keep it for an explicit retry of that
same submission, across a lost response. A different submission needs a new UUID. Older clients may omit
it, without duplicate protection. The key belongs to the person. Two identical concurrent attempts commit
one item and one notice. A replay returns 200 with the same ID and the current visible item, also when that
recipient could no longer receive it today. A changed payload using that key is 422. Deleting the item leaves a
receipt without its contents, so a replay gives 404 instead of re-creating it. A refused creation leaves no
receipt, and the same key can be sent again. A retry never bypasses current permissions.

### Current hand-off

There is at most one current notice per item and person. Assigning to someone else gives that person an
`assigned` notice. Finishing the work replaces it with a `completed` notice for its creator and another for its
latest sender. Nobody receives a notice from themselves. Undoing completion clears them.
The next read of Inicio includes `notices: [{id, kind, from, at, item, seen, can: ["seen"]}]`, where `from`
is a person or `null`, `at` is when it was given and `item` is read under current permissions. A new notice has a new ID. An old
acknowledgement never marks the replacement. These are current notices in the portal, without push
delivery or a historical feed.

### What was finished

Finishing records who did it and when. Reopening clears both, whoever does it. Work finished before migration 39
keeps no person nor moment: it is in no list of «Ver lo hecho», and its `outcome` has `by` and `at` as `null`.
A read of `done` gives `{source, id, title, client, done_at, revision, can: ["done"]}`, and reopening is `done`
with `{revision, done: false}`. The two reads ask for the same permission as the to-do itself, each time.

## Failures

| Status | Meaning |
|---|---|
| 401 | No live session |
| 403 | `forbidden`, or `recipient_unavailable` for an ineligible recipient |
| 404 | `not_found`, including a hidden client or row, before checking the revision |
| 405 | `method_not_allowed` |
| 409 | `{"error":{"code":"changed","by":"…"},"item":{"title":"…","due":null,"revision":2,"people":[]}}`. The name is optional. The current row also includes its assignee, if any, in `people` |
| 422 | `invalid_request`, also for an unknown field or a malformed address |
| 503 | `unavailable` when a read or transaction failed. `result_unknown` if commit might have succeeded |

Work errors use `error.code`. A failure before dispatch (such as an expired session) uses the portal's
ordinary error body. Tests are in `tests/work-storage.test.mjs`, `tests/work-later.test.mjs` and
`tests/openapi-bff.test.mjs`.
