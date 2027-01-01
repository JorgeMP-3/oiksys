# What the application receives: `oiksys-work.v1`

> **State: in force.** It is what the frame, Inicio, Clientes and Aplicaciones read and write. Every address in it exists today.
> The actions that are still to come are in the [plan](../interface-plan.md#6-the-construction), and no page offers them.

The pages of the application (the frame, Inicio, Clientes and Aplicaciones) decide nothing about permissions. The server says who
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

The build leaves one document for each page, the same for everybody, with marks (`<!--ok:pages-->`). On each request the
server calls `writeFrame` (`src/frame-person.mjs`), which fills them:

```js
writeFrame(html, { person, menu, foot, search, data })
```

| Field | What it is |
|---|---|
| `person` | `{ name, role }`: the visible name, and the name of the role or `""` |
| `menu` | The entries of this person **in their order**, already filtered. The order applies within the catalogue, never to the navigation ([the bar](oiksys-frame-v1.md#the-bar-at-the-top)). The whole list is in `catalogue` |
| `foot` | `all` (Aplicaciones), `help` (Ayuda) and, only for who administers (`can_manage_roles`), `administration` |
| `search` | Whether the installation has the search box |
| `data` | What the scripts read, below |

An **entry** is `{ id, label, href, icon, out, about, health }`. `id` is that of the section (`home`, `clients`, `ads`…) or
`tool:<name>`. `label` follows the installation (`menuLabels`). `out` is `true` only if it leaves the portal. `about` is the line Aplicaciones has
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

In the catalogue, each group has first what is in the menu of the person, in their order, then the rest, and last Administración
and Mi perfil.

The optional reads (tools, active view, team links, the photo) have a time limit of 1 second between them. Without them the menu comes out with the rest,
and `data.partial` names what is missing. A page with something missing is not a sign that this person may now open less.

### `data`

```json
{
  "schema_version": "oiksys-page.v1",
  "person": { "id": "…", "name": "Olga Ejemplo", "photo": { "src": "/api/bff/v1/people/…/photo/….png", "width": 256, "height": 256 } },
  "plane": "https://plane.example.test",
  "workspace": "demo",
  "time_zone": "Europe/Madrid",
  "sources": ["tasks", "reception", "requests", "proposed", "context", "unconfirmed", "signals", "notifications", "agents"],
  "can": ["clients"],
  "blocks": [{ "id": "ads", "label": "Anuncios", "href": "/anuncios/" }],
  "notes": ["connect_plane"],
  "catalogue": [{ "id": "pages", "items": [{ "id": "clients", "label": "Clientes", "href": "/next/clientes/", "icon": "clients", "about": "…" }] }]
}
```

| Field | What it is | In which page |
|---|---|---|
| `plane`, `workspace` | Where links to Plane may lead, or `null`. A link to anywhere else is not shown | All |
| `person` | Who is looking. `photo`, only when they [have put one](oiksys-photos-v1.md): the frame has it already in the place of their initials | All |
| `role` | Display name of the role or an empty string, while the profile loads | Mi perfil |
| `time_zone` | The one of the company, `installation.timeZone` of its [site.json](../../deploy/example/README.md#sitejson). **Today is the day it is there**, and not where the browser is: by it a row of Inicio with a day goes in its group and says «hoy» or «mañana», also beside its client in the list of Clientes. A source that says its own day, as the plan of Plane does, keeps it. The hour at which something arrived is the one of the browser | Inicio, Clientes |
| `sources` | Which reads of Inicio exist for this person. The page asks for no other | Inicio |
| `can` | What this person may do that does not depend on a row: `clients` (the registry: create, rename, archive), `tools` (creating a tool), `pieces` (uploading one in Campañas, of a client or more: its page asks again for each one), `own_permissions` (changing the exceptions of their own: only an owner, [`oiksys-permisos-v1`](oiksys-permisos-v1.md)) | All |
| `blocks` | The blocks of a client's page: `context`, `ads`, `crm`, in this order, and one `app:<nombre>` for each [installed application](#installed-applications) that gives one. `href` is where it is opened whole. `endpoint`, only in those of an application, is where it is read. `context` has no `href`: it is there for everybody of the team, and [its own read](oiksys-context-v1.md) says for each client whether this person may see it. Without the permission the page has no such part, and whoever registers clients is told where it is given | Clientes, Ayuda |
| `notes` | Lines above the list of Inicio: `connect_plane` (the account has no link with Plane), `choose_role` (it can propose its role) | Inicio |
| `private_pages` | `true` for signed-in team members where private drafts are on. A hint to read the author's list, with no client choice or access decision | Aplicaciones |
| `guides` | `true` where the build wrote the sheets of the applications and the guides: with Plane, the mail and the passwords. Ayuda is in every company, and does not say it. Without it the search box offers none of them | All |
| `news` | `true` where the installation has published news. Without it the search box does not offer that view | All |
| `partial` | Only when something of this page did not arrive in time: `tools`, `order`, `links`, `photo`. Coming back to the tab does not compare it with a page that lacks something else. Aplicaciones says it of the tools and team links, with «Reintentar»; Ayuda, of the answer about them, when somebody looks for it | All |
| `catalogue` | **The whole list, not only their menu**, in three groups: `pages`, `applications` and `tools`. Aplicaciones and the search box use it | All |

The id is `ok-data` and the type, `application/json`: the browser never runs it.

### Who controls access

Each item in the `applications` group has a `kind`. Administración uses these labels. Aplicaciones only mentions a separate account where one is needed.

| Value | Label | Who controls personal access |
|---|---|---|
| `integrated` | Integrada | OikSys. This includes an application that uses a company key, such as the adverts panel. |
| `connected` | Conectada | Another program shares data with OikSys but controls its own personal accounts, as Plane does for Tareas. |
| `link` | Enlace | OikSys opens a separate program. Only that program grants or withdraws access. |

The administrator's [current custom links](oiksys-team-v1.md#following-a-departure--oiksysdeparturesv1) appear
in the team's full menu as `link:<id>`, with the public label and HTTPS destination and the host as description.
They have `out:true` and open beside the portal. A link gives no permission, menu position or module pass.
Management addresses, responsibility and departure history stay out of this catalogue. A failed list read leaves
the rest of the menu available and sets `partial` with `links`.

### Aplicaciones

`PAGES.all` stays at `/next/todo/`. The former full menu has no separate page. The bar and the account menu
keep Inicio, Clientes, Mi perfil, Ayuda, Contar un problema and, where allowed, Administración. The page keeps
all permitted applications and tools, the creation guide where available and the administrator's Herramientas link.
The search still finds the page by «Menú completo». The server writes the catalogue links even without scripts.

An author with `private_pages` also gets [their own pages](oiksys-private-pages-v1.md#finding-and-erasing-a-draft)
from a separate authenticated read. This section shows the request and title without starting page code.
The expiry date appears only in the final week. It offers **Abrirla** for a ready preview and **Borrar la mía** with confirmation for all copies.
Nothing is added to the shared catalogue or search.

Each application with `home` in the catalogue uses its own Inicio read below, except the adverts panel, which
keeps just its link. A failure or partial answer is local to that application and can be retried on its own.
Campañas opens the waiting pieces in the shared layer, Citas shows the company's day, and Tareas uses the same
personal rows and `aviso.*` connection notices as Inicio. The fragment `#sin-conectar` points to that section
without changing the real state of the account. If only the legacy Plane integration is present, the
page uses its existing personal plan or its session's connection state. Other installed applications show their
mark, name and description in catalogue order before the separate programs, even when they send no work.

Optional fields on catalogue entries come from the already authorised installation or tool:
- `responsible` is the [displayable name claimed in the file](oiksys-handed-in-v1.md#the-names-that-are-claimed)
  (`dueno.nombre`) of the installed application or active version of the tool. A missing or unsuitable name
  and the built-in OikSys publisher are omitted. No address, verified person, photo or authorship is inferred.
- `program` on a readable `plane-tasks` entry with Inicio gives the public HTTPS address of its configured
  Plane workspace, never a private route. It opens separately. The entry's own `href` still opens Tareas here.
- `teamProjects` is the projects address under that workspace, only for the all-client read grant
  (`plane-tasks.leer` is `"*"`). It is a link for Aplicaciones. The portal does not ask Plane about the team.

### Installed applications

An application of the [installation](oiksys-modulo-v1.md#installation-applications) with a page can give two optional reads,
each independent of the other, to whoever has its `leer` grant now: its rows in Inicio, also when its permissions are not by client, and
a block on the page of a client, only when they are. Without the grant, the page or the address there is nothing, and nothing is
said. Both are read with the session of the person, through the portal's origin. **The application checks each action and each client
again.** Nothing it sends is taken for HTML, nor for a link.

- **`interfaz.inicio`** becomes `home` on the entry of the application in the catalogue, and `app:<nombre>` in `sources`. [The agent of a person](oiksys-agent-home-v1.md) reads the same rows, if the card says so. A GET returns

  ```json
  { "schema_version": "oiksys-work.v1",
    "items": [{ "id": "…", "title": "17:30 · Clase de piano", "due": "2026-12-28", "client": { "id": "cl_…" }, "context": "", "text": "" }] }
  ```

  Each item needs an `id` and a `title`, in text and not empty, and no other item may have that `id`. The rest is optional. `due` is `YYYY-MM-DD` or `null`:
  the day says in which group it goes, by [the day of the company](#data), and without one it is «Sin fecha». The row opens the page of the application with `?item=<id>`. An answer with
  something else, such as a `due` that is not a day or a `client` without `id` and `name`, is not believed by halves: Inicio says that
  the application could not be read. A text that is too long is cut with «…»: 200 characters in
  `title` and in the name, 120 in `context` and 2,000 in `text`. It can also bring [its picture, who asks for it, what is asked, its
  hour and the version before](#what-an-item-can-show), and, beside `items`, [what was done lately](#what-was-done-lately).
- **An answer that is not whole says so, and of which clients.** The rows that come are good, and others of this person may be missing.
  `incomplete`, beside `items`, says it. The difference is whether asking again may bring them:

  | `incomplete` | When the application sends it | What is said |
  |---|---|---|
  | Missing, `false` or an empty list | The answer is whole | Nothing |
  | `true` | It could not read everything **now**, and «Reintentar» may solve it | Inicio, over the list, «Puede faltar algo de Tareas» and «Reintentar», also when the answer comes late. The page of each client, on its first line, «Falta por leer: Tareas», and not that nothing is pending. The list of Clientes, over the names |
  | A list of clients, `["cl_…"]` | Asking again would bring the same: this person is not in that project outside, or has something to do first | **Only the page of those clients:** the same line, with «Abrir», to the application, instead of «Reintentar». Inicio adds no line over its rows and the list of Clientes says nothing: a line that is there every day is not believed on the day that it is true. An account that is not connected with Plane is not said in red either: [its row](oiksys-plane-tasks-v1.md), as a link |

  With anything else the answer is not believed. A client of the list that this person does not see is passed over, and the list still counts as one that is not empty: Inicio does not look for whose it is. The name is the one of the
  menu, and the rows stay. What this person can do about it is said by the application, in a row of its own. If one client could not be read now and another one will not come, `true` wins.
  **With a list that is not empty Inicio never says that nothing is left:** neither «No tienes nada pendiente» nor «No queda nada». With no rows it says «No ves nada pendiente. De algún cliente no puedes ver lo que hay en Tareas».
- **The name of the client** may be missing. An application of the [standalone server](oiksys-modulo-v1.md#package-for-the-standalone-server)
  only learns identifiers. Inicio then writes it, also first in the line under the title, from the clients
  [this person sees](oiksys-bff-my-clients-v1.md). Of any other, or while that list cannot be read, the row is there without a name.
- **A row leaves Inicio when the application stops sending it,** and only then. Inicio keeps nothing of it, and asks again each time
  somebody comes back to the tab.
- **A row can be finished in Inicio** if the application offers it, item by item: [how](#finishing-a-row-of-an-application). The one that does not offer it does nothing.
- **Or answered,** when there is more than one thing to say, or something to write: [how](#answering-a-row-of-an-application).
- **`interfaz.cliente`** becomes `endpoint` on a block `app:<nombre>`. A GET with `?client=<cl_…>` returns
  `{ "schema_version": "oiksys-work.v1", "client_id": "cl_…", "items": [{ "label": "Próxima cita", "text": "28 dic · 17:30 · Clase de piano" }] }`.
  With another client than the one asked for it is an error. Without items, or with a 403 or a 404, there is no block. Its link opens the page of the
  application with the same `?client=`, and there the application shows what the block says of that client. Beside `items` it can
  bring [the pieces themselves](#the-pieces-of-a-client).
- **Personal messages** use `interfaz.cliente` on the [card](oiksys-client-card-v1.md) of a single client.
  `blocks: [{"id":"messages","sources":[{"id":"mail","name":"Buzón","kind":"mail","endpoint":"/api/buzon/v1/mensajes"}]}]`
  is absent without a source. The page reserves the space, then asks each source independently with its session and
  `?client=cl_…`. In up to 12 seconds it expects `{schema_version:"oiksys-work.v1", client_id, messages}` for this same client.
  A message is `{at, mine, people, about, text, opens}` with an ISO timestamp, direction, names from the card, subject,
  beginning and a link or null. [Mail](oiksys-mail-v1.md#the-last-messages-with-a-client) defines the limits.
  Buzón 1.9 adds `signature` (`passed`, `failed` or `unknown`) and the words `sender_check` on received mail.
  Both are null on sent mail. Show the verdict beside the sender, with a failure visible even in the collapsed
  preview. A missing verdict from an older Buzón means «sin comprobar». Channel rows have no mail check.
  A second possible source is [Slack](oiksys-outside-mcp-v1.md#the-channel-on-a-client-card),
  `{"id":"slack","name":"Slack","kind":"channel","endpoint":"/api/slack/v1/mensajes"}`. Its `about` is the channel.
  Merge by descending `at` and keep five across all sources. A retry asks only the sources that failed.
  A 403 or 404 withdraws that source. On failure, timeout or `incomplete:true`, name the unreadable source and offer a retry.
  Only a successful empty answer means there are no messages. Nothing enters search, client facts or history.
- **`interfaz.busqueda`** with `leer` becomes `search` on the entry of the application in the catalogue: `/api/<path>/v1/buscar`, where the search of
  the portal asks [what it finds](#what-an-application-finds). It does not need Inicio.
- **Whoever opens its page without permission gets a page.** The menu has the application for anybody with one of its permissions, also without
  `leer`. It sends whoever may not read to [«Sin acceso»](oiksys-shell-v1.md#sin-acceso), `/_shell/sin-acceso/<nombre>/`, with a 302. Any other
  request gets the 403 in JSON.
- **Having no client is not having no permission.** `clientes` of [the pass](oiksys-identity-v1.md) only has the active clients of the person, so it is
  also empty the first day of a company and when all of theirs have been archived. An application whose permissions are by client that receives it empty
  asks [everything this person may do](oiksys-permisos-v1.md#questions-from-a-service):

  | `permisos.<nombre>.leer` | What it means | What the application does |
  |---|---|---|
  | It is not there | No permission | «Sin acceso» and 403, as above. Nothing is said of the clients |
  | `"*"` | The company has no active client | Its page says so, and what this person can do about it. The rows of Inicio are none, with a 200 |
  | A list | None of the clients they were given is active | The same, and it does not say whether the company has others |

  If it cannot ask, it answers as when any other permission cannot be read: 503, and no page.

  The pass can be some seconds old, and then it lacks a client that has just been registered. Whoever writes about one at once is
  told that it does not exist, unless the application asks [which clients they have now](oiksys-permisos-v1.md#questions-from-a-service).

[Citas](../../deploy/appointments) does all of it, also finishing: «Ha llegado».

#### What an item can show

`title`, `context` and `text` are words. An item of Inicio can also bring the work itself, with these fields. **None is asked for,
and one that is not right is left out, with the row in its place:** an application of before may have sent something under one of
these names, that nobody read. A portal of before does not know them, so the application goes on saying the same in words.

```json
{ "id": "…", "title": "Cartel de Reyes", "due": "2026-12-31", "client": { "id": "cl_…" }, "context": "Por aprobar, versión 2", "text": "",
  "picture": { "src": "/api/campanas/v1/imagen?v=…", "small": "/api/campanas/v1/miniatura?v=…", "width": 1080, "height": 1350, "alt": "Cartel de Reyes, versión 2" },
  "person": { "id": "<uuid>" }, "asks": "espera tu visto bueno", "since": "2026-12-30T08:12:00.000Z", "time": "17:30",
  "before": { "picture": { "…": "…" }, "person": { "id": "<uuid>" }, "text": "El precio, a 18 €", "at": "2026-12-28T15:20:00.000Z" } }
```

| Field | What it is | Rule |
|---|---|---|
| `picture.src` | The address of the picture, for where it is decided | [Below](#the-address-of-a-picture) |
| `picture.small` | The same one, light, for a list | The same rule. Without it, `src` |
| `picture.width`, `picture.height` | The size of the whole one, in points: its place is kept, and nothing moves when it arrives. The small one has the same proportion | Whole numbers from 1 to 20,000, both |
| `picture.alt` | What it is, for whoever cannot see it | 1 to 200 characters. Without it there is no picture |
| `person` | `{ id }`: who asks for it, or who made it. The identifier of [the pass](oiksys-identity-v1.md#the-pass), and never a name | An OikSys identifier, in lower case. [The portal writes the name](oiksys-bff-people-v1.md), to somebody of the team |
| `asks` | What that person asks of whoever looks, as it is said **after their name**: «Nora **espera tu visto bueno**». Only when somebody waits for this person | 1 to 80 characters, on one line. Without a name, the page begins with it: «Espera tu visto bueno» |
| `since` | Since when it waits | An instant with its zone |
| `time` | Its hour on the day of `due`, where the company is | `HH:MM`, of 24 hours. A title that begins with it and « · », as «17:30 · Clase de piano», is for a portal of before: this one takes it off |
| `before` | The version before of a piece that comes back, so that whoever looks sees what the new one answers. Only the last one, and only when a change was asked for in it | [Below](#the-version-before) |

A `person` without `asks` is who made it or noted it, and nobody waits. With a `time`, and when it is not whoever looks, the row, its page and
«Hoy» say whose it is, «La apuntó Luis», and it never leads by itself: one person may note the appointments of all.

**With `asks` and `text` and nothing to answer** (neither `answers` nor `completion`), it comes back to whoever looks to be changed: the `text` is what that person asked for. Inicio
says it as their words, «Luis pide cambios: «El precio, a 18 €»», and puts it with what somebody waits for now, whatever its day is. What the application may not say of this person it does not
send: an item is only of a client that they read, and `asks` is only for who can do it now.

##### The address of a picture

The browser asks for it with the session of the person, as `<img>` does. So it can only be **an address of the application itself,
on this portal**: it begins with the folder of the address that the rows were read from (`interfaz.inicio` or `interfaz.cliente`),
as `/api/campanas/v1/`. After it come only names, separated by `/`, that begin with a letter or a number, and a query. Another site, another
application, a page, `data:`, or a way out of the folder, written in any form, is not an address of a picture, and the row is there without it.

**The application promises of that address:**

- **It checks the client of the picture on every request,** as with everything else. Whoever does not see that client gets a 404,
  also if they had the address from before.
- It only reads. A `GET` of an application changes nothing.
- It answers `image/jpeg`, `image/png` or `image/webp`, with `X-Content-Type-Options: nosniff`, and `Content-Security-Policy: default-src 'none'; sandbox` for
  whoever opens it alone.
- Another version is another address. What was approved is what was seen.

**The portal keeps no copy.** The gateway puts `Cache-Control: private, no-store` on the answer. The rows do not wait for the pictures: they
arrive after them. A row that leaves takes its picture with it.

##### The version before

| Field | What it is | Rule |
|---|---|---|
| `before.text` | What was asked for, in the words of whoever asked | 1 to 2,000 characters, with its lines. Without it there is no `before` |
| `before.person` | Who asked for it | As `person` |
| `before.at` | When | An instant with its zone |
| `before.picture` | What that version was like | As `picture`. Without it, the words stay |

If nothing was asked for in the last version that was decided, there is none: what was approved and came back again answers to nobody.

##### What was done lately

`recent`, beside `items`, is what was approved **since yesterday began, where the company is**, of the clients that this person reads:

```json
{ "schema_version": "oiksys-work.v1", "items": [],
  "recent": [{ "id": "…", "title": "Cuentos a media tarde", "client": { "id": "cl_…" }, "picture": { "…": "…" }, "person": { "id": "<uuid>" }, "state": "Aprobada", "at": "2026-12-30T08:30:00.000Z" }] }
```

- Each one has an `id`, a `title`, a `state` in 1 to 40 characters and `at`, the instant when it was done. `person` is who did it. `client` and `picture` are the ones of an item. It opens with `?item=<id>`.
- The last one goes first, and there are 20 at most. One that is not right is left out.
- **It is apart because nobody has to do anything with it.** It is not counted, it is in no group, and it does not keep Inicio from saying that nothing is
  left. A portal of before does not read it: the application never puts it in `items`.
- A piece that waits again, because another version has come, is in `items` and not here.

##### The latest pieces on Aplicaciones

When nothing waits for this person, Campañas can send `latest` beside `items`. It has the shape and picture
checks of `recent` above, but covers the three most recently approved pieces that this person may read, regardless
of date. Only pieces whose current version was approved qualify. No draft, answer text or action travels here.
It opens the piece in Campañas. Inicio still uses only `recent` for what was approved since yesterday.

##### What was withdrawn today

`withdrawn`, beside `items`, is what waited for this person and whoever uploaded it took back **today, where the company is**. Without it, the row
goes from their Inicio and nobody says a word:

```json
{ "schema_version": "oiksys-work.v1", "items": [],
  "withdrawn": [{ "id": "…", "title": "Cartel de rebajas", "client": { "id": "cl_…" }, "due": "2027-01-07", "since": "2026-12-31T07:40:00.000Z", "person": { "id": "<uuid>" }, "at": "2026-12-31T08:12:00.000Z" }] }
```

- `id`, `title` and `at`, the instant when it was withdrawn, are asked for. `person` is who withdrew it. `client`, `due` and `since` are the ones that it had as an item, and
  Inicio puts it in the place that they give.
- **Only for whoever was going to decide on it:** its last version waited for an answer, and this person reads that client and decides on what is of it **now**. Never for whoever withdrew
  it, nor when that version had an answer already.
- The last one goes first, and there are 20 at most. One that is not right is left out, and so is one that is in `items` too.
- **It is apart because nobody has to do anything with it.** It is not counted, it never leads by itself, there is nothing to answer or to open in the application, the search does not find it, and it does not keep
  Inicio from saying that nothing is left. There is no mail and no notice of it. A portal of before does not read it, and with an application of before nothing is said.
- **It is told once.** Inicio says «Nora lo retiró a las 9:12» under its name. When it has been open, or in sight for a second, that browser does not say it the next time that they come.
  Nobody reads it when that day has ended.

##### The pieces of a client

The block of `interfaz.cliente` can bring, beside `items`, the pieces of that client:

```json
{ "schema_version": "oiksys-work.v1", "client_id": "cl_…", "items": [{ "label": "Por aprobar", "text": "Cartel de Reyes" }],
  "work": [{ "id": "…", "title": "Cartel de Reyes", "state": "Por aprobar", "due": "2026-12-31", "picture": { "…": "…" }, "person": { "id": "<uuid>" }, "since": "2026-12-30T08:12:00.000Z" }],
  "more": 3 }
```

- Each one has an `id`, a `title` and a `state`: how it is, in 1 to 40 characters. `picture`, `since` and `time` are the ones above, `person` is
  who did what the `state` says (who approved it, who asked for changes, who uploaded what waits), `due` is a day, and `text` one line of up to 200 characters. It opens with `?item=<id>`, as a row.
- **`done: true`**: nothing waits in it, and its day is never late.
- `last`, `{ "person": { "id": "<uuid>" }, "did": "La movió", "at": "2026-12-30T16:20:00.000Z" }`: the last thing that somebody did with it. `did` is said **before their
  name**, in 1 to 40 characters, and the portal writes the name and when: «La movió Luis, ayer a las 17:20». Without the three, or when nobody may read that name, nothing is said.
  The page of the client says it of what has a `time`. One that is `done` and has a `last` and a day still to come was ended by that person: it is said once, crossed out where it was, with who ended it or, if the portal does not name them, with its `state`.
- They come in the order in which they are shown. `more` is how many there are besides.
- **`items` says the same in words,** for a portal of before, and never comes empty when there is `work`. A page that draws `work` does not draw `items` too.
- One that has no `id`, `title` or `state`, or that repeats an `id`, is left out, and the others stay. With none left, the block is `items`.
- What waits for this person in one of them is in its row of Inicio, with the same `id`.

[Campañas](../../deploy/campaigns) sends all of it. [Citas](../../deploy/appointments), the hour, who noted it and, from 1.9.0, who moved or cancelled it.

**What is drawn today:** Inicio draws all of it: the item that leads and the list with their picture, their hour or their day, the hours of today, and what was
done since yesterday, and in its place what was withdrawn today. The page of a client draws its lead, its pieces with who did what came last, and what comes next. **What has an hour is something that takes place then,** as an appointment, and waits for nobody: it is in the day, and it is not counted. Once its hour is past, where the
company is, it never leads and is not what comes next with that client: while the application goes on sending it, it is at the end of the list, under «Su hora ya ha pasado», where it
can still be finished. A term has only its day (`due`), without `time`.

##### What an application finds

The search of the portal asks each application with `interfaz.busqueda` for what somebody looks for, whether it waits for them or not:
an appointment of next month, a piece that was approved in autumn. A GET with [the words that count](oiksys-busqueda-v1.md#the-words), a plural without its ending, in any order:

`/api/campanas/v1/buscar?word=cartel&word=lumbre+cl_a…+cl_b…`

```json
{ "schema_version": "oiksys-work.v1", "more": true,
  "found": [{ "id": "…", "title": "Cartel de Reyes", "client": { "id": "cl_…" }, "state": "Por aprobar", "due": "2026-12-31", "picture": { "…": "…" } }] }
```

- **Each `word` is what to look for and, after it, separated by spaces, the clients that are called so.** An application does not know the names, so
  the page says them, from the clients that this person sees. A row is found when each word is in it or it is of one of the clients of that word.
  They come in small letters and without accents, and the application compares without them. 100 clients at most in one request: with more, the page says that
  it was read by halves.
- **The application checks the person and each client again,** and only a client that they read now counts, also among the ones of the address.
  Nothing says that there is something else.
- `id` and `title` are asked for, and `id` only once. The rest is optional: `client`, only with its `id`; `state`, 1 to 40 characters; `due`; `done`, as in
  [the pieces of a client](#the-pieces-of-a-client), and what [an item can show](#what-an-item-can-show). With one that is not right the answer is not believed, and
  the search says that it could not look there. It opens with `?item=<id>`.
- One that waits for this person comes as its row of Inicio, with `person`, `asks` and [its answers](#answering-a-row-of-an-application), so that it says the same in both places.
- They come in the order in which they are shown, 10 at most. The page puts first the ones that have every word as it was written, those in the title before, and draws 6. `more`: there are others.
- `incomplete: true`, only if a part of what the application looks through could not be read: what came is good, and the page says that it was read by halves. With nothing read, it is a failure.
- **It answers at once, or it is left out.** The page asks 200 ms after the last key, and gives five seconds. A slow one does not hold the others back. An application whose data is
  in another program does not ask that program for each search: it looks through what it already has, or does not declare this.
  Tareas reads Plane once and looks through that [for five minutes](oiksys-plane-tasks-v1.md#looking-for-one).
- **Whoever searches does not leave the others waiting.** An application is one process with half a processor: while it looks, it answers nobody. So it asks its database only for what is of the clients
  of that person, already folded, and no more rows than it shows; each word counts once; and it does one search at a time for each person, and rests as long as it took before the next one.
  In Citas, with 20,000 appointments, a search holds the others back for less than a tenth of a second, and for about half a second with 50 words chosen to be the worst.
- Without the permission, 403 or 404, and nothing is said. An application without `busqueda` is found by its rows of Inicio, as before.
- **What was found is of a while ago.** Whoever comes back to the tab with the list open has it asked for again. A piece that is pressed opens in large only once its application has given its small
  picture: with 403 or 404 it does not open and the list is asked for again, and without an answer its link leads to the application.

[Citas](../../deploy/appointments), [Campañas](../../deploy/campaigns) and [Tareas](../../deploy/plane-tasks) do it. [The agent of a person](oiksys-agent-search-v1.md) looks here too, if the card says so.

The link with Plane comes from the same session signal as `/auth/session`. If Plane is down, a linked account
keeps its sources. Each failed read reports an error. Project membership remains unknown during the outage.

### The frame around it

A document of the build has marks (`<!--ok:pages-->`, `foot`, `tabs`, `agent`, `name`, `role`, `initials`, `catalogue`, `data`) and
`<body class="ok ok-work">`. On each request `src/server.mjs` gets what this person may open (`src/person-menu.mjs`) and
`writeFrame` (`src/frame-person.mjs`) fills the marks.

- **It is of one person.** The answer is always the whole document, `Cache-Control: private, no-store`, also to a
  conditional or a range request. A guest never gets it.
- **Nothing of it is asked again.** The menu, the name and the links of Aplicaciones are on screen before any script. The scripts start what is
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
- **A problem that is half written** is in `sessionStorage`, in `ok:draft:<person>:`, until it is sent, they sign out or
  another person comes in, also after closing its form: asking for the form again, from anywhere, brings it back. When the page is
  loaded again with the form open, the form is there with it, whatever answers.
- **Telling a problem** has two ways, and the page takes the one the server gives it. With `problems` in `can`, the portal keeps it:
  [`oiksys-problems.v1`](oiksys-problems-v1.md). Without it, it goes to Incidencias, if it is installed, and the next three points are about that one.
- **Sending a problem to Incidencias** is `POST /api/issues/create`, of the module `issues`, with a `requestId` of its own. The module makes one
  problem of each: the same again answers which one it made, and with another text, or while it is not confirmed, `409`. The page
  keeps the id until it knows, with what has gone with it, and after a `409` asks for that. Then it says that the one before
  arrived, with its number. It says «No se ha enviado» only after a refusal; after a failure, or without an answer, that nobody
  knows. One more goes only when whoever writes presses «Enviar como otro».
- **What Ayuda has read of the problems** is there while `GET /api/issues/me` includes it. When it does not, it goes at once from
  the list, from what is open and from the notices, whatever the other reads answer; with a `403`, all of it. What only who
  administers sees goes when they stop administering.
- **The permissions of a person in the problems** are saved over the last revision that was read, with only what was changed in
  the page over what there is now. With a `409` the page reads them again, says so, and keeps what was changed.
  When they cannot be read again, it says that instead, with a way to try once more; the page of the person says too that the
  permissions could not be read. An answer is said beside what was pressed; if the person is looking at something else when it
  comes, it says whose it is, and what they have in front does not wait for it. If something else of the same person was pressed
  after it, it says that it is of the change before.
  A saving that is accepted over a revision leaves the next one. Of each person the page keeps the greatest revision it knows,
  from a reading or from a yes, whatever the order they come in and whichever fail.
- **Coming back to the tab** reads again what the page gives to `returned(tell)`, and the document. Until a minute out of
  sight, what was there stays and is put right. After more, `<body data-ok-covered>` hides all but the frame until `tell(true)`
  ends; what cannot be read then does not come back, and the page offers to try again. `tell` returns its promise. The page of
  a guest does the same.
  When the server would write the document otherwise now, the page is loaded again: at once, unless **something is being written
  in a question**. Then the question stays, with what is written and the keyboard where they were, and everything else gives way to
  the document of now with nothing read in it: no row, name or result of the search is left of what they may no longer see. The
  page is loaded when the question closes, and says what it was saying of what was done. The client it has just created is open
  if the list with it comes within five seconds; if not, what was open stays open. A page that is no longer for them does not wait.
- **An entry whose module does not answer** has `data-ok-health` with its address, and gets «No disponible» beside its name.
- **«Tu menú»,** in Mi perfil, changes the written menu in its place: the page is asked again to the server. The person, the
  session and the permissions stay the same.

**The first days.** With `installation.newInterfaceUntil` (`YYYY-MM-DD`), and where the guide of the interface exists, the build
leaves that day and the address of the guide in `[data-ok-home]`. Until then Inicio has one line above the list. It says the two
things people chose before that are kept and no longer drawn, the areas of the menu and the blocks of Inicio, and has the way to the
guide. It does not come back in that browser for whoever has closed it.

## 2. The rows of Inicio

Each source is read apart and fails alone. 403 and 404 mean that this person or this company does not have it, and nothing is said
about it. Any other failure is named above the list.

| Source | Read | Who has it | What a row can do |
|---|---|---|---|
| `tasks` | `GET /api/sections/plan` (`nexo-plan.v1`): [every item](#the-plan-and-what-is-not-whole), under the name of its section | Who has Inicio and a link with Plane | Open in Plane |
| `reception` | `GET /api/reception/v1/summary`, with an optional `client` (`{ id, name }`): without it, `client_name` is a proposal, the row says «Propuesta» and somebody still has to say yes in Recepción; the name counts only when one client alone is called so. `forwarded`: who sent it on. `pending_total`: how many wait, with those that did not come. When its first page answers 403 or 404, `GET /api/sections/inbox` (`nexo-recepcion.v1`), which Plane authorizes | Who has Inicio, in a company with Plane, also without the link | Open where it is: in Recepción, only at `/reception/#<rcp_…>` |
| `requests` | `GET /api/bff/v1/requests` ([`oiksys.requests.v1`](oiksys-requests-v1.md)): the ones that their agent prepared and they have not sent (`to_send`), the ones of theirs where they were asked back (`to_reply`) and the questions of `to_answer` with `your_turn`, in «Te toca», and the answers to one's own of the last seven days, in «Avisos» | Who has Inicio | Its panel is its own: send, correct or throw away what their agent prepared; read what was said and what is written, say something, «Visto», answer, approve. It has no other button in the list |
| `proposed` | `GET /api/bff/v1/proposed-texts` ([`oiksys.proposed-texts.v1`](oiksys-proposed-texts-v1.md)): of which clients the agents of this person propose something to be known, in «Te toca», one row for each client, with how many and never which ones | Who has Inicio | Open the page of the client where each one is decided. In the page of that client too |
| `context` | `GET /api/bff/v1/context-changes` ([`oiksys.context.v1`](oiksys-context-v1.md#telling-whoever-wrote-it)): what somebody else changed of what this person wrote in «Lo que sabemos», in «Avisos» | Who has Inicio | Its panel is its own, and only reads: what the text says now, who changed it and the last thing confirmed. Opening it is having seen it |
| `unconfirmed` | `GET /api/bff/v1/context-unconfirmed` ([`oiksys.context.v1`](oiksys-context-v1.md#what-nobody-has-confirmed)): the texts whose last version nobody has confirmed, in «Te toca» of whoever may confirm them, the oldest first. `total`: how many there are | Who has Inicio | Its panel is its own: read it with the last thing confirmed, «Confirmar» that version, or «Corregir», which opens its form in the page of the client |
| `signals` | `GET /api/sections/paid` (`nexo-paid.v1`): offers that ended with adverts running, adverts that go badly, and pieces ready to publish, each with an optional `client` | Who has Paid | Read the list in Inicio and open the client if there is just one. The former summary link redirects to Inicio |
| `notifications` | `GET /api/sections/notifications` (`nexo-notificaciones.v1`). `unread`, `{ total, mentions }`, apart from each other: how many wait besides those that came. One of a kind the page does not know says that there is a change | Who has Inicio and a link with Plane | Open in Plane |
| `agents` | `GET /api/agentes/v2/notices` | Who has Inicio, in a company with Plane, also without the link | «Visto», and open |
| `problems` | `GET /api/problems/v1/home` ([`oiksys-problems.v1`](oiksys-problems-v1.md#in-inicio)): what others tell, in «Te toca» of whoever administers, and the answers to one's own, in «Avisos» | Who has Inicio, in a company without Incidencias | Open it in Ayuda; an answer, «Visto» too |
| `handed` | `GET /api/bff/v1/handed-in` ([`oiksys-handed-in.v1`](oiksys-handed-in-v1.md#in-inicio)): in «Te toca», the tools that wait to be published, for whoever administers, and why one was returned, for whoever made it | Who has Inicio, in a company with a collector | Its panel is its own: open it, publish it or return it with a reason. Whoever made it only reads |
| `clients` | `GET /api/inicio/avisos` | Who has Inicio, with the events of the applications on | Open |
| `app:<nombre>` | The address an application gives in its manifest: [installed applications](#installed-applications) | Who has Inicio and the `leer` grant of that application now | Open |

The older conversations are asked for with `cursor` (or `cursor_items` in the intake) and the `next_cursor` of the answer.
These fields are used when they come, and nothing is said without them: `client` (`{ id, name }`, the one of the registry), `text`,
`format`, `note`, `author`, `since`. A link that is not of the person's Plane, or of the application, is not shown.

**Where nothing sends rows**, because the company has none of those applications, Inicio shows the clients of the person. While
they could not be read it says so, with «Reintentar», and not that there is nothing. Whoever may register clients and sees none is
offered to add the first one **only when the registry has no active client**. When it has some, Inicio says the same as Clientes
([below](#4-clientes)): how many there are, that this person sees none, and who gives the permission and where. While the registry
cannot be read, it says that their clients could not be read. Where something else sends rows, the list of Inicio comes first, and
this is said only with nothing in it.

**The order is one rule, in one place** (`inOrder`, `home-model.js`). First what somebody waits for from this person: what is past its day, today, tomorrow, and
what comes back to be changed, whatever its day, with what has no day. Then what is only theirs: late or urgent, today and what goes wrong, the rest by day, «Sin confirmar» and what has no day. Last of all, whatever day it has,
what an application asks to connect or to repair: an item whose `id` begins with `aviso.`, as «Conecta tu cuenta de Plane». It is nobody's work, and it leads only when there is nothing else. With the same turn, the
nearest day first, then what is marked as urgent, then what comes back with a change that was asked for (`before`), and then whoever has waited longest. A row of an
application is of the first kind when it names who asks or takes an answer: any other one is their own work. What has an hour is in neither: it waits for nobody. The first one leads the page, large, until another one is chosen. Nothing leads until the list is shown: every source has answered, or two seconds have gone. Once somebody has moved or pressed
anything, it does not change by itself: what comes late waits behind a line at the foot of the list, with how many there are. What is late says «Venció ayer», in words and not only in red.
**«Sin confirmar» shows five,** so that some old answers do not bury what has a day, nor are they lost under the tasks that have none. Its
number is of all of them. «Ver más» says how many are left and shows them; when more than 50 wait, the rest come as the first ones are
confirmed, and it is said there. With six, the six are shown.

**A client is its identifier.** Two with the same name are two, and each says the end of its reference («ref. 2081») in Inicio, in the list of Clientes and on its
page. What a source sends with only that name is of neither, and says that nobody knows of which. Inicio reads [their clients](oiksys-bff-my-clients-v1.md) for its
logos and for «Tus clientes», after the rows are in sight.

**«Aún no tiene piezas» requires an empty answer from Campañas for that client**, both under «Tus clientes» and on the first day. With no access, a failed read or only another application's answer, the line is absent. A known appointment or a visible piece still takes precedence.

**Somebody's first days are another Inicio** (`first-day.js`, `first-day-view.js`). For seven days since whoever was invited first came in ([who says it](oiksys-bff-my-arrival-v1.md)), and only while nothing
waits for them and they see a client, four clients lead by their last work, and beside them are who works there, what was last confirmed of those clients, and their photo and their agent if those are missing.
Before any client, the same message as in Clientes leads. Inicio says who invited them and who can give them clients. Beside it are «La oficina» when visible,
«Tu primer día», their profile and their agent when available. While this message is in sight Inicio checks their list every ten seconds and shows the first client as soon as it arrives.
As soon as something waits, it is the Inicio of always. What comes late, with the page in their hand, waits behind its line here too, and is never «nothing». What an application asks to connect (`aviso.…` in `id`) does not count as waiting: it stays beside them, without a day, and of `aviso.nombrar` it says who administers.
It has no rule of its own about who sees what: each sentence comes from a read that this person already had. An appointment that somebody noted for today comes first,
and otherwise the last thing that each person did, by the `person`, `state` and `since` of [the work of a client](#what-an-item-can-show), or what they wrote or confirmed. «Subió», «aprobó» and «pidió un cambio en» are said by
the `state`: «Aprobada…» and «Cambio…», and any other one that is not `done` is who uploaded it. Of a state that says none of them, nothing is said of a person. Whoever may have left is not named: only who can be
asked about those clients, or has a photo, is there. A browser that has been told that somebody is not new does not ask again (`localStorage`, `ok-settled:<person>`).

**A row is its picture, its face or its day, its name and one line**, and the whole row opens: the one that is open leads the page. On a phone it takes the place of the list.

**«Más tarde» leaves a row for another moment,** this afternoon, tomorrow at nine or on Monday, never after the day it is for. It goes to the end, apart, is not counted, and can be brought back. It is only of this person
in this browser (`localStorage`, `ok:later:<person>`), and nothing is said to the application. A row that changes meanwhile, another version or another day, comes back at once.

**On a computer, M opens «Luego» for the one that leads, Intro presses its large button, and the arrows, j and k walk the rows.** Whoever has just written may be going on with
their sentence after Intro, with another row already in front: until they press something that is no part of a sentence (a click, Tab, an arrow), or have typed nothing for 2 seconds,
no letter, space or Intro is for the page, and those keys are dimmed.

**A page left open is read again** two minutes after the last time, while it is in sight: what somebody else has done or undone does not stay.

**The installed icon** shows the count of «Te toca» when the browser supports badges. An initial read still in progress gives no count. Zero clears the badge, as do signing out, the end of the session and reaching the sign-in page.
Only a hidden standalone window with badge support checks in the background, at most every two minutes. It uses the same sources and count as Inicio, also behind another page of the frame. It opens no row, acknowledges nothing and leaves drafts alone. Opening a page adds no request for the badge. There is no push service.

### The plan, and what is not whole

- **Every item of the plan is a row.** Those of `hoy` are tasks. Those of `paid` and `recepcion` say «Ofertas» and «Recepción», and
  open in Plane. One that `signals` or `reception` also has, with the same link, is said once, there. One without a title says
  «Revisa en Plane».
- **What cannot wait says so, and what is not only theirs.** With `urgent: true`, «Urgente» before the client, but not
  beside «Con retraso», which already says why. With `scope: "shared"`, «Del equipo» behind the client; any other `scope` says nothing,
  because the list is of this person. Both go with the row also when `signals` or `reception` says it.
- **A date may have its hour.** `date` is a day or an instant. The instant is read in `timezone`, and what is late is counted
  from `day`: the zone and the day of the plan, not of the browser. In `recepcion` it is when it arrived, and nothing is late.
- **A list comes alone or as `{ items }`,** in `signals`. One with `state: "unavailable"`, or that is not there,
  could not be read.
- **A source that was asleep is asked once more, four seconds later, before anything is said.** Only after a 502, a 503, a 504 or no answer in time: a 401, a 403, a 404 or a 409
  says something, and is not asked again, nor is an answer that comes and is not of this contract. Once for each reading. Meanwhile it is being read: the page says neither that it failed nor that nothing is left, and the rest of the list does not wait for it.
  What it brings then comes like that of any slow source. When the page has to be sure of all that is in front, as after a while out of sight, the rows that were there go until it answers. After
  a no to what this person has just done it is read only once: until it is known whether they may still see that row, it is not on screen. What somebody sends is never sent again by this.
- **What could not be read has its name above the list, with «Reintentar»:** a whole source, a list of `signals` or an area of the
  plan in `unavailable`. In `partial`, «Solo se ha podido leer una parte de…»; of an [application](#installed-applications) that says
  it of itself, «Puede faltar algo de…». An answer in `state: "partial"` that does not say of
  what is of the tasks. What Plane has off or this person may not see (`reason`: `flag_disabled`, `forbidden` or `not_found`) says
  nothing, as a 403 or a 404 of the whole source, and neither does `jev`, which Plane retired.
- **What has more than this page says so.** With `more` in the plan or `next_cursor` in the offers, a line above the
  list says so. With `next_cursor` in the adverts or in what is ready, the row says «Al menos N». When the older
  conversations do not come, the ones that were there stay, with «Reintentar».
- **While something is missing nothing is said to be finished:** neither «No tienes nada pendiente» nor «No queda nada», and a
  link to a row that is not here does not say that it was solved. **An account without its link with Plane** (`connect_plane` in
  `notes`) is one of those cases: nothing asks Plane and nothing fails, and its things are missing all the same. Inicio says it
  in its line, with an empty list also in «Avisos».
- **A source that answers late moves nothing.** The rows it brings wait behind a line, «Hay 3 pendientes más», with «Ver». When some
  of them are late or urgent the line says how many, in red the late ones: «Hay 3 pendientes más, 1 con retraso y 1 urgente». While nobody has touched the page, on a
  computer it goes to its place by itself. On a phone it always waits: a finger gives no notice before it presses.
- **A reading that comes late covers nothing newer.** Of two readings of one source, what stays is what the one that began last
  brought, also when the other one arrives after it: what somebody has just said yes to is not offered again. One that got no answer brings nothing.
- `/next/#por-clasificar`, an address of the previous home, puts the focus on the first conversation without a client.

## 3. What a button asks for

All are `POST`, with the session's `x-csrf-token`, JSON both ways and at most 15 seconds. **The page sends each one once.**
If no answer comes, it says that it does not know whether it was saved, and offers to read again.

| Button | Address | Body |
|---|---|---|
| «Visto», of an agent | `/api/agentes/v2/notices/<id>/read` | `{}`. It cannot be taken back |
| The one of an application, with the name that it gives | The address of its `interfaz.inicio` | `{ id, revision, done: true }`. [Finishing a row of an application](#finishing-a-row-of-an-application) |
| One of the answers of an application, with its name | The same | `{ id, revision, answer, key, words }`. [Answering a row of an application](#answering-a-row-of-an-application) |

The permission is checked **again** on each request, whatever the page had:

| Status | What the page says |
|---|---|
| `401` | The page asks `/auth/session` first. If the session has ended, the sign-in takes its place. If it is still open, the 401 is of that application alone: «No se ha guardado», and never that the session has ended |
| `403` | «Ya no tienes permiso para esto». It is read again; if that fails too, the row is not kept on screen |
| `404` | It is read again. If it is no longer in the list, «Esto ya no está pendiente» |
| `409` | «Alguien lo ha cambiado antes», and the row as it is now |
| `5xx` | With `result_unknown`, or without a code, «No se sabe si se ha guardado»: nobody signed that failure, a proxy for one, and what was sent may have been saved. With any other code, «No se ha guardado» |

It is never sent twice by itself.

### Finishing a row of an application

An application offers it on each item that **this person may finish now**, and only on those:

```json
{ "id": "…", "title": "Revisar el presupuesto", "client": { "id": "cl_…" },
  "revision": "2026-12-28T17:00:00Z", "completion": { "label": "Terminar", "past": "Terminada", "about": "Queda terminada en Plane para todo el equipo, con tu nombre." } }
```

| Field | Rule |
|---|---|
| `completion.label` | What the button says, 1 to 40 characters |
| `completion.past` | What is said once it is done, 1 to 60 characters |
| `completion.about` | Optional: what finishing does, and for whom, 1 to 160 characters. Only the application knows it. It is said by the button |
| `revision` | How the application knows that the row is still the one this person saw: a text of 1 to 200 characters or a whole number. Inicio does not look inside, and gives it back as it came. `0` is one |

`revision` alone offers nothing. A `completion` without a `revision`, or of another shape, and the answer is not believed, as with any other field.

**What is asked.** Inicio sends a `POST` to the address of `interfaz.inicio`, the one that it reads, with `{ "id", "revision", "done": true }`. The manifest does not
change, so an installed application can start to offer it with an [`update-app`](../install.md#update-an-application). Done, the answer is a `200` with `"done": true`; what else it brings is not looked at.

**A finger that slips can be taken back.** The row never has this button, neither on a phone nor on a wide screen: it is in what leads, once open. Pressed, the row leaves the list and
«Deshacer» is there for six seconds; only then is it sent. The next decision, closing the page or signing out send it at once, [as in a piece in large](oiksys-frame-v1.md#a-piece-in-large).
**What is sent is the `id` and the `revision` that the row had when it was pressed.** The list reads itself again meanwhile, and what changed underneath is not finished unseen. **Nobody is told that
it is done before the application says so,** and when it says no the row comes back with the reason.

**Who checks what.** What the page shows gives no permission:

| Who | What |
|---|---|
| The page | Nothing about permissions. One request for each row at a time, so two presses are one |
| The portal | The session, `Origin`, `x-csrf-token` and that this person has the application. It gives the application [the pass](oiksys-identity-v1.md#the-pass) |
| The application | **Everything, again:** the pass; that the row exists and is of this person, or `404`; that it is still to be done and has that `revision`, or `409`; and that this person may finish on that client, or `403`. That is the last question, asked at that moment. **The `revision` is compared again in the same write,** or two people at once would both be told yes. An application that writes outside may not be able to: then its own contract says what can happen in between |

**What the page says** is what the tables above say for each status, with this:

| Answer | What the page says |
|---|---|
| `200` with `"done": true` | The row leaves, and `past` is said with its title |
| Any other `2xx` | The same as `result_unknown`: it is not an answer of the application |
| `404`, `409` | It is read again. The row is still there, or it could not be read: «Alguien lo ha cambiado antes», and the row as it is known. It is not there, or the second reading gets a `403` or a `404`: «Ya no está en tu lista». Never that it is no longer pending: it may have been handed over, moved to another day, or be of a client that they no longer see |
| `403` | «Ya no tienes permiso para esto», without the button. If the row has gone when it is read again, «Ya no está en tu lista» |
| `409` `only_inside` | «Desde Inicio no se puede. Ábrelo y termínalo allí». The button leaves that row until the page is opened again. It is for a row that the application cannot finish by itself |
| `result_unknown`, a failure without a code, or no answer | «No se sabe si se ha guardado», with «Comprobar», which reads again. If the row has gone, «Ya no está en tu lista». If it is still there, «Todavía no consta que se haya guardado», with «Comprobar» again, and the button can be pressed: a slow outside may save it later, so nobody says no |
| Any other `4xx` | «No se ha guardado» |

A row of an application that goes by itself while somebody has it open is said in the same way, «Ya no está en tu lista» with its title. Nothing is sent then.

**What the application promises** when it offers it:

- It answers within its `timeout_s`. After that the gateway answers for it, without a code, and the page says that nobody knows.
- When it does not know whether it was saved, it says so: `502` `result_unknown`. **Any other code promises that nothing was saved.**
- It never sends the same change twice by itself, here or outside.
- **What is done does not come back.** Once it answers, no `GET` of anybody is answered with what began to be read before **the result was known**: neither from memory nor by a reading that was on its way. After `result_unknown` the result is never known, so for 30 seconds more it keeps nothing of it in memory.

The page does its part: it does not use a reading of that application that began before the answer.

*Proved:* (T) each row of the tables, with an invented application; the list read again while it could be taken back; a reading that ends after the answer; two people at once, one write; two presses; the answer that never comes. In a real browser, on a phone and on a wide screen: finishing one, taking it back, and somebody without the
permission, who has no button and gets a `403` asking directly.

### Answering a row of an application

Some things are not finished: they are answered. «Aprobar» and «Pedir un cambio» are two answers to the same poster, and the second one has to say
which change. An application offers them on each item that **this person may answer now**, and only on those:

```json
{ "id": "…", "title": "Cartel de Reyes", "client": { "id": "cl_…" }, "picture": { "…": "…" }, "revision": 2,
  "answers": [{ "id": "approve", "label": "Aprobar", "past": "Aprobada", "about": "La versión 2 queda como la buena." },
    { "id": "changes", "label": "Pedir un cambio", "past": "Cambio pedido", "words": { "label": "Qué hay que cambiar", "most": 2000 } }] }
```

| Field | Rule |
|---|---|
| `answers` | 1 to 3. The first one is the one that the page draws as the main one |
| `id` | Its name for the application: 1 to 40 letters without accent, numbers, `-` and `_`. No other one of the item has it |
| `label`, `past`, `about` | As in `completion`: what the button says, what is said once it is done and, optional, what it does and for whom. 40, 60 and 160 characters |
| `words` | Only when that answer needs something written, and then it cannot be sent without it. `label`, what is asked for, in 1 to 60 characters. `most`, how much fits, from 1 to 2,000 |
| `revision` | The one of [finishing](#finishing-a-row-of-an-application). Here it says which version the answer is about |

With one that is not right, or without `revision`, **none is offered** and the row stays: it opens in the application. It is not as with `completion`, because an
application of before may have sent something with this name. With `answers`, the page does not offer `completion` too: that one is then for a portal of before.

**What is sent** is a `POST` to the address of `interfaz.inicio`, with `{ "id", "revision", "answer": "changes", "key": "<uuid>", "words": "El precio, a 18 €" }`. Done, the
answer is a `200` with `"done": true`.

- **Nobody answers about what they have not seen.** If the item has a `picture`, its answers wait until that one, whole, has loaded in front of the person. `revision` is the one that came
  with it. If the list is read again meanwhile and it is another one, it has to be seen too. A `picture` that is not right takes the answers with it: nobody could see what they are about.
- **`key` is the press.** The same answer, about the same revision and with the same words, has the same `key`, also when it is sent again because nobody knows
  whether it arrived. The application keeps it with what it writes, and answers the second one as the first: the same press twice is one decision.
- **What is recorded is what would be recorded in the application,** by the same write: with the same author, the same version and the same words.

**The application checks everything again,** as when a row is finished: the pass, the client, `revision` in the same write, and the permission as the last question, asked at that
moment. It also checks its own rules, that the page does not know: in Campañas, whoever uploaded a version does not decide on it.

The page says the same as when a row is finished, and tells apart three ways of being late:

| Answer | What the page says |
|---|---|
| `409` `newer_version` | «Ha llegado una versión nueva y no se ha enviado nada. Mírala antes de decidir.», and the row with the new one |
| `409` `already_answered` | «Ya estaba decidido antes de tu respuesta». It does not say who: it may have been this person, in another window |
| `409` `withdrawn` | «Quien subió la pieza la ha retirado», and the row leaves the list |
| Any other `409` | «Alguien lo ha cambiado antes», or «Ya no está en tu lista» |

[Campañas](../../deploy/campaigns) offers it. The buttons are in [the piece in large](oiksys-frame-v1.md#a-piece-in-large), beside its picture. An answer waits six seconds there too, and can be taken back with its words.

**What was withdrawn is nowhere.** An application may let whoever uploaded something by mistake withdraw it. From that moment none of its answers has it: neither the rows of Inicio, nor
[the record of a client](#4-clientes), nor what it finds for the search, nor the [work email](oiksys-work-notices-v1.md). It says so only to whoever was going to decide on it and may
still see that client: with that `409` if they were already deciding, and otherwise with [one line, that day](#what-was-withdrawn-today). In Campañas, only the person who uploaded the piece and all its versions withdraws it, and only while none has been approved. The withdrawal and
an approval are each one write: the first one stays, and the second reads what has happened. Its pictures are deleted in that same write. What is kept, as long as a piece,
is which one it was, the names of its files, what was said of it, who withdrew it and when. Besides that line, no page shows it: root reads it on the server
([the guide](../install.md#campañas-what-somebody-has-to-approve)).

*Proved:* (T) the two answers with the real Campañas and the state of Inicio; a newer version, one already decided, one withdrawn, the same press twice, whoever uploaded it and whoever loses the permission or the client meanwhile; an answer
that is not right; the picture that has not loaded, or is another one.

## 4. Clientes

| What | Read or write |
|---|---|
| The list | `GET /api/bff/v1/my-clients` |
| The people to call | One parallel `GET /api/bff/v1/my-contacts`, [as on their cards](oiksys-client-card-v1.md) |
| The office | The client named exactly `La oficina`, outside the count. Its readable context gives the latest text, more titles and matches in search |
| Archived clients and the last archive of each one | `GET /api/bff/v1/archived-clients`, administrators only |
| What waits for this person, beside each client | The same `sources` as Inicio |
| Whether the open client has a link to Tareas, when the application is in the catalogue | [`GET /api/bff/v1/my-permissions`](oiksys-bff-my-permissions-v1.md), `plane-tasks.leer` for this client. The application still checks every request. |
| The next visit after today, only when this person has Citas in both Inicio and Clientes | One `GET /api/citas/v1/lista?dias=31` of the calendar. Show the earliest future visit per client in these 31 days, unchanged permissions. |
| The version of a client, and how many there are when the list comes empty, only with `clients` in `can` | `GET /api/admin/client-registry` |
| «Nuevo cliente», «Cambiar nombre», «Archivar» | `POST` and `PATCH` of `/api/admin/client-registry` |
| The figures and each block | Anuncios, CRM, and the `endpoint` of each installed application, also of a client that is only in the registry. |

**Invented figures say so.** Anuncios marks each group of its figures with `data_origin`, and the answer of the CRM may carry the
same field. With `synthetic`, the list and the block say «Datos de ejemplo». Without the field nothing is said.

**The list says what Inicio says.** It groups the same rows by client. Those with something to do or a visit today come
first, then ongoing work and future visits by date (undated work last by name), then the rest by name. A visit today precedes the other rows in the preview.
The selected client shows its first rows, contacts and pictures, with a link to the whole page. Only the selection asks
Campañas for further pictures. A source that fails, whole or in part, is said once with «Reintentar». One that has more
than what is here has a link to Inicio.
While one has not answered, a line at the foot says that something may be missing beside a name; it moves none of them.
Both pages read through `home-reads.js`, so a new source is in the two. Clientes asks for it two sources at a time, so that the
next page does not wait for them, also with a client open. The figures of the list are not
asked for then. What it said is still there when the client is closed, while it is read again. After
more than a minute away it is not: it starts empty.

**The page of a client has it all at once:** who they are, what waits, the work, what is left to do and what is known.

| Part | What is in it |
|---|---|
| Who else sees it | [The other current readers](oiksys-context-v1.md#on-a-client-page), between contacts and visits. The most recent activity already visible here comes first, then names in alphabetical order. A face or the compact line opens the full list and the last known action of each. If the read fails the group is absent |
| Who they are | The logo or the initial, the name, the line and the contacts, with their telephone and their mail, of the [card](oiksys-client-card-v1.md); and the next three visits, or the last one. What can be done with the client is in its menu, `···` |
| What waits | The first row that Inicio has for this person about it with a picture, or the first of all, in words. «Verlo en grande» opens the piece over the page, with the answers that its application takes ([`oiksys-frame-v1`](oiksys-frame-v1.md)). The other ones that wait are first in the work or, without a picture, in a line |
| El trabajo | The pieces of [`work`](#the-pieces-of-a-client), 24 and «Ver más», in what is going on and what is finished |
| Lo que te falta por hacer | The rows of the tasks (`tasks`, `app:plane-tasks`): **only the ones of whoever looks**. OikSys has nobody else's: «Las de todos, en Plane» leads to them. Without any, only that link |
| What applications say only in words, `ads` and `crm` | Under it, with the choice of the period |
| Lo que sabemos | The [context](oiksys-context-v1.md), when the server gives it, with who said each thing and which day. Something new is written at its foot |

- **Nobody is said to be in charge of a client:** OikSys does not know it.
- **A question whose prepared answer comes from a note** ([`draft.source`](oiksys-requests-v1.md#the-source-of-a-draft)) is under that note, for whoever
  may answer it. «Enviárselo a Luis» answers with the note as it is, `still_right`, and only while the version in front is the one of the source. If
  the prepared words are other ones they are shown, and approving them is in Inicio.
- **What is sent waits six seconds, with «Deshacer»:** that answer, and taking a contact away. Whoever leaves the page or signs out sends it, [as in a piece in large](oiksys-frame-v1.md#a-piece-in-large).
- `?cliente=<cl_…>&contacto=<uuid>` opens the page with that person in sight, marked for a moment.

**What is missing is said once,** whichever part it is of: «Leyendo el resto…» at the foot of the window while something has not
answered, and over the work «Falta por leer: tus tareas y CRM», with one «Reintentar» for all of it,
when something could not be read, whole or in part, and each block says it in its place. **The page never says that nothing
is left to do.** Without the link with Plane it says that what is there is missing, with «Conectar con Plane», or whom to ask, instead of «Reintentar».
**What the list leaves out is said with it:** that Anuncios did not answer, with «Reintentar»; that, because the account
has no link with Plane, what waits there is not beside the names and some client may be missing, with «Conectar con Plane» for whoever can do it (`plane_connectable` in the session);
and which clients also have figures in another currency or counted in another way, which are on their page. The filter is always there, by name, line, contact or telephone. It keeps what is typed in `#q=`, and still reads `?buscar=`.

**Without access it says whom to ask, by name:** when the list itself or Anuncios answers 403, when they see no client, and, in the page of one, when what is known and every
application answer 403 or 404: «De este cliente solo puedes ver quién es». A client with nothing yet is another thing, and says that.
The links in the first steps and in the work require the application for **that client**. Only an empty Campañas answer offers to upload the first piece.
Tareas gives rows without a block of its own. Whoever has Tareas for that client alone still finds «Abrir Tareas» there, even when the list is empty.
The person's own tasks remain visible. A failed read or a missing connection keeps its notice and never means they only have the card.
The names are the ones of [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md), without the person who is looking;
until they come, and without them, «quien administra», or «un propietario» for whoever administers too. A role without the block of Anuncios is told nothing.

**What the adverts add up to is the first row of «Cifras de Anuncios»**, with more than one client and nothing filtered: spend, leads and cost per lead of the
last 30 days, each with its change, and of how many clients, with how many did not answer. It is what the adverts count, and not what
enters the CRM. Each currency has its own total and two are never added; when one currency is counted in different ways there is no
total and the page says so.

**Nothing moves under a finger.** A row grows when what waits for its client arrives. What arrives while something is pressed is drawn
once it is released, or a second after the last press began: a press that begins on a client selects it, or opens it on a phone. Intro, a double click or «Abrir su página» opens the selection on a computer.

**Still to be built:** one read of the server, «what waits for this person, by client», in place of one for each source. It
gives for each client the first thing, its place and how many more, with the permissions and the order of Inicio.

**A client has one identifier**, that of the registry (`cl_` and 26 characters), in the list, in the rows of Inicio and in each block.
It can be read and copied in «Más acciones», «Copiar referencia»: it tells two clients of the same name apart.
After creating, the list gives the new name on its next read; after renaming, the page has at once the one the registry answers.
The `409` of the registry gives the version and not who changed it, so the page says «Alguien». Registering a client gives nobody
permission to see it: whoever creates one they may not see is told so until a list has it.

**A change whose answer was lost is not somebody else's.** While the page is open it remembers what this person sent about each client
and got no answer to. When a `409` comes, or a form is opened, the page reads the registry: if the name or the state it has now is one
of those, it was their own change and it takes it as saved, or puts the new one over it. Otherwise it was another person, and it says so.

**The directory holds each write for six seconds with «Deshacer».** This includes creating, archiving, restoring and asking
for clients. The name and line of a new client and the message asking for access are drafts of this person in this tab.
With no clients and no registry access, a person can ask the administrators through the existing problems channel,
or copy the message when it is off. Sending uses the same request identifier on retry. During their first days Inicio and Clientes
share that identifier and the [receipt](oiksys-problems-v1.md#sent-twice-without-network-or-too-big), including across tabs. Both pages then say they asked and name the administrators.

**An empty list is not a company without clients.** `my-clients` says which clients this person sees; whether there is any that they do
not, only the registry, and only to whoever registers them. It is asked apart, and its answer, or its failure, changes nothing else:
neither which names are on screen, nor what has just been done, nor what is being written.

| The registry, with an empty list | What is said |
|---|---|
| No active client | «Todavía no hay clientes» |
| Some | How many, that this person sees none, and who gives the permission, where |
| It has not answered since the last change | It is loading: neither that there is none nor a zero |
| Not read | The clients could not be loaded, with «Reintentar» |

**The reason is never guessed.** A list can be empty because of the role, of an exception of the person, or because Plane has not
said in which projects they are. So the page says that they have no permission, and not whose fault it is; with
`plane_membership_known: false`, that without Plane they need one. An owner (`own_permissions`) is told to give it to themselves, by
role or by person. An administrator who is not an owner reads the names of the owners who can give them access.

**A list that cannot be read:** an empty one is no longer said to be empty. One with clients stays. If this person has changed
something since it was read, it says, with «Reintentar», that it is the one of before, whichever read fails; on a phone, where an
open client covers the list, the page of the client says it. That page has the name the registry has just answered. «Cliente creado»
stays, and «Reintentar» only reads.

**What somebody is writing is theirs, and what the page has read is not.** No read that fails takes away what is written in
«Nuevo cliente» or in «Cambiar nombre»: it goes when they close it, leave the page or sign out, or when the page is no longer for
them. «Cambiar nombre» closes too, with what was written, when a list that has answered no longer has that client or answers
`403`: its form is about it. With nothing written in it, a form of a client goes with the list. What was read goes when they may no longer see it,
also inside the form: the ones of its card, of a contact, of a text of «Lo que sabemos» and of a question close when the client is not in the list, and
[a piece in large](oiksys-frame-v1.md#a-piece-in-large) too. What was half written stays in the tab. Of the card and of a contact, only the fields that they had changed. Coming back asks the registry again. If it says no, the name in a notice («Ya hay uno que se llama…») gives
way to «Ya no tienes permiso para esto»; if it does not answer, that name goes after more than a minute out of sight.

## How it is checked

- For each role, for somebody without a role and for a person with one permission: every entry of `menu`, `foot` and `catalogue` opens, and what Administración closes is gone on the next page (`tests/person-menu.test.mjs`, `tests/work-workshop.test.mjs`).
- The page of one person never has the name, the menu or a row of another, also on going back (`tests/work-frame.test.mjs`).
- What each source answers, turned into rows (`tests/home-model.test.mjs`), and each way of failing (`tests/home-state.test.mjs`).
- In the workshop, no answer and no page has the word Plane (`tests/work-home.test.mjs`).
- In a new company the first owner adds the first client, sees it in Inicio and Clientes, opens it and confirms a first text
  without visiting Administración. Another team member sees none of it (`tests/just-installed.test.mjs` and the installation
  rehearsal). An administrator without access is told whom to ask. An owner who has withdrawn access can find where to restore it.
