# A change that an agent prepares and its person decides · oiksys.proposals.v1

A connected agent can leave a change **prepared** in any program that declares it. Its person reads in Inicio
everything that is going to be done and says yes **once**. OikSys then does it, piece by piece, and finishes what
was cut without asking again. An agent never says yes, by any way.

Finishing a task and handing one over still follow [their own contract](oiksys-task-proposals-v1.md). They move here later.

**State:** Tareas 1.8.0 offers copying a piece with its steps. Citas 1.4.0 offers [moving an appointment](#moving-an-appointment). (T) marks what a test proves, in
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
neither can be optional. `optional: true` says that the rest may be missing. `help`, up to 200 characters, tells the agent what a name alone does not say.
Whoever installs reads it too.

`review-app`, `add-app` and `update-app` show all of it before asking. Each change gets its random identifier in
`read_instances`, as the reads do, so a package that alters the card starts again without anybody's consent.

### A personal reply

The only action with `por_cliente: false` is [mail.reply@1](oiksys-mail-v1.md#preparing-a-reply). It requires `servidor.correo`, leaves through the mail service, has no `salida` or project, and takes exactly two strings, `ref` and `text`. It needs no client permission. It needs both mail permissions (`leer` and `responder`), a writing agent and both original grants. A fresh grant cannot revive a draft. It has one part, with `client: null`, `reply: {from, to, check, received_at, ready}` and the complete text. The agent gets the name of the operation as subject and an empty client list.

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
operation. In that input each client is already its identifier. `/me` gives for that pass only the clients that were named. The
program reads what there is **now** and answers what would be done. What the agent says of a task is never shown as if it was so.

```json
{ "operation": "plane-tasks.copy@1", "subject": "Cartel de otoño", "parts": [ {
  "client": { "id": "cl_…" }, "do": { },
  "items": [ { "title": "Diseño · Cartel de otoño", "who": ["Nora"], "due": null, "labels": [], "seal": { } } ],
  "text": "…",
  "without": [ { "kind": "person", "name": "Leo", "item": 1 }, { "kind": "label", "name": "Urgente" }, { "kind": "pictures", "count": 2 } ]
} ] }
```

A **part** is what is done in one go, in one client. `do` and `seal` are of the program: the portal keeps them and
gives them back as they were. `seal` says what each thing has to be, so that the program and its way out can tell
whether it is still what was seen. `without` says what does not go: `person`, `label`, `pictures`, `mentions` and `links`.

The agent gets `{"result": "prepared", "operation", "subject", "things", "until", "clients": [{"name", "things", "without"}]}`. There
`without` is only yes or no: who does not go, by name, is for its person.

| It answers | When |
|---|---|
| 400 `invalid_request`, with `field` | The input is not the one of the card. `field` says where: `copies.0.due` |
| 404 `not_found` | The permission, the consent, a client or a task is not there for this person. It never says which |
| 409 `refused`, with `reason` | It cannot be done like that. `no_project`, with the `client`, and `too_many` are of the portal. Tareas has `same_client`, `repeated`, `is_a_step`, `outside`, `text_missing`, `text_split`, `price_missing`, `price_several`, `no_key` and those of [creating](oiksys-plane-tasks-v1.md#how-to-ask-for-it) |
| 409 `already_proposed` | The same change waits for a yes, or is being done |
| 409 `program_off` | The company has the program [turned off for agents](oiksys-app-reads-v1.md#company-switches). Only for whoever could do it: the permission, the client and the consent are looked at first (T) |
| 429 `proposal_limit` | A list waits for 24 hours. There are five waiting for each person, three for each connection, and twenty and ten prepared in a day, counted together with [the ones of a task](oiksys-task-proposals-v1.md#preparation) |
| 429 `try_later` | The program outside, or its way out, admits no more from an agent in this minute |

## 3. The yes

Only in the browser, with the session, the origin and the CSRF check: `GET` and `POST /api/bff/v1/proposals`
([its fields](../../openapi/bff.v1.json)). The yes carries `seen`, which is of what was on the screen. If anything of
that is no longer so, it is 409 `changed`, nothing is done and it is shown again. Two devices cannot say yes twice.

If the person loses a client of the list, the permission or the agent, the list is not shown and cannot be approved.
While the company has the program turned off for agents, the list is shown with `disabled: true`, a yes is 409 `program_off` and it can be discarded (T).

`GET` gives the lists that wait, the ones that are being done and the ones whose result has not been read. `POST` takes
`{"id", "decision": "approve", "seen"}`, and `discard` or `read` without `seen`. Whoever administers is nobody here: the list of another
person is 404 (T). In Inicio everything is above the button: a list has one yes, after its last line.

Only for `mail.reply@1` the approval also requires `text`, the complete reviewed message. The server stores it in the displayed part and its seal in the approval transaction. A draft prepared without submission connected is read-only and approval gives 409 `send_not_connected`. The approval pass has null client and project. The agent has no tool to approve or read the edited text.

## 4. Doing it

**Exception for mail.** The portal asks for submission once. A stopped or interrupted attempt asks only for the [receipt](oiksys-mail-v1.md#submitting-once), even across a restart. The part outcome is `done` for SMTP acceptance, `none` if no message was submitted and `unknown` when acceptance cannot be established. There is no automatic resubmission.

The portal posts `{"id", "do"}` to `do` of the program for each part, one after another for each person. `id` is the one of the part and never
changes, so asking again is how it goes on after a cut. The program creates each thing once. It answers
`{"done", "wait", "items"}`: with `done: false`, ask again after `wait` seconds. `items` says what became of each thing, in order:

| | |
|---|---|
| `done` | It is there, as it was seen |
| `differs` | It is there, and not with those people: somebody gave it to another person meanwhile, or the program outside gave it to somebody |
| `unknown` | It was asked for, and nobody knows whether it is there |
| `none` | It is not there. An empty `items` says that nothing of the part was begun |

A part ends as `done`, or as `stopped` with a reason:

- What does not depend on the change is asked again, further and further apart up to a minute, until 24 hours after the yes: Plane or the portal are
  down, an answer was lost, or a key has to be connected again. Meanwhile the part says `unavailable` or `no_key` (T).
- If the company turns the program off for agents, nothing more leaves, not even in the middle of a part. It says `program_off`, and it goes on by itself when
  the program is on again, within the same 24 hours. The yes was for what was seen, and that has not changed (T).
- If what would be done is no longer what was seen, that part stops with `changed` and nothing of it is created: another title, another text, a new step, somebody
  who left the project. The others go on (T).
- If the person loses a client that a part needs, that part stops with `client`. If they lose the permission, the consent or the agent, all that is left stops with
  `access` (T).

The pass has `canal: "approved"`, the operation, the list and the part. It only exists while that part is being
asked for, and every request asks `/me` again. There the portal gives `approval`: `id`, `part`, `operation`, `client`, `project` and `seal`, what
each thing was when it was seen. The program works it out again from what there is now, and **the
[way out](oiksys-way-out-v1.md#who-asks-and-for-what) compares each change with it just before it leaves,** whatever the program asks for.

With `leaves: false`, the portal asks for no project, even for a client with a link to Plane. In both passes `proyectos` is empty,
`approval.project` is null, and the program checks the seal itself before changing its own data.

When a part stops the portal asks the program, with `GET` and `?id=` in `check`, what is there. The program answers `items` from what it wrote
down: nothing leaves, and it needs no permission that may be gone. If after 48 hours nobody has answered, everything of that part is `unknown`.
Inicio says which things are done, which are not, and which nobody knows about. It stays until the person has read it, or for a week.
Of a client that they no longer have it only says how many things there were and what became of them (T).

### Moving an appointment

[`appointments.move@1`](../../deploy/appointments/oiksys-modulo.json) needs `appointments:editar` and its own consent.
An agent calls `prepare_change` with that operation and e.g. `{"client":"Obrador Lumbre","date":"2030-01-15","time":"12:00"}`.
The new date and time are in the company's zone, in YYYY-MM-DD and 24-hour HH:MM. Without an original date and time,
Citas chooses the [next appointment](oiksys-app-reads-v1.md) at preparation. To name another upcoming appointment, give both
`from_date` and `from_time`. A malformed slot (`invalid_slot`), a destination that has passed (`past_slot`), no match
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
will coincide. The seal records only whether the time was occupied. No details of another appointment are
copied and the agent gets no indication of a clash. If the time becomes occupied after preparation,
Citas stops with `slot_taken` before writing. A fresh proposal lets the person choose whether to overlap,
as they can by hand (T, `tests/appointment-proposals.test.mjs`).

Citas saves the move and its receipt (part, person, appointment and time of writing) in one SQLite transaction.
It keeps the receipt for 730 days, independently of later edits or cancellation. Repeating the approved request
returns the original success. `GET /api/citas/v1/hecha?id=…` accepts only a signed pass for that part and returns
only `{"items":["done"]}` or `{"items":[]}` (T, `tests/appointment-proposals.test.mjs`, `tests/appointments-application.test.mjs`).

## 5. What is kept

The list with its words, until it is discarded, expires or its result is read, or for a week after it ends. After that, only who, with which connection, which change, in which
clients, how many things and what became of them, without any word of theirs, in `oiksys_proposal_log`, which can only be added to (T).
Its person and whoever administers [read it](oiksys-agent-reads-v1.md#the-changes-that-it-proposed), of the clients that they see.
