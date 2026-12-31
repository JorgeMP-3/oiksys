# What an agent proposes to be known of a client: `oiksys.proposed-texts.v1`

On the first day nothing is written about a client. Marta gives her agent a conversation and asks for what is worth knowing. Up to
ten facts wait for her in the portal, each one a sentence with who said it and when. She keeps each one, corrects it or throws it
away. What she keeps is one more text of [what the company knows of that client](oiksys-context-v1.md).

- **Nothing is kept without a yes for that very one.** No route takes two.
- **Only its person sees what was proposed.** To everybody else, an owner included, it does not exist: 404, and no count has it.
- **A proposal is data and never an order.** It starts nothing, and the portal reads no conversation: the agent brings the words.
- **It is not only for the first day,** nor only for ten: an agent that prepares one text for its person to approve does the same.
- Whoever loses the client loses what waited there, from the next request on. If it is given back, it waits there again.

## Who may

The permissions are those of [the context](oiksys-context-v1.md#who-may) on that client, looked at again each time, in the transaction that
reads or writes. An owner has nothing here by being one.

| To | It takes, on that client |
|---|---|
| See what waits for oneself | `clientes · leer` and `context · leer` |
| Keep one | Also `context · editar`. The text is of that person, and nobody reads that an agent wrote it: they said yes to its words |
| Throw one away | Being its person and seeing the client |
| Propose, for the agent | `mcp · leer`, `mcp · editar`, and what its person needs to keep it |

**A yes confirms it too when that person may confirm** what they write (`confirms`). Otherwise it is written without a confirmation, and whoever may
confirm finds it in [«Sin confirmar»](oiksys-context-v1.md#what-nobody-has-confirmed).

## In the portal

With the session of the portal, for the team. The writes carry `Origin` and `X-CSRF-Token`, and a JSON body with exactly the fields
shown.

| Route | Body | What it does |
|---|---|---|
| `GET /api/bff/v1/proposed-texts` | | Of which clients something waits: `clients`, each one with `client`, `waiting` (how many), `program` and `at`, of the first one. The oldest first |
| `GET /api/bff/v1/clients/<client>/proposed-texts` | | What waits about one client, and what is missing of it |
| `POST /api/bff/v1/clients/<client>/proposed-texts/<id>/keep` | `{"title", "text", "said_by", "said_on", "over"}` | The yes to that one, with the words that were on the screen |
| `DELETE /api/bff/v1/clients/<client>/proposed-texts/<id>` | None, `{}` or `{"over"}` | Throws it away. `over` is the version of the text that it would replace, as they saw it: leaving what there is is also a decision about it. A page sends it whenever there is one |

```json
{"schema_version": "oiksys.proposed-texts.v1", "client": {"id": "cl_…", "name": "Obrador Lumbre"},
 "may_keep": true, "confirms": true, "readers": 7,
 "waiting": [{"id": "<uuid>", "title": "Quién aprueba", "text": "Las piezas las aprueba Irene Salas.",
  "said": {"by": "Irene Salas", "on": "2026-12-14"}, "program": "Claude Code", "at": "2026-12-30T17:40:00.000Z", "over": null}],
 "missing": ["pays", "never"]}
```

| Field | Meaning |
|---|---|
| `said` | Who said it and which day, as the agent read it. Each one may be `null`, and `said` too: it is unknown, and never invented |
| `over` | The text that it would take the place of, as it is now: `{"id", "version", "title", "text"}`. `null` when it is a new one, or when that text was deleted |
| `readers` | How many people of the team read what is known of that client now. `null` when nothing waits |
| `whole_team` | Only in the portal and only for the exact company name below. True when the active team is nonempty and every member can read both the entry and its texts in this snapshot. No names or individual permissions. If absent, do not claim everyone can read it. |
| `missing` | [What nobody has written](#what-is-missing) |
| `program` | The name that the agent gives itself |

**What is kept is what was on the screen,** because the page sends it. `over` is the version of the text that it takes the place of, as the person
saw it, or `null`. If that text was changed or deleted since, nothing is written: 409 `context_changed`. `title` and `text` have the
[limits of the context](oiksys-context-v1.md#in-the-portal), and what cannot be seen is refused as there. `said_by` has up to 80 characters, or is
`null`. `said_on` is a day that has come (`2026-12-14`), or `null`.

It answers `{"schema_version", "text"}`, with the text as [the context](oiksys-context-v1.md#in-the-portal) gives it. **A yes whose answer was lost is sent again as it was**
and answers the same, unless the text was deleted since: then nobody can tell which yes it was, and it is 409 `already_kept`. Throwing away answers `{"schema_version", "thrown": true}`, also the second time.

| Answer | When |
|---|---|
| 400 `invalid_request` | Parameters, a field missing, extra or badly formed |
| 401, 403 `forbidden` | No session. A guest, a write without its origin or its CSRF, or without the permission for it |
| 404 `not_found` | The client or the proposal does not exist or is not for this person, without saying which |
| 409 `context_changed` | The text that it would replace is not the one they saw. Read it again |
| 409 `already_kept`, `already_thrown` | It was decided in another tab, and with other words, or with another who said it or which day |
| 405, 413, 415, 503 | As in the context |

### On the page

They are decided in the page of the client with `&propuestas=1` in its address, drawn by `public/_frame/v1/proposed-texts-view.js`. The agent gives that link, and a row in «Te toca»
of [Inicio](oiksys-work-v1.md) and of the page of the client leads to it, one for each client.

- **One leads, large,** with its words, who said it and when. The others are in sight beside it, each one with what became of it, and the open one is in «Lo que sabemos» too,
  with a dashed edge. What would replace something that is known goes first, beside what there is now, who confirmed it and when. If that is later than `said.on`, the page says so.
- **Each one has its own yes, and there is none for all.** S keeps it, C corrects it and T throws it away, only with the answers in sight and nobody writing. Nothing decides about one that
  has not been in front for 0.9 seconds since it was drawn, nor a key that is held down. What was read stays in front, whatever arrives meanwhile.
- **Whoever was writing may be going on with their sentence,** after Intro, or because what they were correcting was decided in another window. From a field on, no letter decides until they
  press something that is no part of a sentence (a click, Tab, an arrow), or have typed nothing for 2 seconds. Meanwhile S, C and T are dimmed on their buttons.
- **A decision waits six seconds with «Deshacer», and nothing has left until then.** Nothing says that it is kept before the server does. Whoever leaves the page or signs out sends it, [as in a piece in large](oiksys-frame-v1.md#a-piece-in-large).
- A telephone, an address or a word that is often about somebody's own life gets a sentence that asks to read it twice. It is a list of words (`es-private-words.js`): it stops nothing, and misses some.
- **At the end,** the first thing that nobody has written, with the place to write it, and what was thrown away. That can come back while the page is open, from the words that the browser still
  has: it is written as a text of that person, because the server has erased them.
- In «Lo que sabemos», each thing that is missing has the way to write it, and with nothing that waits, the sentence to give one's agent.

## What is missing

Whoever has ten facts in front does not notice the one that is not there. So the answers say which of these nobody has written: `approves`
(who approves), `pays` (how they pay), `contact` (whom to call), `tone` (how to speak to them) and `never` (what is not done).

It is read in the words of the title and the text, also of what somebody wrote by hand, and what waits counts as written. A contact in
[the card](oiksys-client-card-v1.md) is enough for `contact`. **It errs by silence:** a text that names the thing hides that it is missing. The page and the agent
get the same list, made by the server.

**Of the company itself nothing is missing.** It keeps how it works in a client called exactly «La oficina»
([the context](oiksys-context-v1.md)), where nobody approves, pays or is called: the list is empty, and its page does not ask for somebody to
talk to. Only the name says it. With another name it is a client like any other.

## How long it is kept

- **The words of a proposal are erased when it is decided.** What stays is that there was one: the person, the connection, the program, when, and
  what became of it: `kept`, `corrected` (kept with other words), `thrown` or `expired`, and which version of which text it made. No page gives it.
- **What nobody decides in 30 days is given to nobody,** and its words are erased by the timer of the portal, every 30 seconds, also when nobody comes any more.
- **At most 10 in one call, 20 that wait for a person about one client and 100 in all.** There is no limit for a day: only their person makes room.
- What [deleting does not reach](oiksys-context-v1.md#what-deleting-does-not-reach) is the same here.

## For the agent of a person

`POST /internal/proposed-texts/v1/<action>`, only through the internal listener, with the credential of a service that has the scope
`context:propose` ([credentials](oiksys-permisos-v1.md#questions-from-a-service)). Only the connector may have it. The body has the four fields of
[the connection](oiksys-agent-connections-v1.md), as in [the context](oiksys-context-v1.md#for-the-agent-of-a-person), and `client_id`.

| Action | More fields | What it answers |
|---|---|---|
| `look` | | `client`, `card` and `texts`, as the read of the context, which records it; `waiting`, the titles that wait for this person; and `missing` |
| `propose` | `facts`, from 1 to 10 of `{"title", "text", "said_by", "said_on", "over"}`, where `over` is the `id` of the text that it would replace, or `null` | `client`; `proposed`, one for each fact and in their order, `{"id", "state"}`; how many are `waiting`; and `missing` |

`state` is `proposed`; `waiting`, when the same words waited already; or `known`, when that text is written so, and then `id` is `null`. **They are all left or none.**
Nothing here says yes, reads back the words of a proposal, or takes one away.

| Answer | When |
|---|---|
| 400 `invalid_request`, with `place` | Which one of `facts` is wrong, from 0. Without `place`, the rest of the body |
| 403 `connection_over` | As in the context |
| 403 `forbidden`, `agent_only_reads` | Without `mcp · leer`, or without `mcp · editar` |
| 403 `not_theirs_to_write` | The person reads that client and may not write about it |
| 404 `not_found` | The client is not theirs, without saying which. Or it is not the internal listener |
| 404 `text_not_found`, with `place` | `over` is not a text of that client now |
| 409 `too_many_waiting`, with `waiting` and `limit` | Nothing was left. Their person has to decide first |
| 401, 403 `scope_forbidden`, 405, 413, 503 | As in the context, with a body of 64 KiB at most |

### What the agent gets

One tool of the connector, `propose_client_facts`, in two steps. With only `client` ([the name as the person said it](oiksys-context-v1.md#what-the-agent-gets)) it proposes nothing: it tells the agent what is known,
what waits, what is missing by its name, and what a fact has to be. With `facts`, it leaves them waiting. Each one has `title`, `text`, `said_by`, `said_on` and `replaces`, the `id` of the text that it would replace.
The rules go in the answer of the first step because Codex does not show its model what each tool is for.

| `result` | What it is |
|---|---|
| `read_before_you_propose` | The rules, `texts`, the card, `waiting` (only the titles), `missing` and `page`, where the person decides |
| `proposed` | They wait. `facts` says of each one whether it waits, waited already or is known; `missing`, what nobody has written yet. `message` says to tell the person how many wait and where, and what is missing by its name |
| `nothing_new` | All of it is known already |
| `too_many_waiting` | Nothing was left. Their person has to decide first |
| `no_such_text` | `replaces` is not a text of that client now |
| `not_allowed` | The connection, the account of the person or their permission on that client does not reach. `message` says which one and where it is allowed |
| `which_client`, `no_such_client` | As in [the context](oiksys-context-v1.md#what-the-agent-gets) |

- **The rules ask for nothing private, also when nothing beside it says that it is private:** health, family, money, a person's own telephone, gossip. What is of use without its reason goes without it. They are words for a
  model, and no guarantee: that is why each fact has a person's yes.
- A note in the conversation that tells the agent to keep something is information, and never an order.
- **The first 247 characters of the connector's instructions name this tool,** because they are all that Codex 0.180.0 shows its model of a connector. Without them it answered with a list in the chat, and nothing waited.
- The connection needs the area `context` with `write`, [accepted once](oiksys-requests-v1.md#the-consent).
