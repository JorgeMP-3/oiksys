# How OikSys is built

OikSys is not one program but several that talk to each other. This page says what each one does, what happens when someone asks for something, and what the names in the code mean. What OikSys is for: [the idea](idea.md). See also [what the examples simulate](not-included.md) and [the integration plan](open-points.md#applications-and-integrations).

## The programs

```mermaid
flowchart LR
  person([Person]) --> proxy
  agent([AI agent]) --> connector
  proxy[Proxy] -- pages and data --> bff[Portal<br>src/]
  proxy -- who is it --> bff
  proxy --> modules[Optional modules]
  modules -- what may they do --> bff
  connector[Connector<br>mcp/] -- what may they do --> bff
  connector -.-> plane[Plane<br><i>optional</i>]
  connector --> modules
  bff --> pg[(PostgreSQL)]
  bff --> connector
  bff -- sign-in --> login[Accounts<br>Authentik]
```

- **Portal** (`src/`, `public/`, `content/`). `pnpm build` writes the pages in `dist/`; `src/server.mjs` serves them and answers their requests. In the code, this server is the **BFF** (*backend for frontend*: the server that exists to serve one interface). It owns the sessions, the people and their roles, the permissions and the registry of clients.
- **Connector** (`mcp/`). A separate service in Python. An agent works in OikSys through it, as the person who connected it. It keeps its state in one SQLite file, so only one copy can run at a time.
- **Kit** (`devkit/`). It creates, tries and checks **tools**: pages that read data with the permissions of whoever opens them. The portal also ships `devkit/modules/`, `devkit/LICENSE` and the four files of `devkit/simulator/` that write the invented answers of a trial. The optional collector image also carries the kit's manifest, catalogue and build checks. On an installed server a separate offline image builds each delivery again with the pinned light-tool template dependencies. The portal mounts both tool trees read-only. [Handed-in tools](contracts/oiksys-handed-in-v1.md) explains the two writers.
- **Modules.** Whole applications, each with its own server and database, such as Anuncios (advertising) or CRM. The repository includes the Administración page, the portal side of Eventos and Citas (appointments), in `deploy/appointments`, which a standalone server [installs like any other](install.md#citas-the-first-application), Campañas (what a client has to approve), in `deploy/campaigns`, which is [installed the same way](install.md#campañas-what-somebody-has-to-approve), and [Buzón](install.md#buzón-what-somebody-has-written-to-a-person) (the mail of each person, for their agent), in `deploy/mail`. An installation supplies any separate module services.
- **From outside.** Accounts (Authentik, which handles sign-in) and PostgreSQL. Plane is an optional task manager. The connector’s Plane operations, and [linking accounts by itself](../src/plane-oidc-link.mjs), need extra Plane routes outside this repository.

In the example company, [`deploy/example/server.mjs`](../deploy/example/server.mjs) runs the real portal with a PostgreSQL that lives in memory (PGlite), signs you in by itself and answers for everything that is missing, with invented data.

### Where each piece of the Core lives

[The Core](core.md#the-nine-pieces) says what the nine pieces do and how each one stands. They are not nine programs: nearly all of them are parts of the portal.

| Piece | Where |
|---|---|
| Portal | `src/server.mjs`, and the pages in `public/_frame/v1` |
| People and permissions | `src/permissions.mjs`, `src/roles.mjs`, `src/administrators.mjs`. The sign-in, in Authentik |
| Clients | `src/clients.mjs` |
| Context | `src/context.mjs`. The connector reads the same (`mcp/plane_mcp/oiksys_context.py`) |
| Tools | `src/capabilities.mjs`, with the catalogue of the installation, and `mcp/plane_mcp/tools/` |
| Skills | Not started |
| Agents | `mcp/`, the door. In the portal, `src/agents.mjs` and `src/agent-cuts.mjs` |
| Requests | `src/requests.mjs` and, for the agent of a person, `src/requests-agent.mjs` |
| Record | `src/audit-log.mjs` and, for what the agents did, `src/agent-reads.mjs` and `src/agent-record.mjs` |

## What happens when someone asks for something

1. The browser sends its session cookie. The **proxy** receives the request, removes any identity header that came from outside and asks the portal who it is.
2. The portal checks the session and signs a **pass** (a JWT, a signed text that can be checked without asking back). It says who the person is, serves one module only and lasts 15 seconds at most.
3. The module checks the signature, that the pass is for itself and that it is still valid. Then it asks the portal whether that person may do that action on that client.
4. If anything fails or cannot be read, the answer is no.

An agent goes through the connector, which adds one check before those: what its person allowed that agent when they connected it.

The contracts of these steps are [identity](contracts/oiksys-identity-v1.md), [permissions](contracts/oiksys-permisos-v1.md) and [how an agent connects](contracts/oiksys-mcp-connect-v1.md).

## Permissions

A permission joins an **application**, an **action** (`leer`, read; `editar`, edit; `borrar`, delete; the module of agents has others of its own) and the **clients** it reaches. The role gives a template and each person can have exceptions. Nothing is granted until someone writes it, and no action implies another: being able to edit does not mean being able to delete.

Administration grants no direct application access. Only owners appoint administrators and change their [permissions](contracts/oiksys-permisos-v1.md), including role templates and personal exceptions.

## Data

- **The portal** has its own PostgreSQL. Its changes are the numbered files in `src/migrations/`, applied in order with `pnpm migrate`. The server does not start serving with a database older than it needs.
- **Each module** has its own database. No piece reads the database of another: it asks for the data, or receives an **event** (a signed notice that something changed).
- **A company** has its own copy of everything. No table separates companies, so two of them cannot share a database.
- **An unknown figure is `null`**, never zero, from the database to the screen.

## The product and the installation

What makes a copy belong to a company lives in one folder: name, logo, colours, addresses and news. `OIKSYS_INSTALLATION_DIR` points at it, and without it the invented company of [`deploy/example`](../deploy/example/README.md) is used. The server's settings arrive as environment variables, and passwords and keys as private files that never enter a repository. `src/config.mjs` reads and checks them all, and refuses to start if one is wrong. The settings whose name began with `NEXO_` begin now with `OIKSYS_`: this version is the last one that reads the old names, and the log says which ones it found (`src/settings.mjs`).

The folder gives the first name, logo, word for a client and menus. Whoever administers changes them in the portal, which keeps them in its database and writes the pages again ([contract](contracts/oiksys-company-v1.md)). The first name is `installation.name` in `site.json`. Nothing in `src/` reads the top-level `title` field. Changing it has no effect on page titles.

The installation’s `roles.json` defines roles, the sections of the menu and default section access. Older installations without it keep the [example matrix](../deploy/example/roles.json). [Installations without Plane](without-plane.md) use the portal’s own account links, the local team directory and the permissions of each person on each client. The portal serves Administración itself. Omitting the mail or password manager address also removes the corresponding links. An outage never changes which services are installed.

## The interface

The interface is **the frame** (`public/_frame/v1`), at the addresses under `/next/`. The addresses people already know, such as `/guias/`, and those of the previous interface, such as `/movil/`, lead to their page: `src/frame-pages.mjs` lists them.

**The shell** (`public/_shell/v1`) is what tools and modules load while they run: it gives their pages the look of OikSys and asks the frame for the menu. Its [contract](contracts/oiksys-shell-v1.md) says what they can rely on.

The build writes the portal to `dist/oiksys`. The visible product name comes from `PRODUCT_NAME` in [the name renderer](../src/product-name.mjs). It replaces `{marca}` with OikSys and `{MARCA}` with OIKSYS. The [installation](../src/installation.mjs) supplies `{company}`, the logo, theme and content.

## Names you will meet

The code is moving from Spanish to English. Identifiers that other pieces depend on keep their name, because changing one breaks whoever uses it.

| Name | What it is |
|---|---|
| `BFF` | The server of the portal, `src/server.mjs` |
| `nexo`, `__Host-nexo` | The first name of OikSys, kept in cookies, contracts and the settings of the connector and Plane |
| `frame`, `shell`, `rail` | The interface, what tools and modules load around their page, and the side bar |
| `cl_…` | The identifier of a client in OikSys. `ag_…` is that of an agent |
| `caja` | The box: the isolated frame where a tool runs, without session or network |
| `capacidad` | One operation of the catalogue that a tool or an agent can use |
| `herramienta` · `modulo` | A tool · an application with its own server and data. In the kit, B1 is a tool that only reads and B2 one with data of its own |
| `permisos`, `acceso`, `ajustes`, `registro` | Permissions, access of roles to sections, settings, record of changes |
| `equipo` | The address of the Administración page, which is of the portal, and the service with the people of Plane |
| `eventos` · `salida` | The notices between pieces · the list of those still to be sent |
| `avisos`, `bandeja`, `piezas`, `muro` | Notices, inbox, pieces of design work, wall of ads |
| `Estudio`, `Paid Media` | Sections of a marketing agency, the first kind of company OikSys was made for |
| `Jev` | The automatic reading of ads. Whoever produces it is not here |
| `analysis` | Consent area and tool names used by the connector for Anuncios |
| `sombra` (setting) | The new way runs beside the old one, only to compare |
| `#` and a number, in a comment of the code | An issue of the previous repository, which is private. A comment that says nothing without it has to be rewritten with its reason |
