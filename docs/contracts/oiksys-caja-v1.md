# The box of the tools: `oiksys-caja.v1`

How a tool of the team runs inside OikSys and how it reads data. The tool is a page that somebody of the team made; it
runs in a closed frame and asks the portal's page for what it needs. **The portal has no logic of any tool.**

| Setting, all off by default | Opens |
|---|---|
| `OIKSYS_BFF_HERRAMIENTAS=1`, with `OIKSYS_BFF_HERRAMIENTAS_DIR` (an absolute path) | Everything here |
| `OIKSYS_BFF_HERRAMIENTAS_B2=1` | Full modules: tools with their own API and database |
| `OIKSYS_BFF_ACCIONES_EQUIPO=1` | Actions |

## What is published

```text
<OIKSYS_BFF_HERRAMIENTAS_DIR>/<name>/<version>/   the reviewed build and its oiksys-modulo.json
<OIKSYS_BFF_HERRAMIENTAS_DIR>/<name>/actual       link to the version in use
```

The portal only reads this folder. Changing the version in use is pointing `actual` at another one, and it counts from
the next request, without deploying anything. A version is published only if:

- its manifest ([`oiksys-modulo.v1`](oiksys-modulo-v1.md)) is valid and says the name and the version of its folders;
- it is a `herramienta-ligera`, or a `modulo-completo` with its setting on;
- it is registered (`src/tool-registry-cli.mjs`) and its files are exactly those that were registered;
- `<name>/` and `<version>/` are real folders and `actual` is a link to the bare name of a sibling version. There is no
  other link anywhere.

A tool whose level is `personal` is never served. An `.html` that is not clean UTF-8 or that says `shadowroot` in any
form is 404, because the guard (below) does not see inside a declarative shadow root.

So is one with a `<link>` whose `rel` has `dns-prefetch`, `preconnect` or `prerender`, or with a
`<meta http-equiv="x-dns-prefetch-control">`, also written with character references: the browser follows them before
the guard runs. **Only the tag counts.** The text, the identifiers and the code of a tool may say those words. A tag
written as it is where the browser would not take it for one, inside a `<title>` or after another tag in a comment,
counts too.

The kit and the publisher look at the same (`devkit/modules/document.mjs`), so `devkit comprobar` says it with the line
before anything is published.

## Routes

