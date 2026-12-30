# A change that an agent prepares and its person decides · oiksys.proposals.v1

A connected agent can leave a change **prepared** in any program that declares it. Its person reads in Inicio
everything that is going to be done and says yes **once**. OikSys then does it, piece by piece, and finishes what
was cut without asking again. An agent never says yes, by any way.

Finishing a task and handing one over still follow [their own contract](oiksys-task-proposals-v1.md). They move here later.

**State:** the card of section 1 is checked by the kit and shown by the installer. Nothing offers one yet. The rest of
this page is what the next changes build.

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
        "text": { "type": "string", "maxLength": 200 }, "with": { "type": "string", "maxLength": 200 }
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
| `shows` | What the person sees of each thing before the yes: `title`, always, and `who`, `due`, `labels` and `text` |
| `maxItems` | The most things that one yes can do, up to 40 |
| `salida` | Everything that can leave. `prepare` only has GETs. `do` also has the changes, with the fields that each one may carry. Each route is one of `servidor.salida`, with its action or some of its fields. `query` is the whole query: only `{n}`, a page, and `{id}`, the identifier of something OikSys created, are filled in |

**The input.** From 1 to 12 names, each with a `type`. `string` has `maxLength`, up to 2048. `date` is YYYY-MM-DD.
`list` has `maxItems`, up to 40, and its own `fields`, with two lists at most one inside the other. `client`, the
name or the identifier of a client, and `project-item`, the identifier of a task as a read gives it, have `action`:
the permission that the person needs there, `leer` or the one of the change. At least one of the two is needed, and
neither can be optional. `optional: true` says that the rest may be missing.

`review-app`, `add-app` and `update-app` show all of it before asking. Each change gets its random identifier in
`read_instances`, as the reads do, so a package that alters the card starts again without anybody's consent.

## 2. Consent and preparation

In «Mi perfil» each change has its own switch on each connection, and starts off. The agent needs the
connection to be able to write, and its person `mcp · leer`, `mcp · editar`, `clientes · leer`, and in each client
that is named, `leer` and the action that the card asks for there.

The connector posts to `/internal/proposals/v1/prepare`, with `apps:propose`, the four fields of the connection,
`operation` and `input`. The portal looks for each client among the ones that this person has there now. A client
that does not exist, one that they do not have and a name that fits two give the same 404.

Then it asks the program, with the [pass of an agent](oiksys-identity-v1.md#the-pass) that says the operation. `/me` gives for that pass
only the clients that were named. The program reads what there is **now** and answers what would be done. What the
agent says of a task is never shown as if it was so.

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

A list waits for 24 hours. There are five waiting for each person, three for each connection, and twenty and ten
prepared in a day, counted together with [the ones of a task](oiksys-task-proposals-v1.md#preparation).
The same change asked for again while it waits is 409 `already_proposed`.

## 3. The yes

Only in the browser, with the session, the origin and the CSRF check: `GET` and `POST /api/bff/v1/proposals`
([its fields](../../openapi/bff.v1.json)). The yes carries `seen`, which is of what was on the screen. If anything of
that is no longer so, it is 409 `changed`, nothing is done and it is shown again. Two devices cannot say yes twice.

If the person loses a client of the list, the permission or the agent, the list is not shown and cannot be approved.

## 4. Doing it

The portal asks for each part with an identifier that never changes, so asking again is how it goes on after a cut.
The program creates each thing once. A part ends as `done`, or as `stopped` with a reason:

- What does not depend on the change, such as Plane or the portal being down, a lost answer or a key that has to be connected again, is asked
  again, further and further apart, until 24 hours after the yes.
- If what would be done is no longer what was seen, that part stops with `changed` and nothing of it is created. The others go on.
- If the person loses the client, that part stops. If they lose the permission or the agent, all that is left stops.

The pass has `canal: "approved"`, the operation, the list and the part. It only exists while that part is being
done, and every request asks `/me` again. The way out lets through what the card says and nothing else, and before
each change it compares it with the `seal`.

When a part stops half way the portal asks the program, in `check`, what is there. Inicio says which things
are done, which are not, and which nobody knows about. It stays until the person has read it, or for a week.

## 5. What is kept

The list with its words, until it is discarded, expires or its result is read. After that, only who, with which connection, which change, in which
clients, how many things and what became of them, without any word of theirs.
