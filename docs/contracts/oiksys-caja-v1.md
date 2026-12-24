# The box of the tools · `oiksys-caja.v1`

How a tool of the team (B1) runs inside OikSys and how it reads data. Behind `OIKSYS_BFF_HERRAMIENTAS=1` (off by default).

Each tool is an independent piece: **it is registered** with its manifest (`oiksys-modulo.v1`), **served** at its path,
**authenticated** with the session of whoever is looking and **authorized** with its publication level and the permission
of the panel. The shell has no logic of any tool.

## Where it lives and who serves it

```text
<OIKSYS_BFF_HERRAMIENTAS_DIR>/<name>/<version>/   the reviewed bundle (dist/) and its oiksys-modulo.json
<OIKSYS_BFF_HERRAMIENTAS_DIR>/<name>/actual       link to the active version
```

- The BFF reads it from a **read-only** mount. To publish is to copy the version and move `actual` (a new link and a
  `rename` over it); **to go back is to point `actual` at the previous one**. Neither of them deploys the BFF again: the
  files change at once and the menu in 30 s at most.
- **No links, except `actual`.** `<name>/` and `<version>/` are real folders; `actual` is a link whose target is only the
  name of a sibling version (no absolute paths or `..`); the manifest and each served file are real files, at exactly the
  path asked for. Anything else is not published. The menu and what is served come from the same check.
- **No declarative shadow root.** No `.html` of the bundle says `shadowroot` in any form (today's
  `<template shadowrootmode>` or the earlier `shadowroot`, with any capitals or separator), and all of them are clean UTF-8,
  with no NUL. The guard (below) does not see their content. `validar-bundle.mjs` checks it when packing and the BFF when
  serving: such a document gives 404.
- A version only counts if its `oiksys-modulo.json` is valid, it is a B1 (`herramienta-ligera`, with no data of its own), or
  a B2 with its flag on (see below), its `nombre` is that of the folder and its `version` that of the version's folder.
  Level `personal`: it is never served.
- `RegistroHerramientas.publicadas()` (`src/herramientas.mjs`) gives the registry; the panel of permissions uses the same
  source.

## Paths

| Path | What | Who |
|---|---|---|
| `GET /api/herramientas/v1` | `{"schema_version": "oiksys-herramientas.menu.v1", "herramientas": [{nombre, titulo, descripcion, ruta}]}`: those this person may use | Session |
| `GET /api/herramientas/v1/<nombre>` | `{"schema_version": "oiksys-herramientas.acceso.v1", id, nombre, version}` if this person may use it now; otherwise 404. No cache | Session |
| `GET /m/<nombre>/` | The page of the shell: the usual bar and the frame | Session and permission; with no session, to the sign-in; with no permission or not published, 404 |
| `GET /m/<nombre>/<…>.html` | The document of the tool, only to be loaded in the frame: `Sec-Fetch-Dest: iframe` and `Sec-Fetch-Site: same-origin`. Opened alone in a tab, 404 | Session and permission; otherwise 404 |
| `GET /m/<nombre>/<file>` | Code, styles and images of the bundle, inert if opened alone (below) | Public, like the code of the shell (the frame carries no cookie) |

«May use it»: they are not a guest, the level allows it (`general`, or `grupo` with their role in `publicacion.roles`)
**and** `PermisosStore.puedeUsarHerramienta(personaId, toolId)` (the verified tool UUID in the panel) says yes. Without that
function, nobody. If the permission cannot be read: 503, never an assumed yes or no.

## The box

- The page of the shell frames the document in an `iframe` with `sandbox="allow-scripts"`: **an opaque origin**, with no
  cookies, no storage, no access to the page of the shell, no windows, forms, dialogs or navigation of the top page.
- The CSP of the page of the shell is the usual one with a single change: `frame-src <origen>/m/<nombre>/`. The frame can
  neither load nor **navigate** to another place, so it cannot take data out in a URL either.
- The document of the tool carries this CSP:

  ```text
  default-src 'none'; script-src <origen>/herramientas/guarda.js <origen>/m/<nombre>/ <origen>/_shell/v1/;
  style-src <origen>/m/<nombre>/ <origen>/_shell/v1/ <origen>/styles.css <origen>/nexo-ui.css;
  img-src <origen>/m/<nombre>/ data:; font-src <origen>/m/<nombre>/ <origen>/brand/ <origen>/_frame/v1/fonts/ data:; media-src <origen>/m/<nombre>/;
  connect-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none';
  form-action 'none'; base-uri 'none'; frame-ancestors <origen>; sandbox allow-scripts
  ```

  No `unsafe-eval` or `unsafe-inline`, and no CDN. The files of the bundle carry `Access-Control-Allow-Origin: *` (the
  frame has an opaque origin and Vite asks for them with CORS).
- **The bar stays outside.** It is in the page of the shell, so the document of a tool does not link
  `/_shell/v1/shell.js`: a module script needs CORS, and the browser would refuse it. The kit leaves it out of the build
  (`devkit/base/vite.mjs`); with `pnpm dev`, where there is no page around, it is the bar of the simulator. A tool built
  before this still works, with an error in the console.
