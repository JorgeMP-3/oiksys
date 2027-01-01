# What each agent has done: `oiksys.agent-reads.v1`

Three lists, of which client, which agent and when: what it **read** of a client (`lines`), what it **asked** an application for (`asked`) and the
**changes** that it proposed (`changes`), each one with its yes and its result apart. **Never what was read, nor its title.** A person has what their
own agents did, in Mi perfil, and whoever administers has everybody's, in the record of Administración. Both are only for a person with a session of
the portal. The [company activity read](oiksys-agent-activity-v1.md) may repeat selected lines of the administrative view, with a separate
grant. It gives one outcome per visible proposal and one anonymous total of discarded proposals. It never gives
the lists, consultation counts, the private record or the words of a change.

[What is only of its person](#what-is-only-of-its-person) (`personal`), their mail and their conversations in a program of outside, goes apart, and only that person has it.

Nothing is written for this. Each answer to an agent already leaves its line in the same transaction, or is not given.

In Mi perfil only, [a separate read](oiksys-proposal-card-v1.md) can open a retained proposal for the person whose agent prepared it. Neither record includes its words.

## What it read of a client

| What it is | Where it is kept | In the answer |
|---|---|---|
| The texts of a client were given to an agent, also when there was none yet | [`oiksys_context_reads`](oiksys-context-v1.md#for-the-agent-of-a-person), with a client | `known` |
| A request about a client was given to an agent: `read`, and `drafted` and `prepared_message`, whose answer carries the question | [`oiksys_request_log`](oiksys-requests-v1.md#what-is-recorded), with a connection. The client is that of the request, also of one deleted since | `questions` |

They are two different things to have read, and one call may be both: a request whose answer is a text of the client leaves the two.

**What is not here:**

- **The lists.** The one of the clients is of no client. The one of the requests names clients and has no words, and the log does not
  say which ones were in it (`listed`).
- **What an agent asked** (`prepared`, `asked`): the words are its own. **What a person did by hand** has no connection.
- **What an agent proposed to be known of a client** ([`oiksys.proposed-texts.v1`](oiksys-proposed-texts-v1.md)): that is only for its person, and no count has it.

## What it asked an application for

One line for each day, agent, application and same clients, from [`oiksys_app_reads`](oiksys-app-reads-v1.md): what was asked in Citas and in Tareas.

- **It says for which clients it asked, and never what it was given,** nor that there was something. «My tasks» asks for every client that its person
  has there, also those without a task. So it does not prove which tasks the agent saw, and the page says so.
- **What it looked for is here under «Búsqueda»** ([`oiksys.agent-search.v1`](oiksys-agent-search-v1.md)), of which clients something came out and never what. `app` is `oiksys`, and it is seen with `clientes · leer`. A search in which nothing
  of a client came out has no line. The texts that it was given are also counted above.
- **What it read of Inicio is here under «Inicio»** ([`oiksys.agent-home.v1`](oiksys-agent-home-v1.md)), in the same way. `app` is `oiksys-home`. That reading also gives an agent the changes of this page, in the same words, and nothing else of it.
- **What the portal reads to prepare a change is not here:** the agent does not get it, and the change has its own line.
- An agent of before 30 December 2026 has the name of another line in sight, or none: that log did not keep it.

## The changes that it proposed

One line for each change, that is [a list with one yes](oiksys-proposals-v1.md). The ones of one task at a time, of before
31 December 2026, are read from their own log. **The yes, the doing and the result are three things,** and each one is said only if it is written down.

`yes_at` is the last yes, always of its own person, or `null`: nobody has said it, or they took it back before anything began. `at` is when it came to its `state`:

| `state` | What is known |
|---|---|
| `waiting` | Nobody has decided yet. With a `yes_at`, the yes was given while the application was off for the agents, nothing was done, and it takes another one |
| `doing` | There is a yes, and it is being done. Of a task, for one minute at most |
| `discarded` | Its person said no |
| `expired` | Nobody decided in 24 hours |
| `withdrawn` | It stopped being valid before that: its permission was taken away or, with `taken`, its own agent took it back |
| `done` | It is done, or it already was as the change wanted it |
| `partly` | Of a list: some things are done, and the rest are not or nobody knows |
| `refused` | There was a yes, and nothing was done |
| `unknown` | There was a yes, and **nobody knows whether it was done.** Also a task whose result is not written down one minute after the yes, and an event that this version does not know |

- **`changed: true`:** [the agent changed it](oiksys-proposals-v1.md#changing-it-and-taking-it-back) while it waited. It is one line, of what there is now, and `prepared_at` is when that was prepared: «Lo cambió tu agente hoy, a las 12:30». **`taken: true`,** with `withdrawn`: the agent took it back,
  and it is said so, «Lo retiró tu agente». It is never a no of its person. Without it, an agent of before or a permission that went is «Nadie contestó», as always.
- **`closed: true`,** only in what each person has of their own: it waits, and they cannot answer it now, because it is not in Inicio any more. They have lost a client of it, or the permission to do it there.
  It does not say which of the two, nor the name of the client. With the permission back within the day, it waits for them again. When nobody can know it, it is not said.
- **`changes.lost`,** only in what each person has of their own: what waits of a client that they do not see any more. It is not among the `lines`, and nothing says of whom it was: only what kind of change, how many `things`, which agent and when.
  They cannot answer it, so every one is `closed`. With the client back within the day it is a line again. With `?client=` it is empty.
- **Each client has its figures:** `things`, how many it was going to change; `made`, how many are done; `unknown`, of how many nobody knows. What is left was not done.
- `change` is the identifier with its version, and `purpose`, what the card of the program calls it, for a page without words of its own. `null` when it has no card any more.
- **`href` leads to where it can be looked for in its program,** because no name is kept: the task, or, of a list of which nobody knows something, the tasks of
  the client where it is. A list where all is known has none, nor one with more than one client to look in.
- `to`: to whom a task was going to be handed over, or who was going to have a new one. Only those changes have it and, of a list, when everything in sight is for the same person. A new task [for oneself](oiksys-proposals-v1.md#for-oneself) has `for_you: true`. With neither, nobody knows any more for whom it was: it was discarded or expired.
- The reason of a refusal is in the logs, and not here. Nor is a change that its program did not prepare: nobody was asked anything.

## What is only of its person

An operation whose card says `por_cliente: false` is of a person and of no client: [the mail](oiksys-mail-v1.md), and any
[program of outside](oiksys-outside-mcp-v1.md), or a message by [the bot of the company](oiksys-telegram-v1.md). `personal` has it, in two lists, for the person whose agent it was:

- **`asked`:** one line for each day, agent and read. `read` is the identifier with its version, and `purpose`, what the card calls it. It says that the
  agent asked for it, and not that it was given something: when the account was not connected, or there was no such channel, the line is the same.
- **`changes`:** one line for each reply or message that the agent prepared, with [the same states](#the-changes-that-it-proposed) but `partly`, because it is one
  thing. `done` is that it left, `refused` that it did not, and `unknown` that **nobody knows whether it left.**

**Whoever administers has none of it:** neither a line, nor a number, nor that there is more. In their answer `personal` is not there, not even empty,
the hour of an agent is the one of what is of a client, and an agent that only did personal things is not among `agents`.

- **Never what was read, nor the words, nor where or for whom.** That is not in the logs, so nobody can be told either. The one exception is who a [message by the bot of the company](oiksys-telegram-v1.md#5-a-message-to-somebody-of-the-company) was for: the log has it, and no answer gives it.
- **It asks for no permission of today:** it already happened, and it is theirs. It stays when the agent is disconnected and when the program is taken away from the person.
  An application that is not installed gives nothing, as in the rest.
- **With `?client=` both lists are empty.** With `?agent=` they have only that agent.
- **A new program needs no code here:** its name and its `purpose` are the ones of its card.

## Who has what

| Route | Who | What it gives |
|---|---|---|
| `GET /api/bff/v1/agent-reads` | The team | What their own agents did, and `personal` |
| `GET /api/admin/agent-reads` | Whoever administers | What everybody's did, their own too, with the name of each person |

- **Only of a client whose texts that person may read now,** by [the same function](oiksys-context-v1.md#who-may) as the page and the
  agents, in the transaction that reads the lines. It is asked of whoever looks. So a client that is taken away from somebody leaves
  their list, and comes back with the permission. An archived one is in nobody's.
- **In `asked` and `changes`, only of an active client that they may read now in that application:** `clientes · leer` and the `leer` of the application, as
  in its own page. An application that is not installed gives nothing. Of a line with several clients, only the ones in sight are named, and the
  state of a list comes from those alone: with one client out of sight, nothing says that there are more.
- **Whether somebody administers is asked again in that same transaction.** Whoever stops while the answer is prepared gets 403.
- **What is left out is not counted or named.** Whoever administers reads on the page that only the clients they can see are there.
  An owner has no permission to read until somebody gives it, and until then has no lines.
- **What has no client is not in `lines`, `asked` or `changes`,** for anybody. It is in [`personal`](#what-is-only-of-its-person), for its person alone.
- **An agent that was disconnected, or whose person left, stays,** with its name.

## The answer

`?agent=<connection>` and `?client=cl_…` leave only those, each one once at most. Anything else is 400.

```json
{"schema_version": "oiksys.agent-reads.v1", "days": 30,
 "total": 1, "lines": [
  {"day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "client": {"id": "cl_…", "name": "Panadería Calamiga"},
   "known": 3, "questions": 1, "last_at": "2026-12-30T08:22:00.000Z",
   "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}}],
 "asked": {"total": 1, "lines": [
  {"day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "app": {"id": "appointments", "name": "Citas"},
   "clients": [{"id": "cl_…", "name": "Panadería Calamiga"}], "times": 2, "last_at": "2026-12-30T08:20:00.000Z",
   "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}}]},
 "changes": {"total": 1, "lines": [
  {"id": "<uuid>", "day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "app": {"id": "plane-tasks", "name": "Tareas"},
   "clients": [{"id": "cl_…", "name": "Panadería Calamiga", "things": 1, "made": 1, "unknown": 0}],
   "change": "plane-tasks.finish@1", "purpose": "Preparar el cierre de una tarea para que yo lo apruebe", "href": "https://plane.example.test/…",
   "prepared_at": "2026-12-30T08:21:00.000Z", "yes_at": "2026-12-30T08:22:00.000Z", "state": "done", "at": "2026-12-30T08:22:01.000Z",
   "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}}]},
 "personal": {
  "asked": {"total": 1, "lines": [
   {"day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "app": {"id": "mail", "name": "Buzón"},
    "read": "mail.written-by@1", "purpose": "Ver en tu correo quién te ha escrito en la última semana y con qué asunto, y leer lo que te ha escrito alguien en los últimos 90 días", "times": 2, "last_at": "2026-12-30T08:23:00.000Z"}]},
  "changes": {"total": 1, "lines": [
   {"id": "<uuid>", "day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "app": {"id": "mail", "name": "Buzón"},
    "change": "mail.reply@1", "purpose": "Preparar una respuesta para que la revises antes de enviarla al remitente",
    "prepared_at": "2026-12-30T08:24:00.000Z", "yes_at": "2026-12-30T08:25:00.000Z", "state": "done", "at": "2026-12-30T08:25:07.000Z"}]}},
 "agents": [{"id": "<uuid>", "program": "Claude Code", "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}, "last_at": "…"}],
 "clients": [{"id": "cl_…", "name": "Panadería Calamiga"}]}
```

- **In `lines`, one for each day, agent and client** of the last thirty days, counting today, from the last one. The day is the one of the
  [company](../../deploy/example/README.md#sitejson). An agent asks many times in one conversation: `known` and `questions` say how many
  times it was given each thing, and `last_at`, when it was the last one of the two.
- **`agent.id` is its [connection](oiksys-agent-connections-v1.md).** Connecting the same program again makes another agent. `program` is
  the name that it gave itself, and nobody has checked it.
- **The day of a change is the one of `at`,** and it is there while that day is one of the thirty.
- **At most 100 lines in each list.** `total` says how many there are. With an agent and a client there are never more than thirty in `lines`.
- `personal` goes only to the person, and `person`, `agents` and `clients`, only to whoever administers. The last two are what there is to choose from in the three lists, whatever was chosen.
- A portal of before 30 December 2026 gives neither `asked` nor `changes`, and one of before 31 December, no `personal`. A page takes that as nothing in them.
- A name of a person that holds an address comes out empty, also with another character that is read as `@` («＠», «﹫»).

| Answer | When |
|---|---|
| 400 `invalid_request` | Another parameter, one repeated, or one that is not an identifier |
| 401 | No session |
| 403 `forbidden` | A guest. Somebody who does not administer, in the second route. A session of Plane that is of nobody in OikSys, in the first |
| 405 `method_not_allowed` | Anything but `GET` |
| 503 | It cannot be read. It never means that nobody has done anything |

## On the pages

- **What nobody knows goes first,** in large, with where to look for it: the last change with something `unknown`, for a week, because nothing says that
  somebody has looked. It stays in its row. Without one, the page begins with the changes.
- **What it consulted is a logo for each client, day and agent,** with the last hour. Pressing it says what it was, and that nobody knows what the agent was given.
  `lines` has one hour for the texts and the requests together, so the page says one.
- **Of a change, who said yes goes apart from whether it was done.** A list has a mark for each thing: full, done; empty, not done; «?», nobody knows. Nobody answering is said
  as an answer. There are three filters and a search, in the lines that came.
- **What is only of its person goes with the rest,** by its day: the drawing of its program where the others have the logo of a client. A reply or a message says
  «Solo lo ves tú», and is called as in Inicio: «Enviar un mensaje», «Enviado», «No enviado», «No se sabe si salió». One of which nobody knows leads too, and it says where to look.
- **Where a list has more than 100, the days before its last line are left out of all three,** so that no day looks empty when it is not. The page says so.
- **An agent is called by its person,** «El agente de Bea». Its own name is there only when that person has more than one, under it, and between quotes that it cannot
  close, because a program can give itself a whole sentence as its name.
- **Two agents of one person with the same name** say since when each one is connected, as the connector knows it. When that is not known, or is
  the same minute, they have a number too.
- **Mi perfil → «Lo que ha hecho tu agente»:** a place of its own. It says what whoever administers sees too, the clients, and what they do not, what is only of this person. It does not need the
  connector to answer, and with the door for the agents closed it is there while there is something to show.
- **The page of a client, under «Lo que sabemos»:** the last time that an agent of whoever looks read it, with the first route and `?client=`,
  and a link to all of it. It says «lo que había aquí», because the text may have changed since, and «miró aquí» when there is none now.
  With nothing read, or for whoever may not read the texts, it says nothing. When it cannot be read, it says so.
- **Administración → «Registro» → «Qué ha hecho cada agente»** opens `?ver=registro&abre=agentes`. The Registro tab returns to
  [changes by people](oiksys-team-v1.md#the-log-get-apiadminaudit-oiksysauditv1). The agent's name opens `abre=agentes:<id>`, with
  what the [connector](oiksys-agent-connections-v1.md) knows of it: what it may do, since when, when it came in last and how it is disconnected. It is asked for with `?agent=`, so more of its own fits. With the door for the agents closed, it is there while there is something to show.

**Time deletes nothing** of these tables. The thirty days are only what is shown.
