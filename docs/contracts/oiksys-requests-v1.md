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
somebody in it may write. It may be the same person, for as long as [the context](oiksys-context-v1.md#who-may) lets people
confirm what they wrote. If one day it does not, they have to be two, here and in `can_be_answered`. Nobody asks an area that cannot. One's own area is as good as another.

**Once it is asked, `can_be_answered` says whether that can be done now.** It is `true` if somebody of the area who did not ask may
confirm, and somebody may write: one of the area who did not ask or, with a draft, whoever wrote it, also when they are of
another area since. When it is `false` nothing is lost: whoever asked reads that nobody can write an answer now, and it goes on
as soon as somebody can. Meanwhile a text that already answers may still be confirmed.

If the role is taken out of the installation, it is `false` and the `name` of the area is empty. **Another role with the same `id`
later gets its questions,** only those of clients that its people may read, as it gets the permissions.

**Asking tells something that nobody could read before:** which roles have somebody who writes and confirms about a client, and who
the people of those roles are that write or confirm there. Whoever may read what is known of that client gets it, and nobody
else. It is accepted, because without it nobody would know whom to ask: people ask people, and not a role. The question still goes to the
whole area.

## Who may

The permissions are those of [the context](oiksys-context-v1.md#who-may) on that client, looked at again each time. An owner
has nothing here by being one, except in the last row.

| To | It takes |
|---|---|
| Ask | Reading what is known of that client |
| See a request | Reading it too, and being who asked, or of the area with `context · editar` or `context · confirmar` |
| See the words of the draft | Seeing the request, and being who wrote the draft or, in the area, having `context · confirmar`, also who asked |
| Draft the answer | Being of the area, with `context · editar`, and not being who asked. To replace a draft one has to see it |
| Throw the draft away | Being of the area, with `context · confirmar`, and not being who asked. Nothing else, so that a draft never gets stuck |
| Approve | The same, and what each choice asks: |
| · as `new` | `context · editar`, now, of whoever approves **or** of whoever wrote the draft |
| · as `replaces` | `context · editar`, now, of whoever approves, because they choose which text changes |
| · as `still_right` | Nothing more: it writes no words |
| Delete a request | Being who asked, and seeing it. Or being an owner who reads what is known of that client, also without seeing the request: they give its `<id>` and get nothing else of it |

**Approving follows the rule of confirming in the context,** with the author of the draft or, in `still_right`, of the text. Today
whoever wrote it may also confirm it. If that changes there, it changes here.

To everybody else, a request that exists is, word for word, one that does not: 404 `not_found`. That includes who has the
client and is neither of the area nor who asked. They read the text once it is approved, and nothing says where it came from:
its `written_at` is the moment of the draft, and not the one of the approval.

### What happens when somebody can no longer

| What happens | What each one gets from the next request on |
|---|---|
| The client is taken away from who asked | 404, and it leaves their list. The area still has it and can answer it |
| The client is taken away from somebody of the area, or they lose both permissions, or change of role | 404, and it leaves their list. A draft of theirs stays, with their name. If they may not write about that client now, it is approved as `new` only by somebody who may. Whoever may confirm can throw it away |
| Somebody leaves the company | Nothing. What they asked stays, with their name, and what they drafted as in the row above |
| The client is archived | 404 for everybody. Nothing is deleted, and it is back as it was if the client is restored |
| The text that answered is deleted | The request stays `answered`, and `answer` says who deleted the text and when, without its words |
| The text that answered is changed | `answer.text` is the text as it is now, with its own confirmation. `answer.version` is the one that answered |

What somebody had already read cannot be taken back.

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the
fields shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/clients/<client>/request-areas` | | The areas that can answer this person about that client: `{"schema_version", "areas": [{"id", "name", "people"}]}`. `people` are those of the area who would see the question: `{"id", "display_name"}`, by name |
| `GET /api/bff/v1/requests` | | `mine`, the ones they asked, the newest first; and `to_answer`, the ones that others asked their area and have no answer, the oldest first. [100 of each](#the-lists). With `?client=<client>`, only those about that client |
| `GET /api/bff/v1/requests/<id>` | | One of them |
| `PUT /api/bff/v1/requests/<id>` | `{"client_id", "area", "question", "about"}` | Asks |
| `PUT /api/bff/v1/requests/<id>/draft` | `{"draft_id", "title", "text"}` | Writes the draft, or replaces the one with that `draft_id`. `null` if there is none |
| `DELETE /api/bff/v1/requests/<id>/draft` | `{"draft_id"}` | Throws that draft away. The request is `waiting` again |
| `POST /api/bff/v1/requests/<id>/approve` | `{"draft_id", "known", "choice", "text_id"}` | Approves |
| `DELETE /api/bff/v1/requests/<id>` | | Erases the question and the draft. It cannot be undone |

`<id>` is a UUID that the page makes, once for each question, so one that is sent twice never makes two. One that
somebody else already used, which nobody can guess, answers 404. The server makes the others: that of each draft, and that of a
new text. `question` has from 1 to 1,000 characters, and may have several lines. `about` is a text of that client that the
question is about, or `null`. `title` and `text` have the [limits of the context](oiksys-context-v1.md#in-the-portal), and the
three are cleaned and refused as there. A question is not edited: it is deleted and asked again, because somebody may be
answering it.

```json
{"schema_version": "oiksys.requests.v1",
 "request": {"id": "<uuid>", "kind": "question", "state": "drafted",
  "client": {"id": "cl_…", "name": "Panadería Calamiga"}, "area": {"id": "paid", "name": "Paid"},
  "question": "¿Les podemos ofrecer pagar a 45 días?", "about": null,
  "asked_by": {"id": "<uuid>", "display_name": "Lucía Ramos"}, "asked_at": "2026-12-28T17:40:00.000Z",
  "drafted_by": {"id": "<uuid>", "display_name": "Marta Gil"}, "drafted_at": "2026-12-28T17:52:00.000Z",
  "draft": {"id": "<uuid>", "title": "Cómo paga", "text": "A 30 días. A 45 no, ya lo pidieron y se les dijo que no."},
  "asked_program": null, "drafted_program": null,
  "answer": null, "can_be_answered": true,
  "may": {"draft": true, "discard": true, "approve": {"new": true, "replaces": false, "still_right": false}, "delete": false},
  "review": {"known": "…", "readers": 7, "texts": []}}}
```

| Field | Meaning |
|---|---|
| `state` | `waiting`, `drafted` or `answered` |
| `draft` | `null` for whoever may not see its words, who still gets `drafted_by`. It is gone once the request is answered |
| `answer` | `null` until it is approved. Then `{"by", "at", "choice", "version", "text", "deleted"}`: who approved and when, and `text` as the [context](oiksys-context-v1.md#in-the-portal) gives it now, without `may`. If it was deleted, `text` is `null` and `deleted` is `{"by", "at"}` |
| `asked_program`, `drafted_program` | The name that the agent gives itself, when the agent of that person wrote it for them, or `null` when it was by hand. The page says it beside who asked and who wrote. In this version always `null` |
| `about` | The `id` of that text, or `null` also when it was deleted since |
| `can_be_answered` | [Whether somebody can write and approve an answer now](#what-an-area-is). `null` once it is answered |
| `may` | What this person may do now, to show a button or not. It is checked again on each write. `approve` says it of each choice: `new` and `replaces` need a draft, and `replaces` and `still_right` a text of that client |
| `review` | Only for whoever has one of the three choices now. What they need to have in front: every `text` of the client as it is now, how many people may read them today (`readers`), and `known`, which stands for those texts |

A write answers 200 with the request as it is now, and deleting with `{"schema_version", "deleted": true}`.

### The lists

`{"schema_version", "mine", "more_mine", "next_mine", "to_answer", "more_to_answer", "next_to_answer"}`. Each request comes without
`draft`, `answer`, `can_be_answered`, `may` or `review`, and with what a page needs to say of it in one line:

| Field | Meaning | Who could know it already |
|---|---|---|
| `your_turn` | Whether this person can take it further now: write the answer, approve the draft there is, throw away a draft that cannot be approved, or say that a text already answers. `false` in `mine`. It does not say which of them: that is in the `may` of the request | They, from their own `may` in each request |
| `answered` | `null`, or `{"by", "at", "text_id"}`: who approved, when, and the text, `null` when it was deleted since | Whoever sees the request, from its `answer` |
| `can_answer` | Only in `mine` and with `client`: the `people` of that area, as when asking, or none when it [cannot be answered now](#what-an-area-is) | Whoever may ask about that client, from `request-areas`. Only one thing is new: when whoever wrote the draft is of another area since, the area may not be offered to ask, and who may approve it is still said |

- **`?client=<client>`** leaves in both lists only what is about that one. A client that is not for this person gives the same as one that does
  not exist: both lists empty.

- **`more_…` says how many come after the ones given,** and counts only what this person may see, as the list does.
- **`next_…` is how to go on,** or `null` if there are no more. It is sent back as it came, in `?mine_after=…` or
  `?to_answer_after=…`, or in both. Each list goes on by itself, and without its parameter it starts again. `client` is sent again together
  with either of them: without it the list goes on with those of every client. What was answered or
  deleted meanwhile neither repeats a request nor skips one. Any other parameter, or one that is not as it came, answers 400.

## Approving

**Whoever approves says what happens with what was already written.** `choice` is one of three:

| `choice` | `draft_id` | `text_id` | What is kept |
|---|---|---|---|
| `new` | The draft | `null` | A new text of the client, with the words of the draft |
| `replaces` | The draft | The text | A new version of that text, with the words of the draft. If the text already has those same words, it is `still_right`, and the answer says so |
| `still_right` | The draft there is, or `null` | The text | Nothing is written. Its last version is confirmed again, and the draft is thrown away |

In the three, that version is confirmed by who approved, now. In the first two, who wrote the version is who wrote the draft, and
its `written_at` is `drafted_at`. The words cannot be changed while approving: that is another draft, with another `draft_id`.

**Who may delete the text later is the rule of the context.** With `new`, its author is who wrote the draft. With `replaces`, its author is
still who wrote its first version.

**It is one thing or nothing.** The permission, the draft, what is known, the text, its confirmation and the state of the
request are read and written in one transaction, under the lock that the changes of permissions, roles and clients take. Asking,
drafting, throwing a draft away and deleting do the same.

- **Something changed meanwhile.** If the draft is not the one that was seen, 409 `draft_changed`. If any text of that client
  was written, changed or deleted since `known`, 409 `context_changed`. `known` stands for the `id`, the version and the words of each
  one, and does not change with a confirmation, a name or another day. Nothing is written, and the person reads it again and
  decides. So the second of two people who asked the same finds the answer of the first, and it is `still_right`.
- **Two people approve at once.** The first one counts. The other gets 409 `already_answered`, and reads who did it and what was
  kept. There is never a second text.
- **The answer to an approval is lost.** The same person sends the same again and gets 200 with the request as it is now, also if
  the text was deleted since. The same is the same `draft_id`, `choice` and `text_id`: with another, 409 `already_answered`. A
  `replaces` that was kept as `still_right` is the same as that one. Nothing is written and the date of the confirmation does not
  move. The permission is asked first, also then.

**The first thing that is not right is the answer, in this order:** the request, 404; the permission, 403; `already_answered`;
`draft_changed`; `context_changed`; and the text, 404. Whether whoever wrote the draft may write is looked at when it is known that
the draft is the one that was seen.

The other writes can be sent twice too, and the permission is asked first:

- **The same question** by the same person answers 200, also when it is answered, `about` was deleted or the area cannot answer now.
- **A draft** with the same words by the same person answers 200, whatever `draft_id` comes, and keeps its own. If somebody else
  wrote one meanwhile, 409 `draft_changed`, also to whoever may not see it. Once the request is answered, 409 `already_answered`.
- **Throwing a draft away** answers 200 also if the request is waiting and has none. If there is another one, 409 `draft_changed`. Once
  the request is answered, 409 `already_answered`.
- **Deleting** again answers 404.

| Answer | When |
|---|---|
| 400 `invalid_request` | Parameters that are not those of the lists, an identifier that is not one, a field missing, extra or badly formed, or a `choice` with the wrong `draft_id` or `text_id` |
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
agent, empty in this version. The page reads the program and never the connection. It never keeps a copy of the answer: the words are in the context.

**`oiksys_request_log`:** who did what, when, and with which agent: `asked`, `drafted`, `discarded` (a draft thrown away), `approved` or
`deleted`. It only grows, and has no words of a question or a draft. It is written in the same transaction, and a refusal or
something sent twice leaves nothing. No page shows it yet.

- **Time deletes nothing.** A question stays until it is deleted, and its log always.
- **A draft lasts until** it is replaced or thrown away, the request is answered, or it is deleted.
- **A `kind` that this release does not know is as if it did not exist,** in every route. So going back from one with assignments
  shows nothing wrong.
- **`about` and the text that answered are plain identifiers,** and not references that the database watches: deleting a text never
  depends on a request, also in a release that does not know them.
- **Deleting a request** erases the words of the question and the draft, and nobody gets it any more. The row stays without
  them. It does not delete the text that answered: that is done [in the context](oiksys-context-v1.md#who-may).
- **A backup** has the requests as they were, together with the texts. Restoring it brings back what was answered or deleted
  since: a request waits again, and the text that answered it is not there either. A page that was open approves nothing by
  mistake, because it sends the draft and what is known that it had seen. What [deleting does not
  reach](oiksys-context-v1.md#what-deleting-does-not-reach) in the context, it does not reach here.
- **A rollback** to a release without requests keeps both tables, and that release does not look at them. What was approved goes
  on being a text like any other. After the next update they are there as they were, and if the texts changed meanwhile,
  approving asks to look again.

## In the pages

- **It is asked from «Lo que sabemos»,** in the page of the client, by whoever reads it. They choose among people, with the name of
  their role under them. Their questions that wait stay there, with who can answer them, and can be withdrawn.
- **It is answered in «Te toca»** of [Inicio](oiksys-work-v1.md), by whoever has `your_turn`. The question opens in a panel of its own, which
  first shows what is already written. Writing the answer and approving it are two steps, also for the same person: the button
  «Aprobar» comes after the exact text, the client, how many people may read it and what is already written. When there is more than one way to
  approve, none is chosen beforehand.
- **Whoever asked is told in «Avisos»,** for seven days since it was answered. That it has been read is noted in that browser only, so
  another one says it again. In the page of the client, the text says which question of theirs it answers, those same days.
- **Nothing is sent again by itself.** What is half written stays in that tab, and when no answer came the page says that it is not known
  whether it was kept: pressing again repeats nothing.
- **What is approved or thrown away is what was on the screen.** The page reads the question again by itself. When the answer, or what
  is written of the client, is another one, it says so, and nothing can be approved or thrown away before they press «He leído el cambio»:
  also when the other one comes with the refusal of a press (`409`). Each press sends the `draft_id` and the `known` that were drawn. The
  same in the form: an answer that somebody else wrote meanwhile is shown in it, and is replaced only after pressing that.
- **A form that is open stays** until whoever writes closes it, with their words and with what became of the question, also when it no longer waits for them.
- **Opening a question answers nothing.** On a phone it takes the place of the list, so the second of two quick presses in the same
  place does nothing when a question has just opened or closed.

## What proves it

What the pages do is in `tests/requests-page.test.mjs`, in a browser and with the real store, and in `tests/requests-state.test.mjs`, one
answer lost at a time. The rest, in `tests/requests.test.mjs`, over HTTP, on the real portal and a real PostgreSQL. The invented people are Lucía, who asks;
Marta, who answers; Pedro, of her area, who writes and does not confirm; Inés, who reads that client; and Hugo, without it.

| Rule | Test |
|---|---|
| An approved answer is a text like any other, in the page and through the agent of whoever may read it | `the story` |
| Hugo gets nothing at any step, and Inés cannot tell that there is a request: the same answer, byte by byte, as with one that does not exist, in every route except asking, where a new `<id>` is a new request | `the story` |
| Each permission alone, being of the area or not, and being who asked, in the eight routes | `who may` |
| `replaces` and `new` ask who may write now, and a refusal leaves the text as it was | `who may write when it is approved` |
| A draft never gets stuck: whoever confirms throws it away, and `can_be_answered` is right in each case | `a way out` |
| An owner deletes by its `<id>` a request that they do not see, and gets nothing else of it | `what stays` |
| Nobody approves or drafts for their own question, neither with every permission nor as an owner | `who may` |
| The words of a draft reach only who wrote it and who may approve. Pedro does not get those of Marta, nor Lucía, who is of another area, any | `who sees the draft` |
| The client taken away, the role changed, the person gone, the client archived and restored | `what each one gets when they stop being able to` |
| The text that answered, changed and deleted | `the answer is the text as it is now` |
| Another draft, or any change in what is known, stops the approval, and nothing is written | `approving what was seen` |
| Each `choice` keeps what it says, with its author, the moment of the draft and who confirmed it | `the three ways to approve` |
| The lists go on after 100, and neither they nor their counts have anything that this person may not see | `the lists: they go on` |
| `people`, `can_answer`, `your_turn` and `answered` are right as the permissions change, and whoever does not read what is known of that client gets none of them, also with `?client=` | `the lists say whose turn it is`, `the story` |
| The same approval, draft or question, sent twice, writes once, and its permission is asked again | `sent twice` |
| Two people approve at once: one text. A write that waits for a change of permissions obeys it. An approval cut half way leaves nothing | `with several connections` |
| An area that cannot answer is neither offered nor accepted, and `can_be_answered` follows it both ways | `an area that can answer` |
| Deleting erases the words in the row, and the log only grows and has none | `what stays` |
| What a release without requests does with the same data, and a `kind` that this one does not know | `back and forward` |

## Not in this version

- **What only the owner of the company decides.** Proposed, and as written here: who approves is anybody of the area who may
  confirm for that client, and there are only questions. If it were one named person for each area, that is a setting and one
  more condition in the rule of approving, and these tables do not change. The same if nobody could confirm what they wrote: it is
  one rule, in the context. For assignments and problems, `kind` is already there; a due date would be one more column.
- **Returning an answer** because something is missing, and what two agents do when they do not agree.
- **A limit of requests a day.** Nothing stops a person from asking a thousand.
- **The agents.** When one reads a request, that read will be recorded, as with the context.
- **Closing a question that nobody waits for any more,** because who asked left the company: it stays until it is answered, or an
  owner deletes it.
- **What no rule can stop:** a draft with something of another client. That is why `review` shows the exact text, the client and
  how many people will read it before approving.
