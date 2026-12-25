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

Replace the invented names, addresses and logo path below. The installer asks for the SMTP password without echo. It generates every other service credential locally.

```sh
sudo deploy/server/oiksys install portal.workshop.example id.workshop.example \
  "Blue Workshop" owner@workshop.example /root/logo.svg \
  --smtp-host smtp.workshop.example --smtp-user invitations@workshop.example \
  --sender invitations@workshop.example
```

Port 587 is the default. Use `--smtp-port` to change it. Caddy obtains and renews public certificates automatically. The portal and accounts each own a separate database on the private PostgreSQL server. The first start applies hundreds of Authentik migrations. Wait for the portal address and Git revision.

All persistent state lives under `/var/lib/oiksys`, accessible only to root. Keep it on a protected disk. The installation has its own network, accounts and data. The `site` subdirectory holds the branding, public addresses and `roles.json` with three initial roles, **Administrador**, **Equipo** and **Invitado**. Leave Plane, the connector, the password manager and personal mail disconnected. Adding an integration later requires its own setup and credentials.

## First account and invitations

- Open the invitation in a private browser window. Press **Continuar**, choose a password of at least 12 characters, scan the QR code with the TOTP app and enter a code. Sign in with the invited address, password and a fresh code. The owner administers the portal. The Authentik console is private.
- Invitations expire in 24 hours. Before the owner's first sign-in, `sudo deploy/server/oiksys resend` sends a replacement and invalidates the previous link. Keep a second administrator available once the installation is working. There is no public recovery or self-registration.
- Open **Administración → Altas y bajas** at `/equipo/#altas`. Enter a name, address and the least privileged role needed. Press **Invitar**. The person receives their own single-use invitation. The same second factor is required for every role. Confirm delivery in the invitation list. You can resend or cancel an unfinished invitation.
- Choose **Invitado** when inviting a guest. If your release lacks that option, wait for an upgrade before inviting external guests. **Clasificación de personas** changes an existing account between **Equipo** and **Invitada** on its next request. Only send a team invitation to someone already entitled to team access.
- Use **Dar de baja** and confirm. The next request from an open portal session is refused. Re-entry stays blocked until a deliberate reactivation. The Authentik account and the portal's audit history remain.
- In **Mi perfil**, **Código fuente de esta versión** downloads the committed source. Guests have the same link on their page. The archive excludes the installation directory and Git history.

## Stop, start and check

```sh
sudo deploy/server/oiksys status
sudo deploy/server/oiksys stop
sudo deploy/server/oiksys start
```

Services restart after a host reboot unless deliberately stopped. If a download or the first delivery fails, correct the cause and use `start` again. Never remove the state folder to retry. Check DNS, clock, TLS, relay reachability and container health. Keep logs, invitations, QR codes and backup archives private.

## Back up and restore

Schedule a short outage. Use a fresh path on an encrypted volume outside the installation. Keep a protected copy on another machine.

```sh
sudo deploy/server/oiksys backup /root/workshop-01.tar.gz
```

This stops the services, writes a consistent cold archive and starts them again. It includes both databases, sessions, the exact source release, branding, certificates and secrets. **The archive is private and unencrypted.** Never email it, upload it to a ticket or put it in Git.

Keep the complete PostgreSQL data directory. A `pg_dump` cannot substitute for this backup. A new cluster restarts transaction numbers, so an outgoing event reader can silently skip new changes after a logical restore. The cold copy preserves the transaction sequence and the reader's place.

On an empty server with the same prerequisites, copy the trusted archive over a private channel, keep it mode 600 and run the matching release's installer. The old server must stay offline during cutover. The same two names are required.

```sh
sudo deploy/server/oiksys restore /root/workshop-01.tar.gz
```

The command refuses to overwrite an installation. It rebuilds the portal image from the archived release and needs network access to the pinned dependencies. Point the two names at the replacement and verify the owner, a restricted user, a guest and a disabled user. A restore returns **all** access decisions and sessions to their state at backup time. Reapply later removals before reopening traffic.

## Update and return

Use a maintenance window. Keep the old checkout available. Make a backup, check out the next reviewed commit and run the new release's command.

```sh
sudo deploy/server/oiksys backup /root/before-update.tar.gz
git fetch origin
printf 'Reviewed commit ID? '
read -r revision
git switch --detach "$revision"
sudo deploy/server/oiksys update
```

The image builds before the outage. A startup failure after the switch triggers a return to the previous release. Check sign-in, the revision in the source link and the account list. To return manually, run `sudo deploy/server/oiksys rollback`. This retains data and additive database migrations. Changes to pinned infrastructure images need a separate migration plan. For an incompatible data change, restore the pre-update archive on an empty server and account for work since the backup.

If a migration differs from the recorded database history, setup names the changed SQL file and stops. Restore the original file in the release and put the intended change in a new migration. Leave the database fingerprints intact.

## Rehearse without public DNS or outgoing mail

See the [measured installation, network checks and browser screenshots](installation-rehearsal.md).

Use an empty, isolated Docker host. This mode requires `.test` names. Caddy issues local certificates and a private Mailpit instance receives mail. The inbox has no published port and is cleared when its container is replaced.

```sh
sudo deploy/server/oiksys install portal.workshop.test id.workshop.test \
  "Taller Azul" owner@workshop.test deploy/server/test/workshop.svg --lab
sudo python3 deploy/server/test/boundary.py
sudo node deploy/server/test/accounts.mjs --recovery
```

The last command needs the repository's test dependencies and Chromium installed for the test user, as in the [README](../README.md#test-it). Use a fresh lab once per run. It consumes the invitations, sets randomly generated passwords in memory and writes screenshots under `test-results/install/`. It never displays the credentials. The separate boundary check verifies certificates with Caddy's local CA and checks public routes and published ports.

Add `--direct-guest` to require a guest invitation before enrolment. On releases that lack this option, the default lab exercise reclassifies a second invented team member before opening their invitation.

**Use `--recovery` only on a disposable lab host.** It stops the services, backs up, moves the original installation aside, restores into the empty directory, upgrades, rolls back and tries a broken release. It checks the three open browser sessions at each step. A test process enables outgoing events for two writes and checks the first event after restore with the cursor from before the backup. The original data and private archive stay under `/var/lib/oiksys-test-*` until you dispose of that host. Omit the flag for the account checks alone.

For a quick check without starting services, run `python3 deploy/server/test/site.py` after installing the repository's Node.js dependencies. It generates an isolated installation, checks file permissions and builds the standalone pages.
