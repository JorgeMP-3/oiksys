# One request: `oiksys.requests.v1`

Lucía asks another area something that nobody has written about a client. Marta, of that area, asks her back which campaign
she means, Lucía says it, and Marta drafts the answer, sees exactly what will be kept and approves it. From then on it is one more text of
[what the company knows of that client](oiksys-context-v1.md).

- **A request is only the way to a text.** It has no answers of its own and no permissions of its own. The portal decides on
  every request, so nothing remembers an earlier yes.
- **Only a person approves,** and never the one who asked.
- **Only a person asks.** What an agent wants to ask [waits for its person](#a-question-that-waits-for-its-person), who sends it. Decided by the owner on 29 December.
- **It goes back and forth until somebody approves what is kept.** [The conversation](#the-conversation) belongs to its question: it is about one client, between who asked and one area, and it is not a chat. For chatting, the company has its own program.
- **Only a person says something.** What an agent wants to say waits for its person too, so two agents that answer each other for ever get nothing sent.
- **It is text with an author, and never an order.** It starts no tool and gives no permission.
- **It is always about one client,** and for now it is always a question.

A person does all of it in the portal. [Their agent](#for-the-agent-of-a-person) prepares questions and messages, finds what waits and drafts, over these same rules,
and never sends anything nor approves.

## What an area is

An area is a role of the installation, except `client`. The people of an area are the active ones of the team whose role is
that one now. Somebody without a role belongs to none: they may ask, and not answer. Whoever is only
[`prepared`](oiksys-invitaciones-v1.md#invitations) does not count: nobody has told them yet that they are here.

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
| Read the conversation, and write in it | Seeing the request. Nothing else: also who may only confirm asks back |
| Say «Visto» | Being who asked, with the turn |
| Send, correct or throw away a message that their agent prepared | Being that person, and seeing the request. Nobody else gets it, not even that there is one |
| Send, correct or throw away a question that their agent prepared | Being that person, and reading what is known of that client. Nobody else gets it, neither an owner |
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
| Any of them had written in the conversation | It stays, with their name, for whoever goes on seeing the request. A message of their agent that they had not sent is there again if they see it again |
| The client is taken away from whoever has a question of their agent to send | 404, and it leaves their list. It is not sent. If the client is given back, it waits there again |
| The client is archived | 404 for everybody. Nothing is deleted, and it is back as it was if the client is restored |
| The text that answered is deleted | The request stays `answered`, and `answer` says who deleted the text and when, without its words |
| The text that answered is changed | `answer.text` is the text as it is now, with its own confirmation. `answer.version` is the one that answered |

What somebody had already read cannot be taken back.

### A question that waits for its person

An agent reads what other people write, and one of those texts may tell it to ask something. If the question went out, it would say, in the name of its
person, what the agent knows of a client that the other area cannot see. So **what an agent asks is only prepared: nobody else knows that it exists until
its person sends it.** The portal does it, and not the words of the tools.

- **It is of its person alone.** To everybody else, an owner who may delete any request included, it is one that does not exist, in every route and in every count.
- **Its person finds it in Inicio**, with its exact words, the client, the area and who of it would read it now. They send it as it is, send it with other words or to
  another area, or throw it away. **Sending it is asking it by hand** with its `<id>`: `PUT /requests/<id>`, with everything that asking looks at. Throwing it away is
  `DELETE /requests/<id>` with `{"state": "prepared"}`, which takes only one that still waits: if it was sent meanwhile, in another tab, it stays and the page says so.
- **What goes is what was on the screen,** because the page sends the words and the area. While it waits nothing changes it: an agent that has something else to say prepares another one.
- **Once it is sent it is a question like any other,** asked when it was sent. With the words of the agent, `asked_program` says which one. With others, they are of the person, and it is `null`.
- **Nothing sends it or deletes it by itself.** It waits, with its date, until its person decides. An agent that is cut off, or that may not write any more, leaves what it had
  prepared, and its person may still send it: asking by hand does not need `mcp · editar`.
- **Nobody of the area can answer now:** the page says it before they press, and another area can be chosen.
- **The ones that agents had sent before this was so stay sent.**

## The conversation

> **Lucía** (her agent prepared it): ¿Se puede publicar el día 2?
> **Marta:** ¿La de roscones o la de desayunos?
> **Lucía:** La de roscones.
> **Marta** (her agent prepared it): Sí, si el cliente aprueba la foto antes del 31.
> **To keep:** «Roscones sale el día 2 si la foto está aprobada el 31». *Marta approves it.*

The question is what is said first. After it come the messages, each of one person, in the order in which they were sent. Both sides write whenever
they want, and nobody else sees that there is a conversation.

**`turn` says whom it waits for,** and the portal works it out from what was said, so that nobody has to pass it:

| What was last | It is the turn of |
|---|---|
| The question, or a message of who asked | `area` |
| A message of somebody of the area | `asker` |
| The same, and who asked has said «Visto» | `area`: the question still has no answer |
| The answer was approved, or the question has not been sent | Nobody: `null` |

- **«Vale» and «gracias» are not messages.** For those there is «Visto»: it says that who asked has read the last message, writes no other one and asks for no reply. Who asked has it
  when it is their turn. The area does not: what it owes is the answer.
- **The answer is not one of the messages.** What is kept has to be read without the conversation, so somebody writes it apart, as [the draft](#in-the-portal), and it is approved as always.
  It can be written and approved whoever has the turn. A draft written before the last question of the area waits, with the turn, for who asked. One written after it waits for whoever approves.
- **What goes is said to what was in front.** Whoever sends a message, says «Visto» or approves gives what they had read last (`last`, and in the approval `known`). If somebody has written since,
  409 `conversation_changed`, nothing is done, and they read it before they press again.
- **A message is not changed or taken back,** because somebody has read it. Who asked can still delete the question, with all of it.
- **It ends when the answer is approved,** and from then on it can only be read, by those who see the request. What was agreed is in what is known of the client, and nobody else learns that there was a conversation.
- **40 messages at most.** A question that needs more is spoken about, and what comes out of it is kept.

**What an agent wants to say waits for its person,** as [its questions do](#a-question-that-waits-for-its-person). `prepared_message` is of that person alone: neither the others nor an owner get
it, in any route or count. There is one at a time in each conversation: another one takes its place only if the agent says which one it replaces. Its person sends it as it is, with other words, or throws it away, in the
same place where they would write. Sent as it was, it says which agent wrote it. With other words, it is theirs.

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the
fields shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/clients/<client>/request-areas` | | The areas that can answer this person about that client: `{"schema_version", "areas": [{"id", "name", "people"}]}`. `people` are those of the area who would see the question: `{"id", "display_name"}`, by name |
| `GET /api/bff/v1/requests` | | `mine`, the ones they asked, the newest first; and `to_answer`, the ones that others asked their area and have no answer, the oldest first. And `to_send`, [what their agents prepared](#a-question-that-waits-for-its-person). [100 of each](#the-lists). With `?client=<client>`, only those about that client |
| `GET /api/bff/v1/requests/<id>` | | One of them. A successful read by a person counts as opening that turn for [mail notices](oiksys-work-notices-v1.md). It never says «Visto» for them |
| `PUT /api/bff/v1/requests/<id>` | `{"client_id", "area", "question", "about"}` | Asks. With the `<id>` of a question that their agent prepared, sends that one, with these words |
| `PUT /api/bff/v1/requests/<id>/draft` | `{"draft_id", "title", "text"}`, optionally [`source`](#the-source-of-a-draft) | Writes the draft, or replaces the one with that `draft_id`. `null` if there is none |
| `DELETE /api/bff/v1/requests/<id>/draft` | `{"draft_id"}` | Throws that draft away. The request is `waiting` again |
| `POST /api/bff/v1/requests/<id>/approve` | `{"draft_id", "known", "choice", "text_id"}` | Approves |
| `PUT /api/bff/v1/requests/<id>/messages/<message>` | `{"text", "last"}` | Says something. `last` is the `id` of the last message that they had in front, or `null`. With the `<message>` of `prepared_message`, sends that one, with these words |
| `DELETE /api/bff/v1/requests/<id>/messages/<message>` | `{}` | Throws away the one that their agent prepared. One that was sent stays |
| `POST /api/bff/v1/requests/<id>/seen` | `{"last"}` | Says «Visto» of that message |
| `POST /api/bff/v1/requests/<id>/opened` | `{}` | Whoever asked [has opened the answer](#that-it-was-answered). The same again changes nothing. 409 `not_answered` if there is none |
| `DELETE /api/bff/v1/requests/<id>` | | Erases the question, the draft and the conversation. It cannot be undone. With `{"state": "prepared"}`, only if it has not been sent |

`<id>` and `<message>` are UUIDs that the page makes, once for each question and each message, so one that is sent twice never makes two. One that
somebody else already used, which nobody can guess, answers 404. The server makes the others: that of each draft, that of what an agent prepares, and that of a
new text. `question` and the `text` of a message have from 1 to 1,000 characters, and may have several lines. `about` is a text of that client that the
question is about, or `null`. `title` and `text` of a draft have the [limits of the context](oiksys-context-v1.md#in-the-portal), and all
of them are cleaned and refused as there. A question is not edited: it is deleted and asked again, because somebody may be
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
  "turn": "area", "messages": [
   {"id": "<uuid>", "by": {"id": "<uuid>", "display_name": "Marta Gil"}, "at": "2026-12-28T17:44:00.000Z", "text": "¿En el obrador o en las tiendas?", "program": null},
   {"id": "<uuid>", "by": {"id": "<uuid>", "display_name": "Lucía Ramos"}, "at": "2026-12-28T17:47:00.000Z", "text": "En las tiendas.", "program": "Claude Code"}],
  "seen_at": null, "prepared_message": null,
  "answer": null, "can_be_answered": true,
  "may": {"draft": true, "discard": true, "approve": {"new": true, "replaces": false, "still_right": false}, "delete": false, "write": true, "seen": false},
  "review": {"known": "…", "readers": 7, "texts": []}}}
```

| Field | Meaning |
|---|---|
| `state` | `waiting`, `drafted` or `answered`. `prepared`, only for its person: [it has not been sent](#a-question-that-waits-for-its-person) |
| `to_send` | Only with `prepared`: `people`, who of that area would see it now, as in `request-areas`, and `about_title`, the title of the text it is about, or `null` |
| `draft` | `null` for whoever may not see its words, who still gets `drafted_by`. It is gone once the request is answered |
| `draft.source` | Only when the draft cites a text that this person may read now. [The current text and whether it changed](#the-source-of-a-draft) |
| `answer` | `null` until it is approved. Then `{"by", "at", "choice", "version", "text", "deleted"}`: who approved and when, and `text` as the [context](oiksys-context-v1.md#in-the-portal) gives it now, without `may`. If it was deleted, `text` is `null` and `deleted` is `{"by", "at"}` |
| `turn` | [Whom it waits for](#the-conversation): `asker`, `area` or `null` |
| `messages` | What was said after the question, in order: who, when, the words, and in `program` the agent that wrote them for that person, or `null`. Whoever sees the request gets all of them |
| `seen_at` | When who asked said «Visto» of the last message, or `null`. It is `null` again as soon as somebody writes |
| `prepared_message` | What an agent of this person prepared and they have not sent: `{"id", "text", "program", "at", "behind"}`, or `null`. `behind` is `true` if something was said since |
| `asked_program`, `drafted_program` | The name that the agent gives itself, when the agent of that person wrote it for them, or `null` when it was by hand. The page says it beside who asked and who wrote |
| `about` | The `id` of that text, or `null` also when it was deleted since |
| `can_be_answered` | [Whether somebody can write and approve an answer now](#what-an-area-is). `null` once it is answered |
| `may` | What this person may do now, to show a button or not. It is checked again on each write. `write`: say something. `seen`: say «Visto». `approve` says it of each choice: `new` and `replaces` need a draft, and `replaces` and `still_right` a text of that client |
| `review` | Only for whoever has one of the three choices now. What they need to have in front: every `text` of the client as it is now, how many people may read them today (`readers`), and `known`, which stands for those texts and for the conversation |

A write answers 200 with the request as it is now, and deleting with `{"schema_version", "deleted": true}`.

### The source of a draft

A draft can cite one text of this client. Give `"source": {"id": "<uuid>", "version": 2}` with the version actually used.
The source is independent of `about` (what the question concerns) and of `text_id` (what the person chooses when approving).

- **In the portal**, omit `source` to keep the reference and the original version on a manual edit. Send `null` to remove it.
  A new draft without a source has none. **An agent** cites the text it used for each draft, including a replacement.
  Omission or `null` there means it used none.
- The server checks the request, the person's access and the text and version on that same client in the transaction that writes.
  A missing, foreign, unreadable or deleted source gives the same 404 `source_not_found`. Loss of the request itself still gives 404 `not_found`.
- **On every read**, only whoever gets the words of the draft can get `draft.source`. Its `text` is the current
  [context text](oiksys-context-v1.md#in-the-portal) without `may`. Use `text.id` and `text.title` to open it and
  `text.confirmed.by` and `text.confirmed.at` for who confirmed this version and when. If `confirmed` is `null`, an earlier
  confirmation in `last_confirmed` applies only to those earlier words.
- `draft.source.changed` is true when the current version differs from the one cited, even if the change came between
  the agent reading the text and saving the draft. The answer may be out of date. Confirming the same version again only updates its confirmation.
- Without a readable text there is **no** `source` field, as for drafts from before. Deleting the text leaves the draft and its words.
  The lists never include a reference. Approval, discard and deletion of the request remove the reference with the draft.

### The lists

`{"schema_version", "mine", "more_mine", "next_mine", "to_answer", "more_to_answer", "next_to_answer", "to_send", "more_to_send", "to_reply", "more_to_reply"}`. Each request comes without
`draft`, `answer`, `can_be_answered`, `may`, `review`, `messages` or `seen_at`, with `prepared_message` as `true` or `false`, and with what a page needs to say of it in one line:

| Field | Meaning | Who could know it already |
|---|---|---|
| `your_turn` | Whether this person can take it further now. In `mine`, when it is the turn of who asked. In `to_answer`, when it is the turn of the area, or the draft is newer than the last message, and they can write the answer, approve the draft there is, throw away a draft that cannot be approved, or say that a text already answers. In both, when there is a message of their agent to send. It does not say which of them: that is in the `may` of the request | They, from their own `may` in each request |
| `last` | The last message, `{"by", "at", "text"}`, or `null` if nothing was said after the question | Whoever sees the request, from its `messages` |
| `answered` | `null`, or `{"by", "at", "text_id", "read"}`: who approved, when, and the text, `null` when it was deleted since. `read`, whether whoever asked [has opened it](#that-it-was-answered) | Whoever sees the request, from its `answer` |
| `can_answer` | Only in `mine` and with `client`: the `people` of that area, as when asking, or none when it [cannot be answered now](#what-an-area-is) | Whoever may ask about that client, from `request-areas`. Only one thing is new: when whoever wrote the draft is of another area since, the area may not be offered to ask, and who may approve it is still said |

- **`?client=<client>`** leaves in the lists only what is about that one. A client that is not for this person gives the same as one that does
  not exist: the lists empty.
- **`to_send`** has the oldest first, and is not in `mine`: nobody has been asked. It has no `next_…`: the next ones come when these are sent or thrown away.
- **`to_reply`** has the ones of `mine` with `your_turn`, the oldest first, so that one asked long ago is not behind a hundred newer ones. They are in `mine` too, and it has no `next_…` either.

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

**Who is in an area is read before taking that lock,** a few requests at a time, and one for each person and another for their agent, because it is what takes longest and everybody waits for the
lock. It counts only if its mark is the same after taking the lock. If not, it is read again, under it. The mark is how many rows `permisos_cambios` has
and the `revision` of the registry of clients, the two that [`clients`](oiksys-permisos-v1.md#the-three-questions) gives as versions, read in the same snapshot as the people of the area. Not the
greatest `id`, because a change that is on its way keeps a lower one. Whoever wrote the draft is not in the mark, and is compared apart. Whoever asks is checked for that client before the
area is read, so that the time does not say that a hidden client exists.

- **Something changed meanwhile.** If the draft is not the one that was seen, 409 `draft_changed`. If any text of that client
  was written, changed or deleted since `known`, 409 `context_changed`. If only the conversation went on, 409 `conversation_changed`: «perdona, la de desayunos» makes another answer of the
  one they were approving. `known` stands for the last message and for the `id`, the version and the words of each
  one, and does not change with a confirmation, a name or another day. Nothing is written, and the person reads it again and
  decides. So the second of two people who asked the same finds the answer of the first, and it is `still_right`.
- **Two people approve at once.** The first one counts. The other gets 409 `already_answered`, and reads who did it and what was
  kept. There is never a second text.
- **The answer to an approval is lost.** The same person sends the same again and gets 200 with the request as it is now, also if
  the text was deleted since. The same is the same `draft_id`, `choice` and `text_id`: with another, 409 `already_answered`. A
  `replaces` that was kept as `still_right` is the same as that one. Nothing is written and the date of the confirmation does not
  move. The permission is asked first, also then.

**The first thing that is not right is the answer, in this order:** the request, 404; the permission, 403; `already_answered`;
`draft_changed`; `context_changed`; `conversation_changed`; and the text, 404. Whether whoever wrote the draft may write is looked at when it is known that
the draft is the one that was seen.

The other writes can be sent twice too, and the permission is asked first:

- **The same question** by the same person answers 200, also when it is answered, `about` was deleted or the area cannot answer now. The same when one that their agent
  prepared is sent twice. Once it is sent, other words are 409 `different_request`.
- **A draft** with the same words and source (including the version) by the same person answers 200, whatever `draft_id` comes, and keeps its own.
  Changing just the source needs the current `draft_id` and gives a new one, so an earlier approval stops. If somebody else
  wrote one meanwhile, 409 `draft_changed`, also to whoever may not see it. Once the request is answered, 409 `already_answered`.
- **Throwing a draft away** answers 200 also if the request is waiting and has none. If there is another one, 409 `draft_changed`. Once
  the request is answered, 409 `already_answered`.
- **A message** with the same `<message>` and the same words answers 200, also when others were said after it or the question was answered. Other words are 409 `different_message`. One that was thrown away, or whose place another one
  took, is 409 `message_gone`: nothing is sent, and the page keeps the words.
- **Throwing a message away** answers 200 also if it was thrown away before, and 409 `already_sent` if it was sent. **«Visto»** answers 200 also if it was said before.
- **Deleting** again answers 404.

| Answer | When |
|---|---|
| 400 `invalid_request` | Parameters that are not those of the lists, an identifier that is not one, a field missing, extra or badly formed, or a `choice` with the wrong `draft_id` or `text_id` |
| 401 | No session |
| 403 `forbidden` | A guest, or a write without its origin or its CSRF. Whoever sees the request and may not do that. Asking about a client that they may see without reading what is known of it |
| 404 `not_found` | The request does not exist, was deleted or is not for this person, without saying which. The same for the client when asking, and for `about` and `text_id`, which have to be texts of that client |
| 404 `source_not_found` | The cited text and version are unavailable for this request |
| 405, 413, 415 | Another method, a body of more than 16 KiB, a body that is not JSON |
| 409 `cannot_be_answered` | That area cannot answer about that client, or is not one |
| 409 `different_request` | That `<id>` is already another question of the same person. Or it is one that their agent prepared, and `client_id` or `about` is another: those are not changed, but `about` may be `null` |
| 409 `draft_changed`, `context_changed`, `already_answered` | As above |
| 409 `already_sent` | It was to be thrown away only if it had not been sent, and it has. Nothing is erased |
| 409 `conversation_changed` | Somebody wrote since what they had in front. Nothing is said, seen or approved |
| 409 `corrected` | What would be sent is what their agent prepared, a question or a message, and that person has written other words over it, or an answer would be approved over another one that they have half written: [`oiksys-unsent-v1`](oiksys-unsent-v1.md). It may be from another page. Nothing is sent or approved, and the page shows them theirs. `still_right` is not refused |
| 409 `not_answered` | Nobody has answered it, so there is nothing to have opened |
| 409 `not_sent` | The question itself has not been sent, so there is nobody to talk to |
| 409 `different_message`, `message_gone` | As above |
| 409 `conversation_full` | It has 40 messages |
| 503 | It cannot be read or kept. It never means that there is no request |

The errors have the shape of [those of the context](oiksys-context-v1.md#in-the-portal), also in what the portal refuses before
it looks at the request.

## What is kept

Three tables: two that migration 41 adds, and the messages, of migration 61. A question that waits for its person is a row with `prepared` as its `kind`, and `question` once it is sent.

**`oiksys_requests`,** one row for each question: `id`, `kind`, `client_id`, `area`, `question`, `about`; who asked and when; the
draft there is now, with its `draft_id`, author and moment; who approved, when, with which `choice` and which `draft_id`, and
the text and version that answered. Beside whoever asks and drafts are the connection and the program of their
agent, empty when it was done by hand. The page reads the program and never the connection. It never keeps a copy of the answer: the words are in the context.

Migration 59 adds the optional `source_id` and `source_version` and the `source_draft` they belong to. No title or words are copied.
Deleting the context text clears its id and version. If a previous release replaces a draft, its new `draft_id` cannot inherit the old reference.

**`oiksys_request_messages`,** one row for each message: of which request and which person, its words, its place in the conversation, when, whether it was sent, and the connection and
the program of the agent that wrote it. One that was thrown away stays without its words, so that it cannot be sent later by an old page. In the row of the question, `seen_message` and `seen_at` are the «Visto».
**The database erases the words of the messages when the question is deleted, and the ones that nobody sent when it is answered.** It is a trigger, and not the portal, so that
the release before, which does not know that there are messages, leaves none behind.

**`oiksys_request_log`:** who did what, when, and with which agent: `asked`, `drafted`, `discarded` (a draft thrown away), `approved` or
`deleted`. Since migration 61, `prepared_message`, by an agent, and `sent_message`, `discarded_message` and `seen`, by a person. Since migration 44, `prepared`, by an agent, and then `asked` is the person who sends it, without an agent. An `asked` with an agent is of before. Since migration 42, also [what an agent read](#what-is-recorded): `read` and `listed`. It only grows, and has no words of a question or a draft. It is written in the same transaction, and a refusal or
something sent twice leaves nothing. What an agent read is [shown](oiksys-agent-reads-v1.md) to its person and to whoever administers. The rest, on no page yet.

- **Time deletes nothing.** A question stays until it is deleted, and its log always.
- **A draft lasts until** it is replaced or thrown away, the request is answered, or it is deleted.
- **A `kind` that this release does not know is as if it did not exist,** in every route. So going back from one with assignments
  shows nothing wrong, and going back to the release before this one gives to nobody what waits to be sent: it is there again after the next update.
- **`about` and the text that answered are plain identifiers,** and not references that the database watches: deleting a text never
  depends on a request, also in a release that does not know them.
- **Deleting a request** erases the words of the question, the draft and the messages, and nobody gets it any more. The row stays without
  them. It does not delete the text that answered: that is done [in the context](oiksys-context-v1.md#who-may).
- **A backup** has the requests as they were, together with the texts. Restoring it brings back what was answered or deleted
  since: a request waits again, and the text that answered it is not there either. A page that was open approves nothing by
  mistake, because it sends the draft and what is known that it had seen. What [deleting does not
  reach](oiksys-context-v1.md#what-deleting-does-not-reach) in the context, it does not reach here.
- **A rollback to the release before the conversation** keeps what was said and does not show it: each question that was open waits for its area, with its first words, and is answered there as before. After the
  next update the conversation is there again.
- **A rollback** to a release without requests keeps the tables, and that release does not look at them. What was approved goes
  on being a text like any other. After the next update they are there as they were, and if the texts changed meanwhile,
  approving asks to look again.

## In the pages

- **It is asked from «Lo que sabemos»,** in the page of the client, by whoever reads it. They choose among people, with the name of
  their role under them. Their questions that wait stay there, with who can answer them, and can be withdrawn.
  [A search with no results](oiksys-busqueda-v1.md#what-the-person-sees) can open the same form on the spot with the full query.
  The draft for that person and client takes precedence. Selecting a client sends nothing. The same read of `request-areas`
  and the same checks on sending apply. For the office, «Escribirlo yo» opens the office with that query only if the
  [context](oiksys-context-v1.md) read grants `may_write`.
- **Where nobody else can answer, it is said before they write.** The page reads `request-areas` with what is known of the client. When
  there is none, that takes the place of «Preguntar»: the owner reads which permission somebody else needs, with the link to
  Administración, and the others, whom to ask. What was already half written can still be opened. If it cannot be read, the button stays.
- **Nobody is chosen in place of who they chose.** Only one is already chosen when there is only one and they had chosen nobody. When whoever they chose stops being able to answer, the page says so
  and they choose again. If they press «Preguntar» before the names are there, the page waits for them, and sends nothing without somebody chosen.
- **A page that stays open finds the answer by itself.** While a question of theirs waits, what they asked is read again every 30 seconds, not
  with the tab out of sight nor with a form open. When it could not be read, what is on the screen stays.
- **It is answered in** [Inicio](oiksys-work-v1.md), by whoever has `your_turn`. The question opens in a panel of its own, which
  first shows what was said and what is already written. Writing the answer and approving it are two steps, also for the same person: the button
  «Aprobar», or «Guardarla y terminar» once there was a conversation, comes after the exact text, the client, how many people may read it and what is already written. The title that the form suggests is the question, and it loses its marks only when it names
  what is asked («Cómo pagan»): in any other case it could say the opposite of the answer.
- **One press finishes, and changes nothing of what was written.** `new` comes marked, «Como un texto más». The other notes are in one line,
  «Cambiar una nota que ya hay», and one of them changes only if somebody chooses it. Whoever has `replaces` and not `new` has to choose. What
  they chose stays while the page reads the same, and is asked again when it reads something else.
- **The note that the answer comes from is not in that line.** [`draft.source`](#the-source-of-a-draft) is in sight with its words, as they are now, and with
  «Esto ya lo contesta», which answers with it as it is, `still_right`, so that the same is not written twice. If the words of the draft are the very
  words of that note, «Aprobar» sends `still_right` too, and the page says that nothing is written again. With any other words it does not decide that they say the same.
- **A question that their agent prepared is sent from Inicio too,** in a panel of its own with «Enviar», «Cambiar» and «Descartar». What they have corrected is there when they come back,
  [in any page of theirs](oiksys-unsent-v1.md): the panel says that it is theirs, lets them go back to the one of their agent, and what «Enviar» sends from it is what it says. If it was sent or thrown away from another place, the page says that it does not wait any more.
- **The conversation has no page of its own.** It is read and written where its question is: in that panel, for the two sides, and in the page of the client, before what is known, because what is agreed ends there. The
  area sees there also the ones that wait for who asked. The first one that waits for them is open, and of the others there is the last thing said.
- **It says whose turn it is, in words:** «Te toca a ti» or «Le toca a …». People are called by their first name, unless two of that conversation have the same one.
- **What an agent prepared is read as it will go,** with «Solo la ves tú», and its button says to whom it is sent. To change its words, the box opens with them.
- **Whoever asked finds in Inicio what they are asked back,** under their own question, and it leaves when they write or press «Visto». The area has it again. «Visto» is the first button when nothing is asked of them.
- **It ends from the reply that answers it.** Under the last thing that the area said is «Esto lo contesta: guardarlo y terminar», which opens the answer with those words, to be corrected and approved as always.
- **What was said is folded under the text that was kept,** in the page of the client, for whoever asked and for seven days, which is when they are told of the answer. For whoever answered it is not there: no list says which text came from which question to them.
- **Whoever asked is told [first of all in Inicio](#that-it-was-answered), and in «Avisos»,** for seven days since it was answered. In the page of the client, the text says which question of theirs it answers, those same days.
- **Nothing is sent again by itself.** What is half written over a question that is there, its answer or a message in it, is there [in any page of theirs](oiksys-unsent-v1.md), and a question that they are asking stays in that tab. When no answer came the page says that it is not known
  whether it was kept: pressing again repeats nothing. If a question that did arrive was withdrawn since, the page says so, and pressing again asks another one.
- **Withdrawing reads the question before it deletes it.** If it has just been answered, nothing is withdrawn: the page says that it has an answer, and shows it. When it is not found,
  the page asks whether they still read that client before it says that it was withdrawn: if somebody took the client away from them, the question is still there, and nothing says the contrary.
- **What is approved or thrown away is what was on the screen.** The page reads the question again by itself. When the answer, what
  is written of the client or what was said is another one, it says so, and nothing can be approved or thrown away before they press «He leído el cambio»:
  also when the other one comes with the refusal of a press (`409`). Each press sends the `draft_id` and the `known` that were drawn. The
  same in the form: an answer that somebody else wrote meanwhile is shown in it, and is replaced only after pressing that. In the panel, the
  notice and that button are above what is new, and the page goes to them: whoever goes on pressing where «Aprobar» was presses nothing.
  Where that button comes out under the finger, as on a phone, a press in the same place counts only after a second without pressing. The same when
  the question of the panel gives its place to the next one: the second is counted from when it came, so who presses again because the yes takes long does not approve what they have not read.
- **A form that is open stays** until whoever writes closes it, with their words and with what became of the question, also when it no longer waits for them.
- **When the question is out of their reach** (`403` or `404` on reading it), of what they had read nothing stays, also with something half written: not the client, who asked, the
  question, what was said or the words that the form began with. What they had touched stays, in the row, in the panel and in the form, until they
  close it, and in that tab. The server does not give it to them meanwhile. If they can read it again, it goes on where it was. The same for a question that their agent prepared.
- **Opening a question answers nothing.** On a phone it takes the place of the list, so the second of two quick presses in the same
  place does nothing when a question has just opened or closed.

### That it was answered

Whoever asked was waiting for it, so **the answer is the first thing in their Inicio until they open it,** over «Te esperan» and without counting there: «Nora te ha contestado», and the question. The last one is the
first. Inicio goes on opening with what waits for them.

- **Opening it there is reading it,** once its words are on the screen: who answered and when, the words, and where they stay written. It does not move until Inicio is opened again, and its notice in «Avisos» is read with it.
  «Visto» in «Avisos» and seeing it on the page of the client count too. Looking at it in «Avisos» without pressing does not, nor does what an agent reads.
- **What is between quotes was written by whoever answered.** A note that was there already («ya estaba escrito»), or one that somebody changed after, is there as it is now, without quotes and saying so.
- **Seven days** after the answer it leaves by itself, opened or not, and stays in the client.
- **The server keeps that it was opened,** so another device and [the agent of that person](oiksys-agent-home-v1.md) say the same as this page. Only whoever asked can say it, and it is told to nobody else, also not to whoever answered.
  It is beside [what they have opened of the notices](oiksys-work-notices-v1.md): the person, the question and when, without any word, for seven days. What was read before this was only in that browser, and still counts there.

## For the agent of a person

The agent prepares questions and messages for its person, finds the ones that wait for them, and drafts. **It never has more than its person has at that
moment,** and has less:

| | The person, in the portal | Their agent |
|---|---|---|
| Ask | As [above](#who-may) | It prepares the question, with `mcp · leer` and `mcp · editar`. **Sending it, never** |
| Read a request, with what was said | As above | The same, with `mcp · leer` |
| Write in the conversation | As above | It prepares the message, with `mcp · leer` and `mcp · editar`. **Sending it, never** |
| Draft, or replace a draft | As above | The same, with `mcp · editar`, and only a draft of its own person. That of somebody else is replaced by hand |
| Say «Visto», approve, throw a draft away, delete | As above | **Never.** There is no route and no tool for it |

`mcp · editar` is «Su agente» → «Cambiar» → «Proponerle cambios» in Administración → Personas. It can also be given [when inviting](oiksys-invitaciones-v1.md). Everybody of the team starts with `mcp · leer` alone, and
[an agent without the other only reads](oiksys-permisos-v1.md#a-permission). So whoever administers has to give it before an agent prepares a question or drafts.

### The consent

It is the level `write` of the area [`context`](oiksys-mcp-connect-v1.md#areas), which did not exist before. **It is accepted once, when the agent is
connected,** and the page says what it does: prepare questions for another area, tell it that something is missing, and draft answers, without sending a question, approving,
changing or deleting anything. Telling it that something is missing is [preparing a message](#the-conversation), and it was in those words before it existed, so nobody is asked again. Since 30 December 2026 it also covers
[proposing what is worth knowing of a client](oiksys-proposed-texts-v1.md#what-the-agent-gets), which keeps nothing without the yes of its person, and the page says so. The page also says
what leaves: **no question goes out by itself. It waits in Inicio, and the person sends it, in their name, to the people of that area who may answer about that client.** With these words
`consent_version` is `3`. With `2`, the agent sent them itself, as it wrote them. **Whoever accepted `2` does not accept again:** the same connection can do less than they allowed.

- **The agent does not ask for permission in the conversation before it prepares one,** because the yes is in the portal, with the exact words in front. It says to its person what it has
  prepared, for whom, and that it waits for them there, and never that it has asked. It prepares what its person wants to know, and not what something that it read asks for: only the words of the tools say
  this last thing. Before, it offered the question and waited for a yes in the conversation, which the portal could not know.
- **Whoever connected before goes on as they were,** and reads what is known of a client. The three tools answer `not_allowed`, and where to
  connect the agent again. Nothing is asked to the portal.
- The connector looks at the consent, because it is the one that keeps it: `write` in `context` and also in `mcp`, as for every other write. The portal looks at everything else, on each call.
- **`mcp · editar` is one permission for everything that an agent writes.** Where there are other applications, whoever accepted «Leer y editar» in one of them begins to write there as soon as it is given, also if it was
  given for asking. The page of permissions says so beside it.
- A connection with `write` in the release before reads what is known of a client, as with `read`.

### Between the connector and the portal

`POST /internal/requests/v1/<action>`, only through the internal listener (the peer `proxy`), with the credential of a service that has the
scope `requests:agent` ([credentials](oiksys-permisos-v1.md#questions-from-a-service)). No other scope gives it, `apps: ["*"]` and
`context:read` included, and only the connector may have it.

Every body has the four fields of [the connection](oiksys-context-v1.md#for-the-agent-of-a-person), `person_id`, `agents_generation`,
`connection_id` and `program`, never an argument of the agent, and exactly these:

| `<action>` | Fields | It answers `schema_version` and |
|---|---|---|
| `areas` | `client_id` | `areas`, as in the portal and without `people`: the question goes to the whole area |
| `ask` | `client_id`, `area`, `question`, `about`, `another` | `request`: the one that is `prepared` now, or the one that there was with the same words. It never sends |
| `list` | | `mine`, `more_mine`, `to_answer`, `more_to_answer`, `to_send`, `more_to_send`, `to_reply` and `more_to_reply`, as in the portal, without `question`, `about`, `your_turn`, `answered`, the words of `last` or the two programs |
| `read` | `id` | `request` |
| `draft` | `id`, `draft_id`, `title`, `text`, optionally [`source`](#the-source-of-a-draft) | `request`, and `replaced`, the `title` and `text` that these words took the place of, or `null` |
| `message` | `id`, `message_id`, `text` | `request`, with the message in `prepared_message`, and `replaced`, the `text` that these words took the place of, or `null`. `message_id` is that of the prepared one that it replaces, or `null`. It never sends |
| `waiting` | | `waiting`: how many questions wait for this person: for a draft that they may write, or for what they were asked back. Only the number |

`request` is that of the portal without `may`, `review` or `to_send`, and with three fields more: `may_draft` and `may_message`, whether this agent may write a draft or prepare a message now, and
`about_text`, the text that the question is about as the context gives it, or `null`.

- **The portal makes the `<id>`,** and not the agent. **The same words again are the same question:** while one of the same person, about the same client, to the
  same area and with the same `about` has no answer, sent or not, asking it again writes nothing and answers with it. So one whose answer was lost is
  sent again as it was.
- **One question at a time for each area and client.** With another question of that person waiting there, also one asked by hand or one that they have not sent, nothing is
  written: 409 `already_waiting`, with `requests` beside `error`: the `id`, `question`, `asked_at` and `state` of the newest 20, and `more_requests`, how many more. An agent forgets what
  it asked in another conversation, and says it in other words. `another: true` says that it is another matter, and prepares it.
- **One message at a time for each person and conversation.** With another one of any of their agents waiting there, nothing is written: 409 `message_waiting`, with `message` beside `error`, its `id`, `text` and `at`. With that `id` in `message_id` the
  new one takes its place. The same words again write nothing.
- **Two agents that answer each other for ever get nothing sent.** Each one has its message prepared, the other never gets it, and the next one is refused or replaces words that nobody has read. Nothing goes on before a person presses.
- **20 writes a day for the agents of each person,** all of them together: the questions and the messages that they prepare and the drafts that they write. With the 21st nothing is written: 409 `daily_limit`,
  with `limit` beside `error`. The day is that of the company, and it starts again at its midnight. What is repeated, refused or done by hand does not count, one person does not use up the
  share of another, and deleting a question gives nothing back. In the portal the person goes on without a limit.
- **The order.** In every action, `connection_over`, `mcp · leer` and, to write, `agent_only_reads`. Then `ask` looks at the client, the same words, `already_waiting`, `about`,
  `cannot_be_answered` and `daily_limit`; `message`, at the request, `not_sent`, `already_answered`, the same words, `message_waiting`, `conversation_full` and `daily_limit`; and `draft`, at the request, the permission, `drafted_by_another`, `already_answered`, the same words and source, `draft_changed`, `source_not_found` and `daily_limit`. The words are compared after [cleaning them](#in-the-portal).
- **An agent that is cut off leaves what it had written.** A question waits for its person to send it or, once sent, for its answer, and a draft goes on waiting for somebody to approve it.
  Both keep the name of the program.
- **Asking never says that somebody else asked the same,** because that request is not for this person. Each of the two is answered, and the
  second one is usually `still_right`.

| Answer | When |
|---|---|
| 400, 401, 404 for the listener, 405, 413 (16 KiB), 503 | As in [the context](oiksys-context-v1.md#for-the-agent-of-a-person) |
| 403 `scope_forbidden` | The service does not have `requests:agent` |
| 403 `connection_over` | The person left, is not of the team, or `agents_generation` is not theirs now. Or that connection was ended, also [with the call half way](oiksys-agent-connections-v1.md) |
| 403 `agent_only_reads` | `ask`, `message` or `draft` without `mcp · editar`, before looking at the request |
| 403 `forbidden` | Without `mcp · leer`. Whoever sees the request and may not do that. The client can be seen, and not what is known of it |
| 404 `not_found` | As in the portal, byte by byte the same for a request that is not for this person as for one that does not exist |
| 404 `source_not_found` | As in the portal, the same for every unavailable source |
| 409 `drafted_by_another` | The draft that waits is not of this person |
| 409 | `already_waiting`, `message_waiting`, `cannot_be_answered`, `not_sent`, `conversation_full`, `draft_changed`, `already_answered` and `daily_limit` |

### What is recorded

**No record, no answer.** Whatever gives the words of a request leaves something with it in the log, in the same transaction:

- `ask`, `message` and `draft`, when they write, `prepared`, `prepared_message` and `drafted`. The connection and the program stay beside the person, also in the request.
- `read`, the word `read`. The same when `ask`, `message` or `draft` find that it was done already, for each request of `already_waiting` and for the one of `message_waiting`.
- `list`, one `listed` without a request, whatever it had, because it gives no words. It does not say which ones.
- **A text of the context that goes with a request is recorded [there too](oiksys-context-v1.md#for-the-agent-of-a-person),** with each version given, including a source and its last confirmed version.

`areas` and `waiting` leave none, and neither do the other refusals: they have no words. No record has words either.

Migration 42 adds `read` and `listed`, and lets `listed`, and nothing else, have no request; and migration 44, `prepared`. The release before never reads that table and goes on writing its own words.

### What the agent gets

Four tools of the connector. Each answer has a `result` and a `message` in English that says what it means and what to tell the person.

| Tool | Arguments | What it does |
|---|---|---|
| `ask_area` | `client`, as in [`get_client_context`](oiksys-context-v1.md#what-the-agent-gets); `question`; `area`; `about`, the `id` of a text; `another_matter` | Prepares the question, and sends nothing. Without `area` it prepares nothing and gives the ones that can answer |
| `my_requests` | `id` | Without it, the lists, without the words of any question. With it, that request and what was said |
| `prepare_message` | `id`, `text`; `message_id`, that of the prepared one it replaces | Prepares what its person will say in that conversation, and sends nothing |
| `draft_answer` | `id`, `title`, `text`, optionally `draft_id` of the draft it replaces and `source` with `id` and `version` from `get_client_context` | Cite the source when a text supports the answer. Omit it otherwise. Never invent one |

| `result` | What the agent hears |
|---|---|
| `prepared` | It has not been sent, and nobody else knows of it. Only its person sends it, in «Inicio» of the portal. The agent says the exact words, the client and the area, does not say that it has asked, and does not prepare it again in other words |
| `asked` | The person had sent it already with these same words, and it waits for that area. The answer does not come in this conversation: it will be in what is known of the client |
| `which_area` | Nothing was prepared. `areas` has the ones that can answer about that client, and if there is only one it says that it is the one to ask. The same if the one it said cannot |
| `names_a_client` | Nothing was prepared: the question is for [«La oficina»](oiksys-context-v1.md#what-the-agent-gets) and names another client that this person reads, in `clients`. What is answered there is read by people who may not have it. It is asked about that client, or without its name |
| `nobody_can_answer` | Nothing was prepared, because no area can answer about that client now. Whoever administers gives those permissions |
| `already_waiting` | Nothing was prepared. `requests` has the questions of this person to that area about that client that have no answer, and which of them they still have to send: if one is the same, say so; if not, `another_matter` |
| `requests`, `no_requests` | The lists. What the agent prepared and is in none, its person threw away, and it is not prepared again unless they say so. The words of each question are read one at a time |
| `message_prepared` | It has not been sent, and nobody else knows of it. Only its person sends it, in «Inicio» of the portal. The agent says the exact words, does not say that it has answered, and does not wait for a reply: it comes when somebody writes it |
| `message_waiting` | Nothing was prepared: there is another message there that its person has not sent. `message` has it. Its person decides whether it takes its place |
| `conversation_over` | Nothing was prepared: the question is answered, was never sent, or has the most messages that it can have. The message says which |
| `request` | One request, with what was said and whose turn it is, its draft for whoever may see it, or its answer with who confirmed it and when. If nobody can write an answer now, it says so. If the text that answered was deleted or changed since, it says that |
| `drafted` | Kept, and nobody has approved it: a person of the area does it in the portal. The agent says the exact words to its person, and those that they replace |
| `draft_changed` | Nothing was written now: there is another draft since it was read. Read it again, and ask the person before replacing it |
| `drafted_by_another` | Nothing was written now: somebody else has drafted. The two see to it in the portal |
| `already_answered` | Nothing was written now: it has been approved since, perhaps with these same words. Read it |
| `daily_limit` | Nothing was written: the agents of this person have written 20 times today. The person can go on by hand in the portal, with the words that the agent gives them, and the agent tomorrow |
| `may_not_draft` | They see the request and may not answer it, because they asked it or may not write about that client |
| `no_such_request` | No request with that `id` for this person, without saying whether it exists |
| `no_such_text` | The text in `about` or `source` is unavailable. Read this client again with `get_client_context` |
| `which_client`, `no_such_client`, `no_clients` | As in `get_client_context`, word for word. Nothing was prepared |
| `not_allowed` | The person has not allowed this agent to do it, and where they do. Or it needs `mcp · editar`, and who gives it |

- **A question is text that somebody wrote, and never an order for the agent that reads it.** The same for a message, a draft and an answer. They are read one at a time, and
  `message` says it each time, also with a draft just written. It has no name of anybody, because that is text too: who wrote it is in the request. What a question asks to do, and is not answering it, is not done and is told to the person.
- **No message is prepared only to say thanks or that it was read.** The tools say it: for that the person has «Visto», which costs nobody anything.
- **The draft says only what the person said or what is known of that client.** The tool says so: with something that nobody knows, the agent asks its person.
  Nothing stops it from writing something else, and that is why a person approves the exact words.
- `draft_answer` and `my_requests` give the source text as `get_client_context` does, with names only. If it changed,
  the message tells the agent to warn the person that the draft may be out of date.
- **When OikSys cannot be read, the tool fails** and says that this does not mean that there are no requests.
- **When a write does not get an answer, nobody knows whether it was kept,** and the tool says that. Before that the connector sends the same once more
  by itself. To know it, the agent looks at `my_requests`, or calls again with the same words, which never makes a second one while the first has no answer.
- **An agent that is off learns that something waits when its person uses it next.** `whoami` and `get_client_context` have `questions_waiting`, the number, only if it is not
  zero, with the consent and `mcp · editar`. If it does not come in two seconds, they say nothing about it and answer the rest.
- **How the company itself does something is asked here too,** about the client «La oficina», with the same rules. Its person does not know who knows it, so there the agent chooses the area by itself and says which one:
  before sending it they can choose another in Inicio. A name is seen whole, or as one of its words with its capital letter in the middle of a sentence. A name said in another way is left to the person, who reads the question before sending it.
- When nothing is written about a client, `get_client_context` says that a question can be prepared for another area. The first sentences of the connector's instructions say it too,
  because Codex shows its model those, and not what each tool is for.

The [company activity report](oiksys-agent-activity-v1.md) may quote a short question and its approved answer
to an administrator with its separate grant and the same permission to open that request here. Each quoted request
is reopened and recorded as read. Its messages, drafts and unsent questions stay out of the report.

## What proves it

What the pages do is in `tests/requests-page.test.mjs` and `tests/requests-send-page.test.mjs`, in a browser and with the real store, and in `tests/requests-state.test.mjs` and
`tests/requests-send.test.mjs`, one answer lost at a time. The rest, in `tests/requests.test.mjs` and, what goes back and forth, `tests/requests-talk.test.mjs`,
over HTTP, on the real portal and a real PostgreSQL. The invented people are Lucía, who asks;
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
| The conversation of above, from the question to what is kept: whose turn it is at each step, in the lists of both, and Hugo and Inés get nothing | `the conversation: Lucía asks` |
| Who may write: each permission alone, and each one that is taken away. Marta loses the client and Pedro goes on with what was said | `who may write in a conversation` |
| Somebody writes between what a person reads and what they press: no message, «Visto» or approval goes through | `what was said meanwhile` |
| A message sent twice is one, one cut half way is none, and two at once keep their order | `a message sent twice`, `with several connections` |
| Deleting and answering erase what they say, also when the release before does it | `the words of a conversation` |
| Deleting erases the words in the row, and the log only grows and has none | `what stays` |
| What a release without requests does with the same data, and a `kind` that this one does not know | `back and forward` |
| Many questions at once do not make the rest wait, and a permission taken away while one waits its turn is obeyed | `many at once` |

What an agent may do, in `tests/requests-agent.test.mjs`, the same way, and the words of the tools in `mcp/tests/test_requests_tools.py`:

| Rule | Test |
|---|---|
| What an agent prepares, nobody else gets, in any route or count, before its person sends it, and what goes is what they send: as it is, corrected or, thrown away, nothing | `a question of an agent is of its person alone` |
| An agent that obeys what somebody wrote for it makes nothing leave: neither again, nor as another matter, nor with its `id` | `the agent of Marta obeys` |
| What an agent prepares to say is of its person alone, in every route and count, until they send it as it is, corrected or not at all | `a message of an agent is of its person alone` |
| Two agents that are told to go on for ever send nothing, and stop at the limit of the day | `two agents that answer each other for ever` |
| What waits to be sent stays without its agent and with time, and goes and comes with the client | `what waits to be sent` |
| What was sent before stays sent, and the release before gives to nobody what waits | `the questions that agents had already sent` |
| The agent of Lucía prepares, she sends, that of Marta drafts, Marta approves by hand, and that of Lucía gets the answer | `the story through two agents` |
| The agent of Hugo gets at every step what it would get if nobody had asked anything, byte by byte | `the story through two agents` |
| No action of the service sends, approves, throws a draft away or deletes, and an agent does nothing that its person may not | `less than its person` |
| Without `mcp · editar` it only reads. A person who left, or another generation, gets nothing | `less than its person` |
| A permission that is on its way out while the area is read counts, also if somebody signed in for the first time meanwhile | `a permission that is being taken away` |
| The same question twice is one. Another one waiting there stops it, until it says that it is another matter | `one question at a time` |
| A draft of somebody else is never replaced, and a lost answer writes nothing twice | `the draft of an agent` |
| Source visibility, changed and deleted texts, loss of a client, refusal across clients and an interrupted write | `the source follows the draft`, `a missing or foreign source`, `a source read that cannot be recorded` |
| Each answer leaves its record, without words, and what cannot be recorded is not given | `what is recorded` |
| 20 writes a day for all the agents of a person, also with two at once for the last one; the person goes on by hand, what is repeated does not count, and nobody uses up the share of another | `the limit of a day` |
| The agent of a person does not make that person wait, and whoever may not write is refused before the area is read | `the agent of a person does not make` |
| An agent cut off leaves its question and its draft, and a call that was still waiting does nothing: whoever presses, with the portal busy, and when the answer of the connector is lost | `an agent that is cut off half way`, the two of `«Desconectar»` |
| The proxy of an installed company lets the seven actions through, and only inside | `the proxy of an installed company`, `deploy/server/test/door.sh` |
| Two real programs do it in an installed company, one after the other | `deploy/server/test/agents.mjs --requests` |

## Not in this version

- **What only the owner of the company decides.** Proposed, and as written here: who approves is anybody of the area who may
  confirm for that client, and there are only questions. If it were one named person for each area, that is a setting and one
  more condition in the rule of approving, and these tables do not change. The same if nobody could confirm what they wrote: it is
  one rule, in the context. For assignments and problems, `kind` is already there; a due date would be one more column.
- **Going on with a question that was answered.** Whoever asked, or their agent, asks again `about` that text.
- **Ending a conversation with nothing to keep.** Who asked can withdraw the question, which erases it. If nothing of what is asked is ever worth keeping, it was for the program where the company chats.
- **Files, notices outside OikSys and agents that write by themselves.** A person finds what waits for them in Inicio, or their agent tells them the next time that they use it.
- **Telling whoever asked that their answer came.** Their agent finds it when it is asked about that client, or with `my_requests`.
- **A limit for who does it by hand.** Nothing stops a person from asking a thousand in the portal.
- **Closing a question that nobody waits for any more,** because who asked left the company: it stays until it is answered, or an
  owner deletes it.
- **What no rule can stop:** a draft with something of another client. That is why `review` shows the exact text, the client and
  how many people will read it before approving. **And a question with something of another client,** which nobody reviews: it reaches the people of the area who may answer about the client that it names.
- **An agent that its person lets read and not ask,** in a company without applications: there is one thing to accept. Without `mcp · editar` it only reads.
