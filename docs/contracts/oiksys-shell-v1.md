# The shell: `oiksys-shell.v1`

How the page of a module, or of a tool in development, gets the portal's menu and its look **when it is opened**,
without packing them: changing the menu rebuilds no module. It is what the pages of today's modules load. The menu they
receive is that of the portal's frame ([`oiksys-frame.v1`](oiksys-frame-v1.md)), and a page that says nothing of its look
is born with that of OikSys: blue, Archivo and JetBrains Mono, square corners, and light unless the device is in dark.

**An [application of the installation](oiksys-modulo-v1.md#installation-applications) is not a module of this kind:** it runs
[in its frame](#an-application-in-its-frame), and the menu stays outside, in the page of the portal around it.

## What the module puts

Its page, under its own path (`/anuncios/…`) and on the portal's origin:

```html
<head>
  <link rel="stylesheet" href="/styles.css">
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

- `/styles.css` gives the reset of the page and the classes `.nx`; its colours and type are those of `shell.css`.
- `/nexo-ui.css`, between those two sheets, is in the pages of modules made before 2026-12-26, and only for them the
  address is kept: a page made now does not link it, and nothing it needs may depend on that file.
- `pre.js` goes in `<head>`, before anything is painted: the theme and the mode this browser remembers.
- `marca.js` goes after it and before the module's own scripts: the visible name (below).
- `shell.js` puts the menu as the first child of `[data-oiksys-shell]`, with the session, the sections of the person's
  role and signing out. The space of the menu is kept from the start, so the content does not move.
- Everything comes from the same origin, without inline styles or scripts.
- If the menu cannot be loaded, the module goes on: `shell.js` marks the host with `data-shell-error` and leaves a link
  to Inicio. If `shell.js` itself does not load, nothing of this runs, and the way back has to be the module's.
- If the person's session ends while the page is open and the menu notices, what the module had drawn is taken out of the
  page and the way to sign in again takes its place ([`oiksys-frame.v1`](oiksys-frame-v1.md), «The end of the session»).
  A 401 of the module's own does not do that.
- A module with CSS layers of its own may load these sheets with `@import … layer()`, **all in the same layer and in this
  order**, and keeps its own CSS inside its container.

`pre.js` writes `data-ok-frame` and `data-ok-look` on `<html>` while the frame's menu is coming. They are of the portal: a
module does not set, remove or rely on them.

## What the shell gives

| Address | What it is | Needs a session |
|---|---|---|
| `/_shell/v1/shell.css` | The grid «menu \| content», the menu, and the variables and components below | No |
| `/_shell/v1/pre.js`, `marca.js`, `shell.js` | The scripts above | No |
| `/_shell/no-disponible/<section>/` | The page for a module that does not answer | Yes, to the sign-in |
| `/_shell/sin-acceso/<module>/` | The page for a person without permission | Yes, to the sign-in |

The browser asks again for the sheet and the scripts on each load (`no-cache`) and does not store the rest: a change
reaches the modules on their next load. What a module may count on is what this page says; removing or renaming any of
it is `/_shell/v2/`, and `v1` stays while a module uses it.

## Visible name

A module **never writes the product's name by hand**. It writes a template with `{marca}` («OikSys») or `{MARCA}`
(«OIKSYS»), and only the template receives the name: the data of the module are not touched even if they have braces.

- **In the HTML,** `<title data-oiksys-marca="Anuncios · {MARCA}">Anuncios</title>`. The text inside is what is seen if
  the script does not arrive. It also works in an element added later.
- **In JavaScript,** `globalThis.oiksysMarcar?.("{marca}") ?? "{marca}"`, before adding data to the text.

`tests/brand-modules.test.mjs` fails if a file of `modulos/*/web/` writes the name, leaves a template outside
`data-oiksys-marca` or loads `marca.js` too late.

## The company's word for its clients

A company may call them something else, “pacientes” or “obras” ([installation vocabulary](installation-vocabulary.md)).
When it does, `marca.js` also gives `globalThis.oiksysWords`: `clientText(text)` puts the word in a text of the page,
`phrase` does it in the literal parts of a template, `agree(masculine, feminine)` chooses the form that agrees with it,
and `invited(client, person)`, the text for a person from outside who signs in. Without a word of its own there is no
`oiksysWords`, and a module shows its texts as they are. Only the texts of the module go through them, never a name, a
figure or an identifier. A text with `{company}` does not either: the build has already written the name there.

## Variables and components

`shell.css` gives them on `body.ox`, in light and in dark. A module uses their **names**; the colours, sizes and shapes
behind them belong to the portal's design and may change without telling it.

| Variables | For |
|---|---|
| `--ox-bg`, `--ox-surface`, `-surface-2`, `-surface-3`, `--ox-raised`, `--ox-line`, `-line-strong` | Backgrounds and lines |
| `--ox-fg`, `-fg-2`, `-fg-3` | Text, from more to less important |
| `--ox-accent`, `-accent-ink`, `-accent-hover`, `-accent-press`, `-accent-soft`, `--ox-focus` | The main action, what is highlighted and the focus |
| `--ox-good`, `--ox-warn`, `--ox-bad`, `--ox-learn`, each with `-soft` | States |
| `--ox-chart-1` to `-5`, `-chart-line`, `-area`, `-ref`, `-grid`, `-axis`, `-cursor` | Charts; the series, in that order |
| `--ox-t-*`, `--ox-w-*`, `--ox-lh-*`, `--ox-ls-*`, `--ox-font`, `--ox-mono` | Type: size, weight, line height, letter spacing, families |
| `--ox-sp-*`, `--ox-pad-card`, `--ox-gap`, `--ox-gap-section`, `--ox-page-x` | Space |
| `--ox-r-*`, `--ox-sh-*`, `--ox-h`, `-h-sm`, `-h-lg`, `--ox-row`, `-row-dense`, `-row-head` | Corners, shadows and heights |

| Classes | What it is |
|---|---|
| `.ox-ph`, with `.ox-eyebrow`, `.ox-h1`, `.ox-lede`; `.ox-h2`; `.ox-caps` | Header of a page and headings |
| `.ox-btn`: `.is-primary`, `.is-secondary`, `.is-ghost`, `.is-sm`, `.is-icon` | Button |
| `.ox-tabs` with `.ox-tab`, `.ox-seg`, `.ox-chip`, `.ox-filters` | Tabs, with `aria-current` or `aria-selected`; segments and filters |
| `.ox-sel` | Box of a `<select>` or a date. Every `<select>` of the page gets it, unless it has `multiple` or `size` |
| `.ox-card`, `.ox-kpi`, `.ox-kpi-d`, `.ox-hero-n`, `.ox-stats`, `.ox-delta`, `.ox-mark` | Cards and figures. `.ox-hero-n`, one in each screen |
| `.ox-table`, `.is-dense`, with `caption`; `.ox-seal[data-v]`; `.ox-face` | Tables, states and people |
| `.ox-dialog`, with `.ox-dialog-h` and `.ox-dialog-b` | A `<dialog>` opened with `showModal()` |
| `.ox-load[data-state]`, with `loading`, `ready`, `empty` or `error`; `.ox-load-skel`; `.ox-skel` | Loading without jumps |
| `.ox-empty`, `.ox-error`; `.is-plain`, inside a card; `.is-line`, an error that leaves what is seen | Nothing to show, and failures |

In `.ox-load`, the skeleton (`.ox-load-skel`, with `aria-hidden`) and the content share the same cell, so the block does
not change size when the data arrive. The skeleton uses the classes of the real rows: a test that counts rows looks for
them inside their container.

## An application in its frame

The page at `/<path>/…` of an installed application is always the portal's, with the menu. The page of the application is in
a frame inside it, with an origin of its own ([why, and what it does not stop](../application-barrier.md)). The browser
sees the frame at `/_app/<door>/<path>/…`, and **the server of the application at `/<path>/…`, as its manifest says.**

```html
<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Citas</title>
  <script src="/_shell/v1/pre.js"></script>
  <script src="/_shell/v1/application.js"></script>
  <link rel="stylesheet" href="/_frame/v1/tokens.css">
  <link rel="stylesheet" href="/_frame/v1/frame.css">
  <link rel="stylesheet" href="page.css">
  <script type="module" src="page.js"></script>
</head>
<body class="ok"><main class="ok-sheet is-bare">…</main></body>
```

[Citas](../../deploy/appointments) is a whole one.

**What its author does:**

- **Links `application.js` in every page, before their own scripts.** It is what makes the address, going back, reloading,
  the light and the dark work. `pre.js` goes before it. The look is `tokens.css` and `frame.css`
  ([`oiksys-frame.v1`](oiksys-frame-v1.md)), or `styles.css` and `shell.css` of this page, or none. The page around it already shows the title, on the ground
  `var(--ok-surface)`: with the same one behind it and its margins, 1.5rem and 1rem on a phone, nobody sees where the frame begins.
- **Uses the word of the company for its clients,** if its texts name them: `marca.js`, after `application.js`, gives it as to
  [any module](#the-companys-word-for-its-clients).
- **Writes relative addresses.** From `/citas/`, its API is `../api/citas/v1/lista` and its style, `page.css`. An address that
  begins with `/` is of the portal, and only the files above are given. A redirect does begin with its own path:
  `Location: /citas/nueva`, or `/api/citas/…`, with what an address cannot carry encoded: spaces, accents. Any other, or with `..`
  in it, is taken away.
- **Keeps things in its server.** There are no cookies, `localStorage`, IndexedDB or service worker. `sessionStorage` works, with its
  methods, for what matters only while the tab is open: 20,000 characters in all, of each person.
- **Asks who it is on every request, in its server,** with the [pass](oiksys-identity-v1.md). Its page needs no token to write.
- **Answers 403 to whoever may not read its page:** the portal shows «Sin acceso» in its place, and whom to ask. In its API, a 403 or
  a 404 is its own matter.

**What works as in any page:** scripts and modules, `fetch`, forms, several pages, `history.pushState` and `replaceState` with their
state, fragments, files to upload and to download, `<dialog>`, charts, workers made from a `blob:`. A link to another page of its
own goes in the frame and changes the address above it. One to `/next/clientes/` or `/next/clientes/?cliente=<cl_…>` takes the person there.

**What does not, because the browser refuses it:**

| It does not | In its place |
|---|---|
| Open a window or another tab, print, `alert`, `confirm`, `prompt` | `<dialog>`; a file to download |
| Load anything from another address, of the portal or of outside: a script, a letter, an image, a map, a frame | Inside the package, or through its own server |
| Link to another site, or to another page of the portal | The address, written, for the person to copy |
| Read `/auth/session`, or the clients of the portal | Its server asks [`/me`](oiksys-identity-v1.md#me), which gives the names too |
| Use the camera, the place of the device, the clipboard to read, notifications, the whole screen | Nothing yet |
| Have `%` or `//` in the path of its pages. Its parameters can have anything | A parameter |

**When the session ends,** the frame goes and the sign-in comes, as in any page of the portal. `application.js` tells the page around it
of each 401 that `fetch` receives, and the portal looks whether it was that. An application that asks in another way loads its page again.

**What `application.js` and the page around it say to each other** is not a promise: only the file is.

## How the module appears in the menu

Each module is a section of the installation's `roles.json` ([`oiksys.access.v1`](oiksys-access-v1.md)):

```json
{"id":"ads","label":"Anuncios","group":"general","status":"module","icon":"ads",
 "href":"/anuncios/","health":"/api/anuncios/salud"}
```

- **Who sees it:** the roles with that section. Somebody of the team without a role sees Anuncios, CRM and Tableros if a
  permission of their own lets them `leer` some client there. Administración is only for who administers, whatever the
  role says. A guest has no menu of the team.
- **Which one is open:** the one whose `href` starts the address of the page, or `data-oiksys-module="<id>"` on `<body>`.
- **If it is down:** the bar asks for `health`. With a 5xx, no answer in 5 seconds or no network, its link says «No
  disponible». Any other answer is not being down: neither a 401 or a 403, nor the 404 of a module that opens and has
  nothing at that address. A module that declares no `health` is not asked.

## «No disponible»

When a module does not answer, the installation's proxy serves `/_shell/no-disponible/<section>/` in its place, with the
menu, a way to try again and one to Inicio. An [application in its frame](#an-application-in-its-frame) does not use it: the page
around it is there, and says so itself. The rest of the portal goes on. In Caddy, inside the path of the module:

```caddy
handle_errors 502 503 504 {
  rewrite * /_shell/no-disponible/ads/
  reverse_proxy <the portal's server>
}
```

## «Sin acceso»

A person who opens the page of a module without permission is taken to `/_shell/sin-acceso/<module>/`, with a 302, and
from there to Inicio. It happens only when the browser is opening a page: `GET` or `HEAD` outside `/api/`, with
`Sec-Fetch-Mode: navigate` or `Accept: text/html`. Any other request gets the 403 in JSON. A guest sees the page without
the menu of the team. Without a session, the sign-in comes first and then returns to the page.

It says who can give the permission, and never tells anybody to ask themselves. An owner gives it to themselves, so they read
where: a link to «Permisos» in Administración. Whoever administers without being an owner reads the place and who can give it
to them. Anybody else reads whom to ask.
