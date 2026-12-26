# The plan of the interface

This design study records the interface proposed on 25 December 2026. Its descriptions of existing screens and dependencies refer to the examples examined that day. The owner decides which changes to adopt after trying the prototype.

See [the product plan](plan.md#compare-the-screens) for current priorities and alternatives. A screen in this study does not commit the product to importing an application. The [research](interface-research.md) explains the choices and the [technical comparison](interface-foundation.md) weighs implementation options.

**In short**

- **From 22 entries to six and «Todo»** (*everything*). Bandeja goes into Inicio, Resumen into Resultados and Piezas, and the rest into Todo and Ayuda. What a company has not installed does not appear.
- **An application shows itself in three places:** a row in Inicio when it needs somebody, a block in the page of a client, and an entry in Todo. That is what makes the same screens serve an agency and a workshop.
- **Nobody loses anything they can do today.** An old page goes when its new place does everything it did, for everybody who could open it. [Section 2](#what-hangs-from-them) says where each thing goes.
- **«Hecho», «Visto» and «Aprobar» are different things**, and today the server can only do some of them. [Section 3](#3-the-actions-and-what-is-behind-them) says which.
- **The proposal is the frame, Inicio and Clientes**, in two invented companies: the agency and a workshop that does not use Plane.

| Section | Section |
|---|---|
| [1. Who uses it and what for](#1-who-uses-it-and-what-for) | [5. The proposal](#5-the-proposal) |
| [2. The map](#2-the-map) | [6. The construction](#6-the-construction) |
| [3. The actions and what is behind them](#3-the-actions-and-what-is-behind-them) | [7. What it needs from the other stages](#7-what-it-needs-from-the-other-stages) |
| [4. The technical base](#4-the-technical-base) | [8. What the owner decides, and what is least certain](#8-what-the-owner-decides-and-what-is-least-certain) |

Words that repeat: the **frame** is what stays while the page changes. A **role** is the job of a person in the company, such as «Estudio». A **row** is one line of a list. **Plane** is the free task manager that a company can connect, or not.

## 1. Who uses it and what for

Two invented companies stand for all the others. If a screen only makes sense in one, the document says so.

- **Empresa Ejemplo**, the agency of [`deploy/example`](../deploy/example/README.md): seven roles in the team and clients who come in as guests, with Plane.
- **Taller Veta**, the carpentry workshop of `deploy/workshop` ([#14](https://github.com/JorgeMP-3/oiksys/pull/14)): one person in charge, carpenters, one tool of its own («Lista de cortes») and no Plane, mail or passwords.

| Screen | Who | What they come for | In the workshop |
|---|---|---|---|
| **Inicio** | Everybody in the team, several times a day | To know what waits for them and get it off their hands | Yes |
| **Clientes** | Everybody in the team | To see everything about one client together, whatever application it comes from | Yes |
| **Piezas** | Estudio makes them, the reviewer approves them, Paid Media picks up the approved ones | To know in which step each piece is, and to approve | No: it reads Plane |
| **Plan** | Estudio, Cuentas | Which campaigns go in the month, client by client | No: it reads Plane |
| **Resultados** | Paid Media, Gerencia, Cuentas, Agile Coach | How the campaigns of a client went against the previous period, and what is going wrong now | No: it reads Plane |
| **Webs** | Whoever prepares or decides a website | To upload a version, compare it and decide | Only if it installs Webs |
| **Todo** | Everybody, now and then | To find something that is not in their menu, or to make a tool | Yes |
| **Ayuda** | Everybody, when something does not work or is not understood | To learn it, or to say it | Yes |
| **Administración** | Whoever administers | To let a person in or out, and to say what they can see | Yes |
| **Mi perfil** | Everybody, a few times a year | Light or dark, their menu, their access keys | Yes |
| The guest's page | The client of the company | To see what is theirs, without a menu | Yes |

This comes from the role matrix, the pages and what each one reads. **Nobody has been watched while working**: section 8 says how to find out soon.

## 2. The map

### The menu

<img src="images/interface-plan/map.png" width="430" alt="The map. Above, the menu of the agency, with six entries, and that of the workshop, with three. Below, which of today's entries each new one takes in, and which of the two companies has it">

**Why six.** The number is not copied from anybody: Orca can show six and starts with three, Slack has four ([research, section 3](interface-research.md#3-the-frame-and-the-navigation)). It comes out of OikSys:

- Of the 22 entries, once the ones that repeat something and the ones used now and then are taken out, **six daily pages are left in the agency: Inicio, Clientes, Piezas, Plan, Resultados and Webs**. In the workshop, two and its tool.
- It is also the limit, because applications will come (Anuncios, CRM, Tableros…) and each will ask for a place. Without a limit the menu goes back to 22. The seventh goes to Todo, one click away.
- On a phone five fit at the bottom: the first four of the role and Todo.

It is a hypothesis. It is wrong if, in the first week of real use, people go through Todo every day to reach the same place.

### What may go in a person's menu

1. **The server makes one list for each request:** everything this person may open now. It comes from the levels of their role **as Administración has them at that moment**, their own permissions, the tools they may use and what the company has installed. Being signed in is not enough. What cannot be read is not in the list.
2. **The menu is an order on that list**: the person's own or that of their role, up to six, and the first four on the phone. An order never adds an entry.
3. **Todo, the search box and Mi perfil use the whole list**, not the six. Mi perfil decides with it which preferences of the applications it shows.
4. **Somebody of the team without a role** has what they can see today, in the order of the installation's file. **A guest, or an account nobody has classified yet, has no list.**

The first point also corrects something. Today the browser takes the levels from `roles.json`, which is written when the portal is built. If Administración closes Piezas to a role, the entry stays in the menu and the page answers that there is no access.

**Installed** is what the installation says it has, never what an error suggests:

| What | Where it is said |
|---|---|
| Plane, mail, passwords | `installed`, in the session ([#14](https://github.com/JorgeMP-3/oiksys/pull/14)). It covers only these three |
| Anuncios, CRM, Tableros, Webs, Administración | Their section in `roles.json` |
| Incidencias | `issuesEnabled`, in `site.json` |
| The tools of the team | Their catalogue |
| Recepción, agents | Only if selected and installed, with an explicit signal from the server |

### What each role sees

The order matters: the first four are also the bar of the phone, and from the seventh on they are in Todo. «+» is an application that only counts if the company has installed it.

| Role | Menu, in order | Also |
|---|---|---|
| Administrador | Inicio · Clientes · Piezas · Resultados · Plan · Webs | Administración |
| Gerencia / CEO | Inicio · Clientes · Resultados · Piezas · Plan · Webs | Administración |
| Estudio | Inicio · Piezas · Plan · Clientes · Webs · + Tableros · Resultados | |
| Paid Media | Inicio · Resultados · + Anuncios · Piezas · Clientes · + Tableros · Plan | |
| Cuentas | Inicio · Clientes · Plan · Piezas · Resultados · + CRM · Webs | |
| Agile Coach | Inicio · Clientes · Resultados · + CRM · Webs | |
| Administración | Inicio · Clientes · + CRM · Webs | Administración |
| Cliente (guest) | No menu. Their page | |
| *Taller Veta* · Encargada | Inicio · Clientes · Lista de cortes | Administración |
| *Taller Veta* · Carpintería | Inicio · Clientes · Lista de cortes | |

- **Todo and Ayuda are for the whole team**, always in the same place: below the six. Administración shows only to who administers (`can_manage_roles`), as today: in the agency, the three roles of the table. Mi perfil and «Salir» are under the person's name.
- **The table is a starting point of each installation, not a rule of the program.** It goes in the installation's `roles.json`, as an ordered list `menu` in each role ([dependency](#7-what-it-needs-from-the-other-stages)). A list never gives access: an entry the person may not see, or that is not installed, is skipped. The names of the entries are also the company's (`menuLabels`, in [#11](https://github.com/JorgeMP-3/oiksys/pull/11)): Piezas and Plan are those of the agency.
- **People can still arrange their own**, with [`oiksys-views.v1`](contracts/oiksys-views-v1.md), enabled by default and offered to team members in installations with Plane. The order it promises stays: the person's view, the one of their role, the one of the installation, and the built-in one. Four things of the contract change: the built-in one shows the `menu` of the role instead of everything; what a view does not list goes to Todo instead of staying in its area; `clients` becomes an entry that can be ordered; and the blocks of Inicio go, because Inicio becomes one list. Without Plane the session does not offer views (#14), so there the menu is that of the role.

### Where each of the 22 ends

**An old page goes when its new place does everything it did, for everybody who could open it, and not before.** Leaving the menu is another thing: the entry moves to Todo, the page stays as it is, and the links that lead to it still work. [Section 6](#6-the-construction) says with which piece each page goes.

| # | Today | Ends in | What happens to it |
|---:|---|---|---|
| 1 | Inicio | **Inicio** | It becomes one list. The date in large letters, the card of one application, the five figures and «Accesos rápidos» go. «Tus clientes» is Clientes |
| 2 | Bandeja | Inicio | They already show the same notices and figures, from the same reads. [Below](#what-hangs-from-them), where each of its parts goes |
| 3 | Plan | **Plan** | Stays, only with Plane |
| 4 | Clientes | **Clientes** | Stays, and becomes the page where every application puts its part of a client |
| 5 | Piezas | **Piezas** | Stays, only with Plane |
| 6 | Webs | **Webs** | Stays where it is installed |
| 7 | Plane | Todo, and «Abrir en Plane» in each row | It is another application, not a page |
| 8 | Resumen | Resultados and Piezas | «Listas para publicar» is already the last column of Piezas. The figures, the alerts and the offers go to Resultados. **Until both have them, Resumen stays**, second in the menu of Paid Media and in Todo for the rest |
| 9 | Anuncios | Todo and the menu of its roles | Only when it is installed |
| 10 | Tableros | The same | Only when it is installed |
| 11 | Resultados | **Resultados** | Stays, only with Plane. It opens with the last project and period, not with an empty form |
| 12 | CRM | Todo and the menu of its roles | Only when it is installed. Its figures of one client are already in Clientes |
| 13 | Galería | **Todo** | Its list and «Crea la tuya» |
| 14 | Ejemplo, a tool | Todo | As any tool of the team |
| 15 | Muestra, a tool | Todo | The same |
| 16 | Aplicaciones | Todo | Its descriptions are the second line of each row. The sheets («Ficha completa») open from there |
| 17 | Guías | **Ayuda** | |
| 18 | Noticias | Ayuda | One that asks for something is also a notice in Inicio |
| 19 | Incidencias | Ayuda, «Contar un problema» | Only when it is installed. Its page stays, with the list, the administration for whoever has it, and the links that open one problem, the form or that part (`#ver=…`, `#crear`, `#admin`) |
| 20 | Cómo se conecta | Ayuda | Last, for whoever is curious or administers |
| 21 | Administración | **Administración** | Stays |
| 22 | Mi perfil | Under the person's name | |

No address is lost: the ones that go lead to their new place with their filters, as the table of `src/frame-pages.mjs` does today with the older ones. What follows the `#` never reaches the server, so the new page reads it, as Inicio already does with `/#plan`.

### What hangs from them

What a person can do today inside Bandeja, Inicio and Resumen, and where they will do it:

| Today | Tomorrow |
|---|---|
| Bandeja, «Para mí» | Inicio, «Te toca» and what is unread in «Ha llegado» |
| Bandeja, «Todo» (`?ver=todo`), with the notices already read | Inicio, «Ha llegado», filter «Vistos» |
| «Ha entrado» (`#ha-entrado`): conversations to classify, and the older ones | «Te toca», filter «Por clasificar», with «Ver más antiguas» |
| «En mis tareas» (`#en-mis-piezas`), with the link to all of them in Plane | «Ha llegado», with the same link |
| «Avisos» (`#avisos`) | Those of the departments are signals in «Te toca». Those of the agents, in «Ha llegado» |
| «Te toca hoy», with its group «Más adelante» for after this week | «Te toca», with the same five groups |
| «Mi organización»: the open pieces of each person, for whoever sees Estudio | Piezas, in its view «Mi organización» (`?vista=equipo`). The block moves there with the new Inicio, in piece 0, and piece 5 keeps the view and its address |
| «Avisos de tus clientes», what the applications say about them | «Ha llegado», and the page of each client |
| «Tus clientes», with the figures of 30 days | The list of Clientes, which already has them |
| «Accesos rápidos» and «Tus aplicaciones» | The menu, and Todo |
| Connecting the account to Plane, proposing one's role | The same lines, above the list of Inicio |
| Resumen, for somebody who has only that permission (`paid`) | Piezas opens with the column «Listas para publicar» alone, and Resultados with the figures, the alerts and the offers alone |

The last row is a rule: **a page opens with any of the permissions of its parts, and each part keeps its own.** Today Piezas stops if Estudio is denied, although the person may read its last column. Nobody loses a list because it moves, and nobody gains one.

### The three places of an application

What a company adds later, made by whoever, does not ask for a new screen. It shows in:

1. **A row in Inicio**, when it needs somebody.
2. **A block in the page of a client**, if it knows something about that client.
3. **An entry in Todo**, and in the menu of the roles the company says.

Its actions also go in the search box (`⌘K`). An optional application should be able to declare these places without changing the map.

## 3. The actions and what is behind them

### Four kinds of row, four verbs

Today Bandeja and Inicio mix things that are not the same. The only thing that can be done there is marking an agent's notice as read, in Inicio; the rest are links. A single button would say something false about most of them.

| Kind | Example | Verb | What it does, and for whom | Who can |
|---|---|---|---|---|
| **Notice** | Somebody mentioned you. An agent finished | «Visto» | It leaves what I have unread, and stays in «Vistos». Nobody else sees a change | Whoever received it |
| **Decision** | A piece waits for your review. A conversation without a client | Its own: «Revisar», «Clasificar» | It decides, for everybody | Whoever was asked and still has the permission |
| **Work** | A task with a date | «Hecho» | It ends, for the whole team | Whoever can edit it where it lives |
| **Signal** | Three ads need a look. An offer expired and its ads go on | «Ver» | It opens the list. The row goes when its cause ends, and nobody marks it | Whoever can see that list |

«Más tarde» (*later*) serves for the first three and is personal: it hides the row for me until a day. It never means that something is done. It is not «Más adelante», which is the group of what is due after this week.

### What lets a row have a button

A row has a button only if its source gives these three things:

1. **An identifier of its own**, which with the name of the source tells that row from any other. The link does not serve: in the example, nine different tasks have the same one.
2. **Its version**, if the button changes something for everybody. Without it, nobody knows whether what is changed is what was seen.
3. **What this person may do with it now**, said by the server. It is asked again when the button is pressed: a permission can be lost with the panel open.

Without the first there is no «Más tarde» either. **Until they are there, the row has only «Abrir»**, and only if its link is valid; if not, it has nothing.

| Source | What it gives today | What its row can have |
|---|---|---|
| A format to review | Identifier, version and the print of the file. Whether this person may approve, by half: not that the piece is their own, which is known when they try | «Revisar» |
| Any other piece to review | A link | «Abrir en Plane» |
| A conversation to classify | An identifier | «Clasificar», «Más tarde» |
| A notice of an agent | An identifier | «Visto», «Más tarde» |
| A task of the day | A link, which can be repeated | «Abrir en Plane». «Hecho» and «Más tarde», when it gives what is missing |
| A notice of Plane | A link, or not even that | «Abrir en Plane». «Visto» and «Más tarde», the same |
| A figure of a department, a notice about a client | A link | «Ver» |

What each page needs to receive, field by field, is written by whoever builds the proposal, in its pull request.

**If it cannot be saved.** Nothing disappears before the server says yes. The row stays, with the reason beside it:

| What happened | What it says | What it offers |
|---|---|---|
| No permission | The verb was not there | «Abrir», if they may see it |
| Somebody changed it before | «Alguien lo ha cambiado antes», and the row as it is now. Who, only if the source says it: the registry of clients does not | The verb again, if it still applies |
| The permission was lost with the panel open | «Ya no tienes permiso para esto» | «Abrir», if they may still see it. What was written stays, to be copied |
| The source does not answer | «No se ha guardado» | «Reintentar» |
| The answer never came | «No se sabe si se ha guardado» | «Comprobar», which reads again. It never sends twice |
| The company has no such application | Nothing. It is not mentioned | – |

### What each button needs

Five levels, and the owner should see which one each button has:

- **Today**: the server of this repository does it.
- **With its application**: the route is written in a contract, and answers when the application is installed. In this repository only the example simulates it.
- **New in OikSys**: a table or a route of the portal. It works in any company.
- **New to read from Plane**: an address in the additions to Plane, which are not in this repository, that only gives something to read. The portal calls them directly, not through the connector.
- **New to write in Plane**: an address there that changes something, and a permission to do it. Today the portal reads, and writes only to approve formats.

Two things about writing are **assumed and not checked**, because the additions to Plane have not been read: that it needs a permission of its own, as approving does (`nexo.approve`), and that each person would then sign in again once, as a session keeps the permission it started with. Agents already do some of these things through the connector. That shows Plane allows them, not how the portal would.

| Screen | Button | Main one? | Level | What is behind, or what is missing |
|---|---|---|---|---|
| **Inicio** | «Revisar» → «Aprobar» a format | In the panel | **Today** | `POST /api/sections/studio/format-approvals`. Only for a format with the data to approve it, if the session has the permission (`format_approvals`). The page asks for confirmation; the portal checks the permission, the section and that it is not a guest; Plane checks the version and refuses the author's own |
| | «Ver», «Abrir en Plane» | | **Today** | Links |
| | «Visto» on an agent's notice | | With its application | `POST /api/agentes/v2/notices/<id>/read`. Inicio already has it, as «Marcar como leído» |
| | «Clasificar» a conversation | | With its application | It opens the item in Recepción. Without it, in Plane |
| | «Más tarde» | | New in OikSys | One table: person, source, identifier, until when. For the tasks and notices of Plane it also needs their identifier, new to read |
| | «Nuevo pendiente» and «Hecho» on it | Yes, the first one | New in OikSys | A small to-do list, as an application. [Decision 3](#8-what-the-owner-decides-and-what-is-least-certain). The proposal has it also beside the tasks of Plane, because whoever tried the agency had nowhere to note something down: what is written there stays in OikSys, Plane does not know it, and the form says so. Whether it should be a task of Plane goes with decision 2 |
| | «Ver lo hecho», «Reabrir» | | New in OikSys, and new to read from Plane | What this person finished in the last two weeks, at the end of «Te toca», asked for when it is opened |
| | «Hecho», «Asignar» on a task | In the panel | New to write in Plane | Agents already do both, through the connector (`update_work_item`) |
| | «Visto» on a notice of Plane | | New to write in Plane | |
| | «Pedir cambios» on a piece | | New to write in Plane | Agents already do it for videos, through the connector (`decide_work_item_video_review`) |
| **Clientes** | «Nuevo cliente» | Yes, for whoever administers | **Today** | `POST /api/admin/client-registry` |
| | «Cambiar nombre», «Archivar» | | **Today**, for whoever administers | `PATCH`, with the version. Only the registry gives it (`GET /api/admin/client-registry`), and only to whoever administers; the list everybody has does not. If somebody changed it before, it says so, without saying who |
| | Period, filter, open each block | | **Today** | Reads |
| | «Quién lo ve» | | **Today** | A link to the permissions of Administración |
| **Piezas** | «Aprobar», one or several | In the panel, and in the bar of the selection | **Today** | Up to 20. Each one is checked apart, and some can fail |
| | See the piece before approving | | New to read from Plane | **Today one approves by the name.** The answer brings no image and does not say beforehand which ones you may not approve. It needs no permission to write |
| **Plan** | «Abrir en Plane» | No main one | **Today** | Creating campaigns stays in Plane |
| **Resultados** | Period and project, applied when chosen. «Imprimir» | No main one | **Today** | `frame.css` already prepares the paper |
| **Webs** | «Añadir web», «Publicar versión», «Comparar», «Decidir» | Yes | **Today** | `/api/webs`, by permission |
| **Todo** | Open. «Crear una herramienta» | Yes, outline | **Today** | It opens the kit's guide. See the [tool publisher](../deploy/herramientas/README.md) |
| **Ayuda** | «Contar un problema» | Yes | With its application | `POST /api/issues/create`. It shows only if Incidencias is installed and there is a project where this person may create one (`createRepos`). Its administration, only for whoever has it there |
| **Administración** | «Invitar» | Yes | **Today** | If the company connects its accounts to send invitations, and the person signed in with a second factor. Roles, permissions, clients and the record of changes, too |
| **Mi perfil** | Save each block | One per block | **Today** | |

**Where a page has no main button, it has none.** It is not filled with something invented: Plan and Resultados are for reading.

**The order of what is missing**, by what it gives for what it costs:

1. **Seeing the piece before approving it**, and knowing beforehand if you may. Approving by the name is the weakest point of the only decision OikSys takes today.
2. **«Más tarde»**. Small, and it serves every company and every source that gives an identifier.
3. **«Hecho» on a task.** It is what makes Inicio save a trip. «Asignar» is the same kind of change.
4. **The to-do list of a company without Plane.**
5. «Pedir cambios», and «Visto» on Plane's notices.

The first only reads, so it does not wait for anybody to decide whether OikSys writes in Plane. Points 3 and 5 write. They are two decisions, not one ([1 and 2](#8-what-the-owner-decides-and-what-is-least-certain)).

## 4. The technical base

[The comparison](interface-foundation.md) considers six options. It tested native controls (A), React with the kit (C) and Basecoat (E) on the same list. It tried `lit-html` (B) only on a small filter and dialog. The two options that keep part of the application mounted between pages (D and F) were assessed without building them. The proposal drew Inicio and Clientes with C, measured it and **changed to B with the menu of E** on 2026-12-25 ([why](#what-decided-it)).

### What is used

| Part | With what | Why |
|---|---|---|
| **Pages and addresses** | As today: each page is a document of the server, with ordinary links | Refreshing, going back, bookmarks and permissions already work. The seven destinations outside the frame would stay outside with any other base |
| **The frame**: menu, name, search, title and main button | HTML written by the server for that person | Each click still loads a new page. What changes is that the page arrives with the menu drawn |
| **The working area of a page**: list, panel, menus, dialogs | `lit-html`, the menu script of Basecoat and the browser's own `<dialog>`, with the styles of the frame. Files copied from their packages (`src/frame-libraries.mjs`), with no bundler | It draws a list again without losing what is half written, with less code than the kit and nothing to start. The team's tools keep the kit |
| **Pages for reading and simple forms**: Ayuda, Todo, sign-in, the guest's page | HTML and the browser's own controls | They need nothing else |

**The menu, written by the server.** Today each click deletes the menu, the search box and the name, and draws them again after several reads. The server already checks the person before giving each page (`authenticated` in `src/server.mjs`), and the function that orders the menu (`menu-model.js`) already works without a browser. What it needs, and does not have today, is [the list of what this person may open](#what-may-go-in-a-persons-menu). It was tried in a throwaway copy, with some 25 lines: the first image of each page had the 20 links, the name and the search box, in Chromium and in WebKit, where today it has none. Nothing is kept in the browser, so there is nothing to delete on signing out: with another account, and on going back, nothing of the previous person was seen. Optional reads (tools, personal view) get a time limit, and without them the menu comes out with the rest. A page with somebody's menu is private and is not stored (`private, no-store`).

With at most nine entries the menu does not need to scroll, so there is no position to remember.

**The title and the actions, declared.** Each page says its title, main action, other actions, views and filters. The frame draws the band, and the page only answers to its actions. It is one list of actions for the button, the row, `⌘K` and the list of keys, each with its permission. A tool could declare the same actions.

**One look.** The kit, which the tools go on using, needs the colours, type, corners and sizes of the frame. Those of `public/_shell/v1/shell.css`, where the kit takes them, already are, and `src/frame-first-paint.css` gives them the theme the person chose. Sizes and touch heights are missing. It is done once, with the tools ([piece 4](#6-the-construction)).

### Why the kit was tried first

**The tools already use the kit.** Using the same controls in the portal gives the people who build tools the same fixes and improvements. Maintaining a second implementation risks the two drifting apart, as happened with the previous look.

The [trial list](interface-foundation.md#the-same-task-in-each-library) alone cannot show a saving. Its 205 native lines include a reusable 72-line menu. The kit's 148 omit shared styles and build configuration. Count shared work once across Inicio and Clientes and check how many other controls the pages actually reuse.

What the plan rules out is going on drawing by hand where people write:

- **It already fails today.** In Piezas, with three formats selected, pressing «Ver más» in another column loses the selection, because the page draws everything again.
- **A test says why.** The same small screen (a list, a selection, a panel with a half written text) receives an answer from the server while the person writes:

| How it is drawn | Lines | What is left |
|---|---:|---|
| By hand, everything again | 19 | The text stays, but the cursor, what was unfolded and the place in the list are lost, and what is typed next goes nowhere |
| By hand, piece by piece | 39 | Everything |
| With `lit-html` (option B) | 15 | Everything |

That left `lit-html` (B) as the way out if the kit did not pay off.

### What the kit cost

| | |
|---|---|
| To download | About 110 kB of compressed JavaScript for the trial list on the first visit. The browser can reuse unchanged files on later visits |
| To start | Each fresh document using the kit starts React and mounts the controls again, even with cached files |
| To build | A build step for the portal (Vite, which the kit already uses), and importing `devkit/ui/src` from the same repository, without a copy |
| To correct | After «Más tarde», the kit's menu returns the focus to its button and not to the row. The comparison already corrected it, with 15 lines in the page and none in the kit. The dialog needs the form of a sheet from below for the phone |
| What stays double | Button, field, dialog and table exist in HTML and in the kit. Both take their values from one file, and a test photographs them side by side |

In the [reviewer's warm-cache comparison](interface-foundation.md#startup-with-cached-files) at 390 × 844, median time from the first byte of HTML to the animation frame after the first row entered the document was **243 ms with the kit and 188 ms native** in Chromium. With a 4× CPU slowdown it was **779 and 580 ms**. In WebKit it was **375 and 262 ms**. Compare within each pair. The shared machine was busy, and only Chromium had simulated network latency. These figures include other page startup work. The probe did not measure when a row could be tapped or run on a physical iPhone.

### What is thrown away, and what stays

| Goes | Lines | Stays |
|---|---:|---|
| `inicio.js`, `inicio-view.js`, `frame.js`, `apps.js`, `new-interface.js`, `tray.js`, `clients.js`: the screens of Inicio, Bandeja and Clientes | 1,058 | What decides without drawing: 20 `*-model.js` files, 1,845 lines |
| `dept.js`, `report.js`, `pieces.js`, `plan.js`: Resumen, Resultados, Piezas and Plan, when their turn comes | 844 | All the routes and permissions of the server |
| Part of `shell.js`: the reads and the drawing of the menu | Part of 235 | `search.js`, the typefaces, the names of the values in `tokens.css` |
| The page tests of what goes, with it | – | The tests of the models and of the server |

Resumen, Aplicaciones and Galería also go as pages.

### What decided it

The plan kept the kit only if three things were true once Inicio and Clientes were drawn with it, whole and working (commit `07c107a`). The first was not.

| What had to be true | With the kit | With `lit-html` and Basecoat's menu | |
|---|---|---|---|
| **It leaves less code to maintain**: what is written for the shared controls, their styles and their packaging, without blank lines or comments | 134 lines | 104 lines | **No** |
| **It works**: the same checks of both pages and the frame, in Chromium and WebKit, on a computer and a phone | All pass | All pass | Yes |
| **It is not slower**: from the first byte to the first row, on a warm visit, in Inicio and in Clientes | 588 and 82 ms | 508 and 88 ms | Alike. See below |

The times are the middle of twelve visits to each version, by turns, on the same shared machine, with the agency's data at 390 × 844:

| From the first byte to the first row (ms) | Inicio, kit | Inicio, `lit-html` | Clientes, kit | Clientes, `lit-html` |
|---|---|---|---|---|
| Chromium | 588 | 508 | 82 | 88 |
| Chromium, processor four times slower | 817 | 754 | 354 | 389 |
| WebKit | 721 | 648 | 156 | 156 |

In Inicio nearly all of it is the wait for the invented data, which the example reads slowly. Clientes is the same on this machine, and 35 ms later with the slow processor: the kit's version came in one file and this one in several modules. It is no reason to choose either.

Besides, the two pages are 366 lines instead of 467, the browser downloads 10 kB of libraries instead of 123 (compressed), and the lockfile of the repository grows by 23 lines instead of 2,577. The models, the state, the actions and the reads did not change: only the drawing was written again.

**What it costs to have two.** A button, a field and a menu exist in the frame and in the kit. Both take their values from `tokens.css`, and a correction in one has to be looked for in the other. It was accepted: the tools were made with the kit and work.

**What would change it.** Going back is drawing those two files again. It would be worth it if the kit had the controls that a page needs and the frame does not, such as a table people edit. A permanent application (option D) would be needed only if something half written had to survive a change of page. In this plan it is not: the panel is on the same page as the list, and a draft is kept by its page.

**What is kept apart from the first day**, so that drawing again is only drawing:

| Part | Where it goes | What it cannot have |
|---|---|---|
| What the server answers, turned into rows and blocks | `*-model.js`, as today | The library that draws, the document |
| What the person has chosen or half written: open row, selection, filter, draft | The open row and the filter, in the address. The selection and the draft, in one plain file per page | The same. What only matters to a control, such as whether a menu is open, stays in the view |
| What a button does: its permission, its request and each way of failing | The list of actions | The same |
| Sizes, spaces and layout of the page | Classes in the style sheets of the frame, with `--ok-*` | Sizes or colours written in the drawing |
| **The drawing** | `*-view.js` and `work-controls.js`: all that would be written again | Permissions or rules |

A test holds it (`tests/home-state.test.mjs`): the first three run in Node without a browser, and the views read and write only through what the page hands them.

**Why not the whole of Basecoat.** Only its menu script is used: it brings the keys and the focus, which are the hard part. Its style sheets come from another look, and the `<dialog>` of the browser already keeps the focus and closes with Escape.

## 5. The proposal

What the owner opens on a Mac and on an iPhone. It is **the real application with invented data**, not a drawing: what is liked is joined, and what is not is changed in the same files.

### What it has

| Piece | In the agency | In the workshop |
|---|---|---|
| **The frame** | OikSys and the company under it, the menu of the role, Todo, Ayuda, search, the bar of the phone, light and dark | The same, with three entries |
| **Inicio** | What waits, with tasks, pieces to review, notices and a signal. The panel to approve a piece | Its to-dos. «Ha llegado» stays empty unless a source is connected |
| **Clientes** | List and page of a client, with Anuncios, CRM, Piezas, Plan and Webs | List and page of a client, with its to-dos and «Lista de cortes» |
| **Todo** | The whole list, simple | The same |

The other pages open as they are today, inside the new frame, with one line that says «Esta pantalla aún no ha cambiado».

![Inicio on a phone, in the agency and in the workshop](images/interface-plan/phone-two-companies.png)

*A sketch, to place each thing. It is not the design. What has a dotted line under it needs something new behind.*

### Why Clientes is the work screen, and not Piezas

Piezas was the first candidate: it has the only daily write that already works. But it reads only from Plane, so the owner would choose by looking at something many companies will not have.

| | Clientes | Piezas |
|---|---|---|
| Companies that have it | All | Those with Plane |
| Why somebody opens it | To see everything about one client | To see in which step the pieces are |
| What applications add to it | Each one, its block. It is where «any application» is seen | Nothing |
| Something to write | A new client, a new name, and what each block allows | Approving, asking for changes |
| Something to remember | The filter, the period, the open client | The filter, the selection |

**What was difficult in Piezas is not lost:** approving goes in the panel of Inicio, with the same server, one piece at a time. Between the two, the proposal has everything the base has to be tried with: a text half written that must survive, an edit that somebody else made first (`409`), a permission that is lost with the panel open, a list of which part fails, and going back to find everything as it was.

### How each screen is

**The frame.** A rail of 224 px on the computer. On the page, a band of 56 px (title, count, search, main button) and, only where there are views or filters, another of 44. Sizes, weights and spaces are those of [section 8 of the research](interface-research.md#8-what-makes-it-look-cared-for). On the phone there is no menu button: five places at the bottom, and the band of the title with its main button on the right.

**Inicio.** Two lists, because they last differently:

- «Te toca» (*yours to do*): decisions, work and signals, in the groups of today: «Con retraso», «Hoy», «Esta semana», «Más adelante» and «Sin fecha». They stay until they are resolved.
- «Ha llegado» (*arrived*): notices, newest first. They stay until they are seen, and then they are in its filter «Vistos».

What was put off waits in a third, «Más tarde», and comes back alone on its day.

Choosing a row opens it beside the list, or as a page on the phone. In a company where nothing sends rows yet, Inicio shows its clients instead of an empty page.

**Clientes.** With a client open, the list narrows to the names and the rest is the client's page, so going from one to the next is one click. On the phone they are two pages. Each block says which application it comes from, loads alone and fails alone. A block without permission or without its application is not there.

![Clientes on the computer: the names on the left and, beside them, the open client, with a block from each application](images/interface-plan/clients-computer.png)

*Also a sketch. In the workshop the blocks are the to-dos of that client and «Lista de cortes».*

In the example Anuncios and CRM are not there, only their entries. Their blocks have simulated figures and say it, and «Abrir» leads to the page that explains it ([#9](https://github.com/JorgeMP-3/oiksys/pull/9)). In a company, «Abrir» is there only if it leads somewhere.

**Todo.** Three groups: the pages of OikSys, the applications (with an arrow if they open outside) and the tools of the team. One line of description each, and a filter.

### What can be chosen there

A thin bar, only in the example, lets the owner change these things in place. Each choice goes in the address, so that two can be compared side by side.

| Choice | Options | Recommended |
|---|---|---|
| The type | Quiet (titles of 18 px, JetBrains Mono only in codes), or that of the website (heavy titles, JetBrains Mono in figures and labels) | Quiet. It departs from the approved look, so it needs a yes |
| The main button on the phone | At the top, beside the title, or floating at the bottom | At the top |
| What is missing | Shown or hidden | Shown |

**«What is missing» is the important one.** Every button that needs something new has a dotted line under it, and pressing it says what: «Necesita que OikSys pueda escribir en Plane». It then does its part with the invented data, so that the owner sees how it would feel. Nobody chooses a button without knowing what is behind.

Each option that is not chosen is deleted, with the bar.

**The owner chose the identity.** Put the OikSys logo and name at top left and the company beneath.

### On what it is built

- **In the files of the application**, in a branch from `integration`: `src/render-frame.mjs`, `public/_frame/v1/` and the contract `oiksys-frame-v1.md`. No second version beside it and no drawing tool.
- **With the drawing apart from the rest**, from the first page ([how](#what-decided-it)).
- **With the servers of the two examples.** What does not exist yet is answered there, in `deploy/example` and `deploy/workshop`, never in the pages. When the real route comes, the page does not change. It has to simulate:
  - rows with what [lets them have a button](#what-lets-a-row-have-a-button), also those of Plane, which today have no identifier;
  - the to-dos of the workshop, and the image of a piece;
  - **the same clients to read and to write.** Today the list of the example is fixed and its identifiers (`cl_sur`) are not valid for the registry, so a client of the list cannot be renamed and a new one does not appear in it. They have to be the clients of the registry, and the list still gives each person only theirs;
  - each role as a session of its own. Today `?rol=` changes the role after the server has answered, so it would not prove a menu the server writes.
- **Use the shared design** and the roles and services declared by each installation. Check the proposal with and without Plane.

### When it is ready to be shown

- Opened from a Mac and an iPhone, in the two companies, in light and dark, by an agent that did not build it.
- It passes the [checks that are the same for every piece](#checks-that-are-the-same-for-every-piece).
- In the agency: from opening it to having approved a piece, two presses and the confirmation. In the workshop, the word Plane does not appear.
- In both, whoever administers renames a client and still sees the new name after loading the page again; and with an old version, the page says that it was changed before and loses nothing.

## 6. The construction

If the owner says yes. Rewritten on 2026-12-26 against the code of the proposal, and brought up to date the same day to `proposal-join` (`09392c4`) over `integration` (`d847abd`). The first version of this section was written before the screens. The proposal changes 388 files (+26,444 −6,006): too much to review at once. Here it is cut into 14 pieces and a cleaning that are joined one by one, after a change of names. Each one can be used the day it is joined, and leaves the rest as it was.

**Eleven branches are cut**. Four, one on another over `integration`: `JorgeMP-3/piece-names-of-the-example`, `JorgeMP-3/piece-0-frame-inicio-clientes`, `JorgeMP-3/piece-1-ayuda` and `JorgeMP-3/piece-10-company-words`. Over the last one, each by itself, `JorgeMP-3/piece-9-later-todos`, `JorgeMP-3/piece-3-administracion-perfil`, `JorgeMP-3/piece-4-tools-in-the-frame`, `JorgeMP-3/piece-6-resultados-plan` and `JorgeMP-3/piece-7-webs-guest`. `JorgeMP-3/piece-5-piezas` starts from 9, and `JorgeMP-3/piece-2-search` from 5. 11 is being finished over 9 and 4, and 12 goes over 11. Each one works without the next. They start at `integration` as it is with [#68](https://github.com/JorgeMP-3/oiksys/pull/68), which gave English names to 454 files. This cut has the seven branches that give back what the previous pages did (`nothing-lost`, `lost-admin`, `lost-results`, `lost-webs`, `lost-pieces`, `lost-rest` and `lost-fixes`) and the review of the design (`finish-2`). The others come from the same command when their turn comes ([how](#how-the-branches-are-made)).

### The pieces, in the order they are joined

«Own» is the files that only this piece has, with the lines it adds and takes away. «Shared» is how many files it has a part of. For the ones that are cut, the weight is that of the branch. «Needs» is what a piece does not work without. The branches are made one on another in this order, and the order of those that are not cut yet can still change.

| Order | Piece | What a person can do at the end | Needs | Weight | Which old page goes with it |
|---:|---|---|---|---|---|
| Before | **The clients of the example** | Nothing new: only words and invented data change | – | 47 files, +260 −260, line for line | – |
| 1 | **0 · The frame, Inicio, Clientes and Menú** | Work in the new frame. Approve a piece and mark an agent's notice as seen. The other pages open inside the same frame, as they were | [S1](#on-the-side-of-the-server) in a new installation | 161 files. Code: 72 files, +4,344 −1,095. Tests: +3,643 −1,023 | The previous Inicio, in its two versions, and the previous Clientes. [Where what they did is](#nobody-loses-a-function) |
| 2 | **1 · Ayuda** | Find guides, news, their own problems and the map of the applications in one place, also from an old address | 0 | 56 files. Code: 26 files, +897 −74. Tests: +873 −134 | Guías, Noticias, Incidencias |
| 3 | **14 · Telling a problem, in any company** | Tell what does not work or ask for a tool, also without Incidencias, and read the answer. Whoever administers answers it | 1, S6 | Not cut yet: it comes in the next version of the proposal | – |
| 4 | **10 · The company's words** | Read «pacientes» or «obras» where another company reads «clientes», with the icons of its applications | 0, 1 | 17 files. Code: 11 files, +106 −39. Tests: +107 | – |
| 5 | **9 · «Más tarde» and the to-dos** | Put something off, write a to-do and pass it to somebody | 0, S2 | 60 files. Code: 29 files, +984 −254. Tests: +1,313 −67. Over #44, and [installed with it](#on-the-side-of-the-server). «Más tarde» is apart from the to-dos, which wait for [the owner](#8-what-the-owner-decides-and-what-is-least-certain) | Bandeja leaves Menú |
| 6 | **3 · Administración and Mi perfil** | Let somebody in and give a permission from a phone | 0 | 133 files. Code: 55 files, +2,082 −3,552. Tests: +1,361 −3,282 | Administración and Mi perfil of before |
| 7 | **4 · The tools inside the same frame** | Open a tool without noticing that the page changes hands | 0, and the kit | 36 files. Code: 20 files, +323 −254. Tests: +352 −252 | The previous look inside the tools |
| 8 | **11 · What an application puts in Inicio and in a client** | See and finish in Inicio what an installed application asks for | 4, 9 | 28 files. Code: 17 files, +226 −64. Tests: +382 −3. Not finished | – |
| 9 | **12 · The examples** | Open a clinic with its appointments, a workshop with its cuts and an agency on a busy day | 11 | Own 30, +1,552 −8. Shared 15 | – |
| 10 | **5 · Piezas** | See in which step each piece is and approve several | 9, for the own ones in Inicio. S4 to see them | 48 files. Code: 29 files, +1,072 −536. Tests: +773 −681 | The previous Piezas |
| 11 | **2 · Search** | Find people, pieces and what the pages say today | 5, for the pieces and who has them. 9 and 3, for the people of a company without Piezas and their record | 10 files. Code: 6 files, +110 −20. Tests: +58 −9 | – |
| 12 | **6 · Resultados and Plan** | Open Resultados and find the figures, not a form | 0 | 61 files. Code: 33 files, +1,936 −926. Tests: +1,147 −628 | The previous Resultados and Plan. **Resumen, when 5 and 6 are both in** |
| 13 | **7 · Webs and the guest's page** | Upload, compare and decide a website in the new frame. A guest meets the same product | 0 | 41 files. Code: 25 files, +1,196 −476. Tests: +725 −428 | The previous Webs and guest's page |
| 14 | **13 · Tu empresa** | Change the name, the logo and the menu of each role | 3, S5 | Not cut yet: its page, with a server behind, comes in the next version of the proposal | – |
| Last | **8 · Cleaning** | – (less code) | All | Takes away, and sends four addresses to the page that has their work (`RETIRED`, in `src/frame-pages.mjs`) | Bandeja, Aplicaciones, Galería and «Cómo se conecta», which no menu offers by then, and the code nobody loads. Since piece 1, that includes the scripts of the previous Guías and Incidencias (`guides`, `issues`), and the one test of them that is skipped |

**0, 1, 14, 10, 9, 3, 4, 11, 2 and 13 serve every company.** 2 goes after 5 because a result that is a piece opens the new Piezas on it, and a person leads to their pieces there. In a company without Piezas the people are those of the to-dos, and they lead to their record in Administración. Before them, the search box is the one of today, that finds pages, clients and applications. 5 and 6 are only for companies with Plane. In 12, appointments (the clinic) and the list of cuts (the workshop) are examples of applications that are installed, not parts of OikSys. If the first company to use it is the agency, 5 can go after 9.

**The change that goes first, and alone.** The invented agency worked only for car dealers, and some pages said «Concesionario» to any company. Now its clients are a hotel, an optician, a bakery and a drawing school, and the pages say «Cliente». It is read in minutes, and it does not wait for the owner's yes to the interface: it changes no behaviour. Inside the pieces it would touch almost all of them. «VN» and «VO», the two campaign types that Plan reads from Plane, keep their names: they are true only for a company that sells cars, and piece 10 is where each company can say its own.

**Before a page goes**, somebody goes through [what hangs from it](#what-hangs-from-them) as each role, as a person with only one of its permissions, and from its old addresses. The signals of Inicio that lead to Resumen today change on the same day as Resumen.

**A button is added to a page when its piece is joined, not before.** Until then the row has «Abrir».

**14 and 9 both change the database, and the first to be joined takes the lower numbers.** The portal applies the migrations by number, and does not start with one that is lower than the last it applied. `integration` has 36. #44 and 9 bring 37, 38 and 39. The server of the problems brings 37 in its branch and 40 in `installed`. Whichever is joined second takes the next numbers that day, before it is installed anywhere. After that a number never changes. 14 goes first because it waits for no answer of the owner: then the problems are 37, and #44 and 9 are 38, 39 and 40.

### Nobody loses a function

The owner's rule for the whole product, and for each piece on the day it enters: what one piece takes away and a later one gives back is missing in between. So **a function moves with the piece that takes its page away**. This was gone through again on 2026-12-26, piece by piece, after the review of piece 0. The order does not change. Two pieces have grown: 0 takes «Mi organización» to the previous Piezas and puts Plane, the mail and the passwords in Menú completo, and 1 keeps the two long guides, the search of people and the map of the applications, that Ayuda had left out.

For the pieces that are not cut yet it has been done in the proposal: what each previous page showed and let do was written down, line by line, and what was missing was given back. What was left out on purpose is in the table, after «Out»: when its piece is reviewed, that is what the owner has to agree with.

| Piece | What it takes away | Where it is from that same day |
|---|---|---|
| **0** | The previous Inicio | «Te toca hoy», the notices, the conversations and the figures of the departments: rows of Inicio. «Mi organización»: Piezas, `?vista=equipo`. «Tus clientes»: Clientes. «Accesos rápidos» and «Tus aplicaciones»: the menu and Menú completo. The signals lead to Resumen, which is the second entry of Paid Media until 5 and 6 are both in. Whoever has not joined their account of Plane still gets the conversations and the notices of their agents. The two written guides say where each block is now |
| **0** | The previous Clientes | The new one: its figures, its periods, its applications, and Plan already filtered by that client |
| **1** | Guías, Noticias, Incidencias | Ayuda: the videos and the written guides, the news, and telling, reading and sharing a problem, with who may do it. The map «Cómo se conecta» opens inside, whole and in words. `?tipo=` and the `#` of before still open the same thing. The search box finds the three pages, and the map, by the names they had. Out: the drawing of the map, wider than any panel, and two recordings of the previous interface, whose addresses lead to the answer that took their place |
| **9** | Bandeja leaves Menú completo | Inicio, since piece 0: the conversations open in Recepción, with who sent them on and the client they propose, and the tabs count what has not come. What is read here for the first time is its old addresses (`?ver=todo`, `#ha-entrado`, `#en-mis-piezas`, `#avisos`), which open their part of Inicio. Its rows have been gone through as each role. Out: how many pieces wait for a review, for whoever sees Estudio and may not approve, which is in the column of Piezas. Its page stays at its address until 8 |
| **3** | The previous Administración and Mi perfil | The new ones: who has not come in yet and sending the mail again, the invitations, the permissions by person, role and agent, the record of changes, and the order of the menu. Out: saving several permissions at once (each one is saved alone, and has «Deshacer»), all the roles in one table, the drawing of the menu of another role, said now in words, and the blocks of Inicio, below. «Tu empresa», in Ajustes, comes with 13, and the last day of somebody who leaves, when a server keeps it |
| **4** | The previous look inside the tools | The same tool in the same frame, for the two ways a tool has of asking for it (`mount.js` and `/_shell/v1/shell.js`). The mode, the name and signing out: the menu of the person. The theme: Mi perfil. The drawer of the phone: the rows above and the bar below. If the menu cannot be read, the tool goes on and «Reintentar» asks for it again. Out: nothing |
| **7** | The previous Webs and the guest's page | The new ones. A slow website no longer makes the whole page wait. Who decided a version is still said by its identifier, because the server gives no name. Out: the guide of how to read a project, for a guest who has none |
| **5** | The previous Piezas | The new one has the three views (the steps, «Mi organización» and «Rendimiento creativo») and the same addresses, with their filters. Whoever has only `paid` sees the ones to publish and nothing else. Out: the four columns, now four steps with their number, and the question before approving several. Not there until Plane or the server gives them: the image of a piece, its version, its unread messages, «Pedir cambios», undoing, and knowing beforehand who may approve. The page learns it from the answer. The signal «Listas para publicar» still leads to Resumen: it changes with 6 |
| **6** | The previous Resultados and Plan, and Resumen | Only when 5 is in. Whoever has only `paid` opens Piezas with «Listas para publicar» alone and Resultados with the figures, the alerts and the offers alone. If 6 goes before 5, Resumen stays, and so does its entry in the menu. Out: choosing dates in the alerts, which are those of now, the three areas of Plan at once, now one tab for each, and grouping by brand or model, now a filter. The dates of each step and the people of a campaign are invented in the proposal, and do not enter |
| **8** | Bandeja, Aplicaciones, Galería, «Cómo se conecta» | Since 0 and 1: Inicio, the applications and the map in Ayuda, and Menú completo with the tools, why there are none and who gives them. From this day their addresses lead there. `/next/conectar/` stays where it is |

**Two things have no new place, because the design leaves them out.** They are said here so that the owner sees them before the yes to piece 0:

- **Choosing the blocks of Inicio.** Inicio is one list. In Mi vista a person still orders their menu. What they had chosen for Inicio is kept, and is not drawn.
- **The areas of the menu.** An installation can name areas (`areas`, in its `roles.json`) that used to group the menu. The menu is now six entries in the order of each role, and Menú completo has three groups: pages, applications and tools. The areas are still accepted, and are not drawn.

**How it is checked.** `tests/served-pages.test.mjs`, new in 0, looks at the pages that the build really writes, with Plane and without it. A script that no page loads, a page that is written and not served, or a test about one of those, makes it fail unless it is in its list of what leaves in 8. `tests/work-journeys.test.mjs` follows every link of Inicio in the two browsers.

### What each piece carries, and its tests

The exact list is [`tools/pieces/pieces.json`](../tools/pieces/pieces.json). Every file of the proposal has an owner there, and the command stops at one that has none. Names without a folder are in `public/_frame/v1`, and the tests in `tests`.

| Piece | Its files | Its tests |
|---|---|---|
| **0** | In three commits, to be read in this order. **The frame:** `src/person-menu.mjs`, `src/frame-person.mjs`, `src/render-layout.mjs`, `work-frame`, `work-controls`, `work.css`, `all`, and the two free libraries that draw it, `lit-html` and Basecoat, through `src/frame-libraries.mjs`. **Inicio:** `home-*`, `work-actions`, `work-dates`, and the contract `oiksys-work-v1.md` with only what exists. **Clientes:** `clients-*` | `person-menu`, `work-frame`, `work-bars`, `together`, `frame-*`; `home-model`, `home-state`, `work-home`, `work-workshop`; `clients-state`, `work-clients`, `work-phone`. For the three: `served-pages`, `work-journeys` and `work-silences` |
| **1** | `help-*`, `es-help`, `src/render-help.mjs`, the map in words (`src/render-architecture.mjs`), and where the old addresses lead (`src/frame-entry.mjs`) | `help-state`, `help-news`, `help-problems`, `work-help`, `work-rows`, `pressed-answers`, `architecture`, `frame-search`, `frame-dev-news`, `frame-issues-page`, `frame-sheets`, `frame-first-day` |
| **10** | `client-words`, which changes the word and what agrees with it, the marks it needs in the text files, the icons of `src/icons.mjs`, and what the installation may say (`installation-vocabulary.md`). Administración keeps «cliente» until 3 | `installation-vocabulary` |
| **9** | `todo-edit`, and the parts of Inicio and Clientes that put off, finish, pass on and take back | Its part of `home-model`, `home-state`, `work-home`, `work-workshop`, `work-phone` |
| **2** | `search-*`, `src/search.mjs`, `oiksys-busqueda-v1.md` | `search`, `frame-search` |
| **3** | `admin-*`, `profile-*`, `modulos/equipo/web`, and which roles an application admits (`src/permissions.mjs`, `oiksys-permisos-v1.md`) | `admin-model`, `admin-state`, `frame-permissions`, `frame-role`, `frame-views`, `profile-*` |
| **4** | `bridge`, `mount`, `public/_shell/v1/shell.js`, `src/frame-first-paint.*`, `oiksys-shell-v1.md` | `work-modules`, `frame-bridge`, `frame-chrome`, `frame-contract`, `tool-frame-look`, `standalone-application` |
| **11** | `devkit/modules/application.mjs`, `oiksys-modulo-v1.md`, and the rows and blocks of applications in Inicio and Clientes | `installed-home`, and its part of `home-*` and `installed-application` |
| **12** | `deploy/clinic`, `deploy/workshop/cut`, `deploy/calendar.mjs`, `deploy/example/busy-day.mjs` | `work-clinic`, `example-calendar`, `work-demo-data`, `work-tool` |
| **5** | `pieces-*`, `piece-sheet`, `org-model` | `pieces-state`, `work-pieces`, `home-panel` |
| **6** | `results-*`, `plan-*` | `results-*`, `frame-plan*` |
| **7** | `webs-*`, `guest*`, `src/render-webs-page.mjs`, `src/render-frame-guest.mjs` | `webs-example`, `webs-ui`, `frame-webs-writes` |
| **13** | `company-*`, `src/render-company.mjs`, `oiksys-company-v1.md` | `company-*` |
| **14** | The files of #83 and of `problems-server`. They get their place in the list when the next version is published | `problems-state`, `work-problems` |

`english`, `pages`, `frame-pages`, `frame-semantics`, `openapi-bff` and `undefined-names` run with every piece. The last one finds a name that the code uses and nobody declares: what a cut leaves behind when it separates two parts. It has already found one, in Clientes.

**Rules that go together.** Leaving, coming back after a minute and changing account are one behaviour in five files (`session`, `work-frame`, `shell`, `mount`, `bridge`), with `frame-session` and `work-modules`. A piece that changes one of them reads the five.

### What changed from the first version of this section

| Before | Now | Why |
|---|---|---|
| Eight pieces | Fourteen, and a change of names before them | The screens brought things that were in no piece: the company's words (10), what an application puts in the pages (11), the examples (12), «Tu empresa» (13) and telling a problem without Incidencias (14) |
| 0 included «Más tarde», «Hecho» and the rest, simulated | 0 has only what a server answers today | «Más tarde» and the to-dos touch 30 files and need their server: they are piece 9 |
| 0 was pull request 22 | They are not the same | [Below](#piece-0-and-pull-request-22) |
| 1 was «Ayuda and Todo, complete» | Menú is complete in 0 | The server writes it whole for each person, so there was nothing to add later |
| Search and keys | Search | The keys came with the frame, in 0 |
| Each old page goes with its piece | Bandeja, Aplicaciones, Galería and «Cómo se conecta» go in 8 | The proposal still writes them, and only took them out of the menu. Bandeja is in Menú until 9 |
| Sign-in and the error pages in 7 | Sign-in is in 0. The error pages stay as they are | The proposal changes six lines of the first and nothing of the second |

**Why 0 is not smaller.** The frame alone would need the previous Inicio and Clientes adapted to it, with their tests, to throw them away in the next piece. So it is joined whole and read in three parts: the frame (45 files of code, +2,343 −539, of which 725 are style), Inicio (20 files, +1,300 −150, with what the previous one had and goes to other pages) and Clientes (8 files, +681 −413). A fourth commit corrects what its first review found.

### On the side of the server

At the same time, because it touches other files.

| | What | State | Size | Before |
|---|---|---|---|---|
| **S1** | The installer gives the team «see the clients», and asks for the owner's name. Without it, whoever registers the first client reads that it does not exist | Written in `JorgeMP-3/installed` (`8265eb8`). It is a default permission: the owner confirms it | 8 files, +55 −16 | 0, in a new installation |
| **S2** | «Más tarde» and the to-dos, kept in the portal | [#44](https://github.com/JorgeMP-3/oiksys/pull/44). What it lacks, «Ver lo hecho» and who finished each one, comes from `JorgeMP-3/installed` inside the second commit of 9, with migration 39: it has not been reviewed before. #44 has the server of both: with only «Más tarde», the addresses of the to-dos are there and no page uses them. **#44 and 9 are installed together:** a to-do that is finished between one and the other would never say who finished it | #44: 28 files, +1,341 | 9 |
| **S3** | [**An application in a real installation**](#an-application-in-a-real-installation) | Done: [#76](https://github.com/JorgeMP-3/oiksys/pull/76), in `integration` since 2026-12-26 (`ae0ff8b`) | 20 files, +1,229 −16 | 11 and 12, which no longer wait for anything of the server |
| **S4** | Reading the image of a piece and whether this person may approve it. Also the identifier and the version of the tasks and notices of Plane | Not started. The additions to Plane are in another repository | Medium | 5, and the tasks of Plane in 9 |
| **S5** | «Tu empresa»: keep the name, the logo, the colours and the menus, with their versions, and every page reading them | Ready, and reviewed: [#79](https://github.com/JorgeMP-3/oiksys/pull/79) (`1c298dd`), with its contract. Not joined | 21 files, +1,406 −5 | 13 |
| **S6** | Telling a problem in a company without Incidencias: keep it, and decide who receives it | Ready, and reviewed: `JorgeMP-3/problems-server` (`a68ad7c`), with its contract, `oiksys-problems-v1.md`. Its page is [#83](https://github.com/JorgeMP-3/oiksys/pull/83). Not joined | One migration, and its number is [decided the day it is joined](#the-pieces-in-the-order-they-are-joined) | 14 |
| **S7** | Writing in Plane: «Hecho», «Asignar», «Pedir cambios», «Visto» | Waits for [decision 2](#8-what-the-owner-decides-and-what-is-least-certain) | Large | After 9 and 5 |

S7 is the only one that writes in Plane. Two things are not taken for granted until the owner answers: writing in Plane, and the to-dos of OikSys ([section 8](#8-what-the-owner-decides-and-what-is-least-certain)).

#### An application in a real installation

Until 2026-12-26 an application only opened in the example. Now `oiksys add-app` puts one in the installed server and `remove-app` takes it out ([how](install.md#install-a-reviewed-application)): the proxy asks the portal who it is before the page and the API, and the application runs in its own container, with its own network, data and credential. It touches no file of the interface.

For the pieces it means two things. 11 can be tried with an application installed for real, and not only with those of the example. And the rehearsal of the installed server (`deploy/server/test/accounts.mjs`, also with `--applications`) goes through the menu, the person's name and Administración, and `pnpm test` does not run it: **0 and 3 change what it looks for, so each one carries its lines**, and the rehearsal is run with each of them before it is joined.

### What is not joined

**Never.** They serve to try the proposal, not the product: the strip of choices (`deploy/choices`), its pictures, `deploy/example/help-data.mjs`, `deploy/example/local-desks.mjs`, `tests/work-example.test.mjs`, and this plan, which is joined with its own pull request.

**Not yet,** because it is simulated or has no server. The cut has left it out of 0 and 1:

- the dots, and every button that explains why it does not work;
- in 0: «Más tarde», «Hecho», «Asignar», the to-dos, the rows of applications with what they say of the ones that do not fit or come badly, and the pieces a person is making;
- in 0 and 1: the guides «La interfaz nueva» and «Tu primer día» say only what is true with each of them. A later piece that moves something changes its line there;
- in 1: telling a problem in a company without Incidencias, the answers to a problem and marking it as solved. They come with 14;
- in 7: «Pedir cambios» on a website, which the server does not keep yet;
- 13 and 14: everything, until the next version of the proposal is published. The page of this one has no server behind.

**Found on the way.** To put right in the proposal or when its piece is cut:

| What | Where | Piece |
|---|---|---|
| An application that does not answer covers the whole of Inicio for up to 15 seconds when somebody comes back after a minute. With piece 0 it can happen with any source that hangs | `look`, in `home-state.js` and `work-frame.js` | 0 |
| The proposal waits for a `can` in each piece to offer «Revisar», and Plane does not send it: in a real company nobody could approve. Piece 0 asks for the permission the server already knows | `pieceRows`, in `home-model.js` | 5 and S4 |
| «Tu empresa» is offered in installations that have no server for it | `src/person-menu.mjs` | 13. Done in `installed` (`49f0bc9`) |
| How many rows of applications Inicio draws at once is a choice: 100 now, 200 before. It was measured on 2026-12-26 and the result was not clear ([the contract of the proposal](contracts/oiksys-work-v1.md)). What does not fit, or has come badly, is said above the list | `home-model.js` | 11 |
| When the server is slow, a page came without the tools and did not say so, and on coming back to the tab it loaded itself again | `preferences` in `src/person-menu.mjs`, `renew` in `work-frame.js` | 0, done, and in the proposal (`ee689a1`) |
| Each page asks the database 14 things, where it asked 7: the server now writes it for the person. In the example each one costs milliseconds, because its database runs inside the same program. In a real PostgreSQL it has not been measured | `src/frame-person.mjs` | 0 |
| The previous module of the permissions is served by the proxy, at `/equipo/`. In an installation that has it, 3 needs that address to go to the portal, and `/api/equipo/` to stay in the module | The proxy of that installation | 3 |
| The page of a module has to be served with `Cache-Control: private, no-store`. Without it, in Chromium, going back after signing out shows the page that was kept. The example does it, and the contract asks for it since 4. The modules that are in other repositories have not been looked at | `oiksys-frame-v1.md` | 4 |
| The box found the people only at the address of the to-dos, which a company with Plane does not have: there, nobody was found. Now they come from the answer of Piezas, with one read for both | `search-more.js` | 2, done. The proposal still has it |
| Until 6, «Paid Media» finds Resumen. Then its former name goes to Resultados (`also`, in `es.js`) | `es.js` | 6 |
| Half of `shell.js` is used by nobody after 4, and its first comment says what it no longer does | `public/_frame/v1/shell.js` | 8 |
| The pictures of the example weigh 4.7 MB since `4f1a3d7`. They were 0.3 MB, at the same size in pixels | `deploy/pieces` | 5 |

### Piece 0 and pull request 22

They do not coincide. Both have the frame, Inicio, Clientes and Menú. But #22 (`79639d5`, 138 files, +6,944 −1,696) still carries what serves to try the proposal: the strip of choices, the buttons that explain why they do not work, the to-dos of the example and the pictures of pieces. And it lacks what the proposal has corrected since: the keyboard of an iPhone over what is being written, the list of Clientes that says what waits, the page that loaded itself again with a slow server, and the new clients of the example. **Recommended:** #22 takes the content of piece 0 and keeps its number and its conversation.

### To read and try the first two

In the branch of the piece: `pnpm install --frozen-lockfile`, `pnpm build`, and `pnpm start` for the agency (<http://localhost:4393/>) or `pnpm start:workshop` for the company without Plane (<http://localhost:4394/>). `?rol=studio`, `?rol=paid` or `?rol=carpentry` after `/next/` changes who is looking.

| | Piece 0 | Piece 1 |
|---|---|---|
| Read | Its three commits, in order. Each message says where to start | Its commit, from `help-model.js` |
| In the agency | Approve a piece from Inicio. Open a client, and go back with the browser. Open Menú, and Plan or Webs from it: the same frame around the page of before | Open Ayuda, find a guide, tell a problem and see it in the list. Open `/next/noticias/`: it leads to Ayuda |
| In the workshop | Nothing names Plane. The owner creates a client and opens it | Ayuda has its guides, and no «Contar un problema» |
| Must not be found | A button that does nothing, a dotted one, «Más tarde», «Tu empresa» | Guías, Noticias or Incidencias in Menú |

### How the branches are made

```sh
git fetch
node tools/pieces/pieces.mjs list            # what each piece weighs, and what is nobody's
node tools/pieces/pieces.mjs cut --push      # makes every branch again from the last proposal
node tools/pieces/pieces.mjs start 10        # opens the branch of the next piece
```

`cut` takes any revision of the proposal. It keeps what each branch has decided, adds what the proposal has changed since, and stops where both have changed the same lines. Then somebody settles only those files, and gives the same order again. The first time it was used in earnest, on 2026-12-26, the proposal had changed 28 files: 11 had to be settled for the two branches. The second time, `integration` had moved too, and there were 14. After that, between three and twelve each time. When `integration` changed the names of 454 files, some sixty had to be settled, until the command learnt to read the old names of a piece as the new ones. The last time, with the branches that give back what the previous pages did, it was 45: almost all of them lines where the proposal adds, in the same place, something of a later piece. **What joins by itself has to be read too.** That time three things had gone to a piece that was not theirs. How it works: [`tools/pieces/README.md`](../tools/pieces/README.md).

### Checks that are the same for every piece

| What | How it is known |
|---|---|
| Everything in its place | The title and the main button have the same coordinates on every page, at 1440, 1024 and 390 px. Today the title has six heights |
| It does not blink | Menu, search and the person's name are in the first paint of every page. Administración enters in piece 3 and the tools in piece 4: until then they are the exception |
| Nothing is left behind | After signing out, with another account, or when a permission is taken away, nothing that is no longer theirs is in the first image, also on going back. With personal views and with the pages of the tools too. Another person, a closed session and going back: never, not even while the server answers. The same person, back in their tab after more than a minute out of sight: the frame, and nothing else until it has been read again. Before a minute: what they had in front, put right when it has been read |
| The menu tells the truth | For each role, for somebody without a role and for a person with only one permission: every entry opens, and what Administración has closed is not there |
| Nothing jumps | Layout shift (CLS) of 0.1 or less on every page. Today Inicio has 0.32 on the computer and 0.43 on the phone ([how](#how-it-was-measured)) |
| What waits, in sight | The first row with its verb is seen without moving the page at 390 × 844 |
| The two companies | The workshop never names what it does not have |
| Few kinds of text | At most five sizes and three weights on a screen. Today Inicio has 10 and 7 |
| It fails well | No permission, permission lost half way, changed before, no answer, answer unknown: each one seen on the screen, with the row in its place |
| Without a mouse | The whole journey with the keyboard. The focus goes to the next row when one goes away. Contrast in light and dark, with today's test and [axe-core](https://github.com/dequelabs/axe-core), free, for the rest |
| The two families of browser | Chromium and WebKit, the engine of Safari. Both run in the container with Playwright. It is not an iPhone: that is tried by the owner |
| The menu is right | [The five precautions of GitLab](interface-research.md#3-the-frame-and-the-navigation): the daily entry of each role is there, the change is explained once in Inicio, Todo has everything, groups have titles, and the settings are where they were looked for |

Each piece is reviewed by an agent of another program, and used by one that has not written it, in the two companies.

## 7. What it needs from the other stages

| Dependency | What | Why |
|---|---|---|
| **Design** | The previous interface goes before the frame is touched: **done**. The tools take their `--ox-*` values from `/_shell/v1/shell.css`: that source has to stay until piece 4 | The same files |
| **Installation settings** | Roles, sections, areas and names from the installation: **done**, in `integration` ([#11](https://github.com/JorgeMP-3/oiksys/pull/11)). What is new is an ordered `menu` in each role, where `clients` and the tools can be, and refusing at the start a list that names what does not exist | Section 2 |
| | The list of what a person may open, made by the server with the levels of that moment | [Section 2](#what-may-go-in-a-persons-menu) |
| | What is installed, said by the server. [#14](https://github.com/JorgeMP-3/oiksys/pull/14) says it of Plane, mail and passwords | Not guessing it from an error |
| | [Directory read access](contracts/oiksys-permisos-v1.md#client-directory) (`clientes · leer`) for companies with or without Plane | Clientes is for every company |
| | Views without Plane. #14 does not offer them | So that there too each person can arrange their menu. Until then it is that of the role |
| **Live services** | A real Plane, to approve for real. HTTPS, to put it on the screen of an iPhone | The proposal does not need it |
| **Manifest** | The [application contract](contracts/oiksys-modulo-v1.md#installation-applications) reserves entries for Inicio, client pages and search. Consuming them in the frame is a separate change | Avoid hard-coding every integration |
| **Optional services** | Show «Clasificar», «Visto» and «Contar un problema» only with an authorised service behind each action | The [product decision](plan.md#applications-and-integrations) determines which services to support |
| Outside this repository | The additions to Plane: to read, for [S4](#on-the-side-of-the-server); to write, for S7 | They are asked for apart |

## 8. What the owner decides, and what is least certain

### What only the owner decides

| | Options | Recommended |
|---|---|---|
| **1. Whether a piece is seen in OikSys before approving it** | **a)** No: it is approved by its name, as today, and seen in Plane. **b)** Yes, and it says beforehand if you may not approve it. It only reads. It needs work in the additions to Plane, which are in another repository | **b**, and first. It does not depend on the next one |
| **2. Whether OikSys writes in Plane more than the approval of formats** | **a)** No: the rest opens Plane, as today. **b)** Yes, with the person's permission: «Hecho», «Asignar», «Pedir cambios», «Visto». It needs work in the same additions, probably a new permission, and that each person signs in again once. **c)** A mark of its own in OikSys, without telling Plane | **b**, starting with «Hecho». **c** is the cheapest and the worst: there would be two truths about the same task |
| **3. What a company without Plane has to do in Inicio** | **a)** Nothing: its clients and tools. **b)** A short to-do list of OikSys (what, who, for when, of which client, done), as an application that is installed or not. **c)** Connecting another free task manager | **b**, kept that short. **c** later, for whoever asks: it is another program to install and look after |
| **4. What each role sees** | The table of [section 2](#what-each-role-sees) | To correct it with whoever knows the team, and again after the first week of real use |

The rest is chosen by trying the proposal: the type, the button on the phone, and whether Inicio and Clientes are what was expected.

### What is least certain

1. **The menus of section 2.** They come from the permissions of each role, not from seeing anybody work. An hour beside two people would correct them. The method is already there: change the table, not the program.
2. **Whether «Te toca» and «Ha llegado» are understood as different things.** It is seen in five minutes with the proposal in somebody's hand.
3. **What it costs in Plane.** Its additions are not here and have not been read. That writing needs a permission of its own and signing in again is an assumption.
4. **Whether the page of a client is enough in the workshop.** Today a client there is only a name. With the to-dos and the tool it has something, but it was not made for that.
5. **The iPhone.** Everything was tried with the engine of Safari on Linux, never on the telephone.

### How it was measured

The plan's own checks used invented data in a disposable container on 2026-12-25. They measured what appeared and what moved. The startup times in section 4 come from a separate review.

- **The first image and the jumps:** `integration` at `c6f70c3`, theme `oiksys`, signed in as the person of Paid Media, at 1440 × 900 and 390 × 844. Each page five times, coming from Mi perfil, and the middle value. The first image is what the first `requestAnimationFrame` with a menu in the document sees. The jumps are the sum of `layout-shift`, which only Chromium gives.
- **The menu of the server:** the same commit with a change that was not kept. It asked the portal itself for the session, the roles and the tools, so its cost is not that of the real one, and it took the levels from `roles.json`, so it does not prove the list of section 2. Personal views, the tool pages and Administración were not tried.
- **The selection that is lost, the approval of three formats, creating a client and a problem:** by hand, with Playwright, in the example.
- **The three ways of drawing:** 30 rows, two selected, one open with a text and something unfolded. An answer arrives with a new row above, one less and one changed, and two more letters are typed. Chromium and WebKit give the same. Lines without blanks or comments, all three written by the same hand. `lit-html` 3.3.1, licence BSD-3-Clause.
- **What the server can do:** read in the routes, the contracts and the tools of the connector, on `integration` at `24b9278`, `JorgeMP-3/one-interface` at `13fdee6` and #14 at `a7bd0e2`. The additions to Plane have not been read.
- The kit and Basecoat figures come from the [comparison at `6b850d8`](https://github.com/JorgeMP-3/oiksys/blob/6b850d8c201164aecd3b76dda865f75f7b324020/docs/interface-foundation.md) and its [second review](https://github.com/JorgeMP-3/oiksys/tree/2e4a46d6a9fcd718398b7ab820e3e76579d8ac63/review/pr-4/round-2).
