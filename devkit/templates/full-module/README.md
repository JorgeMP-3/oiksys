# Mi herramienta

Write here, for people, what it does and who it is for. The short description goes in `oiksys-modulo.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev                                 # against the simulator of OikSys, with invented data
pnpm test                                # the tests of the page
node --test servidor/index.test.mjs      # the tests of the server
../../devkit comprobar .                 # what is checked before proposing it
```

| File | What it is |
|---|---|
| `src/App.tsx`, `src/es.ts` | The screen, and its texts in Spanish |
| `servidor/index.ts` | The server: its API and who may read and write each row |
| `servidor/index.test.mjs` | Its tests, with isolation and retention |
| `migraciones/` | The tables of its database: numbered files that only add |
| `oiksys-modulo.json` | The manifest: name, who answers for it, what it keeps, for how long and whose it is |
| `oiksys/` | Written by the kit: do not edit it |

The database lives in memory: what you write is gone when you stop `pnpm dev`. After changing `servidor/`, `migraciones/` or the manifest, stop it and start it again.

Made with the [OikSys kit](../../README.md). To propose it, [`publishing.md`](../../publishing.md).
