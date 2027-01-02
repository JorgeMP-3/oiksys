# Plane Community on a private host

**Rehearsal candidate.** No production deployment. Test 1.5.1 first. Do not start 1.5.3 before
4 January 2027 or select it for production before a successful upgrade, application check, rollback and review.

## Installation contract

Use one empty, unprivileged Linux system container with systemd, Docker Engine 29, Compose v2, curl,
Python 3.12 or later and the system CA store. Give it two CPUs, 3 GiB RAM and 24 GiB root storage.
Reserve 172.29.81.0/24 for the internal bridge. Run from a permanent checkout owned by root.
The contents of `deploy/plane` must not be writable by other users. Verify the approved commit first.

1. Copy [example.json](../deploy/plane/example.json) to a private file outside Git. Set the hostname
   (without protocol or port), owner, mail relay hostname, user and sender. Use a dedicated SMTP login,
   STARTTLS on 587 and no tracking. Choose the workspace slug and the IANA time zone.
   Each project is a unique uppercase code and a display name. The first column is the default,
   the middle columns are started and the last two are completed, «Hecho» then «Publicado».
   Reserve the stock state names for initialization. Months are ordered, distinct calendar months.
   Each creates one project cycle.
   Labels used in kinds and prefixes must exist. [Tareas](contracts/oiksys-plane-tasks-v1.md#the-kinds-of-piece)
   defines kinds, choices and carried prefixes. Each kind can say which steps wait for others in
   `waits`, using exact step names from that kind. Cycles are refused. The two `finishes` names
   match the last two columns. Steps end in «Hecho» and pieces in «Publicado». Changes to the
   installation file after setup do not synchronize the projects.
2. Run `deploy/plane/plane validate /root/board.json` before setting up the system. On a matching portal
   release without Tareas, run `/var/lib/oiksys/release/deploy/plane/join --check` before provisioning.
   This requires bundled Tareas 1.7.2 or later and an installer that accepts `--private-outside`. On the dedicated Plane host
   run `deploy/plane/plane install /root/board.json --defer-board` as root. For a standalone Plane
   with no portal, omit `--defer-board` to create the board immediately. The password prompt is private. Automation
   can pass a single line on stdin with `--password-stdin`. Never use a command argument or shell trace.
   The administrator can sign in by email code. No shared password is issued. An uninvited address may
   receive a code but cannot join. The proxy opens only after setup. An interruption leaves the instance
   for diagnosis. Start over in an empty one rather than running setup over data.
3. Listeners default to loopback. Before using `--bind <private IPv4>`, restrict TCP 8080 to the trusted
   HTTPS terminator and TCP 443 to the portal machine. Forward the original Host. The terminator **must
   replace** any incoming `X-Forwarded-For` with the client's IP. Use a separate HTTPS
   hostname from the portal, including on private networks. The private leg uses the same hostname
   and Caddy's local CA. Nothing else should be able to reach either listener.
4. On the portal prepare the root-only directory `/root/plane-join` with `root.crt` from
   `/var/lib/plane/tls/caddy/pki/authorities/local/root.crt` and `target` containing one line like
   `plane.example.test 10.10.30.12 equipo`. Use an authenticated channel. Run
   `/var/lib/oiksys/release/deploy/plane/join /root/plane-join`. This checks TLS, backs up the portal,
   writes the hostname, IP and certificate under `/var/lib/oiksys/private-outside/plane-tasks/` and runs
   `add-app` with `--outside https://plane.example.test/equipo --private-outside` for this example.
   Check that the installer prints the expected private IP. The command then checks HTTPS from
   [the private way out](contracts/oiksys-way-out-v1.md#private-https-destinations).
   Keep the directory and both files in place without symlinks. Later updates retain the route automatically.
5. On Plane run `deploy/plane/plane board` once. It checks both completed columns in every project
   before producing `/var/lib/plane/kinds.json`. Transfer that file to `/root/plane-join` and run
   `/var/lib/oiksys/release/deploy/plane/join /root/plane-join kinds` on the portal. The running
   application validates the file before it becomes visible. Keep this order for existing installations
   too, using the [application update](install.md#update-an-application) and editing existing projects
   in Plane. Never run first-install commands on a populated board.
   [Link projects, permissions and personal accounts](install.md#tareas-the-tasks-of-plane) separately.
   Know the approved project UUIDs before granting access.

The portal backup includes the private hostname, IP address and public CA. Restoring that archive
does not require copying them again. Restore Plane with its corresponding TLS data and the same address,
check the CA and connection before reconnecting personal accounts, then follow the portal's reconnection
instructions. A portal rollback to a version without private routing stops before changing the current
installation. Keep the compatible release and its installer. Never delete the private settings to force
a rollback.

## What runs

The two image lists pin the upstream Community releases and their dependencies by registry digest.
[Compose settings](../deploy/plane/stack.py) follow upstream `deployments/cli/community`, omitting the
public Space and instance administration sites. No images are rebuilt. Bootstrap uses the stock Django
models and web views. A single worker with two processes limits concurrency. The API has two processes, because upstream ends
each one after 1,200 to 2,200 requests and starts it again. With one, its default, nobody is answered
meanwhile (19 seconds, measured on 31 December). The second one takes some 200 MB. The signed upload limit is
set by `file_limit_mib` (an integer from 1 through 4096, initially 256 MiB). Caddy allows another 64 KiB for the multipart envelope. This does not change avatar limits.

A first visit can request several hundred files. Allow 3,000 web requests per minute per IP.
On 1.5.1 a [read-only web configuration](../deploy/plane/web-1.5.1.caddy) replaces the fixed limit
of 300. On 1.5.3 the stock configuration reads `WEB_ASSET_RATE_LIMIT` directly. The API allows
300 calls per key per minute, shared by every caller using that key. Sign-in remains limited to
10 requests per IP per minute. Only the HTTP socket from the terminator trusts a forwarded address
via the bridge gateway. Caddy passes just that address to the API (`NUM_PROXIES=1`) and the web
server. Direct portal HTTPS requests cannot set the address.

All services use an internal Docker network, local DNS only, no published Docker ports and no Docker logs.
Systemd forwards two incoming connections to Caddy and one outgoing connection from the bridge to the
configured relay. SMTP authenticates after STARTTLS and validates the original name. Image pulls and
the host's relay lookup need network access. The API's upstream release check may run but has no route
to GitHub. Telemetry and support are off, no AI or image search credentials are set and the page has
a same-origin content policy. Keep the host dedicated and restrict access to Docker and its metadata.

## Backup, restore and rollback

The root-only `/etc/oiksys/backup-pre` command streams a custom-format PostgreSQL dump, reads it back
with pg_restore and replaces `/var/lib/plane/plane.dump` only after success. An error must cancel the
snapshot. The **whole instance** must then be snapshotted, including uploads, TLS data and the systemd
credential store. The dump alone cannot restore these. Protect the snapshot as a secret and encrypt it
off host. A snapshot of a stopped instance can have a stale dump. Check its time. Changes to files
between dump and snapshot are not atomic. For an exact cut, block writes and drain workers first.

To recover, isolate an empty dedicated system container, block relay delivery and keep its entry points
private. From the same snapshot recover the root-owned `/var/lib/plane` tree (including hidden objects)
into that empty system, preserving modes and remapping instance IDs. Restore the credential
using the original machine identity and its systemd host key. For a fresh identity, mount an isolated
copy of the snapshot with the original identity, Docker and Plane sockets disabled and networking
blocked. Re-encrypt the Plane credential through a pipe directly into the new host. Never replace a
system host key or write decrypted bytes to disk. For example, on a trusted Incus host with both
instances isolated, `source` naming the offline snapshot clone and `destination` the newly prepared
empty container, leave Docker disabled on the clone throughout. Stop the clone immediately
after the transfer.

```bash
set -euo pipefail
incus exec "$destination" -T -- test ! -e /var/lib/plane
incus exec "$source" -T -- tar -C / -cf - var/lib/plane |
  incus exec "$destination" -T -- tar -C / -xpf -
incus exec "$source" -T -- systemd-creds decrypt /var/lib/plane/plane.creds - |
  incus exec "$destination" -T -- systemd-creds encrypt --with-key=host --name=plane.creds - /var/lib/plane/copy.creds
incus exec "$destination" -T -- mv /var/lib/plane/copy.creds /var/lib/plane/plane.creds
incus stop "$source"
```

Use the same reviewed installer version. Leave Docker volumes empty. Run `deploy/plane/plane restore` as root. It refuses
an existing stack, restores PostgreSQL in a transaction, starts the matching images and checks HTTPS.
Check the piece, steps, comment and downloaded bytes before routing anyone to it. Restoring application
data does not restore pending broker messages. Reconcile notifications before reconnecting mail.

Before `deploy/plane/plane upgrade`, block ingress, take a verified dump and an external full snapshot
and record its identifier. The command stops the application, refreshes the dump, pulls 1.5.3 and
runs the upstream migrations. Run the Tareas compatibility check and the user journey before reopening.
After a failure, keep the failed instance isolated. Restore the complete pre-upgrade snapshot in an
empty place and verify 1.5.1 there. Never run old binaries over the migrated database. Reverting loses
any writes made since the copy.

## Evidence required before use

Run `python3 -B deploy/plane/test/config.py` and `python3 -B deploy/plane/test/smtp.py` in isolation.
In a disposable container with the repository's locked Playwright and Chromium run
`python3 -B deploy/plane/test/trial.py install`, then recover in another empty container with
`python3 -B deploy/plane/test/trial.py restore`. To exercise an existing test installation with
the example and the disposable relay, use `trial.py exercise`. The last two modes replace the
invented mailbox credentials for their new local relay. A disposable HTTPS terminator forwards two fresh browser profiles over
the HTTP socket. The test requires two visible sign-in forms in under a minute, separate per-address
authentication counters, two email codes, the expected signed-in users and distinct recorded IPs.
It rejects HTTP 429 responses and failed assets. Repeat with the installation's actual terminator
before admitting users. Capture traffic at the system container's interface during login and upload.
The 390 × 844 browser opens the stock attachment picker and uploads a synthetic MP4 of the configured
size. The download check streams and compares every byte, including after recovery.

To exercise the installation with a standalone portal, set up an empty disposable
[`--lab` installation](install.md#rehearse-without-public-dns-or-outgoing-mail) with the invented
names `rehearsal.example.ts.net:8471` and `rehearsal.example.ts.net:8472`. These only select
loopback listeners. Do not configure Tailscale. Run `python3 -B deploy/plane/test/paired.py` in
that system container. This lab uses the private Docker bridge address for Plane. It exercises
the release's installer, application installation and private connection, both completed columns
and publication of the validated installation file. Supply this test kit separately when testing
a portal-only release. The portal must include the private routing change. Pass `--invite` once
on a fresh example to also accept a real workspace invitation in the disposable relay. The
invitation check uses Plane's Django API client and a locally issued code. The two independent
browser sign-ins above use codes received over SMTP.

With a separate test portal, use `trial.py install --join`. At each `JOIN` line the outer runner performs that
step and confirms its name on stdin. For `application`, install Tareas as in step 4. For `kinds`, transfer
and publish the file as in step 5. For `handoff`, link the invented client to NUBE and connect both
invented accounts. Run [handoff](../deploy/plane/test/handoff.mjs) with the test portal origin,
the owner's and member's authenticated Playwright pages and a callback for the next email code.
The member opens «Abrir en Plane» with no Plane session and must reach the task after typing the
code. The test checks that «Publicar» waits for «Diseño»,
finishes «Diseño» from Inicio, and looks for «Publicar» in the other person's Inicio while «Publicar
vídeo» still waits. After confirmation the fixture checks «Hecho» in Plane and the open piece. Call
`createVideo(ask, client)` with the authorized portal request helper and the test client ID to
create a second piece with «Vídeo», «Sale en: web» and four steps through Tareas.

On the disposable example, run `python3 -B deploy/plane/test/access.py` with Node available.
This passes a temporary key to [the Tareas check](../deploy/plane-tasks/check-plane.mjs) over
stdin and revokes it on exit. Repeat for each eligible release with the original project and
attachment still in place. Never use a production workspace for this check.

Record peak memory, disk, wall time and any blocked requests. At 3.55 GB/month (about 3.31 GiB/month),
allow at least 42.6 GB for one year of files alone, plus images, the OS, database, dumps and update space.
A 24 GiB allocation is temporary. Check free space monthly and expand before free space falls below 8 GiB.

## 1.5.1 rehearsal on 29 December 2026

These results use invented data only. The dedicated system containers used two CPUs, a 3 GiB
memory limit, no swap and a 24 GiB Incus root quota on shared storage. Docker Engine 29.1.3 and
Compose 2.40.3 ran the pinned images. Time varies with downloads.

| Check | Result |
| --- | --- |
| Empty installation and HTTPS check | 8 min 31 s including image pulls. Ten services, two private projects. |
| First visits via a local HTTPS terminator | Two isolated Chromium profiles from different IPs opened the same piece by email code in 24 s, with 414 and 385 distinct assets and no 429 responses. |
| File and traffic | The stock file picker accepted 256 MiB at 390 × 844. Every byte matched. The system container's eth0 sent one link-local ICMPv6 packet to ff02::2 and no service traffic during sign-in, attachment upload and readback. |
| Tareas 1.7.2 | The real portal test harness, application and way out used a private address and CA in Docker with outside DNS disabled. The gateway was simulated. A visitor without a Plane session followed «Abrir en Plane», entered the code and reached «Publicar». Finishing «Diseño» left it in «Hecho» and the piece open. «Publicar» appeared in the other person's Inicio in 1.27 s. «Publicar vídeo» stayed hidden. Tareas created a video and four steps in 1.99 s. Both labels were verified in Plane. |
| Local nightly snapshot | The installation's backup program called the hook, validated the dump and snapshotted the system container. The source was stopped before recovery. |
| Empty recovery | The restore command took 167 s. Including both email logins, the four steps, the comment, file readback and a new dump, the trial took 4 min 8 s. The separate Tareas check passed all 15 checks before and after recovery. |

A separate test started with a fully installed lab portal (10 min 55 s to prepare). One
`python3 -B deploy/plane/test/paired.py` command installed Plane from empty storage, made a
portal backup, installed Tareas and checked the private HTTPS connection from its own way out.
It then created both projects, verified the completed columns, produced a dump and published the
exact kinds file through the running Tareas reader. This took **18 min 49 s** including image pulls.
The full portal and Plane shared a single 3.5 GiB system container and two CPUs in this test, with
no OOM kills. This confirms the operator commands on a private bridge. The user journeys above
ran separately with the test portal.

On the repeat run the portal was built directly from `bc1b066a`, including personal account
revalidation and the company reader. The same setup and verification took **14 min 9 s**. An
additional invitation test then exposed a missing User-Agent in the Django test client. With
that header supplied, the isolated invitation test passed on the already recovered instance.
It used the invitation from the relay, confirmed active membership and verified that the member
could not create another workspace. A valid code without an invitation also failed to create an
account. These checks used only invented addresses.

The upload run peaked at 2.32 GiB including the browser. Installation and recovery reached the 3 GiB
cgroup limit including cache, with no OOM kills. After upload, the system container used 1.53 GiB of
memory and 5.98 GiB of disk including browser tooling, a test portal image and two 256 MiB files.
These measurements do not establish capacity under concurrent production load. No off-host backup,
real mail relay, tailnet service, production machine or 1.5.3 upgrade was exercised in this run.
