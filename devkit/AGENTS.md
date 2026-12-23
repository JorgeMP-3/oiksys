# OikSys Devkit · para agentes

Lees esto porque una persona te ha pedido una herramienta para OikSys, o porque acaba de descargar este
kit y quiere saber qué es. Tu trabajo es construirla con este kit **sin preguntarle cómo funciona OikSys**: todo lo
que necesitas está aquí. A la persona pregúntale solo qué quiere ver y para qué.

Lee [OIKSYS.md](OIKSYS.md) antes de empezar: qué es OikSys, las palabras del negocio y qué se puede
construir hoy.

## La primera conversación

Lo más probable es que la persona no programe. Háblale en español llano, sin jerga técnica, y haz tú los pasos
técnicos: no le pidas que edite ficheros ni que entienda el código.

1. **Comprueba su ordenador.** Ejecuta `./devkit entorno` (en Windows, `node bin/devkit.mjs entorno`). Si falta algo,
   explícale qué es y dale el comando exacto que imprime; no instales nada sin que diga que sí.
2. **Explícale OikSys** en cinco o seis frases, con lo de [OIKSYS.md](OIKSYS.md): qué es OikSys,
   qué es una herramienta y que leerá datos y propondrá acciones con los permisos de quien la abra.
3. **Pregúntale qué quiere ver y para qué:** quién la va a usar, qué decisión le ayuda a tomar y con qué frecuencia la
   mirará. Para datos propios usa un módulo completo. Para escribir en OikSys, comprueba las acciones del catálogo y si están activadas.
4. **Constrúyela** (abajo, «Empezar») y **enséñasela en el simulador** con `pnpm dev`: dale la dirección, pídele que
   cambie de persona de prueba (Ana, Bruno, Carla) y que te diga qué cambiaría.
5. **Comprueba** con `devkit comprobar` y, cuando le guste, **ayúdale a proponerla** ([`publicar.md`](publicar.md)).

En cada paso dile en una frase qué has hecho y qué viene después. Guarda las notas sobre la herramienta dentro del proyecto (por ejemplo, en su README o en un archivo de notas), nunca en la memoria del usuario.

## Qué construyes

Una **herramienta ligera**: una página de React que vivirá dentro de OikSys en `/m/<nombre>/` y lee datos
**con la identidad de quien la abre**. No tiene servidor propio ni guarda datos; puede proponer acciones que confirma la persona.

Una herramienta puede proponer una acción disponible en el catálogo y la persona debe confirmarla en el shell. La acción `anuncios.comentar` se habilita en el portal por separado; comprueba si ya está activa. Si hace falta guardar información propia, consulta las opciones del módulo completo.

Si necesita guardar información propia, crea un **módulo completo** con `./devkit crear <nombre> --completo` (en Windows,
`node bin/devkit.mjs crear <nombre> --completo`). Para datos compartidos usa `--alcance herramienta`; para datos de un
cliente, `--alcance cliente`. **Si cada fila es de un cliente, usa alcance `cliente` con `clientes_de`**; comprueba ese cliente al leer y escribir. Por defecto es `persona`: cada persona ve solo sus filas. En `cliente`, `clientes_de` del
manifiesto determina qué permisos se comprueban. El servidor vuelve a comprobar el alcance en cada petición. Las filas compartidas (`herramienta`) guardan solo lo que se escribe o decide en la herramienta, nunca resultados de `leer()` ni datos derivados. Lo derivado de `leer()` solo va en `cliente` si los permisos de esa capacidad son exactamente `["<clientes_de>:leer"]`; cualquier otra lectura no se guarda o se guarda solo en `persona`. Comprueba con dos personas que guardar un dato no amplía quién puede verlo. La base pertenece al UUID de publicación, no al nombre: reutilizar un nombre no recupera los datos anteriores.

La interfaz llama a su propia API con `llamar("/notas", { metodo: "POST", cuerpo: { texto: "…" } })` o `usePropia()`;
para leer OikSys sigue usando `leer()`. Las migraciones en `migraciones/` se numeran desde `0001`, sin huecos y solo
con cambios aditivos; el servidor elimina cada día los datos más antiguos que `retencion_dias`. `oiksys/servidor` es fijo:
no lo edites. El servidor solo puede acceder a su base y, para alcance cliente, a `/me` mediante la biblioteca; no puede
llamar a otros servicios ni abrir conexiones. `devkit comprobar` revisa estas reglas y las pruebas de aislamiento y
retención. Publicar un módulo completo requiere el visto bueno de quien administra OikSys y su servidor, que aún no existe.

## Empezar

