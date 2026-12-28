# What the examples simulate

The [agency](../deploy/example/README.md) and [workshop](../deploy/workshop/README.md) exercise the portal with invented data. This page describes what supplies the answers. See [the plan](open-points.md#applications-and-integrations) for decisions and integration tests.

| Service | Behaviour in the examples |
|---|---|
| Anuncios, CRM, Tableros, Recepción and agents | The agency can show entries for unavailable services and returns invented advertising figures. The workshop omits them |
| Plane | The agency simulates it. The workshop runs without it. The connector uses a compatible Plane for its own sign-in |
| Incidencias | The example server answers for the service behind the page |
| Eventos | The portal includes its side of event delivery and fixtures for tests |
| Equipo | The portal serves Administración directly without Plane. The agency simulates the additional Plane directory and removals |
| Accounts and mail | Both examples sign users in automatically. The [standalone server](install.md) uses Authentik and sends invitations through an SMTP relay |

The portal tests cover [Incidencias in the frame](../tests/frame-issues-page.test.mjs), [client pages with advertising and CRM responses](../tests/frame-clients-browser.test.mjs) and [the fallback link to Inicio in local modules](../tests/modules-frame-page.test.mjs). They exercise the portal with simulated responses or bundled pages. An outside module's own pages and live service need separate checks in the [integration plan](open-points.md#applications-and-integrations).

Analysis and Grapheus are retired. The [catalogue test](../tests/pages.test.mjs) checks that neither appears.

Each installation supplies its own branding, roles, news, guide recordings and agent plugin lists. The [tool publisher](../deploy/herramientas/README.md) manages reviewed web bundles and identities. A full tool runs its own server and database.
