# OikSys Devkit

With this kit anybody in a team builds **their own tools for OikSys** with their AI agent (Claude Code, Codex…), tries them on their computer with invented data and proposes them for the portal. No need to know how to program: the agent reads [`AGENTS.md`](AGENTS.md) and does the technical steps.

What OikSys is, in plain words: [`OIKSYS.md`](OIKSYS.md).

**The quickest way:** open your agent in this folder and tell it, in your language, «Explain this to me and help me make a tool to see…». It checks your computer, explains what it is about and builds the tool with you.

> You can create, try, check and propose a tool. An installation administrator can [publish, update or withdraw a reviewed build](publishing.md) in the portal. The example runs locally. A full module also needs a server and database supplied by the installation.

## What a tool is

A page that lives inside OikSys, at `/m/<name>/`, and **reads data with the permissions of whoever opens it**: who cannot see a client in OikSys does not see it in the tool either. There are two kinds:

| Kind | What it does | Command |
|---|---|---|
| **Light tool** | Reads data of OikSys and shows it, filters it or works something out. It keeps nothing | `./devkit crear <name>` |
| **Full module** | The same, with a server and a database of its own, to keep notes, lists or decisions | `./devkit crear <name> --completo` |

Either can also propose an **action** of the catalogue, such as commenting on an ad: the page around the tool shows a preview, and nothing happens until the person confirms it.

## What you need

- **Linux or macOS**, with **Node 24 or later**, **pnpm 10 or later** and **Git**. `./devkit entorno` says what is missing and how to install it.
- An agent, such as Claude Code or Codex. It is not needed to use the commands by hand.

Without pnpm, write `npx -y pnpm@11.4.0` where these pages say `pnpm`: nothing is installed for the whole computer.

On Windows write `node bin/devkit.mjs` instead of `./devkit`, and `node ../../bin/devkit.mjs` instead of `../../devkit`. The code takes Windows into account, but nobody has tried this version there.

## Make one

From this folder:

```sh
./devkit entorno
./devkit crear informe-semanal --titulo "Informe semanal"
cd herramientas/informe-semanal
pnpm install --frozen-lockfile
pnpm dev                        # it prints two addresses
```

The commands and what they print are in Spanish, because the people who build tools read them. `herramientas/` holds your tools and Git ignores it: each tool ends up in a repository of its own.

`pnpm dev` prints two addresses. **«Tu herramienta»** opens your tool inside a **simulated OikSys** with **invented data**. The one that ends in `/_sim/` is the simulator's own page: there you change the test person (Ana sees every client, Bruno one, Carla none, Inés only the name and reference of Sur, and a guest company is not let in) and make something fail. The bar beside the tool links to it.

Change `src/App.tsx` and the texts in `src/es.ts`: the page updates by itself.

## Check it and propose it

From the folder of the tool:

```sh
../../devkit comprobar .            # everything: a minute or two
../../devkit comprobar . --rapido   # only what does not need to install or build
../../devkit proponer .             # checks it, shows what goes up and, with a yes, hands it in
```

[`check/README.md`](check/README.md) lists what is looked at. Before proposing it, fill in `oiksys-modulo.json`: the description, who answers for it (`dueno`) and who it is for (`publicacion`). What comes next is in [`publishing.md`](publishing.md).

## The commands

`./devkit` alone prints them all.

