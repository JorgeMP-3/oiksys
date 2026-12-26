# Standalone installation rehearsal

On 2026-12-25, the [installation guide](install.md) was exercised with invented accounts for Taller Azul. The only company addresses were `portal.workshop.test` and `id.workshop.test`. Mailpit received the messages on an internal Docker network. Caddy issued the certificates with the lab CA. No public DNS, public certificate or external mail relay was exercised.

## Resources

Both hosts ran Ubuntu 26.04.1 LTS on x86-64, Docker Engine 29.1.3 and Compose 2.40.3, each with a 6 GiB memory limit. With the upstream images already cached, an empty installation directory and empty databases, the first install took **5 minutes 8 seconds**. After integrating the standalone portal and shared module catalogue, a clean install of `7ad0b7c` took **7 minutes 23 seconds**, including all 777 Authentik migrations. The two hosts ran one at a time.

Immediately after the second clean install, the seven services including the lab inbox used **1,204 MiB** in total according to `docker stats --no-stream`. The complete Linux container including Docker and cache used **1.69 GiB**. The first run used 1,315 MiB for the services and peaked at 1.92 GiB for the Linux container. The state directory occupied **133 MiB** according to `du -sh /var/lib/oiksys`, excluding Docker images, build cache and backups.

For the second clean install, `docker system df` reported **3.82 GB** of Docker images and **1.19 GB** of build cache. These totals include layers from previous builds. Allow additional room for the Git checkout, previous releases, new data, overnight copies and the next image build.

After the operator review we tested `e7454f7` on an empty installation directory with cached images. It took **5 minutes 33 seconds**. The seven services used **1,169 MiB** and state occupied **134 MiB**. Docker reported **4.05 GB** of images and **1.44 GB** of shared build cache on that host. All 25 public checks passed.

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
| Account sign-in flow, company logo, Archivo and JetBrains Mono fonts | 200 |
| Account root, console, initial setup, user list, token exchange and signing keys | 404 |

The portal exchanges codes and reads signing keys on a private network. The browser only needs the public authorization route and the configured flows.

## Mail and certificate failures

We also exercised the regular installer on a separate disposable fixture. Mailpit required STARTTLS and accepted a generated SMTP credential on a network with no external route. We trusted the test certificate only in the delivery service. Using the wrong relay hostname produced `iam_unavailable` and `SSLCertVerificationError` in the named service log. The documented `smtp` command corrected the hostname and resumed the first installation. Exactly one invitation reached the private inbox.

The regular installer's HTTPS check refused Caddy's untrusted local certificate. After trusting the lab CA for the operator command, `start` succeeded. We then removed the test certificates and pointed Caddy at an unreachable local ACME endpoint. The container health check passed, but the installer returned an error with the failing host and the proxy log to inspect. No public certificate authority or external recipient was involved.

## Three browser sessions

The [Chromium test](../deploy/server/test/accounts.mjs) began with three separate browser contexts. Each person received a unique invitation, chose a randomly generated password, enrolled a time-based one-time password (TOTP) and used a fresh code to sign in. Screenshots exclude mail, passwords and enrolment. The test checked the matching text and HTML links in Mailpit, the absence of remote media in mail and the saved invitation role and expiry before activation.

| What the person saw | What the test checked |
|---|---|
| [Account sign-in](images/install/login.png) | The empty Authentik form shows the company name and logo. The button uses Archivo, square corners and the portal's blue. Both fonts were served from the accounts host. |
| [Owner in Administración](images/install/owner.png) | The first invitation created the owner's access. From the portal menu the owner opened the local panel and invited Sol as **Equipo** and Luz as **Invitado**. The test read each saved membership before enrolment. |
| [Sol, team member](images/install/employee.png) | Sol saw the team's home page and no administration entry. The panel and the roles and invitation APIs returned 403. |
| [Luz, guest](images/install/guest.png) | Luz saw her guest page and the same three routes returned 403. |
| [Source from Sol's profile](images/install/source.png) | Both Sol and Luz downloaded the archive through the link. Its SHA-256 matched the source used to build the running release. |
| [Sol after removal](images/install/removed.png) | The owner confirmed the removal. Sol's next session check returned 401. Trying to sign in again using her existing Authentik session did not restore access. Luz retained her session. |

The [operator review](https://github.com/JorgeMP-3/oiksys/pull/10#issuecomment-8069692955) found that a short password stalled enrolment. We reproduced the stall and silent re-entry after **Salir** on `4a8680a`. On the corrected flow the owner entered eight characters, saw the Spanish minimum-length explanation and finished on the same form without reloading.

## Account recovery and sign-out

The operator command refused to recover Sol's disabled account. It sent replacement links to the owner's and Luz's registered inboxes. Each previous portal session stopped working. The other person stayed signed in. Both people set a new password and TOTP device and retained their roles. The identity audit recorded both requests and both successful sends.

The last step of the `e7454f7` drill exposed a timing issue. The profile could display **Salir** before it knew the session. Delaying the session response reproduced a lost first click. We updated to `c1d50f1`, which keeps the button disabled until the handler is ready, and repeated account recovery and sign-out in Chromium. With the profile response deliberately delayed, the first available click sent the logout request and the session check returned 401. For both the owner and the guest, **Entrar** in that same browser required credentials. The [form after sign-out](images/install/signed-out.png) matched the empty sign-in form byte for byte.

## Recovery

The [recovery test](../deploy/server/test/recovery.mjs) kept the browser open while stopping and starting services, taking a cold backup, moving the installation away and restoring it. The owner and guest retained their sessions. The removed account stayed disabled. With outgoing events enabled for the test process, a reader consumed one event before the backup, saved its cursor and received exactly one new event after the restore.

For an independent check, the original host was stopped and its **45,921,021-byte** private archive (mode 600) was restored on another Ubuntu server with an empty state directory. With upstream images already downloaded, the restore of `d652728` took **96 seconds**. The restored state including the previous release occupied **161 MiB**. PostgreSQL retained the two active portal accounts, the disabled account, the guest classification and all three previous Authentik sign-ins. A reader that had consumed two events on the original host received exactly the third event written on the replacement. Both names passed all 25 certificate and route checks again. Chromium's capture of the empty sign-in form matched the original host byte for byte.

An earlier transfer in the opposite direction restored a 32,871,977-byte archive in 99 seconds. A separate pre-enrolment snapshot let us replay sign-in on that replacement server without copying passwords, factor seeds or browser cookies between browsers.

The main pictures show the installation of `e7454f7` with direct guest invitations. The [administration panel after restart](images/install/restarted.png) distinguishes a completed invitation from current access. Sol remains disabled. The cold backup on that host was **36,324,273 bytes** with mode 600. After restoration into an empty directory, the administration panel screenshot matched the one after restart byte for byte.

## Release changes

Before the corrections, sending SIGHUP to the terminal group during a backup left all services down. During an update it stranded the release switch. We exercised the new `start` on that interrupted installation and verified all 25 public checks against the previous release. With the new commands the same signal during each outage allowed both operations to finish without operator intervention.

The test installed a second local commit. The guest's source link changed from [the initial build](images/install/guest.png) to [the updated build](images/install/updated.png). After [manual rollback](images/install/rolled-back.png) the screenshot matched the initial one byte for byte. At each step the test downloaded and checked the corresponding source archive and verified the owner, guest and disabled user again.

Finally the test appended a statement to the first numbered migration in a disposable copy of the release. The upgrade failed with the migration filename and a repair instruction. The installer returned to the previous version automatically. The three access checks passed and the [guest page after the failed update](images/install/failed-update.png) again showed the original revision.
