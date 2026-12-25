# Publish a reviewed tool

The installation administrator runs the command from the root of a reviewed OikSys checkout.
The input is a reviewed tool directory with its original `oiksys-modulo.json` and a built `dist/`.
Build in an isolated environment without installation credentials. The publisher checks the bytes again.
It executes no tool code. Review and the full `devkit comprobar` remain necessary.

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
node deploy/herramientas/tool.mjs publish "$dir" --example
```

Keep the returned `id` (the publication UUID). Sign in as the example owner at
<http://localhost:4393/>. The direct link `/m/citas-demo/` returns 404 until a grant exists.
Open [Administración → Permisos](http://localhost:4393/equipo/#permisos), choose **Por rol**,
**Administrador**, set **Usar** to **Sí** for **Citas de prueba** and save. Return to Inicio and open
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
node deploy/herramientas/tool.mjs update "$id" "$dir" --example
```

Reload the tool. Its title changes to **Citas nuevas** and its grant still works.
Withdraw it and reload the page again. The link now returns 404 and the menu entry disappears.

```sh
node deploy/herramientas/tool.mjs withdraw "$id" --example
```

Stop the example with Ctrl+C. Its registry, grants and builds are temporary. Remove the empty socket
directory with `rmdir "$OIKSYS_EXAMPLE_ADMIN_DIR"`.

## Installation

The operator needs the portal's installation directory, database settings and private password file,
`OIKSYS_BFF_HERRAMIENTAS=1` and write access to `OIKSYS_BFF_HERRAMIENTAS_DIR`. The portal uses the
same directory read-only. Run migrations first. The checkout needs the kit, the portal and its dependencies.
Use an administrator account on the installation host. Never expose the publisher over the network.

```sh
node deploy/herramientas/tool.mjs check "$dir"
node deploy/herramientas/tool.mjs publish "$dir" --installation
node deploy/herramientas/tool.mjs update "$id" "$dir" --installation
node deploy/herramientas/tool.mjs withdraw "$id" --installation
```

`check` validates a build offline. Publishing also checks the active registry, UUID and conflicting area titles.
A personal tool stays local. A group tool requires both an eligible role and a grant. For a full module (B2),
the command manages the **web bundle only** and requires `OIKSYS_BFF_HERRAMIENTAS_B2=1`. Its server,
database, peer and proxy must be arranged separately for that UUID before granting access.

An update must match the current name and UUID. It preserves grants and refuses different bytes under an
existing version. To go back, update with the exact earlier reviewed build. Withdrawal retires the UUID and
archives the folder under `.retired-<uuid>`. Reusing the name creates a new UUID without old grants.
A database advisory lock serializes changes. The active link switches by rename. The portal only serves a
matching link, registered UUID, version and bundle digest. A process or disk failure between the filesystem
operation and database commit can leave an unpublished bundle. Inspect both before retrying. Keep the matching
registry and directory together when restoring a backup.
