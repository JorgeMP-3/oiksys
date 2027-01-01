# A change that an agent prepares and its person decides · oiksys.proposals.v1

A connected agent can leave a change **prepared** in any program that declares it. Its person reads in Inicio
everything that is going to be done and says yes **once**. OikSys then does it, piece by piece, and finishes what
was cut without asking again. An agent never says yes, by any way.

**State:** Tareas 1.11.1 offers copying a piece with its steps, [saying when it was already copied](#the-same-copy-again), and [finishing tasks or handing them over](#finishing-tasks-and-handing-them-over); 1.18.0, [another day for them](#another-day); 1.16.0, [giving somebody a new one](#giving-somebody-a-task). Citas 1.4.0 offers [moving an appointment](#moving-an-appointment), and 1.10.0, [making one](#making-an-appointment). (T) marks what a test proves, in
`tests/proposals-company.test.mjs` unless another one is named.

## 1. The card

A program describes each change in the `agent_operations` of its [manifest](oiksys-modulo-v1.md), beside its
[reads](oiksys-app-reads-v1.md#declarations), with `tipo: "accion"`. The first one copies a piece of Plane, with its
steps, to other clients:

```json
{
  "id": "plane-tasks.copy", "version": "1", "dueno": "plane-tasks", "tipo": "accion",
  "purpose": "Preparar copias de una pieza para otros clientes",
  "permisos": ["plane-tasks:crear"], "por_cliente": true, "datos_personales": true,
  "input": {
    "item": { "type": "project-item", "action": "leer" },
    "copies": { "type": "list", "maxItems": 10, "fields": {
      "client": { "type": "client", "action": "crear" },
      "title": { "type": "string", "maxLength": 255, "optional": true },
      "due": { "type": "date", "optional": true },
      "replace": { "type": "list", "maxItems": 5, "optional": true, "fields": {
        "text": { "type": "string", "maxLength": 200, "optional": true, "help": "The words to change, exactly as they are in the piece. Leave it out to change its only price, whatever it is now" },
        "with": { "type": "string", "maxLength": 200 }
      } }
    } }
  },
  "prepare": "/api/tareas/v1/propuesta", "do": "/api/tareas/v1/aprobada", "check": "/api/tareas/v1/hecha",
  "leaves": true, "undo": false,
  "shows": ["title", "who", "due", "labels", "text"], "maxItems": 40,
  "salida": {
    "prepare": [
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", "accion": "leer", "query": "expand=labels&fields=id,name,description_html,labels,assignees,parent" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", "accion": "leer", "query": "per_page=250&order_by=sequence_id&fields=id,name,parent,assignees,sequence_id&cursor=250:{n}:0" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/project-members-lite/", "accion": "leer", "query": "per_page=1000" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/labels/", "accion": "crear", "query": "per_page=1000" }
    ],
    "do": [
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", "accion": "leer", "query": "expand=labels&fields=id,name,description_html,labels,assignees,parent" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", "accion": "leer", "query": "per_page=250&order_by=sequence_id&fields=id,name,parent,assignees,sequence_id&cursor=250:{n}:0" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/project-members-lite/", "accion": "leer", "query": "per_page=1000" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/labels/", "accion": "crear", "query": "per_page=1000" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", "accion": "leer", "query": "external_source=oiksys&external_id={id}&fields=id" },
      { "metodo": "GET", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", "accion": "leer", "query": "fields=id,assignees" },
      { "metodo": "POST", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/", "campos": ["name", "description_html", "target_date", "labels", "assignees", "parent", "external_source", "external_id"] },
      { "metodo": "PATCH", "ruta": "/api/v1/workspaces/{espacio}/projects/{proyecto}/work-items/*/", "campos": ["assignees"] }
    ]
  }
}
```

| Field | What it says |
|---|---|
| `id`, `version`, `dueno`, `por_cliente`, `datos_personales` | As in a read. `purpose` is what the person allows in «Mi perfil» |
| `permisos` | Exactly one action of the program, and never `leer`. The program also has to have `leer` |
| `input` | What the agent says, and nothing else is accepted. Below |
| `prepare`, `do`, `check` | Three different addresses of the program: it says what would be done, it does one piece, and it says what became of it |
| `leaves` | Whether it goes to a program outside the company. With `true` the program needs a [way out](oiksys-way-out-v1.md) with personal keys, and `salida` |
| `undo` | `false`: OikSys cannot undo it, and the person reads that before the yes. No other value is accepted yet |
| `shows` | What the person sees of each thing before the yes: `title`, always, and `who`, `due`, `labels` and `text`. They are all that is going to be written: in `text`, where each link leads and who each mention is, and no character that a screen does not draw |
| `maxItems` | The most things that one yes can do, up to 40 |
| `salida` | Everything that can leave. `prepare` only has GETs. `do` also has the changes, with the fields that each one may carry. Each route is one of `servidor.salida`, with its action or some of its fields. `query` is the whole query: only `{n}`, a page, and `{id}`, the identifier of something OikSys created, are filled in |

**The input.** From 1 to 12 names, each with a `type`. `string` has `maxLength`, up to 2048. `date` is YYYY-MM-DD.
`list` has `maxItems`, up to 40, and its own `fields`, with two lists at most one inside the other. `client`, the
name or the identifier of a client, and `project-item`, the identifier of a task as a read gives it, have `action`:
the permission that the person needs there, `leer` or the one of the change. At least one of the two is needed, and
neither can be optional. `person` is somebody of the company, by the name that the person says, who has to reach the clients named in the
same fields: it needs a `client` or a `project-item` beside it. With `optional: true`, that is not accepted inside a `list` nor in a program that writes to people, a change without that name is [for whoever asks](#for-oneself). In the rest, `optional: true` says that it may be missing. `help`, up to 200 characters, tells the agent what a name alone does not say.
Whoever installs reads it too.

`review-app`, `add-app` and `update-app` show all of it before asking. Each change gets its random identifier in
`read_instances`, as the reads do, so a package that alters the card starts again without anybody's consent.

### A personal change

An action with `por_cliente: false` is of a person and of no client. For the portal that is enough for three things: its only part has `client: null`, the `text` is the one of its person, who sends it whole with the yes, corrected or not, and **it is asked for once**: a stopped or interrupted attempt only asks for the receipt. In the record, [only its person has it](oiksys-agent-reads-v1.md#what-is-only-of-its-person). There are four kinds: `mail.reply@1`, [`mail.write@1`](oiksys-mail-v1.md#writing-first), whose part has `letter` in the place of `reply`, the ones of a [program with an MCP](oiksys-outside-mcp-v1.md#6-the-yes-and-writing-once), whose part has `message: {program, account, place, where, everybody}`, and a [message to somebody of the company](oiksys-telegram-v1.md#5-a-message-to-somebody-of-the-company) by its bot, whose `message` also has `from`, the name that it says it is from. In that one the portal looks for the name that the agent gave, as [here](#2-consent-and-preparation), and who is written to is in the record.

### A personal reply

This is [mail.reply@1](oiksys-mail-v1.md#preparing-a-reply). It requires `servidor.correo`, leaves through the mail service, has no `salida` or project, and takes exactly two strings, `ref` and `text`. It needs no client permission. It needs both mail permissions (`leer` and `responder`), a writing agent and both original grants. A fresh grant cannot revive a draft. It has one part, with `client: null`, `reply: {from, to, check, received_at, answered, answered_at, ready}` and the complete text. The agent gets the name of the operation as subject, an empty client list and `answered: true` if [that letter was already answered](oiksys-mail-v1.md#preparing-a-reply).

`reply.received_at` is the original message's arrival in UTC. It is included in `seen` and the seal. The proposal's own `at` is when the agent prepared the answer. Older proposals without an arrival time have `received_at: null` and `ready: false`. Their drafts can be discarded but cannot be approved.

## 2. Consent and preparation

In «Mi perfil» each change has its own switch on each connection, and starts off. The agent needs the
connection to be able to write, and its person `mcp · leer`, `mcp · editar`, `clientes · leer`, and in each client
that is named, `leer` and the action that the card asks for there.

The agent finds it in the `changes` of [`list_app_reads`](oiksys-app-reads-v1.md), with its `purpose`, the name of the program and
its `input`, and calls `prepare_change(operation, input)` once with everything its person asked for. The connector posts to
`/internal/proposals/v1/prepare`, with `apps:propose`, the four fields of the connection, `operation` and `input`. The portal looks
for each client among the ones that this person has there now. Whole words of its name are enough when they are of only one of them, because
the person reads the whole name before the yes: «Benimar». A client that does not exist, one that they do not have and a name
that fits two give the same 404, and so does a task of a project that they do not have (T).

Then it posts `{"input"}` to `prepare` of the program, with the [pass of an agent](oiksys-identity-v1.md#the-pass) that says the
operation. In that input each client and each person is already its identifier, or null for a name of a person that is of nobody. The program says
what is wrong with everything else first, and with a person last, as `cannot_receive`: so nothing that it says of a task depends on the name. `/me` gives for that pass only the clients that were named. The
program reads what there is **now** and answers what would be done. What the agent says of a task is never shown as if it was so.

```json
{ "operation": "plane-tasks.copy@1", "subject": "Cartel de otoño", "parts": [ {
  "client": { "id": "cl_…" }, "do": { },
  "items": [ { "title": "Diseño · Cartel de otoño", "who": [{ "name": "Nora", "person": "…" }], "due": null, "labels": [], "seal": { } } ],
  "text": "…",
  "without": [ { "kind": "person", "name": "Leo", "item": 1 }, { "kind": "label", "name": "Urgente" }, { "kind": "pictures", "count": 2 } ]
} ] }
```

A **part** is what is done in one go, in one client. `do` and `seal` are of the program: the portal keeps them and
gives them back as they were. `seal` says what each thing has to be, so that the program and its way out can tell
whether it is still what was seen. `without` says what does not go: `person`, `label`, `pictures`, `mentions` and `links`.
`was`, only when the day is what changes, is the day that it has now, or null, and `due` the new one. It is from 1 January 2027: a portal of before does not take it, so OikSys is updated before the program.
`notes`, that a thing may have, is up to three sentences of the program that its person should read before the yes: «Es de varias personas».
In `who`, `name` is how the program calls that person and `person` is who they are in OikSys, or null when it does not know. When the
input names people, each part also has `people`, the identifiers of the ones that it is for, only among the ones that were named for that client.

The agent gets `{"result": "prepared", "id", "operation", "subject", "things", "until", "clients": [{"name", "things", "without"}]}`. With `id` it can [change it or take it back](#changing-it-and-taking-it-back). There
`without` is only yes or no: who does not go, by name, is for its person, and so are the `notes`.

**A name of a person.** Accents and capitals do not matter, and whole words of a name are enough when they are of only one person of the
company: «Lucía». The whole name is read before the yes. A name is of nobody, with one same 404, `no_person`, when it is of the person who asks, unless the card lets it be [for oneself](#for-oneself), when
somebody else is called the same or would look the same on a screen (an accent, a letter of another alphabet, a character that is not seen),
or when that person does not reach the client in that program. The limits of lists, and then what is asked for, are looked at before any name: their refusals are
the same whoever is named, and nothing is counted. Only when all of that is right a name is said to be of nobody, and then each one counts: six in one call are six. A right one
never does, whatever its answer is. After five in ten minutes that connection gets 429 `too_many_names`, also for a right one. Only an identifier, the person, the connection and the time are kept.
If somebody is called another way, or another person comes to look the same, a list that waits is not shown any more (T, `tests/proposals-tasks.test.mjs`).

#### Whom they can name instead

A no to a person is not the end of it: with `no_person` and with `cannot_receive` the answer has `instead`, one for each client where somebody cannot be given it.

`"instead": [{"client": "Cocinas Brizal", "names": ["Nora Campos"], "administer": ["Marta Roble"], "more": 0}]`

- **Only [colleagues who see that client](oiksys-context-v1.md#who-else-sees-a-client), told to somebody who sees the same,** in the same form. Whoever asks and does not read what is known of the client gets no `instead`,
  and neither does an agent that its person has not allowed to read it (the [area `context`](oiksys-mcp-connect-v1.md#areas)). The refusal is written down as always, without the names that were told.
- Count only colleagues who can receive the task now. The program includes them in `able` and they still have access to that client in the program.
  Suggest only names that identify a single person. Include the rest in `more`, along with those beyond the first 20 names.
- Optional `same_name` counts those **within** `more` who share a usable name with another eligible colleague on this client.
  For two colleagues called Nora Campos and nobody else, both name lists are empty, `more` is 2 and `same_name` is 2.
  The agent explains that the names coincide. The person can choose in «Tareas» if the names there differ.
  Otherwise the names in OikSys need to be distinct, for example with a second surname. No address or identifier is given.
- It is the same whatever name was refused, so it does not say which of the reasons of `no_person` it was. What is asked for, the limits and the names that count are as before.
- Only two empty name lists **and** `more: 0` mean that nobody else can. Without `instead` it is unknown.
- The portal checks permissions and the connection again after the program answers. Losing the client or ending the connection gives 404 `not_found` without names, even if the requested name matched nobody.

The program says it beside its refusal, only when a list is prepared: `{"error": {"code": "cannot_receive"}, "able": [{"client": {"id": "cl_…"}, "people": ["<uuid>"]}]}`, with a client only if
it was named, and up to 500 people in each. Those identifiers do not go out of the portal. What is not like that counts as not said. (T, `tests/give-a-task.test.mjs`, `tests/proposals-tasks.test.mjs`.)

| It answers | When |
|---|---|
| 400 `invalid_request`, with `field` | The input is not the one of the card. `field` says where: `copies.0.due` |
| 404 `not_found` | The consent is not there, or a client or a person that was named is of nobody, of two or out of the reach of this person. It never says which. A person, only once the limits and the rest of the change have been looked at: with `reason: "no_person"` the client and everything else are right, and whether that name is of nobody, of two, of whoever asks or of somebody who does not reach that client is not said (T, `tests/give-a-task.test.mjs`). With [`instead`](#whom-they-can-name-instead) |
| 404 `not_found`, with `reason: "not_allowed"`, `app` and `purpose` | «Permitir» is all that is missing: the line of this change, or the one to read letters for the change that needs it. They are the names that [the list of this agent](oiksys-app-reads-v1.md) already gives in `not_allowed`, by the same rule. It is looked at before any name of the input, so it says nothing of them. With the permission missing too, or the program turned off, it is the 404 without a reason |
| 409 `refused`, with `reason` | It cannot be done like that, and the clients were right. `no_project` and `no_permission`, with the `client`, that this person sees, and `too_many` are of the portal. Tareas has `no_kinds` and `kinds_unreadable`, when the company [has not said its kinds of piece](oiksys-plane-tasks-v1.md#the-kinds-of-piece) or the file cannot be read, `not_theirs`, of a task of somebody else or that is not there, `same_title`, when [another open one is called the same](#giving-somebody-a-task), `same_client`, `repeated`, `is_over`, `only_inside`, `shared`, `cannot_receive`, `is_a_step`, `outside`, `text_missing`, `text_split`, `price_missing`, `price_several`, `no_key` and those of [creating](oiksys-plane-tasks-v1.md#how-to-ask-for-it). The mail has [its own](oiksys-mail-v1.md#writing-first), and `sending_off`, when only the reading is connected. `cannot_receive` comes with [`instead`](#whom-they-can-name-instead) |
| 409 `already_proposed` | The same change waits for a yes, or is being done, also with its clients or tasks in another order |
| 409 `program_off` | The company has the program [turned off for agents](oiksys-app-reads-v1.md#company-switches). Only for whoever could do it: the permission, the client and the consent are looked at first (T) |
| 429 `proposal_limit`, with `reason` | A list waits for 24 hours, and there is an end to how many. `waiting_agent`: ten of this connection wait for a yes. `waiting`: fifteen of this person, of all their agents. Both with the number in `waiting`, and deciding one makes room. `day`: this connection has prepared forty today, or all of the person eighty, or it is the limit of the ones that a program refuses. `one_at_a_time`: another one of this person is being prepared at this moment. It is of the person themselves, so their agent tells them which one it is |
| 429 `too_many_names` | Five names of people that were of nobody, in ten minutes, from this connection |
| 429 `try_later` | The program outside, or its way out, admits no more from an agent in this minute |

**A refusal of a program says something of what is there,** such as whether some words are in a piece. So an agent has fewer in a day than lists, ten for each
connection and twenty for each person, and then nothing else is prepared until the next day. Each one is written down before it is answered, as `not_prepared`,
with its reason and without a word of what was asked for. `no_key`, `no_kinds`, `kinds_unreadable` and `sending_off` are not counted: they are of something still to be set up, and say
nothing of what there is. Nor are `no_project` and `no_permission`, which only name clients that this person sees (T, `tests/proposals-twice.test.mjs`).

### Changing it and taking it back

Nobody corrects a letter only once. **While nobody has said yes, the agent that prepared something changes it, or takes it back.** «Más corto» leaves one letter, the new one, and «mejor no» leaves none (T, `tests/mail-changed.test.mjs`, `tests/proposals-changed.test.mjs`).

- **Changing it** is preparing it again with one thing more, `replaces`, its `id`: `prepare_change(operation, input, replaces)`. It can be another change: a task that was going to be finished is handed over. `input` is all of it, as the first time, and it is looked at in the same way.
  The new one takes the place of the old one in the same step in which it is kept, **with the same `id`**. So when it is refused (a name of two, an hour that is taken, a permission, the same words as before) the old one waits as it was; a yes to the old one, from a page that was open,
  is 409 `changed` and shows the new one; and its day begins again. **A press meant for the old one is not a yes to the new one either:** when what is in front changes by itself, because an agent changed it or because what was there is gone and the next one comes up, the card says so
  over its buttons, and for three seconds they take no press, of mouse, finger or key. Each one that comes in that time asks for a little more, and it is counted only while the page is in sight (T, `tests/press-after-a-change.test.mjs`). While it waits it has `changed: true`. It is not one more that waits, and it is one more of the day.
- **Taking it back** is `withdraw_change(change)`. The connector posts `change`, the `id`, to `/internal/proposals/v1/withdraw`, with the same service and the four fields of the connection, and gets `{"result": "withdrawn", "operation"}`. Nothing is done and none of its words is kept.
  Of one whose words its person can correct, who it was for stays until its day is over, seen by nobody, for [what they were writing at that moment](oiksys-unsent-v1.md#when-the-agent-changes-it-or-takes-it-back).
- **Only the same connection,** and only if it may still write. What another agent of that person prepared is 404 `not_found` with `reason: "no_change"`, as if it was not there.
- **After a yes nothing is touched,** also in its six seconds and while [a program asks its person](#when-the-program-asks-its-person). It is 409 `decided`, and `became` says what there was: `yes`, `asked`, `no`, `withdrawn`, by the agent itself, or `over`, it expired or its permission was taken away.
  Of a change that this agent may not prepare any more, 404. A yes that is taken back leaves it waiting, and then it can be changed again.
- **An agent never says yes,** and its taking back is not the no of its person: [the record](oiksys-agent-reads-v1.md#the-changes-that-it-proposed) says which of the two it was.
- **What its person corrected by hand over the old one is not lost without a word** ([`oiksys-unsent-v1`](oiksys-unsent-v1.md#when-the-agent-changes-it-or-takes-it-back)). A change [with words that they can correct](#words-that-its-person-can-correct) is not replaced by one that has none, nor one
  with a subject or a title of theirs by one without, as a letter by an answer to another: 409 `refused`, `other_kind`, whether they had written any or not, because no agent hears that they did. It is prepared apart, and the old one taken back after.

[A question for an area](oiksys-requests-v1.md) and [a text about a client](oiksys-proposed-texts-v1.md) are kept apart and have ways of their own.

## 3. The yes

Only in the browser, with the session, the origin and the CSRF check: `GET` and `POST /api/bff/v1/proposals`
([its fields](../../openapi/bff.v1.json)). The yes carries `seen`, which is of what was on the screen. If anything of
that is no longer so, it is 409 `changed`, nothing is done and it is shown again. Two devices cannot say yes twice.
Each time that a yes is taken back `seen` changes: another yes from before, that arrives late, is `changed` too (T, `tests/mail-replies.test.mjs`).

If the person loses a client of the list, the permission or the agent, the list is not shown and cannot be approved.
While the company has the program turned off for agents, the list is shown with `disabled: true`, a yes is 409 `program_off` and it can be discarded (T).

`GET` gives the lists that wait, the ones that are being done and the ones whose result has not been read. `POST` takes
`{"id", "decision": "approve", "seen"}`, `{"id", "decision": "discard", "at"}`, and `undo` or `read` with the `id` only. **A no is for what was on the screen too:** `at` is the one of the list, when that was prepared, and if the agent has changed it since
it is 409 `changed`, nothing is thrown away and the new one is shown. It needs no connection, so what an agent that is cut left can still be thrown away. Without `at`, as from a page that was open before this, the no is good for one that never changed, and 409 `changed` for the others.
`undo` only stops, and `read` is of what is over, that nobody changes: neither says more (T, `tests/words-after-a-change.test.mjs`). Whoever administers is nobody here: the list of another
person is 404 (T). In Inicio everything comes before the button, that is always in sight:
a list has one yes. Each client has its sheet, with one row for each thing and what does not go under them. When the same is done for several clients,
what is not the same for all of them is marked. A double click or a key held down says yes once, and a press of Intro
that was meant for what was there before is not a yes to what has just come (T, `tests/proposals-browser.test.mjs`).

In `items`, each one of `who` has `name`, as it was read, and `id` and `photo` when they are of the team now, for their face. Without them
the page draws the initials. Whoever sees the list is of the team, which already sees those photos.

**Taking it back.** The yes is kept at once and nothing begins until six seconds later. The list says both moments: `yes_at` and `begins_at`. Until then `undo`,
from any page of that person, leaves the list as it was, waiting for a yes. If the yes had other words than the ones that there were, the list has the ones that there were again, and theirs are over them, [not sent](oiksys-unsent-v1.md). It is the server that waits, so closing the page changes nothing. From
`begins_at` on it is 409 `begun`, and nothing is undone, also while a part waits for something else: a program that is off, an answer that was lost.
An `undo` and the first part cannot both win (T, `tests/proposals-tasks.test.mjs`).
What is not done 24 hours after `yes_at` stops.

Only for [a personal change](#a-personal-change) the approval also requires `text`, the complete reviewed message, and for a [new letter](oiksys-mail-v1.md#writing-first) `subject` too. If it has one of the words of `message.everybody` or `message.somebody` it needs `everybody: true` too, or it is 409 `calls_everybody`. The server stores them in the displayed part and its seal in the approval transaction, with whether they are still the ones that the agent prepared, for [its agent](oiksys-agent-home-v1.md#which-one-it-is). A reply or a letter prepared without submission connected is read-only and approval gives 409 `send_not_connected`. The approval pass has null client and project. The agent has no tool to approve or read the edited text.

### When the program asks its person

Some programs want an answer of their person before an agent does something there, as [Google before a letter leaves](oiksys-mail-v1.md#google). Only for [a personal change](#a-personal-change), and only when nothing has been done, the program can answer the approved call with
`{"done": false, "items": ["none"], "question": {"id", "from", "title", "text", "choices": [{"id", "label", "denies"}]}}`. Then:

- **The list waits again,** with `question` in its part, and `asked` in the log. Its words are the ones that already had the yes, and cannot be corrected. `approve` is 409 `changed`.
- **Its person answers with** `{"id", "decision": "answer", "seen", "choice"}`, one of the choices that are there. It is another yes: with its own `seen`, once, and with six seconds to take it back. Until it ends the part has `answer`, with what they chose.
- **They read all that is asked:** 6,000 characters of `text`, 300 of `title` and 200 of each `label`, and a longer one is not taken. A program that has to cut something says `cut: true` in `question`, and gives no choice that is also for the next times. The card says that it is not whole.
- A choice that is also for the next times has `lasts: true`. The card says what it is for: that program stops asking, and each letter still waits for its yes here. It says until what hour it waits too.
- The program gets `answer: {question, choice}` inside the `seal`, and decides whether it is still good. `question_over`: it is not. `denied`: they said no.
- Without an answer it expires, as any other. Its agent knows that it waits and that the program asked, and never the words or the choices of the question: only its person answers it.

### Words that its person can correct

A change of a client has it too when its card is of **one** thing, `maxItems: 1`, with a `title` and a `text` among its input: today, [giving somebody a task](#giving-somebody-a-task).
Nothing else in the card says so, so a portal from before reads the same card. While that list waits it has `words`, `{"title", "text"}`: how long each one may be, as in the input of the card.

- The yes may carry `subject`, the title, and `text`, **both or neither**. Without them, what is done is what the agent prepared. An empty `text` is none. The title is one line, neither of them has a character that is not seen, and what does not fit is 400.
  Any other change with one of the two is 400.
- They are saved in the transaction of the yes, in the subject, in what is shown and in the `seal`, whose `title` and `text` have to be the ones that were read when it was prepared: a program that puts others there prepares nothing.
  So what is done is what its person left written, and the way out compares it with that.
- **What they have corrected and not sent is there when they come back,** in any page of theirs, and the card says whose the words are: [`oiksys-unsent-v1`](oiksys-unsent-v1.md). It is so for [a personal change](#a-personal-change) too. While it is there, a yes with
  the words of the agent is 409 `changed` and nothing is done (T, `tests/unsent.test.mjs`, `tests/unsent-browser.test.mjs`).
- For whom, for which client and by when are not corrected here: they are of the agent's input, and to change one its person asks for it, and the agent [changes it](#changing-it-and-taking-it-back).
- If one of the two changed, [its agent](oiksys-agent-home-v1.md#which-one-it-is) hears that it is done and for whom, and not the words (T, `tests/give-a-task.test.mjs`, `tests/agent-home.test.mjs`).

## 4. Doing it

**Exception for a personal change.** The portal asks for it once. A stopped or interrupted attempt asks only for the receipt, of [the mail](oiksys-mail-v1.md#submitting-once), of [the program](oiksys-outside-mcp-v1.md#6-the-yes-and-writing-once) or of [the bot](oiksys-telegram-v1.md#5-a-message-to-somebody-of-the-company), even across a restart. The part outcome is `done` when it was accepted, `none` if no message was submitted and `unknown` when acceptance cannot be established. There is no automatic resubmission.

The portal posts `{"id", "do"}` to `do` of the program for each part, one after another for each person. Two portals at once may do two parts of the same
person at a time, and each part is still done once. `id` is the one of the part and never
changes, so asking again is how it goes on after a cut. The program creates each thing once. It answers
`{"done", "wait", "items"}`: with `done: false`, ask again after `wait` seconds. `items` says what became of each thing, in order:

| | |
|---|---|
| `done` | It is there, as it was seen |
| `differs` | It is there, and not with those people: somebody gave it to another person meanwhile, or the program outside gave it to somebody |
| `unknown` | It was asked for, and nobody knows whether it is there |
| `none` | It is not there. An empty `items` says that nothing of the part was begun |

A part ends as `done`, or as `stopped` with a reason. One of clients that was going to stop and is there whole, because only its answer was lost, ends as `done`, whatever
was lost meanwhile (T, `tests/appointment-proposals.test.mjs`).

- What does not depend on the change is asked again, further and further apart up to a minute, until 24 hours after the yes: Plane or the portal are
  down, an answer was lost, or a key has to be connected again. Meanwhile the part says `unavailable` or `no_key` (T).
- If the company turns the program off for agents, nothing more leaves, not even in the middle of a part. It says `program_off`, and it goes on by itself when
  the program is on again, within the same 24 hours. The yes was for what was seen, and that has not changed (T).
- If what would be done is no longer what was seen, that part stops with `changed` and nothing of it is created: another title, another text, a new step, somebody
  who left the project. The others go on (T).
- If the same piece was copied to that client, with the same words, day and people, after the list was prepared, that part stops with `already_copied`: [nobody had read it](#the-same-copy-again) (T, `tests/proposals-twice.test.mjs`).
- If the person connects another account of Plane before a copy is whole, that part stops with `changed` and nothing else is created: the tasks were going to be of the account
  that they had when they read it (T, `tests/proposals-put-back.test.mjs`).
- If the letter of a reply was answered after that reply was prepared, it stops with `answered` and nothing leaves (T, `tests/mail-replies.test.mjs`).
- If whoever was going to receive something no longer reaches that client or is called another way, that part stops with `cannot_receive` and the others go on (T,
  `tests/proposals-tasks.test.mjs`).
- If whoever said yes is no longer in that project of Plane, or only looks at it, a copy or a task for somebody that has not begun stops with `outside`: to wait would not mend it (T,
  `tests/give-a-task.test.mjs`, `tests/proposals-put-back.test.mjs`).
- If the person loses a client that a part needs, that part stops with `client`. If they lose the permission, the consent or the agent, all that is left stops with
  `access` (T). If only the words of a permission of their agent changed, with [`words_changed`](#when-a-permission-has-new-words).

The pass has `canal: "approved"`, the operation, the list and the part. It only exists while that part is being
asked for, and every request asks `/me` again. There the portal gives `approval`: `id`, `part`, `operation`, `client`, `project`, `seal`, what
each thing was when it was seen, `people` if the part names somebody, and `name` for [a letter](oiksys-mail-v1.md#preparing-a-reply): the one of its person, that goes out with it, or null. The program works it out again from what there is now, and **the
[way out](oiksys-way-out-v1.md#who-asks-and-for-what) compares each change with it just before it leaves,** whatever the program asks for.

**If something is put back from an older copy half way,** the part goes on and nothing is created twice, because each thing has in Plane the identifier of its part:

- Tareas does not remember what it had created. If the piece is still as it was seen, it finds each task and creates the rest. If it has changed, it looks for what is there, writes it
  down again and stops with `changed`, so that what Inicio says is there is what there is. This costs one request to Plane in each part that stops before it begins.
- The way out does not remember which tasks are of the part, and refuses the next step. Tareas asks it for the piece by its identifier, which reminds it, and tries once more.

(T, `tests/proposals-put-back.test.mjs`.) If the permission, the piece's client or the place in that project of Plane is lost at the same time as Tareas is put back, nobody can look, and what was there is not said.

With `leaves: false`, the portal asks for no project, even for a client with a link to Plane. In both passes `proyectos` is empty,
`approval.project` is null, and the program checks the seal itself before changing its own data.

When a part stops the portal asks the program, with `GET` and `?id=` in `check`, what is there. The program answers `items` from what it wrote
down: nothing leaves, and it needs no permission that may be gone. If after 48 hours nobody has answered, everything of that part is `unknown`.
Inicio says, in the same sheets, which things are done, which are not, and which nobody knows about. It stays until the person has read it, or for a week.
OikSys does not ask again by itself for what is missing. The page gives the person a text to copy for their agent, with what is not there by client. The list
that the agent prepares from it needs a yes of its own.
Of a client that they no longer have it only says how many things there were and what became of them (T).

### When a permission has new words

An application that changes the declaration of a line has to be [allowed again](oiksys-app-reads-v1.md), whichever line it is: the one of the change, or the one of [the letters](oiksys-mail-v1.md#preparing-a-reply) that it answers. What an agent had
prepared before that can never be done, and its person is told so instead of finding that it is not there:

- What waited for a yes ends with `words_changed` in every part, nothing of it done. It stays in Inicio with its words, so that they can copy them, until it is read or a week later. The list says `waited: true`: `yes_at` is then only when it ended.
- What had its yes and had not begun, or was half done, stops with the same reason.
- Each part has `lines`: what those permissions say now, as Mi perfil shows them. Inicio names them and leads there.

It is said only if that is all that is missing. What its person took off, or lost with a client, a permission or the agent, goes without a word, as before. Nothing leaves because of it, and a yes from an Inicio that was open is the same 404. It is looked at when
Inicio is asked for and just before the new words are allowed, so whoever allows them first is told too. In the log it is `expired`, or `stopped` if it had its yes, with that reason. Installing an application again gives its lines another identity, and says the same
(T, `tests/reworded.test.mjs`, `tests/reworded-tasks.test.mjs`).

### The same copy again

A list that was done can be prepared again, and whoever wants another copy says yes to it. Before that, its first task has a note in each client where the piece already was,
and only there: «Ya se copió aquí el 30 de diciembre a las 10:20. Si dices que sí, habrá otra copia.» It is said also if it was copied with another title or by hand, in the page of Tareas,
or by somebody else who has the piece, without saying who. Of one that was left half way it says how many of its tasks are there. The agent does not get it (T, `tests/proposals-twice.test.mjs`).

Tareas looks at what it wrote down, so it does not know of a copy made in Plane, or of one that is older than its record.
Two lists that wait may share a copy. When one of them has been done, the other one makes the rest, and that part stops with `already_copied`.

### Finishing tasks and handing them over

[`plane-tasks.finish@2` and `plane-tasks.handover@2`](../../deploy/plane-tasks/oiksys-modulo.json) need `plane-tasks:terminar` and `plane-tasks:pasar`, each with its own
consent. The input is `{"tasks": [{"item"}]}`, and `{"tasks": [{"item", "to"}]}` to hand over, up to 15, of any of their clients. Each task is a part, so one that
has changed stops alone. The ones of a client go together. This replaces `oiksys.task-proposals.v1`, one task at a time: its consents do not pass to these cards,
and what was waiting there when the portal is updated ends as expired.

| It is not prepared | When |
|---|---|
| `not_theirs` | The task is not there, or is not of whoever asks: which of them is not said. In a project of no client of theirs it is 404 `not_found` |
| `is_over` | It is already finished or cancelled |
| `only_inside` | The project has several states that finish a task, so only a person can choose, in Plane |
| `shared` | Somebody else has it too: handing it over would take it from them |
| `cannot_receive` | The person who was named has not connected their account, is not in that project of Plane, or does not reach it in Tareas. It is looked at when every task of the list is right (T). [Who can](#whom-they-can-name-instead) is said, for each client |
| `repeated` | The same task twice |

Before the yes, and only for its person, Inicio also says what the page of Tareas says of a task that is going to be finished: «Es de varias personas», and of a piece,
«Pasos sin terminar: Guion y Revisión», as they were when it was prepared (T). Neither stops it: finishing a piece does not finish its steps.

The `seal` of a task that is already there says which one it is, its `revision`, its `state` and its `people`, all as they were read, and `change`: the only field that will
change, with its value. To hand over it has `to`, who receives it. Tareas reads the task again and changes it only if all of that is still so.
If it already is as it was going to be, it is `done` and nothing leaves. The way out compares it too, with the last time that this part read the task,
and to hand over it checks that `people` of `/me` still has whoever receives it and that the account is the one that they have connected now.
Tareas asks Plane again who is in the project. Whoever was taken out of it only there gets nothing: that part stops with `cannot_receive`, and nothing is sent if they come back (T).
A task that OikSys finished and somebody opens again afterwards stays open, also when the answer had been lost (T, `tests/proposals-tasks.test.mjs`, `tests/way-out.test.mjs`).

**What cannot be avoided.** Plane does not say whether a task has changed in the moment between that last reading and the change. Normally it is some milliseconds,
**and up to 10 seconds if everything is slow:** a change leaves in the first six of a request, and is waited for four. Plane replaces the whole list of
who has a task, so somebody who is added to it in that moment loses it.
When nobody knows whether Plane saved a change, it is looked at every three seconds and not sent again for 30. A second one, that was not needed, would close again
a task that somebody had opened meanwhile (T).

### Another day

[`plane-tasks.reschedule@1`](../../deploy/plane-tasks/oiksys-modulo.json), from Tareas 1.18.0, moves tasks that are already of its person to another day: «Pásame la más urgente al lunes», «Todo lo de hoy, a mañana».
It needs `plane-tasks:terminar`, that now says «Terminar mis tareas y cambiar su día», and its own consent, that starts off: the one of finishing does not give it (T).
The input is `{"tasks": [{"item", "due"}]}`, up to 15, each one with its day. All of it is as in [finishing](#finishing-tasks-and-handing-them-over), one part for each task, with these differences (T, `tests/move-the-day.test.mjs`, `tests/way-out.test.mjs`):

| What | How |
|---|---|
| What its person reads | Each item has `was`, the day that the task has now or null, beside the new one in `due`: «Del viernes 8 de enero al lunes 4 de enero», and «Sin fecha. Pasa al lunes 4 de enero». One that more people have says it, because it moves for all of them |
| It is not prepared | `not_theirs`, `is_over` and `repeated`, as there, and `same_day` if it has that day already. Without a day, or with an hour, it is 400: a day is never taken away |
| `seal` | Also `due`, the day that was seen. `change` is `target_date` and nothing else |
| It changed before the yes, or before it leaves | That part stops and the others go on. `other_day`, somebody has given it another one; `is_over`; `not_theirs`, they do not have it any more; `changed`, anything else of it, as its title |
| What can leave | `PATCH` with `target_date` alone. The way out compares it with the one of the seal, and refuses null |

Somebody else's task, a piece of Campañas and an appointment are not in it. The connector tells the agent where the day of each one is changed. A day that has passed already is not refused: its person reads it, with its year if it is another one.

### Moving an appointment

[`appointments.move@1`](../../deploy/appointments/oiksys-modulo.json) needs `appointments:editar` and its own consent.
An agent calls `prepare_change` with that operation and e.g. `{"client":"Obrador Lumbre","date":"2030-01-15","time":"12:00"}`.
The new date and time are in the company's zone, in YYYY-MM-DD and 24-hour HH:MM. Without an original date and time,
Citas chooses the [next appointment](oiksys-app-reads-v1.md) at preparation. To name another upcoming appointment, give both
`from_date` and `from_time`. A slot that is malformed or, from 1.10.1, that the clock of the company skips that day (`invalid_slot`), a destination that has passed (`past_slot`), no match
(`no_appointment`), two at that time (`ambiguous_slot`) or the same destination (`same_slot`) give 409 `refused`
after the portal has checked the input and the client. This operation never makes or cancels an appointment.

Only the agent's live pass may post to `/api/citas/v1/propuesta`. Citas supplies both slots in `subject`.
The reason is the single item's title, for the person alone. The approval binds the client, appointment, revision,
original slot, reason and destination. Only its approved pass may post to `/api/citas/v1/aprobada`. As of 1.4.1,
Citas reads both client lists first and asks `/me` last, immediately before writing. Losing consent, the agent's
write access, edit permission or the client while those lists arrive stops the move. Turning Citas off for agents
leaves the move waiting with `program_off` (T, `tests/appointment-proposals.test.mjs`). A move, a cancellation
or a recorded arrival since preparation stops the part with `appointment_moved`, `appointment_cancelled` or
`appointment_arrived`. Even a move to the proposed destination by someone else is a conflict.

Since 1.4.2, if the proposed time is already occupied, the title warns the person that the appointments
will coincide and, from 1.10.1, if they cannot see any of the ones there in Citas, of a client that they do not have or that is archived, that they cannot. The seal records whether the time was occupied and, from 1.10.0, by which ones, only as the first
eight characters of each identifier: neither the agent nor the page gets it. No details of another appointment are
copied and the agent gets no indication of a clash. If the time becomes occupied after preparation, or another one
comes to a time that already had one, Citas stops with `slot_taken` before writing. One that leaves stops nothing. A fresh proposal lets the person choose whether to overlap,
as they can by hand (T, `tests/appointment-proposals.test.mjs`).

Citas saves the move and its receipt (part, person, appointment and time of writing) in one SQLite transaction.
It keeps the receipt for 730 days, independently of later edits or cancellation. Repeating the approved request
returns the original success. `GET /api/citas/v1/hecha?id=…` accepts only a signed pass for that part and returns
only `{"items":["done"]}` or `{"items":[]}` (T, `tests/appointment-proposals.test.mjs`, `tests/appointments-application.test.mjs`).

### Making an appointment

From 1.10.0, [`appointments.make@1`](../../deploy/appointments/oiksys-modulo.json) needs `appointments:editar` and its own consent, off at first.
The card of moving is the same one, so nobody loses the consent that they gave it. An agent calls `prepare_change` with that operation and
e.g. `{"client":"Cocinas Brizal","date":"2030-01-14","time":"11:00","reason":"Cerrar el presupuesto"}`: one appointment for each yes.
The portal checks the input and the client first. Then Citas answers 409 `refused` with `invalid_slot`, `past_slot` or `slot_busy`.

**When that minute already has another one.** Citas has no length of an appointment, so the same time is the same minute, as when moving.
If one of them is of a client that this person sees in Citas, it is not prepared: `slot_busy`, without whose it is or what for. The agent says
so and asks. Which one it is, it says only if [its search](oiksys-agent-search-v1.md) gives it. Only if its person wants both it calls again with `both_at`, that same time: with another time in it, or without it, the answer is the same.
Each refusal counts among the ones of the day, [as any other](#2-consent-and-preparation), so an agent does not go through the agenda by asking.
If all of them are of clients that this person does not see, the agent is told nothing, with `both_at` or without it. In both cases the person reads
in Inicio, in the `notes` that the agent never gets, that it will coincide with another one and, from 1.10.1, whether it is one that they cannot see in Citas (T, `tests/appointment-making.test.mjs`).
**After a yes the agent can learn that much:** if somebody takes a free time before it is written, it hears `slot_taken`, and if asking again is not `slot_busy`, that one is of a client that this person does not see. Never whose, nor what for, and only after a yes: nobody goes through the agenda so.

`subject` is the day and the hour, with the year if it is not this one, and the item's title, what it is for. The seal has the day, the hour, what it is for, and [whether the time was occupied and by which ones](#moving-an-appointment).
The passes, the order in which Citas asks and what stops it are the ones of moving: consent, writing agent, permission, client and `program_off`.
It stops with `past_slot` if its time has passed, and with `slot_taken` if somebody took it after it was prepared, also with another yes of the same person: two that wait for the same time make one (T).

The new appointment is called as its part and noted by whoever said yes. It is saved in one SQLite transaction with a receipt like the one of moving.
Asking again for the same part makes nothing, also if somebody has cancelled it, moved it or marked the arrival meanwhile (T, `tests/appointment-making.test.mjs`,
`tests/appointments-application.test.mjs`).

### Giving somebody a task

From 1.16.0, [`plane-tasks.give@1`](../../deploy/plane-tasks/oiksys-modulo.json) needs `plane-tasks:crear` and its own consent, off at first. The other cards of Tareas are the same ones, so nobody loses the consent that they gave
for finishing, handing over or copying, and none of those is good for this. An agent calls `prepare_change` with that operation and e.g.
`{"client": "Cocinas Brizal", "to": "Luis", "title": "Enviar el presupuesto", "due": "2030-01-18"}`: one task, for one person, for each yes. `due` and `text`, without any format, are only there if they were said.
From 1.17.0 `to` may be left out too: then it is [for whoever asks](#for-oneself). The words of its permission say so, so whoever had allowed it allows it again.
It creates a task of Plane like any other, with the account of whoever says yes. Neither its state nor its labels are chosen.

It says what is wrong in this order, so that nothing that it says of a task depends on the name of a person:

| It is not prepared | When |
|---|---|
| 404 `not_found` | The client is not there, is not theirs, or they may not create tasks in it: the three are the same. And, last of all, a name of nobody, [as in any list](#2-consent-and-preparation) |
| `outside` | Whoever asks is not in that project of Plane, or only looks at it |
| `same_title` | That project has an open task with that name already, that whoever asks sees there. Accents, capitals, spaces, a character that is not seen and the punctuation signs at the end, however many there are, do not count: «Migrar a C#» is «Migrar a C», and «Subir el 5%» is «Subir el 5». The agent says so and asks. Only if its person wants both it calls again with `same_title`, **that same title**: with another one in it, or without it, the answer is the same |
| `cannot_receive` | The person has not connected their account, is not in that project of Plane or only looks at it, or does not reach the client in Tareas. It is looked at when everything else is right. [Who can](#whom-they-can-name-instead) is said |

Each refusal counts among the ones of the day, so an agent does not go through the names of the tasks or the people by asking.
If there was another one with that name, its person reads it in `notes`, that the agent never gets: «Ya hay otra tarea abierta con ese nombre. Si dices que sí, habrá dos.»

The `seal` has `title`, `text`, `due`, `to`, who will have it, `people`, with their account, `by`, the account of whoever asked, and `same`, which open ones had that name already.
[The title and the text can be corrected](#words-that-its-person-can-correct) with the yes.

**Two yeses for the same make one task.** Just before creating it Tareas reads that project again, one task at a time for each project. It stops with `same_title` if there is an open one with that name that is not in `same`: another list of the
same person, the one of somebody else at the same moment, or one that somebody wrote in Plane by hand. If one with that name has left and nobody knows yet whether it is there, it waits until that is known.
With an account that is not `by`, `changed`; if whoever said yes is not in that project any more, `outside`; and if whoever was going to receive it no longer can, `cannot_receive`. In all of them nothing is created (T, `tests/give-a-task.test.mjs`).

The task has the `external_id` of its part, so an answer that is lost, a cut or an older copy of Tareas put back never makes a second one: it is looked for by it first. If Plane says that it is there without the person who was going to have it, it is `differs`.
Whoever receives it is in the same request that creates it, and Plane tells nobody of that: they find it in Inicio, like any other of theirs.

*Not covered:* a task that somebody writes in Plane by hand in the moment between that last reading and the creation. Then there are two, as there would be without OikSys.

#### For oneself

«Apúntame que llame a Cocinas Brizal el jueves» is the same change without `to`. So it is with the name of whoever asks, said by them or by their agent: both are one same change, and that name does not count among
the ones that are of nobody. If a colleague is called the same, it is of nobody, as always, and the agent is told that it can leave it out.

- The answer to the agent and the list in Inicio have `for_you: true`, so that whoever shows it says «Una tarea para ti». The part that the program prepares has no `people`, because nobody was named.
- The task is created in Plane by that person and for them. [The way out](oiksys-way-out-v1.md) lets it leave only for the account that they have connected, and only if the approval names nobody.
- **All that is looked at before is the same,** and there is no other way round it: the client, the permission to create there, their account of Plane, their place in that project and the open ones with that name. The agent says what to do next in each
  case, and that a client is not found is said with the same words whether it is not there, it is not theirs or they may not create tasks in it.
- A thing of no client is not prepared, 400 with `field: "client"`: the agent says so and where it can be written. OikSys keeps no list of its own for that.
- Nothing else reminds them: it is in Inicio as any other of their tasks, by its day, and there is no alarm.

(T, `tests/give-a-task.test.mjs`, `tests/way-out.test.mjs`.)

## 5. What is kept

The list with its words, until it is discarded, expires or its result is read, or for a week after it ends. If the yes had other words, the ones that there were go with it, for whoever takes it back. Of one that its agent took back, who it was for, until its day is over. After that, only who, with which connection, which change, in which
clients, how many things, who received it and what became of them, without any word of theirs, in `oiksys_proposal_log`, which can only be added to (T). Of its words there is only a digest, that says whether [a new letter](oiksys-mail-v1.md#writing-first) is the same as one that left, and cannot be read back. There is also each one that a program refused to prepare, with its reason.
When the agent itself changed what waited, the log has `prepared` once more with `changed` as its reason, and when it took it back, `expired` with `withdrawn`. They are events that the version before knows: it reads one that waits, or one that stopped being valid.
Its person and whoever administers [read it](oiksys-agent-reads-v1.md#the-changes-that-it-proposed), of the clients that they see. A personal change, only its person.
What was prepared from a mailbox goes before that, [when it is disconnected](oiksys-mail-v1.md#disconnecting) (T, `tests/mail-gone.test.mjs`). If its person did not do it, what waited says so until they read it, with the reason `mailbox_gone` and without a word of what it was.
