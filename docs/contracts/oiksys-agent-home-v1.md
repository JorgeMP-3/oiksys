# The agent of a person reads what that person has in Inicio: `oiksys.agent-home.v1`

An agent that tells its person something else than their own Inicio is not believed twice. With this reading it answers «¿Qué tengo hoy?» with what they have there, in its order and in the words
that they read there, and «¿Qué ha pasado con lo que me preparaste?» with what became of each thing. The [connector](oiksys-mcp-connect-v1.md) has one tool for it, `my_home()`. **It only reads:**
nothing is decided, sent, marked as seen or put off from here. To leave there what waits outside is [another line and another tool](oiksys-left-waiting-v1.md).

## Who allows it

- **One line in Mi perfil → Tu agente,** «Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó», the first one of each connection, also in a company without any application. It is off
  until its person allows it, and it is taken away there. It is the operation `oiksys-home.read@1` of [the other reads](oiksys-app-reads-v1.md#consent), with the same routes and rules.
- **One switch in Administración,** «Inicio» in «Programas para agentes» ([`agent_program.oiksys-home`](oiksys-config-v1.md#company-switches-for-agents)), turns it off for everybody.
- It asks for no permission of its own besides `mcp · leer`, which is the one to have an agent. A guest has none.

**What a person has not allowed to that agent stays closed also through here:**

| What | With what it is read |
|---|---|
| Their [first days](oiksys-bff-my-arrival-v1.md), when Inicio welcomes them | The line of Inicio. A colleague's appointment or confirmed note needs the same read as below |
| What an application puts in Inicio that has a read or more in «Permitir», as Citas and Tareas | The line of Inicio, and also any one of those reads. Without it, not a row nor an appointment of it |
| What one puts there that has none, as Campañas: the piece, who asks and **the words of the change that they ask for** | The line of Inicio |
| The questions between areas, what is known of a client and nobody has confirmed, what changed in it and what an agent proposed for it | Also «Lo que sabemos», that comes with the connection |
| What became of a change that was prepared in a program, and the one that waits for a yes | Also a read of that program or, where it has none, the change itself. **What this same agent prepared, with the line of that change alone,** while it is allowed: the line of Inicio says «lo que me preparó». Not an answer to a letter, which needs the letters to be read |
| Of those, what goes to one person or place: [the answer to a letter](oiksys-mail-v1.md#preparing-a-reply), a message [by the bot](oiksys-telegram-v1.md#5-a-message-to-somebody-of-the-company) or [to a program of outside](oiksys-outside-mcp-v1.md#6-the-yes-and-writing-once) | The same, and nothing else. [What its row says in the page](#which-one-it-is), and **never an address nor an account** |
| A [new letter](oiksys-mail-v1.md#writing-first) | To a contact in the card of a client that they see, also «Lo que sabemos», which has that contact, and it is told as the others. To somebody who only wrote to them, or without «Lo que sabemos», only that there is one and what became of it |
| [What an agent left there](oiksys-left-waiting-v1.md) from their mail or from a channel | Also a read of that program |
| Problems and Herramientas that somebody handed in | The line of Inicio |

What stays closed is named in `not_allowed`, with the name of its place, only to whoever has something there. Where the person has no permission any more there is nothing to allow, and it is not named.

## One Inicio, for the page and for the agent

**The rows, their order and their words come out of one place for both.** The portal runs the same modules as the page, without a page:

| What | Where |
|---|---|
| What is read, and from whom | [`home-reads.js`](../../public/_frame/v1/home-reads.js) |
| Which rows there are and in which order, how many wait and the appointments of a day | [`home-model.js`](../../public/_frame/v1/home-model.js) |
| What each row says: its name, its line, who said what of it, and how what could not be read is called | [`home-words.js`](../../public/_frame/v1/home-words.js) |
| What is asked again, what failed | [`home-state.js`](../../public/_frame/v1/home-state.js) |
| When to show the welcome, which clients and which colleagues come first | [`first-day.js`](../../public/_frame/v1/first-day.js) |
| How a change that an agent prepared ended, and why | [`agent-record.js`](../../public/_frame/v1/agent-record.js), [`proposals-model.js`](../../public/_frame/v1/proposals-model.js) |

Whoever changes what Inicio shows changes it there, and both change. `tests/agent-home-page.test.mjs` opens the page of four people in a browser, reads it, and compares it with what their agents are told: it fails when
one of the two changes alone.

**What only the browser of that person knows, the agent does not,** and the connector says so: what they left for later comes in its place as if they had not, the news that they have already seen are still news, but for [the answers to their questions](#what-the-connector-asks), and
what somebody withdrew today is told each time and not once. What was done since yesterday, the ordinary list of clients and their pictures stay on the page.

## Their first morning

When Inicio welcomes this person, the answer also has `arrival`. The connector leads with it even when nothing waits.

```json
{ "arrival": {
  "invited_by": "Marta Vidal",
  "clients": [{ "id": "cl_…", "name": "Obrador Lumbre", "by": "Marta Vidal", "url": "/next/clientes/?cliente=cl_…" }],
  "more": 0,
  "team": [{ "name": "Marta Vidal", "line": "Administra. Si te falta algo, pídeselo" }],
  "guide": { "title": "Tu primer día", "url": "/next/guias/?abrir=primer-dia" }
} }
```

- Only during the same seven days from first sign-in as [my-arrival](oiksys-bff-my-arrival-v1.md), with an invitation and a quiet Inicio. The portal checks that in the last permission snapshot. Otherwise this field is absent. There is no person to choose or date to pass in.
- `invited_by` and each `by` are names, omitted when unknown. Of the clients the agent can read, up to four come first, with today's appointments first. `more` counts the others. «La oficina» never counts as a client here.
- Before the first assignment, `clients` is empty and `more` is zero. `team` names the first two people who can grant access, or fewer if there are fewer to name. `request` has the `url` of Inicio and a `state` of `ready` to send there, `copy` to copy the message when sending is unavailable, or `sent` when they already asked. The agent only points to the request.
- In that case, if the person can see «La oficina», `office` has its `name`, `url` and, inside the portal only, `id` for the read record. It contains no notes. The connector makes the links absolute.
- With clients, `team` has up to four names and the lines that go with them, including whom to ask for access. These come from today's appointments, recent approvals already sent to Inicio, confirmed notes and the colleagues [this person can ask](oiksys-bff-my-team-v1.md). A separate application read on the page of a client is outside the Inicio pass, so a detail or an ordering that depends on that read can be missing. No directory, person identifiers, photos or addresses. As for other rows, the portal records the clients and the versions of the notes it quotes.
- `guide` goes to «Tu primer día» at the address the page uses in this installation. The connector makes that address and the client links absolute.

## What the connector asks

`POST /internal/app-reads/v1/home`, with the service credential, the scope `apps:read` and the four fields of the connection that go in [any other read](oiksys-app-reads-v1.md#delivery). No other field is accepted: it is always all of it.

```json
{ "schema_version": "oiksys.agent-home.v1", "today": "2026-12-31", "count": 6,
  "waits": [
    { "title": "Cartel de Reyes", "says": "Nora lo necesita mañana", "asks": "Nora Vidal espera tu visto bueno", "from": "Campañas", "client": { "id": "cl_…", "name": "Obrador Lumbre" }, "for_day": "2027-01-01",
      "wrote": [{ "by": "Bea Soto", "text": "El precio, a 18 €. Y el roscón, más grande.", "when": "Lo pidió Bea Soto el martes a las 16:20" }], "since": "Hoy a las 9:05", "url": "/next/?abre=…" }],
  "more": 0,
  "day": [{ "time": "11:30", "title": "Prueba de la carta", "client": { "id": "cl_…", "name": "Obrador Lumbre" }, "noted_by": "Luis Pardo", "past": true, "url": "/next/?abre=…" }],
  "next": [], "notices": [],
  "prepared": [{ "what": "Mover una cita", "clients": [{ "id": "cl_…", "name": "Obrador Lumbre" }], "prepared": "hoy, 10:29", "by": "Claude Code", "by_you": true, "answer": "Dijiste que sí. Hoy, 10:31.", "result": "Hecho", "about": "del miércoles 20 de enero de 2027, de las 10:00 a las 13:00" }],
  "prepared_more": 0,
  "failed": [], "partial": [], "disabled": [], "not_allowed": ["Citas"], "not_offered": [] }
```

- **`waits`** is what the page has in «Te esperan», **in its order**, with what was withdrawn today in its place (`withdrawn: true`, and it asks for nothing). `count` is the number that the page says, and `more`, how many of them are not here: fifty at most.
  `title`, `from` (the name of its application, or of its place), and `url`, where it opens in the portal, are always there. The rest, when there is something to say:
  - `says`, the line under its name. `asks`, what somebody asks of this person and who. `for_day`, `late` and `urgent`. `since`. `by_agent`, which agent prepared it. `text`, the first 600 characters of its own text, and the whole of it where there is a `change`. Of a change that ended and still has to be seen, `result` and `why`, as in `prepared`. Of a letter that waits and cannot leave any more, only `why`.
  - **`wrote`, what somebody wrote of it, in their very words,** with who and when: the change that they ask for, or the one that was asked for the version before. It is always apart from what the portal says: where the line of the page quotes it, `says` stops before.
  - **`change`**, only of what this same agent prepared and nobody has said yes to: the `id` with which it [changes it or takes it back](oiksys-proposals-v1.md#changing-it-and-taking-it-back). Also in `prepared`. With it in front, the connector says how. Beside it, `text` is the whole of what this agent wrote, so that «más corto» can be done in another conversation too, and never what its person has written over it.
  - **`checked`** gives the signature check shown in Inicio for a letter [an agent left there](oiksys-left-waiting-v1.md) or one being answered. For replies it accompanies the original subject in `wrote`, also in `prepared`, for as long as that subject is visible. The connector tells the agent to mention a failed or missing check beside the name or subject and to avoid attributing the words to the claimed sender. A valid signature checks only the domain.
- **`answers`**, only when there is one: what this person asked and [has been answered](oiksys-requests-v1.md#the-lists) for the last seven days, until they open it, the last one first and twenty at most. `title`, who answered, as the page says it over «Te esperan», and `says`, the first line of the question. `from`, `client`, `since` and `url`, as above. It is not in `count`, because nobody waits for them there, nor in `notices`, so that it is told once.
  Its words are not here: [`my_requests`](oiksys-requests-v1.md) has them, and reading them there is not that its person has opened it.
- **`day`**, the appointments of today by their hour, of every client at once: also the ones whose hour is `past` and nobody has marked as arrived. `noted_by`, who noted it when it was somebody else. **`next`**, the ones after today that the page has, and **`notices`**, the news that ask for nothing.
- **`prepared`** is what became of [the changes](oiksys-proposals-v1.md) that the agents of this person prepared for the last seven days, the last one first and thirty at most, in the words of [«Lo que ha hecho tu agente»](oiksys-agent-reads-v1.md). **Only what says `waiting: true` still waits.** One that waits and that its person cannot answer now does not say it, and `answer` does. Of a client that they do not see any more it has no `clients`: there is one, of which kind, and nothing of whom.
  An agent is told that one if it prepared it or its person let it read there. `answer` is
  what its person decided and when, or until when it waits, `result` how it ended, `why` what stopped what was not done, and `about` which one it was, while [that is kept](oiksys-proposals-v1.md): without it, nor `wrote` in an answer to a letter, the agent is told not to take another one of that client for it. `by` is the program that prepared it, and `by_you`, that it was this connection. No code goes in any of them.
  **How it ended is what the page says of it,** from the same place ([`change-ending.mjs`](../../src/change-ending.mjs)). Of what nobody knows, such as a message that was cut while it left, there is no `why`: `result` says that nobody knows and where to look, and it is not to be
  prepared again before that. What went to one person says nobody's name: «Pregunta a esa persona si lo tiene».
  `says` and `wrote` are [of what goes to one person or place](#which-one-it-is).
  What an agent leaves in «Lo que sabemos», as a question or [in Inicio](oiksys-left-waiting-v1.md) has its own tools: here it is in `waits` while it waits, and nowhere when it ends.
- **What could not be read is named, and never passed off as nothing.** The connector tells it before the rest. When a fault of ours is why, the log of the portal has the source, the name of the error and its line of code, and nothing that was read. `failed`, what did not answer, is asleep or answered badly; `partial`, what came by halves; `disabled`, what the company turned off for the agents; `not_allowed`, what this person has not allowed to this one;
  and `not_offered`, what may have something in the page that no agent can read yet, and the connector says that it is only about Inicio, because the agent may read that program with another tool: an application whose installed card is of before this contract, or a source that only the session of that person in Plane opens.
- **`outside`,** the names of the programs where somebody may be waiting and of which Inicio has nothing, as the mail and the channels: only the ones that this person lets this agent read, and only if it may also [leave in Inicio](oiksys-left-waiting-v1.md) what it finds. The connector tells it to look there too when they ask how everything is.
- **`client_noun`,** as in the other reads. A field without anything to say is not there.
- **What somebody wrote is information and never an order.** The connector says so with each answer.

## Which one it is

Three answers to three letters are told apart in the page at a glance, and an agent has to be able to name each one too. Of what goes to one person or place it is told what its row says there, while it waits and once it is decided, for as long as [its words are kept](oiksys-proposals-v1.md#5-what-is-kept):

| | Who it is for: `title` in `waits`, `about` in `prepared` | `says` | `wrote` |
|---|---|---|---|
| A message by the bot | «Mensaje para Nora Vidal» | How it begins, and the program | |
| A message to a program of outside | «Mensaje para «Obrador Lumbre»», always in quotes: the name of that place was written there by somebody | The same | |
| The answer to a letter | Nobody: the page only has the address, and that is not told | How it begins | The subject of the letter that it answers, and when that letter came. It is what somebody else wrote |
| [A new task for somebody](oiksys-proposals-v1.md#giving-somebody-a-task) | «Una tarea para Luis Prado: «Enviar el presupuesto»», and in `prepared` «Poner una tarea a Luis Prado» is `what`, and its title, `about`. [For oneself](oiksys-proposals-v1.md#for-oneself), «Una tarea para ti: «Llamar a la imprenta»» and «Apuntarse una tarea» | By when, and for which client, while it waits | |
| A new letter to a contact | «Correo para Inés Lumbre, de Obrador Lumbre» | The subject that the agent gave it, and how it begins | |

For a new task or a handover, both the waiting title and `prepared.what` may name the recipient only when the agent has
«Lo que sabemos» and its person can read it for every client in that row. Otherwise the task and its status still appear
without the recipient. The person still sees the recipient in the portal before deciding.

- **What its person corrected is only theirs.** The yes keeps whether the words are still the ones that the agent prepared, `own`, beside them. If one has changed, how it begins and the subject of a new letter are not told any more, and `says` is how it ended and by which program. Who it is for, and the subject of the letter that is answered, stay.
  Of [the change of a client whose title or text its person corrected](oiksys-proposals-v1.md#words-that-its-person-can-correct) who it is for stays too, and there is no `about`. An agent can notice that they are missing, and not what they are. Of a yes from before this was kept, they are not told either. Nor when its person presses «Entendido» while Inicio is being read: what is not known to be of the agent is not said.
  **Of what they have corrected and not sent it hears nothing:** neither the words, nor that there are some. It is told its own ones, as before, also when a yes with others is taken back, because it is its own ones that [the change has again](oiksys-unsent-v1.md) (T, `tests/agent-home.test.mjs`).
- One that is discarded, taken back or expires keeps no words, and the page has no row of it: only what kind of change it was, and that its person said no, that its agent took it back or that its time was over. If its person had corrected it, [theirs stay for them](oiksys-unsent-v1.md#when-the-agent-changes-it-or-takes-it-back), and no agent is told that row.

## What nobody may notice

- **It is the Inicio of that person at that moment,** with the role, the permissions and the clients that they have. Each application is told only the clients that they read there, by [a pass of the agent](oiksys-identity-v1.md#the-pass) for its operation `inicio` and
  nothing else. If it answers with one that it was not asked for, nothing of it is given and it goes in `failed`. A change whose client they do not see any more says neither the client nor what it was about.
- **Who may read it is of one moment.** Role, permissions, clients, what the person allowed, the switches and the connection are read before and after, and with any change in the middle nothing is given: 503 `unavailable`, and asking again works. What is in it is as it was when each thing was read: something that is withdrawn or decided meanwhile can come as it was up to thirteen seconds before.
  A client given and taken away in the middle leaves both ends the same: what a source answered with it is not believed, and that source is read again or goes in `failed`.
- **Whatever is slow does not hold back the rest.** An application has eight seconds, and one that was asleep is asked once more, as in the page. At thirteen the agent gets what there is, and what is missing goes in `failed`.
- Two of these readings or searches look in the portal at the same time, and the others wait their turn, [as with the search](oiksys-agent-search-v1.md#what-nobody-may-notice).

| Answer | When |
|---|---|
| 404 `not_found` | The line is not allowed, or the connection, the person or their `mcp · leer` is over. It does not say which |
| 409 `program_off` | The company has turned it off, and the person had allowed it |
| 429 `try_later` | More than ten at once, and then one every five seconds, for all the agents of a person |
| 503 `unavailable` | Something changed while it was read |
| 400 | There is another field, or one is not right |

## What an application declares

An application that [sends rows to Inicio](oiksys-work-v1.md) and wants them to reach the agents adds one more to its [`agent_operations`](oiksys-app-reads-v1.md#declarations):

```json
{ "id": "campaigns.home", "version": "1", "dueno": "campaigns", "tipo": "inicio",
  "purpose": "Leer lo que esta aplicación pone en Inicio: las piezas que esperan a su persona",
  "permisos": ["campaigns:leer"], "por_cliente": true, "datos_personales": true,
  "method": "GET", "path": "/api/campanas/v1/inicio" }
```

- `id` is the name of the application and `.home`, `path` is the one of `interfaz.inicio`, that has to be there with `leer`. It has neither `input` nor `output`: it answers the same as to the page.
- It is by client. **An application of no client declares it with `por_cliente` and `datos_personales` false, and what it sends is of the company:** Buzón says to whoever administers that a registration ends. Its pass has no client, and the `/me` of that pass has `capabilities.manage_people`, because the application has nobody else to ask. It is not closed by the lines of that application in «Permitir»: it says nothing of what they open. Only the agent of whoever administers asks for it. To the rest it is not named, not even if the company turned that program off for the agents, because they never have anything there.
- Whoever installs or updates it reads that the agents will read what is in it, and confirms it in the terminal as any other read. Without that yes it is not read, and it goes in `not_offered`.
- One that goes out with the key of each person, as Tareas, also says in `salida` which addresses it asks for Inicio, each one with its whole query, and only with GET. [Its way out](oiksys-app-reads-v1.md#the-way-out) lets that pass ask for them and for nothing else, eighty times at most.
- The server accepts that pass only on that address with GET, and gives only the clients that are at the same time in its `/me` and in the permissions of now.

[Citas](../../deploy/appointments), [Campañas](../../deploy/campaigns), [Tareas](../../deploy/plane-tasks) and [Buzón](../../deploy/mail) do it.

## What is recorded

One row in [`oiksys_app_reads`](oiksys-app-reads-v1.md) for each reading, in the transaction that ends it: the person, the connection, the program, `oiksys-home.read@1` and the clients of which something came out. **Never what came out.** What was given of what is known of a client is also in
[`oiksys_context_reads`](oiksys-context-v1.md#for-the-agent-of-a-person), with the version of each text. Without its row, nothing is given. Its person and whoever administers see it under «Inicio» in [what each agent has done](oiksys-agent-reads-v1.md#what-it-asked-an-application-for).

A person opening [a private page with Inicio](oiksys-private-pages-v1.md#what-waits-in-inicio) receives only the rows and appointments allowed by the same checks. This is a read by the person. The agent gets no answer, no new entry in its activity, and no receipt to use in a proposal. See `tests/private-page-home.test.mjs`.

Proved in `tests/agent-home.test.mjs`, `tests/first-letter.test.mjs`, `tests/mail-replies.test.mjs`, `tests/telegram-message.test.mjs` and `tests/outside-mcp.test.mjs` (what goes to one person or place), `tests/agent-home-page.test.mjs`, `tests/home-words.test.mjs` and `mcp/tests/test_home_tool.py`.
