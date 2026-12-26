# The catalogue

What a tool can read or propose in OikSys: `capabilities.openapi.json`, in OpenAPI 3.1. It follows [`oiksys-capacidades.v1`](../../docs/contracts/oiksys-capacidades-v1.md).

Each operation is a capability. `x-oiksys-capacidad` has its id, which is the one used in `readCapability("<id>")`, its version, the application that answers it, its contract and the permissions it asks of whoever is looking.

- `./devkit catalogo` lists it. `./devkit preparar` writes the types of each answer in the `oiksys/client/` of a tool.
- Within a version, the application that answers only adds fields: ignore the ones you do not know.
- When a capability changes, the catalogue, the simulator and its line in `bin/es.mjs` change together. `tests/catalogue.test.mjs` checks it.
- `published-areas.json` has the areas of the menu that published tools already use. It is empty: none is published.

`clientes.listar` and `anuncios.muro` are only in the simulator: `devkit comprobar` refuses a tool that asks for them.
