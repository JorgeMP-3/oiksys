# Problems people tell: `oiksys-problems.v1`

> **State: proposed.** The page «Problemas» of Ayuda is finished against it, and the three example companies answer it in
> memory ([`deploy/problems-demo.mjs`](../../deploy/problems-demo.mjs)). No server keeps it yet.
> [What the server has to pass](#how-to-know-that-a-server-is-right) is written and runs against the examples today.

Somebody of the team tells what does not work, or asks for a tool, from their phone. It reaches whoever administers OikSys,
who answers and says when it is solved, and the person who told it sees the answer. It works in a company that has just been
installed, with no application, no Plane and no mail.

**Nothing of it leaves the installation.** The portal keeps it in its own database and tells people in Inicio. No mail, no
push notification and no outside service.

## Who may do what

| | Tells | Reads | Answers | Solves, opens again | Deletes |
|---|---|---|---|---|---|
| **Whoever told it** | Yes | Their own, whole | Their own | Their own | Their own, while nobody else has written in it |
| **Whoever administers** (`can_manage_roles`) | Yes | All | All | All | All |
| Anybody else of the team | Yes, theirs | No: 404, as one that does not exist | No | No | No |
| A guest, and an account whose kind is not known | 403 in every address of this contract | | | | |

- **It needs no section, role or permission of an application.** Somebody without a role, or whose permissions are wrong, is
  who most needs to tell it. Team is `is_guest === false`, and anything else is a no.
- **It reaches everybody who administers at the moment of reading.** Nobody is written down as its recipient, so there is
  nothing to correct when somebody starts or stops administering. The first who answers takes it out of the Inicio of the others.
- **With nobody who administers it is kept all the same,** and whoever administers next finds it.
- Permissions are read again on each request, and inside the transaction of each write (`currentPerson` and `currentActor`,
  `src/access.mjs`). An administrator who stops being one keeps only what they told.
- Telling one gives nobody a permission, and neither does answering it.

## The requests

Every answer is `Cache-Control: private, no-store` and, if it is JSON, has `schema_version: "oiksys-problems.v1"`. Writes are
JSON, with the portal's `Origin` and the session's `x-csrf-token`. The body has at most 1,500,000 bytes.

| Request | Body | Answer |
|---|---|---|
| `GET /api/problems/v1` | | 200 `{ items, next, counts }`: the ones this person may read |
| `GET /api/problems/v1?cursor=<next>` | | The page after it |
| `GET /api/problems/v1/home` | | 200 `{ items, more }`: [what goes to their Inicio](#in-inicio) |
| `GET /api/problems/v1/{id}` | | 200 `{ item }`, with its `messages` |
| `GET /api/problems/v1/{id}/pictures/{message}.png` | | 200, the picture of that message |
| `POST /api/problems/v1` | `{ request_id, kind, title, text, page, device, picture }` | 201 `{ item }`, or 200 if that `request_id` was already kept |
| `POST /api/problems/v1/{id}/messages` | `{ request_id, revision, text, picture, state }` | 201 `{ item }`, or 200 if that `request_id` was already kept |
| `POST /api/problems/v1/{id}/seen` | `{ last }` | 200 `{ id }` |
| `POST /api/problems/v1/{id}/delete` | `{ revision }` | 200 `{ id }` |

An unknown field, another query or another type is 422 `invalid_request`, and nothing is kept: nobody is told that something
was sent when it was not.

### One problem

```json
{
  "id": "5b0c7c1e-…", "kind": "problem", "title": "La lista de cortes no me deja poner 82,25 cm",
  "state": "open", "waits_for": "admin", "unread": 0, "revision": 1,
  "author": { "id": "…", "name": "Mateo Encina", "active": true },
  "created_at": "2026-12-26T08:12:00.000Z", "updated_at": "2026-12-26T08:12:00.000Z",
  "last": { "by": { "id": "…", "name": "Mateo Encina" }, "text": "Con un decimal, sí.", "did": null },
  "can": ["reply", "solve", "delete"],

  "page": "Lista de cortes", "device": "Safari 26 en iPhone, 390 × 844",
  "messages": [{ "id": "…", "at": "…", "by": { "id": "…", "name": "Mateo Encina" }, "text": "Con un decimal, sí.",
    "did": null, "picture": { "src": "/api/problems/v1/5b0c7c1e-…/pictures/….png", "width": 591, "height": 1280 } }]
}
```

`page`, `device` and `messages` are only in the answer of one problem and in those of the writes. The list does not carry them.

- **`kind`**: `problem`, or `tool` when somebody asks for a tool. Both work the same way.
- **`title`**: 1 to 200 characters in one line, after taking the spaces off its ends. **`text`**: up to 5,000, plain, with line
  breaks and no other control character. It is shown as text, never as HTML or Markdown. A message without text and without
  picture is only for a change of `state`. The first message is what was told, and its text may be empty.
- **`state`**: `open` or `solved`. In a write it is optional: `solved` solves it and `open` opens it again, in the same
  write as the answer. Asking for the state it already has is 422.
- **`waits_for`**: `admin` while it is open and the last to write was whoever told it; `author` while it is open and it was
  somebody else; `null` when it is solved. So a message in a solved one waits for nobody: the page there only offers to open it
  again, with or without words.
- **`unread`**: for whoever told it, how many messages of others they have not seen. For the rest, 0.
- **`did`**: what a message did besides saying something: `solved`, `open` or `null`.
- **`name`** is the one they have today, and the one they had when they wrote if they have none today. `null` if neither is
  known or it is an email address. **`active`** is `false` when their account is closed.
- **`can`**: what the server would accept from this person now: `reply`, `solve` (it is open), `reopen` (it is solved) and
  `delete`. It is checked again on each write.
- **`revision`** goes up by one with each message, not with `seen`.

**The list** has first the open ones and then the solved ones, each with the last to change first, in pages of 50. `next` is
`null` or an opaque text. `counts: { open, solved }` counts everything this person may read, whatever the page. Between two
pages one may move: the page of the browser keeps it once.

### What is sent besides what is written

`page` (the name of the page they came from, up to 60 characters) and `device` (the browser and the size of its window, up to 120), or
`null` each. The person reads both in the form **as they will be sent**, and takes them off with one press. The page never
sends the address, what was open in it, what was being searched, the cookies or an error of the console. The server adds
nothing of its own: neither the address of the network nor the `User-Agent` are kept.

### Sent twice, without network, or too big

- **`request_id` is a UUID that the page makes with the form** and keeps with what was written until the server says yes, also
  after a reload. It belongs to the person. Two sends of the same one keep one problem and give one notice, also at the same time.
- **The same `request_id` with another content is 409 `already_sent`**, with the `item` that was kept: the first one had
  arrived. The page opens it and leaves what was written after as an answer to be sent. Nothing is lost or repeated.
- **The receipt is looked at before the `revision`,** which is not part of the content: the retry of an answer that did arrive is 200, and not
  `changed`. It keeps a print of the content (SHA-256) and not the content.
- If what it made was deleted, the same `request_id` is 404: a late retry does not bring it back. So the receipt stays when the problem goes.
  What is refused leaves no receipt.
- **Without network the page sends nothing by itself later.** It says that it does not know whether it arrived, everything stays
  in the form, and the person presses again.
- **A picture is drawn again by the browser before it is sent,** as a PNG of at most 1,600 pixels on its longest side and
  1,000,000 bytes, smaller if it does not fit. A photograph leaves its place and its date behind. One that the browser cannot
  open is said at once, before sending. What is sent is what the person has seen.
- **The server does not trust that.** It admits only that PNG, 8 bits and not interlaced, with the same limits, bounds what it
  inflates, decodes it and writes a new one from its pixels: the check of the logo ([`src/company-logo.mjs`](https://github.com/JorgeMP-3/oiksys/pull/79)),
  with these sizes. Anything else is 422 `picture_invalid`, and what was written with it is not kept without it.
- A person sends at most **20 problems and messages in an hour**. The next one is 429 `too_many`, with `Retry-After`. The receipts
  count them, so deleting makes no room, and a retry of what was kept is always answered.

### Two at the same time

A message and a deletion carry the `revision` that the person has read. If another one wrote since, it is 409 `changed`, with
the name of the last one in `by` and the `item` as it is now, and nothing is kept. The page shows what the other one said above
what this person was writing, and sending again goes with the new `revision`. So two who administer never answer the same thing
without knowing.

## In Inicio

`GET /api/problems/v1/home` gives what this person has to know, the last first, 100 at most. `more` is how many are left out.

```json
{ "id": "5b0c7c1e-…", "kind": "problem", "title": "…", "what": "told", "from": { "id": "…", "name": "Mateo Encina" },
  "text": "Con un decimal, sí.", "at": "…", "last": "<id of the message>" }
```

| `what` | Whose Inicio | When it is there | When it leaves |
|---|---|---|---|
| `told` | Whoever administers, except who told it | `waits_for` is `admin` | Somebody else answers it, or it is solved |
| `answered`, `solved`, `reopened` | Whoever told it | There are messages of others that they have not seen. One row for each problem, with the last one | They open it or press «Visto» |

- `told` goes to «Te toca» and the others to «Ha llegado». The page puts `problems` in its sources only if the server wrote it in
  `data.sources` ([`oiksys-work.v1`](oiksys-work-v1.md#data)).
- **`seen` says up to which message was read** (`last`). One that arrives meanwhile is still new. It never goes back, only whoever told it can
  send it, and it changes no `revision`. From an administrator who did not tell it, it is 403.
- «Más tarde» is the one of every source, with `problems` and the `id`, where [the portal keeps it](https://github.com/JorgeMP-3/oiksys/pull/44).

## When somebody leaves, and what is deleted

- **Whoever told it leaves.** What they told stays for who administers, with their name and `active: false`. They cannot read it any
  more, and nobody waits for them: with the last word of another, `waits_for` is `null`. If their account opens again, they read it again.
- **An administrator leaves.** What they answered stays with their name.
- **Whoever told it deletes it** while nobody else has written: the wrong picture, or somebody's data. Afterwards it is a conversation of two.
- **Whoever administers deletes any,** because it may have what should not be there. The row, its messages and its pictures leave
  for good, and it leaves the lists and the Inicio of everybody. [`oiksys.audit.v1`](oiksys-team-v1.md#the-log-get-apiadminaudit-oiksysauditv1) keeps who deleted it, when and of whom it was
  (`kind: "problema"`, `action: "problem_deleted"`), and nothing of what it said. The page of Administración already has its sentence.
- **The pictures of a solved problem are deleted 90 days after it was solved,** if nobody has opened it again. They are what weighs in each
  copy and what may show data of a client. The text stays. The message then says `"picture": { "removed": true }`, and the address of the
  picture is 404. It is enough to do it when the portal starts and with the first write of each day.

## Keeping it

- **Its own tables, not `settings`.** A previous release reads that table whole. A picture is a row of its own, so that a list never reads one.
  A migration takes the next free number: the runner accepts no gaps, and [#44](https://github.com/JorgeMP-3/oiksys/pull/44) has two waiting.
- It goes in the copy of the database, pictures included, and comes back with it. A release that does not know these tables leaves them as they are.
- **A write that keeps the message keeps everything that goes with it:** the problem, the message, the picture and the receipt, or nothing.

## When it does not work

| Status | `error.code` | What the page says |
|---|---|---|
| 401 | `authentication_required` | It asks whether the session has ended. What was written waits in the tab |
| 403 | `forbidden` | A guest, or somebody who may not do that with this one |
| 404 | `not_found` | It does not exist, it was deleted, or this person may not know that it exists. Always the same |
| 405 | `method_not_allowed` | |
| 409 | `changed`, `by`, and `item` | «Olga Ejemplo ha escrito antes», and what they wrote |
| 409 | `already_sent`, and `item` | It had arrived: it opens it |
| 413 | `too_large` | It does not fit. What was written stays |
| 422 | `invalid_request`, or `picture_invalid` | It was not kept |
| 429 | `too_many` | To wait, and what was written stays |
| 503 | `unavailable` | It was not kept. `result_unknown`: it may have been |

The permission comes before anything else: whoever may not read a problem gets 404 for a wrong `revision` too.

## What the page needs of the server

`personMenu` ([`src/person-menu.mjs`](../../src/person-menu.mjs)) takes `problems: true` and writes the rest: `problems` in `can`, in `sources` for whoever has Inicio, and «Contar un
problema» in Todo. Today `createBffServer` passes `config.problems`, which only the examples set. The server that answers this contract
passes `true` and that setting goes. Without it Ayuda has no «Problemas», unless the installation has Incidencias.

Only the examples answer `trial: true`, in the list and in `/home`: the page marks what they do as a trial. A server that keeps
it for real does not send it. Then the examples stop answering for it: `problemsRoute` leaves the three `server.mjs`, and
what the agency and the workshop start with is written in their portal.

## With Incidencias installed

**The same screen and this same contract.** What people tell is kept here in every installation. Incidencias, the module that
takes them to GitHub, is where those who work on OikSys follow them, and what goes there leaves the installation. So it is a decision
of whoever administers, and not something that happens on telling it:

- **«Pasar a Incidencias»**, for whoever administers and may create there (`createRepos` of `GET /api/issues/me`). They read the text before it
  goes and may change it. The picture, the name of who told it and what is in `page` and `device` do not go. The page asks the module for
  it (`POST /api/issues/create`) with the `id` of the problem as `requestId`, so it is not there twice, and prepares the answer that says so
  to who told it. This server takes no part in it and keeps nothing apart.
- **What was told there before** stays there, with who may read it, in «Incidencias» at the foot of the list. It is not copied.
- Without `problems` in `can`, telling goes to Incidencias as before. That is only for a server that does not answer this contract yet.

## How to know that a server is right

[`test-support/problems-cases.mjs`](../../test-support/problems-cases.mjs) has the cases, each one with its name: who may, twice, two at the same
time, Inicio, pictures, who leaves, what is deleted and what is kept. They only speak HTTP. `tests/problems-demo.test.mjs` runs them
against the examples and `tests/problems-server.test.mjs` against the portal with PostgreSQL. This second one is skipped, and says so, until
`src/problems.mjs` exists. What it needs and cannot be asked by HTTP (closing an account, letting 90 days go by, starting again with
the same database) are functions that the second file already has, and they are proved today with the examples' answers in front of the portal.

With the real PostgreSQL (`OIKSYS_TEST_PG_URL`), which has several connections at once: the two cases of the same instant prove little without it.

### What a server touches

Nothing of the pages. Everything on this list is on the side of the server:

1. **A migration** with its own tables: the problems, their messages, their pictures and the receipts of what was sent.
2. **`src/problems.mjs`**, with the rules of this contract. The page and the examples check what is written with
   [`problems-model.js`](../../public/_frame/v1/problems-model.js): the limits, `titleProblem`, `textProblem`. Use the same.
   [`deploy/problems-demo.mjs`](../../deploy/problems-demo.mjs) answers all of it in memory, in some 230 lines.
3. **The routes in `src/server.mjs`**, with a body of up to `LIMITS.body` (the usual limit is 16 KB) and the codes of the table above: `requestBody` gives
   `body_too_large` and `invalid_json`, and here they are `too_large` and `invalid_request`.
4. **`problems: true`** for `personMenu`, and `config.problems` goes, with `problemsRoute` in the three examples.
5. **The picture:** the check of the logo, with `LIMITS.picture` in the place of `LOGO`. A picture never goes through `/brand/`, which anybody opens.
6. **The record:** the kind `problema` in `src/audit-log.mjs`, in the query and in its cursor. The page has its sentence.
7. **The operations** in [`openapi/bff.v1.json`](../../openapi/bff.v1.json) and their rows in [which check protects each operation](../capability-authorization.md), which two
   tests compare with the server.
8. The state at the beginning of this document, and its row in the [list of contracts](README.md).
