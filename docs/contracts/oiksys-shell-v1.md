# Shell de OikSys App · `oiksys-shell.v1`

Cómo monta un módulo (Anuncios y los que vengan) la barra lateral y la sesión de OikSys App **en tiempo
de ejecución**, sin empaquetarlas. Así un cambio de la barra no recompila el módulo, y desplegar el
módulo no toca el shell (#140; decisión
`oiksys/decisiones/2026-10-29-modulos-independientes.md`).

## Lo que pone el módulo

El módulo sirve su página bajo su ruta (`/anuncios/…`), en el mismo origen que el shell:

```html
<head>
  <link rel="stylesheet" href="/styles.css">
  <link rel="stylesheet" href="/nexo-ui.css">
  <link rel="stylesheet" href="/_shell/v1/shell.css">
  <link rel="manifest" href="/manifest.webmanifest">
  <script src="/_shell/v1/pre.js"></script>
  <script src="/_shell/v1/marca.js"></script>
  <script type="module" src="/_shell/v1/shell.js"></script>
</head>
<body class="nx ox">
  <div class="ox-app" data-oiksys-shell>
    <div class="ox-main">
      <main>…lo del módulo…</main>
    </div>
  </div>
</body>
```

- `pre.js`, en `<head>` y antes de pintar: tema y barra plegada, guardados en este navegador.
  - `data-ok-frame="next"` on `<html>`: `pre.js` sets it when this browser carries the mark of the new frame
    (`localStorage["ok:frame"] === "next"`, `oiksys-frame.v1`, «The bridge»), and `shell.css` then keeps the place of
    the new rail instead of the v1 rail's. `shell.js` removes it before it paints the v1 rail, whatever the reason
    (frame off, bridge failed, guest); nothing else sets or removes it, and without the mark it is never there.
    With it, the served `pre.js` also sets `data-ok-look="next"`, and the served `shell.css` and `pre.js` give the
    page the new frame's palette, type, theme and mode from the first paint (a block the build appends to each,
    keyed on that second attribute; `oiksys-frame.v1`, «The bridge»), and take all of it back when
    `data-ok-frame` is removed. Without the mark both files behave exactly as their sources. The one exception is a
    team tool in its box, where the look comes from the frame's name and `data-ok-frame` is never set
    (`oiksys-caja.v1`, «El aspecto del marco»).
