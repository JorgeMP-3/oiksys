# Nightly advertising read · `oiksys.adverts.v1`

29 December 2026. One invented Meta account, one advert and one active assignment. The
[manifest](../../deploy/adverts/oiksys-modulo.json) declares the complete queries. The
[way out](oiksys-way-out-v1.md) initiates every read. The panel only receives the result.

## Whose account and whose days

An administrator with panel access assigns the pair (network, account number) to a registry client.
Each assignment has its own ID. Only one can be current for that pair. The client need not be unique.
The way out keeps the assignments, dates, successful publication IDs and read status in `accounts.db`.
Backups include that database and the panel's SQLite data. Removal saves the assignments in
`retired/*-keys/ties.json` alongside the retained data, even if the command is interrupted.

- A transfer keeps only days already read for the old client. If the last read was before today,
  use «Leer ahora» first. Missed days cannot be filled after transfer. The new client starts today
  and can first see figures tomorrow. The two adverts have different local IDs.
- A correction moves the entire current assignment, including the picture and days older than the
  refresh window, to the right client. It keeps the original first day. The panel stages a copy
  with new IDs. Only after acknowledgement does the way out switch the assignment atomically.
  If staging fails, it reports the failure and leaves the assignment unchanged. A retry or the next
  round removes obsolete snapshots. Check older backups before reopening a restored site.
- Removing the assignment immediately withdraws the publication and key. It closes the row without
  figures. Reconnecting to the same last client keeps the previous start date, allowing a fresh
  read of up to 35 days of its own period. For another client the new assignment starts on the day
  it returns, even if they had it earlier. To fix an account number, remove it and connect again.
- Every panel request checks the live person and their active clients with `leer`, then looks up only
  publications for those clients. This includes totals, the client block, detail and both picture routes.
  A foreign ID gets the same 404 as an absent ID, or is omitted from a batch. Unreadable permissions
  or publication state give 503. The external account number never decides which client may see a row.

## The key and the read

Only a live administrator session for `clave:adverts` can use `/api/panel-de-anuncios/_key/`.
Every call checks the administrator's current `leer` clients, including **both** sides of a change.
For an account outside that list, `GET me` only reports restricted access. All changes and reads
of it get 403, even with its ID. An administrator with `todos` may remove an archived client's
assignment using a returned retirement ID. They see no client, account or figures for it.
`GET me` gives the assignment, key expiry, outstanding deletions, last success, last automatic run and
last manual run. `PUT tie` takes `{network,account,client,previous}` with the previous assignment ID
or null. A change requires `reason` of `transfer` or `correction`. `DELETE tie` takes `{previous}` and
disconnects. A stale ID or concurrent change gives 409. `PUT me` takes `{key}`, `DELETE me` disconnects
and `POST read` takes no input. The [page](../../deploy/server/way-out/page.js) shows the outcome.

The installer accepts one invented origin under `.test`. A company key opens only the assigned
account there. At connection and before each read the account GET must return both the exact
`act_<number>` and the matching `account_id`, in EUR. This establishes access to that account, without
identifying a personal owner. The encrypted company file is bound to the application, address, network
and account and lasts a year at most. Replacement, disconnection and removal leave a reminder to
revoke outside. Restore brings back no keys. Opening the agents' door leaves this key in place and
gives agents no authority over it.

At the first hourly round from 02:00 in the company zone after assignment, then daily, and at
«Leer ahora», the way out asks for [active IDs](oiksys-permisos-v1.md) afresh. With no tie or an absent
or archived client it reads nothing. If the list fails it reads no accounts and reports a failed night.
A failed Graph read, portal outage, interrupted transfer or restart is retried on the next round
that day. A 401 or Graph error 190 on an authenticated GET is a rejected key. The administrator
sees a request to replace it and run «Leer ahora». No hourly retry in that case. A manual read
does not replace the last night's status.

Only the declared GETs go out. The key travels in `Authorization: Bearer`. The reader constructs the
query itself from the account, dates and a bounded cursor (12 pages at most). Graph [can include the
key in a continuation](https://developers.facebook.com/docs/graph-api/reference/object/likes/).
The reader discards paging links without following them. It checks for case-insensitive key
echoes in plain text, URL and JSON escaping and base64. It looks for 16 consecutive characters
or the entire key if shorter than 32. Shorter fragments and other encodings can escape detection.
It fetches a temporary picture once, without credentials or redirects, from `/pictures/` at the
accepted origin. Only a decoded and rewritten PNG up to 1200 × 1200 and 1 MiB is accepted.

No person, agent or application credential can use this key to forward a request. The way out sends
the completed read to the private application port 8083 (`POST /read`), outside the gateway.
The application writes a fresh snapshot. Only after acknowledgement does the way out atomically
publish its ID and success. A failure or cut leaves the old publication readable. A missing snapshot
blocks the affected panel until a new read publishes a fresh window without that history. The application
credential authenticates these internal writes, `POST /correct`, `POST /prune` and `GET /_publications` at the way out.

Data include network, account, client, campaign, group, creative and advert IDs, the picture and
daily spend, leads, views, clicks and sales value. Each run refreshes up to 35 days through yesterday,
retaining up to 730 days. An omitted day and a day without views that Graph omits cannot be told
apart. Both have null figures. Only an explicit zero counts as zero. A foreign currency never enters
the euro totals. The [invented Meta](../../samples/ads/invented-meta/) is the only supported source.
