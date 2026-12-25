# `oiksys-modulo.v1` for tools and installation applications

Each tool has an `oiksys-modulo.json` in its root that says what it is, who answers for it and what it asks for. The
kit's `devkit comprobar`, whoever reviews it and the portal read it. **Asking for something grants nothing:**
permissions are given to each person in Administración and checked by the API that answers.

What a tool may read is in [`oiksys-capacidades.v1`](oiksys-capacidades-v1.md). The kit that makes and checks one is
[`devkit/`](../../devkit/README.md).

## Installation applications

An installation application uses the same root file, with `tipo: "aplicacion"`.
See the [complete example and installation policy](../one-file-per-module.md).
The common required fields in the table below still apply with these specific rules.

- `nombre` must match the directory name. `ruta` is exactly `/<path>/`, where the path is a single
  identifier following the name syntax. Neither can claim another active application's ID or path, a portal
  route, a built-in ID or a menu alias such as `ads` or `boards`. The first valid entry in the order of
  `roles.json` keeps its ID and path. The portal and kit reject a later collision and identify the conflicting
  field and the existing owner. A rejected file reserves nothing.
- `titulo` cannot be a built-in application title or an existing module section label, even with a change
  in capitalization or surrounding whitespace.
- `publicacion`, `capacidades` and `permisos` document requests. They confer no access or service credential,
  and never register a capability. A native server enforces each capability contract separately.
- `datos_propios` is null or an object with `base` (1–60 characters), `que` (1–280), `datos_personales`
  (boolean) and `retencion_dias` (positive integer). A native application's storage belongs to its server.
- `servidor` is required. `salud` and `protegida` are distinct paths under `/api/<path>/` with
  nonempty lower-case alphanumeric, hyphen or underscore segments, at most 200 characters overall.
  `timeout_s` is an integer from 1 through 60.
- `acceso` is required. `por_cliente` is boolean and `acciones` maps 1–32 action IDs
  (`^[a-z][a-z0-9-]{0,31}$`) to Spanish labels of 1–60 characters. Object prototype names are reserved.
- `interfaz` is required. `menu` (boolean) declares a page. False means API only. Optional `inicio`
  and `cliente` are endpoints under the same API prefix for rows in Inicio and a client block.
  The latter requires client scope. Optional `busqueda` lists distinct action IDs for search. These
  declarations reserve the integration points. Only the menu entry is rendered today.
- No other fields are accepted. Use a regular UTF-8 file of at most 64 KiB. The installation reads a
  snapshot at startup and excludes a malformed application with a file and field diagnostic.

## Tool fields

A field that is not here is an error. Within v1 only optional fields are added.

| Field | Required | Rule |
|---|---|---|
| `schema` | yes | `"oiksys-modulo.v1"` |
| `nombre` | yes | `^[a-z][a-z0-9-]{1,30}[a-z0-9]$`, unique among published tools. Reserved: `anuncios`, `crm`, `equipo`, `tableros`, `issues`, `api`, `internal`, `m`, `admin`, `auth`, `nexo`, `_shell`, and the IDs and paths of applications active in the installation |
| `titulo` | yes | Name in the menu, 1 to 60 characters, without the product's name |
| `descripcion` | yes | What it is for, 1 to 280 characters |
| `tipo` | yes | `herramienta-ligera` (B1, only a page) or `modulo-completo` (B2, with its own API and database) |
| `ruta` | yes | Exactly `/m/<nombre>/` |
| `version` | yes | `MAJOR.MINOR.PATCH` |
| `dueno` | yes | `{"nombre", "correo"}`: the person who answers for it |
| `capacidades` | yes | `{"id", "version"}` from the team's part of the catalogue, without repeats |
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
  "capacidades": [{"id": "clientes.listar", "version": "1"}, {"id": "anuncios.totales", "version": "1"}],
  "permisos": ["anuncios:leer"],
  "datos_propios": null,
  "publicacion": {"nivel": "personal"}
}
```

## What `devkit comprobar` checks

1. The manifest follows this page and each capability is in the catalogue with that version.
2. The code reads only through `leer("<id>")`, only what the manifest lists, and makes no other network call.
3. Nothing from a CDN, in the code, the page or the build.
4. A pnpm lockfile, exact versions, `minimumReleaseAge` of 14 days or more and no install scripts.
5. No secrets.
6. The tests pass, including «without permission nothing is shown», against the simulator.
   A B2 also needs, in `servidor/`, a test with «isolation» in its name and one with «retention». A comment, or a test
   with nothing inside, does not count.

A change in `capacidades`, `permisos`, `datos_propios` or `tipo` gets a full review. One in the page, the texts, `area`
or `bloques` gets a light one, unless it brings a new capability. Going from `personal` to `grupo` or `general` is a
new approval.

## Areas and blocks

**`area`.** `id` follows the rule of `nombre`; `titulo` has 1 to 40 characters. `estudio` and `paid` belong to the
portal. Any other area appears with the first published tool that names it, and one `id` always has one title.

**`bloques[]`.**

| Field | Rule |
|---|---|
| `id` | `^[a-z][a-z0-9-]{0,30}[a-z0-9]$`, unique in the manifest |
| `titulo` | 1 to 60 characters |
| `lugar` | `inicio` or `cliente` |
| `documento` | An HTML file of the build, not `index.html`, one for each block |
| `alto` | `s`, `m` or `l` |

A block runs in the same box as the page (`oiksys-caja.v1`) and reads only what the manifest lists. It needs a loading,
an empty, an error and a no-permission state. A `cliente` block gets the client's `cl_…` through the channel, never in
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
- `cliente`: each row has a `cl_…`, and only who sees that client in `clientes_de` (`anuncios`, `crm`, `tableros` or an installed per-client application with `leer`)
  reads it. The server asks `GET /internal/identity/v1/me` on each request. A client the person does not see is 404.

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
- The proxy adds `nosniff` and `Content-Security-Policy: sandbox; default-src 'none'` to every answer.
- No bodies, identities or rows in the logs.

The page calls it with `llamar(ruta, {metodo, consulta, cuerpo})`, through the portal, without redirects. Writing
anywhere else in OikSys is an action of the catalogue, with its preview and its confirmation.

### Server and data

- Node 24, TypeScript and pnpm. The kit brings a fixed `oiksys/servidor` that nobody edits.
- One database and one role for each tool, tied to its UUID and not to its name.
- Numbered SQL migrations, `migraciones/NNNN_<what>.sql`, that only add.
- The server deletes what is older than `retencion_dias` once a day, and a test proves it.
- One container for each version, read-only, without root, and with no way out except its database and `/me`. The new
  one starts beside the old one and gets the traffic when its health check passes.

## Identity of a publication

The [administrator command](../../deploy/herramientas/README.md) publishes a reviewed build, switches versions by
UUID and retires a publication. The command accepts no personal builds. It never grants access.

The reviewer runs `check DIR` on a fresh build. The result includes `name`, `version` and `digest`, the registry's
SHA-256 over the paths and bytes of the published files including the manifest. Record the 64 lowercase hexadecimal
characters with the review. Both `publish DIR DIGEST` and `update UUID DIR DIGEST` compare this value with a private
copy before registration. The publisher rejects missing resources referenced directly by HTML pages and blocks.
The installed version stays in service until registration commits and the active link switches atomically.
The operator may retry the same reviewed build after an interruption. An unreadable bundle is unavailable on its own.

The portal gives each tool a UUID when it is first registered. Permissions, data and bundles belong to that UUID. A
rename keeps it. A name used again after a retirement gets a new UUID, without permissions or data. If the bundle, the
registry and the active link do not match, it is not served.
