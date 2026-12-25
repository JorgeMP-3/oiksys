# What is not here yet

The portal, the connector and the kit are here. These other pieces stayed in the previous repository and come in later, one at a time, each with its tests.

## Pieces

| Piece | What the portal does without it |
|---|---|
| Anuncios, CRM, Tableros, Recepción, agents | The agency includes the modules in its menu and simulates unavailable services. The workshop omits them. In the agency, the figures the portal reads from Anuncios are invented |
| A Plane with the additions the connector and some screens use | The agency simulates it. The workshop runs without it. The Plane connector still needs a compatible Plane for its own sign-in |
| The command that publishes a tool (`deploy/herramientas`) | The kit takes a tool as far as the proposal. The gallery of the example company shows a stand-in and, once built, [the example tool](../example/README.md) |
| Incidencias (the module) | The page is here; the example company answers for the module |
| Eventos (the module) | The server's side is here, with the four files of the module its tests use |
| Equipo (the module's service) | The portal serves Administración directly without Plane. The example agency simulates the additional Plane directory and removals |
| Login (IAM), mail, WhatsApp, gateway | Both local demos sign you in automatically. A real installation uses its own identity provider |
| Proxy, containers, release kits, runbooks | `pnpm start:production` runs the server alone; its settings are read in `src/config.mjs` |
| Analysis and Grapheus | Retired blocks. Their tests stay skipped, with that reason |

## Of each installation, not of the product

An installation brings its own, in the folder described in [`deploy/example`](../deploy/example/README.md): theme and logo, recordings of the guides, 3D illustrations, notices of its launch, and the script that prepares its agent plugins.

## Tests that wait for their piece

| Test of the previous repository | Waits for |
|---|---|
| `incidencias-ui` | Incidencias |
| `modulos-home-link`, `directorio-anuncios`, `search-client-destination` | Anuncios |
| `frame-dev-modules`: the reads of the CRM | CRM |
| `frame-phone-ui`: the wall of Anuncios at 360 px | Anuncios |
| `eventos-bff`: the two about the proxy; `jev`: the one about the proxy; `bff-config` and `capacidades`: what they checked of the proxy and the containers | Proxy |
| `eventos-cliente`: going back to the server of schema 19 | An older version of the server |
| `estudio-native-contract` | A recorded answer of the real Plane |
| `welcome`: preparing the plugins; `aviso-interfaz-nueva` | The installation they belong to |
| `equipo-adopcion-sql`, `reception-*`, `crm-*`, `anuncios-*`, `agentes-*`, `kit-*`, `proxy-*`, `postcheck-*` and the other tests of modules and releases | Their module, or the release kits |
