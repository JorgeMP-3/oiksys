# Install one company's OikSys

Use a dedicated **Linux x86-64** server with root access, Docker Engine, Compose v2 with `--wait`, BuildKit, Git, GNU tar and Python 3.10 or later. Allow 4 GB of RAM and 10 GB of free space to start, plus room for data and backups. On Ubuntu with Docker already installed, the extra packages are `docker-compose-v2 docker-buildx git python3`. Run the commands below from the repository root.

## Install

1. Point two DNS names at the server. Open TCP 80 and 443 for Caddy. Keep administrative access private. Use a trusted, self-contained SVG logo beginning with `<svg `. It becomes part of the portal HTML.
2. Get an authenticated SMTP relay with STARTTLS for invitations. It must accept the sender address you choose. This is separate from connecting personal mailboxes. Prepare a phone with an app for time-based one-time passwords (TOTP). Check that the server and phone clocks are correct.
3. Check out the reviewed release. Only files committed in Git at `HEAD` go into the release. Anyone signed in, including guests, can download that exact tree. Keep site files, credentials, personal information and local changes outside it.

Use the full commit ID from the release you reviewed when prompted. On a private copy, use your own Git remote.

```sh
git clone https://github.com/JorgeMP-3/oiksys.git
cd oiksys
printf 'Reviewed commit ID? '
read -r revision
git switch --detach "$revision"
```

Replace the invented names, addresses and logo path below. The company name takes 1–60 characters, starting with a letter or digit. Letters with accents, digits, spaces, dots, middle dots and hyphens are allowed. Spell out other punctuation such as `&`, as in **Muebles Ñandú y Faro**. The installer asks for the SMTP password without echo. It generates every other service credential locally.

```sh
sudo deploy/server/oiksys install portal.workshop.example id.workshop.example \
  "Blue Workshop" owner@workshop.example /root/logo.svg \
  --owner-name "Olga Ejemplo" \
  --smtp-host smtp.workshop.example --smtp-user invitations@workshop.example \
  --sender invitations@workshop.example
```

`--owner-name` is how the lists of people name the owner. Without it they say **Propietario**. Port 587 is the default. Use `--smtp-port` to change it. Caddy obtains and renews public certificates automatically. The portal and accounts each own a separate database on the private PostgreSQL server. The first start applies hundreds of Authentik migrations. The installer checks both HTTPS names against the local proxy before reporting success. Open each address from outside the server too.

All persistent state lives under `/var/lib/oiksys`, accessible only to root. Keep it on a protected disk. The installation has its own network, accounts and data. The `site` subdirectory holds the branding, public addresses and `roles.json` with three initial roles, **Administrador**, **Equipo** and **Invitado**. Leave Plane, the connector, the password manager and personal mail disconnected. Adding an integration later requires its own setup and credentials.