| Command | What it does |
|---|---|
| `cuenta` | Explains [first sign-in](publishing.md#what-the-person-needs) in two sentences without connecting |
| `continuar <file.json> <new directory> [--reunir <local directory>]` | [Change or recover a published tool](publishing.md#change-a-published-tool) using the file from Herramientas |
| `entorno` | Checks Node, pnpm, Git and, optional, GitHub's `gh` |
| `crear <name> [--titulo "…"] [--completo [--alcance persona\|herramienta\|cliente]]` | Makes a tool from a template, in `herramientas/<name>/` |
| `preparar <folder> [--no-publicadas]` | Writes its `oiksys/` folder again: do it when the kit changes |
| `simular [folder …] [--puerto 4810]` | Serves the simulator and the build of each tool. The reads of a build only work inside OikSys: to see data, `pnpm dev` |
| `comprobar <folder> [--rapido] [--renombrar]` | What is checked before proposing it |
| `guardar <folder> [--confirmar <code>]` | Saves work in progress privately without handing it in. Show the list and ask the first time and for new files. See [publishing.md](publishing.md#save-work-in-progress) |
| `entregar <file.zip> [--confirmar <code>]` | [Hand in a colleague’s file](publishing.md#hand-in-through-a-colleague) without running it. Ask who sent it first |
| `proponer <folder> [--seco \| --archivo \| --entregar <code>]` | Checks it, leaves its file and shows what would go up. `--entregar`, with the code it gives, uploads it to its repository. `--archivo` leaves just the file for a colleague. `--seco` leaves nothing |
| `catalogo` | What a tool can read of OikSys or propose to it |

## What is here

| Folder | What it is |
|---|---|
| [`templates/`](templates/) | Where a new tool comes from: `light-tool` and `full-module` |
| [`screens/`](screens/clients/App.tsx) | The first screen of a full module with `--alcance cliente`: the rows of all the clients, with their names |
| [`examples/`](examples/) | Two finished tools to copy ideas from: a [list of clients](examples/client-summary/README.md) and a [dashboard](examples/client-dashboard/README.md) with filters, tabs, a chart and a dialog |
| [`catalogue/`](catalogue/README.md) | What a tool can read or propose |
| `modules/` | The names of the applications of OikSys, their permissions and the reserved names. The portal reads this list too |
| [`simulator/`](simulator/README.md) | The simulated OikSys, its people and its data |
| [`check/`](check/README.md) | What `comprobar` looks at |
| [`ui/`](ui/README.md) | `@oiksys/ui`, the components and tokens the portal and the tools share |
| `client/`, `server/`, `base/` | What `preparar` copies into a tool: its client (`@oiksys/client`), the library of a full module's server, and the configuration of Vite and the tests |
| `bin/` | The commands, and their texts in `es.mjs` and `no-node.es.txt` |

## For whoever maintains the kit

- **Language.** Code, comments, tests and documents are in English. What a person reads on a screen is in Spanish, in files with `es` in their name (`es.mjs`, `es.ts`). What `@oiksys/client` and `oiksys/server` export has English names too. Three things keep Spanish names: the commands, which a person types; the fields of `oiksys-modulo.json` ([`oiksys-modulo.v1`](../docs/contracts/oiksys-modulo-v1.md)); and the messages between the tool and the portal ([`oiksys-caja.v1`](../docs/contracts/oiksys-caja-v1.md)).
- **Which OikSys it works for** is in `installation.json`: its address and, in `repositories`, the organisation of GitHub where the tools are handed in. Without it, `proponer` uploads nothing and only leaves the file to send. `administrator`, optional, has the `name` and `mail` of who receives it, and `proponer` says them. The one here belongs to an invented company; `OIKSYS_KIT_INSTALLATION` points at another file.
- **The people and clients of the simulator** can be the ones of an invented company of yours: [`company.json`](simulator/README.md#your-own-invented-company).
- **The roles a tool can be for** come from the company's `roles.json`, beside that file or in the folder `OIKSYS_INSTALLATION_DIR` names. Without it, the kit uses the ones of the invented company, `default-roles.json`: `node scripts/roles.mjs` renews that copy.
- **The frame** a page is tried in is the portal's: `node scripts/frame.mjs` renews `frame/`.
- **The colours** of the simulator are a copy of the portal's: `node scripts/tokens.mjs` renews it.
- **After changing** `ui/`, `client/`, `server/`, `base/` or the catalogue, the tools that already exist need `./devkit preparar <folder>` before `comprobar` accepts them.
- **The tests:** `npm test` here, or `pnpm test kit` at the root of the repository. They need Linux or macOS, Git and pnpm. They create whole tools and check them, and the first time they download their packages.

### Capabilities that are only in the simulator

The simulator already answers some reads that are not in the team's catalogue yet. To try them, run `./devkit preparar <folder> --no-publicadas` and then `pnpm dev`. The generated client marks each one with `published: false`, and the tool gets a file, `.oiksys-dev-unpublished`, that Git ignores. In this mode `pnpm build` fails and `comprobar` refuses the tool. `./devkit preparar <folder>` leaves it.

## Licence

The kit and its templates are under Apache 2.0 ([`LICENSE`](LICENSE)). `ui/`, the interface the portal and the tools share, and `frame/`, the portal's scripts of the frame, none of which goes in a tool, are under AGPL 3.0 ([`ui/LICENSE`](ui/LICENSE)). The templates use it, so a tool that is given to others with that interface, or offered to them over a network, has to follow the AGPL too.
