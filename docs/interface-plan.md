# The plan of the interface

Written on 2026-12-25. It says which screens OikSys will have, what each one does, what is behind each button, and how to build it. It is for whoever builds **the proposal** the owner is going to try, and then the application. **Nothing here is built, and nothing beyond the proposal is built until the owner says yes to it.**

It is stage 4 of [the general plan](plan.md). It rests on [the research](interface-research.md) (why) and on [the comparison of technical bases](interface-foundation.md) (with what), and does not repeat them.

**In short**

- **From 22 entries to six and «Todo»** (*everything*). Bandeja goes into Inicio, Resumen into Resultados and Piezas, and the rest into Todo and Ayuda. What a company has not installed does not appear.
- **An application shows itself in three places:** a row in Inicio when it needs somebody, a block in the page of a client, and an entry in Todo. That is what makes the same screens serve an agency and a workshop.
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
- **People can still arrange their own**, with [`oiksys-views.v1`](contracts/oiksys-views-v1.md), which is built. The order it promises stays: the person's view, the one of their role, the one of the installation, and the built-in one. Only the last changes: today it shows everything, and it will show the `menu` of the role. Two things of the contract change with it: `clients` becomes an entry that can be ordered, and the blocks of Inicio go, because Inicio becomes one list.

### Where each of the 22 ends

| # | Today | Ends in | What happens to it |
|---:|---|---|---|
| 1 | Inicio | **Inicio** | It becomes one list. The date in large letters, the card of one application, the five figures and «Accesos rápidos» go. «Tus clientes» is Clientes |
| 2 | Bandeja | Inicio, view «Ha llegado» | They already show the same notices and figures, from the same reads |
| 3 | Plan | **Plan** | Stays, only with Plane |
| 4 | Clientes | **Clientes** | Stays, and becomes the page where every application puts its part of a client |
| 5 | Piezas | **Piezas** | Stays, only with Plane |
| 6 | Webs | **Webs** | Stays where it is installed |
| 7 | Plane | Todo, and «Abrir en Plane» in each row | It is another application, not a page |
| 8 | Resumen | Resultados and Piezas | Its four blocks already have a place: «Listas para publicar» is the last column of Piezas, and the figures, the alerts and the offers are Resultados |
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
| 19 | Incidencias | Ayuda, «Contar un problema» | Only when it is installed. What a person reported is followed there |
| 20 | Cómo se conecta | Ayuda | Last, for whoever is curious or administers |
| 21 | Administración | **Administración** | Stays |
| 22 | Mi perfil | Under the person's name | |

No address is lost: the ones that go lead to their new place with their filters, as the table of `src/frame-pages.mjs` does today with the older ones.

### The three places of an application

What a company adds later, made by whoever, does not ask for a new screen. It shows in:

1. **A row in Inicio**, when it needs somebody.
2. **A block in the page of a client**, if it knows something about that client.
3. **An entry in Todo**, and in the menu of the roles the company says.

Its actions also go in the search box (`⌘K`). This is what has to be easy to declare in stage 5, and it is why nothing that comes later (Recepción, agents, a CRM) makes the map wrong.

## 3. The actions and what is behind them

### Four kinds of row, four verbs

Today Bandeja and Inicio mix things that are not the same, and only read. A single button would say something false about most of them.

| Kind | Example | Verb | What it does, and for whom | Who can |
|---|---|---|---|---|
| **Notice** | Somebody mentioned you. An agent finished | «Visto» | It leaves my list. Nobody else sees a change | Whoever received it |
| **Decision** | A piece waits for your review. A conversation without a client | Its own: «Revisar», «Clasificar» | It decides, for everybody | Whoever was asked and still has the permission |
| **Work** | A task with a date | «Hecho» | It ends, for the whole team | Whoever can edit it where it lives |
| **Signal** | Three ads need a look. An offer expired and its ads go on | «Ver» | It opens the list. The row goes when its cause ends, and nobody marks it | Whoever can see that list |

