# The shell of OikSys · `oiksys-shell.v1`

How a module (Anuncios and those to come) mounts the side bar and the session of OikSys **at run time**, without packing
them. So a change of the bar does not rebuild the module, and deploying the module does not touch the shell (#140).

## What the module puts

The module serves its page under its path (`/anuncios/…`), on the same origin as the shell:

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

- `/nexo-ui.css`, between those two sheets, is in the pages of modules made before 2026-12-26, and only for them the
  address is kept: a page made now does not link it, and nothing it needs may depend on that file.
- `pre.js`, in `<head>` and before painting: the theme and the folded bar, saved in this browser.
  - `data-ok-frame="next"` on `<html>`: `pre.js` sets it when this browser carries the mark of the new frame
    (`localStorage["ok:frame"] === "next"`, `oiksys-frame.v1`, «The bridge»), and `shell.css` then keeps the place of
    the new rail instead of the v1 rail's. `shell.js` removes it before it paints the v1 rail, whatever the reason
    (frame off, bridge failed, guest); nothing else sets or removes it, and without the mark it is never there.
    With it, the served `pre.js` also sets `data-ok-look="next"`, and the served `shell.css` and `pre.js` give the
    page the new frame's palette, type, theme and mode from the first paint (a block the build appends to each,
    keyed on that second attribute; `oiksys-frame.v1`, «The bridge»), and take all of it back when
    `data-ok-frame` is removed. Without the mark both files behave exactly as their sources. The one exception is a
    team tool in its box, where the look comes from the frame's name and `data-ok-frame` is never set
    (`oiksys-caja.v1`, «The look of the frame»).
- `marca.js`, after `pre.js` and before the scripts of the module: the visible name (see below).
- `shell.js` asks for `/_shell/v1/nav.json`, puts the bar as the first child of `[data-oiksys-shell]` and loads
  `/chrome.js`, which makes it work: the session (`/auth/session`), the sections by role (`/roles.json`), signing out, the
  theme, folding it and the drawer of the phone. With the drawer closed, the bar says which section is active, the
  module's too, without the module doing anything (#442).
- **Bridge to the new frame** (while `oiksys-frame.v1` lives beside this contract). When this browser carries the
  mark of the new frame (`localStorage["ok:frame"] = "next"`, set by the new frame for a person of the team),
  `shell.js` first asks whether the new frame is on (`HEAD /next/`). If it is, it loads the bridge
  (`/_frame/v1/bridge.js`) instead of painting this rail: the new rail goes where this one would, and
  `/chrome.js` is not loaded. If it is not (404), the mark is stale: `shell.js` removes it and paints this rail,
  so the following pages make no extra request. The bridge asks before it touches the page; if it fails or the
  person is a guest, this rail is painted as always. The module changes nothing and does not know. Detail:
  `docs/contracts/oiksys-frame-v1.md`, «The bridge».
- `.ox-main` always takes the second column: the bar arrives later without moving the content.
- If the bar does not arrive, the module goes on working: `shell.js` marks `data-shell-error` on the host.
- CSP: everything comes from the same origin. No inline styles or scripts.
- **A module with its own CSS layers** (Tailwind, in Anuncios) may load these sheets with `@import … layer()` from a
  sheet of its own, instead of the `<link>`, so that its screens win inside its container. They go **in the same
  layer and the same order**: they have to compete with each other as in the other pages, or the bar changes (a `shell.css`
  with no layer always beats `nexo-ui.css`). And the CSS of the module does not leave its container.

## What the shell gives

| File | What it is | Cache |
|---|---|---|
| `/_shell/v1/shell.css` | The grid «bar \| content» and the bar in light, dark, folded, tablet and phone | `public, max-age=3600, must-revalidate` |
| `/_shell/v1/pre.js` | The theme and the folded bar before painting | `public, no-cache` |
| `/_shell/v1/marca.js` | The visible name in the templates of the module | `public, no-cache` |
| `/_shell/v1/shell.js` | The mounting | `public, no-cache` |
| `/_shell/v1/nav.json` | `{ "version": 1, "rail": "<aside…>" }`: the bar already painted, with the visible name of the setting | `no-store` |
| `/_shell/no-disponible/<module>/` | The page «no disponible» of the module. It has the shape of a page of a module (`data-oiksys-shell`, `pre.js` and `shell.js`): `shell.js` puts the bar | `no-store` |
| `/_shell/sin-acceso/<module>/` | The page of denied access of a known module, with the public header. It also links `/_frame/v1/denied.js`, which without the mark of the new frame asks for nothing and changes nothing | `no-store` |

