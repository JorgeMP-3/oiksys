# OikSys

**OikSys is the place from which a company works with all its programs and its AI agents.** People enter with one account, and each of them sees only what is theirs to see.

Today anybody can make an application with AI in an afternoon, but each one lives apart: people, permissions and clients have to be set up again in every one. OikSys sets that up once, and the applications use it. It connects the programs of a company and does not replace them. It is for companies of any trade, and each one runs its own copy, with its name, its colours and its data.

```mermaid
flowchart LR
  core["<b>The Core</b><br>accounts, permissions, clients,<br>what the company knows,<br>who did what"]
  people(["People"]) --> core
  agents(["Their AI agents"]) --> core
  core --> made["<b>Applications joined whole</b>"]
  core --> joined["<b>Programs the company already has</b>"]
```

| Part | What it is |
|---|---|
| **The Core** | The base that every company needs, in nine pieces |
| **The applications** | What a company can work without. It installs the ones it wants: joined whole, connected or only linked |
| **What goes round them** | The installer, the backups, and the kit with which a person and their agent make an application |

**State: in development. No company uses it yet.** Seven of the nine pieces of the Core work, with invented data. See [what works today and what does not](docs/idea.md#what-works-today).

**Read next:** [what OikSys is](docs/idea.md), in one page with an example · [the Core](docs/core.md) · [how it is built](docs/architecture.md) · [the plan](docs/plan.md)

## Start it

The example opens an invented company, without an account, and forgets everything when it stops. See [what it simulates](docs/not-included.md). For a private portal with HTTPS, PostgreSQL and real accounts, [install it on a Linux server](docs/install.md).

You need a Mac or a Linux computer, a terminal and an internet connection. Copy each block into the terminal and wait until it finishes.

### 1. Install Node and pnpm (once)

Node runs the program; pnpm downloads the packages it uses. The exact versions are in [`tools/versions.toml`](tools/versions.toml). If `node --version` says `v24.24.0` or later and `pnpm --version` says `11.4.0`, go to step 2.

**On Ubuntu or Debian** (Intel or AMD processor):

```sh
sudo apt-get update
sudo apt-get install -y ca-certificates curl git xz-utils
curl -fsSLO https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz
echo "e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  node-v24.24.0-linux-x64.tar.xz" | sha256sum --check
sudo tar -xJf node-v24.24.0-linux-x64.tar.xz -C /usr/local --strip-components=1 --no-same-owner
sudo npm install --global pnpm@11.4.0
```

**On a Mac**: download and open [the Node 24.24.0 installer](https://nodejs.org/dist/v24.24.0/node-v24.24.0.pkg). Then:

```sh
sudo npm install --global pnpm@11.4.0
```

### 2. Get the code

Use the address of this repository, from its green «Code» button:

```sh
git clone <address of this repository> oiksys
cd oiksys
```

### 3. Install, build and start

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

When it says `OikSys is ready`, open <http://localhost:4393/>. You are already signed in as Olga Ejemplo, who owns the invented company. To stop it, press `Ctrl+C`. What you changed is gone: every start is a new one. [The example company](deploy/example/README.md) explains how to see it as another person, with a source that fails, or with a company of your own.

To use another port, run `PORT=5000 pnpm start`.

For [Taller Veta](deploy/workshop/README.md), the workshop without Plane, run `pnpm start:workshop` and open <http://localhost:4394/>. This command builds its own temporary copy. See [setting up a company without Plane](docs/without-plane.md) for a persistent installation.

Both examples come with clients and permissions. For a company as the installer leaves it, with [the first owner’s permissions](docs/contracts/oiksys-permisos-v1.md#the-first-owner-of-a-new-company), one more team member and no clients, run `PORT=4395 node test-support/just-installed.mjs` and open <http://localhost:4395/>.

**If it runs on another computer**, it only answers on that one. Bring its port to yours over SSH, leave that terminal open and use the same address:

```sh
ssh -L 4393:127.0.0.1:4393 <user>@<computer>
```

## Test it

Run `python3 deploy/server/test/site.py` for the installer checks after installing the Node.js dependencies, and `sudo python3 deploy/server/test/nightly.py` on a machine for tests for the [nightly copy](docs/nightly-copy.md). `python3 deploy/server/test/watch.py` tries the [notice when it falls](docs/fall-notice.md). `python3 deploy/server/test/weekly.py` tries the [mail of every Friday](docs/weekly-count.md). The [full installation rehearsal](docs/install.md#rehearse-without-public-dns-or-outgoing-mail) runs separately on a disposable Docker host. It binds ports 80 and 443 and starts Authentik. Only on that fresh lab, run `sudo node deploy/server/test/accounts.mjs --recovery` to exercise sign-in, permissions, account recovery and release changes in Chromium. It stops services and moves the installation during restore.

One command runs every test of the portal, the connector and the kit:

```sh
pnpm test
```

It needs two things more than starting the portal:

- **Docker**, running. The connector is tested inside its own image, and the portal against a real PostgreSQL, the database it uses. The command starts that database, and removes it at the end.
- **The browser of the tests**, which does not touch yours. Install it once:

  ```sh
  pnpm exec playwright-core install chromium              # on a Mac
  pnpm exec playwright-core install --with-deps chromium  # on Linux
  ```

It takes about ten minutes on 12 threads. It ends with the tests it skipped, each with its reason, and one line with the date, the version, the result and the system:

```
2026-12-24T18:00:00Z · 1a2b3c4 · PASS · 3852 passed, 0 failed, 64 skipped · everything · linux x64, node 24.24.0, real PostgreSQL
```

`FAIL` also comes out as an exit code other than 0. `-dirty` after the version means there were changes without a commit. The line stays in `test-results/history.log`, next to the whole output of each part.

To run only some parts, name them. Without Docker, `pnpm test start portal kit example` runs all but the connector, with a PostgreSQL that lives in memory.

| Part | What it tests |
|---|---|
| `start` | Both companies start. A browser checks the agency and its tool, then the workshop on a computer and phone as its owner, employee and guest |
| `portal` | The server and the pages, many of them in a real browser |
| `connector` | The connector, without network, and the views it shows inside a chat |
| `kit` | The commands of the kit, and whole tools created, checked and built with it |
| `example` | The example tool, with its own packages |

### What is skipped, and why

| Skipped tests | What they need |
|---|---|
| `owned Plane HTTP harness required` | A running Plane with the additional routes used by the connector |
| `owned Plane HTTP and real MinIO required` | The Plane test setup plus a real MinIO object store |
| `owned … fixture required` | The named test environment for that integration, such as a Django fixture or a prepared workflow |
| `overlay`, in the connector | The source code of that Plane |
| `needs web/` | The connector's web source tree, including its widget build configuration |
| `needs Node and web/` | Node alongside Python and the web sources. The separate [widget suite](mcp/web/widget-test.mjs) exercises the projections in Node |
| `previous BFF source fixture` | A copy of an older version of the server |
| `Python jsonschema package is not available` | The package `python3-jsonschema`, in Ubuntu |

## Where things are

| Folder | What it has |
|---|---|
| `src/` | The server of the portal, the build of its pages and, in `src/migrations/`, the changes of its database |
| `public/` | What the browser loads. `_frame/v1` is the interface; `_shell/v1` is what tools and modules load to look like it |
| `content/` | The texts and catalogues of the product, in Spanish |
| `modulos/` | The page a module starts from (`example`), and what the portal needs of Eventos (notices between pieces) |
| `deploy/herramientas/` | [Publish, update or withdraw a reviewed tool](deploy/herramientas/README.md) |
| `deploy/example/` | The invented agency with Plane |
| `deploy/workshop/` | The invented carpentry workshop with its own roles, clients and cutting calculator |
| `mcp/` | [The connector](mcp/README.md), the door for agents. It speaks MCP (Model Context Protocol), the common language agents use to operate other programs |
| `devkit/` | [The kit](devkit/README.md), with which a person and their agent make a small application, that its pages call a *tool*, and try it against a simulated OikSys |
| `example/` | A tool made with the kit, kept as a person would keep theirs |
| `openapi/` | The interface of the portal's server, in OpenAPI |
| `docs/` | [The documentation](docs/README.md): how it is built, what each piece promises and what is missing |
| `tests/`, `test-support/` | The tests of the portal and what they share. The connector and the kit keep theirs in their folders |
| `tools/` | The command that runs every test, and the exact versions |

New to the code? [How it is built](docs/architecture.md) also explains the names you will meet in it.

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) says how a change is made, checked and reviewed. Vulnerabilities are reported in private: [SECURITY.md](SECURITY.md).

## Licence

| What | Licence |
|---|---|
| OikSys: the portal, the connector, the example tool, the shared interface (`devkit/ui/`) and the frame of the tools (`devkit/frame/`) | [AGPL-3.0-only](LICENSE): you can use it, change it and share it; whoever offers a changed version to others, also as a service over the network, shares those changes |
| The kit and its templates: `devkit/`, except `devkit/ui/` and `devkit/frame/` | [Apache-2.0](devkit/LICENSE): you can use it in open and closed programs, keeping its notices |

The kit's templates use the shared interface, so a tool made from them contains AGPL code. A tool that must be closed needs an interface of its own. Work by other people keeps its own licence: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