If you later connect agents, check which consent page people will see. The [connector's own page](contracts/oiksys-mcp-connect-v1.md) shows both the program's identity and where the access will go. The older sign-in page in Plane receives the site associated with the program and its verification status, but never receives the destination of the redirect. It cannot show that destination. Changing this flow also requires work in Plane, outside this repository.

## First account and invitations

- Open the invitation in a private browser window. Press **Continuar**, choose a password of at least 12 characters, scan the QR code with the TOTP app and enter a code. Sign in with the invited address, password and a fresh code. The owner administers the portal. The Authentik console is private.
- Invitations expire in 24 hours. **Continuar** consumes the link. If you close the window before finishing, request a replacement. Before the owner's first sign-in, `sudo deploy/server/oiksys resend` sends a new link and invalidates the old one.
- Open **Administración → Altas y bajas** at `/equipo/#altas`. Enter a name, address and the least privileged role needed. Press **Invitar**. The person receives their own single-use invitation. The same second factor is required for every role. Confirm delivery in the invitation list. You can resend or cancel an unfinished invitation.
- Choose **Invitado** directly for a guest. **Clasificación de personas** changes an existing account between **Equipo** and **Invitada** on its next request.
- Use **Dar de baja** and confirm. The portal closes the person's sessions and asks Authentik to sign them out and invalidate any unfinished enrolment. If Authentik is unavailable, the portal keeps the person disabled and retries. Reactivation waits for confirmation. It requires a fresh sign-in or, for an unfinished enrolment, a new invitation link. The account and audit history remain.
- Nobody can disable or unlink the owner or their own account through administration. The server checks this on every order.
- In **Mi perfil**, **Código fuente de esta versión** downloads the committed source. Guests have the same link on their page. The archive excludes the installation directory and Git history.
- Use **Salir** on shared computers. A successful sign-out ends both the portal and Authentik sessions in that browser. If the portal reports a failure, retry before leaving.

## Lost phone or password

The server operator verifies the person's identity and access to their registered inbox first. For any active account, including the owner, run the following command with the original invitation address.

```sh
sudo deploy/server/oiksys recover owner@workshop.example
```

The portal closes previous sessions before requesting delivery. Authentik signs the person out, invalidates the old password, phone and activation links, and sends a fresh 24-hour invitation to the stored address. Complete both steps again. The identity audit records `recovery_requested` and `recovery_sent` with actor `host`.

If interrupted, run `sudo deploy/server/oiksys status` with the services running. It lists pending recoveries by person ID. Correct any delivery problem and **repeat the same command with the same address**. Each retry sends a fresh link for that pending recovery, even after a restart. **Use only the newest email.** Previous links and unfinished enrolments stop working. Disabling an employee cancels their pending recovery.

The original owner can recover even when disabled or unlinked. Start, restore and release changes still work and report the damaged account. Use the original installation address. The command checks the original identity record and restores the same account only after Authentik confirms it. It refuses missing or conflicting records. Other people must still be active and linked. Keep a second administrator available. There is no public recovery or self-registration.

### Emergency access without mail or Authentik

With the portal and database running, use the [emergency link](without-plane.md#emergency-sign-in) in a private browser window. An active team administrator who has already signed in can use it even while the sign-in service is down. On this server run the command in the portal container from a private terminal.

```sh
sudo docker exec oiksys-portal-1 node src/auth-oidc/emergencia.mjs <administrator-uuid>
```

Replace the placeholder with the administrator's ID. Keep the link private. The reference lets the operator revoke the link or close its session. The proxy accepts the emergency exchange at `POST /auth/callback` and keeps Plane login and its browser callback closed.

## Stop, start and check

```sh
sudo deploy/server/oiksys status
sudo deploy/server/oiksys stop
sudo deploy/server/oiksys start
```

Services restart after a host reboot unless deliberately stopped. Keep logs, invitations, QR codes and archives private. Do not remove the state folder or repeat `install`.

- **Wrong mail relay or `iam_unavailable`**. Check `sudo docker logs oiksys-invitations-1`. For `SSLCertVerificationError`, correct the relay's hostname and certificate chain. To replace the relay or password, run the command below. It asks for the new password, restarts delivery and resumes an unfinished installation. If the first invitation had already been accepted by SMTP, use `resend` for a new one.
- **Unavailable HTTPS**. Check `sudo docker logs oiksys-proxy-1`, both DNS records, TCP 80/443, the clock and outbound access to the certificate authority. Correct the cause and run `sudo deploy/server/oiksys start`. This also retries failed image downloads.
- **Connection lost during maintenance**. Backup, update and rollback continue without the terminal. Reconnect and run `sudo deploy/server/oiksys status`. If busy, wait and check again. If interrupted, run `sudo deploy/server/oiksys start`. It restores the last confirmed release and rebuilds the portal if needed. Check the revision and the backup destination before retrying. Use a fresh path for a new copy.

```sh
sudo deploy/server/oiksys smtp --smtp-host smtp.workshop.example \
  --smtp-user invitations@workshop.example --sender invitations@workshop.example
```

## Back up and restore

Schedule a short outage. If outgoing events are enabled, pause the reader and save its cursor with the backup. Use a fresh path on an encrypted volume outside the installation. Keep a protected copy on another machine.

```sh
sudo deploy/server/oiksys backup /root/workshop-01.tar.gz
```

This stops the services, writes a consistent cold archive and starts them again. It includes both databases, sessions, the exact source release, branding, certificates and secrets. **The archive is private and unencrypted.** Never email it, upload it to a ticket or put it in Git.

Only the complete cold archive is supported. It keeps the PostgreSQL cluster identifier and transaction numbers used by the [outgoing event cursor](contracts/oiksys-bff-event-outbox-v1.md#recovery). If the reader advanced after the backup, reconcile it with the restored registry before resuming. Once the restored counter passes the reader's transaction ID, a newer cursor can silently skip events.

A logical restore with `pg_dump` and `pg_restore` onto a new cluster can put new events behind an existing cursor. From schema 34, PostgreSQL rejects the copied checkpoint with `outbox_requires_physical_backup`, even with delivery off. Ignoring the error leaves the portal unable to start. Older dumps have no cluster identifier. The first upgrade also stops if the saved events or pruning cursor are ahead of the local transaction counter.

Leave a failed restore offline and restore the complete cold archive on an empty server. Never recreate the checkpoint by hand.

**When moving**, block traffic before the final backup and run `sudo deploy/server/oiksys stop` **after** it finishes. A backup restarts the services. Keep the old server offline during cutover. On an empty server with the same prerequisites and hostnames, copy the trusted archive over a private channel, keep it mode 600 and run the matching release's installer.

```sh
sudo deploy/server/oiksys restore /root/workshop-01.tar.gz
```

The command refuses to overwrite an installation. It rebuilds the portal image from the archived release and needs network access to the pinned dependencies. Point the two names at the replacement and verify the owner, a restricted user, a guest and a disabled user. A restore returns **all** access decisions and sessions to their state at backup time. Reapply later removals before reopening traffic.

## Update and return

**Before you update, look at [the keys of Webs](#keys-of-webs-when-plane-is-connected)** if this portal has Plane connected and something publishes in Webs by itself. Some of those keys stop until a person does something.

Use a maintenance window. Keep the old checkout available. Make a backup, check out the next reviewed commit and run the new release's command.

```sh
sudo deploy/server/oiksys backup /root/before-update.tar.gz
git fetch origin
printf 'Reviewed commit ID? '
read -r revision
git switch --detach "$revision"
sudo deploy/server/oiksys update
```

The image builds before the outage. A startup failure after the switch triggers a return to the previous release. Check sign-in, the revision in the source link and the account list. To return manually, run `sudo deploy/server/oiksys rollback`. It swaps the two releases. **Running rollback twice puts the newer version back.** Updates keep the current and previous portal image tags. Docker's shared build cache is left alone.

Rollback retains data and additive database migrations. Changes to pinned infrastructure images need a separate migration plan. For an incompatible data change, restore the pre-update archive on an empty server and account for work since the backup.

If a migration differs from the recorded database history, setup names the changed SQL file and stops. Restore the original file in the release and put the intended change in a new migration. Leave the database fingerprints intact.

### Keys of Webs, when Plane is connected

This applies once, on the update that brings database migration 36. Without Plane or without Webs there is nothing to do.

From then on a key publishes only while the person who made it may publish, and what Plane says of that person is kept from the last time they used the portal with Plane connected. The update starts with nothing kept. **Until that person connects Plane, their key answers 401** in two cases: they publish because they administer the workspace in Plane, or the web belongs to a Plane project. **Signing in without connecting Plane does not bring it back.** The keys of an owner go on, and so do those of whoever publishes by their role or by name, for a web without a project.

1. **Before.** Ask the portal's database who made each key in use, and whether its web belongs to a project. Tell those people the day and the hour. Stop what publishes by itself, or expect it to fail until step 2.

   ```sql
   SELECT w.slug AS web, COALESCE(NULLIF(i.name, ''), k.maker) AS made_by, w.project_id IS NOT NULL AS in_a_project
   FROM webs w
   CROSS JOIN LATERAL (SELECT COALESCE((SELECT a.actor_id FROM webs_admin_audit a
     WHERE a.web_id = w.id AND a.action = 'publish_token_rotated' ORDER BY a.id DESC LIMIT 1), w.created_by) AS maker) k
   LEFT JOIN identities i ON i.user_id = k.maker
   WHERE w.publish_token_hash <> '' ORDER BY made_by, web;
   ```

2. **After.** Each of them signs in and presses «Conectar con Plane». Then publish once with each key: the same one has to work.
3. **If somebody cannot,** an owner, or somebody else who may publish, opens that web, «Gestionar clave de publicación», and generates another. The earlier one stops, so put the new one where the publication runs.

The answer to a refused upload says which of these it is: `token_waits_for_plane` is step 2 and `token_without_permission` is step 3, with a sentence in Spanish.

## Rehearse without public DNS or outgoing mail

See the [measured installation, network checks and browser screenshots](installation-rehearsal.md).

Use an empty, isolated Docker host. This mode requires `.test` names. Caddy issues local certificates and a private Mailpit instance receives mail. The inbox has no published port and is cleared when its container is replaced.

```sh
sudo deploy/server/oiksys install portal.workshop.test id.workshop.test \
  "Taller Azul" owner@workshop.test deploy/server/test/workshop.svg --lab
sudo python3 deploy/server/test/boundary.py
```

To try it by hand, point the two test names at the server in your workstation's hosts file. Trust only the lab's public CA certificate (`/var/lib/oiksys/caddy/caddy/pki/authorities/local/root.crt`) in a disposable browser profile. Leave all private keys on the server. Find the inbox address on the server with `sudo docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' oiksys-mailbox-1`. From your workstation, substitute that address and your SSH destination below.

```sh
ssh -N -L 127.0.0.1:8025:INBOX_IP:8025 user@lab-server
```

Keep the tunnel open and visit <http://127.0.0.1:8025/> on the workstation. Open the owner's message privately. For an automated run instead, leave the first invitation unused and run the following on the server.

```sh
sudo node deploy/server/test/accounts.mjs --recovery
```

The last command needs the repository's test dependencies and Chromium installed for the test user, as in the [README](../README.md#test-it). Use a fresh lab once per run. It consumes the invitations, sets randomly generated passwords in memory and writes screenshots under `test-results/install/`. It never displays the credentials. The separate boundary check verifies certificates with Caddy's local CA and checks public routes and published ports.

**Use `--recovery` only on a disposable lab host.** It removes the owner link in the test database, stops the services, backs up, restores into an empty directory, upgrades, rolls back and tries a broken release. At each step it checks another administrator, a guest and a disabled employee. It interrupts recovery after delivery, stops and starts the server, checks the pending request and signs in with a replacement link. It then disables the owner in the database and recovers again after restart. A test process checks the first outgoing event after restore with the cursor from before the backup. The original data and private archive stay under `/var/lib/oiksys-test-*` until you dispose of that host. Omit the flag for the account checks alone.

For a quick check without starting services, run `python3 deploy/server/test/site.py` after installing the repository's Node.js dependencies. It generates an isolated installation, checks file permissions and builds the standalone pages.
