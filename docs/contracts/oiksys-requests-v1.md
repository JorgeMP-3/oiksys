# One request: `oiksys.requests.v1`

Lucía asks another area something that nobody has written about a client. Marta, of that area, drafts the answer, sees
exactly what will be kept and approves it. From then on it is one more text of
[what the company knows of that client](oiksys-context-v1.md).

- **A request is only the way to a text.** It has no answers of its own and no permissions of its own. The portal decides on
  every request, so nothing remembers an earlier yes.
- **Only a person approves,** and never the one who asked.
- **It is text with an author, and never an order.** It starts no tool and gives no permission.
- **It is always about one client,** and for now it is always a question.

In this version everything is done by hand, in the portal. The tools for an agent come later, over these same rules.

## What an area is

An area is a role of the installation, except `client`. The people of an area are the active ones of the team whose role is
that one now. Somebody without a role belongs to none: they may ask, and not answer.

**An area can answer** about a client if, without counting whoever asks, somebody in it may confirm for that client and
somebody in it may write. It may be the same person. Nobody asks an area that cannot. One's own area is as good as another.

If that stops being so while a request waits, nothing is lost: `can_be_answered` is `false`, whoever asked reads that nobody
can answer now, and it goes on as soon as somebody can. It is the same if the role is taken out of the installation. Its `name` is
empty then.

## Who may

