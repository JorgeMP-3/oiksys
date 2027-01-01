# The tasks of Plane in OikSys: `oiksys.plane-tasks.v1`

> **State: step 1 is built and [reviewed](https://github.com/JorgeMP-3/oiksys/pull/144); steps 2 and 3 are built and their code is not reviewed yet. Creating and copying were added on 29 December and are not reviewed yet either.** The code is in
> [`deploy/plane-tasks`](../../deploy/plane-tasks). Written on 28 December 2026. The owner decided what it does: a person sees
> their tasks, finishes one and hands one over, each with their own account of Plane, so that the change carries their name.
> [The plan](../plane-plan.md) says why. How the key is kept and erased is in
> [`oiksys.way-out.v1`](oiksys-way-out-v1.md), and this document only adds what is of Plane.

It is an [application of the installation](oiksys-modulo-v1.md#installation-applications), like [Citas](../../deploy/appointments), for **Plane
Community 1.5.1 as its authors publish it**. The Core knows nothing of it: a company without Plane does not install it, and `installation.plane`
is not used. It comes in three steps: **1**, see; **2**, finish; **3**, hand over. This document covers the three, so that the key is not
opened again for the last two. [Creating a piece and copying it](#creating) came afterwards, because the owner asked for it.

**How it is proved:** (T) `tests/plane-tasks.test.mjs`, with an invented Plane; (S) on an installed server; (P) with Plane 1.5.1. What the way out refuses is proved without this application, in its own contract.

## 1. The application

| Field of the manifest | Value |
|---|---|
| `nombre`, `ruta`, `titulo` | `plane-tasks`, `/tareas/`, «Tareas» |
| `acceso` | By client. `leer`, «Ver mis tareas»; `terminar`, «Terminar mis tareas y cambiar su día», that until 1.17.0 was «Terminar mis tareas»; `pasar`, «Pasar mis tareas a otra persona»; `crear`, «Crear y copiar tareas» |
| `interfaz` | A page, `inicio` and [`busqueda`](#looking-for-one). No block on the page of a client |
| `servidor.timeout_s` | 12. A reading ends in 8, and Inicio waits 15 |
| `datos_propios` | SQLite: who created, copied, finished, handed over or moved to another day each task from OikSys, and when. 730 days. Apart, without any person and as long as the application lasts, [what each thing created is](#which-one-it-comes-from-and-what-each-part-is). And [the kinds of piece](#the-kinds-of-piece) of the company, a file that whoever installs writes |
| `capacidades` | None. [The read by an agent](oiksys-app-reads-v1.md) is separate. For changes, [what one will need](#how-to-ask-for-it) is in the server |

Whoever installs gives the address of Plane with its workspace. [The way out](oiksys-way-out-v1.md#1-what-an-application-declares) has these routes, under `/api/v1/workspaces/{espacio}/projects/{proyecto}/`:

| Route | For | Action it needs | Step |
|---|---|---|---|
| `GET work-items/` and `GET work-items/*/` | The tasks | `leer` | 1 |
| `GET states/` | Which state is «done» | `terminar` | 2 |
| `GET project-members-lite/` | Who can receive a task, or do a step | `leer`. **The application asks the portal about `pasar` or `crear` before it looks for anybody,** because a GET has only one action | 3, and creating |
| `PATCH work-items/*/`, only `state`, `assignees` and `target_date` | Finishing, handing over and, only for [what an agent prepared](oiksys-proposals-v1.md#another-day), another day | `terminar` for `state` and `target_date`, `pasar` for `assignees` | 2 and 3 |
| `GET labels/` | Which labels a piece can have | `crear` | Creating |
| `POST work-items/`, only `name`, `description_html`, `target_date`, `labels`, `assignees`, `parent`, `external_source` and `external_id` | Creating a piece and each step | `crear`, for all of them | Creating |

**Before 1.3.0**, reading the people of a project required `pasar`. It now requires `leer` so whoever creates a task can
choose people without permission to hand it over. That route change requires [reinstallation](../install.md#from-a-tareas-before-130).
From 1.3.0 onwards, [updating](../install.md#update-an-application) to 1.4.2 keeps accounts, keys and grants.
The label of `crear` changes from «Crear y copiar piezas» to «Crear y copiar tareas» if it still has the old wording.
The first three permissions and their routes were declared in step 1. Until its step comes,
an action answers 404 and nothing on the page offers it. **Before step 2 it was the way out that sent no change,** also if this application asked for one.

## 2. Who is who

| What | Who says it, and where | Where it is kept |
|---|---|---|
| **A person and an account of Plane** | Whoever administers names the account, and the key of the person proves it: [how a key arrives](oiksys-way-out-v1.md#5-how-a-key-arrives). One account for each person, and one person for each account | In the way out |
| **A client and a project** | Whoever administers, in the [registry of clients](oiksys-client-registry-v1.md), where it already is: one project for each client, and a project is of one client for ever | Only in the registry. The application keeps no copy |

The application cannot read the registry, and should not: it has the names of every client. It asks which projects are of the clients that
this person may read, with a parameter that [`permisos/v1/clientes`](oiksys-permisos-v1.md#the-three-questions) does not have yet:

```text
GET /internal/permisos/v1/clientes?persona=<user_id>&app=plane-tasks&accion=leer&con=proyectos
{…the answer of today…, "proyectos": {"cl_…": "<uuid of its current project>"}}
```

Only clients that are in `clientes` appear, and one without a project does not. Without `con` the answer is the one of today.
From Tareas 1.19.1 the optional `office` in that [permission response](oiksys-permisos-v1.md) is excluded from `unlinked`.
An office that has a project is read with the same checks as any other project.

**OikSys and Plane both have to say yes.** OikSys says which clients. Plane, with the key of the person, says in which projects they are. *Proved:* (T) two people and two
clients, with each of the four combinations; (P) the same, and somebody without permission sees nothing of the project.

### What is answered when one is missing

| Missing | In Inicio | On the page «Tareas» |
|---|---|---|
| The permission `leer` | Nothing | [«Sin acceso»](oiksys-shell-v1.md#sin-acceso) |
| Any client for this person | Nothing | [Why, as in Citas](oiksys-work-v1.md#installed-applications) |
| The account, not named | One row, «Tus tareas de Plane aún no están conectadas» | That whoever administers has to say which one it is, and the way to the page of the key |
| The account, because it [ended](oiksys-way-out-v1.md#6-how-a-key-ends): a cut, a recovered phone, a restored copy | One row, «Vuelve a conectar con Plane» | The same as the one before |
| The key | One row, «Conecta tu cuenta de Plane» | The way to the page of the key |
| The key, because Plane no longer accepts it | One row, «Vuelve a conectar con Plane» | The same, and that it may have expired |
| A client without a project | Nothing | How many of their clients have none, to everybody. Whoever administers [links them there](#linking-a-client-to-its-project), and the others read who can |
| The person, in the project of Plane | No row of that client, and `incomplete` with it | «En Plane no estás en el proyecto de…». A project that does not exist gives the same: Plane answers 403 to both |
| The person, in **every** project of Plane | One row, «Plane no te deja ver ninguno de tus proyectos» | Which clients, and that whoever administers Plane has to add them |
| A client, for a project of Plane | Nothing | Nothing, to anybody, also with the permission for every client. A project of the company itself needs a client in the registry |
| Tasks, with everything read | No rows | «No tienes tareas abiertas» |

**Every row of Inicio that is not a task has the day of today,** in the zone of the company, so it is in «Hoy» and not at the end, with what has no day. *Later,* whoever administers has another one, «Hay claves por borrar en Plane», while
[the list of keys that still work there](oiksys-way-out-v1.md#7-what-is-still-valid-outside-and-who-finds-out) has a line.

*Proved:* (T) one case for each row of the table; and each row of Inicio goes through `applicationRows` and `listsOf`, with a task for today and one without a day, and is in the group of today.

## 3. Each operation

**This application keeps no permission.** Each request asks the portal, and a change asks again when everything else has been checked. The run of
26 December saw why: a permission in memory let a change through after it was withdrawn. The way out asks by itself, and keeps the yes of a reading, never the one of a change, [for 15 seconds at most](oiksys-way-out-v1.md#who-asks-and-for-what).

### What every request does first

1. It checks the [pass](oiksys-identity-v1.md#the-pass) and refuses one with `canal` (403) except the [agent reads of tasks](oiksys-app-reads-v1.md#open-tasks), [its search](#looking-for-one), Inicio and [a list of changes](#prepared-by-an-agent).
2. At the same time, it asks the portal `/me`, for the session and the team, and `clientes` with `con=proyectos`, for the clients and their projects; and the way out `_account`, for the account and its key.
3. A client or a project that is not in that answer does not exist: 404.

If any of the three cannot be read: 503, and nothing is asked of Plane. *Proved:* (T) each one down, and a permission withdrawn between two readings.

### Seeing (step 1)

`GET /api/tareas/v1/inicio` gives the rows of [Inicio](oiksys-work-v1.md#installed-applications), and `GET /api/tareas/v1/lista` the same with the state, the priority and what could not be read.

- For each project it reads `work-items/` with `per_page=250`, `expand=state`, `order_by=state__group` and only the fields it uses. The description is not asked for.
- **That order gives the open tasks first, so nothing is asked for after the first closed one.** Plane goes to its database once for each task, and an old project is mostly closed. The pages of a project are asked one after another.
- **It keeps the ones that have this account among their `assignees` and are not in a state of the groups `completed` or `cancelled`.** Plane ignores a filter by person in that list, so the application does it.
- A project is whole when no task came twice, Plane counted the same on every page, and an open task never came after a closed one. Otherwise something moved between two pages: it reads that project again, once. If it is not whole then, that project is incomplete. *One gap stays:* in a project with more than 250 open tasks, if one that had been read is closed while the next page is on its way, another one can be missing until the next reading.
- Six requests at a time, forty at most and 8 seconds for everything. Plane allows 60 a minute to each key. An [agent](oiksys-app-reads-v1.md#the-way-out) can use at most 40 per minute across its person's connections. A 429 stops the agent read even if a part was ready.
- Inicio gets 200 tasks at most: what [waits for this person](#waiting-for-another-step), and then the first ones by day. With more, the row that says that tasks are missing says how many there are, and the page has them all.
- The page «Tareas» reads again by itself every minute and when somebody comes back to it. **When that reading fails, what it shows stays, with a line that says so. When it is refused, nothing stays:** it empties and opens again, and the portal says why. Refused is any 4xx except 429.
- What was read stays 30 seconds in memory, for that person, and is only used with a permission and a key that have just been asked about. A change made from OikSys
  forgets that project for everybody, and nothing that began to be read before the result is known is kept. A 404 or a 409 because the task had changed forgets only what is kept of that person: nobody has asked yet whether they may change anything. After `result_unknown` it is never known, and nothing of that project is kept for 30 seconds. So a task handed over leaves one list and enters the other at once. What is changed in Plane can take those 30 seconds.

```json
{ "schema_version": "oiksys-work.v1",
  "items": [{ "id": "<project>.<task>", "title": "Revisar el presupuesto", "due": "2026-12-30",
              "client": { "id": "cl_…" }, "context": "En curso", "revision": "2026-12-28T17:00:00Z" }] }
```

| What Plane does | What is said |
|---|---|
| It answers everything | The rows |
| Nothing could be read | 503. Inicio says that the application could not be read, never that there is nothing |
| Part could be read: a project failed, 429, the time or the forty requests ended | What was read, and **a row in «Hoy», «Faltan tareas: no se ha podido leer todo de Plane»**. The page says of which clients |
| 401 or 403 to some projects | If the key still works, the person is not in them, and the answer is `incomplete` with their clients. Otherwise, there is no key |
| 403 to every project | **A row, never an empty list.** The way out checks a key once a minute at most, so a key that has just died also looks like this for up to a minute |

**[`incomplete`](oiksys-work-v1.md#installed-applications)** says that the rows are good and that this person may have more open tasks. It is `true` only when asking again may bring them: a project could not be read. When it would bring the same, it is the
list of the clients that it is about, so that only their pages say it:

| When | `incomplete` | The row that says what to do |
|---|---|---|
| A project could not be read | `true` | «Faltan tareas» |
| Plane closes one of the projects, or several | Their clients | None: this person cannot solve it, and the page «Tareas» says who can |
| Plane closes all of them | All their clients | «Plane no te deja ver ninguno de tus proyectos» |
| The key was never put, or no longer works | All their clients | «Conecta tu cuenta de Plane», «Vuelve a conectar con Plane» |
| Nobody has said which account is theirs | All their clients | «Tus tareas de Plane aún no están conectadas». The page «Tareas» says who can |
| There are more than 200 tasks | All their clients | The one that says how many there are |

It does not come when the key only has to be renewed, nor to whoever has no clients. Without it, the answer is whole.

The rows of an account that is not connected are `aviso.nombrar` (nobody has said which one it is) and `aviso.conectar` (there is no key, or it no longer works). The portal knows them by that `id`: nothing has failed, so the page
of a client says their title, calmly and with the way to open it, instead of «Falta por leer». With any other row, or none, what is in `incomplete` is said to be missing.

`GET /api/tareas/v1/tarea?item=<project>.<task>` opens one. It reads it from Plane at that moment, never from memory, and it has to be of this person. Its page has the title, the client,
the day, the state, the priority and «Abrir en Plane», which leads to its short name («NUBE-12») or, if Plane did not give it, to the address with its identifiers. Any other task is 404, also if it exists. Two weeks before the key is a year old, a row says that it has to be renewed.

*Proved:* (T) each row of the table; a project of 2,500 tasks with one of the person on each page; tasks shared, finished, cancelled and of others; between two pages, a task created, and one archived while another comes back; a key that dies between its check and the reading. (P) a
large invented project, measured once: how long it takes, and whether 1,000 for each page is right.

Tareas includes the year when a calendar date belongs to a different year from the company's `today`.
This applies to the list, detail, renewal notice and the dates in the text of a ready step, including the
compact wording sent to Inicio. Date-only values stay on the same calendar day. The agent's ISO dates
and the sorting order stay the same.

#### Team tasks

From 1.19.0, `GET /api/tareas/v1/equipo` reads the open tasks of the linked projects of this person,
including tasks assigned to others and tasks with no assignee. It accepts no query. Only the person's own
key goes to Plane. The [agent read](oiksys-app-reads-v1.md#team-tasks) and the page read the same list,
up to six requests at a time with one eight-second deadline. Neither uses or fills the personal cache.
The expanded task carries its project, short name and assignees. A project ID mismatch, an unreadable
date or a missing assignee name makes the project incomplete. A refusal on a later page discards earlier pages of that project.
From 1.19.1 only a first page with the [way out's confirmation](oiksys-way-out-v1.md#team-projects) can establish
that a project is complete. A restricted guest may see only tasks they created. Keep visible tasks and name that
project as incomplete even if Plane's list and count are both empty.

With a connected key and a linked project, `lista` supplies `team`, the address of the workspace view of all tasks in Plane.
The page draws the personal list first and requests `equipo` separately, including on a refresh where the personal list did not change.
The application checks the account and client links again before returning the line. A complete answer gives the page
`{status: "complete", late, assignees, unassigned}`. `late` counts tasks due before today, once each, `assignees`
lists the distinct names on those tasks and `unassigned` says whether any lack an assignee.
`{status: "incomplete", unread: [client_id, …]}` names the affected projects by client, including missing links.
From 1.19.1, if there is visible late work, even an incomplete answer includes `late`, `assignees` and `unassigned`.
The line gives this count first, followed by the missing clients. Otherwise an incomplete answer gives the warning alone.
With a disconnected key the page gets 409. It never interprets a failed request as zero.
Plane 1.5.1 ignores date filters in the workspace view URL. The link opens all tasks visible **in Plane**, under
its own session and permissions. No view is created or changed.

#### Looking for one

`GET /api/tareas/v1/buscar?word=…` is [what the search of the portal asks](oiksys-work-v1.md#what-an-application-finds). It finds the open tasks of this person that have every word in the
title, in the state or in «tarea», or that are of a client called so. Also the ones that Inicio leaves out because they [wait for another step](#waiting-for-another-step). Ten at most, the first ones by day.

- **Plane is not asked at every letter.** What was read is looked through for five minutes, by this person and with the clients that they have now, and several searches at once are one reading. So a task that was
  created or changed inside Plane can take five minutes to be found so. What is changed from OikSys is forgotten at once, as above, and opening one reads it from Plane at that moment. Inicio and the page still keep nothing for more than 30 seconds.
- **Whoever leaves a project inside Plane, or whose key stops working there, can go on finding for those five minutes what was read before, and so can their agent:** its title, client, state and day.
  Nothing new is read, asking does not make it longer, and opening it says no. It ends before that at the first time that Plane says so to either of them: in Inicio, in their tasks, in a search or on opening one.
- With a project that could not be read, `incomplete: true`, and Plane rests for ten seconds before it is asked again. With none, 503.
- Without the account or the key, or without clients, nothing is found: Inicio already says what is missing.
- A title with nothing to see in it is «Tarea sin nombre», here and in the list.
- **Finished tasks for [company activity](oiksys-agent-activity-v1.md#applications)** use `plane-tasks.activity@1` and the same person's key and project checks as team tasks. Only completed work with a known completion time in the interval qualifies. The people named are the assignees.
- **The agent of a person [finds the same](oiksys-agent-search-v1.md),** with the operation `plane-tasks.search@1`: only the clients that are both in its `/me` and in the permissions of now. It reads [its own list](oiksys-app-reads-v1.md#the-way-out),
  that says nothing of the steps, so a page does not use what an agent read. The agent does use what its person has read.
- **It reads in Inicio [the rows of its person](oiksys-agent-home-v1.md),** with the operation `plane-tasks.home@1`, put together as for them, with the steps, and only of those clients.

*Proved:* (T) by its words in any order and without accents, its state and its client; a task that waits; one of somebody else, a closed one, and one of a client that is lost between two searches; three searches at once; a project that fails, all of them, and one that Plane closes.

#### Linking a client to its project

`GET /api/tareas/v1/lista` says in `unlinked` which clients of this person have no project, and then in `place` the address of Plane with its workspace. **The page asks the portal whether this person administers**
(`can_manage_roles` of `/auth/session`), only when there is one. If so, the notice has «Enlazar con Plane»: it chooses the client, takes the address of the project as the browser shows it in Plane, and
saves it with the [registry of clients](oiksys-client-registry-v1.md). The application saves nothing and gives no permission: the portal decides on that change, also if the button was there. Another workspace is refused before asking.

**A project is of one client for ever,** also after the link is taken away, and the page says it before saving. If the answer is lost, the page looks at the registry and says which one is linked.

*Proved:* (T) in a browser, by whoever administers and by whoever does not; an address of another place, a project of another client, and a client that somebody changed meanwhile.

#### Waiting for another step

The [kinds of piece](#the-kinds-of-piece) of a company can say which step waits for which (`waits`). Without that, everything is as above. With it, a person who opens Inicio sees what waits for them and nothing that cannot be done yet:

| How the steps it waits for are | In Inicio | In «Tareas» |
|---|---|---|
| One is open | It is not there | It is there, with «Espera a Diseño» |
| All are finished | First, in «Hoy», the one that has waited longest before the others. `due` is **the day of today**, so that the order is the one of waiting, and `context` says where the piece goes out (its labels of `choices`), since when it waits and the real day: «web y Meta · espera desde las 13:05 · vence el 7 ene» | First, with the same |
| One is cancelled, or was taken away, or Plane does not say since when it is finished, or it could not be looked at | As if its kind said nothing | The same |

- **Nothing passes through OikSys for it to appear.** It is what Plane says at that reading, so it is the same if the step was finished inside Plane, up to 30 seconds later. If it is opened again, what waited for it waits again.
- The piece itself, while one of its steps is open, is not in Inicio, and «Tareas» says which ones are left. When all are finished it is there, because closing it is what is left.
- Of what was created here, the record says which step each one is and which the others are, also if somebody changed its name. Of a piece made inside Plane, the name of each step does, or what goes before « · ». If two kinds have that step and do not agree on what it waits for, it waits for nothing.
- The list also reads `parent` and `completed_at`, which cost Plane nothing more. The labels of the piece, and a finished step that did not come with the list, are read one by one: twenty in each reading, within its 8 seconds, and kept for ten minutes. If the labels cannot be read, the row does not say where.
- **The name of a step that somebody else does is seen by whoever does another one of the same piece,** and nothing else of it: not who does it, nor its day.
- The [operation of the agents](oiksys-app-reads-v1.md#the-way-out) does not have any of this: it goes on giving every task with its day and its state in Plane.

*Proved:* (T) finished inside Plane, and opened again; the image ready and the video not; cancelled, taken away and without a moment; a piece made inside Plane; thirteen pieces in a project of 600 tasks; what the agent asks for, against the manifest.

### Finishing (step 2)

What an agent leaves prepared and its person approves in Inicio [follows its own contract](oiksys-proposals-v1.md#finishing-tasks-and-handing-them-over), with `/api/tareas/v1/propuesta`, `aprobada` and `hecha`. The checks below are the same, and the project needs to have only one state for it.

From 1.19.2, before finishing, handing over or changing the day, the first of the item's `notes` shows
the Plane number, e.g. «OBRA-12 en Plane». Two tasks can have the
same title, person and day. Finding namesakes would need another read, so every such card includes the number.
The same preparation GET also asks for the expanded project and `sequence_id`. Without a usable number,
preparation fails with 503. The three declarations changed, so each previously enabled action
[needs consent again](oiksys-proposals-v1.md#when-a-permission-has-new-words). The permissions and operations are the same.
The task ID in the seal still identifies the only task that can change (T, `tests/move-the-day.test.mjs`,
`tests/proposals-tasks.test.mjs`, B, `tests/proposals-browser.test.mjs`).

`POST /api/tareas/v1/inicio`, `{"id", "revision", "done": true}`: [the address and the body of any application that lets a row be finished in Inicio](oiksys-work-v1.md#finishing-a-row-of-an-application), which also says what the page answers to each case.
Each task of a client where this person has `terminar` carries `completion`: «Terminar», «Terminada» and «Queda terminada en Plane para todo el equipo, con tu nombre.» The rows that are not a task never do. After the three things above:

| Order | What it checks | Otherwise |
|---|---|---|
| 1 | Plane, now: the task is of this project, open, and has this account among its `assignees` | 404, or 409 `changed` if it is already finished |
| 2 | Its `updated_at` is the `revision` that the person saw | 409 `changed`, with the row as it is now |
| 3 | The project, whose states are read before the task, has the state in which it ends: the one that the company [names](#the-kinds-of-piece), for a step or for a piece, if it is of the group `completed`; without a name, the **only one** of that group | 409 `only_inside`: it is finished in Plane. Also if the file of the company cannot be read |
| 4 | The portal, last of all: `clientes` with `terminar` and `con=proyectos` has this project | 403 `forbidden`. The way out asks the same again |
| 5 | Less than 5 seconds have passed since the request arrived. Then `PATCH {"state"}`, once, waiting 4 seconds | 503 `unavailable`: it was not sent |
| 6 | Plane has not refused it. With a 4xx nothing was saved | 403 `forbidden`, if Plane says that one; 503 `unavailable`, with any other |
| 7 | Whatever else Plane or the way out have answered, or nothing, it reads the task again, waiting 2 seconds: it is in that state | 502 `result_unknown` |

### Handing over (step 3)

It is done from the page of the task, in Tareas. `GET /api/tareas/v1/tarea` says with `hand` whether this person may hand it over, and with `shared`, whether it has more people: then there is no button, and the page says that it is changed in Plane.
The one that an agent leaves prepared [is described with its list](oiksys-proposals-v1.md#finishing-tasks-and-handing-them-over).

`GET /api/tareas/v1/personas?item=` gives who can receive it, `{"people": [{"id", "name"}]}`, and `POST /api/tareas/v1/pasar`, `{"item", "revision", "to"}`, hands it over, `to` being one of those `id`. It is the same, with these differences:

- In 1, the task has to be **only** of this person. Plane replaces the whole list of people, so one of several would take it from the others: 409 `shared`.
- In 3, `to` is another person of OikSys, who has connected their account and is, in Plane, an active member of the project with role 15 or 20, and not a bot. Plane also lists those who are no longer active, with `is_active`. Otherwise 409 `cannot_receive`.
- In 4, two questions: `pasar` for whoever hands it over, and **`leer`, with this client, for whoever receives it.** Without the second, it would leave one list and appear in none.
  And `_accounts` again: whoever receives it is still connected, with that same account. Otherwise 409 `cannot_receive`.
- In 5, `PATCH {"assignees": ["<account>"]}`. In 7, that is the only one there.
- The way out says who has connected their account, with [`_accounts`](oiksys-way-out-v1.md#what-it-answers). `personas` leaves out whoever does not see this client, with the same question that `pasar` asks again at the end.
- The names are the ones of Plane. Two people with the same one there also carry the one they have in OikSys, «Lucía (Lucía Roble)», because what is given to the wrong one cannot be taken back from here. Two with the same name in both cannot be told apart.
  The answer of Plane has e-mails, and they are never sent to the page.
- Whoever may not hand it over gets 403 `forbidden` before anybody is looked for, so they learn nothing of who could receive it. This application asks for `pasar` before it reads the members of a project: the way out gives them to whoever has `leer`.

### Creating

A piece is a task of Plane with a task inside it for each step. A person chooses the client, the kind, the title, the day and who does each step, and it appears in Plane under their name.
**It is of whoever creates it,** so that it is in their list. Each step is of any active member of that project with role 15 or 20, also one who has not connected their account in OikSys.

| What | How it goes to Plane |
|---|---|
| The name of a step | `<step> · <title>`: a list of Plane does not say of which piece a step is |
| Who does a step | Plane tells nobody of what they are given when it is created, only of what they are given afterwards. **So whoever also has `pasar` in that client creates the steps of other people without anybody, and sets their people in a second request,** once the piece is whole. For whoever does not have it, they go in the first request, and each one finds their step in Inicio without a notice. The piece and the steps of whoever creates always go in the first one: nobody is told of their own |
| The day of a step | The one of the piece: without a day it is at the end of Inicio |
| The state | None is sent, and Plane gives the one that its project has by default |
| A step without anybody | It can be asked for. Plane gives it to whoever its project has by default, if there is one, and then the answer says it in `given` |
| `external_source`, `external_id` | `oiksys`, and a hash of the person and the `id` of the request, with the number of the part. It says nothing of the client or of the original |

**To create in a client a person needs `crear` and `leer` there.** Without the second they would not see what they create. A client that lacks either, one without a project and one that does not exist give the same 404.

#### The kinds of piece

They are of each company: `/data/kinds.json` in the container, `kinds.json` beside the data of the application on the server. **Without that file nobody is offered to create or to copy.** One that is not understood gives 503 `kinds_unreadable`, and the rest of Tareas goes on. It is read each time, so a change needs no restart. `node /server/kinds.mjs`, in the container, says whether it is right.

```json
{ "schema_version": "oiksys.plane-tasks.kinds.v1",
  "kinds": [{ "id": "video", "name": "Vídeo", "labels": ["Vídeo"], "steps": ["Diseño", "Montaje"],
              "waits": { "Montaje": ["Diseño"] } }],
  "choices": [{ "name": "Dónde sale", "prefix": "Sale en: " }],
  "carried": ["Formato: "],
  "finishes": { "step": "Hecho", "piece": "Publicado" } }
```

| Field | What it is |
|---|---|
| `kinds` | From 1 to 20. `steps`, up to 20 different names of 60 characters. `labels`, the ones that each piece of that kind carries. If the project of Plane lacks one, nothing of that kind can be created there, 409 `label_missing`, because a saved view that looks for it would not have the piece |
| `waits` | Optional, in each kind: for some of its steps, the ones of the same kind that have to be [finished before](#waiting-for-another-step). A step that is not there, and a circle, are refused. An application before 1.6.0 refuses a file that has it: first the application, then the file |
| `choices` | Families of labels that whoever creates can mark or leave: the ones of the project that begin with `prefix`, shown without it |
| `carried` | Beginnings of the labels that also go with a copy, without asking |
| `finishes` | Optional: the name of the state in which «Terminar» leaves a step (`step`), and any other task (`piece`). Both have to be of the group `completed` in each project. It is for a board where a design that is finished is not something published. A project without that state is not guessed: it is finished in Plane. An application before 1.7.0 refuses a file that has it |

#### How to ask for it

The page only draws. **The whole operation is in the server,** and [an agent](#prepared-by-an-agent) gets the same one. No other pass with `canal` is taken here.

| Address | Answer |
|---|---|
| `GET /api/tareas/v1/crear` | `{"clients": ["cl_…"]}`: where this person may create now |
| `GET /api/tareas/v1/crear?client=` | `{"client", "people": [{"id", "name"}], "choices": [{"name", "options": [{"id", "name", "on"}]}], "kinds": [{"id", "name", "steps", "missing"}]}`. The `id` of a person is the one of their account in Plane. Never an e-mail |
| `GET /api/tareas/v1/copiar?item=` | The same `clients`, without the one of the piece |
| `GET /api/tareas/v1/copiar?item=&client=` | What the copy would have: `title`, `steps`, with `people` and `away`, the names of who is not in that project, `choices` with the ones that are on, `left`, the labels that do not go, and `people` |
| `POST /api/tareas/v1/crear` | `{"id", "client", "kind" or "from", "title", "due", "labels", "steps": [{"name", "people"}]}`. **`id` is a UUID that whoever asks makes for this piece,** and is the same however many times it is asked for. `due` can be missing, and `people` can be empty |
| The same, `{"id"}` | Goes on with one that was left half way |
| The same, `{"id", "leave": true}` | Leaves it as it is, and it is not said any more. What is in Plane stays |

It answers `{"done": true, "item", "url", "made", "of", "given", "kept"}`, or **`{"done": false, "made", "of", "wait", "given"}`: ask again after `wait` seconds.** One request may not be enough: the gateway waits 12 seconds and a piece can have many steps. Each part leaves in the first six seconds of a request, is waited for four, and is looked for during one and a half.

| Order | What it checks | Otherwise |
|---|---|---|
| 1 | The request is whole, and the longest name has 255 characters at most | 422 `invalid_request`, `title_too_long` |
| 2 | The portal: `crear` and `leer` in this client | 404 |
| 3 | The project, now: this person is a member with role 15 or 20, and so is whoever does a step; the labels are of it and are of `choices`; the kind has these steps | 409 `outside`, `cannot_do_it`, `label_gone`, `label_missing`, `kind_gone` |
| 4 | Each part fits in the 16 KiB of the way out | 409 `text_too_long` |
| 5 | The portal again. The way out asks it once more before each part | 403 `forbidden` |
| 6 | Plane does not refuse it | 409 `refused`, if nothing was created, and `half_refused` |
| Any | Plane admits more requests with this key | 503 `too_many`: nothing is lost. The page says it and asks again after ten seconds. Once the piece is there it is `wait`, with 20 |

**The people and the labels of a project are read once for the form and for what is created from it,** if less than a minute has passed, and the steps of a piece once for its copies to several clients, for twenty seconds. That is for the person who read them alone, and the permissions are asked for every time. If with what was read something cannot be, it is read again before saying so. Whoever leaves the project in that minute is refused by Plane, their step stays without anybody, and `kept` says it.

**One piece, also if it is cut half way:**

- What was asked for is written down before anything leaves, and which parts are in Plane. The list, `GET lista`, gives in `unfinished` the ones that this person left half way, also after closing the page or on another device.
- The parts go one after another, the piece first, and two requests with the same `id` wait for each other. The same `id` with other data is 409 `different`.
- **`crear` and `leer` are asked for before each part,** and before the people are set. The way out only asks for the action of each route.
- A step that Plane refuses because its person left the project is created without them, and `kept` says it.
- `made` counts the parts that are in Plane, also of one that was left as it is.
- When nobody knows what became of a part it is looked for by its `external_id`. If it is not there, **it is not sent again for 30 seconds:** Plane looks for another one before it saves, and not while it saves, so one that was on its way and a second one would be two.
- Plane answers 409 with the first one to whoever repeats an `external_id`. That is a yes.
- **The people of the steps are one more place to go on from:** `made` is already `of`, and `done` is false. Who has each step is read before setting its people, always. If somebody gave it to another person meanwhile, that is not undone.
- `kept` has the steps whose chosen people could not be set: that case, `pasar` taken away in between, or somebody who left the project. The piece is finished all the same, and the page says to set them in Plane.

*Proved:* (T) two people and two clients; the permission taken away before and while it is looked at; Plane that saves and does not answer; the same one asked for twice at once; a piece that needs three requests; each row; a file that is missing and one that is wrong.

### Copying

From a task of theirs that is not a step, a person copies it to another client. It needs `leer` where the piece is, and `crear` and `leer` where it goes. It is the same request with `from` instead of `kind`, with these differences:

| It goes | It does not |
|---|---|
| The title, that can be changed before | The files and the images of the text |
| The text, [written again from what is known](#the-text), with its boxes to tick again | The days, the month, the model, the state, the priority, the comments and the links |
| The steps, in their order, with their people if they are in the other project | Who is not there: it is said by their name, and another one is chosen |
| The labels of the kinds, of `choices` and of `carried` that the other project has | The other labels, that are said before |

- **In Plane nothing in the copy says that there is an original,** because everybody in that project would read it. There is no link, and the text, the title and the names of the steps lose every address of this Plane. *Not covered:* what somebody wrote with their own words, such as the name of a client or `MOL-12`. Which one it was is only [in this application](#which-one-it-comes-from-and-what-each-part-is).
- Plane does not give the steps of a piece, so the whole project is read, in pages of 250 and 40 at most. If it is not whole, 503: a step that is missing would be missing in the copy.
- A text that does not fit is said before anything is created. It cannot be cut in two. One of more than 256 KB is not even read.
- To several clients at once, whoever asks makes one request for each one, each with its own `id` and its own result. The page does so, one after another.

#### Prepared by an agent

[One yes for several copies](oiksys-proposals-v1.md): the agent of a person prepares them, and its person approves them in Inicio. It is the same copy, with these differences:

| | |
|---|---|
| `POST /api/tareas/v1/propuesta` | Only with the pass of an agent for `plane-tasks.copy@1`. `{"input": {"item", "copies": [{"client", "title", "due", "replace"}]}}`, from 1 to 10. It changes nothing. The same address prepares the other changes of Tareas, each one with its own pass |
| `POST /api/tareas/v1/aprobada` | Only with the pass of an approved part. Its `id` is the one of the piece here. It starts only if what it would create now has the same seals. The page never says it was left half way: the portal goes on with it |
| `GET /api/tareas/v1/hecha?id=` | Only with that pass and for that part. What is written down here of it |
| `replace` | Up to 5 pairs, `text` and `with`, in the title, the steps and the text, each exactly as it is read. Words that are not there are 409 `text_missing`, and words that change style half way, such as «desde **39 €**», 409 `text_split`: the price would have stayed as it was |
| `replace` without `text` | The agent does not see the text of the piece, and its person says «en ese, a 45 €». So it is the only price in euros that there is in the title, the steps and the text. With none it is 409 `price_missing`, with two different ones `price_several`. A number alone in `with` keeps the euros as they were written |
| Labels and people | The ones that go without anybody choosing: those of `choices` that the piece has and exist there, of its kind and of `carried`. Who is not in that project is said by name, and their step stays without anybody |
| The same piece, copied there before | [Its person reads when](oiksys-proposals-v1.md#the-same-copy-again). The same copy made while the list waited stops that part with `already_copied` |
| Another account of Plane in between, or Tareas or its way out put back from an older copy | [Nothing else is created, or it goes on without repeating](oiksys-proposals-v1.md#4-doing-it) |
| Somebody who leaves in between | Nothing is created without them on its own, as the page does: that part stops with `changed`. If it is whoever said yes, with `outside` |
| What its person reads | The title, the steps and the text that would be created, worked out from it and with nothing left out. Beside the words of a link is where it leads, and a mention has the name of that person. Also when the agent has changed the words of the link |

#### Given to somebody by an agent

[`plane-tasks.give@1`](oiksys-proposals-v1.md#giving-somebody-a-task), from 1.16.0: one task that is no piece, for another person or, from 1.17.0, [for whoever asks](oiksys-proposals-v1.md#for-oneself). It is the same way of creating as a copy, `propuesta`, `aprobada` and `hecha`, with one task and without the file of the kinds, that it does not need.
It has no button in Tareas, because Plane already does that by hand. Its text has no format: each line is a paragraph, and nothing in it is read as HTML, a link or a mention. Whoever has the task is whoever was named, and only if nobody was, whoever creates it.

#### Another day, prepared by an agent

[`plane-tasks.reschedule@1`](oiksys-proposals-v1.md#another-day), from 1.18.0: tasks that are already of whoever asks, each one to the day that they said. It has no button in Tareas, because Plane already does that by hand. What is written down of it has the action `mover`.
For a shared task the card says «OBRA-12 · Nuevo día para todos» before the yes.

#### The text

It is read once from beginning to end, and **only what is known is written again.** What a later version of Plane adds stays out until somebody puts it in the list.

| Stays | Goes |
|---|---|
| Paragraphs, headings, lists, boxes, quotations, code, bold and the like, tables, without their attributes | Colours, sizes and every other attribute |
| A link with `http` or `https` to another machine | Any other link: its text stays |
| A mention of somebody who is in the other project | Any other mention, images, files and embedded tasks or pages |
| Each character that is seen, in the text, the title and the steps | The ones that are not seen, or that turn the line round: U+200B, U+202E, a variation selector that is of no emoji. Several spaces are one, as they are drawn, but not inside `pre` |
| A word of the text | A word that has the name of the machine of this Plane, with or without `https`, coded or with other capitals, `<workspace>/projects` and the like, or an identifier like the ones of its projects and tasks: «…» |


*Proved:* (T) everything that goes and does not; whoever may not create in the other client, or does not see the first one, or whose piece it is not; a text of 18 KB; a project that cannot be read whole.

### Which one it comes from, and what each part is

`GET /api/tareas/v1/tarea` has `origin`: `{"title", "client", "url"}` in a copy and in each of its steps, and the page leads to the original in Plane. **Only for whoever has `leer` in the client of the original at that moment and whose own key opens it in Plane,** whoever it belongs to. For anybody else, for what is not a copy and when it cannot be known it is `null`, the three alike. The project of a client that they may not read is not even asked for.

- **A copy of a copy leads to the first one.** If somebody may read the second and not the first, it is `null`.
- For each part that is in Plane the application keeps its client, its project, its task, the piece it is of, its number, the name of its step, the `id` of its kind and the first original. **There is no person, no title and no moment in it, so it does not go away after 730 days.** Finishing a task and `update-app` leave it as it was. It is lost with `remove-app`, whose retired folder has it.
- The kind of a copy is the one of the original. Of an original that was not created here, it is the only kind whose labels it has. Otherwise it is empty.
- Of what was created with 1.3.0 the origin is known, but not the kind or the names of the steps, which were erased when each piece was whole.

*Proved:* (T) two people and two clients; a step of somebody who may not read the original, and then may; somebody who may in OikSys and not in Plane; a copy of a copy; Plane that does not answer; finishing it; 800 days; a record of 1.3.0. (P) who is told in Plane 1.5.1: one notice for each other person, none for whoever creates.

### What is said of a change, and what is recorded

If Tareas cannot open or initialize `/data/tasks.db`, it starts read-only. Health, Inicio, the personal
list, agent reads and task details still work with the same permissions. The list includes `readOnly: true`
and a warning. Unfinished pieces and local copy history are unavailable. Creation, copying and handover
are not offered. A finish from Inicio says «No se ha guardado.» All three change endpoints return
503 `unavailable` before sending anything to Plane, including changes approved in Te toca.
There is no temporary replacement for the record. Check disk space and the file, then restart Tareas.
A later cleanup failure does not stop the server. Writes still require a durable record before sending.

- **`result_unknown` is not a no.** The page says that nobody knows whether it was saved, and reads again. Neither the application nor the way out sends it twice. A hand-over whose answer was lost is no longer theirs when the page reads it again: if the last thing that this person did to that task from here was to hand it over, and Plane did not refuse it, the 404 is `handed_over` and the page says «Esa tarea ya no es tuya.» It does not say why, because somebody may have changed it in Plane since
- One line before sending and another with the result: the moment, the person, the action, the client, the project, the task, who receives it, and `sent`, `done`, `refused` or `unknown`. Never the title.
  One that stays in `sent` is an unknown one. If it cannot be written, the change is not sent. A reading is not recorded.
- Of a piece, one line for each part, with the same results, and of which one it is a copy. The title, the names of the steps and who does them are kept while something of it is missing, and for a week at most. One that Plane refuses whole leaves no line.
- The author is the owner of the key, in the task and in its history. Plane writes the history a little later, in another process.

*Proved, for 2 and 3:* (T) each row; the permission withdrawn after the task was read; Plane that saves and does not answer; Plane that saves something else; two changes at the same time. (P) the name of each person in the history of Plane.

**One gap stays.** Plane has no way of saying «only if nobody has changed it», so the `revision` cannot be compared in the same write. Between the last reading of the task and the change there are normally some milliseconds, **and up to 9 seconds if everything is slow,** or 10 for one of a [list that an agent prepared](oiksys-proposals-v1.md#finishing-tasks-and-handing-them-over).
A task that somebody hands over, cancels or rewrites in that moment is finished all the same, with the name of whoever pressed. It is put right in Plane, by opening it again, and its history says who finished it. The states of the project are read before the task, and not after, to make it shorter.

## 4. Taking a client away

Nothing has to be done here: the portal leaves a client that is not in [the list «Clientes»](oiksys-permisos-v1.md#the-list-clientes-is-the-limit) out of `clientes`, and this application asks on every request. An
archived client leaves in the same way. **It has to be in before a real client enters.** *Proved:* (T) the client disappears from the answer of the portal, and its tasks from the next request, also with the memory of 30 seconds full.

## 5. What a key of Plane can do

**Everything its owner can,** in every workspace of that Plane: there are no keys with fewer permissions. By its public addresses it can also create, change and delete
projects, tasks, comments, files, labels and states, and, if they administer, invite people and take them out. What keeps ours from doing more:

| Limit | Where it is | How it is proved |
|---|---|---|
| The seven routes of section 1, and one workspace | Way out | (T) every other public route of 1.5.1, taken from its source, gets 403 `not_declared` |
| Only the projects of the clients of that person, each with the action it needs | Way out | (T) [its own cases](oiksys-way-out-v1.md#who-asks-and-for-what) |
| In a change, only `state` and `assignees`; in what is created, the eight fields of section 1 | Way out | (T) a title, a description, a date |
| One of `state` and `assignees` at a time, and never both | Application | (T) |
| Only while that person is asking | Way out | (T) |

**OikSys cannot delete a key in Plane.** That needs the session of its owner, and somebody who administers Plane cannot delete the one of another. So:

- **Whoever disconnects** deletes it in Plane, in the settings of their profile, «Tokens de acceso personal»: the one they called «OikSys».
- **For somebody who has left,** whoever administers takes them out of the workspace in Plane. That closes all its projects to their key, which stays valid for their own account and any other workspace of theirs. **If they are invited again, the old key works again.**

The sentences of the page of the key say four things: call it «OikSys», choose one year, copy it, and **delete the file that Plane downloads by itself, which has the key in it.**

## 6. What was looked at, and what is supposed

Read on 28 December 2026 in the published source of Plane, tag `v1.5.1`, commit `cefbcbce`. Paths are from `apps/api/plane/` unless they begin with `apps/web/`.

| Read in the source | Where |
|---|---|
| A key has an owner and, optionally, a day on which it ends. No permissions of its own, and it is kept there as it is, not as a hash | `db/models/api.py:19` |
| It works while it is active, has not expired and its owner is active. It goes in `X-Api-Key` | `api/middleware/api_authentication.py:29` |
| Making, listing and deleting keys needs the session of their owner, not a key. A key cannot know when it ends | `app/views/api.py:20`, `app/views/base.py:74` |
| **A key that no longer works gets 403, the same as a project where one is not a member** | The same class declares no header, and Django REST framework 3.18.3 then turns the 401 into 403 (`views.py`, `handle_exception`) |
| 60 requests a minute for each key. `API_KEY_RATE_LIMIT` changes it, and is a setting | `api/rate_limit.py:14`, `settings/common.py:163` |
| Plane writes down each request made with a key for 14 days: address, body and the first 10,240 characters of the answer. The header of the key is crossed out | `middleware/logger.py:125`, `settings/common.py:514` |
| The list of tasks leaves out archived ones, drafts and what waits for triage. 1,000 for each page at most. It has no filter by person | `db/models/issue.py:92`, `utils/paginator.py:125`, `api/views/issue.py:390` |
| `project-members-lite` also gives those who are no longer active, and the e-mails | `api/serializers/member.py` |
| Reading a task needs to be an active member of the project, and changing it, role 15 or 20. A guest only gets what they created, unless the project says otherwise, so their list here is as short as there | `app/permissions/project.py:135`, `api/views/issue.py:199` |
| The project list supplies the caller's active `member_role` and the project setting `guest_view_all_features`. The project embedded in a task lacks those fields | `api/views/project.py:142,216`, `api/serializers/project.py:210,301`, `db/models/project.py:102` |
| A change has no condition, and `assignees` replaces the whole list. Whoever receives has to be an active member with role 15 or more | `api/views/issue.py:838`, `api/serializers/issue.py:267`, `:131` |
| Taking somebody out of the workspace closes its projects to them and does not touch their keys | `app/views/workspace/member.py:173` |
| What is created: `external_source` and `external_id` are looked for before saving, and 409 gives the first one. Labels, people and the parent have to be of the project, or it is 400. Without people it gets the default one of the project, if there is one | `api/views/issue.py:538`, `api/serializers/issue.py:120`, `:226` |
| With `external_id` and `external_source`, the list gives that one alone, or 404 | `api/views/issue.py:404` |
| A task opens at `/<workspace>/browse/<short name>/`, «NUBE-12», also for whoever still has to sign in. The one with its identifiers, `/<workspace>/projects/<project>/issues/<task>`, only leads there, and whoever signs in on the way stays in it: it asks for `…/meta/` without end, 886 times in 45 seconds. Seen on 29 December, once, with 1.5.1 | `apps/web/app/routes/core.ts:145`, `issues/(detail)/[issueId]/page.tsx` |
| `expand=project` in the reading of a task also gives the short name of its project. Tareas asks for it when a person opens a task, and not before a change: [the way out](oiksys-way-out-v1.md) lets a change that an agent prepared read only what it already read | `api/serializers/base.py`, `api/serializers/project.py:301` |
| When a key is made, the page downloads a file with it. It offers a week, a month, three months, a year, another day or never | `apps/web/components/api-token/modal/create-token-modal.tsx:52`, `form.tsx:40` |

**Seen running** on 28 December, with stand-ins and not with Plane: a second network gives a container the way out, and the one of the application goes on closed, also after Docker and the server restart. Docker 29.1.3. (S) repeats it on an installed server.

**Seen running** on 28 December, on an installed company with an unmodified Plane 1.5.1 and invented people, on a machine that was busy with other tests:

| What | What was seen |
|---|---|
| A key that ended, and one that was deleted in Plane | 403, `Given API token is not valid`. The person reads «Vuelve a conectar con Plane» within half a minute |
| A small project | 0.2 seconds |
| A project of 2,400 tasks with 400 open | Whole in 6 to 8 seconds, two pages. By pages of 1,000 and in the order they were created it never fitted: 6 to 9 seconds for each page. About 400 open tasks in one project is what fits on a machine as busy as that one; with more, the list says that it is incomplete |
| The first visit of a browser to the page of Plane | 318 files the page of the keys and 394 the way in, and Plane gives 300 a minute to each address: it stays blank until it is loaded again a minute later. A cache for `/assets/` in front of Plane avoids it |

**Finishing, seen on 29 December** on another company installed for it, with the same Plane, a workspace of its own and three invented people:

| What | What was seen |
|---|---|
| A task finished from Inicio on a phone (WebKit) | 1.4 seconds. It leaves the list and does not come back after loading again. In Plane it is in «Hecho», changed by whoever pressed, and so says its history |
| Somebody who may only see | There is no button, and asking directly gets 403. The same as whoever loses the permission with the page open |
| Two people who finish the same task at once | One does it, and the other gets 409 `changed`. In Plane there is one change |
| Plane out of reach | 503 in a tenth of a second, and nothing was sent |
| Tareas updated before the portal, which is the wrong order | Whoever has tasks sees them, without a button. Whoever something is missing for reads «No se ha podido leer Tareas». Asking directly gets 503, and nothing leaves. Once the portal is updated everything works, with the same accounts connected |

**Handing over, seen on 29 December** on that same company:

| What | What was seen |
|---|---|
| A task handed over from its page, coming from Inicio, on a phone (WebKit) | 1.9 seconds. It leaves one list and is in the other one's Inicio at once. In Plane it is only of whoever received it, and its history says who changed it. Opening it again: «Esa tarea ya no es tuya» |
| Who can receive | Only who has connected, is in that project and sees that client. Asking directly for anybody else gets 409 `cannot_receive` |
| Somebody without the permission | There is no button, and asking directly gets 403 |
| Handing over and finishing the same task at once | One is done, and the other finds that it is no longer theirs |

**Seen running,** by whoever made the plan, on 26 and 28 December: the author of a hand-over and of a finish is the owner of the key; the list ignores the filter by person; a permission kept in memory lets a change through.

**Only supposed. Step 1 settles each one:**

| Supposed | If it is not so |
|---|---|
| On an iPhone, Plane lets a key be made and copied, and the file it downloads can be found and deleted | The key is made on a computer, once |

### Another version of Plane

`deploy/plane-tasks/check-plane.mjs` says whether another version still does what this application needs. It is run against a Plane for tests that already has it, never against the one of the company:

```sh
printf %s "$KEY" | node deploy/plane-tasks/check-plane.mjs https://plane.example.test/demo
```

- The key is of somebody who may create projects in that workspace. It goes by the standard input, and is neither shown nor kept.
- It creates a project of its own, with three invented tasks, and does in it what Tareas does, **with the same code** (`server/plane.mjs`): who may have a task, creating, not creating twice, giving a step, moving its day, reading a piece, the two lists, finishing, since when it is finished, and what is refused. Then it deletes the project. If it cannot, it says so.
- **What the manifest declares and nobody called is also a failure,** and so is each field of a change, and anything that was called without being declared. So a new route cannot be left out of this.
- It says the version, each thing that works or fails, and ends with 1 if something failed. Too many requests in a minute are said as that. It makes some 37, so it fits in the 60 of a key that nobody else is using.

*Not looked at:* the pages of Plane, such as the one where a key is made; how long a large project takes; what Plane takes out of a text; and what updating does to the data that was there.

*Proved:* (T) an invented Plane that lacks a route, that refuses a change, that does not delete, and a manifest with one route more and one less. (P) 1.5.1, whole, on 29 December.

## 7. Not in this

An agent changing a task without approval, other fields, comments and files, changing a piece that was created or its steps, several projects for one client, a single sign-in with Plane, other versions of Plane and ClickUp.
