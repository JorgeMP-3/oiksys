# OikSys Devkit

Con este kit, cualquier persona del equipo crea **sus propias herramientas para OikSys** con su agente de IA (Claude
Code, Codex…), las prueba en su ordenador con datos inventados y las propone para el portal. No hace falta saber
programar: el agente lee [`AGENTS.md`](AGENTS.md) y hace los pasos técnicos.

**¿Qué es OikSys?** Está contado en sencillo en [`OIKSYS.md`](OIKSYS.md). El kit sirve para cualquier empresa.

**La forma más rápida:** abre tu agente en esta carpeta y dile «Explícame qué es esto y ayúdame a crear una
herramienta para ver…». Él comprueba tu ordenador, te lo explica y la construye contigo.

> Quien mantiene OikSys revisa y publica las herramientas. Consulta el recorrido en [`publicar.md`](publicar.md).

## Qué es una herramienta

Una página que vive dentro de OikSys (en `/m/<nombre>/`) y **lee datos con tus permisos**, o con los de quien
la abra: si alguien no puede ver un cliente en OikSys, tampoco lo ve en tu herramienta. Los módulos completos pueden guardar sus propios datos. Una herramienta también puede proponer una acción del catálogo: el shell enseña una vista previa y la persona decide si la confirma.

Ejemplos: un informe comercial, una calculadora de ofertas, tu propia vista de las piezas de un cliente. Un módulo completo también puede guardar sus propios datos en local; publicarlo necesita la aprobación de quien administra OikSys y el servidor, que aún no existe.

## Lo que necesitas

- **Node 24 o posterior**, **pnpm** y **Git**. Ejecuta `./devkit entorno`: te dice qué instalar.
- En Windows, usa `node bin/devkit.mjs entorno` en lugar de `./devkit entorno`.
- Tu agente (Claude Code, Codex…). Él lee [`AGENTS.md`](AGENTS.md) y sabe qué hacer.

## Empezar

Pídeselo a tu agente con tus palabras, o hazlo tú:

```sh
./devkit entorno
./devkit crear informe-semanal --titulo "Informe semanal"
cd herramientas/informe-semanal
pnpm install --frozen-lockfile
pnpm dev                       # abre la dirección que imprime
```

Para crear un módulo completo con datos propios en local, usa `./devkit crear mi-modulo --completo` y sigue los mismos pasos dentro de `herramientas/mi-modulo`.

En Windows, usa `node bin/devkit.mjs crear informe-semanal --titulo "Informe semanal"`. Si no tienes pnpm 10 o posterior, sustituye `pnpm` por `npx -y pnpm@11.4.0`, sin instalar nada globalmente.
Para clonar un repositorio privado, instala GitHub CLI y ejecuta `gh auth login` antes de clonarlo.

Se abre tu herramienta dentro de un **OikSys de mentira** con **datos inventados**. En la barra de la izquierda puedes
cambiar de persona de prueba (Ana lo ve todo, Bruno un cliente, Carla nada) y simular que algo se cae.

El comando `./devkit simular <carpeta>` sirve un build directamente, sin la caja del shell: las lecturas de un build no funcionan ahí. Para ver y probar datos, usa `pnpm dev` como en los pasos anteriores.

## Comentar un anuncio

Declara `anuncios.comentar` versión `1` en las capacidades del manifiesto y sus permisos `anuncios:leer` y
`anuncios:editar`. Con el ID de cliente y el ID del anuncio, pide la acción así:

```ts
import { ejecutar } from "@oiksys/cliente";

const resultado = await ejecutar("anuncios.comentar", { client_id, ad_id }, { body: "Revisado" });
console.log(resultado.resumen);
```

El shell muestra el cliente, el anuncio y el texto; solo confirma la persona. El texto admite hasta 500 caracteres sin
saltos de línea. Si cancela o el anuncio cambia, maneja `cancelada_por_persona` o `vista_previa_desactualizada` y vuelve
a pedir la acción cuando corresponda. Prueba ambos casos con el simulador. La publicación en el catálogo y la activación
en el portal se hacen por separado; hasta que se active, esta acción solo se puede ensayar con datos sintéticos.

## Antes de enseñarla

```sh
../../devkit comprobar .
```

