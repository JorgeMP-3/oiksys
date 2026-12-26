# Install the portal without Plane

Start with [Taller Veta](../deploy/workshop/README.md) to check the interface with invented people. These steps set up a separate, persistent portal with its own PostgreSQL database and OpenID Connect (OIDC) provider. The demo server signs visitors in automatically and must stay local.

## Public installation files

Use one directory for the build and the running server. Copy the files, excluding the demo server and its sample tool.

```sh
mkdir -p ../my-company
cp -R deploy/workshop/{site.json,roles.json,news.json,capabilities.json} ../my-company/
export OIKSYS_INSTALLATION_DIR="$PWD/../my-company"
```

1. Edit `site.json`. Set `installation.name`, `installation.origin` (the portal) and `installation.login` (the account provider). Use exact HTTPS origins without a path or trailing slash. Outside mainland Spain, set `installation.timeZone` too, such as `Atlantic/Canary` or `America/Mexico_City`: without it, the company's day ends at midnight in Madrid. Leave `installation.secondFactor` as `false` unless the provider has the page `/if/flow/oiksys-segundo-factor/`, where people change their own second factor. The portal has the look of OikSys. A logo, tab icons and colours of the company are optional: see `public/` and `theme.css` in [the example](../deploy/example/README.md). Keep the news list empty until you have notices to publish.
2. Omit `installation.plane`, `planeUrl`, `workspaceSlug`, `correoUrl` and `vaultUrl`. Do not use blank strings or substitute hosts. When Plane is absent, `installation.vista` and `mcpUrl` may also be omitted. Without Vista there are no Webs previews. A site with Plane keeps its existing addresses, workspace, login choices and membership settings.
3. Edit [the role matrix](contracts/oiksys-access-v1.md#installation-matrix). Include only the sections the company provides. Keep `home` and the `administration` section at `/equipo/` for the local administration page. The build needs `modulos/equipo/web` from this repository. No separate Equipo service is required. An older installation without `roles.json` uses the agency defaults.
4. Run `pnpm install --frozen-lockfile` and `pnpm build`. Set `OIKSYS_DIST_DIR` to the absolute path of `dist/oiksys`. Rebuild and restart after changing installation files. Serving files from a different installation can expose the wrong navigation.

## Accounts and database

Provision PostgreSQL for this company alone and an OIDC application with client ID `oiksys-app`. Register the exact redirect URI `https://taller.example/auth/oidc/callback` with your portal origin in place of the example. The default issuer is the login origin followed by `/application/o/oiksys-app/`. The provider must support code flow with PKCE, verified ID tokens and the `mfa` authentication method for administrators. See [the identity contract](contracts/oiksys-identity-v1.md). If your team will create [personal tokens](contracts/oiksys-token-personal-v1.md), it must also honour `prompt=login` and `max_age` and put `auth_time` in the ID token.

Supply these environment variables to the server and setup commands. File settings are paths to distinct regular files outside the source tree, readable only by the service account (mode `0600`).

| Variable | Value |
|---|---|
| `OIKSYS_PG_HOST`, `OIKSYS_PG_PORT`, `OIKSYS_PG_DATABASE`, `OIKSYS_PG_USER` | Database host, port, database and user. Defaults are `oiksys-db`, `5432`, `bff` and `bff` |
| `OIKSYS_PG_PASSWORD_FILE` | Private file supplied by the database operator |
| `OIKSYS_TOKEN_KEY_FILE` | Private file with exactly 32 random bytes for the session store |
| `OIKSYS_OWNER_IDS_FILE` | Private JSON array containing a single newly generated, lowercase UUID for the first owner |
| `OIKSYS_OIDC_CLIENT_SECRET_FILE` | Private file supplied by the OIDC provider for this client |
| `OIKSYS_OIDC_ENTRADA` | `1` to open the company’s login |
| `OIKSYS_DIST_DIR` | The absolute path of this installation’s `dist/oiksys` |

Omit `OIKSYS_OAUTH_CLIENT_SECRET_FILE`, Plane linking, automatic linking, format approval and MCP connection flags. Local membership and panel client permissions are enforced automatically. The pages are at `/next/`, and `/` leads there. Its default port is 8080. Publish the portal through an HTTPS proxy that keeps `/internal/` private and forwards `/equipo/`, `/auth/` and `/api/` to this server.

## First sign-in

Run `pnpm migrate`. On a fresh database with an existing identity provider, independently verify the first owner’s exact OIDC subject with that provider. While the portal is stopped, supply the subject on standard input to `node src/auth-oidc/first-owner.mjs`. The command binds that account to the configured owner, records team membership and refuses an existing directory. Skip this step if an installer has already provisioned the first account. Never derive the subject from an email address.

Run `pnpm start:production`. Sign in with the second factor and open **Administración → Altas y bajas**. If an [invitation gateway](contracts/oiksys-invitaciones-v1.md) is provided, set `OIKSYS_BFF_IAM_ORIGIN` and `OIKSYS_BFF_IAM_TOKEN_FILE` for the BFF. This gateway delivers account invitations independently of the optional personal mailbox. With no gateway, an administrator can link an existing account through `POST /api/admin/identities` with `orden=crear`, the configured `issuer` and the verified `subject`. Use the current administrator session and CSRF header for every write.

When invitations are enabled, choose the installation’s guest role (**Invitado** at the workshop) in the invitation form to give guest access from the start. The invitation creates no team role. Choose a team role only for a member of staff.

Classify people as team or guest. A configured owner cannot be changed to a guest, even by another administrator. An unclassified account sees the guest page and cannot access team data. Changes apply on the next request. Give team members their roles and specific client and tool permissions under **Administración → Permisos**. Being an administrator alone grants no client data. Open **Permisos → Registro de clientes** to [add a client](contracts/oiksys-client-registry-v1.md). Give the appropriate roles or people **Clientes → Leer** for selected clients. Choosing all clients includes future additions. Inicio, Clientes and search use this grant together with any existing `crm:leer` and `anuncios:leer` scopes. The directory permission alone cannot read those applications.

What there is to do is kept in the portal: Inicio and the page of each client have [to-dos](contracts/oiksys-work-storage-v1.md) that one person writes and another finishes. They need no setting. A company with Plane has its tasks there and does not have them.

The tools gallery is available when `OIKSYS_BFF_HERRAMIENTAS=1` and `OIKSYS_BFF_HERRAMIENTAS_DIR` points at an absolute, read-only directory of [registered tools](contracts/oiksys-modulo-v1.md). Supply this company’s `roles.json` to the kit as well. The demo publishes its tool for cut lists in temporary storage and does not install it for a real company.

## Emergency sign-in

If the identity provider is down, use the portal server's normal installation and database configuration.
Run `node src/auth-oidc/emergency.mjs <administrator-uuid>` in a private terminal. Only an active administrator
classified as team, whose first sign-in is done, can receive a link. The command prints a private single-use link valid for ten minutes and a
separate reference. Open the link in a private browser window. The proxy must forward `POST /auth/callback`
to the portal. The [standalone server](install.md#emergency-access-without-mail-or-authentik) does this
while blocking Plane's `GET` callback. Keep the link out of logs, tickets and screenshots.
Use `node src/auth-oidc/emergency.mjs revoke <reference>` for an unused link or `close <reference>` for its session.
