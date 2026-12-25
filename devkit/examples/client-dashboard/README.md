# Panel de cliente

Una herramienta de ejemplo con datos inventados: elige un cliente y un periodo para ver anuncios, resultados del CRM por fuente y piezas de Plane. Cada pestaña conserva sus propios estados y permisos. El gráfico compara los leads del periodo actual y el anterior dentro de cada grupo de moneda.

Desde `devkit/`, prepara la copia con `./devkit preparar examples/client-dashboard`; después, en esta carpeta, ejecuta `pnpm install --frozen-lockfile` y `pnpm dev`. En `/_sim/` cambia de persona o simula una caída. Antes de proponer una herramienta, ejecuta `../../devkit comprobar .`.

## Recetas

- Selector de cliente: [`src/App.tsx`, línea 10](src/App.tsx#L10), con `bff.clientes` y `FilterSelect`.
- Periodo: [`src/App.tsx`, línea 13](src/App.tsx#L13), con `Segmented` y solo esa preferencia en `localStorage`.
- Pestañas y errores independientes: [`src/App.tsx`, línea 42](src/App.tsx#L42); los estados se presentan en la línea 36.
- Gráfico: [`src/App.tsx`, línea 51](src/App.tsx#L51), con Recharts y el tema de `@oiksys/ui`.
- Diálogo de detalle: [`src/App.tsx`, línea 69](src/App.tsx#L69), con una lectura de `plane.encargo` al abrirlo.
