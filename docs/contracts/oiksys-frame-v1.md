# The frame: `oiksys-frame.v1`

The look and the menu of OikSys, as the portal publishes them under `/_frame/v1/`. A module or a tool links these files and does not copy them, so a change of the look reaches it on the next load, without building it again.

This is the promise to modules, tools and whoever installs OikSys. How each page of the portal is made inside is not promised: it is in the code and its tests.

[What a page links](#what-a-page-links) · [A page of a module](#a-page-of-a-module) · [The bridge](#the-bridge) · [Themes and modes](#themes-and-modes) · [Tokens](#tokens) · [Components](#components) · [On paper](#on-paper) · [Addresses](#addresses) · [What the server says](#what-the-server-says) · [Versions](#versions)

## What a page links

| File | What it is |
|---|---|
| `/_frame/v1/pre.js` | A classic script, before the stylesheets. It sets theme and mode before the first paint, and leaves `oiksysTheme` |
| `/_frame/v1/tokens.css` | The values of the look, `--ok-*`, for every theme and mode, and the fonts |
| `/_frame/v1/frame.css` | The base and the components |
| `/_frame/v1/mount.js` | A module script that puts the menu and the top bar around the content of the page |
| `/_frame/v1/frame.json` | What `mount.js` reads. Without a session it answers 401 |
| `/_frame/v1/fonts/` | Archivo and JetBrains Mono (SIL OFL), with their version in the file name |

The other files of the folder belong to the pages of the portal: do not link them.

- **It does not touch what is outside.** `frame.css` only styles the element with the class `ok` and what is inside it. `tokens.css` only sets `--ok-*` on the root element.
- **It is always today's.** Scripts and stylesheets are served with `Cache-Control: public, no-cache` and an `ETag`: the browser asks on each load whether they changed.
- **It fits a strict content policy.** Nothing inline, no `@import` and no address of another site.

## A page of a module

A module serves its own page and asks for the frame:

```html
<html lang="es">
<head>
  <script src="/_frame/v1/pre.js"></script>
  <link rel="stylesheet" href="/_frame/v1/tokens.css">
  <link rel="stylesheet" href="/_frame/v1/frame.css">
  <link rel="stylesheet" href="/crm/crm.css">
  <script src="/_shell/v1/marca.js"></script>
  <script type="module" src="/_frame/v1/mount.js"></script>
  <script type="module" src="/crm/frame-link.js"></script>
</head>
<body class="ok">
<p data-frame-home hidden><a class="ok-link" href="/">Volver a Inicio</a></p>
<main data-ok-frame data-ok-current="crm">…the content of the module…</main>
</body>
```

- **Order.** As above: the sheets of the module after those of the frame, and its scripts after `mount.js`. `marca.js` gives the visible name of the product ([`oiksys-shell.v1`](oiksys-shell-v1.md)).
- **The host** is the one element with `data-ok-frame`. It becomes the sheet of the page. Use `<main>`, or a `<div>` if the content already has its own `<main>`. `data-ok-current` is the entry of the menu to mark.
- **If the frame fails, the content stays.** When `frame.json` or the session cannot be read, the host gets `data-ok-frame-error` and a link to Inicio. A notice about the session goes above the content, never in its place.
- **If `mount.js` does not even arrive,** `frame-link.js` shows the hidden link. Each module serves its own copy of that file, the same in all: [`modulos/equipo/web/frame-link.js`](../../modulos/equipo/web/frame-link.js).
- **The styles of a module** read the tokens and use the components. They do not define `--ok-*` nor write a colour by hand.

## The bridge

A page that links the shell ([`oiksys-shell.v1`](oiksys-shell-v1.md)), as the tools of the kit do, does nothing to have the look and the menu of the frame: the shell puts them.

- **What changes.** The menu and the top bar go beside the content. The variables `--ox-*` of the shell take the values of the frame, in the theme and mode of the person, from the first paint: grounds, lines, text, the main action, states, focus, shadows, corners and type.
- **What does not.** The content of the page, its styles and its scripts. Nor sizes, spacing, the colours of the series of a chart (`--ox-chart-1` to `-5`) and any colour written by hand.
- **All or nothing.** If the menu cannot be put, nothing of it stays: the page goes on alone, with `data-shell-error` on its host and a link to Inicio. A notice about the session goes above the content, never in its place.
- **With the search on,** the top bar also shows on wide screens, and the content starts 3.5 rem lower.
- **Inside the box of a tool** there is no storage and no menu, so the portal gives the look in the name of the browser frame, exactly `ok:frame=next;theme=<theme>;mode=light|dark` ([`oiksys-caja.v1`](oiksys-caja-v1.md)). With any other name the tool keeps the values of the shell. The name is read once: a theme or a mode changed with the tool open reaches it on the next load.

### The stand-in pages

«No disponible» and «Sin acceso» are pages of [`oiksys-shell.v1`](oiksys-shell-v1.md), which says their addresses and status codes. Both keep the menu for the team; a guest gets «Sin acceso» without it. «Sin acceso» names who can give the permission when [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md) answers with names, and keeps a sentence without names otherwise.

## Themes and modes

A theme only changes the values of the tokens. The markup and the components are the same in all.

| Attribute of `<html>` | Values | When nobody chose |
|---|---|---|
| `data-ok-theme` | `oiksys`, or `company` where the installation has a theme of its own (`theme.css`) | The one of the installation, which the build writes in the `pre.js` it publishes; `oiksys` if it names none |
| `data-ok-mode` | `light`, `dark` | That of the system |

- The choice of a person is kept in the browser, in `ok:theme` and `ok:mode`. An unknown value is ignored.
- `oiksysTheme.get()` gives `{ theme, mode, chosen }`. `oiksysTheme.set({ theme, mode })` applies a choice and keeps it, and `null` goes back to the default. Without storage it lasts until the page is loaded again.
- `document` receives `oiksys:theme` each time theme or mode is applied, also when the system changes.
- An installation names its theme, its logo and the rest in [`site.json`](../../deploy/example/README.md#sitejson). Its fonts go in its
  public files, under `/brand/`.
- A new theme needs its two blocks of values, each pair of text and ground with the contrast of WCAG 2.2 AA (`tests/frame-tokens.test.mjs`), and its name in `pre.js`. It never changes the colours of the mark of OikSys.

## Tokens

A page may read any of them, and define none.

| Group | Tokens |
|---|---|
| Ground and lines | `--ok-bg`, `--ok-surface`, `--ok-surface-2`, `--ok-raised`, `--ok-line`, `--ok-line-strong` (the border of a control, 3:1), `--ok-shadow` (menus and dialogs), `--ok-shadow-1` (a card), `--ok-shadow-2` (a card under the pointer), `--ok-scrim` (the veil behind a dialog), `--ok-scheme` (`light` or `dark`, for `color-scheme`) |
| Text | `--ok-fg`, `--ok-fg-2`, `--ok-fg-3`: 4.5:1 on every ground |
| Accent | `--ok-accent` with `--ok-on-accent`; `--ok-accent-soft` with `--ok-on-accent-soft`; `--ok-marker` (behind a text) |
| The entry page | `--ok-hero` with `--ok-on-hero`; `--ok-hero-marker` with `--ok-on-hero-marker`; `--ok-hero-piece-people`, `--ok-hero-piece-agents`, `--ok-hero-piece-apps`, `--ok-hero-disc` |
| Action | `--ok-action`, `--ok-on-action`, `--ok-action-hover`, `--ok-action-mark` |
| Links and focus | `--ok-link`, `--ok-link-line`, `--ok-focus`, `--ok-focus-w` |
| Status | `--ok-good`, `--ok-bad`, `--ok-warn`, `--ok-info`, and their grounds `--ok-good-soft`, `--ok-bad-soft`, `--ok-warn-soft`, `--ok-info-soft`. Green and red are good and bad, not up and down |
| Type | `--ok-font`, `--ok-font-head`, `--ok-font-num`, `--ok-head-weight`, `--ok-head-stretch`, `--ok-head-tracking`, `--ok-num-tracking`; labels `--ok-label-font`, `--ok-label-case`, `--ok-label-tracking`, `--ok-label-size`; sizes `--ok-t-caption`, `--ok-t-small`, `--ok-t-body`, `--ok-t-lead`, `--ok-t-title`, `--ok-t-h2`, `--ok-t-h1`, `--ok-t-figure`, `--ok-t-figure-sm`; line heights `--ok-lh-tight`, `--ok-lh-body` |
| Space and size | `--ok-sp-1`, `--ok-sp-2`, `--ok-sp-3`, `--ok-sp-4`, `--ok-sp-5`, `--ok-sp-6`, `--ok-sp-7` (from 4 to 48 px); heights of a control `--ok-h` (36 px), `--ok-h-sm` (32 px), `--ok-h-lg` (44 px), all 44 px by touch; `--ok-row`, `--ok-rail-w` |
| Mark | `--ok-piece-people`, `--ok-piece-agents`, `--ok-piece-apps`, `--ok-wordmark` |
| Shape and motion | `--ok-r-ctl`, `--ok-r-card`, `--ok-r-sheet`, `--ok-r-pill`, `--ok-ease`, `--ok-dur` (0 for who asks for less motion) |

## Components

Each one is plain HTML with these classes. `node test-support/frame-preview.mjs 4392` shows them all, with their markup, at `http://127.0.0.1:4392/`. The words are always in the page, never in the CSS.

| Component | Classes | To use it well |
|---|---|---|
| Heading of the page | `.ok-ph`, `.ok-ph-main`, `.ok-h1`, `.ok-h2`, `.ok-lede`, `.ok-mark`, `.ok-meta`, `.ok-crumbs`, `.ok-fresh` (`.is-stale`) | One `.ok-h1` in each page. The links of a heading go beside it, inside a `div.ok-h2`, not in it |
| Button and link | `.ok-btn` (`.is-primary`, `.is-quiet`, `.is-sm`, `.is-lg`, `.is-icon`), `.ok-btn-mark`, `.ok-link` | One primary action in each view. Off with `disabled` or `aria-disabled="true"` |
| Text field | `.ok-field` (`.is-inline`), `.ok-field-label`, `.ok-input`, `.ok-hint`, `.ok-field-error` | With an error, `aria-invalid="true"` and `aria-describedby` to its text |
| Choice and filters | `.ok-select` around a `<select>`, `.ok-seg`, `.ok-filters` (`.is-bar`), `.ok-chips`, `.ok-chip`, `.ok-chip-n`, `label.ok-check` around a checkbox | `.ok-seg` with `aria-pressed` or `aria-checked`; `.ok-chip` with `aria-pressed` |
| Form | `.ok-form`, `.ok-form-row`, `.ok-fieldset` (`.is-inline`) | Each field keeps its `<label>`, and a group its `<legend>` |
| Tabs | `.ok-tabs`, `.ok-tab` | Links in a `<nav>`, with `aria-current="page"`. If they change a panel in place, the page does the whole pattern of `role="tab"` |
| Section and card | `.ok-section`, `.ok-card` (`.is-sunk`), `.ok-cols`, `.ok-grid` (`.is-pairs`, `.is-fill`), `.ok-block`, `.ok-app-card` with `.ok-app-head`, `.ok-app-ic`, `.ok-app-more`, `.ok-app-actions` | A card does not go inside another |
| Figure | `.ok-metrics` (`.is-strip`), `.ok-metric`, `.ok-figure` (`.is-unknown`), `.ok-delta` (`.is-good`, `.is-bad`), `.ok-pace` on `<progress>` (`.is-over`), `.ok-num`, `.ok-notice` (`.is-hot`) | An unknown figure is «—» with `.is-unknown`, never zero. Good or bad is also said in words |
| Table | `.ok-table-wrap`, `.ok-table` (`.is-dense`, `.is-rows`, `.is-text`), `.is-num` | Headings with `scope`. The wrapper scrolls sideways and takes the focus. With `.is-rows` each row is a block on a phone: its cells need `data-ok-label` and the roles of a table |
| Status and notice | `.ok-badge` (`.is-accent`, `.is-good`, `.is-bad`, `.is-warn`, `.is-info`), `.ok-dot` (`.is-bad`), `.ok-alert` (the same as the badge) | Always with text: a colour alone is not enough |
| List | `.ok-list` (`.is-plain`), `.ok-item` (`.is-now`, `.is-late`, `.is-link`, `.is-read`), `.ok-item-title`, `.ok-item-go`, `.ok-feed` (`.is-people`, `.is-unread`), `.ok-feed-link`, `.ok-avatar`, `.ok-count` | |
| Text | `.ok-prose` (published), `.ok-doc` (a document inside a page), `.ok-copy` (an address and its button), `.ok-facts` on `<dl>`, `.ok-more` on `<details>` | |
| Chart | `.ok-report`, `.ok-report-unit`, `.ok-chart` on `<figure>`, `.ok-chart-grid`, `.ok-chart-now`, `.ok-chart-before`, `.ok-legend` (`.is-now`, `.is-before`), `.ok-spark`, `.ok-track` (`.is-done`, `.is-now`, `.is-stopped`) | It also gives its values in a table or in words |
| Board | `.ok-boards`, `.ok-board`, `.ok-board-h`, `.ok-board-row`, `.ok-board-cols`, `.ok-board-who`, `.ok-board-cell` (`.is-prev`), `.ok-board-when`, `.ok-piece` (`.has-alert`), `.ok-piece-alert`, `.ok-piece-tags`, `.ok-piece-kpis`, `.ok-piece-foot` | An alert is a sentence, not only a border |
| Video | `.ok-videos`, `.ok-video` (`.is-featured`), `.ok-video-poster` (`.is-soon`), `.ok-video-len`, `.ok-video-body`, `.ok-chapters` | The poster is a `<button>`. Nothing of the video loads before it is pressed |
| Dialog | `dialog.ok-dialog`, `.ok-dialog-h`, `.ok-dialog-b`, `.ok-dialog-f` | Opened with `showModal()` |
| States | `.ok-skel` (`.is-figure`), `.ok-loading`, `.ok-state` (`.is-center`) | Loading, empty, failed and denied are four states, each with its text |
| Helpers | `.ok-sr` (only for a screen reader), `.ok-ic` (an icon), `.ok-label` | |

**Of the portal.** These classes are published because the menu and the pages of the portal need them. Do not use them: they change with those pages.

| Where | Classes |
|---|---|
| The menu and the bar | `.ok-app`, `.ok-main`, `.ok-sheet` (`.is-bare`), `.ok-top`, `.ok-top-grow`, `.ok-top-brand`, `.ok-top-me`, `.ok-rail`, `.ok-rail-foot`, `.ok-nav`, `.ok-nav-group`, `.ok-nav-more`, `.ok-me`, `.ok-menu-btn`, `.ok-scrim`, `.ok-skip` |
| The mark and the company | `.ok-brand`, `.ok-brandset` (`.is-beside`, `.is-above`), `.ok-brand-mark`, `.ok-brand-name`, `.ok-brand-company`, `.ok-company-logo`, `.ok-inst`, `.ok-inst-mark`, `.ok-lockup`, `.ok-wordmark`, `.ok-piece-people`, `.ok-piece-agents`, `.ok-piece-apps` |
| The search | `.ok-search-box`, `.ok-search`, `.ok-search-input`, `.ok-search-open`, `.ok-search-close`, `.ok-search-panel`, `.ok-search-note`, `.ok-search-list`, `.ok-search-group`, `.ok-search-option` |
| One page | `.ok-org`, `.ok-area`, `.ok-new`, `.ok-approval`, `.ok-approval-actions`, `.ok-player`, `.ok-plan-heading`, `.ok-plan-chain`, `.ok-plan-area`, `.ok-tray-mine`, `.ok-tray-body`, `.ok-tray-row`, `.ok-tray-mark`, `.ok-tray-what`, `.ok-tray-line`, `.ok-tray-when`, `.ok-tray-actions` |
| The map of connections | `.ok-map`, `.ok-dg`, `.ok-dg-wide`, `.ok-dg-tall`, `.ok-dg-node`, `.ok-dg-center`, `.ok-dg-core`, `.ok-dg-core-label`, `.ok-dg-label`, `.ok-dg-sub`, `.ok-dg-start`, `.ok-dg-edge`, `.ok-dg-dashed`, `.ok-dg-head`, `.ok-dg-flow-number`, `.ok-dg-legend`, `.ok-dg-n` |
| Pages without a menu | `.ok-outside`, `.ok-outside-title`, `.ok-standin-actions` |

## On paper

A page of the frame prints as a document, always in the light colours of its theme. The menu, the bar, buttons, forms, filters, dialogs and skeletons do not print. A `.ok-more` prints open, where the browser can. Two attributes help:

- `data-ok-held`: a row hidden on the screen until the person asks for more. It prints.
- `data-ok-row-action`: a paragraph with an action repeated in each row. It does not print.

On a page that uses the bridge, the menu and the bar do not print and the rest is of the page.

## Addresses

The pages of the portal live under `/next/`.

| Address | Without a session | With a session |
|---|---|---|
| `/next/` | The entry page | Inicio |
| `/next/<page>/` | 302 to the entry page, which comes back here after signing in | The page, or 404 if this installation does not have it. Webs answers 403 to who does not have the section |
| Any other under `/next/` | 404 | 404 |

The usual addresses, those people know and keep (`/`, `/noticias/`, `/apps/crm/`…), answer 302 to their page with the same query, and are the ones to link: **`/` for Inicio, not `/next/`.** `src/frame-pages.mjs` has the list. A guest gets their own page at any of them. `/api/`, `/auth/`, `/m/` and the addresses of the modules are never redirected.

A module may also link to these. Nothing in an address gives access: the page asks again.

| Address | What it opens |
|---|---|
| `/next/clientes/?cliente=<cl_…>` | The page of a client. The same answer if it does not exist and if the person may not see it |
| `/next/estudio/?persona=<uuid>` | The pieces of a person, by their identifier in Plane. `?mias=1`: those of who opens it |
| `/next/planificador/?vista=areas` | The plan by areas instead of by month |
| `/next/bandeja/?ver=todo` | Everything that waits, by section |
| `/next/webs/?web=<slug>` | The versions of a web |
| `/next/incidencias/#ver=<owner>/<repository>/<number>` | An issue |

## What the server says

`GET /auth/session` tells the frame what this installation has and what this person may use. A field that is missing is a no, except `installed`.

| Field | It is there when |
|---|---|
| `search: true` | The [search](oiksys-busqueda-v1.md) is on and the person is of the team |
| `views: true` | The [views](oiksys-views-v1.md) are on, there is Plane and the person is of the team |
| `plane_connected` | Always. `true` if this session can read Plane |
| `plane_connectable` | Always. `true` if this person can connect their account now, at `/auth/plane/connect` |
| `installed` | Only if a service is missing: see below |

**A read that needs Plane.** For who has no account of Plane connected, the reads under `/api/sections/` answer 409 with `Cache-Control: private, no-store`:

```json
{"error": {"code": "plane_link_required", "connect": "/auth/plane/connect"}}
```

Asking again gives the same. `connect` is only there when the person can do it alone; without it, somebody who administers has to. Without a session it is still 401, and without the section, 403.

### Installations with optional services

`installed` is `{"plane": boolean, "correo": boolean, "vault": boolean}`, taken from `site.json` when the server starts. It is left out when the three are there. A failure never changes it, so what is not installed and what does not answer are not confused:

| State | How it is known | What the frame does |
|---|---|---|
| Not installed | `installed.plane` is `false` | No menu, link, notice or retry about Plane. Its routes answer 404 |
| Denied | The server says 403 | The section is not in the menu |
| Not connected | `plane_connected` is `false`, or the 409 above | It offers to connect if the person can |
| Down | 503, or no answer | The data is unknown, and it can be asked again |

Without Plane, `GET /auth/metodos` answers `{"plane":false,"propio":true,"unico":true}`, the portal serves Administración at `/equipo/` if the installation has that section, and `capabilities.invitations` says whether invitations can be sent.

## Versions

- `v1` may gain files, tokens, components and themes, and change their values. A page sees it on the next load.
- Removing or renaming a token or a component, or changing what it means, is `/_frame/v2/`. `v1` stays while a page uses it. The classes «of the portal» are outside this promise.
