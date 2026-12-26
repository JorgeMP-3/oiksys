# What the application receives: `oiksys-work.v1`

> **State: proposed.** It is what the pages of the [proposal](../interface-plan.md#5-the-proposal) read and write. The three
> example companies answer it. A real installation answers what already exists, and nothing else is offered to anybody.
> The portal keeps «Más tarde» in any installation, and the to-dos in one without Plane:
> [`oiksys-work-storage-v1`](oiksys-work-storage-v1.md). Below, **new** means that no server answers it with Plane.

The pages of the application (the frame, Inicio, Clientes and Todo) decide nothing about permissions. The server says who
the person is, what they may open and what they may do with each row, and the page draws it. This contract has three parts:

1. [the page the server writes](#1-the-page-the-server-writes): menu, name and what the scripts read;
2. [the rows of Inicio](#2-the-rows-of-inicio) and [what their buttons ask for](#3-what-a-button-asks-for);
3. [Clientes](#4-clientes) and [the other screens](#5-the-other-screens).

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
| `person` | `{ name, role, roleId }`: the visible name, the label of the role or `""`, and its ID or `null` |
| `menu` | The entries of this person **in their order**, already filtered. The page shows the first six, and the first four on the phone. The rest is in Todo |
| `foot` | `all` (Todo), `help` (Ayuda) and, only for who administers (`can_manage_roles`), `administration` |
| `search` | Whether the installation has the search box |
| `data` | What the scripts read, below |

An **entry** is `{ id, label, href, icon, out, about, health }`. `id` is that of the section (`home`, `clients`, `studio`…) or
`tool:<name>`. `label` follows the installation (`menuLabels`). `out` is `true` only if it leaves the portal. `about` is the line Todo has
under it, or `""`. `health`, only where the installation gives it, is the address that says whether the module answers.

**How the list is made.** For each request, everything this person may open **now**: the levels of their role as
Administración has them at that moment, their own permissions, the tools they may use and what the installation has. Then
the order is applied: the active view of the person if the session offers views, or the ordered list `menu` of their role in
`roles.json`. An order never adds an entry. Without a role, the order is that of the installation's file. A guest, or an
account nobody has classified, does not get this page.

An installed role may specify `menu` as a list of distinct section IDs, configured application IDs, `clients` and `tool:<name>`. It includes
`home` and excludes future sections and the fixed foot. A bad name or unknown section stops startup. A valid tool
name is resolved when the person opens the page, because publishing and retiring tools do not require a rebuild.
Personal views refer to tools by stable ID. A reused tool name cannot revive a previous tool's place in a saved view.
The server checks the current section levels without the legacy fallback to the build. For a client application
it follows the scope of the module's `identity.v1` pass. With `OIKSYS_BFF_CLIENTES_PANEL=0` or `sombra`, there must be
a current Plane project. With `1`, it takes the effective read grant for all clients or at least one active client.
A personal decision prevails over a role grant, including when the role's section level is `none`. People without
a role can also receive personal grants. The foot and the full catalogue are independent of the order.

In Todo, each group has first what is in the menu of the person, in their order, then the rest, and last Administración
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
  "can": ["approve", "later", "clients"],
  "blocks": [{ "id": "ads", "label": "Anuncios", "href": "/anuncios/", "simulated": true }],
  "notes": ["connect_plane"],
  "catalogue": [{ "id": "pages", "items": [{ "id": "clients", "label": "Clientes", "href": "/next/clientes/", "icon": "clients", "about": "…" }] }]
}
```

| Field | What it is | In which page |
|---|---|---|
| `plane`, `workspace` | Where links to Plane may lead, or `null`. A link to anywhere else is not shown | All |
| `sources` | Which reads of Inicio exist for this person. The page asks for no other | Inicio |
| `can` | What this person may do that does not depend on a row: `approve` (the session's `format_approvals`), `later` (without it no row offers «Más tarde»), `done` (reading what they have finished), `todos` (creating a to-do), `clients` (the registry: create, rename, archive), `tools` (creating a tool), `problems` (telling one and following it in Ayuda, [`oiksys-problems.v1`](oiksys-problems-v1.md)) | All |
| `blocks` | The blocks of a client's page, in order: `todos`, `ads`, `crm`, `studio`, `plan`, `webs` or `tool:<name>`. `href` is `null` if there is nowhere to open it. `simulated`: its figures are invented and the page says so | Clientes |
| `notes` | Lines above the list of Inicio: `connect_plane` (the account has no link with Plane), `choose_role` (it can propose its role) | Inicio |
| `simulated` | **Only an example writes it**: the needs of `es-work.js` (`todos`, `later`, `figures`…) that its server invents. The page puts dots under those buttons and says so. A real installation leaves it out, so none has them, and what depends on one of those needs alone (asking for changes on a web, a last day for a person) is not there | All |
| `guides` | `true` where the build wrote the sheets of the applications and the guides: with Plane, the mail and the passwords. Ayuda is in every company, and does not say it. Without it the search box offers none of them | All |
| `partial` | Only when something of this page did not arrive in time: `tools`, `order`. Coming back to the tab does not compare it with a page that lacks something else. Todo says it of the tools, with «Reintentar» | All |
| `catalogue` | **The whole list, not the six of the menu**, in three groups: `pages`, `applications` and `tools`. Todo and the search box use it | All |

The id is `ok-data` and the type, `application/json`: the browser never runs it.

**The first days.** With `installation.newInterfaceUntil` (`YYYY-MM-DD`), and where the guide of the interface exists, the build
leaves that day and the address of the guide in `[data-ok-home]`. Until then Inicio has one line above the list, with the way to the
guide, and it does not come back in that browser for whoever has closed it.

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
  The 100 was chosen, and does not come out of a measure: it is more than anybody reads at once. The measure of 2026-12-26, with 5,000 rows
  sent, a processor slowed down four times and a busy machine, was not clear. From pressing a row to seeing it open,
  100 rows drawn took 94 ms in the quickest quarter of the tries and 257 in the middle one; 50, 76 and 188; 300, 164 and 719.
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
  client. **Without the name, Inicio writes that of the clients this person sees,** also before `context`, which an application of the
  [standalone server](oiksys-modulo-v1.md#package-for-the-standalone-server) needs: it only learns identifiers. Of any other, the row is there without a name. A `client` that is not
  `null` and has no `id` in text leaves the row in Inicio, and it is said in Clientes and in the console, `items[3].client.id is undefined`.
- **A row of a client who is not in the list of that person stays in Inicio,** with the name that the application gives, and
  Clientes says nothing of it. Who may see it is for the application, which already asks for the permissions.
- **Whoever opens its page without permission gets a page.** The menu has the application for anybody with one of its
  permissions, also without `leer`. An application that does not let them read sends whoever is opening its page to
  [«Sin acceso»](oiksys-shell-v1.md#sin-acceso), `/_shell/sin-acceso/<nombre>/`, with a 302. Any other request gets the 403 in JSON.
- **Whoever operates the installation puts it in front:** they run it and make the proxy ask
  [`verify`](oiksys-identity-v1.md) before each request, [in these steps](../one-file-per-module.md#what-the-installer-reads).
  The portal only announces it. The [standalone server](../install.md#install-a-reviewed-application) does it all with `add-app`.

The [clinic](../../deploy/clinic/README.md) exercises both reads. Menu order never grants access.

The link with Plane comes from the same session signal as `/auth/session`. If Plane is down, a linked account
keeps its sources. Each failed read reports an error. Project membership remains unknown during the outage.

### The frame around it

A document of the build has marks (`<!--ok:menu-->`, `foot`, `tabs`, `name`, `role`, `initials`, `catalogue`, `data`) and
`<body class="ok ok-work">`. On each request `src/server.mjs` gets what this person may open (`src/person-menu.mjs`) and
`writeFrame` (`src/frame-person.mjs`) fills the marks.

- **It is of one person.** The answer is always the whole document, `Cache-Control: private, no-store`, also to a
  conditional or a range request. A guest never gets it.
- **Nothing of it is asked again.** The menu, the name and Todo are on screen before any script. The scripts start what is
  pressed (`work-frame.js`), and a page that has not changed yet goes on calling `startFrame()` of `shell.js`, which on a
  written page draws neither the menu nor the person.
- **The end of the session** is the rule of [`oiksys-frame.v1`](oiksys-frame-v1.md#the-end-of-the-session), the same in a page
  of a module, and `session.js` is the only one that applies it. What was half written waits in the tab. After a 401 of a
  module with the session open, only the part that failed says so.
- **Signing out** empties what was half written in the tab, and a page the browser kept is asked again before it is seen.
  When it cannot be done, the button says so and can be pressed again.
- **Who is signed in in this browser** is in `localStorage`, in `ok:person`: each written page puts the identifier of its
  person there, signing out leaves it empty, and a session that ended by itself, `ended`. A page that sees another value
  there, because the browser tells it or because somebody comes back to it, empties itself at once, its title included,
  without waiting for the server. Where the browser keeps nothing, it shows nothing until `/auth/session` answers.
  A page inside another one, the preview of «Tu empresa», writes nothing there: who is signed in is still who looks.
- **Coming back to the tab** reads again what the page gives to `returned(tell)`, and the document: what was there stays and is
  put right. After more than a minute out of sight the frame loads the page again instead, and goes back to where it was
  scrolled; no page has anything to do for it. What was only chosen or marked, and not in the address, has to be chosen again.
- **What is half written** is not lost by that. With something written in a `<form>`, or something shown only once
  (`data-ok-once`, as a new password), everything else is hidden and only that stays (`data-ok-apart`), with «Dejarlo sin
  guardar». When it is saved or left, the page loads. A search box and a form with `data-ok-kept`, which keeps its own draft,
  do not count. A write that is on its way ends first. The page of a guest, which is one block, covers itself and reads the
  session and that block again.
- **An entry whose module does not answer** has `data-ok-health` with its address, and gets «No disponible» beside its name.
- **«Ver como» and Mi vista** change the written menu in its place: the entries of the role, or the page asked again to the
  server. The person, the session and the permissions stay the same.

## 2. The rows of Inicio

Each source is read apart and fails alone. A row can have a button only with these three things in its item:

| Field | Meaning | Without it |
|---|---|---|
| `id` | Its own identifier. With the source it tells this row from any other, today and tomorrow | Only «Abrir», if its link is valid |
| `revision` | The version, sent back as it came. Needed for what changes something for everybody | Not «Hecho» nor «Asignar» |
| `can` | What the server would accept **from this person, now**: a list of `done`, `assign`, `seen`, `classify`, `approve`, `changes` | None of them |

Common optional fields: `client` (`{ id, name }`, the one of the registry, or `null`), and `text` (what was written, as plain text).

| Source | Read | Exists | What is added to its answer |
|---|---|---|---|
| `tasks` | `GET /api/sections/plan` (`nexo-plan.v1`): [every item](#the-plan-and-what-is-not-whole), under the name of its section | Yes | `id`, `revision`, `can` (`done`, `assign`), `client`, `assignees: [{ id, display_name }]` |
| `pieces` | `GET /api/sections/studio` (`nexo-estudio.v1`), `to_review` | Yes | `can` (`approve`, `changes`), `blocked` (`author` or `annotations`, why it cannot be approved), `client`, `format`, `note`, `author`, `since`, `preview: { src, width, height }` |
| `signals` | `GET /api/sections/paid` (`nexo-paid.v1`) | Yes | Optional `client` in each piece ready to publish. Optional `since` in an offer or an advert and `assignees` in an offer: since when, and who takes care of it. A row of offers is `offers:<id>`; the adverts that go badly are one row, `ads:<sign>`, made by the page from their names: with one more it is another row. Each one opens Resultados on its client, and on all of them when it is of several; the pieces that can be published open Piezas on that step |
| `notifications` | `GET /api/sections/notifications` (`nexo-notificaciones.v1`) | Yes | `id`, `can` (`seen`), `client`, `text`. `unread`, `{ total, mentions }`, apart from each other: how many wait besides those that came. One of a kind the page does not know says that there is a change |
| `reception` | `GET /api/reception/v1/summary`; when its first page answers 403 or 404, `GET /api/sections/inbox` (`nexo-recepcion.v1`), which Plane authorizes. Its rows only open in Plane | With its application; the intake, yes. Both, also without the link with Plane | `href`, only `/reception/#<rcp_…>`: «Abrir» goes to the conversation. `forwarded`: who sent it on. `pending_total`: how many wait, with those that did not come. `text`, and `client` (`{ id, name }`): without it, the name of `client_name` counts only when one client alone is called so, and without `seen` in `can` it is a proposal: the row says «Propuesta» and asks to classify it. The older ones are asked for with `?cursor=` and its `next_cursor`. With `?client=<id>`, every conversation of that client, also the ones already seen |
| `agents` | `GET /api/agentes/v2/notices` | With its application, also without the link with Plane | Nothing |
| `clients` | `GET /api/inicio/avisos` | With its application | Nothing |
| `problems` | `GET /api/problems/v1/home` ([`oiksys-problems.v1`](oiksys-problems-v1.md#in-inicio)) | **New** | All of it. `told` waits in «Te toca»; `answered`, `solved` and `reopened` are news. Not in Clientes: they are of no client |
| `todos` | `GET /api/work/v1/todos` | **New** | Below |

### The plan, and what is not whole

- **Every item of the plan is a row.** Those of `hoy` are tasks. Those of `paid` and `recepcion` say «Ofertas» and «Recepción»: they
  open in Plane, and with an `id` they can wait. One that `signals` or `reception` also has, with the same link, is said once,
  there. Of two with the same `id` only the first one has buttons, and one without a title says «Revisa en Plane».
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
- **While something is missing nothing is said to be finished:** neither «No tienes nada pendiente» nor «No queda nada», and a
  link to a row that is not here does not say that it was solved, unless the server knows who did it.
- **«Aprobar» is not offered again after `author_cannot_approve`.** The piece goes to «Espera a otra persona», also when it is read again.
- `/next/#por-clasificar`, an address of the previous home, puts the focus on the first conversation without a client.

**`pieces` is for whoever has Piezas.** With `approve` in `can`, Inicio reads what waits for a review. For everybody it also
reads `?mine=1` and brings from `pending` the pieces of this person that cannot wait: late, for today, or sent back
(`changes`). They open in Piezas. One that is also in `tasks`, with the same `href`, is said once, as the task.

**What Piezas, and Inicio when a piece is approved there, add to it** (new, answered only by the example; without each field the page does not mention it):

- `version: { n, at, by }`: which version is the one read. `approval` still carries what the server compares.
- `news: [{ kind: "message" | "change", by | from, text, at, answered }]`: what there is to know before deciding. **Every message
  of the client about that piece that nobody has answered, whenever it arrived**, also before that version, and what has
  arrived after it (after the approval, in `ready_to_publish`): a message, or a `change` that somebody made in what was asked
  for. `answered` is only of a message: with anything but `true`, the page says «Sin contestar». A server that cannot know
  whether it was answered, because it was done by phone or in another mailbox, sends `null`.
- `changes: { text, by, at }` in `pending`: what was asked to change. `preview` in the three lists.
- `undo_until`, in each result of an approval and in `ready_to_publish` (with `execution_id` and `approved_by`): until when this
  person can take it back. A server that cannot know whether the piece has already gone out does not send it.

`preview.src` is an address **of the portal** (the CSP admits no other), that asks for the permission again.

### New reads

`GET /api/work/v1/todos` gives the to-dos of the person that are not done, and with `?client=<id>`, all those of that client.
With `?sent=1`, those this person has given to somebody else, also finished ones:

```json
{ "schema_version": "oiksys-work.v1", "items": [
  { "id": "…", "title": "Entregar la barra", "note": "", "due": "2026-12-25", "client": { "id": "cl_…", "name": "…" },
    "assignee": { "id": "…", "name": "…" }, "done": false, "revision": 1, "can": ["done", "assign"] } ] }
```

Inicio reads its own and the sent ones. One that is waiting for somebody else stays in the list of who gave it, under what
does not wait for them, with «Lo lleva …» and without a quick button. A server that does not know `sent` gives its own list again, and no row is repeated.
A finished one is not there: its news comes in **`notices`**, beside `items` in the answer without parameters:

```json
{ "notices": [ { "id": "…", "kind": "completed", "from": { "id": "…", "name": "…" }, "at": "2026-12-25T10:30:00Z",
  "item": { "id": "…", "title": "…", "done": true, "revision": 3, "can": ["done"] }, "seen": false, "can": ["seen"] } ] }
```

`kind` is `assigned` (somebody has given it to this person) or `completed` (it was finished by who had it). They are rows of
the second view of Inicio. `item` is the to-do as it is now: with `done` in its `can`, a `completed` one offers «Reabrir».

`GET /api/work/v1/later` gives what this person put off: `{ "items": [{ "source": "tasks", "id": "…", "until": "2026-12-28" }] }`.
The day is that of the installation's time zone. A row comes back alone on that day, and the server does not delete it.

`GET /api/work/v1/done` gives the tasks and to-dos this person has finished in the last two weeks, the latest first, for «Ver lo
hecho»: `{ "items": [{ "source": "todos", "id": "…", "title": "…", "client": { … }, "done_at": "…", "revision": 2, "can": ["done"] }] }`.
«Reabrir» is `done` with `{ revision, done: false }`. It is offered with `done` in `can` of the page. The examples and a real installation without Plane answer it.

`GET /api/work/v1/outcome?source=pieces&id=<id>` says what happened to something that no longer waits, for whoever opens a
link to it. The page asks when `can` has `outcome`. The examples answer it for everything, and a real installation without Plane, for its to-dos.

```json
{ "schema_version": "oiksys-work.v1", "outcome": { "source": "pieces", "id": "…", "title": "…", "client": { "id": "cl_…", "name": "…" },
  "action": "approve", "by": { "id": "…", "name": "…" }, "at": "2026-12-25T10:30:00Z" } }
```

`source` and `id` are those of the row. `action` is `approve` or `changes` for a piece, `done` for a task or a to-do, and
`classify` for a conversation. `by` or `at` is `null` when it is not known, and the page then says «Alguien» or leaves the
moment out. It asks for the same permission as the list the row was in. What still waits, does not exist or this person may
not see gives the same 404, and the page only says that it no longer waits. It is asked again each time somebody comes back
to the tab, like the lists.
Of two answers to the same question, only the one asked for last counts. The line that says
what was just done follows the same rule: without a yes, neither its title nor taking it back stays. Something given away,
deleted or finished in an application keeps «Deshacer» without its name, because nobody can tell whose it is now: the server
or the application decides.

`GET /api/work/v1/people` gives the team members who can receive work.

```json
{ "schema_version": "oiksys-work.v1", "people": [{ "id": "…", "name": "…", "client_ids": ["cl_…"] }] }
```

`client_ids` contains only the active clients that both people can see in `my-clients`. For a task or to-do
with a client, «Asignar» and «Nuevo pendiente» offer only people whose list includes that client. A missing
or malformed list qualifies for no client. Without a client, everyone in the response may receive it.
If the client changes and the person already chosen cannot see it, they stay chosen, the page says so and does not send it:
a to-do that ends with nobody is never saved without the person knowing. Once saved with nobody, the page says who will
see it: only who wrote it, or, with a client, whoever opens that client. While the list has not been read, only the
person themselves is offered.
The server checks the recipient again when the person saves.

## 3. What a button asks for

All are `POST`, with the session's `x-csrf-token`, JSON both ways and at most 15 seconds. **The page sends each one once.**
If no answer comes, it says that it does not know whether it was saved, and offers to read again.

| Button | Address | Body | Level today |
|---|---|---|---|
| «Hecho» | `/api/work/v1/<tasks or todos>/<id>/done` | `{ revision, done }`. `done: false` takes it back | New |
| «Asignar» | `/api/work/v1/<tasks or todos>/<id>/assign` | `{ revision, person_id }`. `null` leaves it with nobody. Whoever gave it may take it back with the new version | New |
| «Visto» | `/api/work/v1/<notifications or reception>/<id>/seen` | `{ seen }`. `seen: false` takes it back | New |
| «Visto», of the news of a to-do | `/api/work/v1/todo-notices/<id>/seen` | `{ seen }`. `seen: false` takes it back | Without Plane |
| «Visto», of a problem | `/api/problems/v1/<id>/seen` | `{ last }`, the message that was seen. It is not taken back | New |
| «Visto», of an agent | `/api/agentes/v2/notices/<id>/read` | `{}` | With its application |
| «Editar», only a to-do whose `can` has `edit` | `/api/work/v1/todos/<id>/edit` | `{ revision }` and **only what this person has changed** of `title`, `due`, `client_id` and `assignee_id`. The last three may be `null`, and what is not sent stays: sending them all would take the to-do from somebody who has lost access for a while. Whoever wrote it, has it or gave it last may do it. Only whoever wrote it gives a private one a client, or takes the client away: 403 for the others, and the page does not offer it | New |
| «Borrar», with `delete` in `can` | `/api/work/v1/todos/<id>/delete` | `{ revision }`. Nothing of it is kept: «Deshacer» creates another one like it, with its own `request_id`. Only whoever wrote it has it, or whoever sent it once the account of the first is closed | New |
| «Más tarde», «Traer ahora» | `/api/work/v1/<source>/<id>/later` | `{ until }`, a day after today, or `null` | New |
| «Clasificar» | `/api/work/v1/reception/<id>/classify` | `{ client_id }`. `null` takes it back, for whoever has just classified it | New |
| «Pedir cambios» | `/api/work/v1/pieces/<id>/changes` | `{ text, approval }`, `text` up to 2,000 characters | New |
| «Deshacer», after an approval | `/api/work/v1/pieces/<execution id>/undo` | `{}`. 200 when it waits for review again; 409 `taken` when the time has gone by, somebody has picked it up or it was approved by another person | New |
| «Aprobar» | `/api/sections/studio/format-approvals` | The one of today, with one item | Today |
| «Nuevo pendiente» | `/api/work/v1/todos` | `{ request_id, title, client_id, due, assignee_id }`, `title` from 1 to 200 characters and the rest `null` if empty | New |

It went well: `200` and `{ "schema_version": "oiksys-work.v1", "id", "revision" }`, with the new version. Creating gives `201` and
`{ "item": … }`, the same shape as in the list.

**`request_id` says that two sends are the same one.** It is a UUID the page makes, and it does not change while the same to-do is
tried again after a lost answer, also after a refresh. A server that has already saved it answers `200` with the item it created,
and never a second one. Without `request_id` each send is another to-do.

It did not. The permission is checked **again** on each request, whatever `can` said:

| Status | Body | What the page says |
|---|---|---|
| `401` | | The page asks `/auth/session` first. If the session has ended, the sign-in takes its place. If it is still open, the 401 is of that application alone: «No se ha guardado», and never that the session has ended |
| `403` | `{ "error": { "code": "forbidden" } }` | «Ya no tienes permiso para esto». What was written stays, to be copied |
| `403` | `{ "error": { "code": "recipient_unavailable" } }` | «Esa persona no puede recibir tareas de este cliente. Elige a otra.» |
| `404` | `not_found` | It is read again. If it is no longer in the list, «Esto ya no está pendiente». Also what the person may not know that exists |
| `409` | `{ "error": { "code": "changed", "by": "Luis Pardo" }, "item": { "title", "due", "revision", "people" } }` | «Luis Pardo lo ha cambiado antes», and the row as it is now. Without `by`, «Alguien» |
| `422` | `invalid_request` | It was not saved |
| `502`, `503` | `result_unknown` if it may have been saved; any other code if it was not | «No se sabe si se ha guardado», or «No se ha guardado» |

An approval is the exception, because its route is the one of today: `approval_unavailable` is also what the portal answers when
Plane has approved and its answer was lost. With it, or with a `5xx` without a code, the page says «No se sabe si se ha
guardado» and offers to read again. It is never sent twice by itself.

## 4. Clientes

| What | Read or write | Exists |
|---|---|---|
| The list | `GET /api/bff/v1/my-clients` | Yes |
| What waits for this person, beside each client | The same `sources` as Inicio, and what they put off | As each source |
| The version of a client, only with `clients` in `can` | `GET /api/admin/client-registry` | Yes |
| «Nuevo cliente», «Cambiar nombre», «Archivar» | `POST` and `PATCH` of `/api/admin/client-registry` | Yes |
| The figures and each block | The reads of today: Anuncios, CRM, `/api/sections/studio`, `/api/sections/planner`, `/api/webs` | Yes |
| The to-dos of a client | `GET /api/work/v1/todos?client=<id>` | New |
| The conversations of a client, only with Recepción installed, with their whole `text`, also once somebody has said whose they are | `GET /api/reception/v1/summary?client=<id>`. `answered` is `true` or `false`, and the page says it; `null` when the server cannot know, because it was done by phone or in another mailbox, and then nothing is said | New |

**The list says what Inicio says.** Each client carries the first thing Inicio has for this person about it, of any source, in
the order of Inicio, and how many more there are: what is theirs to do, what waits for another person, what has arrived and,
last, what they put off. A client with nothing says nothing. A source that fails, whole or in part, is said once above the list, with «Reintentar»; one that has more than what is here,
with a link to Inicio; and so is one that sent something that [cannot be a row](#installed-applications), or that does not say of which client it is: it may be of any of them.
Both pages read through `home-reads.js`, so a new source is in the two. Clientes asks for it two sources at a time, so that the
next page does not wait for them, and not while a client is open: then the list has only the names. What it said is still
there when the client is closed, while it is read again.
**Still to be built:** one read of the server, «what waits for this person, by client», in place of one for each source. It
gives for each client the first thing, its place and how many more, with the permissions and the order of Inicio.

**What the list leaves out is said above it:** that Anuncios did not answer, with «Reintentar»; that some client may be missing
because the account has no link with Plane, with «Conectar con Plane» for whoever can do it (`plane_connectable` in the session);
and which clients also have figures in another currency or counted in another way, which are on their page. The filter is there
with more than four clients, and with any number while the address has `buscar`. On the page of a client, a list of Piezas or of
Recepción with another page ends in «Y más en…», and one that could not be read says it in its place.

**Without access it says whom to ask, by name:** when the list itself or Anuncios answers 403, and when there is no client yet.
The names are the ones of [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md), without the person who is looking;
until they come, and without them, «quien administra». A role without the block of Anuncios is told nothing.

**What the adverts add up to is the first row**, with more than one client and nothing filtered: spend, leads and cost per lead of the
last 30 days, each with its change, and of how many clients, with how many did not answer. It is what the adverts count, and not what
enters the CRM. Each currency has its own total and two are never added; when one currency is counted in different ways there is no
total and the page says so.

**A client has one identifier**, that of the registry (`cl_` and 26 characters), in the list, in the rows of Inicio and in each block.
It can be read and copied in «Más acciones», «Copiar referencia»: it tells two clients of the same name apart.
After creating or renaming, the list gives the new name on its next read. The `409` of the registry gives the version and not who
changed it, so the page says «Alguien».

## 5. The other screens

They read what exists today, each part with its own permission: a part that is refused leaves the page, and one that fails says
so in its place. Their addresses are in [`oiksys-frame.v1`](oiksys-frame-v1.md#addresses). What is new is optional: without it,
what depends on it is not offered.

| Screen | Reads | New, and only the examples answer it |
|---|---|---|
| Piezas, `/next/estudio/` | `GET /api/sections/studio` for the steps, the people and the performance; `ready_to_publish` of `GET /api/sections/paid` for «Por publicar» | `version`, `news` and `undo_until`, [as in Inicio](#new-reads). Approving is [the same request](#3-what-a-button-asks-for), up to twenty at once |
| Plan, `/next/planificador/` | `GET /api/sections/planner?month=YYYY-MM` and its cursors, up to 20 pages | In each campaign, `due_date` (the day it is to be published, or `null`) and `assignees: [{ id, display_name }]`. Without them no date and nobody is made up |
| Resultados, `/next/resultados/` | `GET /api/sections/results` and `GET /api/sections/paid` | |
| Webs, `/next/webs/` | [`nexo-webs.v1`](nexo-webs-v1.md) | The decision `cambios`, `actor_name` in each decision, and `vista` in `data`: where the preview is served |
| Mi perfil, `/next/perfil/` | The session, the [views](oiksys-views-v1.md), the permissions and the keys of the person | The order of the menu where the installation has one application only. The keys of the examples live in memory |
| Ayuda, `/next/guias/` | The module of issues, only with it installed | [`oiksys-problems.v1`](oiksys-problems-v1.md): telling a problem in any company, and the answer |
| «Tu empresa», `/next/empresa/` | [`oiksys-company.v1`](oiksys-company-v1.md) | All of it |

- **A count is true.** A list that is not read to its end says «al menos N», and what cannot be counted has no figure.
- **An entry of the catalogue may have `reads`:** which of `studio` and `paid` this person may read, for the pages that join
  the two. It opens nothing: the server checks each read.
- **What this browser remembers** of Resultados is the last client and period, in `ok:results:<person>`, with no name and no figure.

## 6. What the example companies answer

`deploy/work-demo.mjs` has it written, in memory and with the dates counted from today: the rows of the examples, the actions
above with their errors, and `restart()`, that leaves everything as at the beginning. An example server only has to call it before its own routes.
In the workshop and the clinic, the to-dos and «Más tarde» are those of the portal, saved in the database of the example:
the adapter only answers what the portal does not have.

| | Agency | Workshop |
|---|---|---|
| `sources` | `tasks`, `todos` (empty until somebody notes something; the tasks are those of Plane), `pieces`, `reception`, `signals`, `problems`, `notifications`, `agents` | `problems`, `todos` |
| `can` | By role: `approve` for who approves, `clients` for who administers, `todos`, `later`, `done` and `problems` for all | `later`, `todos`, `done`, `outcome`, `problems`; `clients` for the manager |
| `blocks` | `ads` and `crm` (simulated), `studio`, `plan`, `webs`, each only for a role that may read it, `todos` and `reception` | `todos`, `tool:cortes` |
| `menu` | [The table of the plan](../interface-plan.md#what-each-role-sees) | Inicio, Clientes, Lista de cortes |

The clinic supplies the same demo adapter with its own staff, to-dos and messages in `deploy/clinic/day.mjs`.
Only management and reception see messages. Their `reception` block reads
`GET /api/reception/v1/summary?client=<cl_…>` for a visible directory entry, including already classified
messages. The unfiltered summary drops a message once classified. All four roles get to-dos and the installed application's
contributions within their individual scopes. The directory grants, clinical notes and visit grants are independent.

- **The clients are those of the registry of the example**, created when it starts, and `my-clients` gives each person theirs.
- **What comes from Plane is of the projects the person is in**: the pieces, the notifications and the expired offers. Seeing a client in Anuncios does not bring them.
- **Each role is a session of its own** on the server: `?rol=` changes who the server sees, before it writes the menu.
- **To see each failure:** `?guardar=403`, `409`, `503` or `perdido` (the answer never comes) makes the next writes of that browser fail so, until `?guardar=ok`.
  A simulated conflict on a current task or to-do moves its due date one day forward and returns that revised row.
  The attempted action is left unapplied. The client registry keeps its own version conflict format.
- **«Volver a empezar»:** `POST /demo/restart`, only in the examples, with the session CSRF header. It resets the shared
  work and all personal marks. It restores the original active clients and archives any additions through the registry,
  retaining registry history, IDs and version checks. It leaves access settings and browser switches alone.

## How it is checked

- For each role, for somebody without a role and for a person with one permission: every entry of `menu`, `foot` and `catalogue` opens, and what Administración closes is gone on the next page.
- The page of one person never has the name, the menu or a row of another, also on going back.
- Each action, twice at the same time with the same `revision`: one `200` and one `409`.
- Without `id`, `revision` or `can`, the row has no button (`tests/home-model.test.mjs`).
- In the workshop, no answer and no page has the word Plane.