- `marca.js`, detrás de `pre.js` y antes de los scripts del módulo: el nombre visible (ver abajo).
- `shell.js` pide `/_shell/v1/nav.json`, mete la barra como primer hijo de `[data-oiksys-shell]` y carga
  `/chrome.js`, que la hace funcionar: la sesión (`/auth/session`), las secciones según el rol
  (`/roles.json`), salir, el tema, plegarla y el cajón del móvil. Con el cajón cerrado, la barra dice la sección
  activa, también la del módulo, sin que el módulo haga nada (#442).
- **Bridge to the new frame** (while `oiksys-frame.v1` lives beside this contract). When this browser carries the
  mark of the new frame (`localStorage["ok:frame"] = "next"`, set by the new frame for a person of the team),
  `shell.js` first asks whether the new frame is on (`HEAD /next/`). If it is, it loads the bridge
  (`/_frame/v1/bridge.js`) instead of painting this rail: the new rail goes where this one would, and
  `/chrome.js` is not loaded. If it is not (404), the mark is stale: `shell.js` removes it and paints this rail,
  so the following pages make no extra request. The bridge asks before it touches the page; if it fails or the
  person is a guest, this rail is painted as always. The module changes nothing and does not know. Detail:
  `docs/contracts/oiksys-frame-v1.md`, «The bridge».
- `.ox-main` ocupa siempre la segunda columna: la barra llega después sin desplazar el contenido.
- Si la barra no llega, el módulo sigue funcionando: `shell.js` marca `data-shell-error` en el anfitrión.
- CSP: todo sale del mismo origen. Nada de estilos ni scripts en línea.
- **Un módulo con capas de CSS propias** (Tailwind, en Anuncios) puede cargar las tres hojas con `@import … layer()`
  desde una hoja suya, en lugar de los tres `<link>`, para que sus pantallas manden dentro de su contenedor. Las tres van
  **en la misma capa y en el mismo orden**: entre ellas tienen que competir como en las demás páginas, o la barra cambia
  (un `shell.css` sin capa gana siempre a `nexo-ui.css`). Y el CSS del módulo no sale de su contenedor. Anuncios lo
  hizo así (#667) hasta pasar al marco `oiksys-frame.v1` (#1271); lo que sigue en uso es `modulos/anuncios/web-react/acotar.mjs`.

## Lo que da el shell

| Fichero | Qué es | Caché |
|---|---|---|
| `/_shell/v1/shell.css` | Rejilla «barra \| contenido» y la barra en claro, oscuro, plegada, tableta y móvil | `public, max-age=3600, must-revalidate` |
| `/_shell/v1/pre.js` | Tema y barra plegada antes de pintar | `public, no-cache` |
| `/_shell/v1/marca.js` | El nombre visible en las plantillas del módulo | `public, no-cache` |
| `/_shell/v1/shell.js` | El montaje | `public, no-cache` |
| `/_shell/v1/nav.json` | `{ "version": 1, "rail": "<aside…>" }`: la barra ya pintada, con el nombre visible del ajuste | `no-store` |
| `/_shell/no-disponible/<módulo>/` | La página «no disponible» del módulo. Tiene forma de página de módulo (`data-oiksys-shell`, `pre.js` y `shell.js`): la barra la pone `shell.js` | `no-store` |
| `/_shell/sin-acceso/<módulo>/` | La página de acceso denegado de un módulo conocido, con la cabecera pública. Enlaza además `/_frame/v1/denied.js`, que sin la marca del marco nuevo no pide ni cambia nada | `no-store` |

Los ficheros de `v1` pueden cambiar sin avisar a los módulos: un despliegue del shell llega a sus páginas
en una hora como mucho (los scripts se revalidan en cada carga desde oiksys-app#236, pero una copia guardada
antes con la cabecera anterior puede durar esa hora), y la barra (`nav.json`) y `marca.js` en la siguiente carga. Un cambio que rompa lo de arriba
(los atributos, la estructura o `version`) va a `/_shell/v2/`, y `v1` se mantiene mientras haya un módulo
que lo use.

## Nombre visible

El nombre del producto (OikSys o Nexo, oiksys#10) **nunca se escribe a mano** en un módulo: si se vuelve a
Nexo, el módulo seguiría diciendo OikSys. Se escribe una **plantilla** con `{marca}` («OikSys») o `{MARCA}`
(«OIKSYS»), y solo la plantilla recibe el nombre; los datos del módulo (nombres de personas, anuncios,
clientes) no se tocan aunque lleven llaves.

- **En el HTML**, el elemento declara su plantilla: `<title data-oiksys-marca="Anuncios · Empresa Ejemplo {MARCA}">Anuncios · Empresa Ejemplo</title>`,
  `<span data-oiksys-marca="{marca}"></span>`. `marca.js` pone en su texto la plantilla con el nombre, también
  si el elemento se añade después. Lo que lleve dentro sirve de texto si el script no llega.
- **En JavaScript**, el módulo pone el nombre en la plantilla *antes* de meter datos:
  `globalThis.oiksysMarcar?.("{marca}") ?? "{marca}"` (Equipo lo tiene en `web/marca.js` como `MARCA`).
  Si no hay `oiksysMarcar`, el marcador queda a la vista; la página no se rompe.
- **De dónde sale el nombre:** `marca.js` lleva el de la salida del build que lo sirve, y el BFF elige la
  salida con el ajuste de Plane (`GET plane-mcp:8000/marca`, la misma fuente que el resto del shell). Se sirve
  con `no-cache`, así que en cada carga es el de hoy, y no cambia durante la visita: un cambio de nombre se
  ve en la carga siguiente, como en las páginas del shell. Es síncrono: el JavaScript del módulo lo tiene al
  importarse.
- **Despliegue:** `marca.js` es una URL nueva, así que ningún navegador tiene una copia vieja. El shell que
  lo trae se despliega antes que el módulo que lo carga; si el orden falla, el módulo enseña los textos de
  respaldo y los marcadores, sin romperse.
- `test/marca-modulos.test.mjs` falla si un fichero de `modulos/*/web/` dice el nombre fuera de un comentario,
  deja en el HTML un marcador fuera de `data-oiksys-marca` o no carga `marca.js` antes de sus módulos.

Cambiar el nombre no recompila ni despliega ningún módulo.

## Sistema visual

`shell.css` trae también el sistema «Marca» (#150):
tokens y componentes que cualquier módulo puede usar sin copiarlos. Todo es aditivo: el módulo que no los use
no cambia, salvo que hereda el fondo, la tinta y las líneas nuevas a través de los tokens de siempre
(`--bg`, `--surface`, `--ink`, `--muted`, `--line`…), que ahora apuntan a los del sistema.

- **Tokens** en `body.ox`, en claro y en oscuro: color (`--ox-bg`, `--ox-surface`, `--ox-fg`/`-2`/`-3`,
  `--ox-line`, `--ox-accent`, `--ox-good`/`warn`/`bad`/`learn` con su `-soft`, `--ox-chart-*`), escala
  (`--ox-t-*`), radios (`--ox-r-*`), sombras (`--ox-sh-*`) y densidad (`--ox-h`, `--ox-row`, `--ox-row-dense`).
- **Componentes:** `.ox-ph` (cabecera con `.ox-eyebrow`, `.ox-h1`, `.ox-lede`), `.ox-btn` (`.is-primary`,
  `.is-secondary`, `.is-ghost`, `.is-sm`, `.is-icon`), `.ox-seg`, `.ox-chip`, `.ox-sel`, `.ox-filters`,
  `.ox-card`, `.ox-kpi`, `.ox-hero-n`, `.ox-delta`, `.ox-seal[data-v]`, `.ox-table` (`.is-dense`), `.ox-face`,
  `.ox-skel`, `.ox-empty`, `.ox-error` y `.ox-tabs` con `.ox-tab` (#420: enlaces con `aria-current` o botones con
  `aria-selected`; si no caben, se desplazan y `chrome.js` difumina el borde que tiene más).
- **Desplegables** (#420): todo `<select>` de una página con `body.ox` recibe la caja de `.ox-sel` con su flecha, en
  claro y en oscuro, sin cambiar el HTML. El alto y la letra van sin especificidad, así que manda el alto que fije el
  módulo; la caja, la flecha y el foco ganan a un selector de una clase. No se tocan los `<select>` múltiples o con
  `size`, los de `.ox-sel` ni los que ya van dentro de una caja con la etiqueta (`.ads-bar label`,
  `.shell-piece-filters label`, `.editor-fila`). Si otro módulo necesita su propio aspecto, gana con una regla de
  dos clases o pide añadirlo a esa lista.
- **Añadidos de W5** (#421), compatibles con v1: solo clases o
  combinaciones nuevas, y ninguna regla anterior cambia de sentido.
  - `.ox-h2`: titular de un bloque dentro de la página (`--ox-t-title`, 18 px desde #494), siempre por debajo del
    `.ox-h1`.
  - `.ox-sel` con un `<input>` dentro (fechas): la misma caja que con un `<select>`, sin flecha.
  - `.ox-table caption`: el título de la tabla, encima y a la izquierda.
  - `.ox-empty.has-ilus`: el vacío de una sección con su ilustración, centrado.
  - `.ox-dialog`, con `.ox-dialog-h` (cabecera fija) y `.ox-dialog-b` (cuerpo): una hoja sobre un velo para lo que
    no es una página. Va en un `<dialog>` abierto con `showModal()`. El shell la usa para «Mi perfil».
- **Nivel visual de #494** (#494), compatible con v1: ninguna
  variable ni clase se quita ni se renombra. Los módulos que usan las variables reciben los valores nuevos solos.
  - **Valores nuevos con el mismo nombre:** el oscuro es oscuro de verdad (fondo `#0c0c0d`, superficies `#151517`,
    `#1c1c1f`, `#26262a`) y el claro, un gris frío (`#f5f7fa`); los textos `--ox-fg`/`-2`/`-3` pasan AA sobre
    todas las superficies en los dos temas (`packages/ui/pruebas/sistema.spec.ts` lo comprueba). La escala, más
    compacta: radios `--ox-r-s` 6, `-m` 8, `-l` 12 y `-xl` 16 px; controles `--ox-h` 32 y `--ox-h-sm` 28 px;
    `--ox-t-h1` y `--ox-t-kpi` 28, `--ox-t-hero` 40, `--ox-t-lead` 18 y `--ox-t-card` 15 px. Un módulo que fije
    sus propios tamaños los conserva. La cifra destacada (`.ox-hero-n`) lleva una raya amarilla de 3 px en claro y
    ninguna en oscuro, donde la cifra ya es amarilla (`--ox-hero-bar: transparent`).
  - **Variables nuevas:** `--ox-raised` (menús y diálogos), `--ox-accent-soft` (resalte), `--ox-chart-axis`,
    `--ox-chart-cursor` y `--ox-chart-1`…`-5` (series de un gráfico, en ese orden; validadas para daltonismo),
    `--ox-side-raised` y `--ox-side-line-strong` (la barra); la escala con nombre `--ox-t-display`, `-title`,
    `-subtitle`, `-body`, `-small` y `-caps`, con pesos `--ox-w-*`, interlineados `--ox-lh-*` e interletrado
    `--ox-ls-*`; espacios `--ox-sp-1`…`-12` (4 a 48 px), `--ox-pad-card`, `--ox-gap`, `--ox-gap-section` y
    `--ox-page-x`; `--ox-r-xs` (4 px) y `--ox-r-pill`; `--ox-h-lg` (40 px) y `--ox-row-head` (36 px).
  - **Clases nuevas:** `.ox-caps` (versalitas de una sección), `.ox-mark` (lo mejor de una tabla, en amarillo
    suave) y `.ox-stats` (fila de KPIs separados por líneas finas). Las mismas piezas, en React, están en
    `packages/ui` (`Stat`, `Table`, `FilterBar`, `EmptyState`, `chartTheme`…).
  - **Corte 2 (barra e Inicio):** la barra lateral mantiene su marcado y sus ganchos; cambia solo su aspecto. Los
    enlaces miden 32 px (`--ox-h`) con iconos de 18, los grupos van en versalitas y «Mi perfil» y «Salir» son dos
    filas con su icono en lugar de texto subrayado. Dos clases más: `.ox-kpi-d` (bajo una cifra, el cambio y su
    referencia en una línea) y el trazo de la flecha dentro de `.ox-delta` (`.ox-delta svg`), para que la dirección
    no dependa solo del color.
- **Estados de carga, vacío y error** (#614), compatibles
  con v1: solo clases nuevas y una variante de `.ox-skel`, `.ox-empty` y `.ox-error`; las reglas de antes no cambian.
  - `.ox-load` con `data-state` (`loading`, `ready`, `empty` o `error`): una celda en la que el molde
    (`.ox-load-skel`, `aria-hidden`) y el contenido se apilan, así que el bloque mide lo que mida el mayor de los dos
    y no salta al llegar los datos. Mientras carga, el contenido está pero no se ve (su «Cargando…» se sigue leyendo);
    después, el molde deja de verse pero conserva su sitio. Si llega menos, sobra aire abajo; si llega más, crece
    solo hacia abajo. El molde lleva **las mismas clases** que las filas de verdad, para que mida lo mismo.
  - `.ox-skel.is-text`: una línea de esqueleto dentro del elemento que tendrá el texto (mide su interlineado), con
    `.is-30`, `.is-45`, `.is-60`, `.is-75` o `.is-90` de ancho y `.is-round` para una píldora. `.is-m2` es el segundo
    renglón de un texto que solo se parte en el móvil: se ve a 720 px o menos.
  - `.ox-empty.is-plain` y `.ox-error.is-plain`: vacío y error dentro de una tarjeta, sin caja propia y centrados en
    el sitio reservado (a 720 px o menos, arriba, porque lo reservado puede pasar de una pantalla): título en `<b>`,
    la frase en `<span>` y, si la hay, la salida en un `.ox-btn`. El error lleva un punto rojo delante del título, en
    su línea (si el título se parte, sigue pegado a él), y siempre «Reintentar».
  - `.ox-error.is-line`: el error que no quita lo que ya se ve (un refresco o una página más que fallan), en una
    línea con un punto rojo y «Reintentar» con aspecto de enlace.
  - El pulso del esqueleto es el de `.ox-skel` y se para con el movimiento reducido; nada más se anima.
  - **Al probar un módulo:** como el molde repite las clases de las filas, un test que cuente filas por su clase
    las busca dentro de su contenedor (`[data-…] .fila`), no en toda la página.
  - **Con un `shell.css` anterior a #614** (la caché dura una hora), `.ox-load` no es una rejilla y el molde
    quedaría encima del contenido: el módulo lo quita al llegar los datos si `getComputedStyle(celda).display` no es
    `grid`. Así lo hacen Administración y Tableros.
- **Dinero:** el shell lo formatea con un solo formateador (`/dinero.js`, no es parte de este contrato): siempre con
  su moneda (euros si el dato no la trae), dos decimales por debajo de 1.000 y ninguno desde 1.000. Un módulo que
  enseñe dinero debería seguir la misma regla.
- **Catálogo:** `docs/diseno/sistema-marca.html`.
- **El amarillo** solo va en la acción principal (`.ox-btn.is-primary`), lo activo de la barra, la cifra
  destacada (`.ox-hero-n`, una por pantalla), el resalte de lo mejor de una lista (`.ox-mark`, en suave) y la
  serie principal de un gráfico. Lo elegido en filtros, segmentados y pestañas va en tinta.

## Cómo aparece el módulo en la barra

### Persistent phone controls (additive)

At 720 px or less the shared rail exposes the menu button and a direct **Mi perfil** link without opening the drawer. The link goes to `/#perfil`; the Home shell opens its profile editor directly. The existing rail hooks and desktop layout remain available. If loading the versioned rail fails, `shell.js` inserts a plain link to Home in the shell host. Modules do not need a new build.

### Si la barra no llega a cargarse (additive, oiksys-app#850)

`shell.js` leaves a plain link to Home when it loads and cannot put the bar. When the script itself does not load
(the shell is down, the file is missing), nothing of the shell runs, so the way back is the module's:

- The module's markup has the link, hidden, as the first thing of its content:
  `<p data-oiksys-home hidden><a href="/">Volver a Inicio</a></p>` inside `.ox-main`. Hidden in the markup, it never
  shows while the bar loads.
- The module serves its own `home-link.js` (the same file in every module, with no import) and links it right after
  the bar's script. It asks the browser for the module at the address of the `/_shell/v1/shell.js` tag: a module is
  loaded once, so nothing is requested or run twice; if that load fails, the link is shown. A page with no such tag
  shows it at once.
- Its style is the module's too (`[data-oiksys-home]` in the module's stylesheet): the content's column and a 2.75rem
  touch target. The paragraph gets no `display`, so `hidden` holds.
- Nothing changes in the shell and the hook means nothing to it: a module without the link is as before. Anuncios
  (classic wall) and Administración have it; each ships in its module's own release.
- Test: `tests/modulos-home-link.test.mjs`.

Cada módulo es una sección de `content/roles.json` con `"status": "module"`, su `href` y su `health`:

```json
{"id":"ads","label":"Anuncios","group":"general","status":"module","icon":"ads",
 "href":"/anuncios/","health":"/api/anuncios/salud"}
```

- **Quién lo ve:** la columna del módulo en la matriz de roles, igual que una sección.
- **Cuál está abierto:** el enlace cuya ruta empieza la de la página, o `data-oiksys-module="<id>"` en
  `<body>`.
- **Si está caído:** la barra pide `health`. Con 5xx, tiempo agotado o sin red, el enlace dice «No
  disponible». Un 401 o un 403 no cuenta como caído.

## «No disponible»

Cuando el módulo no responde, el proxy de OikSys App sirve `/_shell/no-disponible/<id>/` en lugar de la
página: la barra de siempre, «Anuncios no está disponible ahora», «Reintentar» (vuelve a pedir el módulo)
e «Ir a Inicio». El resto de la app sigue. En Caddy, dentro de la ruta del módulo:

```caddy
handle_errors 502 503 504 {
  rewrite * /_shell/no-disponible/ads/
  reverse_proxy <bff>
}
```

Montar ese proxy es P1 (cx4); este contrato solo fija la página y su ruta.

La página no lleva la barra en su HTML: es un documento con forma de página de módulo (`<div class="ox-app"
data-oiksys-shell>`, `/_shell/v1/pre.js` y `/_shell/v1/shell.js`), así que la barra la pinta `shell.js` desde
`nav.json`, como en cualquier módulo, y quien usa el marco nuevo recibe su barra por el puente
(`oiksys-frame-v1.md`, «The stand-in pages»). El aviso v1 (`.ox-down`) no cambia.

## «Sin acceso»

Si una persona autenticada no tiene permiso para un módulo, una navegación GET o HEAD fuera de `/api/`
con `Sec-Fetch-Mode: navigate` o `Accept: text/html` recibe un 302 a `/_shell/sin-acceso/<id>/`.
El ID es el del módulo conocido que comprobó el BFF; la página explica que es solo del equipo y lleva a Inicio.
Usa la cabecera pública sin barra ni enlaces del equipo, también para las personas invitadas.
El documento enlaza `/_frame/v1/denied.js`: sin la marca del marco nuevo en el navegador no pide nada ni toca la
página; con ella, y solo para una persona del equipo, pone la barra del marco (`oiksys-frame-v1.md`, «The stand-in
pages»).
Las API y las demás peticiones conservan el 403 JSON. Sin sesión se mantiene la entrada con `?next=`.
