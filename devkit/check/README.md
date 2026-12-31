# `./devkit comprobar`

What is looked at before a tool is proposed, and again when it is reviewed. It prints the steps with their Spanish names; the code and the tests use the English id. It ends with 0 if everything passes.

| Step on the screen | Id | What it looks at |
|---|---|---|
| `manifiesto` | `manifest` | `oiksys-modulo.json` follows [`oiksys-modulo.v1`](../../docs/contracts/oiksys-modulo-v1.md), its capabilities are in the catalogue and its permissions are exactly theirs. Sample texts are refused unless the tool is `personal` |
| `continuidad` | `continuity` | The name and the address are the ones of `origin/main`. `--renombrar` lets a change pass, with a warning |
| `oiksys` | `oiksys` | The `oiksys/` folder is the one of this kit, untouched |
| `lecturas` | `reads` | It only uses `readCapability`, `useCapability`, `capabilityPath` and `proposeAction`, with the id written as it is and present in the manifest. No other network and no address by hand. A tool with actions has the tests of a cancelled one and of a preview that has changed. It warns, without failing, of [what the frame stops](../AGENTS.md#what-the-frame-lets-through) |
| `servidor` | `server` | Full module only: migrations numbered and that only add, a test of isolation and one of retention (by their names; a comment or an empty test does not count), and no forbidden import or call |
| `sin-cdn` | `no-cdn` | Nothing from another server in the code, the page or the styles, nothing inline in the HTML, and a page that the portal would serve |
| `dependencias` | `dependencies` | `pnpm-lock.yaml`, exact versions, a fixed `packageManager`, `minimumReleaseAge` of 14 days or more, no install scripts, and the versions of `@oiksys/ui` |
| `secretos` | `secrets` | Keys, tokens, passwords written in the code and `.env` files |
| `bloques-sin-permiso` | `block-tests` | Only with blocks: each one has its test without permission |
| `instalar`, `tipos`, `pruebas`, `pruebas-servidor`, `build` | `install`, `types`, `tests`, `server-tests`, `build` | `pnpm install --frozen-lockfile --ignore-scripts`, `typecheck`, `test` against the simulator, the tests of `server/` and `build` |
| `aislamiento-clientes` | `isolation` | Full module only: below |
| `build-sin-cdn` | `build-no-cdn` | The build asks no other server for anything, has nothing inline, has only pages [that the portal would serve](../../docs/contracts/oiksys-caja-v1.md), and has the page of each block |

`--rapido` leaves out what installs or builds: from `instalar` on.

**It is not the barrier.** The API of each application checks the permissions of whoever is looking again, and another person reviews the code. It does not look for `.pnpmfile` or `configDependencies`, or ask whether the tests that remain say anything useful: that belongs to the review.

## Isolation

For a full module, the kit starts its server and tries `GET` and `POST /notes`, the routes of the template, with two people. First it checks that they work for somebody who may; if not, it fails without saying that there is isolation. Then it checks that nobody reads or writes the rows of a client or a person they do not reach, and that a refused write stored nothing.

- The server of the module runs in a process of its own, apart from the simulator and from the one that asks. If it ends early, that is a failure.
- The files are compared before and after. If they changed meanwhile, that is a failure.
- It always warns that its cover is partial. Other routes and other bodies need tests of their own: the manifest does not declare them yet.
