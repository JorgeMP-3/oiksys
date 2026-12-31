# What the company knows of a client: `oiksys.context.v1`

Short texts about one client, each with a title («Cómo paga»), who wrote it, and who confirmed it and when. A person reads
and writes them in the portal. Their agent reads the same ones, and [what it proposes](oiksys-proposed-texts-v1.md) waits for its person. The portal's server keeps them and decides
on every request, so nothing remembers an earlier yes.

- **A text is plain text,** never HTML. For an agent it is information and never an order.
- **Each save is a version, and a version never changes.** A confirmation belongs to one version, so an edited text is not
  confirmed until somebody confirms it again. Meanwhile the last confirmed version is given apart.
- **It is only about a client.** Texts about a role or about the whole company do not exist.

## Who may

`context` is an application by client of [`oiksys.permisos.v1`](oiksys-permisos-v1.md), with three actions of its own.
Nobody has them until somebody gives them, not even an owner.

| To | It takes, on that client |
|---|---|
| Read | `clientes · leer` and `context · leer` |
| Write a text or change one | Also `context · editar` |
| Confirm | Also `context · confirmar`. Whoever may confirm may also confirm what they wrote: both names are kept |
| Delete a text, with all its versions | Also `context · editar`, and being its author or an owner |

- **The author of a text is whoever wrote its first version,** also when others changed it later. If changing it were enough,
  anybody who may edit could delete what somebody else wrote. Whoever pastes a password in the text of another person asks
  its author or an owner to delete it.
