# Add an application to an installation

An application owns a server. An administrator reviews it as code, runs it behind the installation's proxy
and chooses its audience. The portal only reads a data file at startup. It never imports code from that folder.
For a tool built with the kit see [the tool contract](contracts/oiksys-modulo-v1.md).

## Try a new application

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
   upgrading a database to schema 33. Build with `pnpm build` and start the portal. After any change, restart
   the portal to read a new snapshot. Rebuild to refresh the static guides and error pages.
4. In Administración, grant actions to a role or person. A menu entry only announces the application.
   The portal checks role eligibility and a live grant before delivering an identity. Each API must also
   check the particular action and client through [permissions](contracts/oiksys-permisos-v1.md).
5. Remove the folder and restart. Missing or invalid files produce a diagnostic with the path and field.
   No menu, signing or effective grant survives for that application. The database retains its rows for
   reinstatement. Keep an ID permanently associated with the same application. Revoke its grants before
   retirement. Removing its key from `roles.json` disables the application too. The portal reports stale
   signing, peer and permission references. Delete these references when retiring an application.
   If two entries use the same path or ID, the first valid entry in `roles.json` keeps it.

Run `node --test --test-global-setup=test-support/tmp.mjs tests/installed-application.test.mjs` to try
the portal in Chromium with three users, two clients, a signed assertion and an immediate revocation.

## What the installer reads

Read `ROUTES` from [the module catalogue](../src/modules.mjs) with the installation directory set. This command prints the routes for the proxy. The operator configures the upstream addresses.

```sh
node --input-type=module -e 'import { ROUTES } from "./src/modules.mjs"; console.log(JSON.stringify(ROUTES))'
```

Each entry has `id` (identity audience), `path` (one segment), `page`, `health`, `protected` and `timeout`
(seconds). The operator also supplies service credentials and the proxy peer. The identity
service uses the application ID as its default DNS peer. The installer can override it with an explicit
`OIKSYS_IDENTITY_PEERS` entry. Forward `/api/<path>/` and, for a page, `/<path>/`. The proxy strips identity
headers, lets only the exact health GET through unauthenticated, and asks the portal's
[verify endpoint](contracts/oiksys-identity-v1.md) for all other requests. Probe the protected URL without
a session and expect 401. The route table is the handoff for a future proxy generator. This repository's
agency supplies no upstream server for Citas. The [clinic proposal](../deploy/clinic/README.md)
provides a working example with its own demo upstream, work rows, client blocks and schedule.

## Compatibility

The built-in catalogue preserves earlier permission IDs, aliases, audience order and menu configuration,
including installations without `applications`. The example's existing module sections can stay as they are.
Built-in names are reserved for the corresponding product components. Newly installed applications use the
[application variant](contracts/oiksys-modulo-v1.md#installation-applications) of the kit manifest.
The installation controls activation, roles and agent eligibility. Publication requests cannot grant access.

Existing tool bundles and manifests remain valid, except these. The line in the server's output names each application that is
left out and what its manifest needs.

| Since | A manifest that was valid and is not | What to do |
|---|---|---|
| 2026-12-25 | One of an application with `interfaz.inicio` or `interfaz.cliente` and without `"menu": true` or an action called `leer`. The portal never asked for those rows, and nothing said so | Give it a page and that action, or take the field out |

When developing a tool with a newer kit, run
`./devkit/devkit preparar <tool-directory>` from the repository root before checking it. This refreshes
the generated `oiksys/` directory, including the client types for application-defined actions.
It leaves the tool's manifest and source files unchanged.
