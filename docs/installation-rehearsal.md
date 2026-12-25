# Standalone installation rehearsal

On 2026-12-25, the [installation guide](install.md) was exercised with invented accounts for Taller Azul. The only company addresses were `portal.workshop.test` and `id.workshop.test`. Mailpit received the messages on an internal Docker network. Caddy issued the certificates with the lab CA. No public DNS, public certificate or external mail relay was exercised.

## Resources

The first host ran Ubuntu 26.04.1 LTS on x86-64, Docker Engine 29.1.3 and Compose 2.40.3. It had a 6 GiB memory limit. With the upstream images already cached, an empty installation directory and empty databases, the install took **5 minutes 8 seconds**, including 777 Authentik migrations.

Immediately after install, the seven services including the lab inbox used **1,315 MiB** in total according to `docker stats --no-stream`. The peak for the complete Linux container including Docker and cache was **1.92 GiB** at that point. The state directory occupied **133 MiB** according to `du -sh /var/lib/oiksys`, excluding Docker images, build cache and backups.

On the second host, `docker system df` reported **3.68 GB** of Docker images and **1.06 GB** of build cache after restoring the filled installation. These totals include cached layers from the build. The restored state occupied **137 MiB**. Allow additional room for the Git checkout, previous releases, new data, overnight copies and the next image build.

## Without a session

The [boundary check](../deploy/server/test/boundary.py) verified the TLS chain and host names with Caddy's public lab CA certificate, the published Docker ports, private permissions on secret files and the notices inside the portal image. It also tried arbitrary identity headers on requests without a session.

An independent client on the other side of the Linux container's network interface connected to TCP 80 and 443 and verified both HTTPS hostnames with the lab CA. TCP 1025, 5432, 8025, 8080, 8081, 8082, 9000 and 9443 refused connections. Docker published only 80 and 443, both TCP.

| Address | Response |
|---|---|
| Both names over HTTP | 308 to the same address over HTTPS |
| Portal `/` and `/equipo/` | 302 to the entry page |
| Portal `/auth/metodos` and `/auth/oidc/login` | 200 for sign-in methods and 302 to Authentik for sign-in |
| Portal `/auth/session`, `/api/admin/invitations` and the current source archive | 401 |
| Portal internal verification, identity, health, demo and Plane login routes | 404 |
| Account sign-in flow and company logo | 200 |
| Account root, console, initial setup, user list, token exchange and signing keys | 404 |

The portal exchanges codes and reads signing keys on a private network. The browser only needs the public authorization route and the configured flows.

## Three browser sessions

The [Chromium test](../deploy/server/test/accounts.mjs) used three separate browser contexts. Each person received a unique invitation, chose a randomly generated password, enrolled a time-based one-time password (TOTP) and used a fresh code to sign in. Screenshots exclude mail and enrolment.

| What the person saw | What the test checked |
|---|---|
| [Owner in Administración](images/install/owner.png) | The first invitation created the owner's access. From the portal menu the owner opened the local panel, sent both invitations and classified Luz as a guest. |
| [Sol, team member](images/install/employee.png) | Sol saw the team's home page and no administration entry. The panel and the roles and invitation APIs returned 403. |
| [Luz, guest](images/install/guest.png) | Luz saw her guest page and the same three routes returned 403. |
| [Source from Sol's profile](images/install/source.png) | Both Sol and Luz downloaded the archive through the link. Its SHA-256 matched the source used to build the running release. |
| [Sol after removal](images/install/removed.png) | The owner confirmed the removal. Sol's next session check returned 401. Trying to sign in again using her existing Authentik session did not restore access. Luz retained her session. |

## Recovery

The [recovery test](../deploy/server/test/recovery.mjs) kept the browser open while stopping and starting services, taking a cold backup, moving the installation away and restoring it. The owner and guest retained their sessions. The removed account stayed disabled. With outgoing events enabled for the test process, a reader consumed one event before the backup, saved its cursor and received exactly one new event after the restore.

For an independent check, the first host was stopped and its **32,871,977-byte** private archive was restored on another Ubuntu server with an empty state directory. With upstream images already downloaded, the restore took **99 seconds**. The second PostgreSQL cluster retained the two active portal accounts, the disabled account, the guest classification and all three previous Authentik sign-ins. The original reader's cursor worked on this server too. The new event arrived once. Both names passed the certificate and public route checks again.

A separate pre-enrolment snapshot let us replay sign-in on the replacement server without copying passwords, factor seeds or browser cookies between browsers. After upgrading the installation we resent the first invitation, enrolled all three people, removed Sol and restarted the services. The [administration panel after restart](images/install/restarted.png) distinguishes a completed invitation from current access. Sol remains disabled.

The pictures show the second run, from a temporary Git merge of the installer and the standalone portal. The revision in the source link identifies that exact lab build.

## Release changes

The test installed a second local commit. The guest's source link changed from [the initial build](images/install/guest.png) to [the updated build](images/install/updated.png). After [manual rollback](images/install/rolled-back.png) the screenshot matched the initial one byte for byte. At each step the test downloaded and checked the corresponding source archive and verified the owner, guest and disabled user again.

Finally the test appended a statement to `1_estado.sql` in a disposable copy of the release. The upgrade failed with the migration filename and a repair instruction. The installer returned to the previous version automatically. The three access checks passed and the [guest page after the failed update](images/install/failed-update.png) again showed the original revision.