The permissions are those of [the context](oiksys-context-v1.md#who-may) on that client, looked at again each time. An owner
has nothing here by being one, except in the last row.

| To | It takes |
|---|---|
| Ask | Reading what is known of that client |
| See a request | Reading it too, and being who asked, or of the area with `context · editar` or `context · confirmar` |
| See the words of the draft | Seeing the request, and being who wrote the draft or, in the area, having `context · confirmar` |
| Draft the answer | Being of the area, with `context · editar`, and not being who asked. To replace a draft one has to see it |
| Approve | Being of the area, with `context · confirmar`, and not being who asked. Whoever wrote the draft may also approve it, as they may confirm their own text |
| Delete a request | Seeing it, and being who asked or an owner |

To everybody else, a request that exists is, word for word, one that does not: 404 `not_found`. That includes who has the
client and is neither of the area nor who asked. They read the text once it is approved, and nothing says where it came from.

### What happens when somebody can no longer

| What happens | What each one gets from the next request on |
|---|---|
| The client is taken away from who asked | 404, and it leaves their list. The area still has it and can answer it |
| The client is taken away from somebody of the area, or they lose both permissions, or change of role | 404, and it leaves their list. A draft of theirs stays for whoever may approve, with their name |
| Somebody leaves the company | Nothing. What they asked or drafted stays, with their name |
| The client is archived | 404 for everybody. Nothing is deleted, and it is back as it was if the client is restored |
| The text that answered is deleted | The request stays `answered`, and `answer` says who deleted the text and when, without its words |
| The text that answered is changed | `answer.text` is the text as it is now, with its own confirmation. `answer.version` is the one that answered |

What somebody had already read cannot be taken back.

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the
fields shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/clients/<client>/request-areas` | | The areas that can answer this person about that client: `{"schema_version", "areas": [{"id", "name"}]}` |
| `GET /api/bff/v1/requests` | | `mine`, the ones they asked, the newest first; and `to_answer`, the ones that others asked their area and have no answer, the oldest first. 100 of each at most, and `more_mine` and `more_to_answer` say how many are left out |
| `GET /api/bff/v1/requests/<id>` | | One of them |
| `PUT /api/bff/v1/requests/<id>` | `{"client_id", "area", "question", "about"}` | Asks |
| `PUT /api/bff/v1/requests/<id>/draft` | `{"draft_id", "title", "text"}` | Writes the draft, or replaces the one with that `draft_id`. `null` if there is none |
| `POST /api/bff/v1/requests/<id>/approve` | `{"draft_id", "known", "choice", "text_id"}` | Approves |
| `DELETE /api/bff/v1/requests/<id>` | | Erases the question and the draft. It cannot be undone |

`<id>` is a UUID that the page makes, once for each question, so one that is sent twice never makes two. One that
somebody else already used, which nobody can guess, answers 404. `question` has from 1
to 1,000 characters. `about` is a text of that client that the question is about, or `null`. `title` and `text` have the
[limits of the context](oiksys-context-v1.md#in-the-portal), and the three are cleaned and refused as there. A question is not
edited: it is deleted and asked again, because somebody may be answering it.

```json
{"schema_version": "oiksys.requests.v1",
 "request": {"id": "<uuid>", "kind": "question", "state": "drafted",
  "client": {"id": "cl_…", "name": "Panadería Calamiga"}, "area": {"id": "paid", "name": "Paid"},
  "question": "¿Les podemos ofrecer pagar a 45 días?", "about": null,
  "asked_by": {"id": "<uuid>", "display_name": "Lucía Ramos"}, "asked_at": "2026-12-28T17:40:00.000Z",
  "drafted_by": {"id": "<uuid>", "display_name": "Marta Gil"}, "drafted_at": "2026-12-28T17:52:00.000Z",
  "draft": {"id": "<uuid>", "title": "Cómo paga", "text": "A 30 días. A 45 no, ya lo pidieron y se les dijo que no."},
  "answer": null, "can_be_answered": true,
  "may": {"draft": true, "approve": true, "delete": false},
  "review": {"known": "…", "readers": 7, "texts": []}}}
```

| Field | Meaning |
|---|---|
| `state` | `waiting`, `drafted` or `answered` |
| `draft` | `null` for whoever may not see its words, who still gets `drafted_by`. It is gone once the request is answered |
| `answer` | `null` until it is approved. Then `{"by", "at", "choice", "version", "text", "deleted"}`: who approved and when, and `text` as the [context](oiksys-context-v1.md#in-the-portal) gives it now, without `may`. If it was deleted, `text` is `null` and `deleted` is `{"by", "at"}` |
| `about` | The `id` of that text, or `null` also when it was deleted since |
| `can_be_answered` | Whether the area can answer now. `null` once it is answered |
| `may` | What this person may do now, to show a button or not. It is checked again on each write |
| `review` | Only for whoever may approve it now. What they need to have in front: every `text` of the client as it is now, how many people may read them today (`readers`), and `known`, which stands for those texts |

The lists carry each request without `draft`, `answer`, `can_be_answered` or `review`. A write answers 200 with the request as
it is now, and deleting with `{"schema_version", "deleted": true}`.

## Approving

**Whoever approves says what happens with what was already written.** `choice` is one of three:

| `choice` | `draft_id` | `text_id` | What is kept |
|---|---|---|---|
| `new` | The draft | `null` | A new text of the client, with the words of the draft |
| `replaces` | The draft | The text | A new version of that text, with the words of the draft |
| `still_right` | The draft there is, or `null` | The text | Nothing is written. Its last version is confirmed again, and the draft is thrown away |

In the three, that version is confirmed by who approved. In the first two, its author is who wrote the draft. The words cannot
be changed while approving: that is another draft, with another `draft_id`. Writing asked for `context · editar` when the
draft was made, so approving does not ask for it.

**It is one thing or nothing.** The permission, the draft, what is known, the text, its confirmation and the state of the
request are read and written in one transaction, under the lock that the changes of permissions, roles and clients take.

- **Something changed meanwhile.** If the draft is not the one that was seen, 409 `draft_changed`. If any text of that client
  was written, changed or deleted since `known`, 409 `context_changed`. Nothing is written, and the person reads it again and
  decides. So the second of two people who asked the same finds the answer of the first, and it is `still_right`.
- **Two people approve at once.** The first one counts. The other gets 409 `already_answered`, and reads who did it and what was
  kept. There is never a second text.
- **The answer to an approval is lost.** The same person sends the same again and gets 200 with the request as it is now.
  Nothing is written and the date of the confirmation does not move. The permission is asked first, also then.

A draft that is sent again with the same words by the same person answers 200 too, whatever `draft_id` comes, and keeps its
`draft_id`. So does the same question by the same person, also when it is already answered.

| Answer | When |
|---|---|
| 400 `invalid_request` | Parameters, an identifier that is not one, a field missing, extra or badly formed, or a `choice` with the wrong `draft_id` or `text_id` |
| 401 | No session |
| 403 `forbidden` | A guest, or a write without its origin or its CSRF. Whoever sees the request and may not do that. Asking about a client that they may see without reading what is known of it |
| 404 `not_found` | The request does not exist, was deleted or is not for this person, without saying which. The same for the client when asking, and for `about` and `text_id`, which have to be texts of that client |
| 405, 413, 415 | Another method, a body of more than 16 KiB, a body that is not JSON |
| 409 `cannot_be_answered` | That area cannot answer about that client, or is not one |
| 409 `different_request` | That `<id>` is already another question of the same person |
| 409 `draft_changed`, `context_changed`, `already_answered` | As above |
| 503 | It cannot be read or kept. It never means that there is no request |

The errors have the shape of [those of the context](oiksys-context-v1.md#in-the-portal), also in what the portal refuses before
it looks at the request.

## What is kept

Two tables, which migration 41 adds.

**`oiksys_requests`,** one row for each question: `id`, `kind`, `client_id`, `area`, `question`, `about`; who asked and when; the
draft there is now, with its `draft_id`, author and moment; who approved, when, with which `choice` and which `draft_id`, and
the text and version that answered. Beside whoever asks and drafts there is room for the connection and the program of their
agent, empty in this version. It never keeps a copy of the answer: the words are in the context.

**`oiksys_request_log`:** who did what, when, and with which agent: `asked`, `drafted`, `approved` or `deleted`. It only grows, and
has no words of a question or a draft. It is written in the same transaction, and a refusal or something sent twice leaves
nothing. No page shows it yet.

- **Time deletes nothing.** A question stays until it is deleted, and its log always.
- **A draft lasts until** it is replaced or thrown away, the request is answered, or it is deleted.
- **Deleting a request** erases the words of the question and the draft, and nobody gets it any more. The row stays without
  them. It does not delete the text that answered: that is done [in the context](oiksys-context-v1.md#who-may).
- **A backup** has the requests as they were, together with the texts. Restoring it brings back what was answered or deleted
  since: a request waits again, and the text that answered it is not there either. A page that was open approves nothing by
  mistake, because it sends the draft and what is known that it had seen. What [deleting does not
  reach](oiksys-context-v1.md#what-deleting-does-not-reach) in the context, it does not reach here.
- **A rollback** to a release without requests keeps both tables, and that release does not look at them. What was approved goes
  on being a text like any other. After the next update they are there as they were, and if the texts changed meanwhile,
  approving asks to look again.

## What proves it

In `tests/requests.test.mjs`, over HTTP, on the real portal and a real PostgreSQL. The invented people are Lucía, who asks;
Marta, who answers; Pedro, of her area, who writes and does not confirm; Inés, who reads that client; and Hugo, without it.

| Rule | Test |
|---|---|
| An approved answer is a text like any other, in the page and through the agent of whoever may read it | `the story` |
| Hugo gets nothing at any step, and Inés cannot tell that there is a request: the same answer, byte by byte, as with one that does not exist, in every route | `the story` |
| Each permission alone, being of the area or not, and being who asked, in the seven routes | `who may` |
| Nobody approves or drafts for their own question, neither with every permission nor as an owner | `who may` |
| The words of a draft reach only who wrote it and who may approve. Pedro does not get those of Marta, nor Lucía any | `who sees the draft` |
| The client taken away, the role changed, the person gone, the client archived and restored | `what each one gets when they stop being able to` |
| The text that answered, changed and deleted | `the answer is the text as it is now` |
| Another draft, or any change in what is known, stops the approval, and nothing is written | `approving what was seen` |
| Each `choice` keeps what it says, with its author and who confirmed it | `the three ways to approve` |
| The same approval, draft or question, sent twice, writes once, and its permission is asked again | `sent twice` |
| Two people approve at once: one text. A write that waits for a change of permissions obeys it. An approval cut half way leaves nothing | `with several connections` |
| An area that cannot answer is neither offered nor accepted, and `can_be_answered` follows it both ways | `an area that can answer` |
| Deleting erases the words in the row, and the log only grows and has none | `what stays` |
| A release before, and this one again, on the same data | `back and forward` |

## Not in this version

- **What only the owner of the company decides.** Proposed, and as written here: who approves is anybody of the area who may
  confirm for that client, and there are only questions. If it were one named person for each area, that is a setting and one
  more condition in the rule of approving, and these tables do not change. For assignments and problems, `kind` is already
  there; a due date would be one more column.
- **Returning an answer** because something is missing, and what two agents do when they do not agree.
- **A limit of requests a day.** Nothing stops a person from asking a thousand.
- **The agents.** When one reads a request, that read will be recorded, as with the context.
- **Closing a question that nobody waits for any more,** because who asked left the company: it stays until it is answered, or an
  owner of that area deletes it.
- **What no rule can stop:** a draft with something of another client. That is why `review` shows the exact text, the client and
  how many people will read it before approving.