```sh
./devkit entorno
./devkit crear <nombre> --titulo "<Título visible>"   # nombre: minúsculas y guiones
cd herramientas/<nombre>
pnpm install --frozen-lockfile
pnpm dev            # la herramienta contra el simulador; /_sim/ cambia de persona o simula caídas
```

Para probar con datos reales, la persona crea un token en su cuenta del portal, vuelve a identificarse y lo guarda en
`~/.config/oiksys/token` con permisos `0600` o lo pone en `OIKSYS_TOKEN`. Después usa `OIKSYS_REAL=1 pnpm dev`.
Los datos llegan a su ordenador: no se copian al código ni a las pruebas. La barra indica que son reales y muestra el
prefijo del token. Para volver a los datos inventados, ejecuta `pnpm dev` sin esa variable.

En Windows, usa `node bin/devkit.mjs entorno` y `node bin/devkit.mjs crear <nombre> --titulo "<Título visible>"`.

Rellena en `oiksys-modulo.json` la `descripcion` y el `dueno` (la persona que te lo pide) con ella.

## Cómo se lee de OikSys

```ts
import { leer, useCapacidad, ErrorOikSys } from "@oiksys/cliente";

const clientes = useCapacidad("bff.clientes", {});                     // en un componente
const lista = await leer("bff.clientes", {});   // fuera de React
```

- `./devkit catalogo` lista las capacidades: qué devuelve cada una y qué permiso pide. Los tipos de cada respuesta están
  en `oiksys/cliente/capacidades.ts`: úsalos, no los adivines.
- Cada capacidad que lees va en `capacidades` del manifiesto, y sus permisos en `permisos` (exactamente la unión).
- Las acciones también se declaran y se piden con `ejecutar(capacidad, params, cuerpo)`: el shell enseña una vista previa y la persona confirma. `anuncios.comentar` permite ensayar comentarios de anuncios y necesita activación en el portal; `simulador.marcar` solo existe para practicar con datos inventados. Prueba siempre Cancelar y `vista_previa_desactualizada`.
- **`null` es «no se sabe», nunca cero.** No lo conviertas en 0 ni lo sumes. Enséñalo como «—».
- **No sumes monedas distintas.** Las cifras vienen en grupos por moneda.
- **Las fuentes del CRM pueden repetir leads:** se enseñan por separado y no se suman.
- **404 es «quien mira no lo ve»** (o no existe, a propósito no se distingue); 401 y 403, que no tiene acceso; 503,
  que algo no responde. `ErrorOikSys` trae `sinAcceso` y `noDisponible` para pintar cada caso.

## Interfaz

- Componentes de **`@oiksys/ui`** (`Button`, `Table`, `Stat`, `EmptyState`, `Segmented`, `Badge`…) y clases de Tailwind
  con los tokens de OikSys (`bg-surface`, `text-fg-2`, `text-display`, `gap-section`, `px-page`…). Mira
  `oiksys/ui/src/components/` y el ejemplo `ejemplos/resumen-clientes/`. No añadas otra librería de componentes.
- Se ve igual en claro y en oscuro sin hacer nada: no escribas colores a mano.
- Toda pantalla tiene sus estados: cargando, vacío («No ves ningún cliente»), sin acceso, no disponible y listo.

## Reglas (las comprueba `./devkit comprobar`)

1. Para datos de OikSys, usa `leer("<id>")`, `useCapacidad("<id>")` o `rutaDe("<id>")` para lecturas y `ejecutar("<id>", params, cuerpo)` para acciones, con el id escrito tal cual; para la API propia de un módulo completo, `llamar()` o `usePropia()` (en OikSys, `leer()` pide cada lectura al shell desde un marco aislado sin red: `oiksys-caja.v1`). Nada de `fetch`,
   `XMLHttpRequest`, `WebSocket`, `EventSource`, `postMessage` ni rutas `/api/…` escritas a mano.
2. Solo las capacidades del manifiesto, y el manifiesto con exactamente sus permisos.
3. Nada de otro servidor: ni scripts, ni hojas de estilo, ni fuentes, ni imágenes de un CDN. Todo sale del build.
4. Nada en línea en el HTML: ni `<script>` sin `src`, ni `<style>`, ni `style=""`. OikSys no lo deja (CSP).
5. Dependencias: pregunta a la persona antes de añadir una, y añádela con versión exacta (`pnpm add -E paquete@x.y.z`).
   Respeta `pnpm-workspace.yaml`: una versión con menos de 14 días no se instala y ningún paquete ejecuta scripts.
   React y las librerías de `@oiksys/ui` van en la versión que fija `oiksys/ui/package.json`.
   Solo paquetes del registro público (`registry.npmjs.org`): nada de `git`, `file:`, `link:`, `workspace:` ni URLs de
   tarball. Y **sin `.pnpmfile`** (ni `pnpmfile` en `.npmrc` o `pnpm-workspace.yaml`, ni `configDependencies`): una
   herramienta no lo necesita, y OikSys no publica una que lo traiga (el build se instala sin red).
