# Disposable integration trials

Research only, using the product at b70e2af7. The repository's application, installer and connector remain unchanged. No deployment, real device, external mail, vendor account or AI model is part of these tests.

## Repeat

Use a fresh dedicated Linux x86-64 Incus guest with Docker, Python 3.14 and GNU tar. Use a disposable guest with no credentials or other workloads. The setup downloads public images and packages. All the services under test run on internal networks, with no published ports. Seeded grants, local HTTP, a trust-only temporary database, simulated proxies and test identities make this unsuitable for use outside the guest.

From this worktree on the host, replace GUEST with the name printed by `box new`. Check free memory first.

```sh
incus exec GUEST -- mkdir -p /srv/product
git archive HEAD | incus exec GUEST -- tar -xf - -C /srv/product
incus exec GUEST -- bash /srv/product/trial/prepare.sh
box turn incus exec GUEST -- bash /srv/product/trial/start.sh
incus exec GUEST -- bash -ec 'cd /srv/product && python3 -B trial/run.py'
incus exec GUEST -- docker rm -fv api mail db cache
incus exec GUEST -- docker network rm lab
incus exec GUEST -- bash -ec 'cd /srv/product && python3 -B trial/backup.py'
incus exec GUEST -- bash -ec 'cd /srv/product && python3 -B trial/books.py'
box remove GUEST
```

The migration can take several minutes. Only run `seed.py` via `run.py`, which pipes the fixtures directly between processes. Never capture the pipe. A fresh run initializes two users, roles and two private projects. Plane data lives in RAM and disappears at shutdown. The local delivery ledger survives the probe in the guest under `/srv/receipts` until the guest is removed.

- `portal.mjs` serves the product's identity, permission and outbox handlers with fixture controls and PGlite. The sign-in, trusted proxy and directory entries are test inputs.
- `direct.py` checks the permissions of each person over HTTP and uses their own Plane key. `native.py` uses real MCP calls with seeded grants. It compares normal cache behavior with a new permission client per request. `official.py` runs the upstream stdio server with its own separate dependencies. `feed.py` tests pagination and assignee filtering.
- `notice.mjs` reads changes from the portal, checks permissions and tests Mailpit and a local HTTPS Web Push receiver. Delivery to Apple or an iPhone is outside this setup.
- `backup.py` runs the installer archive code with its test fixture and restic. It never starts the installed services or an actual database. `books.py` checks content scope and confirmation tags through BookStack's API with its own temporary database.
- Docker images are recorded in `images.lock`. The two Python environments use `mcp/requirements.lock` and `official.lock`. The product uses its existing pnpm lock and the test sender uses `web/package-lock.json`.

## The other two trials

Each was run by another agent, in its own disposable guest and with invented people.

- `documents/` is the first test of BookStack: three books, two people, and what each one finds, opens and may not write.
- `judge/` was run at e867b353, the version of the new frame, Inicio and Clientes. `second-day.mjs` opens a company as the installer leaves it and shows what reaches a person when another one works. `phone.mjs` and `owner.mjs` walk it on a phone screen, with their pictures in `judge/shots/`. `permissions.py` copies the permissions of OikSys to BookStack with a throwaway program, takes one away and stops OikSys.
