# The file that describes a tool or an application: `oiksys-modulo.v1`

`oiksys-modulo.json` says what something is, who answers for it and what it asks for. **Asking for something grants
nothing:** permissions are given in Administración and checked by the API that answers.

| `tipo` | What it is | Who reads the file |
|---|---|---|
| `herramienta-ligera` (B1) | A page of the team at `/m/<nombre>/`, without a server | The [kit](../../devkit/README.md), whoever reviews it, and the portal |
| `modulo-completo` (B2) | The same, with a server and data of its own | The same |
| `aplicacion` | A server that a company installs beside the portal | The portal and the kit, when they start |

A field that is not here is an error. Within v1 only optional fields are added.

## Tool fields

| Field | Required | Rule |
|---|---|---|
| `schema` | yes | `"oiksys-modulo.v1"` |
| `nombre` | yes | `^[a-z][a-z0-9-]{1,30}[a-z0-9]$`, unique among published tools. Reserved: `anuncios`, `crm`, `equipo`, `tableros`, `issues`, `api`, `internal`, `m`, `admin`, `auth`, `nexo`, `_shell`, and the names and paths of the applications of the installation |
| `titulo` | yes | Name in the menu, 1 to 60 characters, without the product's name |
| `descripcion` | yes | What it is for, 1 to 280 characters |
| `tipo` | yes | `herramienta-ligera` (B1, only a page) or `modulo-completo` (B2, with its own API and database) |
| `ruta` | yes | Exactly `/m/<nombre>/` |
| `version` | yes | `MAJOR.MINOR.PATCH` |
| `dueno` | yes | `{"nombre", "correo"}`: the person who answers for it. 120 and 254 characters at most |
| `capacidades` | yes | `{"id", "version"}` from [the catalogue](oiksys-capacidades-v1.md), 50 at most, without repeats. One on trial only in a `personal` tool |
| `permisos` | yes | Sorted list of `app:acción`: **exactly** the union of what its capabilities ask for |
| `datos_propios` | yes | `null` in a B1. In a B2, see below |
| `servidor` | only B2 | `{"memoria_mb": n}`, from 64 to 512: the container's limit |
| `publicacion` | yes | `{"nivel": "personal"\|"grupo"\|"general"}`; with `grupo`, also `"roles"` from the installation’s `roles.json`, excluding `client` |
| `area` | no | `{"id", "titulo"}`: the menu area. Without it, «Herramientas» |
| `bloques` | no | Up to four blocks for Inicio or for a client's page |

```json
{
  "schema": "oiksys-modulo.v1",
  "nombre": "resumen-clientes",
  "titulo": "Resumen de clientes",
  "descripcion": "Gasto, leads y coste por lead de cada cliente que ves, frente al periodo anterior.",
  "tipo": "herramienta-ligera",
  "ruta": "/m/resumen-clientes/",
  "version": "0.1.0",
  "dueno": {"nombre": "Persona de ejemplo", "correo": "persona@oiksys.example"},
  "capacidades": [{"id": "bff.clientes", "version": "1"}, {"id": "anuncios.totales", "version": "1"}],
  "permisos": ["anuncios:leer"],
  "datos_propios": null,
  "publicacion": {"nivel": "personal"}
}
```

The kit checks the file, and the code against it, with [`devkit comprobar`](../../devkit/check/README.md): the tool may read
only what `capacidades` lists. A change in `capacidades`, `permisos`, `datos_propios` or `tipo` gets a full review. One in
the page, the texts, `area` or `bloques` gets a light one, unless it brings a new capability. Going from `personal` to
`grupo` or `general` is a new approval.

## Areas and blocks

**The portal checks both and does not draw them yet:** every tool goes in «Herramientas», and a block can only be tried in
the simulator of the kit.

**`area`.** `id` follows the rule of `nombre`; `titulo` has 1 to 40 characters. `estudio` and `paid` belong to the
portal. Any other area exists from the first published tool that names it, and one `id` always has one title.

**`bloques[]`.**

| Field | Rule |
|---|---|
| `id` | `^[a-z][a-z0-9-]{0,30}[a-z0-9]$`, unique in the manifest |
| `titulo` | 1 to 60 characters |
| `lugar` | `inicio` or `cliente` |
| `documento` | An HTML file of the build, not `index.html`, one for each block |
| `alto` | `s`, `m` or `l` |

A block runs in the same box as the page ([`oiksys-caja.v1`](oiksys-caja-v1.md)) and reads only what the manifest
lists. It needs a loading, an empty, an error and a no-permission state. A `cliente` block gets the client's `cl_…` through the channel, never in
the address, and reads only that client.