«Más tarde» (*later*) serves for the first three and is personal: it hides the row for me until a day. It never means that something is done.

**If it cannot be saved.** Nothing disappears before the server says yes. The row stays, with the reason beside it:

| What happened | What it says | What it offers |
|---|---|---|
| No permission | The verb was not there | «Abrir», if they may see it |
| Somebody changed it before | «Luis lo ha cambiado antes», and the row as it is now | The verb again, if it still applies |
| The source does not answer | «No se ha guardado» | «Reintentar» |
| The answer never came | «No se sabe si se ha guardado» | «Comprobar», which reads again. It never sends twice |
| The company has no such application | Nothing. It is not mentioned | – |

### What each button needs

Four levels, and the owner should see which one each button has:

- **Today**: the server of this repository does it.
- **With its application**: the route is written in a contract, and answers when the application is installed. In this repository only the example simulates it.
- **New in OikSys**: a table or a route of the portal. It works in any company.
- **New in Plane too**: besides, a route in the connector, and a change in the additions to Plane, which are not in this repository. Today the portal's permission over Plane is read-only, except to approve formats. Each person has to sign in again once to give the new one.

| Screen | Button | Main one? | Level | What is behind, or what is missing |
|---|---|---|---|---|
| **Inicio** | «Revisar» → «Aprobar» a format | In the panel | **Today** | `POST /api/sections/studio/format-approvals`. It asks for confirmation, checks the version and refuses the author's own |
| | «Ver», «Abrir en Plane» | | **Today** | Links |
| | «Visto» on an agent's notice | | With its application | `POST /api/agentes/v2/notices/<id>/read` |
| | «Clasificar» a conversation | | With its application | It opens the item in Recepción. Without it, in Plane |
| | «Más tarde» | | New in OikSys | One table: person, source, row, until when |
| | «Nuevo pendiente» and «Hecho» on it | In a company without Plane | New in OikSys | A small to-do list, as an application. [Decision 2](#8-what-the-owner-decides-and-what-is-least-certain) |
| | «Hecho», «Asignar» on a task | In the panel | New in Plane too | The connector already does both for agents (`update_work_item`), not for the portal |
| | «Visto» on a notice of Plane | | New in Plane too | |
| | «Pedir cambios» on a piece | | New in Plane too | The connector already does it for videos, for agents (`decide_work_item_video_review`) |
| **Clientes** | «Nuevo cliente» | Yes, for whoever administers | **Today** | `POST /api/admin/client-registry` |
| | «Cambiar nombre», «Archivar» | | **Today** | `PATCH`, with the version read: if somebody changed it before, it says so |
| | Period, filter, open each block | | **Today** | Reads |
| | «Quién lo ve» | | **Today** | A link to the permissions of Administración |
| **Piezas** | «Aprobar», one or several | In the panel, and in the bar of the selection | **Today** | Up to 20. Each one is checked apart, and some can fail |
| | See the piece before approving | | New in Plane too | **Today one approves by the name.** The answer brings no image and does not say beforehand which ones you may not approve |
| **Plan** | «Abrir en Plane» | No main one | **Today** | Creating campaigns stays in Plane |
| **Resultados** | Period and project, applied when chosen. «Imprimir» | No main one | **Today** | `frame.css` already prepares the paper |
| **Webs** | «Añadir web», «Publicar versión», «Comparar», «Decidir» | Yes | **Today** | `/api/webs`, by permission |
| **Todo** | Open. «Crear una herramienta» | Yes, outline | **Today** | It opens the kit's guide. Publishing without copying files is stage 5 |
| **Ayuda** | «Contar un problema» | Yes | With its application | `POST /api/issues/create`. Without Incidencias it is not shown |
| **Administración** | «Invitar» | Yes | **Today** | If the company connects its accounts to send invitations. Roles, permissions, clients and the record of changes, too |
| **Mi perfil** | Save each block | One per block | **Today** | |

**Where a page has no main button, it has none.** It is not filled with something invented: Plan and Resultados are for reading.

**The order of what is missing**, by what it gives for what it costs:

1. **Seeing the piece before approving it**, and knowing beforehand if you may. Approving by the name is the weakest point of the only decision OikSys takes today.
2. **«Más tarde»**. Small, and it serves every company and every source.
3. **«Hecho» on a task.** It is what makes Inicio save a trip. «Asignar» comes with the same permission.
4. **The to-do list of a company without Plane.**
5. «Pedir cambios», and «Visto» on Plane's notices.

Points 1, 3 and 5 share the same work in the connector and in Plane, so they are asked for once ([decision 1](#8-what-the-owner-decides-and-what-is-least-certain)).

## 4. The technical base

[The comparison](interface-foundation.md) measures six ways and recommends one. This section says what the plan takes from it, where it goes further and what would change it. The owner does not need to choose here: it is tried in the proposal and decided with what comes out.

### What is proposed

| Part | With what | Why |
|---|---|---|
| **Pages and addresses** | As today: each page is a document of the server, with ordinary links | Refreshing, going back, bookmarks and permissions already work. The seven destinations outside the frame would stay outside with any other base |
| **The frame**: menu, name, search, title and main button | HTML written by the server for that person | So that it is there from the first instant and never blinks |
| **The working area of a page**: list, panel, menus, dialogs | React with the controls of the kit (`devkit/ui`), starting with Inicio and Clientes. It is option C of the comparison | The kit already has the menu, the dialog and the rest, on free pieces (Radix). Tools use it, and Anuncios and CRM used its predecessor |
| **Pages for reading and simple forms**: Ayuda, Todo, sign-in, the guest's page | HTML and the browser's own controls | They need nothing else |

**The menu, written by the server.** Today each click deletes the menu, the search box and the name, and draws them again after several reads. The server already checks the person before giving each page (`authenticated` in `src/server.mjs`), and the function that decides the menu (`menu-model.js`) already works without a browser. It was tried in a throwaway copy, with some 25 lines: the first image of each page had the 20 links, the name and the search box, in Chromium and in WebKit, where today it has none. Nothing is kept in the browser, so there is nothing to delete on signing out: with another account, and on going back, nothing of the previous person was seen. Optional reads (tools, personal view) get a time limit, and without them the menu comes out with the rest.

With at most nine entries the menu does not need to scroll, so there is no position to remember.

**The title and the actions, declared.** Each page says its title, main action, other actions, views and filters. The frame draws the band, and the page only answers to its actions. It is one list of actions for the button, the row, `⌘K` and the list of keys, each with its permission. A tool will declare the same in stage 5.

**One look.** Before putting the kit in the portal, its colours, type, corners and sizes have to be those of the frame. Today they are of the previous look (Rubik and yellow). `src/frame-first-paint.css` already translates 43 values; sizes, touch heights and corners are missing. It is done once and also changes the tools.

### Why the kit, and not our own controls

The review measured the same list by hand and with the kit: 133 lines of page each. The difference is the 72 lines of a menu that would be ours, and that there would be two sets of controls that behave differently. What weighs most here is not the lines. **The aim of OikSys is that anybody makes applications for it with the kit**, and a kit the portal itself does not use falls behind: it has already happened, with its previous look.

What the plan rules out is going on drawing by hand where people write:

- **It already fails today.** In Piezas, with three formats selected, pressing «Ver más» in another column loses the selection, because the page draws everything again.
- **A test says why.** The same small screen (a list, a selection, a panel with a half written text) receives an answer from the server while the person writes:

| How it is drawn | Lines | What is left |
|---|---:|---|
| By hand, everything again | 19 | The text stays, but the cursor, what was unfolded and the place in the list are lost, and what is typed next goes nowhere |
| By hand, piece by piece | 39 | Everything |
| With `lit-html` (option B) | 15 | Everything |

React does what `lit-html` does. So if the kit does not pay off, **the way back is B and not A**: five files of a free library, copied as they are and without a build step, 5.7 kB compressed.

### What it costs

| | |
|---|---|
| To download | Some 110 kB compressed the first time, in the review's test. Less than the two typefaces of today (130 kB). Later it comes from the browser |
| To build | A build step for the portal (Vite, which the kit already uses), and importing `devkit/ui/src` from the same repository, without a copy |
| To correct | After «Más tarde», the kit's menu returns the focus to its button and not to the next row. The dialog needs the form of a sheet from below for the phone |
| What stays double | Button, field, dialog and table exist in HTML and in the kit. Both take their values from one file, and a test photographs them side by side |

### What is thrown away, and what stays

| Goes | Lines | Stays |
|---|---:|---|
| `inicio.js`, `inicio-view.js`, `frame.js`, `apps.js`, `new-interface.js`, `tray.js`, `clients.js`: the screens of Inicio, Bandeja and Clientes | 1,058 | What decides without drawing: 20 `*-model.js` files, 1,845 lines |
| `dept.js`, `report.js`, `pieces.js`, `plan.js`: Resumen, Resultados, Piezas and Plan, when their turn comes | 844 | All the routes and permissions of the server |
| Part of `shell.js`: the reads and the drawing of the menu | Part of 235 | `search.js`, the typefaces, the names of the values in `tokens.css` |
| The page tests of what goes, with it | – | The tests of the models and of the server |

Resumen, Aplicaciones and Galería also go as pages.

### When it is decided, and what would change it

At the end of the proposal, with Inicio and Clientes made, each drawn once, with the kit. **The kit stays if the three are true:**

1. **It leaves less code to maintain.** What was written for the kit (adapters, corrections, packaging) takes fewer lines than the controls the two pages take from it. A menu of our own is 72, counted by the review. The others are estimated, and the count says which.
2. **It works.** It passes the eleven checks of the review, in Chromium and in WebKit, and those of [section 6](#checks-that-are-the-same-for-every-piece). The eleven are of a list like that of Inicio, so they are passed with Inicio, before drawing Clientes.
3. **It is not slower.** On the owner's iPhone, from pressing an entry of the menu to being able to press a row, it is not noticeably slower than today.

If one fails, the two pages are drawn again with `lit-html`, over the same models, actions and styles, and with a menu and a sheet of our own.

**Why it is not drawn both ways.** None of the three needs a second drawing: they compare with the controls that are saved, with a list of checks and with today. The review already drew the same list by hand and with the kit, and the test above, of a smaller screen, adds `lit-html`. What stays unknown is how many lines a whole page would have with `lit-html`.

It would go to a permanent application (option D) only if people need something half written to survive a change of page. In this plan it is not needed: the panel is on the same page as the list, and a draft is kept by its page.

**What is kept apart from the first day**, so that drawing again is only drawing:

| Part | Where it goes | What it cannot have |
|---|---|---|
| What the server answers, turned into rows and blocks | `*-model.js`, as today | React, the kit, the document |
| What the person has chosen or half written: open row, selection, filter, draft | The open row and the filter, in the address. The selection and the draft, in one plain file per page | The same. The state of a component (`useState`) is only for the control itself, such as whether a menu is open |
| What a button does: its permission, its request and each way of failing | The list of actions | The same |
| Sizes, spaces and layout of the page | Classes in the style sheets of the frame, with `--ok-*` | Tailwind utilities, which stay inside the controls of the kit |
| **The drawing** | The components of the page. With the controls, all that would be written again | Requests, permissions or rules |

A test holds it: the first three run in Node without a browser and import neither React nor the kit, and the components make no request.

**Where this differs from the comparison.** There, the kit is tried on Bandeja, in third place, and compared later on a second page. Here Bandeja is a part of Inicio, so the trial comes forward to the proposal, with two pages. A library of ready-made controls without React (Basecoat, option E) is left out: it would be a third set. It would be looked at again if the kit failed because of React and not because of its controls.

## 5. The proposal

What the owner opens on a Mac and on an iPhone. It is **the real application with invented data**, not a drawing: what is liked is joined, and what is not is changed in the same files.

### What it has

| Piece | In the agency | In the workshop |
|---|---|---|
| **The frame** | OikSys and the company under it, the menu of the role, Todo, Ayuda, search, the bar of the phone, light and dark | The same, with three entries |
| **Inicio** | What waits, with tasks, pieces to review, notices and a signal. The panel to approve a piece | Its to-dos, and the notices of its agents |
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

**What was difficult in Piezas is not lost:** approving goes in the panel of Inicio, with the same server, one piece at a time. Between the two, the proposal has everything the base has to be tried with: a text half written that must survive, an edit that somebody else made first (`409`), a list of which part fails, and going back to find everything as it was.

### How each screen is

**The frame.** A rail of 224 px on the computer. On the page, a band of 56 px (title, count, search, main button) and, only where there are views or filters, another of 44. Sizes, weights and spaces are those of [section 8 of the research](interface-research.md#8-what-makes-it-look-cared-for). On the phone there is no menu button: five places at the bottom, and the band of the title with its main button on the right.

**Inicio.** Two lists, because they last differently:

- «Te toca» (*yours to do*): decisions, work and signals, in the groups «Con retraso», «Hoy», «Esta semana» and «Sin fecha». They stay until they are resolved.
- «Ha llegado» (*arrived*): notices, newest first. They stay until they are seen.

What was put off waits in a third, «Más tarde», and comes back alone on its day.

Choosing a row opens it beside the list, or as a page on the phone. In a company where nothing sends rows yet, Inicio shows its clients instead of an empty page.

**Clientes.** With a client open, the list narrows to the names and the rest is the client's page, so going from one to the next is one click. On the phone they are two pages. Each block says which application it comes from, loads alone and fails alone. A block without permission or without its application is not there.

![Clientes on the computer: the names on the left and, beside them, the open client, with a block from each application](images/interface-plan/clients-computer.png)

*Also a sketch. In the workshop the blocks are the to-dos of that client and «Lista de cortes».*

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

**The logo is not among them.** The owner has been asked apart, with the picture of [#9](https://github.com/JorgeMP-3/oiksys/pull/9), and the proposal has the form they answer. Until then, the one that is installed: the mark beside the name (`BRAND_FORM` in `src/render-frame.mjs`).

### On what it is built

- **In the files of the application**, in a branch from `integration`: `src/render-frame.mjs`, `public/_frame/v1/` and the contract `oiksys-frame-v1.md`. No second version beside it and no drawing tool.
- **With the drawing apart from the rest**, from the first page ([how](#when-it-is-decided-and-what-would-change-it)).
- **With the servers of the two examples.** What does not exist yet is answered there, in `deploy/example` and `deploy/workshop`, never in the pages. When the real route comes, the page does not change.
- **It waits for** the branch `JorgeMP-3/one-interface`, [#11](https://github.com/JorgeMP-3/oiksys/pull/11) and [#14](https://github.com/JorgeMP-3/oiksys/pull/14), which touch the same files. The logo ([#9](https://github.com/JorgeMP-3/oiksys/pull/9)) is already in `integration`. The rows, the menu and the list of actions are files without a screen and can start before.

### When it is ready to be shown

- Opened from a Mac and an iPhone, in the two companies, in light and dark, by an agent that did not build it.
- It passes the [checks that are the same for every piece](#checks-that-are-the-same-for-every-piece).
- In the agency: from opening it to having approved a piece, two presses and the confirmation. In the workshop, the word Plane does not appear.

## 6. The construction

If the owner says yes. Each piece can be used the day it is joined, and leaves the rest as it was.

| # | Piece | What a person can do at the end | Needs |
|---:|---|---|---|
| 0 | **The proposal** | Work in the frame, Inicio, Clientes and Todo, without the buttons that need something new. The [technical base](#when-it-is-decided-and-what-would-change-it) is decided here | Section 7, stages 1 and 2 |
| 1 | **Ayuda, and the entries that go** | Find everything in the new place, also from an old address | 0 |
| 2 | **Search that does things, and keys** | Do any action from `⌘K`, and switch off the keys that type | 0 |
| 3 | **Administración and Mi perfil** | Let somebody in and give them a permission from a phone | 0 |
| 4 | **The tools inside the same look** | Open a tool without noticing that the page changes hands | 0, and the kit |
| 5 | **Piezas** | Approve several, seeing what is approved | 0, and A below |
| 6 | **Resultados, with what was in Resumen. Plan** | Open Resultados and find the figures there, not a form | 0 |
| 7 | **Webs, sign-in, the guest's page and the error pages** | Meet the same product from the first screen | 0 |
| 8 | **Cleaning** | – (less code) | All |

1 to 4 serve every company and go first. 5 and 6 are only for companies with Plane. If the first company to use it is the agency, 5 goes after 1.

On the side of the server, at the same time, because it touches other files:

| | Piece | Level | Serves |
|---|---|---|---|
| A | Reading the image of a piece, and whether this person may approve it | New in Plane too | 5 |
| B | «Más tarde» | New in OikSys | 0 |
| C | «Hecho» and «Asignar» on a task | New in Plane too | 0 |
| D | The to-do list, as the first application of stage 5 | New in OikSys | 0, in the workshop |
| E | «Pedir cambios» and «Visto» on Plane's notices | New in Plane too | 0, 5 |

**A button is added to a page when its piece is joined, not before.** Until then the row has «Abrir».

D is worth being the first application made with one file: it is small, a company without Plane needs it, and it proves that something that is not Plane can fill Inicio.

### Checks that are the same for every piece

| What | How it is known |
|---|---|
| Everything in its place | The title and the main button have the same coordinates on every page, at 1440, 1024 and 390 px. Today the title has six heights |
| It does not blink | Menu, search and the person's name are in the first paint of every page. Administración enters in piece 3 and the tools in piece 4: until then they are the exception |
| Nothing is left behind | After signing out, or with another account, nothing of the previous person is seen, also on going back |
| Nothing jumps | Layout shift (CLS) of 0.1 or less on every page. Today Inicio has 0.32 on the computer and 0.43 on the phone ([how](#how-it-was-measured)) |
| What waits, in sight | The first row with its verb is seen without moving the page at 390 × 844 |
| The two companies | Every entry of every role leads somewhere. The workshop never names what it does not have |
| Few kinds of text | At most five sizes and three weights on a screen. Today Inicio has 10 and 7 |
| It fails well | No permission, changed before, no answer, answer unknown: each one seen on the screen, with the row in its place |
| Without a mouse | The whole journey with the keyboard. The focus goes to the next row when one goes away. Contrast in light and dark, with today's test and [axe-core](https://github.com/dequelabs/axe-core), free, for the rest |
| The two families of browser | Chromium and WebKit, the engine of Safari. Both run in the container with Playwright. It is not an iPhone: that is tried by the owner |
| The menu is right | [The five precautions of GitLab](interface-research.md#3-the-frame-and-the-navigation): the daily entry of each role is there, the change is explained once in Inicio, Todo has everything, groups have titles, and the settings are where they were looked for |

Each piece is reviewed by an agent of another program, and used by one that has not written it, in the two companies.

## 7. What it needs from the other stages

| Stage | What | Why |
|---|---|---|
| **1. One product** | The previous interface goes before the frame is touched. The tools take their `--ox-*` values from `/_shell/v1/shell.css`: that source has to stay until piece 4 | The same files |
| **2. Any company** | Roles and sections from the installation ([#11](https://github.com/JorgeMP-3/oiksys/pull/11)), plus an ordered `menu` in each role, where `clients` and the tools can be | Section 2 |
| | What is installed, said by the server (`installed`, in [#14](https://github.com/JorgeMP-3/oiksys/pull/14)) | Not guessing it from an error |
| | **A permission to see a client that does not belong to an application.** Today a client is seen through Anuncios, CRM or a project of Plane, so in the workshop a carpenter sees a client by having «CRM · leer», of a CRM that is not there | Clientes is for every company |
| **3. Installed** | A real Plane, to approve for real. HTTPS, to put it on the screen of an iPhone | The proposal does not need it |
| **5. One file per application** | That the file can say its three places: which address gives its rows of Inicio, which one its block of a client, and its entry. And its actions | Otherwise each application is written into the frame |
| **6. The applications** | Recepción, agents and Incidencias, for «Clasificar», «Visto» and «Contar un problema» | Without them, those rows do not exist |
| Outside this repository | The additions to Plane, for A, C and E | «New in Plane too» |

## 8. What the owner decides, and what is least certain

### What only the owner decides

| | Options | Recommended |
|---|---|---|
| **1. Whether OikSys writes in Plane** | **a)** It only opens it, as today. **b)** It writes with the person's permission: seeing the piece, «Hecho», «Asignar», «Pedir cambios». It needs work in the additions to Plane, which are in another repository, and that each person signs in again once. **c)** A mark of its own in OikSys, without telling Plane | **b**, starting with seeing the piece and «Hecho». **c** is the cheapest and the worst: there would be two truths about the same task |
| **2. What a company without Plane has to do in Inicio** | **a)** Nothing: its clients and tools. **b)** A short to-do list of OikSys (what, who, for when, of which client, done), as an application that is installed or not. **c)** Connecting another free task manager | **b**, kept that short. **c** later, for whoever asks: it is another program to install and look after |
| **3. What each role sees** | The table of [section 2](#what-each-role-sees) | To correct it with whoever knows the team, and again after the first week of real use |

The rest is chosen by trying the proposal: the type, the button on the phone, and whether Inicio and Clientes are what was expected.

### What is least certain

1. **The menus of section 2.** They come from the permissions of each role, not from seeing anybody work. An hour beside two people would correct them. The method is already there: change the table, not the program.
2. **Whether «Te toca» and «Ha llegado» are understood as different things.** It is seen in five minutes with the proposal in somebody's hand.
3. **What it costs in Plane.** Its additions are not here and have not been read. What is said is what the portal and the connector would need on their side.
4. **Whether the page of a client is enough in the workshop.** Today a client there is only a name. With the to-dos and the tool it has something, but it was not made for that.
5. **The iPhone.** Everything was tried with the engine of Safari on Linux, never on the telephone.

### How it was measured

On 2026-12-25, in a disposable container and with invented data. The machine was shared with other agents, so **no time in milliseconds is given**: only what is there or not, and the jumps.

- **The first image and the jumps:** `integration` at `c6f70c3`, theme `oiksys`, signed in as the person of Paid Media, at 1440 × 900 and 390 × 844. Each page five times, coming from Mi perfil, and the middle value. The first image is what the first `requestAnimationFrame` with a menu in the document sees. The jumps are the sum of `layout-shift`, which only Chromium gives.
- **The menu of the server:** the same commit with a change that was not kept. It asked the portal itself for the session, the roles and the tools, so its cost is not that of the real one. Personal views, the tool pages and Administración were not tried.
- **The selection that is lost, the approval of three formats, creating a client and a problem:** by hand, with Playwright, in the example.
- **The three ways of drawing:** 30 rows, two selected, one open with a text and something unfolded. An answer arrives with a new row above, one less and one changed, and two more letters are typed. Chromium and WebKit give the same. Lines without blanks or comments, all three written by the same hand. `lit-html` 3.3.1, licence BSD-3-Clause.
- **What the server can do:** read in the routes, the contracts and the permission levels of the connector. The additions to Plane have not been read.
