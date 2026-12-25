# Example tool

A tool made with the kit ([`devkit/`](../devkit/)) and invented data, kept as a person would keep theirs, with its
`oiksys/` folder. It lists the clients the person can see and their results of the last 30 days, with
`bff.clientes@1`, `anuncios.totales@1` and `crm.resultados@1` and the permission `anuncios:leer`. Groups and sources
are shown apart.

```sh
pnpm install --frozen-lockfile
pnpm test                       # against the simulator
pnpm dev                        # open it; at /_sim/ change the test person
../devkit/devkit comprobar .    # everything the kit checks
```

`pnpm test` and `pnpm dev` look for the kit in `../devkit`; `OIKSYS_DEVKIT` points at another one. After changing the
kit's `ui/`, `client/`, `server/`, `base/` or catalogue, run `../devkit/devkit preparar .`.

`pnpm test example`, from the root of the repository, runs its tests with those of the other pieces. Licence: AGPL-3.0
([`LICENSE`](LICENSE)); the files the kit copies from `base/` are under Apache 2.0
([`oiksys/LICENSE`](oiksys/LICENSE)).
