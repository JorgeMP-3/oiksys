# What the agents have read of a client: `oiksys.agent-reads.v1`

Of which client, which agent and when. **Never what was read, nor its title.** A person has what their own agents read, in Mi perfil,
and whoever administers has everybody's, in the record of Administración. Both are only for a person with a session of the portal:
no agent and no service gets them.

Nothing is written for this. Each answer to an agent already leaves its line in the same transaction, or is not given:

| What it is | Where it is kept | In the answer |
|---|---|---|
| The texts of a client were given to an agent, also when there was none yet | [`oiksys_context_reads`](oiksys-context-v1.md#for-the-agent-of-a-person), with a client | `known` |
| A request about a client was given to an agent: `read`, and `drafted` and `prepared_message`, whose answer carries the question | [`oiksys_request_log`](oiksys-requests-v1.md#what-is-recorded), with a connection. The client is that of the request, also of one deleted since | `questions` |

They are two different things to have read, and one call may be both: a request whose answer is a text of the client leaves the two.

**What is not here:**

- **The lists.** The one of the clients is of no client. The one of the requests names clients and has no words, and the log does not
  say which ones were in it (`listed`).
- **What an agent asked** (`prepared`, `asked`): the words are its own. **What a person did by hand** has no connection.
- **The reads of the applications** (`oiksys_app_reads`, [`oiksys.app-reads.v1`](oiksys-app-reads-v1.md)): they are not of what is known of a client.

## Who has what

| Route | Who | What it gives |
|---|---|---|
| `GET /api/bff/v1/agent-reads` | The team | What their own agents read |
| `GET /api/admin/agent-reads` | Whoever administers | What everybody's read, their own too, with the name of each person |

- **Only of a client whose texts that person may read now,** by [the same function](oiksys-context-v1.md#who-may) as the page and the
  agents, in the transaction that reads the lines. It is asked of whoever looks. So a client that is taken away from somebody leaves
  their list, and comes back with the permission. An archived one is in nobody's.
- **Whether somebody administers is asked again in that same transaction.** Whoever stops while the answer is prepared gets 403.
- **What is left out is not counted or named.** Whoever administers reads on the page that only the clients they can read are there.
  An owner has no permission to read until somebody gives it, and until then has no lines.
- **An agent that was disconnected, or whose person left, stays,** with its name.

## The answer

`?agent=<connection>` and `?client=cl_…` leave only those, each one once at most. Anything else is 400.

```json
{"schema_version": "oiksys.agent-reads.v1", "days": 30, "total": 1, "lines": [
  {"day": "2026-12-30", "agent": {"id": "<uuid>", "program": "Claude Code"}, "client": {"id": "cl_…", "name": "Panadería Calamiga"},
   "known": 3, "questions": 1, "last_at": "2026-12-30T08:22:00.000Z",
   "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}}],
 "agents": [{"id": "<uuid>", "program": "Claude Code", "person": {"id": "<uuid>", "display_name": "Bea Ejemplo"}, "last_at": "…"}],
 "clients": [{"id": "cl_…", "name": "Panadería Calamiga"}]}
```

- **One line for each day, agent and client** of the last thirty days, counting today, from the last one. The day is the one of the
  [company](../../deploy/example/README.md#sitejson). An agent asks many times in one conversation: `known` and `questions` say how many
  times it was given each thing, and `last_at`, when it was the last one of the two.
- **`agent.id` is its [connection](oiksys-agent-connections-v1.md).** Connecting the same program again makes another agent. `program` is
  the name that it gave itself, and nobody has checked it.
- **At most 100 lines.** `total` says how many there are. With an agent and a client there are never more than thirty, so each line can be reached.
- `person`, `agents` and `clients` go only to whoever administers. The last two are what there is to choose from, whatever was chosen.
- A name of a person that holds an address comes out empty, also with another character that is read as `@` («＠», «﹫»).

| Answer | When |
|---|---|
| 400 `invalid_request` | Another parameter, one repeated, or one that is not an identifier |
| 401 | No session |
| 403 `forbidden` | A guest. Somebody who does not administer, in the second route. A session of Plane that is of nobody in OikSys, in the first |
| 405 `method_not_allowed` | Anything but `GET` |
| 503 | It cannot be read. It never means that nobody has read anything |

## On the pages

- **The name of an agent goes between quotes that it cannot close,** because a program can give itself a whole sentence as its name. In the
  record it is not in the sentence, which names whose agent it is, but under it.
- **Two agents of one person with the same name** say since when each one is connected, as the connector knows it. When that is not known, or is
  the same minute, they have a number too.
- **Mi perfil → «Tu agente»:** the last five, and the rest folded. It says that whoever administers sees it too. It does not need the
  connector to answer, and with the door for the agents closed it is there while there is something to show.
- **The page of a client, under «Lo que sabemos»:** the last time that an agent of whoever looks read it, with the first route and `?client=`,
  and a link to all of it. It says «lo que había aquí», because the text may have changed since, and «miró aquí» when there is none now.
  With nothing read, or for whoever may not read the texts, it says nothing. When it cannot be read, it says so.
- **Administración → «Registro» → «Lo que leen los agentes»:** apart from what people change, by days, with an agent and a client to choose.
  With the door for the agents closed, it is there while there is something to show.

**Time deletes nothing** of the two tables. The thirty days are only what is shown.
