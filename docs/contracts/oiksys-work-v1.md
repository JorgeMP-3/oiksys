# What the application receives: `oiksys-work.v1`

> **State: in force.** It is what the frame, Inicio, Clientes and Menú completo read and write. Every address in it exists today.
> The actions that are still to come are in the [plan](../interface-plan.md#6-the-construction), and no page offers them.

The pages of the application (the frame, Inicio, Clientes and Menú completo) decide nothing about permissions. The server says who
the person is, what they may open and what they may do with each row, and the page draws it. This contract has three parts:

1. [the page the server writes](#1-the-page-the-server-writes): menu, name and what the scripts read;
2. [the rows of Inicio](#2-the-rows-of-inicio) and [what their buttons ask for](#3-what-a-button-asks-for);
3. [Clientes](#4-clientes).

Four rules hold everywhere:

- **What cannot be read is not there.** An entry, a source or an action the server is not sure of is left out.
- **An unknown figure or date is `null`**, never zero and never today.
- **Every answer is for one person:** `Cache-Control: private, no-store`.
- **Fields are only added** within `v1`, and the page ignores the ones it does not know.

## 1. The page the server writes

The build leaves one document for each page, the same for everybody, with marks (`<!--ok:menu-->`). On each request the
server calls `writeFrame` (`src/frame-person.mjs`), which fills them:

```js
writeFrame(html, { person, menu, foot, search, data })
```

| Field | What it is |
|---|---|
| `person` | `{ name, role }`: the visible name, and the name of the role or `""` |
| `menu` | The entries of this person **in their order**, already filtered. The page shows the first six, and the first four on the phone. The rest is in Menú completo |
| `foot` | `all` (Menú completo), `help` (Ayuda) and, only for who administers (`can_manage_roles`), `administration` |
| `search` | Whether the installation has the search box |
| `data` | What the scripts read, below |

An **entry** is `{ id, label, href, icon, out, about, health }`. `id` is that of the section (`home`, `clients`, `studio`…) or
`tool:<name>`. `label` follows the installation (`menuLabels`). `out` is `true` only if it leaves the portal. `about` is the line Menú completo has
under it, or `""`. `health`, only where the installation gives it, is the address that says whether the module answers.

**How the list is made.** For each request, everything this person may open **now**: the levels of their role as
Administración has them at that moment, their own permissions, the tools they may use and what the installation has. Then
the order is applied: the active view of the person if the session offers views, or the ordered list `menu` of their role in
`roles.json`. An order never adds an entry. Without a role, the order is that of the installation's file. A guest, or an
account nobody has classified, does not get this page.

An installed role may specify `menu` as a list of distinct section IDs, `clients` and `tool:<name>`. It includes
`home` and excludes future sections and the fixed foot. A bad name or unknown section stops startup. A valid tool
name is resolved when the person opens the page, because publishing and retiring tools do not require a rebuild.
Personal views refer to tools by stable ID. A reused tool name cannot revive a previous tool's place in a saved view.
The server checks the current section levels without the legacy fallback to the build. For a client application
it follows the scope of the module's `identity.v1` pass. With `OIKSYS_BFF_CLIENTES_PANEL=0` or `sombra`, there must be
a current Plane project. With `1`, it takes the effective read grant for all clients or at least one active client.
A personal decision prevails over a role grant, including when the role's section level is `none`. People without
a role can also receive personal grants. The foot and the full catalogue are independent of the order.

In Menú completo, each group has first what is in the menu of the person, in their order, then the rest, and last Administración
and Mi perfil.

The optional reads (tools, active view) have a time limit of 1 second between them. Without them the menu comes out with the rest,
and `data.partial` names what is missing. A page with something missing is not a sign that this person may now open less.

### `data`

```json
{
  "schema_version": "oiksys-page.v1",
  "person": { "id": "…", "name": "Olga Ejemplo" },
  "plane": "https://plane.example.test",
  "workspace": "demo",
  "sources": ["tasks", "pieces", "reception", "signals", "notifications", "agents"],
  "can": ["later", "approve", "clients"],
  "blocks": [{ "id": "ads", "label": "Anuncios", "href": "/anuncios/" }],
  "notes": ["connect_plane"],
  "catalogue": [{ "id": "pages", "items": [{ "id": "clients", "label": "Clientes", "href": "/next/clientes/", "icon": "clients", "about": "…" }] }]
}
```

| Field | What it is | In which page |
|---|---|---|
| `plane`, `workspace` | Where links to Plane may lead, or `null`. A link to anywhere else is not shown | All |
| `sources` | Which reads of Inicio exist for this person. The page asks for no other | Inicio |
| `can` | What this person may do that does not depend on a row: `later` (whoever has Inicio; without it no row offers «Más tarde»), in a company without Plane also `todos` (writing a to-do), `done` (reading what they have finished) and `outcome` (asking who finished one), `approve` (the session's `format_approvals`), `clients` (the registry: create, rename, archive), `tools` (creating a tool) | All |
| `blocks` | The blocks of a client's page, in order: `ads`, `crm`, `studio`, `plan`, `webs`, one `app:<nombre>` for each [installed application](#installed-applications) that gives one, `todos`. `href` is where it is opened whole, or `null` if it is nowhere else. `endpoint`, only in those of an application, is where it is read | Clientes |
| `notes` | Lines above the list of Inicio: `connect_plane` (the account has no link with Plane), `choose_role` (it can propose its role) | Inicio |
| `guides` | `true` where the build wrote the sheets of the applications and the guides: with Plane, the mail and the passwords. Ayuda is in every company, and does not say it. Without it the search box offers none of them | All |
| `partial` | Only when something of this page did not arrive in time: `tools`, `order`. Coming back to the tab does not compare it with a page that lacks something else. Menú completo says it of the tools, with «Reintentar» | All |
| `catalogue` | **The whole list, not the six of the menu**, in three groups: `pages`, `applications` and `tools`. Menú completo and the search box use it | All |

The id is `ok-data` and the type, `application/json`: the browser never runs it.

### Installed applications

A [manifest](oiksys-modulo-v1.md#installation-applications) with a page can contribute two optional reads for whoever has
its `leer` grant now: the rows of Inicio, also when its permissions are not by client, as in holidays, shifts or stock, and the
block on a client's page, only when they are. Each is independent. A missing grant, failed discovery
or a missing endpoint leaves it out. Use the same portal origin and check each action and client again
inside the application. No HTML or arbitrary link is accepted from a row.

- `interfaz.inicio` becomes `home` on the application entry in the catalogue. When Inicio is available,
  `sources` includes `app:<nombre>`. A GET to that address returns
  `{schema_version: "oiksys-work.v1", items: [{id, title, due, context, text, client}]}`.
  Each item needs a distinct non-empty string ID and a title. The rest are optional. The day is
  `YYYY-MM-DD` or `null`. The item opens at the application's `ruta` with `?item=<id>`.
  **Every item is read and counted, however many there are.** The number beside «Te toca» and the one of each group count them
  all, Clientes says of each client all of its own, and the search box finds them. What has a limit is what is drawn: Inicio
  draws at most 100 rows of applications, those of all of them together. What is for today has its place before what is late,
  then each group in its order, and what one application does not need is for the others. What does not fit is said above the
  list, «En Citas hay 40 más que no caben aquí», and at the end of its group, with a link that opens the application. A row that
  is open is always there.
  The 100 was chosen, and does not come out of a measure: it is more than anybody reads at once.
  **An item that cannot be a row is said too:** one without a string `id` or a title, or with the `id` of another one before it, because
  a button could not tell them apart. Above the list, «2 cosas de Citas han llegado mal y no salen aquí», with the link;
  Clientes says that something may be missing. For whoever programs it, the console of the browser says which items and why, and
  nothing of what they say: `items[3].id is number`, `items[7].id is repeated`. While an application sends something so, Inicio
  does not say of a row of it that is no longer there that it was solved: it may be that one.
  What is longer than this is cut with «…»: 200 characters for `title`, for the name of the client and for `past`, 120 for
  `context`, 60 for `label` and 2,000 for `text`.
  An item can also supply `completion: {label, past}` and a non-negative integer `revision`.
  This offers a reversible action in the list and the detail. `label` names the button and `past`
  is the full, short confirmation shown next to Undo, without repeating the row title.
  It posts `{id, revision, done: true}` to **the very same installed home endpoint**.
  No URL is read from the item. On success the application returns `{revision, done}` with the
  new version and omits the row on the next read. `done` is the one it was asked for and `revision` an integer: the page
  looks at both before it says that it is done. A `200` with the opposite `done` is «No se ha guardado». One without them,
  an empty body or a page of a proxy is «No se sabe si se ha guardado», and the person can check. In both the row stays.
  What went wrong is said with [the same answers as any other button](#3-what-a-button-asks-for). Undo posts `done: false` with that new version,
  then refreshes the source. The application checks both read and write scopes, version and
  permission to undo. Without the explicit action the row only offers to open the application.
- `interfaz.cliente` becomes `endpoint` on a block with ID `app:<nombre>`. A GET with `?client=<cl_…>`
  returns `{schema_version: "oiksys-work.v1", client_id, items: [{label, text}]}`. Both fields are plain
  strings. A mismatched client is an error. Empty items, 403 or 404 omit the block. The link opens
  `ruta` with the same query. A directory-only entry may also have an independent grant from the
  installation's module. The directory itself grants no access to the block.

- **A row leaves Inicio when the application stops sending it,** and only then: after its `completion`, or because it was
  solved inside the application. Inicio keeps nothing of it, asks again each time somebody comes back to the tab, and
  offers neither «Visto» nor «Más tarde» of its own.
- **The name of a client is written by the application,** in `client: {id, name}`: the `cl_…` and the current name of
  [the registry](oiksys-client-registry-v1.md#reading-for-services-modules-and-mcp), which its server reads with its own
  credential and `client_registry: "read"`. Reading a name is not a permission to show it. The `id` is what puts the row beside its
  client: without the name, because the registry did not answer for instance, it is there all the same. A `client` that is not
  `null` and has no `id` in text leaves the row in Inicio, and it is said in Clientes and in the console, `items[3].client.id is undefined`.
- **A row of a client who is not in the list of that person stays in Inicio,** with the name that the application gives, and
  Clientes says nothing of it. Who may see it is for the application, which already asks for the permissions.
- **Whoever opens its page without permission gets a page.** The menu has the application for anybody with one of its
  permissions, also without `leer`. An application that does not let them read sends whoever is opening its page to
  [«Sin acceso»](oiksys-shell-v1.md#sin-acceso), `/_shell/sin-acceso/<nombre>/`, with a 302. Any other request gets the 403 in JSON.
- **Whoever operates the installation puts it in front:** they run it and make the proxy ask
  [`verify`](oiksys-identity-v1.md) before each request, [in these steps](../one-file-per-module.md#what-the-installer-reads).
  The portal only announces it.

Menu order never grants access. The [clinic](../../deploy/clinic/README.md) of the examples has an application that uses both reads.

The link with Plane comes from the same session signal as `/auth/session`. If Plane is down, a linked account
keeps its sources. Each failed read reports an error. Project membership remains unknown during the outage.

### The frame around it

A document of the build has marks (`<!--ok:menu-->`, `foot`, `tabs`, `name`, `role`, `initials`, `catalogue`, `data`) and
`<body class="ok ok-work">`. On each request `src/server.mjs` gets what this person may open (`src/person-menu.mjs`) and
`writeFrame` (`src/frame-person.mjs`) fills the marks.

- **It is of one person.** The answer is always the whole document, `Cache-Control: private, no-store`, also to a
  conditional or a range request. A guest never gets it.
- **Nothing of it is asked again.** The menu, the name and Menú completo are on screen before any script. The scripts start what is
  pressed (`work-frame.js`), and a page that has not changed yet goes on calling `startFrame()` of `shell.js`, which on a
  written page draws neither the menu nor the person.
- **The end of the session** is the rule of [`oiksys-frame.v1`](oiksys-frame-v1.md#the-end-of-the-session), and `session.js` is the
  only one that applies it. A written page empties itself whole and loads again: the server answers with the sign-in, which
  says why, and signing in leads back to the same address with its query. After a
  401 of a module with the session open, only the part that failed says so.
- **Signing out:** a page the browser kept is asked again before it is seen.
  When it cannot be done, the button says so and can be pressed again.
- **Who is signed in in this browser** is in `localStorage`, in `ok:person`: each written page puts the identifier of its
  person there, signing out leaves it empty, and a session that ended by itself, `ended`. A page that sees another value
  there, because the browser tells it or because somebody comes back to it, empties itself at once, its title included,
  without waiting for the server. Where the browser keeps nothing, it shows nothing until `/auth/session` answers.
- **Coming back to the tab** reads again what the page gives to `returned(tell)`, and the document. Until a minute out of
  sight, what was there stays and is put right. After more, `<body data-ok-covered>` hides all but the frame until `tell(true)`
  ends; what cannot be read then does not come back, and the page offers to try again. `tell` returns its promise. The page of
  a guest does the same.
- **An entry whose module does not answer** has `data-ok-health` with its address, and gets «No disponible» beside its name.
- **«Ver como» and Mi vista** change the written menu in its place: the entries of the role, or the page asked again to the
  server. The person, the session and the permissions stay the same.

**The first days.** With `installation.newInterfaceUntil` (`YYYY-MM-DD`), and where the guide of the interface exists, the build
leaves that day and the address of the guide in `[data-ok-home]`. Until then Inicio has one line above the list, with the way to the
guide, and it does not come back in that browser for whoever has closed it.

## 2. The rows of Inicio

Each source is read apart and fails alone. 403 and 404 mean that this person or this company does not have it, and nothing is said
about it. Any other failure is named above the list.

| Source | Read | Who has it | What a row can do |
|---|---|---|---|
| `tasks` | `GET /api/sections/plan` (`nexo-plan.v1`): [every item](#the-plan-and-what-is-not-whole), under the name of its section | Who has Inicio and a link with Plane | Open in Plane |
| `pieces` | `GET /api/sections/studio` (`nexo-estudio.v1`), `to_review` | Who has Piezas and may approve | «Aprobar», with the rule of Piezas (`format-candidates.js`): only a `format` whose `approval` is whole, and once per `execution_id`; and open in Plane |
| `reception` | `GET /api/reception/v1/summary`, with an optional `client` (`{ id, name }`): without it, `client_name` is a proposal, the row says «Propuesta» and somebody still has to say yes in Recepción; the name counts only when one client alone is called so. `forwarded`: who sent it on. `pending_total`: how many wait, with those that did not come. When its first page answers 403 or 404, `GET /api/sections/inbox` (`nexo-recepcion.v1`), which Plane authorizes | Who has Inicio, in a company with Plane, also without the link | Open where it is: in Recepción, only at `/reception/#<rcp_…>` |
| `signals` | `GET /api/sections/paid` (`nexo-paid.v1`): offers that ended with adverts running, adverts that go badly, and pieces ready to publish, each with an optional `client` | Who has Paid | Open its client, and its own list in Resumen (`/next/paid-media/`), which opens with that same permission |
| `notifications` | `GET /api/sections/notifications` (`nexo-notificaciones.v1`). `unread`, `{ total, mentions }`, apart from each other: how many wait besides those that came. One of a kind the page does not know says that there is a change | Who has Inicio and a link with Plane | Open in Plane |
| `agents` | `GET /api/agentes/v2/notices` | Who has Inicio, in a company with Plane, also without the link | «Visto», and open |
| `clients` | `GET /api/inicio/avisos` | Who has Inicio, with the events of the applications on | Open |
| `todos` | `GET /api/work/v1/todos`, and the same with `?sent=1`: [the to-dos of OikSys](#the-to-dos-of-oiksys) | Who has Inicio, in a company **without Plane** | What its `can` says: «Hecho», «Asignar», «Editar», «Borrar» |
| `app:<nombre>` | The address that an application gives in its manifest: [installed applications](#installed-applications) | Who has Inicio and the `leer` grant of that application now | «Abrir», and the button of its `completion` |

The older conversations are asked for with `cursor` (or `cursor_items` in the intake) and the `next_cursor` of the answer.
These fields are used when they come, and nothing is said without them: `client` (`{ id, name }`, the one of the registry), `text`,
`format`, `note`, `author`, `since`. A link that is not of the person's Plane, or of the application, is not shown.

**Where nothing sends rows**, because the company has none of those applications, Inicio lists the clients of the person. To
whoever may register clients and sees none, it offers to add the first one, and to write the first to-do where they are of OikSys.
While they could not be read it says so, with «Reintentar», and not that there is nothing.

### The plan, and what is not whole

- **Every item of the plan is a row.** Those of `hoy` are tasks. Those of `paid` and `recepcion` say «Ofertas» and «Recepción», and
  open in Plane. One that `signals` or `reception` also has, with the same link, is said once, there. One without a title says
  «Revisa en Plane».
- **What cannot wait says so, and what is not only theirs.** With `urgent: true`, «Urgente» over the client, but not in «Con
  retraso», which already says why. With `scope: "shared"`, «Del equipo» behind the client; any other `scope` says nothing,
  because the list is of this person. Both go with the row also when `signals` or `reception` says it.
- **A date may have its hour.** `date` is a day or an instant. The instant is read in `timezone`, and what is late is counted
  from `day`: the zone and the day of the plan, not of the browser. In `recepcion` it is when it arrived, and nothing is late.
- **A list comes alone or as `{ items }`,** in `signals` and in `pieces`. One with `state: "unavailable"`, or that is not there,
  could not be read.
- **What could not be read has its name above the list, with «Reintentar»:** a whole source, a list of `signals` or an area of the
  plan in `unavailable`. In `partial`, «Solo se ha podido leer una parte de…». An answer in `state: "partial"` that does not say of
  what is of the tasks. What Plane has off or this person may not see (`reason`: `flag_disabled`, `forbidden` or `not_found`) says
  nothing, as a 403 or a 404 of the whole source, and neither does `jev`, which Plane retired.
- **What has more than this page says so.** With `more` in the plan or `next_cursor` in the offers or in the pieces, a line above the
  list and the way there. With `next_cursor` in the adverts or in what is ready, the row says «Al menos N». When the older
  conversations do not come, the ones that were there stay, with «Reintentar».
- **What was put off waits in «Más tarde» until its day.** `GET /api/work/v1/later` says which rows and until when, only of this
  person ([the server's part](oiksys-work-storage-v1.md)). On that day the row is back where it was. The page keeps nothing of it, and a
  mark whose row no source sends any more is not shown. When it cannot be read the page says so, with «Reintentar», and everything
  is in its list as if nothing were put off.
- **Only a row that can be recognised another day may be put off:** one with the identifier its source gives it. That leaves out what
  the plan brings without an `id`, or twice; the offers without theirs; the intake of Plane; the pieces ready to publish, which are one row
  that only counts; the notices of the clients; a piece to review without its `approval`; and any notice already read. The adverts that go badly are
  one row, whose identifier is made of their names: with one more it is another row, and it is there today.
- **While something is missing nothing is said to be finished:** neither «No tienes nada pendiente» nor «No queda nada», and a
  link to a row that is not here does not say that it was solved.
- **«Aprobar» is not offered again after `author_cannot_approve`.** The piece says why, also when it is read again.
- `/next/#por-clasificar`, an address of the previous home, puts the focus on the first conversation without a client.
- **The addresses of Bandeja work in Inicio:** `/next/?ver=todo` and its `#en-mis-piezas` and `#avisos` open «Avisos» with what was
  already seen, and `#ha-entrado`, the first conversation without a client. Bandeja is in no written menu; its own page is still at its address.

### The to-dos of OikSys

A company without Plane keeps here what there is to do. With Plane they are not there: its tasks are the list, and two lists of the
same thing would be one too many. What the portal keeps, who sees each one and who may do what with it are in
[`oiksys-work-storage-v1`](oiksys-work-storage-v1.md).

```json
{ "schema_version": "oiksys-work.v1", "items": [
  { "id": "…", "title": "Entregar la barra", "note": "", "due": "2026-12-25", "client": { "id": "cl_…", "name": "…" },
    "assignee": { "id": "…", "name": "…" }, "done": false, "revision": 1, "can": ["done", "assign", "edit"] } ],
  "notices": [
  { "id": "…", "kind": "completed", "from": { "id": "…", "name": "…" }, "at": "2026-12-25T10:30:00Z", "seen": false, "can": ["seen"],
    "item": { "id": "…", "title": "…", "done": true, "revision": 3, "can": ["done"] } } ] }
```

- **A row has only the buttons of its `can`,** and none but «Más tarde» without its `revision`.
- **What this person gave to somebody else stays in sight** (`?sent=1`), last, under «Espera a otra persona», with «Lo lleva …». It is
  not counted, it cannot be put off, and it is not finished at a touch: that is of who has it.
- **`notices` are rows of «Avisos»:** `assigned`, somebody has given it to this person, and `completed`, who had it finished it. With
  `done` in the `can` of its `item`, a `completed` one offers «Reabrir». Beside its client, a to-do and the notice that it was given are said once.
- **«Nuevo pendiente» is at `/next/?nuevo=1`,** only with `todos` in `can`. What is half written stays in this browser until it is saved or
  cancelled. If the one who was chosen may not see the client, or can no longer be read, they stay chosen, the page says so and does not send it.
- **`GET /api/work/v1/people`** says who may be given something, `{ people: [{ id, name, client_ids }] }`. Of a client, only who has it in
  `client_ids`; without that list, of none. Until it is read, only this person is offered. The server checks it again.
- **One saved with nobody says who will see it:** only who wrote it or, with a client, whoever opens that client.
- **`GET /api/work/v1/done`** is «Ver lo hecho»: what this person finished in the last two weeks, the latest first, and «Reabrir».
- **`GET /api/work/v1/outcome?source=todos&id=<id>`** says who finished one that no longer waits and when, for whoever opens a link to it.
  With a 404 the page only says that it no longer waits. It is asked again each time somebody comes back to the tab, and the line that
  says what was just done follows the same rule: without a yes, neither its title nor taking it back stays. Something given away,
  deleted or finished in an application keeps «Deshacer» without its name, because nobody can tell whose it is now: the server
  or the application decides.

## 3. What a button asks for

All are `POST`, with the session's `x-csrf-token`, JSON both ways and at most 15 seconds. **The page sends each one once.**
If no answer comes, it says that it does not know whether it was saved, and offers to read again.

| Button | Address | Body |
|---|---|---|
| «Aprobar» | `/api/sections/studio/format-approvals` | `{ request_id, items: [<approval>] }`, with one item. A `200` can still be a no: it is said item by item |
| «Visto», of an agent | `/api/agentes/v2/notices/<id>/read` | `{}`. It cannot be taken back |
| «Más tarde», of any row that offers it | `/api/work/v1/<source>/<id>/later` | `{ until }`, a day after today, `YYYY-MM-DD`. «Deshacer» asks for the next one, or for the day it already had |
| «Traer ahora» | The same | `{ until: null }` |
| «Nuevo pendiente» | `/api/work/v1/todos` | `{ request_id, title, client_id, due, assignee_id }`, `title` from 1 to 200 characters and the rest `null` if empty |
| «Hecho», «Reabrir» | `/api/work/v1/todos/<id>/done` | `{ revision, done }`. `done: false` takes it back |
| «Asignar» | `/api/work/v1/todos/<id>/assign` | `{ revision, person_id }`. `null` leaves it with nobody |
| «Editar» | `/api/work/v1/todos/<id>/edit` | `{ revision }` and **only what this person has changed** of `title`, `due`, `client_id` and `assignee_id`: sending them all would take the to-do from somebody who has lost access for a while. What somebody else has changed since the question was opened stays, and what the two have changed is said before it is sent. Only whoever wrote it gives a private one a client, or takes the client away |
| «Borrar» | `/api/work/v1/todos/<id>/delete` | `{ revision }`. Nothing of it is kept: «Deshacer» creates another one like it, and puts it off until the day that this one had |
| «Visto», of a notice of a to-do | `/api/work/v1/todo-notices/<id>/seen` | `{ seen }`. `seen: false` takes it back |

«Más tarde» offers tomorrow, next Monday, a week from today and any other day. It is only of this person: the row does not change
in its application, and everybody else goes on seeing it.

**`request_id` says that two sends are the same one.** It is a UUID the page makes, and it does not change while the same to-do is
tried again after a lost answer, also after a refresh. The server answers `200` with the item it had created, and never a second one.

The permission is checked **again** on each request, whatever the page had:

| Status | What the page says |
|---|---|
| `401` | The page asks `/auth/session` first. If the session has ended, the sign-in takes its place. If it is still open, the 401 is of that application alone: «No se ha guardado», and never that the session has ended |
| `403` | «Ya no tienes permiso para esto». It is read again; if that fails too, the row is not kept on screen |
| `403` with `recipient_unavailable` | «Esa persona no puede recibir tareas de este cliente. Elige a otra» |
| `404` | It is read again. If it is no longer in the list, «Esto ya no está pendiente» |
| `409` | «Alguien lo ha cambiado antes», with the name if `error.by` has it, and the row as it is now. The same when it is «Deshacer», which is not offered again |
| `502`, `503` | With `result_unknown`, «No se sabe si se ha guardado». With any other code, «No se ha guardado» |

An approval is the exception, because its route is the one of today: `approval_unavailable` is also what the portal answers when
Plane has approved and its answer was lost. With it, or with a `5xx` without a code, the page says «No se sabe si se ha
guardado» and offers to read again. It is never sent twice by itself.

## 4. Clientes

| What | Read or write |
|---|---|
| The list | `GET /api/bff/v1/my-clients` |
| What waits for this person, beside each client | The same `sources` as Inicio, and what they put off |
| The version of a client, only with `clients` in `can` | `GET /api/admin/client-registry` |
| «Nuevo cliente», «Cambiar nombre», «Archivar» | `POST` and `PATCH` of `/api/admin/client-registry` |
| The to-dos of a client, of everybody, and one line to add another | `GET` and `POST` of `/api/work/v1/todos`, the first with `?client=<id>`. Also of a client that is only in the registry |
| The figures and each block | Anuncios, CRM, `/api/sections/studio`, `/api/sections/planner`, `/api/webs`, and the `endpoint` of each installed application, also of a client that is only in the registry |

**Invented figures say so.** Anuncios marks each group of its figures with `data_origin`, and the answer of the CRM may carry the
same field. With `synthetic`, the list and the block say «Datos de ejemplo». Without the field nothing is said.

**The list says what Inicio says.** Each client carries the first thing Inicio has for this person about it, of any source, in the
order of Inicio, and how many more there are: what is theirs to do, what waits for another person, what has arrived and, last,
what they put off, with the day it comes back. A client with nothing says nothing. A source that fails, whole or in part, is said
once above the list, with «Reintentar»; one that has more than what is here, with a link to Inicio; and one of an application that
sent something badly, without a button, because reading it again would not help. Both pages read through
`home-reads.js`, so a new source is in the two. Clientes asks for it two sources at a time, so that the next page does not wait
for them, and not while a client is open: then the list has only the names. Only what was put off is asked for there too,
in a company without Plane, because the to-dos of the client say the day they come back. What it said is still there when the client is closed,
while it is read again. After more than a minute away it is not: it starts empty.
**What the list leaves out is said above it:** that Anuncios did not answer, with «Reintentar»; that some client may be missing
because the account has no link with Plane, with «Conectar con Plane» for whoever can do it (`plane_connectable` in the session);
and which clients also have figures in another currency or counted in another way, which are on their page. The filter is there
with more than four clients, and with any number while the address has `buscar`. On the page of a client, a list of Piezas with
another page ends in «Y más en Piezas», and one that could not be read says it in its place.

**Without access it says whom to ask, by name:** when the list itself or Anuncios answers 403, and when there is no client yet.
The names are the ones of [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md), without the person who is looking;
until they come, and without them, «quien administra». A role without the block of Anuncios is told nothing.

**What the adverts add up to is the first row**, with more than one client and nothing filtered: spend, leads and cost per lead of the
last 30 days, each with its change, and of how many clients, with how many did not answer. It is what the adverts count, and not what
enters the CRM. Each currency has its own total and two are never added; when one currency is counted in different ways there is no
total and the page says so.

**Still to be built:** one read of the server, «what waits for this person, by client», in place of one for each source. It
gives for each client the first thing, its place and how many more, with the permissions and the order of Inicio.

**A client has one identifier**, that of the registry (`cl_` and 26 characters), in the list, in the rows of Inicio and in each block.
It can be read and copied in «Más acciones», «Copiar referencia»: it tells two clients of the same name apart.
After creating or renaming, the list gives the new name on its next read. The `409` of the registry gives the version and not who
changed it, so the page says «Alguien». Registering a client gives nobody permission to see it: whoever creates one they may not
see is told so, and where that is given.

## How it is checked

- For each role, for somebody without a role and for a person with one permission: every entry of `menu`, `foot` and `catalogue` opens, and what Administración closes is gone on the next page (`tests/person-menu.test.mjs`, `tests/work-workshop.test.mjs`).
- The page of one person never has the name, the menu or a row of another, also on going back (`tests/work-frame.test.mjs`).
- What each source answers, turned into rows (`tests/home-model.test.mjs`), and each way of failing (`tests/home-state.test.mjs`).
- In the workshop, no answer and no page has the word Plane (`tests/work-home.test.mjs`), and a to-do goes from one person to another and back (`tests/work-installed.test.mjs`).
