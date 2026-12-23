# Caja de herramientas · `oiksys-caja.v1`

Cómo corre una herramienta del equipo (B1) dentro de OikSys App y cómo lee datos. Corte 3 del
plan de módulos del equipo ;
ficha: `apps/herramientas.md`. Detrás de
`OIKSYS_BFF_HERRAMIENTAS=1` (apagado por defecto).

Cada herramienta es una pieza independiente: **se registra** con su manifiesto (`oiksys-modulo.v1`), **se sirve** en su
ruta, **se autentica** con la sesión de quien mira y **se autoriza** con su nivel de publicación y el permiso del panel.
El shell no tiene lógica de ninguna herramienta.

## Dónde vive y quién la sirve

```text
<OIKSYS_BFF_HERRAMIENTAS_RAIZ>/<nombre>/<versión>/   el bundle revisado (dist/) y su oiksys-modulo.json
<OIKSYS_BFF_HERRAMIENTAS_RAIZ>/<nombre>/actual       enlace a la versión activa
```

- El BFF lo lee de un montaje de **solo lectura** (`deploy/bff/compose.herramientas.yaml`). Publicar es copiar la versión
  y mover `actual` (un enlace nuevo y `rename` encima); **volver atrás es apuntar `actual` a la anterior**. Ninguna de
  las dos cosas redespliega el BFF: los ficheros cambian en el acto y el menú en 30 s como mucho.
- **Sin enlaces, salvo `actual`.** `<nombre>/` y `<versión>/` son carpetas de verdad; `actual` es un enlace cuyo destino
  es solo el nombre de una versión hermana (ni rutas absolutas ni `..`); el manifiesto y cada fichero servido son
  ficheros de verdad, en exactamente la ruta pedida. Lo demás no está publicado. El menú y lo que se sirve salen de la
  misma comprobación.
- **Sin raíz de sombra declarativa.** Ningún `.html` del bundle dice `shadowroot` en ninguna forma (el
  `<template shadowrootmode>` de hoy o el `shadowroot` de antes, con cualquier mayúscula o separador), y todos son UTF-8
  limpio, sin NUL. Su contenido no lo ve la guarda (abajo). Lo comprueban `validar-bundle.mjs` al empaquetar y el BFF al
  servir: un documento así da 404.
- Una versión solo cuenta si su `oiksys-modulo.json` es válido, es una B1 (`herramienta-ligera`, sin datos propios), o una B2 con su bandera encendida (véase abajo), su
  `nombre` es el de la carpeta y su `version` el de la carpeta de la versión. Nivel `personal`: nunca se sirve.
- El registro lo da `RegistroHerramientas.publicadas()` (`src/herramientas.mjs`); el panel de permisos usa la misma
  fuente.

## Rutas

| Ruta | Qué | Quién |
|---|---|---|
| `GET /api/herramientas/v1` | `{"schema_version": "oiksys-herramientas.menu.v1", "herramientas": [{nombre, titulo, descripcion, ruta}]}`: las que esta persona puede usar | Sesión |
| `GET /api/herramientas/v1/<nombre>` | `{"schema_version": "oiksys-herramientas.acceso.v1", id, nombre, version}` si esta persona puede usarla ahora; si no, 404. Sin caché | Sesión |
| `GET /m/<nombre>/` | La página del shell: la barra de siempre y el marco | Sesión y permiso; sin sesión, a la entrada; sin permiso o no publicada, 404 |
| `GET /m/<nombre>/<…>.html` | El documento de la herramienta, solo para cargarlo en el marco: `Sec-Fetch-Dest: iframe` y `Sec-Fetch-Site: same-origin`. Abierto suelto en una pestaña, 404 | Sesión y permiso; si no, 404 |
| `GET /m/<nombre>/<fichero>` | Código, estilos e imágenes del bundle, inertes si se abren sueltos (abajo) | Públicos, como el código del shell (el marco no lleva cookie) |

«Puede usarla»: no es invitada, el nivel lo permite (`general`, o `grupo` con su rol en `publicacion.roles`) **y**
`PermisosStore.puedeUsarHerramienta(personaId, toolId)` (the verified tool UUID in the panel) dice que sí.
Sin esa función, nadie. Si el permiso no se puede leer: 503, nunca un sí ni un no supuestos.

## La caja

- La página del shell enmarca el documento en un `iframe` con `sandbox="allow-scripts"`: **origen opaco**, sin cookies,
  sin almacenamiento, sin acceso a la página del shell, sin ventanas, formularios, diálogos ni navegación de la página
  de arriba.
- La CSP de la página del shell es la de siempre con un único cambio: `frame-src <origen>/m/<nombre>/`. El marco no
  puede cargar ni **navegar** a otro sitio, así que tampoco puede sacar datos en una URL.
