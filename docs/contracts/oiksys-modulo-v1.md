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
                  "alcance": "cliente", "clientes_de": "anuncios"}
```

`que` has 1 to 280 characters and `retencion_dias` goes from 1 to 3650. `alcance` says whose each row is:

- `persona`: of whoever is asking. Nobody else reads or changes it.
- `herramienta`: of everyone who may use the tool.
- `cliente`: each row has a `cl_…`, and only who may `leer` that client in `clientes_de` reads it: `anuncios`, `crm`,
  `tableros`, or an application of the installation that is by client and has `leer`. The server asks
  [`/me`](oiksys-identity-v1.md#me) on each request. A client the person does not see is 404.

**Storing never widens what someone sees.** `herramienta` rows hold only what people write in the tool, never the
result of a read nor something worked out from it. A result is stored under `cliente` only if the capability's one
permission is `<clientes_de>:leer`; otherwise, only under `persona`. The kit cannot see where a value comes from: the
review checks it.

### The API

- `GET`, `POST`, `PUT`, `PATCH` and `DELETE`; JSON; 256 KiB in and 4 MiB out; errors as `{"error": {"code": "…"}}`.
- `GET /api/m/<nombre>/salud` is the only route without identity.
- The rest arrive with `X-Oiksys-Identity`, signed by the portal for `herramienta:<uuid>` and valid for 15 s. The
  portal signs only if the person may use the tool. The server checks it and then applies `alcance`.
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
| `servidor` | yes | `{"salud", "protegida", "timeout_s"}`: two different addresses (below), the first the only one without a pass, and a whole number of seconds from 1 to 60 |
| `acceso` | yes | `{"por_cliente", "acciones"}`: whether its permissions are by client, and from 1 to 32 actions, `^[a-z][a-z0-9-]{0,31}$`, each with its name in Spanish of 1 to 60 characters: `{"leer": "Leer"}` |
| `interfaz` | yes | `{"menu"}`: whether it has a page. With `false` it is only an API |

- `capacidades`, `permisos` and `publicacion` only inform: they register nothing and give nothing.
- `acceso` limits what the server of the application answers. It does not limit its page, which runs under the portal's
  own address and [can do what the person who opens it can](../one-file-per-module.md#what-you-are-trusting).
- An address of the application is `/api/<path>/` and one or more segments of
  `a-z`, `0-9`, `_` and `-`, without a final `/`, 200 characters at most.
- `interfaz` also takes `inicio` and `cliente`, two such addresses, and `busqueda`, a list of its actions without repeats.
  [Work rows and blocks](oiksys-work-v1.md#installed-applications) says what each one answers. Both need `"menu": true`,
  because a row opens the page, and an action called `leer`, because the portal asks only for whoever has it. `cliente` also
  needs `por_cliente`; `inicio` does not. A manifest without what it needs is not valid, also one that
  [was valid before](../one-file-per-module.md#compatibility), and the line in the output says what is missing.
  `busqueda` remains reserved.
- Neither the name nor the path can be one of the portal's. The title cannot be that of a built-in application or of a
  section of the menu.
- If two applications want the same name or path, the first valid one of `roles.json` keeps it.
- The file is a regular one, in UTF-8, of 64 KiB at most. The portal reads it when it starts. One that is not valid leaves
  only that application out, whole: its page, its permissions and its rows. A line in the server's output names it, with the
  file, the field and what is missing: `The application "citas" is left out. Invalid …/oiksys-modulo.json field
  interfaz.inicio (it needs "menu": true)`.
