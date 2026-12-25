# Capability authorization

> **A record of the previous repository, kept for its findings.** It was made in November 2026 over the versions below,
> with modules that are not here. For this repository it is current only in the `bff` rows and in [«Views API»](#views-api),
> which a test compares with the server. File lines, issue numbers and test files of `modulos/` belong to that
> repository. What is still open here is in [next steps](next-steps.md).

App SHA: `50ba9c88c80c152428d00d0c8f9e5e70ee01f12f`
OikSys SHA: `16c8e5460157f24cb1624ec4821cd6335d033079`
Plane SHA: `9b88f036d00791c4d4e6997a2178b724ea8f04e1` (eight Plane rows; source paths below are relative to Plane-v2)
Rows: 162; anuncios: 87, bff: 32, crm: 31, equipo: 4, plane: 8.
Original app extraction: guard calls `none found`: 8; route or handler `not found`: 3.

For `not found`, searched Python route registrations in `modulos/anuncios/anuncios/`, `modulos/crm/crm/`, `modulos/equipo/equipo/`, and BFF branches in `src/`. Event names are not HTTP routes. Identifiers are limited to definitions located in the same Python file or an explicitly named sibling module.

## Verdicts

Tables 1 and 2 are a mechanical extraction (routes, handlers and guard calls, no interpretation). The `Verdict` column
and this section are the audit: each guard was read at the pinned SHA and each capability was classified by what its
owner really checks on every call (oiksys-app#888, oiksys-app#906 acceptance 1 and 3). The letter after the verdict
is the reason, below. The audit layer was reviewed once and corrected (PR #975, Sol, c.6793867238): the review found
verdicts that were too generous and one finding that was missing (9).

**Anuncios verdicts after oiksys-app#978** (items 1, 2, 3 and 5). The verdicts of the Anuncios rows were read again
in the source of that PR; tables 1 and 2 keep the mechanical columns of the header SHA (route lines, guard calls). Every
person write now asks every declared permission, by `cl_`, in every value of both switches, and a client without `cl_`
is refused: the fourteen rows that were `mode-dependent` or `legacy-id` for a write are `matches`. The code default
of both switches is `panel`. What stays `mode-dependent` is the two catalogued reads (reason E): they follow Plane
visibility only under the rollback read values `plane` and `sombra`, which stay until the comparison window of
oiksys-app#662 is closed. Item 4 (the service reader, finding 5) is not part of it.

Totals: `event`: 3, `matches`: 106, `mode-dependent`: 2, `role gate`: 22, `self`: 3, `service-only`: 29.

| Verdict | Meaning |
|---|---|
| `matches` | The owner checks the declared permission in `oiksys.permisos.v1` for the acting person, by the client's `cl_` ID (or on all clients, `"*"`, when the capability has no client), on every call and in every mode |
| `mode-dependent` | At least one declared permission is asked to the panel only under some values of the module's read and write switches (`ANUNCIOS_PERMISOS_LECTURA`, `ANUNCIOS_WRITE_PERMISSIONS`); the reason says which. Since oiksys-app#978 the code default of both is `panel` and only the reads depend on it: with the rollback read value `plane` or `sombra` that gate is Plane visibility.  |
| `legacy-id` | The declared permission is asked to the panel on every call and in every mode, but for a client without a `cl_` link the question carries the internal client UUID instead of a `cl_` (finding 3). No row left since oiksys-app#978 |
| `role gate` | `acceso: administracion`: no panel permission is declared; the owner checks `can_manage_roles` (or `manage_people`) |
| `self` | `acceso: propio`: any team person, own data only, no client |
| `service-only` | A service credential with a fixed scope and no acting person; the panel is not involved, as declared |
| `event` | An event name, not a route: nothing to authorize in a handler |

### Reasons

- **A · Anuncios, MCP reading twin (`servicio`, `app.py:3965`).** Proxy peer, Bearer, one acting person and MCP origin
  (`service_caller`, `app.py:3937`), then `anuncios · leer` in `permisos.v1` for every client asked, by its `cl_`
  (`allowed`, `app.py:3848`); a client that is not readable is 404. The handler then runs as a person with level
  `read` on exactly those clients. Independent of the mode switches. The twins are registered for `GET`, and Starlette
  adds `HEAD` (`app.py:4400-4409`). That does not make every twin read-only: `GET` on the correction context stores a
  snapshot and prunes old ones (finding 6), and `HEAD` on the comments twin enters the handler's creation branch
  (`app.py:2358` tests `method == "GET"`), where it is refused because the internal proxy strips the identity header
  that `comment_scope` requires for a write (`app.py:2265`). No twin was found that writes without `editar`. Since
  oiksys-app#978 the correction context is no longer a reading twin (reason T).
- **B · Anuncios, work items through the MCP (`servicio_encargos`, `app.py:4001`).** Only the principal `mcp`; the
  handler requires a `cl_` in the route and `encargos.autorizar` (`encargos.py:65`) checks `anuncios · leer` and
  `plane · leer` for the acting person and that `cl_`.
- **C · Anuncios, person writes.** Every one reaches `may_edit` or `allowed(…, accion="editar")`: directly, through
  `comment_scope(writing=True)`, or through `automation_scope(writing=True)` and `automation_write`, which check again
  inside the transaction. `anuncios · editar` is asked in every mode. Since oiksys-app#978, `anuncios · leer` is asked
  in every mode too: with the read switch on `panel` by `person()` → `lectura_de` before the handler sees the client,
  and with the rollback values `plane` and `sombra` by `may_edit` and `comment_scope` themselves (a missing `leer` is
  404, as for a read). Plane visibility and the Plane level gates of the write switch only narrow; the reconciliation
  also asks `anuncios · borrar` in every write mode. A client without a `cl_` is 403 before anything is asked, in the
  web handlers and in the MCP writing wrapper: the internal UUID is never sent to the panel. Proven per capability,
  per permission and per switch value in `modulos/anuncios/tests/test_capability_scope.py`
  (`test_writes_ask_every_declared_permission_in_every_mode`, `test_a_write_without_cl_is_refused_without_asking`).
- **D · Anuncios, global settings and A9 readiness.** `may_edit_all` (`app.py:2868`): the permission on all clients
  (`"*"`), no client in the question; `a9-readiness` asks `leer`, the others `editar`. `jev-estimar` and `jev-encolar`
  go through `jev_visual_admin` (`app.py:3006`).
- **E · Anuncios, person reads.** The only gate is `person()` → `lectura_de`: with `ANUNCIOS_PERMISOS_LECTURA=panel`
  (the code default since oiksys-app#978) the readable clients are the `cl_` that `anuncios · leer` grants; with the rollback values `plane` and
  `sombra` they are the clients of `oiksys.identity.v1`, computed from Plane visibility. Those two values stay while
  the comparison window of #662 is open, so the two catalogued reads remain `mode-dependent` (a strict marker in
  `test_capability_scope.py`, `test_reads_in_the_rollback_read_modes`, turns red when the branches go). The same gate
  also admits the service reader of finding 5.
- **T · Anuncios, the correction context through the MCP (oiksys-app#978).** The `GET` stores a snapshot, so it goes
  through the writing channel (`servicio_escritura`): only the principal `mcp`, the audit row before the client is
  looked at, `anuncios · leer` and `anuncios · editar` of the acting person by `cl_` (no `cl_`: 403), and the handler's
  own checks (C). Without `ANUNCIOS_SERVICIO_ESCRITURA` the route does not exist; `HEAD` stores nothing.
- **F · Anuncios, work items for a person.** As B: `cl_` required in the route, `anuncios · leer` and `plane · leer` in
  `permisos.v1` on every call.
- **G · CRM, person routes (`destino.py`, 14 rows).** `_readable` (`destino.py:234`) accepts only a `cl_` and asks
  `crm · leer`; every write also asks `crm · editar` (`_movable`, `_mapping`, `_adjustment`) and `Authority.check`
  (`escritura_store.py:26`) asks it again for every client the change touches.
- **S · CRM, order import (`pedidos.py:172`).** Outside `destino.py`: same-origin, the team identity, then
  `crm · editar` for each `cl_` in the file (`pedidos.py:196`) and its own writer for the accepted rows. It declares
  only `editar`, and that is what it checks; it does not ask `leer` and does not go through `Authority.check`.
- **H · CRM, client list (`lectura.py:126`).** `crm · leer` by `cl_` in every mode; with `plane` or `sombra` the list
  is additionally narrowed to the person's Plane projects, never widened.
- **I · CRM, MCP writing channel (`rutas_escritura.py:71`).** Service token, proxy peer and one acting person;
  `Authority.check` asks `crm · editar` for that person and each `cl_`.
- **J · CRM, ingestion (`rutas_ingesta.py:38`).** Named principals with a hashed token and a list of `cl_`
  (`principales.py`). The route carries the Plane project UUID (the Analysis-compatible path); it is resolved to its
  `cl_` in the client registry before the scope is checked.
- **K · CRM, service reads (`lectura_servicio.py:183`, `_scope`).** One hashed service token with a list of `cl_`;
  a client outside the list or the registry is 404.
- **L · Team (`personas.capabilities`, `personas.py:58`).** `manage_people` as the BFF's `me` gives it now; anything
  else is 403.
- **M · BFF, administration.** `identity.can_manage_roles` at the route (`server.mjs`) or first thing in the store
  method (`ajustes.mjs:52`, `jev.mjs:88`, `acceso.mjs:47`, `permisos.mjs:86`, `:117`); writes check the actor again
  inside the transaction with `currentActor` (`acceso.mjs:13`), which re-reads membership, session and OIDC anchor.
  **Exception:** the client registry `POST`/`PATCH` (`clientes.crear`, `clientes.editar`) passes its own callback
  (`server.mjs:1007`), which re-reads role, session and anchor but not membership (finding 9). Fixed after this
  snapshot (#982): that callback now calls `currentActor`.
- **N · BFF, `bff.clientes`.** `visibleClients` (`search.mjs:8`) keeps the active clients that `anuncios · leer`
  grants; guests are refused.
- **O · BFF, self-reads.** Session and `is_guest === false`; the answer is built from the caller's own ID.
  `bff.my-clients` adds no permission of its own: it lists the active clients the caller already reaches through
  `anuncios · leer`, `crm · leer` or, without Plane, `clientes · leer` (one snapshot with the registry) or membership of the current linked Plane project
  (the session's `projects`, only when they came from Plane in that request: otherwise `plane_membership_known: false`),
  and grants nothing; each owner checks again (oiksys-app#948). A probe session gets 401
  from the probe gate before the route.
- **P · BFF, internal services.** Proxy peer and a hashed service token, and each route checks its own scope: `apps`
  (`permisos.mjs`), `directorio`, `jev`, `identidad:resolve`, `read` (client registry) and the principal name `mcp` for
  `capacidades.persona` (`server.mjs:487`).
- **Q · Plane.** Each route requires `X-Service-Principal` and `X-Service-Token`; the registry verifies the token digest, exact pinned capability and workspace (`plane/overlay-api/adds/apps/api/plane/utils/analytics_contract.py:304`), and each guard also fixes the principal name. The declared `alcance_servicio` matches the checked capability for all eight; no wider capability was found. There is no acting person or panel check. The OIDC read, create and delete share the `oidc-link` credential, which intentionally grants all three declared operations; the two people writes similarly share `nexo-people-write`. A registry entry with `project_ids` is denied on these routes because none passes a project to the guard (`analytics_contract.py:342`); campaign access is workspace-wide, not per-project authorization. Source audit only; no claim about deployed registry or network configuration. The catalogue's OikSys SHA is the one above; Plane was checked at the separately pinned SHA.
- **R · Events.** `anuncios.anuncio.detectado`, `crm.resultados.actualizados` and `oiksys.cliente.cambiado` are
  delivered by Eventos to subscriptions with a client scope; when the subscription acts for a person, the person's
  `leer` is checked too (`repartidor.py:303-316`). Delivery needs an active subscription: the checked-in ones do not
  subscribe to `oiksys.cliente.cambiado`.

The eight rows the extraction marked `none found` are resolved above: `anuncios.horario-resolver` (C, through
`automation_write`), `auditoria.registro` and `jev.panel` (M), `bff.my-tools` (O), `jev.ajustes` and `jev.estado` (P,
scope `jev`), and the three CRM service reads (K).

### Findings

No catalogued capability is served without authentication. At the header SHA, with the code defaults of then
(`plane`), twelve capabilities asked the panel for less than they declared (finding 1); the `panel` read mode
closed that gap and only that one. oiksys-app#978 closed findings 1 (except the two reads, under the rollback read
values only), 2, 3 and 6; finding 5 holds in every mode. What does not meet «panel and `cl_` on every call»:

| # | Finding | Where | Owner | Fix |
|---|---|---|---|---|
| 1 | Anuncios person reads ask the panel only in mode `panel`; the code default is `plane` (Plane visibility). Twelve catalogued capabilities: two reads (`anuncios.totales`, `crm.resultados`) and the `leer` half of the ten person writes that declare `leer` and `editar` (reason C); and every uncatalogued web read | `app.py:709`, `4682` | Anuncios | **Partly closed (#978):** `panel` is the default; every write asks `leer` in every mode, also the uncatalogued ad ↔ work-item link writes (`PUT`/`DELETE /encargos/clients/{cl_}/ads/{ad_id}`, web and MCP; found in the #1167 review). Still open while the comparison window of oiksys-app#662 is open: refuse to start on any other value and delete the `plane` and `sombra` read branches (the two reads stay `mode-dependent` until then) |
| 2 | The `admin`/`edit` level gates (`who.level(cid) in ("edit", "admin")`) still come from Plane unless `ANUNCIOS_WRITE_PERMISSIONS=panel`. They only narrow access (the panel `editar` check is unconditional), but they are a Plane dependency | `app.py:617`, `2685` | Anuncios | **Closed for the verdicts (#978):** the code default is `panel`; under `plane` and `sombra` every declared permission is asked as well (reconciliation: `borrar` too), and the Plane levels only narrow. Production still runs `plane` (#1127) and the compose keeps it until the gated order of #1137; deleting the `plane` and `sombra` branches waits for that order |
| 3 | Comments, report notes and the correction context ask the panel with the internal client UUID when the client has no `cl_` (`head[1] or cid`), in the web handlers and in the MCP writing wrapper (`row[0] or key`); the BFF evaluates such an orphan UUID and a `"*"` grant covers it (`clientes.mjs:214`, `222`), and `Registry.check` returns at once when there is no link (`registro.py:67`). The other writes refuse (403) in that case. Ten rows: four `legacy-id` and the six comment rows | `app.py:2296`, `4079` | Anuncios | **Closed (#978):** 403 without asking, in `comment_scope` and in the MCP writing wrapper; hints answer `can_write: false` |
| 4 | `permisos.v1` `comprobar` still accepts a Plane project UUID as `cliente` (the bridge of oiksys-app#297) | `permisos.mjs:435`, `321` | BFF | #979: accept only `cl_` once the access log shows no caller sends a UUID (contract change) |
| 5 | The Anuncios person reads that go through `person()` have a second, undeclared door: a service reader (`ANUNCIOS_LECTURA_PRINCIPALES`) with a static scope keyed by the internal client UUID and no acting person; the index does not list it as a `puerta`. It does not reach every `GET`: work items, preferences, layout and A9 require a signed identity, the correction context also needs `editar`, the Jev settings the global permission, and the write-plan list the admin level. It does reach `GET /api/anuncios/v1/admin/settings`, which returns global configuration without looking at the reader's client list (`app.py:2919`). No path was found by which a reader-only credential writes client data or reads another client's | `app.py:563`, `601` | Anuncios | #978: declare it in the catalogue as a `puerta` of each capability it reaches (an explicit list), key the scopes by `cl_`, and list the principals in the app sheet |
| 6 | `anuncios.correccion-contexto` stores a correction snapshot through the MCP reading twin: a `GET` that writes; `editar` is checked, but there is no service audit row, unlike the writing channel | `app.py:2320`, `4400` | Anuncios | **Closed (#978):** moved to `servicio_escritura` (reason T) |
| 7 | The CRM ingestion route is keyed by Plane project UUID | `rutas_ingesta.py:38` | CRM | No issue: it mirrors the Analysis path. Nothing in the code retires it; it is meant to go when Analysis is shut down |
| 8 | The eight Plane capabilities were outside the original audit | Plane-v2 | Plane | Audited below at the pinned Plane SHA (Plane-v2#1720); no capability wider than its declared service scope found. Two routes already served with the same guards got their sheets later (`plane.campaign-piece`, `plane.people-visibility`, oiksys#612 row 46); their rows were read at Plane `351d62a2` |
| 9 | The client registry `POST`/`PATCH` re-checks the actor inside the transaction with its own callback, which uses the request's original `is_guest` and never re-reads membership. A team administrator who is changed to `client` while their request is in flight can still finish that write: `Membership.change` does not remove the role or the session (`membership.mjs:70`). Read in the source, not executed | `server.mjs:1007`, `roles.mjs:12`, `acceso.mjs:13` | BFF | **Closed (#982):** the callback calls `currentActor`; a test holds the request, changes the administrator to `client` and expects 403 and nothing written, in both membership modes |
| 10 | Routes outside the catalogue follow other rules than the reasons above and are not covered by this table. The reviewer listed them with their guards (PR #975 c.6793867238). Three to decide: `POST …/crm/report/email/test` sends mail and writes delivery rows with read access only (own verified address, behind a flag); the BFF's `/api/sections/*` are gated by section role and Plane access, with no per-client panel check; Webs has its own policy and serves published sites publicly on `vista.oiksys.example` | `app.py:3640`; `server.mjs:1246`; `webs.mjs:97` | Anuncios, BFF | #978 for the mail test; the rest is recorded for the route-to-policy map of oiksys-app#906 |

## End-to-end proofs per capability (oiksys-app#906 acceptance 2)

Added on `1aa7d7b1`. One test file per provider iterates its catalogue source (`openapi/<provider>.v1.json`) with
synthetic data. A capability that is neither exercised nor listed as exempt, with its reason, fails the file's coverage
test; catalogued events (`webhooks`) are enumerated too and are always exempt, because an event has no handler to
call. What each case proves depends on the kind of door:

- **Person capabilities, and service doors with an acting person:** a person without the grant is denied; a guest is
  denied (for a door, an actor the panel denies); a person granted one client only gets that client, and the panel was
  asked for that person, the client's `cl_` and the declared action.
- **Administration (`administracion`):** a team person who is not an administrator and a guest are denied; an
  administrator passes. No panel permission and no client are involved.
- **Self reads (`propio`):** a guest is denied and a person only gets their own data.
- **Service doors with no acting person** (the CRM ingestion and service reads, Reception's ingestion, the BFF's
  registry, identity and Jev doors): there is no person, so no grant and no guest to prove. The files prove the
  credential and its scope: no credential, a wrong one or a person's session is refused, and a credential only reaches
  its own clients or channel.

The modules run in `panel` mode. Tables 1 and 2 below keep the SHAs of the header; they were not
regenerated.

| Provider | Test file | Capabilities | Result | Fails a proof |
|---|---|---|---|---|
| Anuncios | `modulos/anuncios/tests/test_capability_scope.py` | 87 and 1 event (exempt) | 419 passed, 4 strict expected failures (oiksys-app#978: the two reads under the rollback read values) | none (findings 11 and 12 fixed in oiksys-app#1132; 1, 2, 3 and 6 in #978) |
| CRM | `modulos/crm/tests/test_capability_scope.py` | 30 and 1 event (exempt) | 57 passed, 6 expected failures | oiksys-app#1133 (finding 7) |
| BFF | `tests/capability-scope.test.mjs` | 32 and 1 event (exempt) | 41 passed, 2 of them strict finding markers | oiksys-app#979 (finding 4) |
| Administración | `modulos/equipo/tests/test_capability_scope.py` | 4 | 17 passed | none |
| Reception | `modulos/reception/tests/test_capability_scope.py` | 10 and 3 events (exempt) | 87 passed | none; one wrong declaration, oiksys-app#1134 |

No capability let through a person without the grant, a guest or a client that was not granted. What fails is listed
below; none of it widens access by itself, and none was fixed in the same cut. Each is an expected failure in its file
(`xfail(strict=True)`, or a marker that is green only while the behaviour holds), so the fix has to remove it.

| # | Finding | Where | Owner | Fix |
|---|---|---|---|---|
| 11 | **Fixed in oiksys-app#1132** (in the Ads release after the 23rd). `anuncios.acierto` answered 404 when the route carried the `cl_` of a granted client; it only worked with the internal client UUID | `app.py:2040` | Anuncios | `accuracy` resolves the route with `client_key`, as the sibling handlers |
| 12 | **Fixed in oiksys-app#1132.** Fourteen Anuncios capabilities declared only `anuncios:editar`, but in `panel` mode the owner also requires `anuncios:leer`, and `anuncios.plan-conciliar` also `anuncios:borrar` | `app.py:651-662`, `711` | Anuncios | The catalogue declares what `panel` mode (production's) checks; no route or check changed. In the legacy `plane` modes `leer` and `borrar` are still not asked of the panel. Table 1 keeps the pinned SHA, so it shows the earlier declaration (`anuncios:editar`) for these fourteen rows and its verdicts and reason totals were not re-derived |
| 13 | `reception.items-accept` declares `por_cliente: false`, but `plane:leer` and `plane:editar` are checked on the body's `cl_` | `modulos/reception/reception/app.py:361-363` | Reception | oiksys-app#1134: fix the declaration |
| 4 (confirmed) | `comprobar` accepts the Plane project UUID of a linked client, and with a `"*"` grant any well-formed UUID of no client | `permisos.mjs:437`, `clientes.mjs:214`, `222` | BFF | oiksys-app#979 |
| 7 (confirmed) | The six CRM ingestion routes carry a Plane project UUID; their scope is checked in `cl_` | `rutas_ingesta.py:12`, `29` | CRM | oiksys-app#1133, parked until Analysis is shut down |

Limits of these proofs:

- **Service doors with an acting person have no guest identity.** The acting person is an ID, so a guest is denied
  there because the panel denies (proven in the BFF file: a guest is `permitido: false` even with a `"*"` row). The module files prove that an
  actor the panel denies is denied and that a person's identity header does not widen the actor.
- **Anuncios writes are proven up to the gate.** Without Postgres, a granted write shows the right panel questions and
  an answer that is not the denial; the second check inside the transaction is not reached. `anuncios:editar` on
  `anuncios.correccion-persona` is not proven here for the same reason (the Postgres tests
  `test_correccion_web_pg.py` cover it); its door, `anuncios.correccion-contexto`, asks it in the writing channel
  before the handler and is proven (oiksys-app#978).
- **Reception's inbox is all-clients, as declared** and as its contract says: `reception:leer` shows items proposed for
  any client. Only accept is per client.
- **Not re-proven:** finding 5 above, the BFF's own login path,
  and the eight Plane capabilities (finding 8).

## Table 1: routes, guards and verdict

| Capability | Owner | Method and route | Access | Declared permissions / gates | Route registration (`path:line`) | Handler (`path:line`) | Guard calls in the handler and its wrapper (identifier@line, literal) | Client id parameter | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| acceso.administracion | bff | GET /api/admin/access | administracion | — / — | src/server.mjs:1208 | src/server.mjs:1208 | `sectionAccess.read@1211`, `sectionAccess.update@1213`, `currentActor@1213` | — | `role gate` · M |
| acceso.administracion_editar | bff | PUT /api/admin/access | administracion | — / — | src/server.mjs:1208 | src/server.mjs:1208 | `sectionAccess.read@1211`, `sectionAccess.update@1213`, `currentActor@1213` | — | `role gate` · M |
| anuncios.a9-readiness | anuncios | GET /api/anuncios/v1/a9/readiness | persona | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4288 | modulos/anuncios/anuncios/app.py:2887 | `person@2893`, `may_edit_all@2894` | — | `matches` · D |
| anuncios.acierto | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/accuracy | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1952 | `person@1954`, `who.level@1957`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.acierto-acciones | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/action-accuracy | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2003 | `person@2005`, `who.level@2008`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.actividad | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/activities | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1571 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.administracion-ajustar | anuncios | PUT /api/anuncios/v1/admin/settings | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4303 | modulos/anuncios/anuncios/app.py:2919 | `person@2929`, `may_edit_all@2942`, `ajustes_generales.save@2945`, `may_edit_all@2946`, `may_edit_all@2952` | — | `matches` · D |
| anuncios.ajustes-veredicto | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/verdict-settings | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4408 | modulos/anuncios/anuncios/app.py:3070 | `person@3082`, `who.level@3088`, `may_edit@3117`, `ajustes.save@3124`, `may_edit@3126`, `allowed@3135`, `service_caller@3968`, `allowed@3990`, `servicio@4408` | client_id | `matches` · A |
| anuncios.anuncio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id} | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1519 | `client_for@1520`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.anuncio-comentarios | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/comments | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4408 | modulos/anuncios/anuncios/app.py:2357 | `comment_scope@2360`, `comentarios.listing@2365`, `comment_call@2365`, `allowed@2375`, `comment_scope@2381`, `corrected@2388`, `comentarios.create@2389`, `comment_call@2389`, `service_caller@3968`, `allowed@3990`, `servicio@4408` | client_id | `matches` · A |
| anuncios.anuncio-desglose | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/breakdown | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1933 | `client_for@1935`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.anuncio-serie | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/series | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1534 | `client_for@1535`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.anuncio.detectado | anuncios | POST anuncios.anuncio.detectado | servicio | anuncios:leer / — | not found | not found | not found | — | `event` · R |
| anuncios.anuncios-ganadores | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/winning-ads | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3711 | `person@3719`, `who.level@3721`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.cliente-comentarios | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/comments | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4408 | modulos/anuncios/anuncios/app.py:2357 | `comment_scope@2360`, `comentarios.listing@2365`, `comment_call@2365`, `allowed@2375`, `comment_scope@2381`, `corrected@2388`, `comentarios.create@2389`, `comment_call@2389`, `service_caller@3968`, `allowed@3990`, `servicio@4408` | client_id | `matches` · A |
| anuncios.contenedores-conjuntos | anuncios | GET /api/anuncios/servicio/v1/wall/containers | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1479 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.correccion-contexto | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/correction-context | servicio | anuncios:leer, anuncios:editar / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2320 | `client_for@2322`, `comment_scope@2324`, `correcciones.guardar@2337`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · T |
| anuncios.correccion-persona | anuncios | GET /api/anuncios/v1/clients/{client_id}/ads/{ad_id}/correction-context | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4364 | modulos/anuncios/anuncios/app.py:2320 | `client_for@2322`, `comment_scope@2324`, `correcciones.guardar@2337` | client_id | `matches` · C |
| anuncios.correo-destinatarios | anuncios | PUT /api/anuncios/v1/clients/{client_id}/crm/report/email | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4339 | modulos/anuncios/anuncios/app.py:3572 | `person@3584`, `who.level@3589`, `may_edit@3603`, `informe_correo.guardar_config@3616`, `may_edit@3617`, `allowed@3631` | client_id | `matches` · C |
| anuncios.crm-desviacion | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/crm/gap-alert | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3357 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.desglose | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/breakdown | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1851 | `client_for@1852`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.desglose-conjunto | anuncios | GET /api/anuncios/servicio/v1/wall/breakdown | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1896 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.discrepancias | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/reader-discrepancies | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1976 | `person@1978`, `who.level@1981`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.ejecuciones-automatizacion | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/automation/runs | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3519 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.evaluacion-visual | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/creative-assessment | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1585 | `person@1610`, `on_open@1616`, `person@1616`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.evaluacion-visual-historica | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/creative-assessment/{assessment_id} | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1585 | `person@1610`, `on_open@1616`, `person@1616`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.historial | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/history | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1767 | `person@1770`, `who.level@1772`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.horario-resolver | anuncios | POST /api/anuncios/v1/clients/{client_id}/automation/tasks/resolve | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4335 | modulos/anuncios/anuncios/app.py:3499 | none found | client_id | `matches` · C |
| anuncios.horas-conjunto | anuncios | GET /api/anuncios/servicio/v1/wall/heatmap | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1877 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.imagen-anuncio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/images/{index}/{size} | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3741 | `person@3747`, `who.level@3749`, `client_for@3764`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.imagen-creativa | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/creative-assets/{asset_id}/image | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1642 | `person@1644`, `who.level@1648`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.informe-crm | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/crm/report | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3342 | `person@3350`, `who.level@3352`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.informe-crm-pdf | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/crm/report/pdf | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3370 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.jev-ajustar | anuncios | PUT /api/anuncios/v1/admin/jev-visual | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4304 | modulos/anuncios/anuncios/app.py:2958 | `person@2971`, `may_edit_all@2976`, `jev_visual_ajustes.save@2992`, `jev_visual_ajustes.reset@2996`, `may_edit_all@2997` | — | `matches` · D |
| anuncios.jev-consultar | anuncios | GET /api/anuncios/v1/admin/jev-visual | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4304 | modulos/anuncios/anuncios/app.py:2958 | `person@2971`, `may_edit_all@2976`, `jev_visual_ajustes.save@2992`, `jev_visual_ajustes.reset@2996`, `may_edit_all@2997` | — | `matches` · D |
| anuncios.jev-encolar | anuncios | POST /api/anuncios/v1/admin/jev-visual/read-now | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4306 | modulos/anuncios/anuncios/app.py:3048 | `jev_visual_leer_ahora.read_now@3060`, `may_edit_all@3061`, `jev_visual_leer_ahora.estimate@3064` | — | `matches` · D |
| anuncios.jev-estimar | anuncios | POST /api/anuncios/v1/admin/jev-visual/estimate | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4305 | modulos/anuncios/anuncios/app.py:3035 | `jev_visual_leer_ahora.estimate@3043` | — | `matches` · D |
| anuncios.jev-restablecer | anuncios | DELETE /api/anuncios/v1/admin/jev-visual | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4304 | modulos/anuncios/anuncios/app.py:2958 | `person@2971`, `may_edit_all@2976`, `jev_visual_ajustes.save@2992`, `jev_visual_ajustes.reset@2996`, `may_edit_all@2997` | — | `matches` · D |
| anuncios.lecturas | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/readings | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1514 | `client_for@1515`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.lineas-ajustar | anuncios | PUT /api/anuncios/v1/clients/{client_id}/business-lines | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4347 | modulos/anuncios/anuncios/app.py:3140 | `person@3152`, `who.level@3157`, `may_edit@3179`, `lineas_ajustes.save@3183`, `may_edit@3184`, `allowed@3197` | client_id | `matches` · C |
| anuncios.lineas-sugerencias | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/business-lines/suggestions | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3205 | `person@3211`, `who.level@3214`, `allowed@3234`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.mapa-horas | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/heatmap | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1837 | `client_for@1838`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.muro | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1395 | `person@1396`, `load_client@1398`, `can_link@1407`, `ok@1407`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.muro-conjunto | anuncios | GET /api/anuncios/servicio/v1/wall | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1455 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.muro-contenedores | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/wall/containers | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1500 | `client_for@1503`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.muro-serie | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/wall/series | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1493 | `client_for@1494`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.nota-borrar | anuncios | DELETE /api/anuncios/v1/clients/{client_id}/crm/report/notes/{note_id} | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4343 | modulos/anuncios/anuncios/app.py:2456 | `comment_scope@2458`, `notas_informe.delete@2463`, `note_call@2463`, `note_call@2471`, `ok@2471`, `with_names@2471`, `notas_informe.update@2472` | client_id | `matches` · C |
| anuncios.nota-crear | anuncios | POST /api/anuncios/v1/clients/{client_id}/crm/report/notes | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4342 | modulos/anuncios/anuncios/app.py:2419 | `comment_scope@2423`, `notas_informe.listing@2428`, `note_call@2428`, `allowed@2440`, `comment_scope@2446`, `notas_informe.create@2453`, `note_call@2453` | client_id | `matches` · C |
| anuncios.nota-editar | anuncios | PUT /api/anuncios/v1/clients/{client_id}/crm/report/notes/{note_id} | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4343 | modulos/anuncios/anuncios/app.py:2456 | `comment_scope@2458`, `notas_informe.delete@2463`, `note_call@2463`, `note_call@2471`, `ok@2471`, `with_names@2471`, `notas_informe.update@2472` | client_id | `matches` · C |
| anuncios.patrones | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/creative-patterns | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1700 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.patrones-comparar | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/creative-patterns/compare | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1706 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.patrones-ejemplos | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/creative-patterns/examples | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1703 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.patrones-opciones | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/creative-patterns/options | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1738 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.pedidos | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/orders | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3282 | `client_for@3286`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.plan-calcular | anuncios | POST /api/anuncios/v1/clients/{client_id}/proposals/{proposal_id}/plan | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/proposals/{proposal_id}/plan | modulos/anuncios/anuncios/app.py:4352 | modulos/anuncios/anuncios/app.py:2637 | `person@2647`, `may_edit@2661`, `escritura_sombra.planificar@2668`, `may_edit@2670` | client_id | `matches` · C |
| anuncios.plan-conciliar | anuncios | POST /api/anuncios/v1/clients/{client_id}/write-plans/{plan_id}/reconciliation | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4354 | modulos/anuncios/anuncios/app.py:2755 | `person@2767`, `who.level@2770`, `may_edit@2779`, `conciliacion_sombra.reconcile@2783`, `may_edit@2784` | client_id | `matches` · C |
| anuncios.plan-consultar | anuncios | GET /api/anuncios/v1/clients/{client_id}/write-plans/{plan_id} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/write-plans/{plan_id} | modulos/anuncios/anuncios/app.py:4356 | modulos/anuncios/anuncios/app.py:2677 | `who.level@2685`, `may_edit@2687` | client_id | `matches` · C |
| anuncios.presupuesto-historial | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/budget-history | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1574 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.propuesta | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/proposals/{proposal_id} | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2562 | `proposal_hint@2574`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.propuesta-crear | anuncios | POST /api/anuncios/v1/clients/{client_id}/proposals | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4350 | modulos/anuncios/anuncios/app.py:2697 | `person@2708`, `may_edit@2715`, `propuestas_manual.create@2722`, `may_edit@2725` | client_id | `matches` · C |
| anuncios.propuesta-decidir | anuncios | POST /api/anuncios/v1/clients/{client_id}/proposals/{proposal_id}/{verb} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/proposals/{proposal_id}/{verb} | modulos/anuncios/anuncios/app.py:4355 | modulos/anuncios/anuncios/app.py:2579 | `person@2596`, `may_edit@2615`, `escritura_sombra.aprobar@2624`, `propuestas.decide@2626`, `may_edit@2630` | client_id | `matches` · C |
| anuncios.propuestas | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/proposals | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2538 | `proposal_hint@2550`, `may_edit@2554`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.resultados-concesionario | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/dealer-results | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3306 | `client_for@3321`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.resumen-ia | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ai-summary | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2030 | `client_for@2032`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.resumen-semanal | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/weekly-summary | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2042 | `person@2044`, `who.level@2047`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.salud-ingesta | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/ingestion-health | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:2789 | `person@2793`, `who.level@2796`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.serie-conjunta | anuncios | GET /api/anuncios/servicio/v1/wall/series | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1461 | `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.series | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/series | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1388 | `client_for@1389`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.totales | anuncios | GET /api/anuncios/v1/clients/{client_id}/totals | persona | anuncios:leer / /api/anuncios/servicio/v1/clients/{client_id}/totals | modulos/anuncios/anuncios/app.py:4307 | modulos/anuncios/anuncios/app.py:1372 | `client_for@1373` | client_id | `mode-dependent` · E |
| anuncios.totales-servicio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/totals | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:1372 | `client_for@1373`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| anuncios.veredicto-ajustar | anuncios | PUT /api/anuncios/v1/clients/{client_id}/verdict-settings | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/verdict-settings | modulos/anuncios/anuncios/app.py:4346 | modulos/anuncios/anuncios/app.py:3070 | `person@3082`, `who.level@3088`, `may_edit@3117`, `ajustes.save@3124`, `may_edit@3126`, `allowed@3135` | client_id | `matches` · C |
| auditoria.registro | bff | GET /api/admin/audit | administracion | — / — | src/server.mjs:1121 | src/server.mjs:1121 | none found | — | `role gate` · M |
| automatizacion.regla-crear | anuncios | POST /api/anuncios/v1/clients/{client_id}/automation/rules | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4332 | modulos/anuncios/anuncios/app.py:3446 | `automation_write@3451`, `automatizacion.save_rule@3451`, `allowed@3467`, `ok@3470` | client_id | `matches` · C |
| automatizacion.regla-revisar | anuncios | PUT /api/anuncios/v1/clients/{client_id}/automation/rules/{rule_id} | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4333 | modulos/anuncios/anuncios/app.py:3475 | `automation_write@3478`, `automatizacion.save_rule@3478` | client_id | `matches` · C |
| automatizacion.revision-accion | anuncios | POST /api/anuncios/v1/clients/{client_id}/automation/tasks/{task_id}/{action} | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4337 | modulos/anuncios/anuncios/app.py:3510 | `automation_write@3516`, `automatizacion.task_action@3516` | client_id | `matches` · C |
| automatizacion.revision-crear | anuncios | POST /api/anuncios/v1/clients/{client_id}/automation/tasks | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4334 | modulos/anuncios/anuncios/app.py:3481 | `automation_write@3486`, `automatizacion.save_task@3486` | client_id | `matches` · C |
| automatizacion.revision-editar | anuncios | PUT /api/anuncios/v1/clients/{client_id}/automation/tasks/{task_id} | persona | anuncios:editar / — | modulos/anuncios/anuncios/app.py:4336 | modulos/anuncios/anuncios/app.py:3492 | `automation_write@3496`, `automatizacion.save_task@3496` | client_id | `matches` · C |
| bff.clientes | bff | GET /api/bff/v1/clientes | persona | anuncios:leer / — | src/server.mjs:838 | src/server.mjs:838 | `visibleClients@842` | — | `matches` · N |
| bff.my-clients | bff | GET /api/bff/v1/my-clients | propio | — / — | src/server.mjs:946 | src/server.mjs:946 | `myClients@952`, `permisos.clients@src/my-clients.mjs:33` | — | `self` · O |
| bff.my-permissions | bff | GET /api/bff/v1/my-permissions | propio | — / — | src/server.mjs:858 | src/server.mjs:858 | `myPermissions@863` | — | `self` · O |
| bff.my-tools | bff | GET /api/bff/v1/my-tools | propio | — / — | src/server.mjs:847 | src/server.mjs:847 | none found | — | `self` · O |
| capacidades.persona | bff | GET /internal/capacidades/v1/personas/{persona} | servicio | — / — | src/server.mjs:474 | src/server.mjs:472 | `authenticatedService@485`, `permisos.person@491` | — | `service-only` · P |
| clientes.crear | bff | POST /api/admin/client-registry | administracion | — / — | src/server.mjs:1000 | src/server.mjs:1000 | `roles.effective@1007`, `registry.create@1013`, `registry.update@1014` | — | `role gate` · M |
| clientes.editar | bff | PATCH /api/admin/client-registry/{id} | administracion | — / — | src/server.mjs:1000 | src/server.mjs:1000 | `roles.effective@1007`, `registry.create@1013`, `registry.update@1014` | id | `role gate` · M |
| clientes.listar | anuncios | GET /api/anuncios/servicio/v1/clients | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:940 | `person@941`, `lecturas.clients@944`, `ok@944`, `who.clients@944`, `pg.clients@946`, `who.clients@946`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | — | `matches` · A |
| clientes.registro | bff | GET /api/admin/client-registry | administracion | — / — | src/server.mjs:1000 | src/server.mjs:1000 | `roles.effective@1007`, `registry.create@1013`, `registry.update@1014` | — | `role gate` · M |
| clientes.registro_servicio | bff | GET /internal/client-registry/v1/clients | servicio | — / — | src/server.mjs:567 | src/server.mjs:455 | `registryService@465` | — | `service-only` · P |
| clientes.vinculos_plane | bff | GET /api/admin/client-registry/{id}/plane-links | administracion | — / — | src/server.mjs:1000 | src/server.mjs:1000 | `roles.effective@1007`, `registry.create@1013`, `registry.update@1014` | id | `role gate` · M |
| comentarios.borrar-anuncio | anuncios | DELETE /api/anuncios/v1/clients/{client_id}/ads/{ad_id}/comments/{comment_id} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/comments/{comment_id} | modulos/anuncios/anuncios/app.py:4360 | modulos/anuncios/anuncios/app.py:2392 | `comment_scope@2394`, `comentarios.delete@2399`, `comment_call@2399`, `comment_call@2407`, `ok@2407`, `with_names@2407`, `comentarios.update@2408` | client_id | `matches` · C |
| comentarios.borrar-cliente | anuncios | DELETE /api/anuncios/v1/clients/{client_id}/comments/{comment_id} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/comments/{comment_id} | modulos/anuncios/anuncios/app.py:4358 | modulos/anuncios/anuncios/app.py:2392 | `comment_scope@2394`, `comentarios.delete@2399`, `comment_call@2399`, `comment_call@2407`, `ok@2407`, `with_names@2407`, `comentarios.update@2408` | client_id | `matches` · C |
| comentarios.crear-anuncio | anuncios | POST /api/anuncios/v1/clients/{client_id}/ads/{ad_id}/comments | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/comments | modulos/anuncios/anuncios/app.py:4359 | modulos/anuncios/anuncios/app.py:2357 | `comment_scope@2360`, `comentarios.listing@2365`, `comment_call@2365`, `allowed@2375`, `comment_scope@2381`, `corrected@2388`, `comentarios.create@2389`, `comment_call@2389` | client_id | `matches` · C |
| comentarios.crear-cliente | anuncios | POST /api/anuncios/v1/clients/{client_id}/comments | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/comments | modulos/anuncios/anuncios/app.py:4357 | modulos/anuncios/anuncios/app.py:2357 | `comment_scope@2360`, `comentarios.listing@2365`, `comment_call@2365`, `allowed@2375`, `comment_scope@2381`, `corrected@2388`, `comentarios.create@2389`, `comment_call@2389` | client_id | `matches` · C |
| comentarios.editar-anuncio | anuncios | PUT /api/anuncios/v1/clients/{client_id}/ads/{ad_id}/comments/{comment_id} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/ads/{ad_id}/comments/{comment_id} | modulos/anuncios/anuncios/app.py:4360 | modulos/anuncios/anuncios/app.py:2392 | `comment_scope@2394`, `comentarios.delete@2399`, `comment_call@2399`, `comment_call@2407`, `ok@2407`, `with_names@2407`, `comentarios.update@2408` | client_id | `matches` · C |
| comentarios.editar-cliente | anuncios | PUT /api/anuncios/v1/clients/{client_id}/comments/{comment_id} | persona | anuncios:leer, anuncios:editar / /api/anuncios/servicio/v1/clients/{client_id}/comments/{comment_id} | modulos/anuncios/anuncios/app.py:4358 | modulos/anuncios/anuncios/app.py:2392 | `comment_scope@2394`, `comentarios.delete@2399`, `comment_call@2399`, `comment_call@2407`, `ok@2407`, `with_names@2407`, `comentarios.update@2408` | client_id | `matches` · C |
| configuracion.administracion | bff | GET /api/admin/config | administracion | — / — | src/server.mjs:1183 | src/server.mjs:1183 | `currentActor@1185`, `settings.read@1187`, `settings.update@1187` | — | `role gate` · M |
| configuracion.administracion_editar | bff | PUT /api/admin/config | administracion | — / — | src/server.mjs:1183 | src/server.mjs:1183 | `currentActor@1185`, `settings.read@1187`, `settings.update@1187` | — | `role gate` · M |
| crm.change-undo | crm | POST /api/crm/v1/clients/{client_id}/changes/{change_id}/undo | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:505 | modulos/crm/crm/destino.py:489 | `self._guarded@492`, `self._guarded@494`, `self._guarded@495` | client_id | `matches` · G |
| crm.change-undo-preview | crm | POST /api/crm/v1/clients/{client_id}/changes/{change_id}/undo/preview | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:504 | modulos/crm/crm/destino.py:481 | `self._guarded@484`, `self._guarded@486`, `self._guarded@487` | client_id | `matches` · G |
| crm.changes | crm | GET /api/crm/v1/clients/{client_id}/changes | persona | crm:leer / — | modulos/crm/crm/destino.py:500 | modulos/crm/crm/destino.py:284 | `self._person@286`, `self._readable@287`, `self._guarded@290` | client_id | `matches` · G |
| crm.clients | crm | GET /api/crm/v1/clients | persona | crm:leer / — | modulos/crm/crm/lectura.py:183 | modulos/crm/crm/lectura.py:126 | `permisos.allowed@159` | — | `matches` · H |
| crm.get-servicio-v1-sources | crm | GET /api/crm/servicio/v1/sources | servicio | crm:editar / — | modulos/crm/crm/rutas_escritura.py:139 | modulos/crm/crm/rutas_escritura.py:71 | `self.authority@89` | client_id | `matches` · I |
| crm.health | crm | GET /api/crm/v1/clients/{client_id}/health | persona | crm:leer / — | modulos/crm/crm/destino.py:499 | modulos/crm/crm/destino.py:292 | `self._person@295`, `self._readable@296`, `self._guarded@298` | client_id | `matches` · G |
| crm.ingest-batch-open | crm | POST /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/batches/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:109 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.ingest-batch-status | crm | GET /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/batches/{batch_id}/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:111 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.ingest-entries | crm | POST /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/batches/{batch_id}/entries/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:112 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.ingest-finalize | crm | POST /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/batches/{batch_id}/finalize/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:113 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.ingest-remap | crm | POST /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/sources/{source_id}/remap/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:110 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.ingest-run | crm | POST /api/crm/api/v1/workspaces/{workspace}/projects/{project_id}/analysis/crm/runs/ | servicio | — / — | modulos/crm/crm/rutas_ingesta.py:108 | modulos/crm/crm/rutas_ingesta.py:38 | `principales.authenticate@39` | project_id | `service-only` · J |
| crm.orders-import | crm | POST /api/crm/v1/orders/import | persona | crm:editar / — | modulos/crm/crm/pedidos.py:213 | modulos/crm/crm/pedidos.py:172 | `permisos.allowed@196` | — | `matches` · S |
| crm.orders-service | crm | GET /api/crm/v1/clients/{client_id}/orders | servicio | — / — | modulos/crm/crm/lectura_servicio.py:260 | modulos/crm/crm/lectura_servicio.py:240 | none found | client_id | `service-only` · K |
| crm.post-servicio-v1-imports-apply | crm | POST /api/crm/servicio/v1/imports/apply | servicio | crm:editar / — | modulos/crm/crm/rutas_escritura.py:143 | modulos/crm/crm/rutas_escritura.py:71 | `self.authority@89` | — | `matches` · I |
| crm.post-servicio-v1-imports-preview | crm | POST /api/crm/servicio/v1/imports/preview | servicio | crm:editar / — | modulos/crm/crm/rutas_escritura.py:142 | modulos/crm/crm/rutas_escritura.py:71 | `self.authority@89` | — | `matches` · I |
| crm.post-servicio-v1-sources-mapping-apply | crm | POST /api/crm/servicio/v1/sources/mapping/apply | servicio | crm:editar / — | modulos/crm/crm/rutas_escritura.py:141 | modulos/crm/crm/rutas_escritura.py:71 | `self.authority@89` | — | `matches` · I |
| crm.post-servicio-v1-sources-mapping-preview | crm | POST /api/crm/servicio/v1/sources/mapping/preview | servicio | crm:editar / — | modulos/crm/crm/rutas_escritura.py:140 | modulos/crm/crm/rutas_escritura.py:71 | `self.authority@89` | — | `matches` · I |
| crm.report-service | crm | GET /api/crm/v1/clients/{client_id}/report | servicio | — / — | modulos/crm/crm/lectura_servicio.py:259 | modulos/crm/crm/lectura_servicio.py:216 | none found | client_id | `service-only` · K |
| crm.result-adjustment | crm | GET /api/crm/v1/clients/{client_id}/results/{result_id}/adjustment | persona | crm:leer / — | modulos/crm/crm/destino.py:509 | modulos/crm/crm/destino.py:420 | `self._person@422`, `self._readable@423`, `self._allowed@427`, `self._guarded@429` | client_id | `matches` · G |
| crm.result-adjustment-preview | crm | POST /api/crm/v1/clients/{client_id}/results/{result_id}/adjustment/preview | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:510 | modulos/crm/crm/destino.py:460 | `self._guarded@461` | client_id | `matches` · G |
| crm.result-adjustment-set | crm | PUT /api/crm/v1/clients/{client_id}/results/{result_id}/adjustment | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:511 | modulos/crm/crm/destino.py:463 | `self._guarded@464` | client_id | `matches` · G |
| crm.resultados | anuncios | GET /api/anuncios/v1/clients/{client_id}/crm | persona | anuncios:leer / /api/anuncios/servicio/v1/clients/{client_id}/crm | modulos/anuncios/anuncios/app.py:4327 | modulos/anuncios/anuncios/app.py:3243 | `client_for@3246` | client_id | `mode-dependent` · E |
| crm.resultados-servicio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/crm | servicio | anuncios:leer / — | modulos/anuncios/anuncios/app.py:4400 | modulos/anuncios/anuncios/app.py:3243 | `client_for@3246`, `service_caller@3968`, `allowed@3990`, `servicio@4400` | client_id | `matches` · A |
| crm.resultados.actualizados | crm | POST crm.resultados.actualizados | servicio | crm:leer / — | not found | not found | not found | — | `event` · R |
| crm.results-service | crm | GET /api/crm/v1/clients/{client_id}/results | servicio | — / — | modulos/crm/crm/lectura_servicio.py:259 | modulos/crm/crm/lectura_servicio.py:198 | none found | client_id | `service-only` · K |
| crm.source-destination | crm | GET /api/crm/v1/clients/{client_id}/sources/{source_id}/destination | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:501 | modulos/crm/crm/destino.py:310 | `self._person@312`, `self._movable@313`, `self._allowed@316`, `self._guarded@321` | client_id | `matches` · G |
| crm.source-destination-preview | crm | POST /api/crm/v1/clients/{client_id}/sources/{source_id}/destination/preview | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:502 | modulos/crm/crm/destino.py:475 | `self._guarded@476` | client_id | `matches` · G |
| crm.source-destination-set | crm | PUT /api/crm/v1/clients/{client_id}/sources/{source_id}/destination | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:503 | modulos/crm/crm/destino.py:478 | `self._guarded@479` | client_id | `matches` · G |
| crm.source-mapping-preview | crm | POST /api/crm/v1/clients/{client_id}/sources/{source_id}/mapping/preview | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:506 | modulos/crm/crm/destino.py:402 | `self._guarded@403` | client_id | `matches` · G |
| crm.source-mapping-set | crm | PUT /api/crm/v1/clients/{client_id}/sources/{source_id}/mapping | persona | crm:leer, crm:editar / — | modulos/crm/crm/destino.py:507 | modulos/crm/crm/destino.py:405 | `self._guarded@406` | client_id | `matches` · G |
| crm.source-results | crm | GET /api/crm/v1/clients/{client_id}/sources/{source_id}/results | persona | crm:leer / — | modulos/crm/crm/destino.py:508 | modulos/crm/crm/destino.py:410 | `self._person@412`, `self._readable@413`, `self._allowed@416`, `self._guarded@418` | client_id | `matches` · G |
| crm.sources | crm | GET /api/crm/v1/clients/{client_id}/sources | persona | crm:leer / — | modulos/crm/crm/destino.py:498 | modulos/crm/crm/destino.py:275 | `self._person@277`, `self._readable@278`, `self._allowed@279`, `self._guarded@282` | client_id | `matches` · G |
| directorio.destinatarios | bff | GET /internal/directorio/v1/destinatarios | servicio | — / — | src/directorio.mjs:79 | src/directorio.mjs:67 | `authenticatedService@76` | — | `service-only` · P |
| directorio.nombres | bff | GET /internal/directorio/v1/nombres | servicio | — / — | src/directorio.mjs:79 | src/directorio.mjs:67 | `authenticatedService@76` | — | `service-only` · P |
| equipo.bajas | equipo | GET /api/equipo/v1/bajas | administracion | — / — | modulos/equipo/equipo/app.py:245 | modulos/equipo/equipo/app.py:130 | `personas.capabilities@135` | — | `role gate` · L |
| equipo.operar-baja | equipo | POST /api/equipo/v1/bajas/{id}/{operation} | administracion | — / — | modulos/equipo/equipo/app.py:246 | modulos/equipo/equipo/app.py:130 | `personas.capabilities@135` | — | `role gate` · L |
| equipo.personas | equipo | GET /api/equipo/v1/personas | administracion | — / — | modulos/equipo/equipo/app.py:244 | modulos/equipo/equipo/app.py:203 | `personas.capabilities@211` | — | `role gate` · L |
| equipo.preparar-baja | equipo | POST /api/equipo/v1/bajas | administracion | — / — | modulos/equipo/equipo/app.py:245 | modulos/equipo/equipo/app.py:130 | `personas.capabilities@135` | — | `role gate` · L |
| identidad.plane_persona | bff | GET /internal/identity/v1/plane/{uuid} | servicio | — / — | src/identity/resolve-plane.mjs:14 | src/identity/resolve-plane.mjs:12 | `authenticatedService@22` | — | `service-only` · P |
| identidades.listar | bff | GET /api/admin/identities | administracion | — / — | src/server.mjs:917 | src/server.mjs:917 | `currentActor@924` | — | `role gate` · M |
| invitaciones.listar | bff | GET /api/admin/invitations | administracion | — / — | src/server.mjs:1054 | src/server.mjs:1054 | `currentActor@1062` | — | `role gate` · M |
| jev.ajustes | bff | GET /internal/jev/v1/ajustes | servicio | — / — | src/jev.mjs:109 | src/jev.mjs:101 | none found | — | `service-only` · P |
| jev.estado | bff | PUT /internal/jev/v1/estado | servicio | — / — | src/jev.mjs:109 | src/jev.mjs:101 | none found | — | `service-only` · P |
| jev.panel | bff | GET /api/admin/jev | administracion | — / — | src/server.mjs:1201 | src/server.mjs:1201 | `jev.read@1204` | — | `role gate` · M |
| mfa.personas | bff | GET /api/admin/mfa | administracion | — / — | src/server.mjs:1020 | src/server.mjs:1020 | `currentActor@1027` | — | `role gate` · M |
| oiksys.cliente.cambiado | bff | POST oiksys.cliente.cambiado | servicio | — / — | not found | not found | not found | — | `event` · R |
| permisos.administracion | bff | GET /api/admin/permisos | administracion | — / — | src/server.mjs:1218 | src/server.mjs:1218 | `permisos.read@1221`, `permisos.update@1223`, `currentActor@1223` | — | `role gate` · M |
| permisos.administracion_editar | bff | PUT /api/admin/permisos | administracion | — / — | src/server.mjs:1218 | src/server.mjs:1218 | `permisos.read@1221`, `permisos.update@1223`, `currentActor@1223` | — | `role gate` · M |
| permisos.clientes | bff | GET /internal/permisos/v1/clientes | servicio | — / — | src/permisos.mjs:430 | src/permisos.mjs:409 | `authenticatedService@418`, `store.check@444` | — | `service-only` · P |
| permisos.comprobar | bff | GET /internal/permisos/v1/comprobar | servicio | — / — | src/permisos.mjs:431 | src/permisos.mjs:409 | `authenticatedService@418`, `store.check@444` | cliente | `service-only` · P |
| permisos.persona | bff | GET /internal/permisos/v1/personas/{user_id} | servicio | — / — | src/permisos.mjs:420 | src/permisos.mjs:409 | `authenticatedService@418` | — | `service-only` · P |
| personas.clientes | bff | GET /api/admin/clients | administracion | — / — | src/server.mjs:1108 | src/server.mjs:1108 | `roles.clients@1112` | — | `role gate` · M |
| personas.directorio | bff | GET /api/admin/people | administracion | — / — | src/server.mjs:1129 | src/server.mjs:1129 | `roles.directory@1133` | — | `role gate` · M |
| plane.campaign-piece | plane | GET /api/v1/workspaces/{slug}/tableros-campaigns/{plane_project_id}/pieces/{piece_id} | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:51 | plane/overlay-api/adds/apps/api/plane/api/views/tableros_campaigns.py:187 | `guard@188` → `require_service_principal@125`: `oiksys-tableros`, `tableros-campaigns` | plane_project_id (Plane project UUID) | `service-only` · Q |
| plane.campaigns | plane | GET /api/v1/workspaces/{slug}/tableros-campaigns/{plane_project_id}/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:50 | plane/overlay-api/adds/apps/api/plane/api/views/tableros_campaigns.py:138 | `guard@139` → `require_service_principal@125`: `oiksys-tableros`, `tableros-campaigns` | plane_project_id (Plane project UUID) | `service-only` · Q |
| plane.encargo | anuncios | GET /api/anuncios/v1/clients/{client_id}/encargos/{work_item_id} | persona | anuncios:leer, plane:leer / /api/anuncios/servicio/v1/clients/{client_id}/encargos/{work_item_id} | modulos/anuncios/anuncios/app.py:4309 | modulos/anuncios/anuncios/app.py:1111 | `person@1114`, `encargos.autorizar@1127`, `guard_encargos@4309` | client_id | `matches` · F |
| plane.encargo-servicio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/encargos/{work_item_id} | servicio | anuncios:leer, plane:leer / — | modulos/anuncios/anuncios/app.py:4411 | modulos/anuncios/anuncios/app.py:1111 | `person@1114`, `encargos.autorizar@1127`, `service_caller@4003`, `servicio_encargos@4411` | client_id | `matches` · B |
| plane.encargos | anuncios | GET /api/anuncios/v1/clients/{client_id}/encargos | persona | anuncios:leer, plane:leer / /api/anuncios/servicio/v1/clients/{client_id}/encargos | modulos/anuncios/anuncios/app.py:4308 | modulos/anuncios/anuncios/app.py:959 | `person@963`, `encargos.listar@992`, `guard_encargos@4308` | client_id | `matches` · F |
| plane.encargos-servicio | anuncios | GET /api/anuncios/servicio/v1/clients/{client_id}/encargos | servicio | anuncios:leer, plane:leer / — | modulos/anuncios/anuncios/app.py:4411 | modulos/anuncios/anuncios/app.py:959 | `person@963`, `encargos.listar@992`, `service_caller@4003`, `servicio_encargos@4411` | client_id | `matches` · B |
| plane.oidc-link-create | plane | POST /api/v1/workspaces/{slug}/oidc-links/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:44 | plane/overlay-api/adds/apps/api/plane/api/views/oidc_link.py:90 | `write@91` → `authenticate@97` → `require_service_principal@56`: `oiksys-bff-oidc-link`, `oidc-link` | body: plane_user_id, issuer, subject | `service-only` · Q |
| plane.oidc-link-delete | plane | DELETE /api/v1/workspaces/{slug}/oidc-links/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:44 | plane/overlay-api/adds/apps/api/plane/api/views/oidc_link.py:93 | `write@94` → `authenticate@97` → `require_service_principal@56`: `oiksys-bff-oidc-link`, `oidc-link` | body: plane_user_id, issuer, subject | `service-only` · Q |
| plane.oidc-links | plane | GET /api/v1/workspaces/{slug}/oidc-links/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:44 | plane/overlay-api/adds/apps/api/plane/api/views/oidc_link.py:64 | `authenticate@65` → `require_service_principal@56`: `oiksys-bff-oidc-link`, `oidc-link` | none; lists workspace members | `service-only` · Q |
| plane.people | plane | GET /api/v1/workspaces/{slug}/nexo-people/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:40 | plane/overlay-api/adds/apps/api/plane/api/views/nexo_people.py:52 | `guard@53` → `require_service_principal@41`: `oiksys-equipo`, `nexo-people` | none; lists workspace people | `service-only` · Q |
| plane.people-visibility | plane | GET /api/v1/workspaces/{slug}/nexo-people/visibility/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:41 | plane/overlay-api/adds/apps/api/plane/api/views/nexo_people.py:88 | `guard@89` → `require_service_principal@41`: `oiksys-equipo`, `nexo-people` | none; lists workspace people and their visible projects | `service-only` · Q |
| plane.people-write | plane | POST /api/v1/workspaces/{slug}/nexo-people/writes/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:42 | plane/overlay-api/adds/apps/api/plane/api/views/nexo_people_write.py:64 | `guard@65` → `require_service_principal@53`: `oiksys-equipo-escritura`, `nexo-people-write` | body: target_user_id (Plane user UUID) | `service-only` · Q |
| plane.people-write-close | plane | POST /api/v1/workspaces/{slug}/nexo-people/writes/{key}/close/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:43 | plane/overlay-api/adds/apps/api/plane/api/views/nexo_people_write.py:136 | `guard@137` → `require_service_principal@53`: `oiksys-equipo-escritura`, `nexo-people-write` | key (idempotency UUID); no person | `service-only` · Q |
| plane.person-projects | plane | GET /api/v1/workspaces/{slug}/nexo-people/{member_id}/projects/ | servicio | — / — | plane/overlay-api/adds/apps/api/plane/api/urls/analysis.py:52 | plane/overlay-api/adds/apps/api/plane/api/views/nexo_people.py:72 | `guard@73` → `require_service_principal@41`: `oiksys-equipo`, `nexo-people` | member_id (Plane user UUID) | `service-only` · Q |
| roles.personas | bff | GET /api/admin/roles | administracion | — / — | src/server.mjs:1096 | src/server.mjs:1096 | `roles.list@1098`, `currentActor@1101` | — | `role gate` · M |

## Table 2: guard inventory

| Identifier | Definition (`path:line`) | Signature line |
|---|---|---|
| `ajustes.save` | `modulos/anuncios/anuncios/ajustes.py:120` | `async def save(conn, client_id: str, values: dict[str, Decimal \| None], person: str) -> None:` |
| `ajustes_generales.save` | `modulos/anuncios/anuncios/ajustes_generales.py:75` | `async def save(conn, values: dict, person: str) -> None:` |
| `allowed` | `modulos/anuncios/anuncios/app.py:3848` | `async def allowed(http: httpx.AsyncClient, token: str, actor: str, cliente: str, *, accion: str = "leer",` |
| `automation_write` | `modulos/anuncios/anuncios/app.py:3429` | `async def automation_write(request: Request, fn) -> JSONResponse:` |
| `automatizacion.save_rule` | `modulos/anuncios/anuncios/automatizacion.py:235` | `async def save_rule(conn, client_id, actor, data, object_id=None, *, now):` |
| `automatizacion.save_task` | `modulos/anuncios/anuncios/automatizacion.py:305` | `async def save_task(conn, client_id, actor, data, object_id=None, *, now, can_manage):` |
| `automatizacion.task_action` | `modulos/anuncios/anuncios/automatizacion.py:362` | `async def task_action(conn, client_id, actor, identity, action, data, *, now, can_manage):` |
| `can_link` | `modulos/anuncios/anuncios/app.py:1409` | `async def can_link(who: identidad.Person, client: datos.Client) -> bool:` |
| `client_for` | `modulos/anuncios/anuncios/app.py:766` | `async def client_for(request: Request) -> datos.Client:` |
| `comentarios.create` | `modulos/anuncios/anuncios/comentarios.py:205` | `async def create(conn, client_id: str, ad_id: str \| None, persona: str, body: str, now: datetime,` |
| `comentarios.delete` | `modulos/anuncios/anuncios/comentarios.py:243` | `async def delete(conn, client_id: str, ad_id: str \| None, comment_id: str, persona: str, now: datetime) -> None:` |
| `comentarios.listing` | `modulos/anuncios/anuncios/comentarios.py:168` | `async def listing(conn, client_id: str, ad_id: str \| None, persona: str, limit: int, cursor: str \| None) -> dict:` |
| `comentarios.update` | `modulos/anuncios/anuncios/comentarios.py:229` | `async def update(conn, client_id: str, ad_id: str \| None, comment_id: str, persona: str, body: str,` |
| `comment_call` | `modulos/anuncios/anuncios/app.py:2300` | `async def comment_call(fn):` |
| `comment_scope` | `modulos/anuncios/anuncios/app.py:2260` | `async def comment_scope(request: Request, *, writing: bool,` |
| `conciliacion_sombra.reconcile` | `modulos/anuncios/anuncios/conciliacion_sombra.py:159` | `async def reconcile(conn, client_id: str, plan_id: str, actor: str, data, now: datetime) -> dict:` |
| `correcciones.guardar` | `modulos/anuncios/anuncios/correcciones.py:71` | `async def guardar(conn, *, actor: str, client_id: str, ad_id: str, snapshot: dict, now: datetime) -> dict:` |
| `corrected` | `modulos/anuncios/anuncios/app.py:2341` | `async def corrected(who, cid: str, ad_id: str \| None, correction: dict \| None) -> dict \| None:` |
| `encargos.autorizar` | `modulos/anuncios/anuncios/encargos.py:65` | `async def autorizar(client, *, person, client_id, permisos_url, registro_url, servicio_token,` |
| `encargos.listar` | `modulos/anuncios/anuncios/encargos.py:92` | `async def listar(client, *, person, client_id, permisos_url, registro_url, servicio_token,` |
| `escritura_sombra.aprobar` | `modulos/anuncios/anuncios/escritura_sombra.py:510` | `async def aprobar(conn, client_id: str, proposal_id: str, actor: str, now: datetime, plan_hash: str) -> tuple[str, bool]:` |
| `escritura_sombra.planificar` | `modulos/anuncios/anuncios/escritura_sombra.py:456` | `async def planificar(conn, client_id: str, proposal_id: str, actor: str, now: datetime, *, origin: str = "web") -> dict:` |
| `guard_encargos` | `modulos/anuncios/anuncios/app.py:1360` | `def guard_encargos(handler):` |
| `informe_correo.guardar_config` | `modulos/anuncios/anuncios/informe_correo.py:311` | `async def guardar_config(conn, client_id: str, ids: list[str], actor: str) -> None:` |
| `jev_visual_ajustes.reset` | `modulos/anuncios/anuncios/jev_visual_ajustes.py:159` | `async def reset(conn, actor: str, revision, *, now=None) -> dict:` |
| `jev_visual_ajustes.save` | `modulos/anuncios/anuncios/jev_visual_ajustes.py:136` | `async def save(conn, actor: str, command, *, now=None) -> dict:` |
| `jev_visual_leer_ahora.estimate` | `modulos/anuncios/anuncios/jev_visual_leer_ahora.py:280` | `async def estimate(conn, actor: str, scope, *, today: date, now: datetime \| None = None) -> dict:` |
| `jev_visual_leer_ahora.read_now` | `modulos/anuncios/anuncios/jev_visual_leer_ahora.py:291` | `async def read_now(conn, actor: str, token, *, today: date, now: datetime \| None = None, env=None) -> dict:` |
| `lecturas.clients` | `modulos/anuncios/anuncios/lecturas.py:728` | `def clients(dataset: datos.Dataset, visible: dict[str, str]) -> dict:` |
| `lineas_ajustes.save` | `modulos/anuncios/anuncios/lineas_ajustes.py:278` | `async def save(conn, client_id: str, change: dict, person: str \| None, *, auto: bool = False,` |
| `load_client` | `modulos/anuncios/anuncios/app.py:779` | `async def load_client(request: Request, who: identidad.Person, raw: str, *,` |
| `may_edit` | `modulos/anuncios/anuncios/app.py:2522` | `async def may_edit(who: identidad.Person, oiksys_id: str) -> None:` |
| `may_edit_all` | `modulos/anuncios/anuncios/app.py:2868` | `async def may_edit_all(who: identidad.Person, action: str = "editar") -> None:` |
| `notas_informe.create` | `modulos/anuncios/anuncios/notas_informe.py:111` | `async def create(conn, client_id: str, bounds: tuple[date, date], persona: str, body: str, now: datetime) -> dict:` |
| `notas_informe.delete` | `modulos/anuncios/anuncios/notas_informe.py:133` | `async def delete(conn, client_id: str, note_id: str, persona: str, now: datetime) -> None:` |
| `notas_informe.listing` | `modulos/anuncios/anuncios/notas_informe.py:85` | `async def listing(conn, client_id: str, bounds: tuple[date, date], persona: str) -> dict:` |
| `notas_informe.update` | `modulos/anuncios/anuncios/notas_informe.py:120` | `async def update(conn, client_id: str, note_id: str, persona: str, body: str, now: datetime) -> dict:` |
| `note_call` | `modulos/anuncios/anuncios/app.py:2410` | `async def note_call(fn):` |
| `ok` | `modulos/anuncios/anuncios/app.py:874` | `def ok(body: dict) -> JSONResponse:` |
| `on_open` | `modulos/anuncios/anuncios/app.py:1620` | `async def on_open(who: identidad.Person, cid: str, aid: str, oiksys_id: str \| None, result: dict) -> None:` |
| `permisos.allowed` | `modulos/crm/crm/permisos.py:13` | `async def allowed(client: httpx.AsyncClient, url: str, token: str, person_id: str, client_id: str,` |
| `person` | `modulos/anuncios/anuncios/app.py:594` | `async def person(request: Request, *, write: str \| None = None) -> identidad.Person:` |
| `personas.capabilities` | `modulos/equipo/equipo/personas.py:58` | `async def capabilities(client: httpx.AsyncClient, url: str, token: str, claims: dict) -> tuple[bool, bool]:` |
| `pg.clients` | `modulos/anuncios/anuncios/pg.py:90` | `async def clients(conn, visible: dict[str, str]) -> dict:` |
| `principales.authenticate` | `modulos/crm/crm/principales.py:33` | `def authenticate(principals, name: str \| None, token: str \| None) -> frozenset[str] \| None:` |
| `proposal_hint` | `modulos/anuncios/anuncios/app.py:2525` | `async def proposal_hint(request: Request, who: identidad.Person, cid: str) -> bool:` |
| `propuestas.decide` | `modulos/anuncios/anuncios/propuestas.py:164` | `async def decide(conn, client_id: str, proposal_id: str, actor: str, now: datetime, *, decision: str,` |
| `propuestas_manual.create` | `modulos/anuncios/anuncios/propuestas_manual.py:110` | `async def create(conn, client_id: str, author: str, data, now: datetime) -> str:` |
| `self._allowed` | `modulos/crm/crm/destino.py:229` | `async def _allowed(self, person, client_ids, action):` |
| `self._guarded` | `modulos/crm/crm/destino.py:252` | `async def _guarded(self, request, work):` |
| `self._movable` | `modulos/crm/crm/destino.py:300` | `async def _movable(self, request, person, source_id):` |
| `self._person` | `modulos/crm/crm/destino.py:223` | `async def _person(self, request):` |
| `self._readable` | `modulos/crm/crm/destino.py:234` | `async def _readable(self, request, person):` |
| `self.authority` | `modulos/crm/crm/escritura_store.py:23` | `def __init__(self, permissions_url, registry_url, token, actor):` |
| `service_caller` | `modulos/anuncios/anuncios/app.py:3937` | `async def service_caller(request: Request, template: str \| None = None) -> tuple[ingesta.Principal, str, str]:` |
| `servicio` | `modulos/anuncios/anuncios/app.py:3965` | `def servicio(handler):` |
| `servicio_encargos` | `modulos/anuncios/anuncios/app.py:4001` | `def servicio_encargos(handler):` |
| `who.clients` | `modulos/anuncios/anuncios/identidad.py:57` | `clients: dict[str, str]` |
| `who.level` | `modulos/anuncios/anuncios/identidad.py:59` | `def level(self, client_id: str) -> str \| None:` |
| `with_names` | `modulos/anuncios/anuncios/app.py:2251` | `async def with_names(item: dict) -> dict:` |
| `authenticatedService` | `src/permisos.mjs:392` | `export function authenticatedService(services, authorization) {` |
| `currentActor` | `src/acceso.mjs:13` | `export async function currentActor(tx, roles, identity, sessionId, at, anchorHolds) {` |
| `jev.read` | `src/jev.mjs:87` | `async read(actor) {` |
| `myClients` | `src/my-clients.mjs:27` | `export async function myClients(permisos, identity, planeKnown) {` |
| `myPermissions` | `src/my-permissions.mjs:9` | `export async function myPermissions(permisos, userId) {` |
| `permisos.person` | `src/permisos.mjs:262` | `async person(userId, handle = this.db) {` |
| `permisos.read` | `src/permisos.mjs:85` | `async read(actor, registro = null) {` |
| `permisos.update` | `src/permisos.mjs:116` | `async update(actor, body, authorized, registro = null) {` |
| `registry.create` | `src/clientes.mjs:106` | `async create(actorId, body, authorized, newId = newClientId) {` |
| `registry.update` | `src/clientes.mjs:121` | `async update(actorId, id, body, authorized) {` |
| `registryService` | `src/clientes.mjs:194` | `export function registryService(services, authorization) {` |
| `roles.clients` | `src/roles.mjs:80` | `async clients(actor) {` |
| `roles.directory` | `src/roles.mjs:73` | `async directory(actor) {` |
| `roles.effective` | `src/roles.mjs:16` | `async effective(identity, handle = this.db) {` |
| `roles.list` | `src/roles.mjs:45` | `async list(actor) {` |
| `sectionAccess.read` | `src/acceso.mjs:46` | `async read(actor) {` |
| `sectionAccess.update` | `src/acceso.mjs:59` | `async update(actor, body, authorized) {` |
| `settings.read` | `src/ajustes.mjs:51` | `async read(actor) {` |
| `settings.update` | `src/ajustes.mjs:61` | `async update(actor, body, authorized = null) {` |
| `store.check` | `src/permisos.mjs:321` | `async check(userId, appId, action, client = null, tx = null) {` |
| `visibleClients` | `src/search.mjs:8` | `export async function visibleClients(permisos, personId) {` |

## Views API

`oiksys-views.v1` is shell presentation, not a capability. All routes require a current team session;
all writes verify CSRF and recheck membership, session and the OIDC anchor in the transaction. The
flag `OIKSYS_BFF_VIEWS` closes the entire API before authentication when disabled.

| Routes | Verdict | Guard |
|---|---|---|
| `GET /api/views/v1`, `GET /active`, `GET /catalogue`, `PUT /active`, `POST /`, `POST /{id}/copy` | `self` | Team; views and catalogue are filtered for the caller |
| `PUT /{id}`, `DELETE /{id}` | `self` / `role gate` | Author or `can_manage_roles`, rechecked in the transaction |
| `PUT /defaults` | `role gate` | `can_manage_roles`, rechecked in the transaction |