- El documento de la herramienta lleva esta CSP:

  ```text
  default-src 'none'; script-src <origen>/herramientas/guarda.js <origen>/m/<nombre>/ <origen>/_shell/v1/;
  style-src <origen>/m/<nombre>/ <origen>/_shell/v1/ <origen>/styles.css <origen>/nexo-ui.css;
  img-src <origen>/m/<nombre>/ data:; font-src <origen>/m/<nombre>/ <origen>/brand/ <origen>/_frame/v1/fonts/ data:; media-src <origen>/m/<nombre>/;
  connect-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none';
  form-action 'none'; base-uri 'none'; frame-ancestors <origen>; sandbox allow-scripts
  ```

  Sin `unsafe-eval` ni `unsafe-inline` y sin CDN. Los ficheros del bundle llevan `Access-Control-Allow-Origin: *`
  (el marco es de origen opaco y Vite los pide con CORS).
- Todo lo demás de `/m/<nombre>/*` (código, estilos, imágenes, también un SVG) lleva `default-src 'none'; sandbox`: abierto
  suelto como documento no corre script, no navega y no carga nada. Y todo, `X-Content-Type-Options: nosniff`.
- **La guarda.** El BFF pone `<script src="/herramientas/guarda.js">` como primer elemento del documento, antes que nada
  de la herramienta. Chromium no aplica `webrtc 'block'`, así que la guarda quita `RTCPeerConnection` y el resto de
  WebRTC (sin poder volver a ponerlos), quita del documento y de cada `shadowRoot` cualquier `iframe`, `frame`,
  `object` o `embed` en cuanto aparece (un marco hijo es un documento nuevo con WebRTC entero), y desactiva
  `document.write`/`open`, `setHTMLUnsafe` y `parseHTMLUnsafe`. Las raíces de sombra que crea el script
  (`attachShadow`) las vigila; las declarativas del HTML estático no las vería, y por eso ese HTML no se sirve.

## El aspecto del marco

The look of the new frame (`oiksys-frame.v1`, «The bridge») reaches a tool without opening the box:

- **The name.** When the page of the shell carries the mark of the new frame (`<html data-ok-frame="next">`, with
  `data-ok-theme` and `data-ok-mode`), `caja.js` gives the frame the name
  `ok:frame=next;theme=<id>;mode=light|dark`. A frame takes its name when it is made (changed afterwards, it does not
  reach the document), so the frame of the markup, which has loaded nothing yet, gives its place to a copy of itself
  born with the name and its address: the same attributes, the same `sandbox`, one load. Nothing else goes in the
  name: no person, no session, no address. Without the mark the frame is the one of the markup, with no name.
- **Who reads it.** The served `/_shell/v1/pre.js`, which a tool's document already links: only in a framed document
  whose storage is closed, and only if the name is exactly that form with a known theme. It then paints with the
  frame's palette, type, theme and mode (`data-ok-look="next"`). Any other name, or a tool that does not link
  `pre.js`: as before. A tool may write its own `window.name` afterwards; it is read once.
- **Fonts.** `font-src` admits `<origen>/_frame/v1/fonts/`, and the BFF sends the `.woff2` files of that folder with
  `Access-Control-Allow-Origin: *` (as it does with `/brand/`). Nothing else of `/_frame/` is loadable from a tool or
  opened to another origin.
- **Limit.** A change of theme or mode made while the tool is open is seen when the page is loaded again.

## El protocolo

1. Cuando el documento de la herramienta termina de cargar, el shell le manda **un** `MessagePort`:
   `postMessage({v: 1, tipo: "oiksys-caja.v1/puerto", herramienta: "<nombre>"}, "*", [puerto])`. La herramienta lo
   acepta solo si `event.source === window.parent`.
