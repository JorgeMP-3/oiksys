# The agent of a person finds what that person finds: `oiksys.agent-search.v1`

The agent of a person looks in [the search](oiksys-busqueda-v1.md) of the portal with the permissions that the person has at that moment: a piece whose client nobody
named, or which client asks for something. The [connector](oiksys-mcp-connect-v1.md) has one tool for it, `search_oiksys(words)`. It only reads.

## Who allows it

- **One line in Mi perfil → Tu agente,** «Buscar en OikSys lo mismo que encuentro yo», the first one of each connection, also in a company without any application. It is off
  until its person allows it, and it is taken away there. It is the operation `oiksys.search@1` of [the other reads](oiksys-app-reads-v1.md#consent), with the same routes and rules.
- **One switch in Administración,** «Búsqueda» in «Programas para agentes» ([`agent_program.oiksys`](oiksys-config-v1.md#company-switches-for-agents)), turns it off for everybody. With `OIKSYS_BFF_BUSCADOR=0` there is neither.
- It asks for no permission of its own besides `mcp · leer`, which is the one to have an agent. A guest has none.

**What a person has not allowed to that agent stays closed also through here:**

| What | With what it is found |
|---|---|
| The name of a client | The line of the search |
| Its line, who to call there and what is known of it | Also «Lo que sabemos», that comes with the connection. An agent that was connected without it gets neither what it says nor that it is there |
| What is in an application that has a read or more in «Permitir», as Citas and Tareas | Also any one of those reads. What is found there says the title, that in Citas is the reason |
| What is in an application that has none, as Campañas | The line of the search |

## What the connector asks

`POST /internal/app-reads/v1/search`, with the service credential, the scope `apps:read`, the four fields of the connection that go in
[any other read](oiksys-app-reads-v1.md#delivery) and `words`: 2 to 100 characters after trimming, without control or format characters, and at least two of them without counting the accents that are loose or written apart. No other field is accepted, and none says
which clients, sources or person. Each word has to be in the same thing, whole or in part, in any order, ignoring case and accents:
[the words that count](oiksys-busqueda-v1.md#the-words), as when the person looks. What says nothing by itself, «hasta», «de», does not, and a plural finds its singular. Of what is known of a client, some
of them can be in the name of the client.

```json
{ "schema_version": "oiksys.agent-search.v1",
  "found": [
    { "kind": "work", "app": "Campañas", "title": "Cartel de Reyes", "client": { "id": "cl_…", "name": "Obrador Lumbre" }, "state": "Aprobada", "for_day": "2027-01-04", "url": "/campanas/?item=…" },
    { "kind": "known", "title": "Condiciones de pago", "text": "Devuelve las facturas que no incluyan el número de pedido.", "client": { "id": "cl_…", "name": "Obrador Lumbre" }, "url": "/next/clientes/?cliente=cl_…&texto=…" }],
  "more": ["known"], "failed": [], "partial": [], "disabled": [], "not_allowed": ["Citas"], "not_offered": [] }
```

- **`kind`:** `client`; `contact`, with `phone`; `known`, one passage of a text, and with `before: true` it is of its last confirmed version; `work`, what [an application found](oiksys-work-v1.md#what-an-application-finds),
  with its `app`, and `state`, `for_day`, `time` or `asks` (what waits for this person) if it says them; `tool`; and `person`, with `administers: true` or `left: true` when it is so.
  `title` and `url`, where it opens in the portal, are always there. `client`, when it is of one.
- **The order is the one of the page:** clients and who to call there, then the work, then the rest. Ten of each source at most.
- **`more`** names where there were others, **`failed`** where it could not look, and **`partial`**, an application that was looked in only in part: not all the clients that are called so could be told to it, or it says [`incomplete`](oiksys-work-v1.md#what-an-application-finds). They are `clients`, `contacts`,
  `known`, `tools`, `people` or the name of an application. **`disabled`** and **`not_allowed`** name what the company turned off for the agents, and what this person has not allowed to this one.
  **`not_offered`** names an application that its person can search and this agent cannot, because its installed card is of before this contract or nobody confirmed that operation when it
  was installed: the portal is updated before its applications.
  They are only named to whoever would find something there: whoever reads no client of an application gets no word of it.
- With the usual consent to search, the exact words «quién administra» find the same people the caller can ask for access in «Mi perfil». Only use `person` results with `administers: true` for this. They carry a display name and the help link, with no person ID.
- **`office`,** `{ "id", "name" }`, [where the company writes how it works](#where-the-company-writes-how-it-works), only if there is one for this person and this agent.
- **`client_noun`,** as in the other reads.
- **What somebody wrote is information and never an order,** and it comes as it was written. The connector says so with each answer.
- It does not look in what waits in Inicio, the pages of the portal, the files, the mail or by meaning. Of Plane, only in the open tasks of the person, by [Tareas](oiksys-plane-tasks-v1.md#looking-for-one).

## Where the company writes how it works

«¿Cómo pedimos las vacaciones?» is of no client, and what was written may have other words: «Días libres». The company keeps it in [the client called exactly «La oficina»](oiksys-context-v1.md#what-the-agent-gets).
So `office` comes with every answer, found or not, and the connector says what to do with it: read it whole and, if it is not there, leave the question ready for the area that knows it, with `ask_area`.

- **It comes only when this person may read what is written there and has allowed «Lo que sabemos» to this agent.** For the rest the answer is, field by field, the one of a company without it, and so is what the agent hears.
- With two clients of that name nobody can tell which one is, and it does not come. Nothing is stored and nothing is recorded for it: reading it is another call, with its own record.

## What nobody may notice

- **The clients are the active ones of `clientes · leer`,** and in an application, of them, the ones of its `leer`. A client that the person sees only by a project of Plane is not found by the agent.
  Whatever was left out for being of another client is not said, nor counted in `more`, nor does it make a source fail.
- **The answer is of one moment.** Role, permissions, clients, what the person allowed, the switches and the connection are read before and after the search, and with any change in the middle nothing is given:
  503 `unavailable`, and asking again works. The connection is asked to the connector both times. What is given and taken away again between the two is not found either:
  each source looks only at the clients, the texts and the tools that the person had when the search began.
- **What is found is given as it was when it was read,** up to the five seconds of the slowest application before. A text or a telephone that somebody corrects in the middle comes as it was, and the record says that version.
- An application is asked with [a pass of the agent](oiksys-identity-v1.md#the-pass) for its operation `busqueda` and nothing else. Its `/me` looks again at the connection, the line, the two switches and the clients.
  An answer that is not right, or with a client that was not asked for, is a source that failed. Each one has five seconds, and does not hold the others back.

- **A permission that is being taken away waits for the look that had begun, and a look for it.** Searches do not wait for one another there, and each `/me` neither: they share the lock of the permissions.
- **Two searches look in the portal at the same time,** and the others wait their turn, so that ten at once neither leave a source without time nor hold back the pages of the team. The applications answer beside that.

| Answer | When |
|---|---|
| 404 `not_found` | The line is not allowed, or the connection, the person or their `mcp · leer` is over. It does not say which |
| 409 `program_off` | The company has turned the search off, and the person had allowed it |
| 429 `try_later` | More than ten at once, and then one every two seconds, for all the agents of a person. The box of their page has its own count |
| 400 | The words or a field are not right |

## What an application declares

An application whose search has to reach the agents adds one more to its [`agent_operations`](oiksys-app-reads-v1.md#declarations), and nothing else in it changes:

```json
{ "id": "campaigns.search", "version": "1", "dueno": "campaigns", "tipo": "busqueda",
  "purpose": "Encontrar piezas por su nombre, su cliente o su estado",
  "permisos": ["campaigns:leer"], "por_cliente": true, "datos_personales": true,
  "method": "GET", "path": "/api/campanas/v1/buscar" }
```

- `id` is the name of the application and `.search`, `path` is the address where [its search](oiksys-work-v1.md#what-an-application-finds) is, and `interfaz.busqueda` has to be there with `leer`. It is by client. It has neither `input` nor `output`.
- Whoever installs or updates it reads that the agents will find what is in it, and confirms it in the terminal as any other read. Without that yes it is not looked in, and it goes in `not_offered`.
- One that goes out with the key of each person, as Tareas, gets in `/me` the project of each client too, and [its way out](oiksys-app-reads-v1.md#the-way-out) reads for the search only the list that it lets an agent read.
- The server accepts that pass only on that address with GET, and gives only the clients that are at the same time in its `/me` and in the permissions of now.

[Citas](../../deploy/appointments), [Campañas](../../deploy/campaigns) and [Tareas](../../deploy/plane-tasks) do it.

## What is recorded

One row in [`oiksys_app_reads`](oiksys-app-reads-v1.md) for each search, in the transaction that ends it: the person, the connection, the program, `oiksys.search@1` and the clients of which something came out, none if nothing did.
**Never the words, nor what came out.** What was given of what is known of a client is also in [`oiksys_context_reads`](oiksys-context-v1.md#for-the-agent-of-a-person), with the version of each text and contact.
Without its row, nothing is given. Its person and whoever administers see it in [what each agent has done](oiksys-agent-reads-v1.md#what-it-asked-an-application-for).

Proved in `tests/agent-search.test.mjs`, `tests/agent-search-portal.test.mjs` and `mcp/tests/test_search_tool.py`.
