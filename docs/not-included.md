# What is not here yet

The portal, the connector and the kit are here. These other pieces stayed in the previous repository and come in later, one at a time, each with its tests.

## Pieces

| Piece | What the portal does without it |
|---|---|
| Anuncios, CRM, Tableros, Recepción, agents | The agency includes the modules in its menu and simulates unavailable services. The workshop omits them. In the agency, the figures the portal reads from Anuncios are invented |
| A Plane with the additions the connector and some screens use | The agency simulates it. The workshop runs without it. The Plane connector still needs a compatible Plane for its own sign-in |
| The command that publishes a tool (`deploy/herramientas`) | The kit takes a tool as far as the proposal. The gallery of the example company shows a stand-in and, once built, [the example tool](../example/README.md) |
| Incidencias (the module) | The page is here; the example company answers for the module |
| Eventos (the module) | The server's side is here, with the files of the module that its tests use |
| Equipo (the module's service) | The portal serves Administración directly without Plane. The example agency simulates the additional Plane directory and removals |
| Login (IAM), mail, WhatsApp, gateway | Both local demos sign you in automatically. A real installation uses its own identity provider |
| Proxy, containers, release kits, runbooks | `pnpm start:production` runs the server alone; its settings are read in `src/config.mjs` |
| Analysis and Grapheus | Retired blocks. Their tests stay skipped, with that reason |

## Of each installation, not of the product

An installation brings its own, in the folder described in [`deploy/example`](../deploy/example/README.md): theme and logo, news, roles, recordings of the guides and the list of agent plugins for each role.

## What no test checks until its piece comes

Whoever brings a piece brings its tests, and also these, which cross it with what is here.

| Piece | Not checked today |
|---|---|
| Incidencias | The page of the module: that text sent by a person cannot run, and what it does when the session or the permission ends |
| Any module with a page | Its own link to Inicio, which only shows if the bar of the portal does not load |
| Anuncios | The names of people it receives, without their email; that a search result opens its client there; its wall of ads at 360 px |
| CRM | The page of the frame that reads from it, with invented answers in the shape of its API |
| Proxy | That it lets in only who may deliver an event (`POST`, 16 KiB, without a cookie) and who may read the settings of Jev and write its state |
| Plane with the additions | The shape and the errors of what the Estudio screens read, against its real code |

Nor is it checked that the previous version of the server works with a database already migrated by the new one, which is what going back needs.