2. Si el marco vuelve a cargar (se recarga o intenta navegar), el shell cierra el puerto y quita el marco.
3. Por el puerto, la herramienta pide y el shell responde:

   ```js
   {v: 1, id: "a1", capacidad: "anuncios.totales", params: {client_id: "cl_…", since: "2026-11-01"}}
   {v: 1, id: "a1", cancelar: true}
   // respuestas
   {v: 1, id: "a1", ok: true, status: 200, datos: {…}}
   {v: 1, id: "a1", ok: false, status: 404, code: "not_found"}
   ```

   - `id`: `^[A-Za-z0-9_-]{1,64}$`, único mientras esté en vuelo. Como mucho 8 en vuelo.
   - `capacidad`: un `id` del manifiesto **publicado** de esa herramienta que además está en la parte del equipo del
     catálogo (`oiksys-capacidades.v1` §6: lectura, de persona, estable, sin datos personales), con la versión del
     manifiesto. El catálogo es la foto que empaqueta el BFF (`catalogo/capacidades.json`); sin foto, ninguna.
   - `params`: objeto plano de hasta 20 claves `^[a-z_][a-z0-9_]{0,63}$` con texto (≤ 256), número finito o booleano.
     Los de la ruta, obligatorios; el resto, solo los de consulta que declara el catálogo (también por `$ref` a
     `#/components/parameters/…`).
   - **Un parámetro de ruta es un segmento, nunca un camino.** Antes de armar la URL tiene que casar con
     `^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$` (ASCII, sin «.» ni «..», sin `/`, `\`, `%` ni ninguna codificación) y,
     si el catálogo concreta su tipo (`pattern`, `format: uuid` o `enum`), con ese patrón entero. No se escapa nada: lo
     que no vale, no pasa. Ya armada, la ruta normalizada (`new URL(…).pathname`) tiene que ser exactamente la armada y
     casar con la plantilla del catálogo; si no, `403 caja_fuera_del_manifiesto`. Un `$ref` que no resuelve o un patrón
     que no compila invalidan la foto entera.
   - **No hay método, URL, cabeceras ni cuerpo**: un campo de más es `400 caja_mensaje_invalido`. Una capacidad que no
     está es `403 caja_fuera_del_manifiesto`; unos parámetros que no valen, `400 caja_parametros_invalidos`; demasiadas
     en vuelo, `429 caja_demasiadas`. Nada de esto llega a pedirse.
4. **Antes de cada lectura**, el shell vuelve a preguntar `GET /api/herramientas/v1/<nombre>`: abrir la caja no da
   permiso para siempre. Si quien mira ya no puede usarla (401, 403 o 404), esa lectura y todas las siguientes dan
   `403 caja_revocada` y la página cierra la caja; if the tool ID or version has changed, `409 caja_desactualizada` y lo
   mismo. Si el acceso no se puede comprobar, `acceso_no_disponible` con su `status`, y no se lee.
5. El shell hace `GET` a la ruta pública de la capacidad con la sesión **de quien mira** (`credentials: same-origin`,
   sin seguir redirecciones). El proxy pasa al módulo dueño la identidad firmada de esa persona y **el módulo vuelve a
   comprobar el permiso**: la caja no es la barrera, solo impide salirse de lo declarado.
6. Errores del dueño: su `status` y su `error.code` (si no tiene la forma `^[a-z0-9_]{1,64}$`, `unknown`). Sin red:
   `status: 0` y `network`; cancelada: `cancelada`; respuesta que no es JSON o pasa de 4 MiB: `respuesta_invalida` o
   `respuesta_demasiado_grande`.

## Límite conocido

Una herramienta **ya revisada** que quisiera filtrar lo que lee no tiene `fetch`, ni navegación, ni formularios, ni
ventanas: lo frenan la caja y la CSP. **WebRTC no lo cierra la CSP** en Chromium (`webrtc 'block'` no se aplica): lo
cierra la guarda, que es código que corre en el mismo documento que la herramienta. Es una defensa en el navegador, no
una frontera del navegador: un camino que se le escape (una API nueva que cree documentos o conexiones) puede sacar
datos por UDP a un servidor elegido por la herramienta. Eso, y enseñar en pantalla lo que lee con los permisos de quien
mira, solo lo frena la revisión (`devkit comprobar` y la lectura del código).

## Versiones

Dentro de v1 solo se añaden campos opcionales a las respuestas y códigos de error nuevos (la herramienta trata un
código desconocido como error). Un cambio que rompa va a `oiksys-caja.v2`, con `v: 2` en los mensajes.

## Full module own API (B2)

With `OIKSYS_BFF_HERRAMIENTAS_B2=1`, a published `modulo-completo` also receives its static interface in the same box. The flag defaults to `0`. The interface can send `{v: 1, id, propia: {metodo, ruta, consulta, cuerpo}}` through the same channel. `metodo` is GET, POST, PUT, PATCH or DELETE; `ruta` begins with `/` and consists of path segments matching `^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$`, with no encoding or empty segments. The shell joins it under `/api/m/<nombre>/` and verifies the normalized path. `consulta` follows the read `params` rules; optional `cuerpo` is JSON of at most 256 KiB. GET has no body. Responses, errors, cancellation and the eight in-flight limit are shared with reads. Before each call the shell rechecks publication identity and the viewer's access; writes use the viewer's session and CSRF token. An invalid path or a B1 request is `403 caja_fuera_del_manifiesto`.

## Team actions

With `OIKSYS_BFF_ACCIONES_EQUIPO=1`, a tool may send `{v: 1, id, ejecutar: {capacidad, params, cuerpo}}` for an action declared in its published manifest and the team catalogue. The parameter rules above apply; the owner's JSON request is limited to 64 KiB. The flag defaults to off. The shell asks the BFF for a preview and displays its text in a dialog outside the inert frame. Only a trusted click on Confirmar sends the confirmation to the BFF; Cancelar, frame reload, closing or navigation cancels it. The frame receives only the usual result envelope and the receipt summary, never the confirmation ID or the owner's token. See `oiksys-acciones-equipo.v1` for the broker, owner protocol, retries and authorization checks.

## Block context (proposed by the kit)

The kit proposes that, after the port handshake and whenever the context changes, the frame sends
`{tipo: "contexto", bloque: {id, lugar, alto}, cliente: "cl_…" | null}` on the same channel. For the tool page,
`bloque` and `cliente` are both `null`. The frame implements the mounting and delivery. The kit exposes
`contexto()` and `alCambiarContexto(cb)`; `leer(id, params)` is unchanged. In a client block, the relay rejects a
per-client read whose `client_id` differs from the context with `cliente_no_permitido`; self-reads pass.
The `alto` in that message is the size chosen by the frame for this mount, which can differ from the manifest (for
example on a phone). A block must adapt to every received size.
