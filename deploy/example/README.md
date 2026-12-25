# The example company

Everything here is invented. `pnpm start` runs [`server.mjs`](server.mjs): the real server of the portal, with a PostgreSQL that lives in memory, and made-up answers for the applications that are not in this repository. It contacts nobody and keeps nothing, not even who had signed in: each start begins again as the owner.

It opens with the look of OikSys. That of the company is in Mi perfil → Aspecto, and `theme` in `site.json` chooses the one everybody meets first. In the corner of the menu, and in the bar of a phone, the company is written under OikSys by its `name`.

Anuncios, CRM, Tableros and Plane are applications of their own and are not here: their entries of the menu open [a page that says so](app-pages.mjs).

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
| `capabilities.json` | What the team's tools may read |

To try your own company, copy the folder, change the files and build with it:

```sh
cp -R deploy/example ../my-company
OIKSYS_INSTALLATION_DIR=../my-company pnpm build
OIKSYS_INSTALLATION_DIR=../my-company pnpm start
```

The people, the clients and the figures come from [`server.mjs`](server.mjs), whichever folder you use. The first `pnpm start` also builds [the example tool](../../example/README.md), which is then at `/m/ejemplo/`; after changing it, build it again with `pnpm build` in its folder.

![The example tool inside the portal, with its three clients](../../docs/images/example-tool-desktop.png)

On a phone: [the same page at 390 px](../../docs/images/example-tool-mobile.png). The rest of the table is reached by scrolling it sideways.

## Try the publication command

[Publish, update and withdraw a new kit tool](../herramientas/README.md#try-it-with-the-example-company) in this example with an optional, private Unix socket.

## Look at other situations

Add these to any address while it runs; they stay until you change them:

| Address | What you see |
|---|---|
| `/__entrar?quien=ana` | The portal as Ana, who works in Paid Media (`dueno`: the owner; `invitado`: a client) |
| `/__salir` | The sign-in page |
| `/next/?rol=admin` | A new session for that role. Also `management`, `studio`, `paid`, `accounts`, `agile`, `administration`, `sin` (one client grant, no role) and `client` (guest) |
| `/next/?guardar=409` | Simulate conflicting writes in Inicio and Clientes. Also `403`, `503`, `perdido` (connection lost) and `ok` (restore writes) |
| `/next/?datos=muchos` | A busy day for the administrator and management. About 60 rows in Inicio and 40 clients. The other roles keep their assigned clients. |
| `/next/?datos=vacio` | Nothing to do. Use `?datos=ok` to return to the usual five clients. |
| `/next/noticias/?noticias=ok` | Invented news of several kinds instead of those of `news.json` (`muchas`: forty) |
| `/next/?plan=503` | One source that does not answer |

**The strip at the top** of the pages of the application is only of the two example companies, while the owner chooses. «Probar» changes the type, where the main button is on a phone, whether what does not exist yet is marked, the role and what happens when saving. Each choice also goes in the address (`?letra=web`, `?boton=abajo`, `?falta=no`), so two can be compared side by side. It lives in [`deploy/choices`](../choices/choices.mjs), which the product does not know, and is deleted with the options that are not chosen.

The role and write switches apply to this browser. The work and registry are shared across browsers.
The [example accounts](directory.mjs) use the portal's actual directory and permissions.
See the [work contract](../../docs/contracts/oiksys-work-v1.md#5-what-the-two-example-companies-answer) for the reset and [`server.mjs`](server.mjs) for other switches.
