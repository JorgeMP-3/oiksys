# Add an application to an installation

An application owns a server. The portal only reads a data file at startup, and never imports code from that folder.
Whoever runs the installation puts it behind the proxy and chooses who may use it. For a tool built with the kit see
[the tool contract](contracts/oiksys-modulo-v1.md).

**To make one,** read [its page](contracts/oiksys-shell-v1.md#an-application-in-its-frame), [its server](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server)
and [what it may put in Inicio and beside a client](contracts/oiksys-work-v1.md#installed-applications), with
[Citas](../deploy/appointments) at hand. **To install one,** the [operator's guide](install.md#install-an-application).

## What you are trusting

**An application has what it is given and nothing else,** also when nobody knows who made it. Its page is in a closed frame and its
server in a network of its own: neither reaches the other applications, the session of whoever opens it or the permissions
([how, and what it does not stop](application-barrier.md)). What is left to trust it with is

- **what is written in it,** and the names of the clients on which somebody has a permission in it. It can keep them for ever, lose them or show them wrong;
- **what it shows inside its frame.** It can ask for a password there, and it would be a lie: OikSys never does.

So look at who made it and at what it says it keeps (`datos_propios`), and give the permissions one client at a time if that is enough.
On the standalone server all this is there. **An operator with a proxy of their own has to do what [ours](../deploy/server/Caddyfile) does**: without it
there is no barrier, and the page can do what whoever opens it can.

## Run on the standalone server

Put the manifest below beside a self-contained `server/index.mjs` in a reviewed directory. The
[package contract](contracts/oiksys-modulo-v1.md#package-for-the-standalone-server) describes its runtime, private
storage and identity files. See [Citas](../deploy/appointments), which also puts rows in Inicio and a block
on the page of a client, or the [small lab application](../deploy/server/test/cuts), with different names for its
permissions and its paths. Whoever receives the package runs `deploy/server/oiksys review-app ./cita`
and records the SHA-256 separately. Set `REVIEWED_SHA256` to that value when installing.

```sh
sudo deploy/server/oiksys add-app /root/cita --digest "$REVIEWED_SHA256" --roles admin member
```

The [operator's guide](install.md#install-an-application) covers grants, checks and retirement.
The installer reads `ROUTES` in the installed portal image and generates Caddy and Compose configuration.
Only the manifest goes into the portal's installation folder. The application runs separately and gets only
its own service credential, public verification key and, when declared, its own data directory.

For a corrected package with the same manifest apart from `version`, [update the application](install.md#update-an-application)
using `update-app cita /root/cita-v2 --digest "$REVIEWED_SHA256"` with the newly reviewed digest. The server
checks the candidate privately before reopening the gateway. Report healthy only when its data is ready.

On this server `remove-app cita --keep-data` revokes the stored grants as well as closing access, removes the
credential and archives the data privately. The manual steps below apply to the example or to operators
supplying their own proxy and runtime.

## Try a new application in the example

1. In a copy of the example installation, add this property alongside `sections` in `roles.json`.
   Every key is an enabled application. The array lists team roles eligible to see it.
   An absent key leaves it off. An empty array lets no person in. Optional `agents: true` admits explicit
   read grants to agents for a per-client application with a `leer` action.

   ```json
   "applications": { "cita": { "roles": ["admin", "paid"], "agents": true } }
   ```

2. Put this single file in `modules/cita/oiksys-modulo.json` beside the installation's `site.json`.
   The directory and `nombre` match. The public path can differ from both.

   ```json
   {
     "schema": "oiksys-modulo.v1", "nombre": "cita", "tipo": "aplicacion", "version": "1.0.0",
     "titulo": "Citas", "descripcion": "Las citas del día.", "ruta": "/citas/",
     "dueno": { "nombre": "Persona", "correo": "persona@example.invalid" },
     "capacidades": [], "permisos": [], "datos_propios": null,
     "publicacion": { "nivel": "general" },
     "servidor": { "salud": "/api/citas/salud", "protegida": "/api/citas/v1/lista", "timeout_s": 5 },
     "acceso": { "por_cliente": true, "acciones": { "leer": "Leer", "confirmar": "Confirmar" } },
     "interfaz": { "menu": true, "inicio": "/api/citas/v1/inicio",
       "cliente": "/api/citas/v1/cliente", "busqueda": ["confirmar"] }
   }
   ```

3. Use the same `OIKSYS_INSTALLATION_DIR` for the build, portal and kit. Run `pnpm migrate` before
   starting the upgraded portal to bring the database to the required schema. Build with `pnpm build` and start the portal. After any change, restart
   the portal to read a new snapshot. Rebuild to refresh the static guides and error pages.
4. In Administración, grant actions to a role or person. A menu entry only announces the application.
   The portal checks role eligibility and a live grant before delivering an identity. Each API must also
   check the particular action and client through [permissions](contracts/oiksys-permisos-v1.md).
5. To retire an application, revoke its grants and **delete its service credential first**. Remove the folder
   and restart. Missing or invalid files produce a diagnostic with the path and field.
   No menu, signing or effective grant survives for that application. The database retains its rows for
   reinstatement. Keep an ID permanently associated with the same application. Removing its key from
   `roles.json` disables it too. Remove stale signing, peer and permission references. Check the startup
   list of service credentials without an installed application. After the last reference is removed,
   an old wildcard credential looks like an independent service. Keep the proxy peer, key and key ID
   as long as other [services](contracts/oiksys-identity-v1.md#settings)
   use them, even after the last application is gone.
   If two entries use the same path or ID, the first valid entry in `roles.json` keeps it.

Run `node --test --test-global-setup=test-support/tmp.mjs tests/installed-application.test.mjs` to try
the portal in Chromium with three users, two clients, a signed assertion and an immediate revocation.

## What the installer reads

Read `ROUTES` from [the module catalogue](../src/modules.mjs) with the installation directory set. This command prints the routes for the proxy. The operator configures the upstream addresses.

```sh
node --input-type=module -e 'import { ROUTES } from "./src/modules.mjs"; console.log(JSON.stringify(ROUTES))'
```

Each entry has `id` (identity audience), `path` (one segment), `page`, `health`, `protected`, `timeout`
(seconds) and `lists` (the addresses the portal reads itself). The operator also supplies service credentials and the proxy peer. The identity
service uses the application ID as its default DNS peer. The installer can override it with an explicit
`OIKSYS_IDENTITY_PEERS` entry. Forward to the application `/_app/<door>/api/<path>/` and `/_app/<door>/<path>/` without the first two
segments, its `lists` and the exact health GET. Everything else, `/<path>/` too, is the portal's. The proxy strips identity
headers, lets only the health GET through unauthenticated, asks the portal's
[verify endpoint](contracts/oiksys-identity-v1.md#an-application-of-the-installation) for all other requests, and writes the headers of
each answer itself. Probe the protected URL behind any door, `/_app/` and 80 letters, and expect 401. The [standalone generator](../deploy/server/applications.py) uses a separate gateway
as the trusted peer of each application. This repository's example supplies no upstream server for Citas.

**The proxy removes `Cookie` and `Authorization` before it passes a request on to the application.** Asking the portal
needs the cookie; the application never does. If it goes on, the server of the application receives the session of
whoever is using it and can act as that person anywhere in the portal.

Check it before opening the application to anybody. In its place, at the address the proxy sends to, start this for a
moment. It prints the names of the headers that arrive, never their values:

```sh
node -e 'require("node:http").createServer((q, r) => { console.log(Object.keys(q.headers).sort().join(" ")); r.end(); }).listen(8080)'
```

Open Inicio in a browser where you are signed in, with an application that gives it a list. The line must have `x-oiksys-identity` and must
have neither `cookie` nor `authorization`. Repeat it with one address of its API, and each time the proxy changes.

## Compatibility

The built-in catalogue preserves earlier permission IDs, aliases, audience order and menu configuration,
including installations without `applications`. The example's existing module sections can stay as they are.
Built-in names are reserved for the corresponding product components. Newly installed applications use the
[application variant](contracts/oiksys-modulo-v1.md#installation-applications) of the kit manifest.
The installation controls activation, roles and agent eligibility. Publication requests cannot grant access.

Existing tool bundles and manifests remain valid. When developing a tool with a newer kit, run
`./devkit/devkit preparar <tool-directory>` from the repository root before checking it. This refreshes
the generated `oiksys/` directory, including the client types for application-defined actions.
It leaves the tool's manifest and source files unchanged.
