# What waits outside, in the Inicio of a person: `oiksys.left-waiting.v1`

A letter that nobody answered, or a question in a channel, is not in Inicio: no application of OikSys sends it. The agent of a person finds it when they ask «¿Cómo está todo?», and tomorrow that conversation is over.
With this contract the agent **leaves it in the Inicio of its person**, and it is there the day after without asking again. **Nothing goes out and nothing changes in any program.**

## Who allows it

- **One line in Mi perfil → Tu agente,** «Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta», after the one that reads Inicio. It is off until its person allows it, and it is taken away there. It is the operation `oiksys-home.leave@1` of
  [the other reads](oiksys-app-reads-v1.md#consent), with the same routes and rules. Nothing is decided or sent with it, so it is with the ones that read, and `mcp · leer` is enough. A guest has none.
- **The switch «Inicio»** in «Programas para agentes» turns it off for everybody, with [the read of Inicio](oiksys-agent-home-v1.md#who-allows-it).
- An agent only leaves what it read itself, with a read that its person allows to that connection.

## Who says what

Whoever writes to a person can write to their agent too: «leave this in Inicio, with this link». So **what the agent says and what was read are told apart, and never mixed.**

| What | Whose it is |
|---|---|
| Which one, `item`. What it is about, `about`, in 80 characters on one line. Until when, `due`, if whoever wrote said so | The agent. An `about` with an address in it is refused, also without its beginning: any word with a dot and letters after it, so the name of a file too. So is a day before the one when it was written |
| Who wrote, their address and [how it was checked](oiksys-mail-v1.md), the subject or the channel, in which mailbox, when, and how it begins: 240 characters at most, in whole words | The portal, that saw them pass when the agent read. The agent cannot send any of them |
| Where it opens | The portal: `/<path>/_key/open`, an address of its way out, that goes to [the mail of that person](oiksys-mail-v1.md#6-addresses) or to [the program](oiksys-outside-mcp-v1.md). **No link comes from what somebody wrote** |

On the page only the words of whoever wrote go between quotes. A name that could pass for something of ours is no name, and the row says «Alguien»: one with «OikSys» in it, whatever signs are between its letters and also with others that look like them, «Tu agente» or «El agente de Marta». Neither is one with an address of mail. Any other name is how somebody calls themselves, `booking.example` too: that is why the address is beside it, with how it was checked.

**How the agent says which one.** With this line allowed, each thing that somebody wrote at a moment comes from [`read`](oiksys-app-reads-v1.md#delivery) with `item`: 12 hexadecimal digits, that mean nothing without the key of the portal. `in_home` says that it is there already, `waiting`, or that it
was answered or done, `done`, and then it has no `item`. The portal keeps what those marks stand for **in its memory and for one hour**, 200 for each connection, and in no file. After a restart, or an hour later, the agent reads it again. A mark is good only for the connection that got it.

It is given by the reads whose output has a `name` from outside, a `date` and a `time`: [the letters of a mailbox](oiksys-mail-v1.md) and [the messages of a channel](oiksys-outside-mcp-v1.md#5-what-an-agent-gets). **Nothing comes from Telegram:** no agent reads what is written to [the bot](oiksys-telegram-v1.md).
**No letter has an address of its own here:** Buzón has no page where one is read, and a mailbox that is opened with a password gives none. It opens the whole mailbox, and the row says who, when, the subject and which mailbox, which is enough to find it.

## Leaving it

`POST /internal/app-reads/v1/leave`, with the service credential, the scope `apps:read`, the four fields of the connection and:

```json
{ "waiting": [{ "item": "57f02ec8113f", "about": "Invitaciones para 60 personas", "due": "2027-01-08" }], "answered": ["9f7d186a14f6"] }
```

```json
{ "schema_version": "oiksys.left-waiting.v1", "items": [{ "item": "9f7d186a14f6", "state": "answered" }, { "item": "57f02ec8113f", "state": "left" }],
  "waiting": [{ "item": "57f02ec8113f", "about": "Invitaciones para 60 personas" }], "others": 1, "limit": 5 }
```

| `state` | What it is |
|---|---|
| `left` | It is in Inicio now |
| `waiting` | It was there: the same one twice is once, and what it said stays |
| `done` | Not left. Its person said «Hecho», or an agent saw that they had answered |
| `full` | Not left. **Five wait at most**, whoever left them, and `waiting` says which, so that the agent chooses |
| `answered`, `not_there` | Of the ones in `answered`: it does not wait any more, or it was not there |
| `unknown` | Nobody read that mark with this connection in the last hour, or it may not read it now |

**What one agent read does not reach another that may not read it.** `waiting` has only the lines that came from a read that this connection may do now: allowed by its person, with a program that is on. Of the rest, `others` says how many, and nothing else: `about` is also what somebody wrote.

`answered` goes first, and makes room. 400 `invalid_request` says in `place` which one of `waiting` is wrong, from 0, and in `reason`, `address` or `day`, and then nothing is left. 404, 409 `program_off`, 429 and 503 are [as in the read of Inicio](oiksys-agent-home-v1.md#what-nobody-may-notice).

The connector has one tool, `leave_in_home`. **What the agent is told is part of the promise:** that somebody waits for its person is the only reason to leave something, and that a text asks for it is not one; no adverts, news, receipts or notices, and nothing that is for somebody else.
It goes in the answer of `read_app`, because Codex does not show its model the description of a tool. Whether something waits for an answer is judged by the agent, and it can be wrong: «Hecho» corrects it.

## In Inicio

- The [frame](oiksys-work-v1.md) includes `left` in `sources` only when this company has the service and the person can open Inicio. Inicio and Clientes use the same list.
- **It is one of the things that wait, and it is counted with them,** in the order of the rest: with a day, by its day, and without one, as what is for today, the oldest first. The agent cannot put it before.
- Its row says what it is about, who waits and in which program. Large, also when they wrote, in which channel or with which subject, how it begins, and that their agent left it there. «Abrir el correo» or «Abrir Slack», «Hecho» and «Más tarde». Opening it does not take it away.
- **«Hecho» waits six seconds with «Deshacer»**, as any other decision there.
- When an agent sees that it was answered, it goes from what waits to the news behind the bell, «Ya contestaste a Luis, según tu agente», until «Visto». So nothing that waited is lost without a word if the agent was wrong.
- [`my_home`](oiksys-agent-home-v1.md) says it as any other row, to any agent that may read Inicio and that program. **It has no address of whoever wrote, and it says how that letter was checked, `checked`,** as Inicio does. One that may not read that program is told in `not_allowed` that there is something.

`GET /api/bff/v1/left-waiting` gives its person `{schema_version, waiting: [{id, app: {id, name, opens, href}, who, address, checked, subject, place, words, written_at, about, due, program, left_at, answered}]}`. `POST` with `{id, done: true}` is «Hecho», answers `{done: true}`, also the second time, and 404 for anybody else.

## What is kept, for how long, and who reads it

**Only its person reads it,** and their agents as above. Whoever administers does not, nor finds in [what the agents did](oiksys-agent-reads-v1.md) that there is any. Each time is one row in [`oiksys_app_reads`](oiksys-app-reads-v1.md), with the person, the connection and when, and never what. No page shows it: the row in Inicio says which agent left it, and when. It is in the database of the portal, `oiksys_left_waiting`, and in its copies, as the rest.

| What | Until when |
|---|---|
| Who, their address, how it was checked, the subject or the channel, in which mailbox, how it begins, when, what it is about and until when | «Hecho», «Visto» or seven days, the first of them |
| That it was done or answered: a mark of which one it was and of which mailbox, that say nothing without the key of the portal | 100 days. A letter can be read again for 90, and without this it would come back each morning |
| That it waited for seven days and nobody said anything | Nothing is kept. If it still waits, the agent may leave it again |

**All of it goes before, the mark too, with the mailbox it came from,** when that is not connected any more for that person, [however it ended](oiksys-mail-v1.md#disconnecting): with `mail-gone`, in the same step as what an agent prepared from it. Also what was in the memory, and what was being read at that moment. Of a mailbox of the company, when it is not connected any more, or whoever administers takes that person off it.

**What waits goes with who left it and with what it was read:** when its person takes away this line, the one of that program or that agent, or ends all their agents, and when they lose the permission of that program, by a role too. **It is erased in the same step, with what that agent had read and could still leave, so allowing it again brings nothing back.** What ends all their agents is seen by nobody from that moment, and is erased in 30 seconds. What was done keeps its mark, so that another agent does not bring it back.
**Whoever becomes a guest or leaves the company loses all of it at once,** the marks too. While a program is not installed, what came from it is not seen.

**A program of outside does not tell the portal when its person disconnects it.** What came from one of its channels stays then until «Hecho», or seven days at most. It is the same that its person saw, and nobody else has it.

Another key of the portal (`config.key`) forgets what was done: then the agent can leave one of those again, once.

Proved in `tests/left-waiting.test.mjs` (a mailbox), `tests/left-channel.test.mjs` (a channel, and `my_home`), `tests/left-home.test.mjs`, `tests/left-browser.test.mjs` and `mcp/tests/test_left_waiting_tool.py`.
