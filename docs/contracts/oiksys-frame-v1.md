# The frame: `oiksys-frame.v1`

The look and the menu of OikSys, as the portal publishes them under `/_frame/v1/`. A module links these files and does not copy them, so a change of the look reaches it on the next load, without building it again. A tool gets the same look through the shell.

This is the promise to modules, tools and whoever installs OikSys. How each page of the portal is made inside is not promised: it is in the code and its tests.

**Proposed, not chosen yet:** the pages of the portal are those of [`oiksys-work.v1`](oiksys-work-v1.md), and a module gets their same menu, which the server writes for the person. The [vocabulary of the installation](installation-vocabulary.md) gives the noun of the directory of clients.

[What a page links](#what-a-page-links) · [A page of a module](#a-page-of-a-module) · [The bridge](#the-bridge) · [The end of the session](#the-end-of-the-session) · [Themes and modes](#themes-and-modes) · [Tokens](#tokens) · [Components](#components) · [On paper](#on-paper) · [Addresses](#addresses) · [What the server says](#what-the-server-says) · [Versions](#versions)

## What a page links

This is for a page that the proxy serves directly: a module. **A [tool](oiksys-caja-v1.md) runs in a box that blocks these files,** all but the fonts: it links `shell.css` and `pre.js` of [`oiksys-shell.v1`](oiksys-shell-v1.md), and the menu stays outside, in the page around it.

| File | What it is |
|---|---|
| `/_frame/v1/pre.js` | A classic script, before the stylesheets. It sets theme and mode before the first paint, and leaves `oiksysTheme` |
| `/_frame/v1/tokens.css` | The values of the look, `--ok-*`, for every theme and mode, and the fonts |
| `/_frame/v1/frame.css` | The base and the components |
| `/_frame/v1/mount.js` | A module script that puts the menu around the content of the page: at the side with a bar on top or, on a phone, a bar on top and another below |
| `/_frame/v1/frame.json` | What `mount.js` reads, written for the person of the session and never cached: `version` (1), `theme`, `issues`, `rail`, `top`, `bar`, `current`, `search`, `guides` (only where there are any, as in `oiksys-work-v1.md`) and `catalogue`. `?current=<entry>` or `?path=<path>` says which entry is open. Without a session it answers 401, and 403 to a guest |
| `/_frame/v1/fonts/` | Archivo and JetBrains Mono (SIL OFL), with their version in the file name |
| `/_frame/v1/session.js` | A module, only if the page makes requests with the session of the person: [`ask`](#the-end-of-the-session) |

The other files of the folder belong to the pages of the portal: do not link them.

- **It does not touch what is outside.** `frame.css` only styles the element with the class `ok` and what is inside it. `tokens.css` only sets `--ok-*` on the root element.
- **It is always today's.** At these addresses, scripts and stylesheets are served with `Cache-Control: public, no-cache` and an `ETag`: the browser asks on each load whether they changed. Do not add `?v=`: the portal's own pages use it, with the hash of the file, to keep it for a year.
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
- **The host** is the one element with `data-ok-frame`. It becomes the sheet of the page and gets the class `ok-sheet`, so `:not(.ok-sheet)` styles it until then, or if the frame never comes. It stays where the module put it, with its focus and what it was doing. Use `<main>`, or a `<div>` if the content already has its own `<main>`. `data-ok-current` is the entry of the menu to mark.
- **If the frame fails, the content stays:**

  | What fails | What the page gets |
  |---|---|
  | `frame.json` cannot be read, also for lack of a session (401) or for a guest (403) | No menu. The host gets `data-ok-frame-error`, a line that says why and a link to `/` |
  | It is of another version, or its stylesheet does not load | The same, without the line |
  | Somebody comes back to the tab and the menu cannot be read again | The same: the menu goes and the content stays |

  A session that ends with the page open is [another matter](#the-end-of-the-session): the content goes.
- **In the background** the menu is hidden. On coming back it is read again before it is seen, and if it is another one now the page loads again.
- **If `mount.js` does not even arrive,** `frame-link.js` shows the hidden link. Each module serves its own copy of that file, the same in all: [`modulos/equipo/web/frame-link.js`](../../modulos/equipo/web/frame-link.js).
- **The styles of a module** read the tokens and use the components. They do not define `--ok-*` nor write a colour by hand.

## The bridge

A page that links the shell ([`oiksys-shell.v1`](oiksys-shell-v1.md)), as the tools of the kit do, does nothing to have the look and the menu of the frame: the shell puts them.

- **What changes.** The menu goes around the content. The variables `--ox-*` of the shell take the values of the frame, in the theme and mode of the person, from the first paint: grounds, lines, text, the main action, states, focus, shadows, corners and type.
- The older names of `/styles.css` and `/nexo-ui.css` take them too, and so do the grid, the axes and the single line of a chart. `.btn` and `.btn-outline` inside `.ox-main` become the button of the frame, with its height and padding. `data-theme` on `<html>` follows the mode, also when it changes.
- **What does not.** The content of the page and its scripts, the rest of the sizes and spacing, the colours of the series of a chart (`--ox-chart-1` to `-5`) and any colour written by hand.
- **All or nothing.** If the menu cannot be put, nothing of it stays: the page goes on alone, with `data-shell-error` on its host and a link to `/`. A session that is not there or cannot be read, and a guest, are as in [a page of a module](#a-page-of-a-module).
- **The room of the menu** is kept from the first paint, with the search or without it: 14 rem at the side and 3.5 rem on top or, on a phone, the two rows on top and the bar below. If the menu cannot be put, the room is given back.
- **Inside the box of a tool** there is no storage and no menu, so the portal gives the look in the name of the browser frame, exactly `ok:frame=next;theme=<theme>;mode=light|dark` ([`oiksys-caja.v1`](oiksys-caja-v1.md)). With any other name the tool keeps the values of the shell. The name is read once: a theme or a mode changed with the tool open reaches it on the next load.

### The stand-in pages

«No disponible» and «Sin acceso» are pages of [`oiksys-shell.v1`](oiksys-shell-v1.md), which says their addresses and status codes. Both keep the menu for the team; a guest gets «Sin acceso» without it. «Sin acceso» names who can give the permission when [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md) answers with names, and keeps a sentence without names otherwise.

## The end of the session

One rule for every page: those of the portal, and those of a module by `mount.js` or by the bridge, once the page has its menu.

- **What ends it.** A 401 of `GET /auth/session`, and nothing else. It is asked once after any 401 to a request made with `ask`, because a module answers 401 of its own and so does a list of the portal that Plane refuses. The reads of the frame and of its pages use `ask`; the health of the modules and signing out do not. Any other status, or no answer, never ends it: it is the failure of whoever asked.
- **Nothing stays on screen,** nor in the document: the page empties itself whole, **the content of the module included**, and loads again. The sign-in takes its place and says «Tu sesión ha terminado». The other tabs of that person do the same.
- **What was on its way** gives no answer and no failure, and `ask` sends nothing else.
- **The way back** is the same address. Its query and fragment wait in this tab, in `ok:place` of `sessionStorage`, and `pre.js` puts them back once. Without storage, the page opens without them.
- **The page of a module is behind the sign-in,** as the proxy serves it. Served to anybody, it would load again with what it has for anybody and no menu.

A module takes part with the requests it makes itself:

```js
import { ask } from "/_frame/v1/session.js";
const response = await ask("/api/<module>/…");   // the arguments and the answer of fetch
```

- By default, `credentials` is `same-origin` and `cache` is `no-store`.
- After the end, the promise never settles: do not wait for it to clean up. `document` receives `oiksys:session-ended` just before the page is cleared, for whoever keeps something personal elsewhere.
- A module that uses `fetch` treats its own 401. The frame finds out by the next request made with `ask`.

## Themes and modes

A theme only changes the values of the tokens. The markup and the components are the same in all.

| Attribute of `<html>` | Values | When nobody chose |
|---|---|---|
| `data-ok-theme` | `oiksys`, or `company` where the installation has a theme of its own (`theme.css`) | The one of the installation, which the build writes in the `pre.js` it publishes; `oiksys` if it names none |
| `data-ok-mode` | `light`, `dark` | That of the system |

- The choice of a person is kept in the browser, in `ok:theme` and `ok:mode`. An unknown value is ignored.
- `oiksysTheme.get()` gives `{ theme, mode, chosen }`. `oiksysTheme.set({ theme, mode })` applies a choice and keeps it. `oiksysTheme.set({ mode: null })` goes back to the default of that part, and the same with `theme`. Without storage it lasts until the page is loaded again.
- `document` receives `oiksys:theme` each time theme or mode is applied, also when the system changes.
- An installation names its theme, its logo and the rest in [`site.json`](../../deploy/example/README.md#sitejson). Its fonts go in its
  public files, under `/brand/`.
- A theme, that of a company included, has two blocks of values, which `tests/frame-tokens.test.mjs` checks:
  - the one for light defines every token; the one for dark, only colours and shadows;
  - each pair of text and ground has the contrast of WCAG 2.2 AA;
  - **`--ok-shadow-1` and `--ok-shadow-2` are always a shadow.** For a flat look, `0 0 0 0 transparent`. With `none`, the outline of what is chosen disappears, because it is written in the same list;
  - the colours of the mark of OikSys do not change.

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

**Made for the portal.** The menu and the portal's own pages use these. They are promised like the others, but a module does not need them, except `.ok-sheet`, which `mount.js` puts on its host.

| Where | Classes |
|---|---|
| The menu and the bar | `.ok-app`, `.ok-main`, `.ok-sheet` (`.is-bare`), `.ok-top`, `.ok-top-grow`, `.ok-top-brand`, `.ok-top-me`, `.ok-rail`, `.ok-rail-foot`, `.ok-nav`, `.ok-nav-group`, `.ok-nav-more`, `.ok-me`, `.ok-menu-btn`, `.ok-scrim`, `.ok-skip` |
| The mark and the company | `.ok-brand`, `.ok-brandset` (`.is-beside`, `.is-above`), `.ok-brand-mark`, `.ok-brand-name`, `.ok-brand-company`, `.ok-company-logo`, `.ok-inst`, `.ok-inst-mark`, `.ok-lockup`, `.ok-wordmark`, `.ok-piece-people`, `.ok-piece-agents`, `.ok-piece-apps` |
| The search | `.ok-search-box`, `.ok-search`, `.ok-search-input`, `.ok-search-open`, `.ok-search-close`, `.ok-search-panel`, `.ok-search-note`, `.ok-search-list`, `.ok-search-group`, `.ok-search-option` On a touch screen, closing the keyboard leaves the results where they are; a press outside the box closes them |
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
| `/next/<page>/` | 302 to the entry page, which comes back here after signing in, without what followed the address. Only `?ver=todo` of Bandeja is kept | The page, or 404 if this installation does not have it. Webs answers 403 to who does not have the section. The news, the issues and the two written guides about the interface (`/next/guias/interfaz/` and `/next/guias/primer-dia/`) answer 302 to their part of Ayuda |
| Any other under `/next/` | 404 | 404 |

A session that turns out to have ended while the page is asked for counts as none.

The usual addresses, those people know and keep (`/`, `/noticias/`, `/apps/crm/`…), answer 302 to their page with the same query, and are the ones to link: **`/` for Inicio, not `/next/`.** `src/frame-pages.mjs` has the list. A guest gets their own page at any of them.

- `/api/`, `/auth/`, `/m/<tool>/` and the addresses of the modules are not in that list. The page of a tool or of a module, without a session, does go to the sign-in, by `/?next=<path>`, and comes back.
- The fragments of the home that came before still lead to their page: `/#plan`, `/#results`, `/#studio`, `/#paid`, `/#webs`, `/#perfil`, `/#tus-incidencias`, and `/movil/#cliente`. `/#por-clasificar` stays in Inicio, on the first conversation without a client. They also survive the sign-in, unless the address says another `next`.
- `/#emergencia=<code>` is the [emergency sign-in](../without-plane.md#emergency-sign-in). The page takes the code out of the address and the history, and sends it once, in the body of `POST /auth/callback`.
- Every page of the portal links `/manifest.webmanifest`, so it can be installed. A phone that has it opens `/movil/`, or `/next/` in an installation without Plane. Once installed, `/sw.js` keeps only files with `?v=` that the portal marks as public and unchanging, and is emptied on signing out.

These can be linked and shared. Nothing in an address gives access: the page asks again.

| Address | What it opens |
|---|---|
| `/next/clientes/?cliente=<cl_…>` | The page of a client. The same answer if it does not exist and if the person may not see it. `periodo`: `last_7_days`, `last_30_days`, `month`, `last_month` or `last_90_days` |
| `/next/clientes/?buscar=<text>` | The list, filtered, 80 characters at most |
| `/next/estudio/?persona=<uuid>` | The pieces of a person, by their identifier in Plane. `mias=1`: those of who opens it. Also `proyecto=<uuid>`, `tipo=design` or `video`, `desde` and `hasta` (`YYYY-MM-DD`), `paso=hacer`, `curso`, `revision` or `publicar`, `vista=equipo` or `rendimiento`, and `aprobar=1`. A view, a step or an approval that this person has not opens their list. Half a period, or one of more than 180 days, is left out |
| `/next/planificador/?vista=accounts` | What one area has to do, instead of the month: `accounts`, `studio` or `paid`. Also `month=YYYY-MM`, `proyecto=<uuid>`, `show=late`, `tight`, `pending`, `live`, `alerts` or `undecided`, `type=vn` or `vo`, `brand` and `model` by their names in Plane, and `#campaign-<uuid>` |
| `/next/resultados/?cliente=<cl_…>` | The results of a client, or of `todos`, which any page may link: whoever does not read the ads, or has one client, gets their own, and with one client the ads of the projects that are not in their list go under it. Also `periodo`, as in Clientes, or `desde` and `hasta`; `antes_desde` and `antes_hasta`, `dato`, `fuente`, `por=channels` or `models`, and `serie=day` or `week` |
| `/next/bandeja/?ver=todo` | Everything that waits, by section: `#ha-entrado`, `#en-mis-piezas`, `#avisos` |
| `/next/webs/?web=<slug>` | The last version of a web, asked for each time it is opened: until it is known, nothing is decided or uploaded there. Also `version=<label>` and, to compare it, `con=<label>`. `?webs=admin`: its administration |
| `/next/incidencias/#ver=<owner>/<repository>/<number>` | An issue. `#crear`: the form. `#admin`: its administration |
| `/next/noticias/?tipo=<application>` | The news of that application |
| `/next/guias/?tipo=<application>` | The guides of that application |
| `/next/guias/?abrir=conexiones#app-<application>` | Its place in the map. `#component-<part>`: another part. `#que-vive-donde`: who owns what |
| `/next/perfil/?ver=<part>` | A part of Mi perfil: `menu`, `puesto`, `permisos`, `plane`, `claves`, `asistente`, `puestos` or `guardado`. The older `#mi-vista` leads to `menu` |

A filter that is not one of these is ignored.

**Closing is going back.** What a page opens over its list is a step of the history: `abre`, `nuevo`, `aprobar`, `cliente`, `web`, `abrir`, `#campaign-<uuid>` and, in Mi perfil, `ver`. Closing it takes back every step since the list, whether it is closed with the way back, the cross, Escape or by finishing with it. Back then leads to where the person was before the list and does not open it again, and the list is where it was. Who arrived by the address of something open gets the list in its place. Another view, a filter or a period are still steps. A page of the portal gets all this from `overList`, in [`over-list.js`](../../public/_frame/v1/over-list.js), and writes no steps by itself.

**Four pages end with the proposed design,** and what linked them goes on working, with what follows `?` and `#`. Until then each one
still opens. The table is `RETIRED`, in [`src/frame-pages.mjs`](../../src/frame-pages.mjs).

| Address | Where it leads |
|---|---|
| `/next/bandeja/` | Inicio. `#ha-entrado`: «Te toca». `#en-mis-piezas` and `#avisos`: «Ha llegado». `?ver=todo`: the same, with what was already seen |
| `/next/aplicaciones/` | The applications in Ayuda. `#app-<application>`: that one |
| `/next/herramientas/` | «Menú completo» |
| `/next/conexiones/` | The map in Ayuda, at the same places |

## What the server says

`GET /auth/session` tells the frame what this installation has and what this person may use. A field that is missing is a no, except `installed`.

| Field | It is there when |
|---|---|
| `search: true` | The [search](oiksys-busqueda-v1.md) is on and the person is of the team |
| `views: true` | The [views](oiksys-views-v1.md) are on, there is Plane and the person is of the team |
| `client_access` | Always. `false`: guests may not enter, and their page shows no project |
| `plane_connected` | Always. `true` if the account of this session is connected to Plane. **It does not say that Plane answers** |
| `plane_connectable` | Always. `true` if this person can connect their account now, at `/auth/plane/connect` |
| `installed` | Only if a service is missing: see below |

**How many projects.** With Plane down, `plane_connected` is still `true`, `user.plane_role` is `null` and `user.projects` is empty. That is «not known», not zero. The list is Plane's only if `user.plane_role` is 5, 10, 15 or 20.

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

**If any of the three is missing,** the build leaves out what explains them together: Guías, Aplicaciones with the page of each one, Conexiones and the first page of Conectar. The menu does not have them and their addresses answer 404.

Without Plane, `GET /auth/metodos` answers `{"plane":false,"propio":true,"unico":true}`, the portal serves Administración at `/equipo/` if the installation has that section, and `capabilities.invitations` says whether invitations can be sent.

## Versions

- `v1` may gain files, tokens, components and themes, and change their values. A page sees it on the next load.
- Removing or renaming a token or a component, or changing what it means, is `/_frame/v2/`. `v1` stays while a page uses it.