6. **`oiksys/` no se toca.** La pone `./devkit preparar`. Si algo de ahí no te sirve, dilo (abajo).
7. Ningún secreto en el repositorio: ni tokens, ni contraseñas, ni ficheros `.env`.
8. Pruebas en verde, incluidas estas dos: **sin permiso no se ve nada** (persona `carla`) y **si OikSys no responde,
   se dice** (fallo `identidad`). Copia la forma de `src/App.spec.tsx`.

## Probar

| Qué | Cómo |
|---|---|
| Pruebas | `pnpm test`: en Node, contra el simulador (`conSimulador()` de `oiksys/pruebas.mjs`), sin navegador |
| Tipos | `pnpm typecheck` |
| A mano | `pnpm dev` y, en el navegador, `/_sim/` para cambiar de persona o simular caídas |
| Build local | `pnpm build` y `../../devkit simular .`: sirve el build en `/m/<nombre>/`. Como no hay caja, las lecturas del build fallan cerradas; usa `pnpm dev` para probar datos |
| Todo | `../../devkit comprobar .` antes de dar nada por terminado |

En Windows, desde la herramienta usa `node ../../bin/devkit.mjs simular .` y `node ../../bin/devkit.mjs comprobar .`.

En Windows, para crear uno completo: `node bin/devkit.mjs crear <nombre> --completo --alcance cliente`.

Personas de prueba: `ana` (ve los cuatro clientes y Plane), `bruno` (un cliente, sin Plane), `carla` (ninguno) e
`invitado` (empresa cliente: OikSys le da 403). Fallos: `identidad` (503 en todo) `crm` (503 en `crm.resultados`) y `servidor` (503 en la API propia).

## El MCP de OikSys

Si la persona tiene el MCP de OikSys conectado, úsalo para **entender** los datos reales (qué campos hay, qué valores
son normales), siempre con sus permisos. **Nunca copies datos reales** al código, a las pruebas, a los ejemplos ni a
las capturas: aquí solo hay datos inventados. La herramienta no usa el MCP.

## Qué NO intentes

- Llamar desde la herramienta a algo que no está en el catálogo: otras rutas de OikSys, el MCP u otros servidores.
- Leer cookies o tokens de la sesión, o pedirle credenciales a la persona.
- Escribir en OikSys, Meta, correo o Plane por una vía distinta de una acción publicada y confirmada en el shell.
- Guardar datos de clientes en el navegador. `localStorage` solo para preferencias (el periodo elegido, una columna).
- Editar `oiksys/`, desactivar una comprobación o cambiar una prueba para que pase.
- Publicar o desplegar: lo hace quien mantiene OikSys después de la revisión ([`publicar.md`](publicar.md)).
- Investigar infraestructura interna: no hace falta para construir una herramienta. Para explicar el conjunto, usa [OIKSYS.md](OIKSYS.md).

## Si falta algo

Una capacidad que no existe, un componente que no está en `@oiksys/ui`, algo de `oiksys/` que no sirve, o una
necesidad de escribir fuera del módulo: **no lo inventes ni lo rodees**. Dile a la persona que se lo pida a quien
mantiene OikSys, con qué necesita y para qué (redáctaselo tú). Mientras, haz lo que se pueda con lo que hay.

## Dónde está cada cosa

| Qué | Dónde |
|---|---|
| Plantilla de cada herramienta nueva | `plantillas/herramienta-ligera/` |
| Ejemplo completo (cuatro estados, varias capacidades, pruebas) | `ejemplos/resumen-clientes/` |
| Ejemplo con filtros, pestañas, gráfico y detalle | `ejemplos/panel-cliente/` |
| Catálogo de capacidades (OpenAPI) | `catalogo/capacidades.openapi.json` |
| Simulador y personas de prueba | `simulador/`, `simulador/personas.json` |
| Las comprobaciones | `comprobar/comprobar.mjs` |
| Cómo se propone y se publica | [`publicar.md`](publicar.md) |

## Áreas y bloques

`area: {id, titulo}` agrupa la herramienta en el menú; sin área queda en Herramientas. `bloques` puede ofrecer hasta
cuatro documentos HTML independientes para `inicio` o `cliente`. Cada bloque necesita un test llamado exactamente
`[bloque:<id>] sin permiso`. Un bloque de cliente usa el cliente que recibe por `contexto()`, y se adapta al `alto`
recibido, que puede diferir del manifiesto. Comprueba también que otro cliente da `cliente_no_permitido`.
