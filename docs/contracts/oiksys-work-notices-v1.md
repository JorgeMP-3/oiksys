# Work mail · oiksys.work-notices.v1

An installed portal with its own sign-in and `OIKSYS_BFF_IAM_NOTICES=1` checks every 30 seconds.
The work itself gives the arrival time. Restarting changes neither that time nor what was already
opened or sent. There is no copy of an address, question or permission in the queue.

## What waits

- A [question](oiksys-requests-v1.md) for the area that can take it further, a message back to
  the asker, or a draft answer waiting for somebody else to approve it. A new message or draft is
  a new turn. Unsent questions and messages, one's own drafts and finished answers do not count.
- A new version of a piece in Campañas that this person may approve. They must still have read
  and approval access to that active client. The uploader, read-only viewers and requests for changes
  do not count. A successful visit to the detail or the full picture counts, a thumbnail does not.
- A successful detail read by a person marks only the turn it returned, only for that person.
  Listing it or reading it through the connector marks nothing.
- When the first unopened turn has waited ten minutes, all current turns for that person go together.
  The portal checks membership, role, the active client, current permissions, the linked active
  account, its [verified address](oiksys-directorio-v1.md) and the preference again on each attempt.
  Nothing predating verification or re-enabling is sent.

## Campañas 1.3 and later

The portal alone asks `GET http://gateway-campaigns:8080/internal/work-notices`. The usual signed
header has its own type `oiksys.work-notices.v1+jwt`, the installed portal issuer, audience
`campaigns`, `iat = nbf`, a 15 second lifetime and a boolean `history`. It carries no person or session
and grants no other read or action. A person's assertion fails here, including an agent's.
Campañas returns only pending latest versions, newest first, from the last hour or, for the destination
of a link (`history`), the last week. The array contains at most 2,000 objects of the following shape.

```json
{ "id": "00000000-0000-4000-8000-000000000001", "client": "cl_00000000000000000000000001", "n": 2,
  "made_by": "00000000-0000-4000-8000-000000000002", "made_at": 1780000000000, "opened": [] }
```

`made_at` is in milliseconds. `opened` holds the identifiers of people who opened that version in Campañas.
Reading its picture does not count: Inicio draws it by itself.
A piece that was withdrawn is not returned from that moment, and no mail goes out about it. Inicio says it that day to whoever was going to approve it ([one line](oiksys-work-v1.md#what-was-withdrawn-today)).
Campañas removes those marks with the picture and on hourly cleanup once a version is a week old.
The portal takes no destination from the application. It derives the local path from the UUID, after
checking access. A missing application or a failed read leaves question notices working.

## Mi perfil

`capabilities.work_notices: true` in the session offers `GET /api/bff/v1/work-notices` and
`PUT` to the same address. Both answer `{"enabled":true}` or `{"enabled":false}`. The former is
the default. The PUT takes exactly that object, with the usual Origin and CSRF checks. Team members
with their own login only. No person identifier, query, address or message is accepted.

In a company with [Telegram](oiksys-telegram-v1.md#4-where-a-person-wants-their-notices) there is also `way`, `mail` or
`telegram`. Only the last step below changes for whoever chose it. What waits, the ten minutes, the marks and the attempts are the same,
and if the last attempt surely did not leave, it goes by mail.

## Delivery

The [accounts gateway](oiksys-invitaciones-v1.md#the-accounts-gateway) alone has access to SMTP.
`POST /notice` takes exactly the linked subject UUID and the verified email. It checks the account and
address again and supplies both the fixed Spanish subject and the HTTPS link to `/pendiente/`.
No redirect is followed. The link carries no identifier or credential. After sign-in it opens one of
that person's still actionable items from the last week in Inicio (question) or Campañas (poster).
With none it opens Inicio. A forwarded link does
the same for whoever opened it.

The portal commits a mark per person, item and turn before calling the gateway. No network call
holds a portal transaction. Only `{"retry":true}` (busy, a connection failure before sending, or a
temporary SMTP refusal) allows another attempt, after 2, 5 and 15 minutes. After an hour the work
expires for mail, even across a day offline. A lost reply, an interruption after marking or an
ambiguous SMTP result can cost one notice. It cannot cause a second one. The gateway has 90 seconds
for this call and handles account commands separately.

Checked by `tests/work-notices.test.mjs`, `tests/telegram-notices.test.mjs`, `tests/poster-notices.test.mjs`, the Campañas tests and `python3 deploy/server/test/work_mail_test.py`.
