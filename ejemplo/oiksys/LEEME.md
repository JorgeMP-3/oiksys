# `oiksys/` · lo pone el devkit

Esta carpeta la escribe `./devkit preparar` y **no se edita a mano**: `./devkit comprobar` falla si no coincide con la
del devkit. Para actualizarla, `./devkit preparar <carpeta>` otra vez.

| Qué | Para qué |
|---|---|
| `ui/` | `@oiksys/ui`, el sistema de diseño de OikSys (copia fija; su origen, en `ui/ORIGEN.md`) |
| `cliente/` | `@oiksys/cliente`: `leer()`, `useCapacidad()` y los tipos de cada capacidad del catálogo |
| `vite.mjs` | La base `/m/<nombre>/`, los alias y el simulador en `pnpm dev` |
| `pruebas.mjs` | Arranca el simulador en las pruebas: `conSimulador()` |

**Licencias.** `ui/` es AGPL-3.0 (`ui/LICENSE`). El resto de esta carpeta es Apache-2.0 (`LICENSE`). El build de la
herramienta incluye `ui/`: tenlo en cuenta antes de repartirla fuera de tu empresa.