| Route | What | Who |
|---|---|---|
| `GET /api/herramientas/v1` | `{"schema_version": "oiksys-herramientas.menu.v1", "herramientas": [{nombre, titulo, descripcion, ruta}]}`: those this person may use. Optional `edicion: true` for team members when a tool has a publication from Git. [Download the starting point](oiksys-handed-in-v1.md#changing-a-published-tool) | Session |
| `GET /api/herramientas/v1/<nombre>` | `{"schema_version": "oiksys-herramientas.acceso.v1", id, nombre, version}`; 404 if this person may not use it now. Not stored | Session |
| `GET /m/<nombre>/` | The portal's page with the frame | Session and permission. Without a session, to the sign-in; otherwise 404 |
| `GET /m/<nombre>/<…>.html` | The document of the tool, only to be loaded in that frame. Opened by itself, 404 | Session and permission; otherwise 404 |
| `GET /m/~<digest>/…` | A version that has been handed in, to try it, outside the address of any tool, also [as an invented person](oiksys-handed-in-v1.md#as-an-invented-person): [`oiksys-handed-in.v1`](oiksys-handed-in-v1.md#opening-it) | Whoever administers |
| `GET /m/<nombre>/~paper.html` | The empty sheet on which the page [is printed](#printing). It has nothing of the tool | As the document |
| `GET /m/<nombre>/<file>` | Code, styles and images. As the destination of a frame, 404 | Public, like the portal's own code |

Who may use a tool is in [Permission to use each tool](oiksys-permisos-herramientas-v1.md). If the permission cannot be
read, 503.

## The box

- The page puts the document in an `iframe` with `sandbox="allow-scripts allow-forms"`: an opaque origin, without cookies,
  storage, access to the page, windows, dialogs or navigation outside. `allow-forms` is there because Chromium and Firefox
  do not even give the `submit` event without it: a form still cannot be sent anywhere (`form-action 'none'`).
- **The frame is the same where a page is tried.** The kit serves this page, this policy and these scripts, from the same
  code (`devkit/modules/box.mjs`) or a copy that a test compares (`devkit/frame/`). While a page is being written, the
  policy also lets in the connection and the styles of the development server, and nothing else.
- The page's own policy (CSP) lets the frame load only `<origen>/m/<nombre>/`, so no other address is opened with data in it.
- The document of the tool carries this policy, without `unsafe-eval`, `unsafe-inline` or any other site:

  ```text
  default-src 'none'; script-src <origen>/herramientas/guarda.js <origen>/herramientas/inside.js <origen>/m/<nombre>/ <origen>/_shell/v1/;
  style-src <origen>/m/<nombre>/ <origen>/_shell/v1/ <origen>/styles.css <origen>/nexo-ui.css;
  img-src <origen>/m/<nombre>/ data:; font-src <origen>/m/<nombre>/ <origen>/brand/ <origen>/_frame/v1/fonts/ data:; media-src <origen>/m/<nombre>/;
  connect-src 'none'; frame-src 'none'; worker-src 'none'; manifest-src 'none'; object-src 'none';
  form-action 'none'; base-uri 'none'; frame-ancestors <origen>; sandbox allow-scripts allow-forms;
  report-uri /api/bff/v1/csp-informes?m
  ```

- **What that policy refuses is told to the portal with the rule alone.** Whoever administers reads which rule some tool has
  broken (`GET /api/admin/csp-informes`), and neither the address that was asked for, nor the tool, the hour or how many
  times: a page could write there what whoever opened it reads. Who is looking at the page gets the notice of
  [What stops, and what it says](#what-stops-and-what-it-says), and its console has the address.
  The [private draft and its print sheet](oiksys-private-pages-v1.md#file-requests) keep refusals in the browser so that
  blocked loads cannot generate more portal requests.

- That policy does not reach **name lookups**: a link with `dns-prefetch`, `preconnect` or `prerender` makes the browser
  ask for the name of a server, and the name can carry data. So does an address that the policy refuses to open. For them
  the document also carries `Connection-Allowlist: (response-origin)`, with which the browser refuses every connection
  and lookup that is not to the portal, and `X-DNS-Prefetch-Control: off`. Which browsers apply the first is in
  [Known limit](#known-limit).
- Every other file of the tool carries `default-src 'none'; sandbox`, so that opened by itself it does nothing, and all
  carry `X-Content-Type-Options: nosniff`. Files that are not documents carry `Access-Control-Allow-Origin: *`, because
  the frame has an opaque origin.
- **The menu stays outside,** in the page. A document of a tool does not link `/_shell/v1/shell.js`: the browser refuses
  it. The kit leaves it out of the build.
- **The guard.** The portal puts `/herramientas/guarda.js` as the first script of the document. It removes WebRTC, which
  the policy of Chromium does not stop, any child frame, and the functions that would write a document without it seeing.
  It never lets a link say `dns-prefetch`, `preconnect` or `prerender`: the attribute is not written, and in a text of
  HTML that says one of those words the links come out as an element that means nothing. `XSLTProcessor` does not exist.
  Everything else stays as the tool wrote it.
- **What works in another way.** After the guard goes `/herramientas/inside.js`: the next section. It is a comfort and not a
  barrier: the sandbox and the policy close the same without it, and the tool can undo it.

## What stops, and what it says

A browser stops most of these things without a word. Here each one works, or the page around says it to the person, under
the frame, with what to do instead.

| What a page does | What happens |
|---|---|
| A form that the page handles itself (`submit` with `preventDefault()`) | Works |
| `navigator.clipboard.writeText()`, and `write()` with text or HTML | Works while a press is being answered, as in any page. If nothing was copied, it is said |
| `window.print()` | Works: [Printing](#printing) |
| `localStorage`, `sessionStorage` | They keep things while the page is open. It is said the first time it keeps something |
| A link to a part of the page (`#…`) | Works |
| A form with an address, a link to another page, `window.open()`, a download, `alert`, `confirm`, `prompt`, a page inside another, reading the clipboard, cookies, `indexedDB`, something from another address | Refused, and said |
| Going to another address with code | The box closes, and says so. In Firefox and Safari the page stays as it was, and it is said |
| Styles and code written in the HTML, `eval`, workers | Refused. Only whoever writes the page hears it |

**Why these stay refused.** A download is a file written by code that nobody has read, on the computer of the person: copying
a table and printing to PDF do the same work. A window or a link carries data in its address. With dialogs (`allow-modals`)
in its own frame, a tool could stop the whole portal.

- `inside.js` tells the page with `postMessage({v: 1, tipo: "oiksys-caja.v1/notice", what, detail})`. **The words are
  the portal's** (`public/herramientas/es.js`): `what` chooses one of them, and nothing that comes from the tool is shown to
  the person. `detail` goes to the console, for whoever writes the page, with what to use instead.
- Each one is said once. It comes back if the person presses something in the page and it stops again: the page around asks
  its own browser for that press, and what the tool says of it counts for nothing. What only the author hears does not come back.
- Two are seen at a time, the newest: all of them are taller than a telephone.
- `devkit comprobar` warns of them with the line, and the simulator writes them in its terminal.

## Printing

1. `window.print()` sends the page a copy of the document as it is at that moment:
   `{v: 1, tipo: "oiksys-caja.v1/print", title, html}`, of 8 MB at most, with what is written in the fields (never a password)
   and each `<canvas>` as a picture.
2. The page around puts it in a second frame, not seen, at `/m/<nombre>/~paper.html`, with
   `sandbox="allow-scripts allow-modals"`. Its policy is that of the document with two changes: the only scripts are the guard
   and `/herramientas/paper.js`, and it admits the styles that the page had written on its elements. **No code of the tool runs
   where a dialog can be opened.**
3. `paper.js` takes out scripts, handlers, the address of every link and the animations of a drawing, which could write one
   again: a PDF goes to other people, and an address can carry what the page reads. It puts the light theme, waits for the pictures and the fonts and opens
   the print dialog of the browser. The frame goes away afterwards.
4. It prints only just after a press of the person in the page, and once for each press. If the page asks by itself, or in the
   five seconds after another print or after a press outside the page (the browser counts them together), the page around offers
   a button, «Imprimir». Once the person closes it, nothing is printed without that button, and only a press in the page brings
   it back. Without a session or the permission nothing is printed, and that is said.

In a [private draft](oiksys-private-pages-v1.md#printing) the print shortcut in the surrounding
portal is itself a request to print. It asks the box for the same copy as a press inside the page.

## The page

`GET /m/<nombre>/` is a page of the portal like any other: the frame [written for the person](oiksys-work-v1.md#the-frame-around-it),
with their menu and the title of the tool, and the box below it, as wide and as high as what is left.

- It is `private, no-store`, because it has the name and the menu of a person. Without permission it is 404, with no frame.
- The template is `/_frame/v1/tool.html`, which the build makes and the server fills. Asked for by itself it is 404.
- Its scripts are `tool.js` (the frame) and `/herramientas/caja.js` (this contract). It links nothing of the tool.

## The look of the frame

A tool cannot read which theme the person uses, because its origin is opaque. The page tells it with the **name** of the
frame: `ok:frame=next;theme=<id>;mode=light|dark`, and nothing else: no person, session or address. If the page has no
`data-ok-frame="next"`, the frame has no name.

- `/_shell/v1/pre.js`, which the document of a tool links, reads the name and paints with the portal's colours, type and
  mode (`data-ok-look="next"`). It reads it only inside a frame with its storage closed, only once, and only in exactly
  that form with a theme it knows. Without `pre.js`, or with another name, nothing changes.
- The fonts of `/_frame/v1/fonts/` and those of `/brand/`, where an installation keeps the ones of its own theme (`.woff2`),
  carry `Access-Control-Allow-Origin: *`. Nothing else of `/_frame/` can be loaded from a tool.
- A theme changed while the tool is open is seen when the page is loaded again.

## The protocol

1. When the document finishes loading, the page sends it **one** `MessagePort`:
   `postMessage({v: 1, tipo: "oiksys-caja.v1/puerto", herramienta: "<nombre>", mark}, "*", [puerto])`. The tool accepts it
   only if `event.source === window.parent`.
2. If the frame loads again, because it reloads or tries to navigate, the page closes the port, removes the frame and says
   why. Safari also says «load» when a page goes to a part of itself, so the page asks first (`…/there`) and stays if the
   document that got the port answers with its `mark` (`…/here`) within half a second. A new document never gets a port.
3. Through the port the tool asks and the page answers:

   ```js
   {v: 1, id: "a1", capacidad: "anuncios.totales", params: {client_id: "cl_…", since: "2026-11-01"}}
   {v: 1, id: "a1", cancelar: true}
   // answers
   {v: 1, id: "a1", ok: true, status: 200, datos: {…}}
   {v: 1, id: "a1", ok: false, status: 404, code: "not_found"}
   ```

   - `id`: `^[A-Za-z0-9_-]{1,64}$`, unique while it is being answered. Eight at once at most.
   - `capacidad`: one that is in the published manifest, with its version, and in the team's part of the catalogue
     ([`oiksys-capacidades.v1`](oiksys-capacidades-v1.md)) that the installation carries. Without a catalogue, none.
   - `params`: up to 20 keys `^[a-z_][a-z0-9_]{0,63}$` with a text of 256 characters at most, a finite number or a
     boolean. Those of the path are required; the rest, only those the catalogue declares for the query.
   - **A parameter of the path is one segment, never a path:** `^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$` and, if the
     catalogue gives its type, that too. Nothing is escaped: what is not valid is refused.
   - There is no method, address, header or body.
4. **Before each request,** the page asks `GET /api/herramientas/v1/<nombre>` again. Opening the box does not give
   permission for ever. A version that is being tried asks its own address.
5. The page asks the public route of the capability with the session **of whoever is looking**, without following
   redirects. The owner checks the permission again: the box is not the barrier, it only prevents leaving what was
   declared.

| `status` and `code` | When |
|---|---|
| 400 `caja_mensaje_invalido` | A message with another form, or an `id` already in use |
| 400 `caja_parametros_invalidos` | Parameters that are not valid |
| 403 `caja_fuera_del_manifiesto` | Something the manifest or the catalogue does not have |
| 429 `caja_demasiadas` | Too many at once |
| 403 `caja_revocada` | The person may no longer use the tool. The page closes the box, says why, and nothing else is answered |
| 409 `caja_desactualizada` | Another version is in use now, or another tool: a name published again has another `id`, even with the same version. The same |
| `acceso_no_disponible`, with its `status` | It could not be checked. Nothing was read |
| 0 `network`, `cancelada`, `respuesta_invalida`, `respuesta_demasiado_grande` | No connection; cancelled; not JSON; over 4 MiB |
| Any other | The `status` and the `error.code` of the owner, or `unknown` |

## Known limit

The box and the policy leave a tool without network, navigation, windows or a form that can be sent. Two ways out are not closed by them:

- **WebRTC,** only by the guard.
- **Name lookups.** The browser closes them where it applies `Connection-Allowlist`. Measured in Chrome 158: nothing the
  tool tried got a name out, even without the guard's part for links. Chromium 151 ignores the header. Firefox and Safari
  have not been measured: count on them ignoring it too.

**Where the header is ignored, a tool that means to can still take data out in a name.** The guard closes the links and
nothing else. The browser still looks up the name of an address the tool tries to go to, one it gives to a child frame,
and one behind a link to another site when the person points at it or presses it: the policy refuses the address, but the
name has already been asked for. Nothing the portal sends to those browsers prevents it. In Chromium 151 so does a form that
the tool sends to another site in its own frame, with `GET`, `POST` or `formaction`, if it keeps `inside.js` from hearing it. That
opens nothing new: going to that address with code does the same.

The guard is code that runs in the same document as the tool: a defence, not a border of the browser. What it does not
close, only the review of the tool stops: reading its code. `devkit comprobar` looks at its pages, not at whether its code
asks for a name.

## Its own API: full modules

With its setting on, a `modulo-completo` runs in the same box and may also ask its own API:
`{v: 1, id, propia: {metodo, ruta, consulta, cuerpo}}`.

- `metodo` is GET, POST, PUT, PATCH or DELETE. `ruta` begins with `/` and has segments like those above; the page puts
  it under `/api/m/<nombre>/`. `consulta` follows the rules of `params`. `cuerpo` is JSON of 256 KiB at most, and a GET
  has none.
- Answers, errors, cancelling, the limit of eight and the check before each request are the same. A write goes with the
  session of the person and its CSRF token.
- Asked by a tool that is not a full module, or with a `ruta` that is not valid: `403 caja_fuera_del_manifiesto`.

## Team actions

With its setting on, a tool may ask for an action that is in its manifest and in the team's part of the catalogue:
`{v: 1, id, ejecutar: {capacidad, params, cuerpo}}`. **Nothing is done until the person confirms it, outside the box.**

1. The portal asks the owner for a preview and the page shows its text in a dialog, outside the frame, which stays
   blocked. Only a real click on «Confirmar» goes on. It does nothing during the first second, nor with a press that
   began in it: the tool chooses when the dialog opens, and could open it under a click already on its way. «Cancelar»,
   closing, or a change of session ends in `cancelada_por_persona`, `cancelada` or `caja_revocada`.
2. The portal applies it and the tool receives `{resumen}` as `datos`. It never sees the owner's token or the identifier
   of the confirmation.

| `status` and `code`, besides those above | When |
|---|---|
| 429 `caja_demasiadas` | More than ten previews in a minute for the same person and tool |
| 410 `vista_previa_caducada`, 409 `vista_previa_desactualizada` | The preview ran out, or the thing changed. Ask again |
| 409 `idempotencia_en_conflicto` | The owner had that key for another request |
| 409 `no_aplicada` | The owner says that it was not done |
| 502 `respuesta_invalida` | The owner's answer does not follow this contract |
| 503 `resultado_incierto` | It is not known whether it was done. The portal goes on asking; the tool must not repeat it by itself |
| 503 `unavailable` | It could not be asked. Nothing was done |

### What the owner of an action must do

It is one `POST` route of the catalogue, with JSON of 64 KiB at most both ways, an answer within 15 s and no redirects.
It arrives with a signed identity of [`oiksys.identity.v1`](oiksys-identity-v1.md) that carries `canal: "herramienta"`
and the ID of the tool. The owner checks the permission by itself before a preview and before applying.

| Body | Answer |
|---|---|
| `{"modo": "vista_previa", "cuerpo"}` | 200 `{"schema_version": "oiksys.vista-previa.v1", "resumen", "detalles": [{"etiqueta", "valor"}], "confirm_token", "expira", "deshacer"}`. It changes nothing |
| `{"modo": "aplicar", "confirm_token", "cuerpo"}`, with `Idempotency-Key` | 200 `{"schema_version": "oiksys.recibo-accion.v1", "recibo", "resumen", "deshacer"}`. The same key gives the same receipt and does it only once |
| `{"modo": "consultar", "confirm_token"}`, with the same key | The receipt, or 404 `no_aplicada` if it was not done **and never will be with that key** |

- `resumen`, up to 300 characters; up to 20 `detalles`, of 60 and 500; `confirm_token`, up to 4,096; `recibo`, up to 256;
  `expira`, in UTC and 5 minutes ahead at most; `deshacer`, a boolean.
- When applying it may refuse with 409 or 410 and one of `vista_previa_desactualizada`, `vista_previa_caducada` or
  `idempotencia_en_conflicto`. Those are final. Any other answer leaves the result as not known.
- **When the result is not known,** the portal asks again after 250 ms, then after 30 s, and then waits twice as long each
  time, up to 30 minutes, until it has an answer. It only sends `aplicar` again within 2 minutes of the confirmation and
  if the person may still use the tool; after that, only `consultar`. It stops while the person is not active.

## Blocks: only in the kit

A tool may declare blocks for Inicio or for the page of a client (`bloques` of its manifest). **The portal does not show
them yet;** the simulator of the kit does. After the port, and each time something changes, it sends
`{tipo: "contexto", bloque: {id, lugar, alto}, cliente: "cl_…" | null}`; in the page of the tool both are `null`. The kit
gives it as `toolContext()` and `onContextChange(cb)`, with the names `place` (`page`, `home` or `client`), `size` and
`client`. A block adapts to any `alto` it receives, which may not be that of
the manifest. In the block of a client, a read of another client is `403 cliente_no_permitido`.

## Versions

Within v1 only optional fields and new error codes are added; a tool treats a code it does not know as an error. A
change that breaks something is `oiksys-caja.v2`, with `v: 2` in the messages.