Mira que no lleve secretos ni nada de fuera, que solo lea lo que dice y que sus pruebas pasen. Si todo sale en verde,
ejecuta `../../devkit proponer .` para pedir su repositorio y después abre una PR. En Windows, usa `node ../../bin/devkit.mjs comprobar .` y `node ../../bin/devkit.mjs proponer .`. Quien mantiene OikSys la revisa y, cuando está aprobada y mergeada, la publica en
`/m/<nombre>/`. Una persona administradora concede `herramientas:<nombre>:usar` y los permisos de los datos a quienes
deban usarla. Los pasos están en [`publicar.md`](publicar.md).

## Qué hay aquí

| Carpeta | Qué es |
|---|---|
| [`OIKSYS.md`](OIKSYS.md) | Qué es OikSys y las palabras del negocio |
| [`plantillas/herramienta-ligera/`](plantillas/herramienta-ligera/) | Plantilla de una herramienta que solo lee |
| [`plantillas/modulo-completo/`](plantillas/modulo-completo/) | Plantilla con servidor y datos propios para probar en local |
| [`servidor/`](servidor/) | Biblioteca fija del servidor de los módulos completos |
| [`ejemplos/resumen-clientes/`](ejemplos/resumen-clientes/) | Una herramienta hecha y probada, para copiar ideas |
| [`ejemplos/panel-cliente/`](ejemplos/panel-cliente/) | Un panel con filtros, pestañas, gráfico y detalle |
| [`catalogo/`](catalogo/) | Lo que una herramienta puede leer de OikSys (`./devkit catalogo`) |
| [`simulador/`](simulador/) | El OikSys de mentira, con datos inventados |
| [`comprobar/`](comprobar/) | Lo que mira `./devkit comprobar` |
| `ui/` | El sistema de diseño de OikSys (no se toca desde una herramienta) |

### Capacidades que solo están en el simulador

Para probar capacidades que el simulador ya tiene pero que aún no están en el catálogo del equipo, ejecuta
`./devkit preparar <herramienta> --no-publicadas` y después `pnpm dev` en la herramienta. Sus metadatos generados
llevan `publicada: false`. Este modo deja una marca local que git ignora y solo sirve con datos inventados: mientras
está activo, `pnpm build` falla y `devkit comprobar` sigue rechazando las capacidades no publicadas. Para quitarlo,
`./devkit preparar <herramienta>`. Una herramienta no se puede publicar hasta que esas capacidades entren en el
catálogo del equipo.

La preparación normal quita el cliente y los tipos del simulador, así que no basta un `define` de Vite para
activarlos. Si las pruebas o los tipos de una herramienta usan capacidades no publicadas, envuelve cada orden de
prueba y de tipos: apunta si existe `.oiksys-dev-unpublished`, prepara con `--no-publicadas`, ejecuta la orden
conservando su código de salida y deja el modo como estaba en un `finally`, con `OIKSYS_DEVKIT` apuntando al kit. No uses este modo para builds de producción ni para saltarte `devkit comprobar`.

### Para quien mantiene el kit

- `installation.json` dice para qué OikSys trabaja el kit: su dirección y el repositorio donde se piden las
  herramientas (`null`: `devkit proponer` solo enseña el texto que hay que enviar). El que trae es de una empresa
  inventada; `OIKSYS_KIT_INSTALLATION` señala otro archivo sin tocar este.
- `ui/` es el sistema de diseño. Si cambian los colores del portal, `node devkit/scripts/tokens.mjs` renueva su copia.
  Las herramientas que ya existen ejecutan `devkit preparar <herramienta>` para renovar su `oiksys/` antes de que
  `devkit comprobar` las acepte.
- Todas las pruebas del kit: `pnpm test kit` en la raíz del repositorio, o `npm test` en esta carpeta. Necesitan Linux o macOS, Git y `pnpm`, y
  crean y comprueban enteros los ejemplos: la primera vez descargan sus paquetes.

## Licencia

El kit y sus plantillas están bajo Apache 2.0 ([`LICENSE`](LICENSE)). La carpeta `ui/`, la interfaz que comparten el
portal y las herramientas, está bajo AGPL 3.0 ([`ui/LICENSE`](ui/LICENSE)). Las plantillas la usan, así que una
herramienta que se distribuya, o se ofrezca por la red, con esa interfaz tiene que cumplir también la AGPL.
