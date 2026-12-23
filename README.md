# OikSys

The portal a company works from: its people, their permissions, its clients and its applications behind one sign-in, and an entry point for agents. It works for any company.

This repository starts with an **invented company**, so you can open the portal and try everything without an account, a server or real data.

## Start it

You need a Mac or a Linux computer, a terminal and an internet connection. Copy each block into the terminal and wait until it finishes.

### 1. Install Node and pnpm (once)

The exact versions are in [`tools/versions.toml`](tools/versions.toml). If `node --version` says `v24.24.0` or later and `pnpm --version` says `11.4.0`, go to step 2.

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

When it says `OikSys is ready`, open <http://localhost:4393/>. You are already signed in as Olga Ejemplo, who owns the invented company. To stop it, press `Ctrl+C`. What you changed is gone: every start is a new one.

To use another port: `PORT=5000 pnpm start`.

**If it runs on another computer**, it only answers on that one. Bring its port to yours over SSH, leave that terminal open and use the same address:

```sh
ssh -L 4393:127.0.0.1:4393 <user>@<computer>
```

## Test it

The tests open many pages in a real browser, so the first time install that browser (it does not touch yours):

```sh
pnpm exec playwright-core install chromium              # on a Mac
pnpm exec playwright-core install --with-deps chromium  # on Linux
```

Then, one command runs everything:

```sh
pnpm test
```

It takes a few minutes and ends with `fail 0`. Some tests are skipped, each with its reason:

| Skipped tests | What they need |
|---|---|
| The ones that say `Postgres` or `PostgreSQL` | A real PostgreSQL, because they use several connections at once. See below |
| `emitted events match the published JSON Schema` | The Python package `jsonschema` (`python3-jsonschema` in Ubuntu) |
| `another local address gets nothing` | Linux |
| `previous BFF suspends invitation writes…` | A copy of an older version of the server |
| The ones that say `Grapheus congelado` | Nothing: that block of the portal is retired for now |

With Docker, this starts a PostgreSQL for the tests, runs them all and removes it:

```sh
docker run -d --name oiksys-test-db -e POSTGRES_PASSWORD=test -p 127.0.0.1:5433:5432 \
  postgres:18.4-alpine -c max_connections=300 -c fsync=off -c synchronous_commit=off -c full_page_writes=off
OIKSYS_TEST_PG_URL=postgres://postgres:test@127.0.0.1:5433/postgres pnpm test
docker rm -f oiksys-test-db
```

## Where things are

| Folder | What it has |
|---|---|
| `src/` | The server (sessions, permissions, clients, sections) and the build of the pages |
| `public/` | What the browser loads: `_frame/v1` is the interface, `_shell/v1` the older one that some modules still use |
| `content/` | The texts and catalogues of the product, in Spanish |
| `deploy/example/` | The invented company: its name, logo, colours, news and data. [How to make your own](deploy/example/README.md) |
| `modulos/` | What the portal needs of two modules: Equipo (the Administración page) and Eventos |
| `docs/contracts/` | What each piece promises to the others |
| `tests/`, `test-support/` | The tests and what they share |
| `tools/versions.toml` | The exact versions |

[What is not here yet](docs/not-included.md) lists the pieces that stayed in the previous repository. Numbers such as `#946` in comments and contracts are issues of that repository, not of this one.