## Full modules (B2)

The page works as in a B1. A B2 adds a server at `/api/m/<nombre>/` and its own data.

```json
"datos_propios": {"base": "postgres", "que": "…", "datos_personales": false, "retencion_dias": 90,
                  "alcance": "cliente", "clientes_de": "clientes"}
```

`que` has 1 to 280 characters and `retencion_dias` goes from 1 to 3650. `alcance` says whose each row is:

- `persona`: of whoever is asking. Nobody else reads or changes it.
- `herramienta`: of everyone who may use the tool.
- `cliente`: each row has a `cl_…`, and only who may `leer` that client in `clientes_de` reads it. The server asks
  [`/me`](oiksys-identity-v1.md#me) on each request. A client the person does not see is 404.

`clientes_de` is always written:

- **`clientes`, unless there is a reason:** everybody of the team who sees that client. Every company has that list, and
  `devkit crear` writes it.
- `anuncios`, `crm`, `tableros`, or an application of the installation that is by client and has `leer`: only who may read that
  client there. It is for what comes from that application, and a company without it cannot use the tool.

**A tool has one list in all its versions,** because its rows stay and another list would show them to people who did not see
them: `client_list_changed`. It is the same after a version without rows of clients, after going back to an older one and under
another name. If an earlier version cannot be read to compare it, it is a no too: `earlier_version_unreadable`. For another
list, publish another tool. One that is withdrawn and published again is another: it has a new UUID, and never the database
of the one before.

**Storing never widens what someone sees.** `herramienta` rows hold only what people write in the tool, never the
result of a read nor something worked out from it. A result is stored under `cliente` only if the capability's one
permission is `<clientes_de>:leer`; otherwise, only under `persona`. The kit cannot see where a value comes from: the
review checks it.

### The API

- `GET`, `POST`, `PUT`, `PATCH` and `DELETE`; JSON; 256 KiB in and 4 MiB out; errors as `{"error": {"code": "…"}}`.
- `GET /api/m/<nombre>/salud` is the only route without identity.
- The rest arrive with `X-Oiksys-Identity`, signed by the portal for `herramienta:<uuid>` and valid for 15 s. The
  portal signs only if the person may use the tool. The server checks it and then applies `alcance`.
- With `alcance: cliente`, a route that gives the rows of several clients together asks `/me` once in each request, and gives
  only rows of the clients that it answers. If `/me` does not answer it is 503, never a part.
- It may call its database and, with `alcance: cliente`, `/internal/identity/v1/me`. Nothing else.
- The proxy has to add `nosniff` and `Content-Security-Policy: sandbox; default-src 'none'` to every answer.
- No bodies, identities or rows in the logs.

The page calls it with `callOwnApi(path, {method, query, body})`, through the portal, without redirects. Writing
anywhere else in OikSys is an action of the catalogue, with its preview and its confirmation.

### Server and data

- Node 24, TypeScript and pnpm. The kit brings a fixed `oiksys/server` that nobody edits.
- One database and one role for each tool, tied to its UUID and not to its name.
- Numbered SQL migrations, `migrations/NNNN_<what>.sql`, that only add.
- The server deletes what is older than `retencion_dias` once a day, and a test proves it.
- One container for each version, read-only, without root, and with no way out except its database and `/me`. The new
  one starts beside the old one and gets the traffic when its health check passes.

## The identity of a tool

The portal gives each tool a UUID when it is first published. Permissions, data and builds belong to it. A new version and
a new title keep it, and so does a change of name in the register (`src/tool-registry-cli.mjs`);
[the command that publishes](../../deploy/herramientas/README.md) refuses one. A name used again after a withdrawal gets a
new UUID, without permissions or data. If the build, the register and the active version do not match, the tool is not
served.

The command publishes a build only with the `digest` that its reviewer recorded: the SHA-256 of its files, this one
included. It never gives access, and does not take a `personal` tool. Both review and publication check HTML assets
and JavaScript imports and re-exports with literal paths in the build. They never execute its scripts.

Withdrawal closes the UUID in the registry before archiving the folder. Repeat `withdraw` with that UUID after
an interruption. It finishes the archive or confirms the retirement with `retired` if the archive already
exists. If another active UUID has the name and the archive is missing, the command returns
`tool_identity_mismatch`. In either case it leaves the new publication alone.

## Installation applications

`modules/<nombre>/oiksys-modulo.json`, beside the `roles.json` that turns the application on.
Since 30 December 2026, `piezas`, `estudio`, `resultados` and `planificador` are reserved both as application names
and as paths. Check `nombre` and `ruta` before updating. An application using either is left out of the catalogue.
These reservations do not apply to [tools](#tool-fields) under `/m/`.

[How to add one](../one-file-per-module.md) has a complete example. It takes `schema`, `titulo`, `descripcion`, `version`
and `dueno` as above, and:

| Field | Required | Rule |
|---|---|---|
| `nombre` | yes | The name of its folder. It is the ID of its permissions and the `aud` of its [identity](oiksys-identity-v1.md) |
| `ruta` | yes | `/<path>/`, with the rule of `nombre`. Its page goes there and its API in `/api/<path>/` |
| `tipo` | yes | `"aplicacion"` |
| `capacidades` | yes | Up to 50 `{"id", "version"}`, no `id` twice: `^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$` and `^[1-9]\d{0,3}$` |
| `permisos` | yes | Up to 50 `app:acción`, sorted and without repeats. It is not compared with `capacidades` |
| `publicacion` | yes | `{"nivel": "personal"\|"grupo"\|"general"}`; with `grupo`, also `"roles"`, from 1 to 50 without repeats, each `^[a-z][a-z0-9_-]{0,40}$` and not `client` |
| `datos_propios` | yes | `null`, or what its server keeps: `{"base", "que", "datos_personales", "retencion_dias"}`, with 1 to 60 characters, 1 to 280, a boolean and a whole number from 1 |
| `servidor` | yes | `{"salud", "protegida", "timeout_s"}`: two different addresses (below), the first the only one without a pass, and a whole number of seconds from 1 to 60. Also `salida`, if it needs [a program from outside](oiksys-way-out-v1.md#1-what-an-application-declares), and then `por_cliente` has to be `true`; or `correo`, if it reads [the mail of a person](oiksys-mail-v1.md#1-what-is-declared-and-accepted), and then it has to be `false`; or `mcp`, if it is [a program with an MCP of its own](oiksys-outside-mcp-v1.md#1-the-card), and then `false` too; or `bot`, if it is [a bot of the company](oiksys-telegram-v1.md#1-the-card), with `false` again and `interfaz.menu` in `false` |
| `acceso` | yes | `{"por_cliente", "acciones"}`: whether its permissions are by client, and from 1 to 32 actions, `^[a-z][a-z0-9-]{0,31}$`, each with its name in Spanish of 1 to 60 characters: `{"leer": "Leer"}` |
| `interfaz` | yes | `{"menu"}`: whether it has a page. With `false` it is only an API. The drawing of its entry [is not of this file](installation-vocabulary.md#directory-and-application-icons) |

- **No text of a package has characters that are not seen or that change what is read,** because whoever installs reads them in a terminal
  before saying yes: control and format characters, separators of lines and paragraphs, U+E0000 to U+E0FFF, and the others that no screen draws, as U+034F, U+115F or a variation selector (U+FE00 to U+FE0F) that is not one alone after its emoji. `review-app`, `add-app`
  and `update-app` refuse them. An application that was installed before with some of them is still read and goes on
  working, but it cannot be updated with a package that has them.
- `capacidades`, `permisos` and `publicacion` only inform: they register nothing and give nothing.
- `acceso` limits what the server of the application answers. It does not limit its page, which runs under the portal's
  own address and [can do what the person who opens it can](../one-file-per-module.md#what-you-are-trusting).
- An address of the application is `/api/<path>/` and one or more segments of
  `a-z`, `0-9`, `_` and `-`, without a final `/`, 200 characters at most. The first segment is not `_key`, which is of [the page of the
  key](oiksys-way-out-v1.md#5-how-a-key-arrives).
- In `roles.json`, beside its `roles`, one with `salida` has `outside`, the address that whoever installs accepted. Without it, or
  with one that does not fit what it declares, the application is left out. A [private HTTPS destination](oiksys-way-out-v1.md#private-https-destinations)
  also has `private_outside: true`, written by the installer when the operator chooses `--private-outside`.
  This field is valid only for HTTPS with a personal key. The catalogue rejects any other value and any
  use with a company key or a lab HTTP address.
- `interfaz` also takes `inicio` and `cliente`, two such addresses, and `busqueda`, a list of its actions without repeats. `inicio` also gets a `POST` when its rows
  [can be finished in Inicio](oiksys-work-v1.md#finishing-a-row-of-an-application).
  [Installed applications](oiksys-work-v1.md#installed-applications) says what the first two answer. The portal asks for them only with
  `"menu": true`, because a row opens the page, and for whoever has an action called `leer`. `cliente` also needs `por_cliente`.
  For Buzón and Slack, [`mail.recent@1`](oiksys-mail-v1.md#the-last-messages-with-a-client) and
  [`slack.recent@1`](oiksys-outside-mcp-v1.md#the-channel-on-a-client-card) declare the client scope on
  the read and use that same endpoint for personal messages. The account permission remains personal.
  An update can add either address or both under those conditions. Existing addresses stay in place.
  With `leer` in `busqueda`, the search of the portal asks the application [what it finds](oiksys-work-v1.md#what-an-application-finds)
  at `/api/<path>/v1/buscar`. Any other action there is reserved: nothing reads it yet.
- Neither the name nor the path can be one of the portal's. The title cannot be that of a built-in application or of a
  section of the menu.
- If two applications want the same name or path, the first valid one of `roles.json` keeps it.
- The file is a regular one, in UTF-8, of 64 KiB at most. The portal reads it when it starts. One that is not valid leaves
  only that application out, with a line in the server's output that says which file and field.

### Package for the standalone server

The [installer](../install.md#install-a-reviewed-application) takes a directory containing the existing
`oiksys-modulo.json` and a self-contained `server/` tree of regular files and directories. Its entry point is
`server/index.mjs`. No new fields are required by the manifest. Other installations may supply a different runtime.
The standalone server reserves the page path `/source/` for the release archive.

- Before `update` or `rollback` closes the portal, the destination release loads the live installation's catalogue
  read-only in its own image. It must recognize all installed applications and their policies. A mismatch stops the
  change before maintenance and names the affected applications.
- `review-app` fingerprints exactly the files installed. `add-app` and `update-app` take the reviewer's `--digest` and
  check the staged copy before publication. Without it they accept only an application that the running release brings in
  `deploy/<name of the directory>`, with the same digest as there: that one was reviewed with the commit of the release.
  Any other package without a digest is refused. As in the kit's [bundleDigest](../../src/tool-registry.mjs), hash the
  manifest then the files under `server/` in depth-first order, sorting names by UTF-16 code unit. For each file
  feed SHA-256 the UTF-8 bytes of `JSON.stringify([relativePath, byteLength])`, a newline and the raw bytes.
  Paths use `/` relative to the package root. Other top-level entries and empty directories are not installed.
- During review, installation and update, each terminal row that includes package text starts with `|`.
  The installer wraps the text to fit the terminal, at most 80 columns. Just before asking for confirmation
  it counts new actions and places, changed texts (including action labels), proposed personal key steps,
  new or changed agent reads, new or changed changes that agents prepare, and new or extended routes out. An unchanged set of steps counts as zero.
- The installer runs `node /server/index.mjs` with Node 24 from the installed release. The working directory is
  `/server`, user and group 1000. Listen on port 8080 on all IPv4 interfaces. Serve the original public paths.
  Bundle dependencies and assets locally. There are no install scripts, external downloads or outgoing Internet access.
  With a [company key](oiksys-adverts-v1.md), the application receives complete reads on a private listener and asks the way out which ones are published.
  One that declares `salida` for personal keys asks [`http://way-out:8082`](oiksys-way-out-v1.md#3-what-happens-with-each-request), and has the accepted address in `OIKSYS_OUTSIDE` to write links.
- No application leaves a script installed in the browser: the proxy answers 403 to a request with the header `Service-Worker`.
- The filesystem is read-only except for temporary space and, when `datos_propios` is set, a private, persistent
  `/data` directory. Put the application's own database there. Each application implements its declared retention.
  The container has 256 MiB of memory, half a CPU and at most 64 processes or threads. The default installation
  shares disk space with PostgreSQL without a per-application quota.
- **Told to end, it finishes what it has in hand and ends** ([`ending.mjs`](../../deploy/server/ending.mjs), which the installer loads
  before it, so a package needs nothing for it). It gets no more requests, the ones under way are answered, and the process ends when
  nothing holds it and whoever asked has the whole answer, also somebody slow. A timer that repeats does: write `setInterval(…).unref()`, or every closing waits for it. After ten seconds it is
  stopped wherever it is, so save in one transaction and answer after it. Its way out ends after it.
- `TZ` is the time zone of the company (`installation.timeZone`): today, on the server, is its day.
- `OIKSYS_APPLICATION` is the audience and `OIKSYS_ORIGIN` the issuer. Verify the
  [signed pass](oiksys-identity-v1.md#the-pass) with the public JWK in `/run/identity.jwk`.
  The portal gives the same one again for some seconds, so a good one may arrive with three left and run out on its way. Whoever
  opens a page with one like that gets a 302 to the same address and never a code: the portal then gives another pass, or the
  sign-in. For any other request it is a 401, and nothing is done.
  The proxy forwards the pass, method, URI, body, content type and Accept. It drops browser credentials and
  other browser headers, strips response cookies and marks responses private and non-cacheable.
- Use `http://proxy:8081/internal/identity/v1/me` with that pass. For
  [permission checks](oiksys-permisos-v1.md#questions-from-a-service) use `http://proxy:8081/internal/permisos/v1/`
  with the bearer credential in `/run/secrets/service`. It covers only this application. Check the exact action
  and client on each request. Deny when identity or permissions cannot be verified. An empty `clientes` is not yet a
  no: [how to tell it from having no permission](oiksys-work-v1.md#installed-applications).
- **An application gets the identifier of a client, and learns its name only by what somebody searches.** One that declares `busqueda` gets [each word that somebody looks for, with the
  clients that are called so](oiksys-work-v1.md#what-an-application-finds), also the ones that this person does not have in that application: with time, whole names. And whatever else is written in
  the box, as the name or the telephone of a contact. The ones of OikSys neither keep it nor write it in a log. Its rows in Inicio may go
  [without it](oiksys-work-v1.md#installed-applications), and its page can read the names of the clients that the visitor sees in
  [`/api/bff/v1/my-clients`](oiksys-bff-my-clients-v1.md). [Citas](../../deploy/appointments) does both.
- The exact health GET must answer 200 without a pass. Return no private data. The installer checks for 401 without
  a session on the protected address. `timeout_s` limits upstream connection, response header and idle read times.
  The gateway opens a connection for each request and does not keep it, so that no request leaves through one that is
  closing. What the application asks the portal to answer one request has to fit in `timeout_s` too: after that whoever asked
  gets a 504, and does not know what was done.
  During `update-app`, answer the health GET directly on port 8080 with the gateway offline. Return 200 only
  when the server and its data are ready. The startup window is `max(15, timeout_s + 5)` seconds. A failed
  check discards the candidate and its private copy of the data. The installer flushes the new package and
  data before confirmation. Failures after confirmation do not roll back the update automatically.
  [`update --applications`](../install.md#update-and-return) asks the same while the portal is still closed, so starting
  must not need the portal. One failed check there brings back the release and every application with its data.
- **An order of the installer changes in `roles.json` only the entry of its application,** and an update only what it adds there: `outside`, `sign_in`,
  `private_outside` or `read_instances`. It writes over the file as it is when the change is made, not as it was when it was prepared, so its `roles` and the rest stay as
  whoever administers has left them. What was prepared for an update that never closed the company is thrown away. With the portal, an application goes to a lower `version`, or loses
  a package that did not come with the release that is leaving or the one before, only if whoever installs accepts that.
- A new server tree and `version` alone need no prompt. With explicit terminal confirmation, [`update-app`](../install.md#update-an-application)
  also accepts new places in `interfaz`, display text changes, new entries in `acceso.acciones`, additions to [`servidor.salida`](oiksys-way-out-v1.md#2-what-whoever-installs-accepts)
  and new or changed `agent_operations`: [reads](oiksys-app-reads-v1.md#declarations) and [changes that an agent only
  prepares](oiksys-proposals-v1.md#1-the-card), [where the search of an agent looks](oiksys-agent-search-v1.md#what-an-application-declares), [recent work for an administrator](oiksys-agent-activity-v1.md#applications) and [what an agent reads in Inicio](oiksys-agent-home-v1.md#what-an-application-declares). Each new or changed one starts off. None may disappear during an update.
- The installer names each new place (`inicio`, `cliente` or `busqueda` with only `leer`), its address and the read permission that applies.
  It warns that the place must stay. For Inicio it explains when a person can finish a row there, and for
  Tareas that enabled agent proposals appear there too. The current client limits still apply.
  Changing or removing a place, any other `busqueda`, changing `menu`, and changes to `datos_propios` other than the
  words of its `que`, including starting to keep data, are refused.
- The installer shows the old and new wording for `titulo`, `descripcion`, `datos_propios.que`, labels in `acceso.acciones` and
  instructions in `servidor.salida.clave.pasos`. A changed title cannot match another installed application's title.
  For a label change it shows the action key too. The same grants still apply to that key.
  On installation and update, action labels must be distinct within the application, ignoring case, equivalent Unicode
  forms (NFKC) and differences in spacing. Existing action keys, routes and write fields retain their order and mappings.
  The remaining manifest must match. A repeated package asks for nothing new.
  The installer reloads the catalogue and preserves grants. Each grant names one action, even for all clients.
  No person, role or agent receives a new action. A stored row for a newly declared action blocks the update.
  The previous manifest, policy, pages, package and data return together on recovery before confirmation.