The files of `v1` may change without telling the modules: a deployment of the shell reaches their pages in an hour at most
(the scripts are revalidated on each load, but a copy saved earlier with the previous header may last that hour), and the
bar (`nav.json`) and `marca.js` on the next load. A change that breaks the above (the attributes, the structure or
`version`) goes to `/_shell/v2/`, and `v1` stays while there is a module that uses it.

## Visible name

The name of the product (OikSys or Nexo, oiksys#10) is **never written by hand** in a module: if the name changed, the
module would go on saying the old one. Write a **template** with `{marca}` («OikSys») or `{MARCA}` («OIKSYS»), and only the
template receives the name; the data of the module (names of people, ads, clients) are not touched even if they have braces.

- **In the HTML**, the element declares its template:
  `<title data-oiksys-marca="Anuncios · Empresa Ejemplo {MARCA}">Anuncios · Empresa Ejemplo</title>`,
  `<span data-oiksys-marca="{marca}"></span>`. `marca.js` puts the template with the name as its text, also if the element
  is added later. What it has inside is the text if the script does not arrive.
- **In JavaScript**, the module puts the name in the template *before* it adds data:
  `globalThis.oiksysMarcar?.("{marca}") ?? "{marca}"` (Equipo has it in `web/marca.js` as `MARCA`). If there is no
  `oiksysMarcar`, the marker stays in view; the page does not break.
- **Where the name comes from:** `marca.js` carries that of the build output that serves it, and the BFF chooses the output
  with the setting of Plane (`GET plane-mcp:8000/marca`, the same source as the rest of the shell). It is served with
  `no-cache`, so on each load it is today's, and it does not change during the visit: a change of name is seen on the next
  load, as in the pages of the shell. It is synchronous: the JavaScript of the module has it when it is imported.
- **Deployment:** the shell that brings `marca.js` is deployed before the module that loads it; if the order fails, the
  module shows the fallback texts and the markers, without breaking.
- `tests/marca-modulos.test.mjs` fails if a file of `modulos/*/web/` says the name outside a comment, leaves in the HTML a
  marker outside `data-oiksys-marca` or does not load `marca.js` before its modules.

Changing the name does not rebuild or deploy any module.

## Visual system

`shell.css` also brings the system «Marca» (#150): tokens and components that any module can use without copying them.
Everything is additive: a module that does not use them does not change, except that it inherits the background, the ink and
the lines through the usual tokens (`--bg`, `--surface`, `--ink`, `--muted`, `--line`…), which now point to those of the
system.

- **Tokens** on `body.ox`, in light and in dark: colour (`--ox-bg`, `--ox-surface`, `--ox-fg`/`-2`/`-3`, `--ox-line`,
  `--ox-accent`, `--ox-good`/`warn`/`bad`/`learn` with their `-soft`, `--ox-chart-*`), scale (`--ox-t-*`), radii
  (`--ox-r-*`), shadows (`--ox-sh-*`) and density (`--ox-h`, `--ox-row`, `--ox-row-dense`).
- **Components:** `.ox-ph` (header with `.ox-eyebrow`, `.ox-h1`, `.ox-lede`), `.ox-btn` (`.is-primary`, `.is-secondary`,
  `.is-ghost`, `.is-sm`, `.is-icon`), `.ox-seg`, `.ox-chip`, `.ox-sel`, `.ox-filters`, `.ox-card`, `.ox-kpi`, `.ox-hero-n`,
  `.ox-delta`, `.ox-seal[data-v]`, `.ox-table` (`.is-dense`), `.ox-face`, `.ox-skel`, `.ox-empty`, `.ox-error` and
  `.ox-tabs` with `.ox-tab` (#420: links with `aria-current` or buttons with `aria-selected`; if they do not fit they
  scroll, and `chrome.js` fades the edge that has more).
- **Drop-downs** (#420): every `<select>` of a page with `body.ox` receives the box of `.ox-sel` with its arrow, in light and
  in dark, without changing the HTML. The height and the type have no specificity, so the height set by the module wins; the
  box, the arrow and the focus beat a selector of one class. A `<select>` that is multiple or has `size`, those of `.ox-sel`
  and those already inside a box with the label (`.ads-bar label`, `.shell-piece-filters label`, `.editor-fila`) are not
  touched. If another module needs a look of its own, it wins with a rule of two classes or asks to be added to that list.
- **Additions of #421**, compatible with v1: only new classes or combinations, and no earlier rule changes its meaning.
  - `.ox-h2`: the heading of a block inside the page (`--ox-t-title`, 18 px since #494), always below the `.ox-h1`.
  - `.ox-sel` with an `<input>` inside (dates): the same box as with a `<select>`, with no arrow.
  - `.ox-table caption`: the title of the table, above and to the left.
  - `.ox-empty.has-ilus`: the empty state of a section with its illustration, centred.
  - `.ox-dialog`, with `.ox-dialog-h` (fixed header) and `.ox-dialog-b` (body): a sheet over a veil for what is not a page.
    It goes in a `<dialog>` opened with `showModal()`. The shell uses it for «Mi perfil».
- **Visual level of #494**, compatible with v1: no variable or class is removed or renamed. The modules that use the
  variables receive the new values by themselves.
  - **New values with the same name:** dark is really dark (background `#0c0c0d`, surfaces `#151517`, `#1c1c1f`, `#26262a`)
    and light is a cold grey (`#f5f7fa`); the texts `--ox-fg`/`-2`/`-3` pass AA over every surface in both themes. The scale
    is more compact: radii `--ox-r-s` 6, `-m` 8, `-l` 12 and `-xl` 16 px; controls `--ox-h` 32 and `--ox-h-sm` 28 px;
    `--ox-t-h1` and `--ox-t-kpi` 28, `--ox-t-hero` 40, `--ox-t-lead` 18 and `--ox-t-card` 15 px. A module that sets its own
    sizes keeps them. The main figure (`.ox-hero-n`) has a yellow line of 3 px in light and none in dark, where the figure is
    already yellow (`--ox-hero-bar: transparent`).
  - **New variables:** `--ox-raised` (menus and dialogs), `--ox-accent-soft` (highlight), `--ox-chart-axis`,
    `--ox-chart-cursor` and `--ox-chart-1`…`-5` (series of a chart, in that order; checked for colour blindness),
    `--ox-side-raised` and `--ox-side-line-strong` (the bar); the named scale `--ox-t-display`, `-title`, `-subtitle`,
    `-body`, `-small` and `-caps`, with weights `--ox-w-*`, line heights `--ox-lh-*` and letter spacing `--ox-ls-*`; spaces
    `--ox-sp-1`…`-12` (4 to 48 px), `--ox-pad-card`, `--ox-gap`, `--ox-gap-section` and `--ox-page-x`; `--ox-r-xs` (4 px) and
    `--ox-r-pill`; `--ox-h-lg` (40 px) and `--ox-row-head` (36 px).
  - **New classes:** `.ox-caps` (small capitals of a section), `.ox-mark` (the best of a table, in soft yellow) and
    `.ox-stats` (a row of figures separated by thin lines).
  - **The bar and Inicio:** the side bar keeps its markup and its hooks; only its look changes. The links are 32 px high
    (`--ox-h`) with icons of 18, the groups are in small capitals and «Mi perfil» and «Salir» are two rows with their icon
    instead of underlined text. Two more classes: `.ox-kpi-d` (under a figure, the change and its reference in one line) and
    the stroke of the arrow inside `.ox-delta` (`.ox-delta svg`), so that the direction does not depend only on the colour.
- **States of loading, empty and error** (#614), compatible with v1: only new classes and a variant of `.ox-skel`,
  `.ox-empty` and `.ox-error`; the earlier rules do not change.
  - `.ox-load` with `data-state` (`loading`, `ready`, `empty` or `error`): a cell where the mould (`.ox-load-skel`,
    `aria-hidden`) and the content are stacked, so the block measures what the larger of the two measures and does not jump
    when the data arrive. While it loads, the content is there but cannot be seen (its «Cargando…» is still read out);
    afterwards the mould stops being seen but keeps its place. If less arrives, there is spare space below; if more arrives,
    it only grows downwards. The mould has **the same classes** as the real rows, so that it measures the same.
  - `.ox-skel.is-text`: a skeleton line inside the element that will have the text (it measures its line height), with
    `.is-30`, `.is-45`, `.is-60`, `.is-75` or `.is-90` of width and `.is-round` for a pill. `.is-m2` is the second line of a
    text that only wraps on the phone: it is seen at 720 px or less.
  - `.ox-empty.is-plain` and `.ox-error.is-plain`: empty and error inside a card, with no box of their own and centred in the
    reserved place (at 720 px or less, at the top, because what is reserved may be more than a screen): the title in `<b>`,
    the sentence in `<span>` and, if there is one, the way out in an `.ox-btn`. The error has a red dot before the title, on
    its line (if the title wraps, it stays next to it), and always «Reintentar».
  - `.ox-error.is-line`: the error that does not remove what is already seen (a refresh or one more page that fails), in one
    line with a red dot and «Reintentar» that looks like a link.
  - The pulse of the skeleton is that of `.ox-skel` and stops with reduced motion; nothing else is animated.
  - **When testing a module:** as the mould repeats the classes of the rows, a test that counts rows by their class looks for
    them inside their container (`[data-…] .fila`), not in the whole page.
  - **With a `shell.css` older than #614** (the cache lasts an hour), `.ox-load` is not a grid and the mould would stay above
    the content: the module removes it when the data arrive if `getComputedStyle(cell).display` is not `grid`.
    Administración does so.
- **Money:** the shell formats it with a single formatter (`/dinero.js`, not part of this contract): always with its currency
  (euros if the data does not say), two decimals below 1,000 and none from 1,000. A module that shows money should follow the
  same rule.
- **Yellow** goes only in the main action (`.ox-btn.is-primary`), what is active in the bar, the main figure (`.ox-hero-n`,
  one per screen), the highlight of the best of a list (`.ox-mark`, soft) and the main series of a chart. What is chosen in
  filters, segments and tabs goes in ink.

## How the module appears in the bar

### Persistent phone controls (additive)

At 720 px or less the shared rail exposes the menu button and a direct **Mi perfil** link without opening the drawer. The link goes to `/#perfil`; the Home shell opens its profile editor directly. The existing rail hooks and desktop layout remain available. If loading the versioned rail fails, `shell.js` inserts a plain link to Home in the shell host. Modules do not need a new build.

### If the bar cannot be loaded (additive, oiksys-app#850)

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

Each module is a section of the installation’s `roles.json` with `"status": "module"`, its `href` and its `health`:

```json
{"id":"ads","label":"Anuncios","group":"general","status":"module","icon":"ads",
 "href":"/anuncios/","health":"/api/anuncios/salud"}
```

- **Who sees it:** the column of the module in the matrix of roles, like any section.
- **Which one is open:** the link whose path starts that of the page, or `data-oiksys-module="<id>"` on `<body>`.
- **If it is down:** the bar asks for `health`. With a 5xx, a timeout or no network, the link says «No disponible». A 401 or a
  403 does not count as down.

## «No disponible»

When the module does not answer, the proxy of OikSys serves `/_shell/no-disponible/<id>/` instead of the page: the usual bar,
«Anuncios no está disponible ahora», «Reintentar» (asks for the module again) and «Ir a Inicio». The rest of the app goes on.
In Caddy, inside the path of the module:

```caddy
handle_errors 502 503 504 {
  rewrite * /_shell/no-disponible/ads/
  reverse_proxy <bff>
}
```

This contract only sets the page and its path; the proxy belongs to each installation.

The page does not carry the bar in its HTML: it is a document with the shape of a page of a module (`<div class="ox-app"
data-oiksys-shell>`, `/_shell/v1/pre.js` and `/_shell/v1/shell.js`), so `shell.js` paints the bar from `nav.json`, as in any
module, and whoever uses the new frame receives its bar through the bridge (`oiksys-frame-v1.md`, «The stand-in pages»). The v1
notice (`.ox-down`) does not change.

## «Sin acceso»

If an authenticated person has no permission for a module, a GET or HEAD navigation outside `/api/` with
`Sec-Fetch-Mode: navigate` or `Accept: text/html` receives a 302 to `/_shell/sin-acceso/<id>/`. The ID is that of the known
module that the BFF checked; the page explains that it is only for the team and leads to Inicio. It uses the public header,
with no bar or links of the team, for guests too. The document links `/_frame/v1/denied.js`: without the mark of the new frame
in the browser it asks for nothing and does not touch the page; with it, and only for a person of the team, it puts the bar of
the frame (`oiksys-frame-v1.md`, «The stand-in pages»). The APIs and the other requests keep the JSON 403. With no session, the
sign-in with `?next=` stays.
