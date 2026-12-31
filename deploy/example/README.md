# The example company

Everything here is invented. `pnpm start` runs [`server.mjs`](server.mjs): the real server of the portal, with a PostgreSQL that lives in memory, and made-up answers for the applications that are not in this repository. It contacts nobody and keeps nothing, not even who had signed in: each start begins again as the owner. To find again the clients that people add and what they write of them, give it a folder: `OIKSYS_EXAMPLE_DATA_DIR=../example-data pnpm start`.

It opens with the look of OikSys. That of the company is in Mi perfil → Aspecto, and `theme` in `site.json` chooses the one everybody meets first. In the corner of the menu, and in the bar of a phone, the company is written under OikSys by its `name`.

Anuncios, CRM, Tableros, Recepción and Plane are applications of their own and are not here: their entries of the menu, and the conversations of Inicio, open [a page that says so](app-pages.mjs).

For a company without Plane, use the [workshop example](../workshop/README.md) or follow the [installation guide](../../docs/without-plane.md).

An **installation** is one folder like this one.

| File | What it says |
|---|---|
| `site.json` | The company's name, logo, theme and addresses |
| `theme.css` | Its colours and type, light and dark. The tests check that the text can be read. Without this file the portal has only the look of OikSys |
| `public/` | Its own files: logo and icons in `brand/`, and the recordings of the guides in `guias/video/`, if it has them |
| `news.json` | The news of the portal |
| `roles.json` | Roles, departments, menu sections and initial access. [Format and compatibility](../../docs/contracts/oiksys-access-v1.md#installation-matrix) |
| `roles-plugins.json` | Which agent plugins each role gets |
| `capabilities.json` | What the team's tools may read of the applications. Without this file, only what the portal answers by itself: the clients of whoever looks, and the names of the team |

### `site.json`

`origin`, `login`, `plane`, `vista`, `correoUrl` and `vaultUrl` are `https://` and a host, without a path or a final slash. `mcpUrl` is `https://` with its path. The portal does not start if one of them is not. An optional service that is missing is left out of the menus and the texts.

| Field | What it says | Without it |
|---|---|---|
| `installation.name` | The first name of the company, 60 characters at most. [What it may have](../../docs/contracts/oiksys-company-v1.md#the-company). Afterwards [whoever administers changes it](../../docs/contracts/oiksys-company-v1.md), with the logo, `clientNoun` and the menus of `roles.json` | It does not start |
| `installation.origin`, `installation.login` | The address of the portal, and that of the accounts service | It does not start |
| `installation.clientNoun` | What the company calls its clients, with its plural and its gender: [the vocabulary](../../docs/contracts/installation-vocabulary.md). If it is not valid, the portal does not start. Its own files stay as they are: the ones of this example say «cliente» in `roles.json`, in what each section is for, so whoever copies them writes their word there too, or «Menú completo» and «Tu primer día» will say both | «cliente» |
| `installation.clientIcon`, `installation.applicationIcons` | The icon of the clients, and that of each application by its name, from the [set there is](../../docs/contracts/installation-vocabulary.md#directory-and-application-icons) | A folder, and the one OikSys has for that application, or the general one |
| `installation.secondFactor` | `false` if the accounts service has no page where people add or remove their own second factor | «Mi perfil» links to that page |
| `installation.plane`, with `workspaceSlug` and `planeUrl` | The address of Plane, its workspace, and the same address for the links | [An installation without Plane](../../docs/without-plane.md) |
| `installation.vista` | Former preview host, now a [retirement notice](../../docs/contracts/nexo-webs-v2.md). Required with Plane | There is no Webs |
| `installation.theme` | What everybody meets first: `oiksys` or `company`, the one of `theme.css`. With `company` and a logo, the icons of the tab are the company's: `favicon.svg`, `favicon-32.png` and `apple-touch-icon.png` in `public/brand/` | `oiksys` |
| `installation.logo` | The logo of the company in the entry page: an SVG under `/brand/`, which is the folder `public/brand/`. The file starts with `<svg`, without an XML declaration, or it is not shown. Its dark shapes use `currentColor`, to be seen in the dark too | None |
| `installation.timeZone` | Where the company's day begins and ends, for «Hoy» in Inicio and for the applications of the [standalone server](../../docs/install.md): the [name of a zone](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones), such as `Atlantic/Canary` or `America/Mexico_City`. With one that does not exist neither the build nor the portal starts, and the error names it | `Europe/Madrid` |
| `installation.newInterfaceUntil` | Until which day Inicio says that the interface is new and what the one before had, `YYYY-MM-DD`. A company that never had the previous one leaves it empty: the example has a day in it | It does not say it |
| `mcpUrl` | The address of the connector, with its path. Required with Plane | No connector |
| `correoUrl`, `vaultUrl` | The address where each person prepares their mail for agents, and that of the password manager | Not installed |
| `devkitUrl` | Where the kit to make tools is. The gallery of tools links to it | No link |
| `issuesEnabled`, with `issueProjects` | Whether there is Incidencias, and the name to show for each repository | No Incidencias |
| `news` | The repositories on GitHub whose releases `node src/news.mjs` writes in `news.json` | That command does not work |

To try your own company, copy the folder, change the files and build with it:

```sh
cp -R deploy/example ../my-company
OIKSYS_INSTALLATION_DIR=../my-company pnpm build
OIKSYS_INSTALLATION_DIR=../my-company pnpm start
```

The people, the clients and the figures come from [`server.mjs`](server.mjs), whichever folder you use. The first `pnpm start` also builds [the example tool](../../example/README.md), which is then at `/m/ejemplo/`; after changing it, build it again with `pnpm build` in its folder.

![The example tool inside the portal, with its three clients](../../docs/images/example-tool-desktop.png)

On a phone: [the same page at 390 px](../../docs/images/example-tool-mobile.png). The rest of the table is reached by scrolling it sideways.

## What the agents read

Two people have invented agents, and no program is connected: Bea, one, and Luis, two, one of them disconnected. What they read is counted from when the example starts, so the last read of Bea's is always of that day ([`agents.mjs`](agents.mjs)). [As Bea](http://localhost:4393/next/perfil/?ver=agente&rol=accounts), of Cuentas, see hers in «Tu agente». [As Olga](http://localhost:4393/equipo/?ver=registro&abre=agentes&rol=admin), see everybody's in «Registro».

## Hand in a tool

`pnpm start` also opens a stand-in for GitHub on this computer, at <http://localhost:4390>, where the kit of this repository hands in its tools. Nothing goes to GitHub, and nobody needs an account. Set `OIKSYS_EXAMPLE_REPOSITORIES_PORT` for another port. What is handed in and published is lost when the example stops.

1. Make a tool with the kit and hand it in, or ask your agent: «entrégala». `./devkit/devkit proponer <folder>` shows what goes up, and the command it prints uploads it.
2. [As Olga](http://localhost:4393/next/?rol=admin), who administers, it is in «Te toca» in a few seconds: the example looks every five. Try it as Vera and as Leo, who are invented and have other clients, and with your own permissions.
3. Press «Devolver» and write why. [As Nora](http://localhost:4393/next/?rol=nora), of Estudio, read it in «Te toca». Nora is who made it if its manifest says `nora@oiksys.example` in `dueno.correo`. If it says another address, the page tells Olga that nobody will read the reason.
4. Change it, raise `version` in its manifest and hand it in again. The note leaves, and as Olga press «Publicar para…».
5. [As Ana](http://localhost:4393/next/?rol=paid), of Paid Media, open it from the menu, if the tool is for them.
6. As Olga, in [Herramientas](http://localhost:4393/next/herramientas/), press «Retirar». Ana no longer has it. «Publicar otra vez» brings it back with the permissions it had.

### Two people change the same page

For a tool published for Paid Media, [as Ana](http://localhost:4393/next/herramientas/?rol=paid) download **Ficha para tu agente**. Ask two agents to change different things from that same file. The [kit walkthrough](../../devkit/publishing.md#change-a-published-tool) explains how to combine them. Publish the first delivery as Olga. The second agent needs a fresh file, a combined copy and another yes. Check both changes as Ana. As Olga, expand **Historial de versiones** and choose **Recuperar la …**. Give the downloaded file to the agent. Nothing changes for Ana until Olga has tried and published the new delivery.

### Connect GitHub

The example starts with its stand-in connected, by a key that whoever administers the server would put there. [As Olga](http://localhost:4393/equipo/?ver=ajustes&abre=github&rol=admin), who is an owner, connect it as a company does ([contract](../../docs/contracts/oiksys-handed-in-v1.md#connecting-github)):

1. In **Administración**, «Ajustes», «GitHub», press «Conectar GitHub». The organisation of the stand-in is `empresa-ejemplo`.
2. Its two pages say at the top that they are a stand-in, and ask for the same as GitHub in the same order: «Create GitHub App», and then «All repositories» and «Install».
3. Back in Administración it says which organisation is connected and when it was last read. «Desconectar» stops reading, and says where the application is deleted.

The connection is lost when the example stops. **With the real GitHub** set `OIKSYS_EXAMPLE_GITHUB_DIR` to a private folder outside the repository. Then there is no stand-in, nothing is connected until an owner does it, and the key of the application is kept in that folder, for the next start too. The collector looks once a minute, and needs a way out to `api.github.com`. Use invented tools only: the example does not build them again.

## Try the publication command

[Publish, update and withdraw a new kit tool](../herramientas/README.md#try-it-with-the-example-company) in this example with an optional, private Unix socket.

## What the company knows of a client

«Lo que sabemos», in the page of a client, with three people. Each address signs in as one of them:

| Address | What they may do |
|---|---|
| `/next/clientes/?rol=admin` (also `management` and `administration`) | Write, confirm and delete |
| `/next/clientes/?rol=accounts` | Only read |
| `/next/clientes/?rol=paid`, or any other role | Nothing: the page does not say that it is there |

## Look at other situations

Add these to any address while it runs; they stay until you change them:

| Address | What you see |
|---|---|
| `/__entrar?quien=ana` | The portal as Ana, who works in Paid Media (`dueno`: the owner; `invitado`: a client) |
| `/__salir` | The sign-in page |
| `/next/?rol=admin` | A new session for that role. Also `nora` (of Estudio, who makes tools), `management`, `studio`, `paid`, `accounts`, `agile`, `administration`, `sin` (one client grant, no role) and `client` (guest) |
| `/next/?datos=vacio` | Nothing to do (`muchos`: a lot; `ok`: back to normal) |
| `/next/noticias/?noticias=ok` | Invented news of several kinds instead of those of `news.json` (`muchas`: forty) |
| `/next/?plan=503` | One source that does not answer |

The role applies to this browser. The work and the registry are shared across browsers.
The [example accounts](directory.mjs) use the portal's actual directory and permissions. What Plane, Recepción and the agents would
answer is invented in [`work-demo.mjs`](../work-demo.mjs). The full list of switches is at the top of [`server.mjs`](server.mjs).
