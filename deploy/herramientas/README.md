# Publish a reviewed tool

In the example company and [on an installed server](../../docs/install.md#tools-handed-in-by-the-team), a tool that only reads [arrives through its repository](../example/README.md#hand-in-a-tool) and is published from the page: `collector.mjs` brings it, `repositories.mjs` asks the Git host, and `connection.mjs` keeps the application of GitHub that an owner connects ([contract](../../docs/contracts/oiksys-handed-in-v1.md)). What follows is by hand, for the rest.

The installation administrator runs the command from the root of a reviewed OikSys checkout.
The input is a reviewed tool directory with its original `oiksys-modulo.json` and a built `dist/`.
Build in an isolated environment without installation credentials. After a clean build and a full
`devkit comprobar`, the reviewer runs `check` on those exact files. Record its `digest` in the review
alongside the name and version. This SHA-256 value covers the manifest, file paths and published bytes.
Give the administrator that record through the review channel and the bundle separately. The publisher
compares the staged copy against the recorded value without executing any tool code.

## Try it with the example company

Use the [normal prerequisites](../../README.md#start-it). From the repository root in one terminal:

```sh
pnpm install --frozen-lockfile
pnpm build
export OIKSYS_EXAMPLE_ADMIN_DIR="$(mktemp -d)"
echo "$OIKSYS_EXAMPLE_ADMIN_DIR"
pnpm start
```

Wait for `OikSys is ready`. In another terminal, set `OIKSYS_EXAMPLE_ADMIN_DIR` to the same printed
directory. That private directory (mode 0700) contains a local Unix socket to the in-memory example.
No HTTP route on the portal can publish a tool. Without this setting the example opens no socket.

Create a new tool with the kit. The commands below use the example's invented data.

```sh
export OIKSYS_EXAMPLE_ADMIN_DIR=/replace/with/the/printed/directory
./devkit/devkit crear citas-demo --titulo "Citas de prueba"
dir=devkit/herramientas/citas-demo
node --input-type=module -e '
  import fs from "node:fs"
  const file = process.argv[1]
  const m = JSON.parse(fs.readFileSync(file))
  Object.assign(m, { descripcion: "Agenda de ejemplo", dueno: { nombre: "Persona de ejemplo", correo: "persona@oiksys.example" }, publicacion: { nivel: "general" } })
  fs.writeFileSync(file, JSON.stringify(m, null, 2))
' "$dir/oiksys-modulo.json"
./devkit/devkit comprobar "$dir"
node deploy/herramientas/tool.mjs check "$dir"
```

In this exercise you play both roles. As reviewer, copy the 64 characters of `digest` from the last
line. As administrator, replace the placeholder below with that value and publish.

```sh
digest=replace-with-the-reviewed-digest
node deploy/herramientas/tool.mjs publish "$dir" "$digest" --example
```

Keep the returned `id` (the publication UUID). Sign in as the example owner at
<http://localhost:4393/>. The direct link `/m/citas-demo/` returns 404 until a grant exists.
Open [Administración → Puestos](http://localhost:4393/equipo/?ver=puestos), choose **Administrador**, press
**Dar un permiso**, pick **Citas de prueba** and confirm. Return to Inicio and open
the tool from its menu. Tool grants and permissions to read client data are separate.

Set `id` below to the UUID printed by the publish command. Change the version and the visible title,
check the reviewed build again, then switch to it:

```sh
id=replace-with-the-uuid
node --input-type=module -e '
  import fs from "node:fs"
  const dir = process.argv[1]
  const file = dir + "/oiksys-modulo.json"
  const m = JSON.parse(fs.readFileSync(file))
  m.version = "0.1.1"
  m.titulo = "Citas nuevas"
  fs.writeFileSync(file, JSON.stringify(m, null, 2))
  for (const file of [dir + "/src/es.ts", dir + "/index.html"]) {
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replaceAll("Citas de prueba", m.titulo))
  }
' "$dir"
./devkit/devkit comprobar "$dir"
node deploy/herramientas/tool.mjs check "$dir"
```

Record the new digest in the review. Replace the placeholder with the new value for version 0.1.1.

```sh
digest=replace-with-the-new-reviewed-digest
node deploy/herramientas/tool.mjs update "$id" "$dir" "$digest" --example
```

Reload the tool. Its title changes to **Citas nuevas** and its grant still works.
Withdraw it and reload the page again. The link now returns 404 and the menu entry disappears.

```sh
node deploy/herramientas/tool.mjs withdraw "$id" --example
```

Stop the example with Ctrl+C. Its registry, grants and builds are temporary. Remove the empty socket
directory with `rmdir "$OIKSYS_EXAMPLE_ADMIN_DIR"`.

## Installation

Use an administrator account on the installation host, from the portal checkout with the kit included.
Never expose the publisher over the network. Load the [installation settings](../../docs/without-plane.md)
used by the portal into this terminal.

| Setting | What to use |
|---|---|
| `OIKSYS_INSTALLATION_DIR` | Directory containing this company's `site.json` and `roles.json` |
| `OIKSYS_PG_HOST`, `OIKSYS_PG_PORT` | PostgreSQL server and port, normally `oiksys-db` and `5432` |
| `OIKSYS_PG_DATABASE`, `OIKSYS_PG_USER` | Portal database and user, both `bff` by default |
| `OIKSYS_PG_PASSWORD_FILE` | Path to the private file supplied by the database operator, readable only by its owner |
| `OIKSYS_BFF_HERRAMIENTAS` | `1` |
| `OIKSYS_BFF_HERRAMIENTAS_DIR` | Absolute path to the publication directory. The administrator needs write access and the portal needs read and directory traversal access. Mount it read-only for the portal |

Restrict the root directory to the operator and portal accounts. Inside it, the command sets each published
directory to 0755 and file to 0644 even when the operator uses a restrictive umask.
Install the portal dependencies and bring its database up to date before publishing.

```sh
pnpm install --frozen-lockfile
pnpm migrate
```

Set `dir` to the reviewed tool folder and `digest` to the value recorded by the reviewer for **this version**.
Choose one command below. Keep the `id` printed by the first publication for later updates and withdrawal.

```sh
node deploy/herramientas/tool.mjs publish "$dir" "$digest" --installation
node deploy/herramientas/tool.mjs update "$id" "$dir" "$digest" --installation
node deploy/herramientas/tool.mjs withdraw "$id" --installation
```

`check` validates the build offline, including direct resource references in HTML pages and blocks. It also checks
imports, re-exports and literal dynamic imports in every built JavaScript file. It resolves paths relative to the
script that imports them. Computed paths still need testing in a running tool. Use the full checkout and install
its development dependencies as above for the TypeScript parser.
It cannot establish that an old build came from the reviewed source. The reviewer must build it fresh.
On `review_digest_mismatch`, obtain the exact reviewed files or request a new review. Never substitute
the digest of a different copy. On `missing_asset`, the reported path is the file containing the reference.
Check the whole `dist/` directory, including `assets/`.
Publishing also checks the active registry, UUID and conflicting area titles.
A personal tool stays local. A group tool requires both an eligible role and a grant. For a full module (B2),
the command manages the **web bundle only** and requires `OIKSYS_BFF_HERRAMIENTAS_B2=1`. Its server,
database, peer and proxy must be arranged separately for that UUID before granting access. Never give it the database of
another UUID, not even of a withdrawn tool with the same name: its rows would be read by other people.

An update must match the current name and UUID. A full module keeps the `clientes_de` of all its versions, also after one
without it (`client_list_changed`). On `earlier_version_unreadable`, put the folder of that version back as it was registered,
or update with that same build first. An update preserves grants and refuses different bytes under an
existing version. To go back, update with the exact earlier reviewed build and its recorded digest. Withdrawal retires the UUID and
archives the folder under `.retired-<uuid>`. If the connection fails, restore it and repeat `withdraw` with the same
UUID. The tool stays closed once the registry commits, even if its folder still has its public name. The retry
finishes archiving it. Reusing the name creates a new UUID without old grants. With the old archive in place,
another withdrawal of its UUID returns `retired` and leaves the new tool alone.
The registry commits before the active link switches. The command rechecks the publication under a database
lock before the final rename. If a concurrent cleanup removed any of the staged files, it copies the build
again and requires the same reviewed digest. If registration or activation is interrupted before the switch,
the earlier version remains active.
Restore connectivity or disk access and repeat the same command with the same digest. The next publication or
update removes leftover `.incoming-…` copies and empty `.pending-<uuid>` folders without an active registration.
Leave pending folders in place so the command can resume a first publication. Do not withdraw a working
tool to retry an update. Restore the registry and its directory together when restoring a backup.