- Everything else in `/m/<nombre>/*` (code, styles, images, an SVG too) carries `default-src 'none'; sandbox`: opened alone
  as a document it runs no script, does not navigate and loads nothing. And everything, `X-Content-Type-Options: nosniff`.
- **The guard.** The BFF puts `<script src="/herramientas/guarda.js">` as the first element of the document, before anything
  of the tool. Chromium does not apply `webrtc 'block'`, so the guard removes `RTCPeerConnection` and the rest of WebRTC
  (with no way to put them back), removes any `iframe`, `frame`, `object` or `embed` from the document and from each
  `shadowRoot` as soon as it appears (a child frame is a new document with the whole of WebRTC), and disables
  `document.write`/`open`, `setHTMLUnsafe` and `parseHTMLUnsafe`. It watches the shadow roots that the script creates
  (`attachShadow`); it would not see the declarative ones of static HTML, and that is why such HTML is not served.

## The look of the frame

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

## The protocol

1. When the document of the tool finishes loading, the shell sends it **one** `MessagePort`:
   `postMessage({v: 1, tipo: "oiksys-caja.v1/puerto", herramienta: "<nombre>"}, "*", [puerto])`. The tool accepts it only if
   `event.source === window.parent`.
2. If the frame loads again (it reloads or tries to navigate), the shell closes the port and removes the frame.
3. Through the port, the tool asks and the shell answers:

   ```js
   {v: 1, id: "a1", capacidad: "anuncios.totales", params: {client_id: "cl_…", since: "2026-11-01"}}
   {v: 1, id: "a1", cancelar: true}
   // answers
   {v: 1, id: "a1", ok: true, status: 200, datos: {…}}
   {v: 1, id: "a1", ok: false, status: 404, code: "not_found"}
   ```

   - `id`: `^[A-Za-z0-9_-]{1,64}$`, unique while it is in flight. At most 8 in flight.
   - `capacidad`: an `id` of the **published** manifest of that tool that is also in the team's part of the catalogue
     (`oiksys-capacidades.v1` §6: a read, of a person, stable, with no personal data), with the version of the manifest. The
     catalogue is the snapshot packed by the BFF (`catalogo/capacidades.json`); with no snapshot, none.
   - `params`: a flat object of up to 20 keys `^[a-z_][a-z0-9_]{0,63}$` with text (≤ 256), a finite number or a boolean.
     Those of the path are required; the rest, only the query ones that the catalogue declares (also by `$ref` to
     `#/components/parameters/…`).
   - **A path parameter is a segment, never a path.** Before the URL is built it has to match
     `^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$` (ASCII, with no «.» or «..», no `/`, `\`, `%` or any encoding) and, if the
     catalogue states its type (`pattern`, `format: uuid` or `enum`), that whole pattern. Nothing is escaped: what is not
     valid does not pass. Once built, the normalized path (`new URL(…).pathname`) has to be exactly the one built and match
     the template of the catalogue; otherwise `403 caja_fuera_del_manifiesto`. A `$ref` that does not resolve or a pattern
     that does not compile invalidate the whole snapshot.
   - **There is no method, URL, headers or body**: one field too many is `400 caja_mensaje_invalido`. A capability that is
     not there is `403 caja_fuera_del_manifiesto`; parameters that are not valid, `400 caja_parametros_invalidos`; too many in
     flight, `429 caja_demasiadas`. None of this is ever requested.
4. **Before each read**, the shell asks `GET /api/herramientas/v1/<nombre>` again: opening the box does not give permission
   for ever. If whoever is looking may no longer use it (401, 403 or 404), that read and all the following ones give
   `403 caja_revocada` and the page closes the box; if the tool ID or version has changed, `409 caja_desactualizada` and the
   same. If the access cannot be checked, `acceso_no_disponible` with its `status`, and nothing is read.
5. The shell makes a `GET` to the public path of the capability with the session **of whoever is looking**
   (`credentials: same-origin`, without following redirects). The proxy passes that person's signed identity to the owning
   module, and **the module checks the permission again**: the box is not the barrier, it only prevents leaving what was
   declared.
6. Errors of the owner: its `status` and its `error.code` (if it does not have the shape `^[a-z0-9_]{1,64}$`, `unknown`).
   With no network: `status: 0` and `network`; cancelled: `cancelada`; an answer that is not JSON or is over 4 MiB:
   `respuesta_invalida` or `respuesta_demasiado_grande`.

## Known limit

An **already reviewed** tool that wanted to leak what it reads has no `fetch`, navigation, forms or windows: the box and the
CSP stop it. **The CSP does not close WebRTC** in Chromium (`webrtc 'block'` is not applied): the guard closes it, and the
guard is code that runs in the same document as the tool. It is a defence in the browser, not a boundary of the browser: a
way that escapes it (a new API that creates documents or connections) could take data out over UDP to a server chosen by the
tool. Only the review (`devkit comprobar` and reading the code) stops that, and showing on screen what it reads with the
permissions of whoever is looking.

## Versions

Within v1, only optional fields are added to the answers, and new error codes (the tool treats an unknown code as an error).
A change that breaks something goes to `oiksys-caja.v2`, with `v: 2` in the messages.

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
