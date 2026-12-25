# How OikSys is built

OikSys is not one program but several that talk to each other. This page says what each one does, what happens when someone asks for something, and what the names in the code mean. What is described as «not here» is listed in [what is not here](not-included.md).

## The pieces

```mermaid
flowchart LR
  person([Person]) --> proxy
  agent([AI agent]) --> connector
  proxy[Proxy<br><i>not here</i>] --> bff[Portal<br>src/]
  proxy --> modules[Modules<br><i>not here</i>]
  modules -- who is it, what may they do --> bff
  connector[Connector<br>mcp/] -- what may they do --> bff
  connector -.-> plane[Plane<br><i>optional</i>]
  connector --> modules
  bff --> pg[(PostgreSQL)]
  bff --> connector
  bff -- sign-in --> login[Accounts<br><i>not here</i>]
```

- **Portal** (`src/`, `public/`, `content/`). `pnpm build` writes the pages in `dist/`; `src/server.mjs` serves them and answers their requests. In the code, this server is the **BFF** (*backend for frontend*: the server that exists to serve one interface). It owns the sessions, the people and their roles, the permissions, the registry of clients and the pages under preparation (Webs).
- **Connector** (`mcp/`). A separate service in Python. An agent works in OikSys through it, as the person who connected it. It keeps its state in one SQLite file, so only one copy can run at a time.
- **Kit** (`devkit/`). It creates, tries and checks **tools**: pages that read data with the permissions of whoever opens them. The portal also ships `devkit/modules/` and `devkit/LICENSE`. Only the shared catalogue runs in an installation. The rest of the kit is for development.
- **Modules.** Whole applications, each with its own server and database, such as Anuncios (advertising) or CRM. None is here yet, except the page of one (`modulos/equipo/`, Administración) and what the portal needs of another (`modulos/eventos/`).
- **From outside.** Accounts (Authentik, which handles sign-in) and PostgreSQL. Plane is an optional task manager. The connector’s Plane operations and the project screens need extra Plane routes outside this repository.

In the example company, [`deploy/example/server.mjs`](../deploy/example/server.mjs) runs the real portal with a PostgreSQL that lives in memory (PGlite), signs you in by itself and answers for everything that is missing, with invented data.

## What happens when someone asks for something

1. The browser sends its session cookie. The **proxy** receives the request, removes any identity header that came from outside and asks the portal who it is.
2. The portal checks the session and signs a **pass** (a JWT, a signed text that can be checked without asking back). It says who the person is, serves one module only and lasts 15 seconds at most.
3. The module checks the signature, that the pass is for itself and that it is still valid. Then it asks the portal whether that person may do that action on that client.
4. If anything fails or cannot be read, the answer is no.

An agent goes through the connector, which adds one check before those: what its person allowed that agent when they connected it.

The contracts of these steps are [identity](contracts/oiksys-identity-v1.md), [permissions](contracts/oiksys-permisos-v1.md) and [how an agent connects](contracts/oiksys-mcp-connect-v1.md).

## Permissions

A permission joins an **application**, an **action** (`leer`, read; `editar`, edit; `borrar`, delete) and the **clients** it reaches. The role gives a template and each person can have exceptions. Nothing is granted until someone writes it, and no action implies another: being able to edit does not mean being able to delete.

Administering is apart: it lets a person change the permissions of others, not see the data of an application.

## Data

- **The portal** has its own PostgreSQL. Its changes are the numbered files in `src/migraciones/`, applied in order with `pnpm migrate`. The server does not start serving with a database older than it needs.
- **Each module** has its own database. No piece reads the database of another: it asks for the data, or receives an **event** (a signed notice that something changed).
- **A company** has its own copy of everything. No table separates companies, so two of them cannot share a database.
- **An unknown figure is `null`**, never zero, from the database to the screen.

## The product and the installation

What makes a copy belong to a company lives in one folder: name, logo, colours, addresses and news. `OIKSYS_INSTALLATION_DIR` points at it, and without it the invented company of [`deploy/example`](../deploy/example/README.md) is used. The server's settings arrive as environment variables, and passwords and keys as private files that never enter a repository. `src/config.mjs` reads and checks them all, and refuses to start if one is wrong.

The installation’s `roles.json` defines roles, the sections of the menu and default section access. Older installations without it keep the [example matrix](../deploy/example/roles.json). [Installations without Plane](without-plane.md) use the portal’s own account links, the local team directory and the permissions of each person on each client. The portal serves Administración itself. Omitting the mail or password manager address also removes the corresponding links. An outage never changes which services are installed.

## The two interfaces

There are two generations of pages. The new one is **the frame** (`public/_frame/v1`, addresses under `/next/`); the previous one is **the shell** (`public/_shell/v1`). The example company opens the new one by default. The previous one is still needed: tools and modules load its bar while running, and some pages have not been compared yet.

The build also writes everything twice, `dist/oiksys` and `dist/nexo`. Nexo was the first name of the product.

## Names you will meet

The code is moving from Spanish to English. Identifiers that other pieces depend on keep their name, because changing one breaks whoever uses it.

| Name | What it is |
|---|---|
| `BFF` | The server of the portal, `src/server.mjs` |
| `nexo`, `NEXO_…`, `__Host-nexo` | The first name of OikSys, kept in settings, cookies and contracts |
| `frame`, `shell`, `rail` | The new interface, the previous one and its side bar |
| `cl_…` | The identifier of a client in OikSys. `ag_…` is that of an agent |
| `caja` | The box: the isolated frame where a tool runs, without session or network |
| `capacidad` | One operation of the catalogue that a tool or an agent can use |
| `herramienta` · `modulo` | A tool · an application with its own server and data. In the kit, B1 is a tool that only reads and B2 one with data of its own |
| `permisos`, `acceso`, `ajustes`, `registro` | Permissions, access of roles to sections, settings, record of changes |
| `equipo` | The Administración page: people, roles and permissions |
| `eventos` · `salida` | The notices between pieces · the list of those still to be sent |
| `avisos`, `bandeja`, `piezas`, `muro` | Notices, inbox, pieces of design work, wall of ads |
| `Estudio`, `Paid Media` | Sections of a marketing agency, the first kind of company OikSys was made for |
| `Jev` | The automatic reading of ads. Whoever produces it is not here |
| `analysis` | Consent area and tool names used by the connector for Anuncios |
| `sombra` (setting) | The new way runs beside the old one, only to compare |
| `#946`, `oiksys-app#255` | Issues of the previous repository, which is private. They are kept as a trace, not as reading |
