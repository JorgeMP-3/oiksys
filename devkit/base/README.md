# `oiksys/` · written by the kit

`./devkit preparar` writes this folder and **nobody edits it by hand**: `./devkit comprobar` fails if it is not the one of the kit. To renew it, run `./devkit preparar <folder of the tool>` again.

| What | What for |
|---|---|
| `ui/` | `@oiksys/ui`, the components and tokens of OikSys |
| `client/` | `@oiksys/client`: `readCapability()`, `useCapability()`, `proposeAction()`, `callOwnApi()` and the types of each capability of the catalogue |
| `server/` | `oiksys/server`, the library for the server of a full module |
| `vite.mjs` | The address `/m/<name>/`, the names above and, in `pnpm dev`, the simulator |
| `testing.mjs` | Starts the simulator in the tests: `startSimulator()` |
| `es.mjs` | What `pnpm dev` says in the terminal |

**Licences.** `ui/` is AGPL-3.0 (`ui/LICENSE`). The rest of this folder is Apache-2.0 (`LICENSE`). The build of the tool includes `ui/`: bear it in mind before you give it to somebody outside your company.
