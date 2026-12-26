# Mi herramienta

Write here, for people, what it does and who it is for. The short description goes in `oiksys-modulo.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev                    # against the simulator of OikSys, with invented data
pnpm test                   # the tests, against the simulator
../../devkit comprobar .    # what is checked before proposing it
```

| File | What it is |
|---|---|
| `src/App.tsx` | The screen |
| `src/es.ts` | Its texts, in Spanish |
| `src/data.ts` | What the screen needs of each answer |
| `src/App.spec.tsx` | The tests |
| `oiksys-modulo.json` | The manifest: name, who answers for it, what it reads and who it is for |
| `oiksys/` | Written by the kit: do not edit it |

Made with the [OikSys kit](../../README.md). To propose it, [`publishing.md`](../../publishing.md).

## Optional: a block

`blocks/home.html` is a small page for Inicio, turned off. The portal does not show blocks yet; the simulator does. To turn it on, add this field to the manifest and change the example for your content:

```json
"bloques": [{"id":"resumen", "titulo":"Resumen", "lugar":"inicio", "documento":"blocks/home.html", "alto":"m"}]
```

With `pnpm dev` running, open `/__bloques/inicio/resumen` in the address of the simulator. It shows the data, but not yet the styles of OikSys.

The test `[block:resumen] without permission` tries the empty state with Carla; the kit looks for that name. The frame can have another size: adapt to the `size` of `toolContext()` and listen to `onContextChange()`. A block for a client uses the `client` of that context in each read, and has a test where another client gets `cliente_no_permitido`.
