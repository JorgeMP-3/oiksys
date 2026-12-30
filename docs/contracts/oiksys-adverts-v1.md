# Nightly advertising read · `oiksys.adverts.v1`

29 December 2026. One invented Meta account per installation, all its adverts and one active assignment. The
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
  and can first see figures tomorrow. The two adverts have different local IDs. Adverts that
  ended before this assignment, including their pictures, stay with the previous client.
  A paused advert without an end date also stays private until it runs again or Graph
  reports a day under the new assignment. The same rule applies after removal and reassignment.
- A correction moves the entire current assignment, including the picture and days older than the
  refresh window, to the right client. It keeps the original first day. The panel stages a copy
  with new IDs. Only after acknowledgement does the way out switch the assignment atomically.
  If staging fails, it reports the failure and leaves the assignment unchanged. A retry or the next
  round removes obsolete copies. Check older backups before reopening a restored site.
- Removing the assignment immediately withdraws the publication and key. It closes the row without
  figures. Reconnecting to the same last client keeps the previous start date, allowing a fresh
  read of up to 90 days of its own period. For another client the new assignment starts on the day
  it returns, even if they had it earlier. To fix an account number, remove it and connect again.
- Every panel request checks the live person and their active clients with `leer`, then looks up only
  publications for those clients. This includes totals, the client block, detail and both picture routes.
  A foreign ID gets the same 404 as an absent ID, or is omitted from a batch. Unreadable permissions
  or publication state give 503. The external account number never decides which client may see a row.

## The key and the read

Only a live administrator session for `clave:adverts` can use `/api/panel-de-anuncios/_key/`.
Every call checks the administrator's current `leer` clients, including **both** sides of a change.
For an account outside that list, `GET me` only reports restricted access. All changes and reads
of it get 403, even with its ID. There is one exception when the client is archived. An administrator
with `todos` gets `retire` (the assignment ID) and the permitted active destinations. They see no
archived client, account or figures. They may remove it or send `PUT tie` with
`{previous:retire,client,reason:"transfer"}`. The reader checks the archive again and uses the
existing network and account. A correction from this state is forbidden.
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
query itself from the account, dates and a bounded cursor. Both lists follow
[Meta's cursor rules](https://developers.facebook.com/docs/graph-api/results/). Even a short or
empty page may have a next page. A missing cursor for a continuation, repeated cursor, thirteenth
page of one list or date range, duplicate advert or day, mismatched account, interrupted page or
failed picture ends the attempt without publication. Graph [can include the
key in a continuation](https://developers.facebook.com/docs/graph-api/reference/object/likes/).
The reader discards paging links without following them. It checks for case-insensitive key
echoes in plain text, URL and JSON escaping and base64. It looks for 16 consecutive characters
or the entire key if shorter than 32. Shorter fragments and other encodings can escape detection.
It fetches a temporary picture once, without credentials or redirects, from `/pictures/` at the
accepted origin. Only a decoded and rewritten PNG up to 1200 × 1200 and 1 MiB is accepted.

The [rate limit](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/) response
(HTTP 429 or Graph code 4, 17, 80000 or 80004) stops the read immediately with state `limited`.
The next hourly round starts again from the first page with fresh permissions. This includes a
limited manual request. No continuation is kept across attempts.

## All adverts and history

Only the [invented Meta](../../samples/ads/invented-meta/) is supported. It offers the bakery
(100) and the music school (700). A fixture can restrict its reader to one account. It models
[ad status and ad sets](https://developers.facebook.com/docs/marketing-api/reference/adgroup/) and
[creative fields](https://developers.facebook.com/docs/marketing-api/reference/ad-creative/).
The fixture supplies start and end times, a first picture for a carousel and a poster for a video.
The panel displays a still image and the format. A day's figures belong to the whole advert.
The fixture uses 28 days as the correction limit for this rehearsal.

The first complete read after installation, update from 2.0.2 or reconnection covers the last
90 days through yesterday, in ranges of at most 35 days. Each subsequent read refreshes the last
35 and catches up missed days within the last 90. Neither crosses the assignment's first day.
The way out records the last day covered for each listed advert in the publication transaction.
An empty list does not advance any advert. The first appearance of each advert, including after
an incomplete first list or an upgrade from account-only coverage, requests all 90 days available.
When the reader asks for a longer range for one advert, it discards extra rows of the others
outside their own windows. The panel omits the change against the previous
period if it has only part of that period. It groups adverts by assignment and campaign, sums
their daily figures and judges the campaign once.

By default the panel shows only published adverts. A new client has no example cards, pictures
or spend block. Its temporary invented target is €9 per contact. The two lists return the networks
of the permitted adverts and distinguish a missing active client from a missing first read (`waiting: "account"`) or a read with no adverts (`"adverts"`). Only administrators see how to set up the read.
The optional `/data/sample-agency` marker enables the original agency cards at startup. In that
rehearsal a published account replaces the example Meta cards and pictures for that client.
The bakery ships without any example Meta cards.

Data include network, account, client, campaign, group, creative and advert IDs, the picture and
daily spend, leads, views, clicks and sales value. Only a returned row can replace a stored one.
If Graph omits a day, its last figures remain. A day never read has null figures. Only an explicit
zero counts as zero. The current schedule of an ad set does not clip the stored days or reject
rows outside that schedule. The assignment and the requested dates still bound every read.
A foreign currency never enters the euro totals. An advert absent from a
complete list keeps its stored days and picture. The card and detail give the first date it was
missing. A new appearance clears that date. Days older than the refresh window stay untouched
until the 730-day retention limit.

## Publication and update

No person, agent or application credential can use this key to forward a request. The way out sends
the completed read to the private application port 8083 (`POST /read`), outside the gateway.
The application credential authenticates these internal writes, `POST /correct`, `POST /prune` and
`GET /_publications` at the way out.

- With the five-query manifest, `/read` takes `{tie,publication,since,until,data}`. Each element of
  `data` has `advert`, `days`, `image` and, with individual coverage, `since`. Dates are company
  calendar dates. The image is a rewritten
  PNG in base64. All images together are bounded at 8 MiB encoded and the message at 12 MiB.
- The panel validates and stages the complete batch in SQLite. Only after durable acknowledgement
  does the way out atomically publish the new ID and success. A cut before that leaves the previous
  publication readable. The application folds the selected batch into its history in one transaction
  when it receives the confirmed assignments in `/prune`, on first access or before another read or
  correction. It keeps one row per assignment, advert and day. A missing publication gives 503 until
  a successful read reattaches the existing history. Unselected batches are discarded on reconciliation.
- `/correct` stages a copy under fresh assignment and publication IDs. `/prune` receives both
  `ties` (published assignments) and `keep` (their publication IDs for 2.0.2). It removes unclaimed
  assignments and expires old days, including those of former clients.
- Update the portal first. With the three original queries it still delivers one object for advert
  401 and the original 35-day window. Any other first advert fails that read. The new queries are
  appended together and accepted on `update-app`. That command stops the reader before copying
  data even on code-only updates. Its private probe runs without scheduled reads until the original
  or candidate is chosen. Startup imports each 2.0.2 snapshot separately. The ID in `accounts.db`
  selects the agreed one, even if a more recent, unacknowledged copy exists.