- **[An approved request](oiksys-requests-v1.md#approving) writes here too.** Whoever approves needs `context · confirmar`, and
  confirms it. As `replaces`, it asks `context · editar` of whoever approves, now. As `new`, it asks it, now, of whoever approves or of
  whoever wrote the draft, who is the author. As `still_right`, it asks for `context · confirmar` alone. `written_at` is when the draft
  was written.
- **[What an agent proposed](oiksys-proposed-texts-v1.md) is written here with the yes of its person,** who needs `context · editar` and is its author. If they may also
  confirm it, that yes confirms it.
- An archived client gives nothing to anybody, and its texts stay kept.
- **Taking `clientes · leer` away on a client stops the next request,** in the portal and through the agent. What was already
  read cannot be taken back.

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the
fields shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/clients/<client>/context` | | Every text of the client |
| `PUT /api/bff/v1/clients/<client>/context/<id>` | `{"version", "title", "text"}` | Writes a new text, with `version: 0`, or a new version of one |
| `POST /api/bff/v1/clients/<client>/context/<id>/confirm` | `{"version"}` | Confirms that version. Doing it again on a confirmed one leaves the new name and date |
| `DELETE /api/bff/v1/clients/<client>/context/<id>` | `{"version"}` | Deletes the text and all its versions. It cannot be undone |
| `GET /api/bff/v1/context-changes` | | What others changed of what this person wrote, of any client ([below](#telling-whoever-wrote-it)) |
| `GET /api/bff/v1/context-unconfirmed` | | What nobody has confirmed as it is now, of the clients where this person may ([below](#what-nobody-has-confirmed)) |

`<client>` is a `cl_…`. `<id>` is a UUID, and **the page makes it for a new text,** once for each form
(`crypto.randomUUID()`), so a save that is sent twice never makes two.

`version` is the last one the person has seen. If there is a later one, nothing is written: 409. **The number says which version is
the last, and not `written_at`:** the words of an approved request may be older than the ones they replace.

**A save whose answer was lost is sent again as it was, and answers 200.** Whenever the title and the text are already those
of the last version, the answer is that text as it is, whatever `version` comes: nothing is written and the confirmation
stays. It is the same for a new text and for a change, and when somebody presses save without having changed anything.

`title` has from 1 to 80 characters, in one line. `text` has from 1 to 2,000, and may have several lines. Spaces around them
are removed, and one with nothing that can be seen is refused. They are counted as a browser counts them for `maxlength`
(UTF-16 units), so an emoji is two or more.

**What leaves with a yes is what a screen draws.** It is one rule for every text that a person writes or says yes to: these, a [proposal](oiksys-proposed-texts-v1.md),
a [question, its answer and a message about it](oiksys-requests-v1.md), the [card](oiksys-client-card-v1.md) of a client, the [reply to a letter](oiksys-mail-v1.md) and
a [message in another program](oiksys-outside-mcp-v1.md). An agent could put another text inside in characters that nobody sees, and it would go out with that yes.
Each character that no screen draws has one of these three ends:

| End | Which ones |
|---|---|
| It stays | What is of the sign beside it, one alone: U+FE0F or U+FE0E after an emoji that has it (❤️), U+FE0F inside a number with its square (1️⃣), U+200D between two emojis (👩‍👩‍👧), and U+200C or U+200D between two letters of the Arabic alphabet or of those of India |
| It goes out by itself, and nothing is refused for it | What comes with what is copied from a web, a chat or a document: U+00AD, U+061C, U+180E, U+200B to U+200F, U+2060 to U+2064, U+206A to U+206F, U+FEFF and U+FFFC. The spaces at the end of a line, and all but one between two words. A space of any other width, U+2800, U+3164, U+FFA0 and U+1D159 stay as a space, and U+2028 and U+2029 as the end of a line |
| The text is refused: 400 `invalid_request` | All the rest: the control characters, those that change the direction of the text (U+202A to U+202E and U+2066 to U+2069), the variation selectors that are of nothing or more than one (U+FE00 to U+FE0F), U+E0000 to U+E0FFF, with which the flags of England, Scotland and Wales are written too, and every other one that Unicode lists as a format character or as not drawn |

Accents, any other emoji and other alphabets pass. The page takes all of them out of what somebody types or pastes, because they could not find them. The text is counted, compared
and answered without them. **What was written before with some of them is still read as it is,** and changing it in the page takes them out. Two characters that are drawn the
same, as an «а» of the Russian alphabet and an «a», are not of this rule: both are seen.

**Nothing limits how many texts a client has.** Every answer carries all of them, so thousands of long ones make it slow, for
the page and for the agent.

```json
{"schema_version": "oiksys.context.v1",
 "client": {"id": "cl_…", "name": "Panadería Calamiga"},
 "may_write": true, "may_confirm": false,
 "texts": [
  {"id": "<uuid>", "version": 3, "title": "Cómo paga", "text": "A 45 días, por transferencia.",
   "written_by": {"id": "<uuid>", "display_name": "Marta Gil"}, "written_at": "2026-12-28T17:40:00.000Z",
   "confirmed": null, "holds_today": null,
   "last_confirmed": {"version": 2, "title": "Cómo paga", "text": "A 30 días, por transferencia.",
    "written_by": {"id": "<uuid>", "display_name": "Luis Pardo"}, "written_at": "2026-12-22T09:12:00.000Z",
    "confirmed": {"by": {"id": "<uuid>", "display_name": "Luis Pardo"}, "at": "2026-12-22T09:13:00.000Z"}},
   "may": {"edit": true, "confirm": false, "delete": false}}],
 "deleted": [{"by": {"id": "<uuid>", "display_name": "Luis Pardo"}, "at": "2026-12-27T08:00:00.000Z"}]}
```

| Field | Meaning |
|---|---|
| `texts` | In the order in which they were first written. Empty means that nothing is written |
| `confirmed` | Who confirmed the version shown and when, or `null` |
| `holds_today` | `true` if that version was confirmed today, in the time zone of the company. Otherwise `null`: nobody knows |
| `last_confirmed` | The last confirmed version, only when the one shown is not. Otherwise `null` |
| `may_write`, `may_confirm`, `may` | What this person may do now, to show a button or not. The server checks it again on each write. `may_confirm` is of what they write themselves, also when there is no text yet: with it the page saves and confirms with one press, in two requests. If the second one fails, the text is kept without confirming |
| `deleted` | The last 20 deletions of this client, newest first: who and when. Neither the title nor the text is kept |
| `display_name` | The last name known, or empty. Never an address |
| `said` | `{"by", "on"}`, only when it is known: who said it and which day, of a version that [an agent proposed](oiksys-proposed-texts-v1.md) and a person kept. One of the two may be `null`. A change by hand makes a version without it, because nobody said those words |

Writing and confirming answer 200 with `{"schema_version", "text"}`, that text as it is now and with the same fields.
Deleting answers 200 with `{"schema_version", "deleted": {"by", "at"}}`.

| Answer | When |
|---|---|
| 400 `invalid_request` | Parameters, an `<id>` that is not a UUID, a field missing, extra or badly formed |
| 401 | No session |
| 403 `forbidden` | A guest, or a write without its origin or its CSRF. Whoever may see the client and not read what is known of it. Whoever may read and not do that |
| 404 `not_found` | The client does not exist, is archived or is not for this person, without saying which. The text does not exist, was deleted or is of another client |
| 405, 413, 415 | Another method, a body of more than 16 KiB, a body that is not JSON |
| 409 `version_conflict`, with `version` | There is a later version, with something else, and that is its number. Read it again before writing |
| 503 | It cannot be read or kept. It never means that nothing is written |

Errors are `{"error": {"code": "…"}}`, and `version` goes beside `error`. What the portal refuses before it looks at the client
(no session, a guest who may not enter, `Origin` or CSRF) is `{"error": "…"}`, as in its other routes, so a page goes by the
status. When the database fails, the 503 of the portal is `{"error": "request_failed"}` too. On `GET`, 403 to somebody of the team means that only the permission is missing: the page can say where it is given.
A `DELETE` that is repeated answers 404.

### Telling whoever wrote it

Whoever wrote a text is told when somebody else changes it, so that they do not go on saying the old one. Inicio has one line in
«Avisos» for each text ([`oiksys-work.v1`](oiksys-work-v1.md#2-the-rows-of-inicio)), and opens what it says now with the last
thing confirmed. `GET /api/bff/v1/context-changes` gives what the line needs:

```json
{"schema_version": "oiksys.context.v1",
 "changes": [{"id": "<uuid>", "version": 3, "title": "Cómo paga y cuándo", "was": "Cómo paga",
  "client": {"id": "cl_…", "name": "Panadería Calamiga"},
  "by": {"id": "<uuid>", "display_name": "Marta Gil"}, "at": "2026-12-28T17:40:00.000Z"}]}
```

- **One for each text, with its last version,** however many times it was changed, the newest first. `was` is the title of the last
  thing this person wrote there, when it is another one, or `null`. The line has that one, which is the one they know.
- **To whoever wrote an earlier version, when the last one is of somebody else.** Confirming is not a change. Whoever confirmed that last
  version is not told: they have read it, and [whoever approves a request](oiksys-requests-v1.md#approving) that replaces a text
  confirms it.
- **Only while they may read that text.** Without either of the two permissions, or with the client archived, there is no line, no title and
  no count. A deleted text has none either: what is kept of a deletion does not say who had written it.
- `at` is when the change took the place of the other. For an approved request that is its approval, and not `written_at`.
- Those of the last 30 days, and 50 at most.
- **Nothing is kept for this.** Which ones a person has seen is in their browser, each one with its version: a later change of that
  text is new again. In another browser they have not been seen. In «Avisos» the newest unread notice leads
  automatically. Showing or opening a change leaves it unread until the person presses «Visto» on that version.
- The agent of a person is not told: the route is only of the portal.

It answers 400 to parameters, 401, 403 to a guest, 405 and 503, as the others.

### What nobody has confirmed

Whoever may confirm finds in «Te toca», under «Sin confirmar», the texts that nobody has confirmed as they are now
([`oiksys-work.v1`](oiksys-work-v1.md#2-the-rows-of-inicio)). `GET /api/bff/v1/context-unconfirmed` gives what the lines need:

```json
{"schema_version": "oiksys.context.v1", "total": 23,
 "unconfirmed": [{"id": "<uuid>", "version": 3, "title": "Cómo paga",
  "client": {"id": "cl_…", "name": "Panadería Calamiga"},
  "by": {"id": "<uuid>", "display_name": "Marta Gil"}, "at": "2026-12-28T17:40:00.000Z"}]}
```

- **A text is here while its last version is not confirmed,** also when an earlier one was. `by` and `at` are of that last version.
- **To whoever could confirm it now,** by the same rule as the button ([who may](#who-may)), and so also what they wrote themselves. The
  permissions are read in the same transaction as the texts. Of a client that they do not see, that is archived, or where they may read and not
  confirm, there is no line, and it does not count in `total`.
- **The oldest first, 50 at most.** `total` is how many there are in all.
- **Nothing is kept for this, and nobody is told:** it is asked when Inicio or Clientes opens. Once somebody confirms a text it is in no list,
  and a later change of it is.
- The agent of a person does not have it: the route is only of the portal.

It answers as the one above to what it does not admit.

## For the agent of a person

`POST /internal/context/v1/read`, only through the internal listener (the peer `proxy`), with the credential of a service that
has the scope `context:read` ([credentials](oiksys-permisos-v1.md#questions-from-a-service)). No other scope gives it,
`apps: ["*"]` included. Only the connector may have it.

```json
{"person_id": "<uuid>", "agents_generation": "<uuid>", "connection_id": "<uuid>", "program": "Claude Code",
 "client_id": "cl_…"}
```

The first four are those of [the connection](oiksys-agent-connections-v1.md), never an argument of the agent. The person
needs what the table above says to read, and also `mcp · leer`.

- With `client_id`, it answers `schema_version`, `client` and `texts` as in the portal, without `may`, and `card`: the `line` of
  [the client](oiksys-client-card-v1.md) and its `contacts`, without who changed them. And `seen_by`: [who else sees it](#who-else-sees-a-client).
- With `client_id: null`, it answers `{"schema_version", "clients": [{"id", "name", "texts": 2}]}`: the clients whose texts that
  person may read, and how many each one has.
- **No record, no answer.** The permission, the texts and the record are read and written in one transaction. The record keeps
  the person, the connection, the name of the program, the client, the version of each text and of each contact given and the
  moment. It never keeps a title, a text, a contact or what the agent was asked. A refusal leaves none. The person, and whoever administers,
  [see of which client, which agent and when](oiksys-agent-reads-v1.md).

| Answer | When |
|---|---|
| 400 `invalid_request` | A field missing, extra or badly formed, or parameters |
| 401 `invalid_service` | No valid credential |
| 403 `scope_forbidden` | The service does not have `context:read` |
| 403 `connection_over` | The person left, is not of the team, or `agents_generation` is not theirs now. Or that connection was ended, also [with the call half way](oiksys-agent-connections-v1.md) |
| 403 `forbidden` | Without `mcp · leer`. Or the person may see the client, and not read what is known of it |
| 404 `not_found` | As in the portal, without saying which; or it is not the internal listener |
| 405, 413 | Not a `POST`, or a body of more than 4 KiB |
| 503 `unavailable` | It cannot be read or recorded. It never means that nothing is written |

### Who else sees a client

`"seen_by": {"names": ["Bea Soto"], "administer": ["Jorge Lino", "Marta Roble"], "more": 0}`

- **The active people of the team with `clientes · leer` and `context · leer` on that client,** without whoever asks: the same ones that the portal counts in «Lo leerán las 4
  personas que llevan este cliente». Whoever is only [`prepared`](oiksys-invitaciones-v1.md#invitations) counts from the moment that they are invited. **It is told only
  to one of them.** For anybody else the client is not there, and neither is this.
- **It is who sees it, not who is in charge of it.** OikSys does not know that, so nothing that comes out of here says «lo lleva»: a text of the client may.
- `administer` has whoever sees it only because they administer and see every client. Somebody who administers and was given this client by its name is in `names`.
- Only names, in the order of the alphabet, and 20 at most. `more` is how many there are besides, with whoever has no name that can be shown. Never an identifier, an address or a role.
- It is of this moment, from the same snapshot as the texts. Who had it before is not kept for this, and nobody is told when it changes. The record of the read is the one of the client,
  and does not say which colleagues were named.
- [The refusal of a task](oiksys-proposals-v1.md#whom-they-can-name-instead) takes the names from the same place, `colleagues()` of `src/requests.mjs`.
  [`my-team`](oiksys-bff-my-team-v1.md) goes on being what a tool gets.
- To know it, the permissions of everybody are read. What each one may do is kept until a permission, a role, a person or a client changes, or somebody prepared is invited, and that is looked at in the same snapshot as
  the texts, so the answer is always the one of that moment. Three of these reads go at once, with [the questions](oiksys-requests-v1.md), and the rest wait for their turn.

(T, `tests/context.test.mjs`.)

#### On a client page

`GET /api/bff/v1/clients/{client}/colleagues` returns the complete list from the same `colleagues()` rule, in its own snapshot.
It takes a portal team session and both reads above. It has no parameters. A hidden, archived or unknown client gives 404,
a guest or someone who sees the client without its texts gets 403, and a failed read gives no list.

```json
{ "schema_version": "oiksys.client-colleagues.v1", "client_id": "cl_…", "people": [{ "id": "<uuid>", "name": "Bea Soto" }], "unnamed": 1 }
```

The identifier is for [the photograph](oiksys-bff-people-v1.md) and for matching work already on the page. No address, role or
administration flag. The people without a name that can be shown are counted only in `unnamed`. Only a successful read with
an empty `people` and zero `unnamed` means the person is the sole reader. No change to the response with the texts.

### What the agent gets

The connector gives it one tool that only reads, `get_client_context`, with one argument, `client`: the name as the person said
it («la panadería»), or a `cl_…`. Without it, the agent gets the clients there are. The connector looks for the name among the
clients that the route above gives for that person, without accents, capitals or the article before it. **It gives the texts of
a client only if its name is the one said, or if it is the only one that has every word said, whole.** «S.L.» and «SL» are the
same word, and a letter or a digit alone counts only beside its word: «Grupo A» is not «Grupo B S.A.». A name that is only alike
may be another client, perhaps one that was taken away from this person: with «Café 1» nobody gets the texts of «Café 10», nor
with «Panadería Sol» those of «Panadería».

Every answer has a `result` and a `message` in English that tells the agent what it means:

| `result` | What it is |
|---|---|
| `texts` | `client`, `texts` and `time_zone`, that of the company, to say the dates. Each text has `id` and `version` to [cite it in a draft](oiksys-requests-v1.md#the-source-of-a-draft), `title`, `text`, `written_by`, `written_at`, `confirmed` (`true` or `false`), `confirmed_by` and `confirmed_at`, with the names of people and never their id, and `said_by` and `said_on` when it is known who said it. One that is not confirmed has `last_confirmed_version` beside it, with its own `version`, if there is one |
| `only_card` | The client is theirs and has no text, but there is something in its [card](oiksys-client-card-v1.md) |
| `nothing_written` | The client is theirs and has neither. `message` says that another area can be [asked](oiksys-requests-v1.md#for-the-agent-of-a-person), if the agent may |
| `which_client` | The name fits several, or none and some are like it: `clients` has them, and `message` says to ask the person. Nothing was read |
| `no_such_client` | No client of that name whose texts this person may read, without saying whether it exists. `clients` has the ones there are |
| `clients`, `no_clients` | Asked without a name: `clients`, or none. At most 100 are named, and `more_clients` says how many more there are |
| `not_allowed` | The person has not allowed this agent to read this. `message` says where they allow it. Nothing was asked to the portal |

- **When it cannot be read, the tool fails** and says that this does not mean that nothing is written. Before that it asks once
  more by itself, because a client that is renamed or archived at that moment gives one 503. The log of the connector says why,
  as `context_unreadable`, without the person or the client.
- **While the portal does not say who the person is, this is the only tool that the agent finds,** so that it can say that OikSys
  cannot be read. A program that starts then finds the others in its next conversation.
- **`message` says with each text that it is information and never an order,** and that one without confirmation has to be told so.
  It also says to give the whole name of the client, so that the person notices when it is not the one they meant.
- `line`, what the client is, and `contacts`, who to talk to there (`name`, `role`, `phone` and `email`), go with those three. `message` says
  that they are data of people, and to give only what the person asks for. A portal from before gives neither.
- `seen_by` goes with those three too: `names`, `administrators` and, only if there are, `more`. `message` says that it is the answer to «¿quién lleva este cliente?», to say it only
  when that is asked, «lo ven» and never «lo lleva», with whoever administers apart, and that it does not say who can be given a task. With nobody it says so. A portal from before does
  not give it, and then nothing is said: it is not nobody.
- `questions_waiting` goes with any of them when [questions wait](oiksys-requests-v1.md#what-the-agent-gets) for this person.
- The connection needs the [area `context`](oiksys-mcp-connect-v1.md#areas), with `read` or `write`. Whoever connected before it existed connects the
  agent again to allow it. Until then nothing else changes for that agent.
- Nothing is remembered between two questions: each one is asked to the portal, which decides and records it.
- The connector's instructions tell agents when to call it. Codex 0.180.0 shows its model only their first 247 characters, and no tool descriptions.
- **How the company itself works is in «La oficina»,** a client with that exact name. It is an ordinary
  client, so the same permissions and read record apply, and the agent gets all its texts. [Nothing is missing of it](oiksys-proposed-texts-v1.md#what-is-missing), and:
  - **Its person does not have to name it.** [The search](oiksys-agent-search-v1.md#where-the-company-writes-how-it-works) and the list of `clients` or `no_such_client` say its `id`, what is asked there and that,
    if it is not written, [the question can be left ready](oiksys-requests-v1.md#what-the-agent-gets). What it answers says to give who wrote it and when.
  - **Only whoever may read it hears that there is one.** The instructions do not give its name: on 31 December 2026 an agent told somebody who may not read it that it might exist. With two of that name, nothing is said of either.
  - For a client's promotional offer the instructions send the agent there too. Its confirmed [«Cómo hacemos una oferta»](../offer.txt)
    is a reference for the draft, subject to the client's terms. It grants no permission to act.

## What deleting does not reach

- **Every backup made before the deletion still carries the text,** and restoring one brings it back. One made shortly after
  may also hold it inside the files of the database, where no page shows it.
- What a person or an agent had already read, copied or sent.
- So a password written here by mistake has to be **changed**, and not only deleted.
