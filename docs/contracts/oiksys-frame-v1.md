# OikSys frame · `oiksys-frame.v1`

The [installation vocabulary](installation-vocabulary.md) determines the directory noun in the frame and local panel.

The interface of the portal: tokens, two themes, fonts and components that the
portal publishes at runtime under `/_frame/v1/`. A page links them; it does not bundle them, so a compatible change
reaches every page on reload without rebuilding a module.
Versioned JavaScript imports use a content hash in `?v=`, so a changed importer requests the new version on reload.
Every frame document names in its `<head>`, as `<link rel="modulepreload">`, each module its entry script imports
statically, with the address the import itself carries, so a first visit asks for them at once instead of one
level of imports after another (`src/frame-preload.mjs`). A module asked with `import()` (the search box, the role
notice) is not named, and neither are the pages of the modules, whose entry is their own.

**Status:** the only interface of the portal. Every page the portal builds is under `/next/`, and a page of a module
takes the same rail, tokens and look, whether it links the frame (`mount.js`) or the shell of the modules
(`oiksys-shell.v1`, see «The bridge»).

**In the [proposal](../interface-plan.md#5-the-proposal), not chosen yet:** the server writes the frame of every page
under `/next/` for the person who asks for it (the next section), and Inicio, Clientes and Todo are the pages of
[`oiksys-work.v1`](oiksys-work-v1.md). The previous Inicio and Clientes stay in the repository, unused, until the owner
chooses. «Inicio is the panel», «The notice of Inicio», «The line of the first week», the blocks of «Views» and
«Clientes» describe them, and go with them. The same server writes the rail, header and phone bar of a module in `frame.json`.

## The frame written by the server

A document of the build has marks (`<!--ok:menu-->`, `foot`, `tabs`, `name`, `role`, `initials`, `catalogue`, `data`) and
`<body class="ok ok-work">`. On each request `src/server.mjs` gets what this person may open (`src/person-menu.mjs`) and
`writeFrame` (`src/frame-person.mjs`) fills the marks. [`oiksys-work.v1`](oiksys-work-v1.md#1-the-page-the-server-writes) says
with what.

- **It is of one person.** The answer is always the whole document, `Cache-Control: private, no-store`, also to a
  conditional or a range request. A guest never gets it.
- **Nothing of it is asked again.** The menu, the name and Todo are on screen before any script. The scripts start what is
  pressed (`work-frame.js`), and a page that has not changed yet goes on calling `startFrame()` of `shell.js`, which on a
  written page draws neither the menu nor the person.
- **The end of the session.** When a read says 401, the page asks `/auth/session`. If that is 401 too, it empties itself and
  loads again, and the server answers with the sign-in, which comes back to the same address. If the session is open, only
  the part that failed says so. On the older pages, `read` of `dom.js` tells it with the event `ok:refused`.
- **Signing out** empties what was half written in the tab, and a page the browser kept is asked again before it is seen.
  When it cannot be done, the button says so and can be pressed again.
- **Who is signed in in this browser** is in `localStorage`, in `ok:person`: each written page puts the identifier of its
  person there, signing out leaves it empty, and a session that ended by itself, `ended`. A page that sees another value
  there, because the browser tells it or because somebody comes back to it, empties itself at once, its title included,
  without waiting for the server. Where the browser keeps nothing, it shows nothing until `/auth/session` answers.
  A page inside another one, the preview of «Tu empresa», writes nothing there: who is signed in is still who looks.
- **Coming back to the tab** reads again what the page gives to `returned(tell)`, and the document. Until a minute out of
  sight, what was there stays and is put right. After more, `<body data-ok-covered>` hides all but the frame until `tell(true)`
  ends; what cannot be read then does not come back, and the page offers to try again. `tell` returns its promise. The page of
  a guest does the same.
- **An entry whose module does not answer** has `data-ok-health` with its address, and gets «No disponible» beside its name.
- **«Ver como» and Mi vista** change the written menu in its place: the entries of the role, or the page asked again to the
  server. The person, the session and the permissions stay the same.

## What a page links

```html
<html lang="es" data-ok-theme-default="oiksys">
<head>
  <script src="/_frame/v1/pre.js"></script>
  <link rel="stylesheet" href="/_frame/v1/tokens.css">
  <link rel="stylesheet" href="/_frame/v1/frame.css">
</head>
<body class="ok">…</body>
```

| File | What it is |
|---|---|
| `/_frame/v1/pre.js` | Classic script, before the stylesheets. Sets `data-ok-theme` and `data-ok-mode` on `<html>` before the first paint and exposes `oiksysTheme` |
| `/_frame/v1/tokens.css` | The `--ok-*` custom properties for every theme and mode, and the `@font-face` rules |
| `/_frame/v1/frame.css` | Base and components. Every selector starts at the `.ok` element and goes down from it |
| `/_frame/v1/fonts/` | Archivo and JetBrains Mono (SIL OFL), versioned in the file name |
| `/_frame/v1/brand/` | `oiksys-mark-small.svg` (the mark as drawn for less than 48 px, that of the favicon) and `oiksys-wordmark.svg` (the name), which the build puts together in the corner of the frame (`brandLockup`); `oiksys-mark.svg` (the mark for larger sizes) and `oiksys-lockup.svg` (mark and name in one line). All with classes, so an inlined copy follows light and dark. And the OikSys favicons |
| `/_frame/v1/mount.js` | Module script for a page the shell does not render (a module): it puts the frame around the page's content. See «A page of a module» |
| `/_frame/v1/bridge.js`, `bridge.all.css` | Both module entry scripts import the bridge. Only a shell page needs the combined sheet (tokens, components and work styles). See «The bridge» |
| `/_frame/v1/frame.json` | Private response to GET or HEAD with a team session. Version 1 keeps `theme`, `issues`, `rail` and `top` and adds `bar`, `current`, `search` and `catalogue`. The build's template is never served directly |
| `/_frame/v1/work-frame.js`, `work.css`, `es-work.js` | What a written page shares, its styles and its Spanish. See «The frame written by the server» |
| `/_frame/v1/lib/` | `lit-html` and the menu script of Basecoat, copied by the build from their packages (`src/frame-libraries.mjs`) |
| `/_frame/v1/shell.js` | What every page inside the frame shares: drawer, theme and mode, who the person is, sign-out and the menu. Exports `startFrame()` and `menuReady`, a promise of the person's menu (`menuFor` of `menu-model.js`) for the pages that draw from it |
| `/_frame/v1/pages.js` | The pages of the portal: menu entry → address |
| `/_frame/v1/clients.js`, `clients-model.js` | Clientes (`/next/clientes/`): the person's clients and the page of one. See «Clientes» |
| `/_frame/v1/plan.js` | Plan, the month and area queues from `GET /api/sections/planner` (see [Plan](#plan-campaign-chain-and-area-queues)) |
| `/_frame/v1/company.js`, `company-state.js`, `company-model.js`, `company-view.js`, `company-logo.js`, `company-preview.js`, `company.css`, `es-company.js` | «Tu empresa» (`/next/empresa/`), proposed. See [`oiksys-company-v1`](oiksys-company-v1.md) |
| `/_frame/v1/company-brand.css` | The logo a company uploads, under the name of OikSys. Only a server that answers `oiksys-company.v1` links it |
| `/_frame/v1/dept.js`, `dept-model.js` | The page of a department (Paid Media): its lists, from `GET /api/sections/paid` with the person's filters. `dept-model.js` also holds the rules of a list and a row that Estudio keeps |
| `/_frame/v1/pieces.js`, `pieces-model.js`, `pieces-state.js`, `pieces-view.js`, `es-pieces.js`, `pieces.css` | Estudio › Piezas, in which step each piece is and approving the ones that wait (see «Estudio › Piezas»), from `GET /api/sections/studio` and `ready_to_publish` of `GET /api/sections/paid`. It approves through `POST /api/sections/studio/format-approvals` |
| `/_frame/v1/piece-sheet.js`, `piece-sheet.css` | What there is to know before a piece is approved, for Piezas and Inicio: its version, what nobody has answered, what came after, and the question. It links its own style. Inicio imports it with its `pieces` source, so a company without pieces never asks for it |
| `/_frame/v1/results.js`, `results-state.js`, `results-facts.js`, `results-view.js`, `results-chart.js`, `results.css` | Resultados (`/next/resultados/`): the last client and period this person saw, from `GET /api/sections/results` and `GET /api/sections/paid`, each only with its own permission (`results`, `paid`). See «Resultados» |
| `/_frame/v1/report.js`, `report-model.js` | The previous Resultados, a form. No page loads `report.js` since the interface proposal; `report-model.js` names the rows and the failures of the new one |
| `/_frame/v1/profile.js`, `profile-model.js` | Mi perfil: `page.js` and, in «Mi agente», the person's access to the WhatsApp agent, read from `GET /api/whatsapp-binding` and changed with `POST` (`{ action, binding_id, version }`, `X-CSRF-Token`) |
| `/_frame/v1/guides.js` | Guías: `page.js` and the video player, which reads `/guias/videos.json` |
| `/404.html`, `/403.html` | «Not found»: what the BFF answers, with 404, to a navigation (`Sec-Fetch-Mode: navigate` or `Accept: text/html`, GET or HEAD) that leads nowhere, under `/next/` or anywhere else, with or without a session. «No access»: the same for a page of the portal the person may not open (see «Saved addresses»). Static pages with no rail and no script but `pre.js`. Anything that is not a navigation still gets the plain text |
| `/_frame/v1/admins-model.js` | Who to ask for access: the names of `GET /api/bff/v1/administrators` and the sentence that names them, for `page.js`, `profile.js`, `plane-link.js` and `clients.js`: see «Who administers» |
| `/_frame/v1/page.js` | The script of a page with no data of its own: the frame and the page's filters (`data-ok-filter`, `data-ok-filter-value`, `data-ok-kind`, `data-ok-filter-group`). After a filter is pressed it writes how many items are shown in the page's status line, if it has one: `<p class="ok-sr" role="status" data-ok-filter-status data-ok-one="{n} …" data-ok-many="{n} …">`, empty until then. The chosen kind lives in the address, `?tipo=<kind>` («Todas» is the bare address): a press is a step of the history, Back shows the kind before, a copied address opens filtered and a kind the page does not offer is «Todas». It also calls `tableBoxes()` for a table the build wrote, and puts the names of who administers in a sentence marked `data-ok-admins-named` («Who administers») |
| `/_frame/v1/webs.js`, `webs-*.js`, `webs.css` | Webs (`/next/webs/`) uses the written frame and the permissions of [Webs](nexo-webs-v1.md). `?web=<slug>` opens the latest version, `version=<label>` selects another and `con=<label>` compares it. `?webs=admin` opens the owner's permissions and storage settings. Only the example server adds `cambios` (request changes), `actor_name` on decisions and a sandboxed preview base (`vista`) in the page data |
| `/_frame/v1/frame.js`, `entry.js`, `entry.css` | The scripts and the extra styles of Inicio and of the entry page, both at `/next/`. Not part of what a module links |
| `/_frame/v1/guest.js`, `guest-model.js`, `guest.css` | The page of a guest. See «The page of a guest» |
| `/_frame/v1/client-notices.js` | «Avisos de tus clientes» in Inicio, asked for only by who has them |
| `/_frame/v1/menu-model.js`, `session-model.js`, `inicio.js`, `inicio-model.js`, `work-model.js`, `notices-model.js`, `org-model.js`, `day-model.js`, `dom.js`, `es.js`, `icons.js` | What those import: the menu decision, the session decisions, the first Inicio, DOM helpers, the Spanish strings and the icon set the build copies from `src/icons.mjs` |

**Installing.** Every document the portal builds under `/next/` (the pages of the frame and the entry page) also
links `/manifest.webmanifest`, so the browser offers «Instalar aplicación». The manifest opens `/movil/`, the address
of the phones that already have the application, which leads to Inicio («Usual addresses»);
`tests/frame-install.test.mjs` walks every built document. A page a module serves does not link it.
Inicio registers `/sw.js` when it runs as the installed application (`display-mode: standalone`): that worker keeps
only files with a fingerprint in their address and is emptied on signing out. A browser tab does not register it.

Everything is same-origin and CSP-safe: no inline styles or scripts, no `@import`, no third-party URL.

- **Isolation.** `frame.css` styles only the element with `.ok` and what is inside it: an `.ok-*` class outside an
  `.ok` ancestor gets nothing. `tokens.css` only sets `--ok-*` custom properties on the root element.
- **Freshness.** The scripts and stylesheets have fixed URLs and are served with `Cache-Control: public, no-cache`
  and a content ETag: the browser revalidates them on every load, so a page never mixes a new document with an old
  stylesheet. Fonts carry their version in the file name and keep the ordinary one-hour policy.

## Themes and modes

A theme is one set of values for the tokens; structure, markup and components are the same in every theme.

| Attribute on `<html>` | Values | Without it |
|---|---|---|
| `data-ok-theme` | `oiksys`, `company` (the installation's own theme: `theme.css`) | `oiksys` |
| `data-ok-mode` | `light`, `dark` | `light` |
| `data-ok-theme-default` | The installation's default theme. The build writes it into the published `pre.js` (and into the pages it renders), so a module's page gets it without knowing the installation | `oiksys` |

- `oiksys` is the product's own look: blue (cyan in dark), Archivo, JetBrains Mono for figures and labels, square
  corners. It is what a person sees unless they or their installation choose another.
- `company` is the look of the company that installs OikSys: its colours, type and shape are only in the `theme.css` of
  the installation, never in the product, and its own fonts go in the installation's public files, under `/brand/`.
- `pre.js` applies, in this order: the person's choice in this browser (`localStorage` `ok:theme`, `ok:mode`), then
  the installation default, then the system colour scheme for the mode. Unknown values are ignored.
- Every time theme or mode is applied (a choice, `oiksysTheme.set()` from anywhere, the system changing its colour
  scheme) `pre.js` dispatches an `oiksys:theme` event on `document`. `shell.js` marks the switches
  (`data-ok-theme-set`, `data-ok-mode-set`) on it, so they always show what is applied.
- `oiksysTheme.get()` returns `{ theme, mode, chosen }`. `oiksysTheme.set({ theme, mode })` applies a choice and
  stores it; `null` returns that part to the default or to the system. Where the browser blocks storage the choice
  still applies to the current document and is lost on reload.
- The three pieces of the OikSys mark (`--ok-piece-people`, `--ok-piece-agents`, `--ok-piece-apps`) and its wordmark
  (`--ok-wordmark`) are blue and ink in light, cyan and white in dark, in every theme. A theme never recolours the mark.

Adding a theme means adding its two blocks to `tokens.css` and its name to `pre.js`. `tests/frame-tokens.test.mjs`
reads the themes from `tokens.css`, so the new one must define every colour token, reach WCAG 2.2 AA in the pairs the
components paint, and be known to `pre.js`.

## Tokens

| Group | Tokens |
|---|---|
| Ground and lines | `--ok-bg`, `--ok-surface`, `--ok-surface-2`, `--ok-raised`, `--ok-line`, `--ok-line-strong` (control borders, 3:1), `--ok-shadow` (menus and dialogs), `--ok-shadow-1` (a card on the ground) and `--ok-shadow-2` (a card under the pointer; both a zero transparent shadow in dark and in the `oiksys` theme, where depth is lightness or a hairline: never `none`, because the frame composes them in a shadow list with an outline and `none` there would void the whole declaration), `--ok-scrim` (the veil behind a dialog and the drawer), `--ok-scheme` (`light` or `dark`: the `color-scheme` a native control is drawn for, used by the checkbox of `.ok-check`) |
| Text | `--ok-fg`, `--ok-fg-2`, `--ok-fg-3` (all 4.5:1 on every ground) |
| Accent | `--ok-accent` with `--ok-on-accent`; `--ok-accent-soft` with `--ok-on-accent-soft`; `--ok-marker` (highlight under text) |
| Entry field | `--ok-hero` with `--ok-on-hero`; `--ok-hero-marker` with `--ok-on-hero-marker`; `--ok-hero-piece-people`, `--ok-hero-piece-agents`, `--ok-hero-piece-apps` and `--ok-hero-disc` (the mark on that field) |
| Action | `--ok-action`, `--ok-on-action`, `--ok-action-hover`, `--ok-action-mark` |
| Links and focus | `--ok-link`, `--ok-link-line`, `--ok-focus`, `--ok-focus-w` |
| Status | `--ok-good`, `--ok-bad`, `--ok-warn`, `--ok-info`, each with its ground: `--ok-good-soft`, `--ok-bad-soft`, `--ok-warn-soft`, `--ok-info-soft`. Green and red mean good and bad, not up and down |
| Type | `--ok-font`, `--ok-font-head`, `--ok-font-num`, `--ok-head-weight`, `--ok-head-stretch`, `--ok-head-tracking`, `--ok-num-tracking`; labels `--ok-label-font`, `--ok-label-case`, `--ok-label-tracking`, `--ok-label-size`; sizes in `rem` `--ok-t-caption`, `--ok-t-small`, `--ok-t-body`, `--ok-t-lead`, `--ok-t-title`, `--ok-t-h2`, `--ok-t-h1`, `--ok-t-figure`, `--ok-t-figure-sm` (a figure inside a card); line heights `--ok-lh-tight`, `--ok-lh-body` |
| Space and size | `--ok-sp-1`, `--ok-sp-2`, `--ok-sp-3`, `--ok-sp-4`, `--ok-sp-5`, `--ok-sp-6`, `--ok-sp-7` (4 to 48 px); control heights `--ok-h` (36 px), `--ok-h-sm` (32 px), `--ok-h-lg` (44 px), all 44 px on touch; `--ok-row`, `--ok-rail-w` |
| Mark | `--ok-piece-people`, `--ok-piece-agents`, `--ok-piece-apps`, `--ok-wordmark` |
| Shape and motion | `--ok-r-ctl`, `--ok-r-card`, `--ok-r-sheet`, `--ok-r-pill`, `--ok-ease`, `--ok-dur` (0 with reduced motion) |

A module's own CSS may read any token. It must not redefine them.

## Components

Each is plain HTML with the class named here; the sample page shows the markup of all of them.

| Component | Classes | Notes |
|---|---|---|
| Frame | `.ok-app`, `.ok-main`, `.ok-top`, `.ok-top-grow`, `.ok-top-me` (the person in the bar, only where the rail is a drawer), `.ok-sheet` (`.is-bare`: a panel such as Inicio, Clientes, Piezas or Plan has no paper; its cards sit on the ground) | Rail, top bar and one sheet for the page. A card never holds a second bordered box: a card inside a card is a sunk well, and figures inside a card are a band between two hairlines |
| Mark | `.ok-lockup`, `.ok-piece-people`, `.ok-piece-agents`, `.ok-piece-apps`, `.ok-wordmark` | The classes of the inlined SVG; they take the mark tokens |
| OikSys first, the company under it | `.ok-brandset` (`.is-beside`: the mark at the left of the two lines; `.is-above`: over them), `.ok-brand-mark`, `.ok-brand-name`, `.ok-brand-company`, `.ok-top-brand` (the same brand in the bar, only where the rail is a drawer), `.ok-company-logo` | The mark and the name of OikSys and, under them, the name of the company of the installation as text, in every theme and with a logo or without one ([`oiksys-company-v1`](oiksys-company-v1.md) proposes the logo there): in the rail, in the bar of narrow screens, in the entry page and in the pages outside a session. One word in `src/render-frame.mjs`, `BRAND_FORM`, chooses between the two forms for all of them. A long name takes the lines it needs in the rail and is cut on one line in the bar. The company's logo (`site.json` of the installation, `installation.logo`: an SVG of the site under `/brand/`, its dark shapes `currentColor`) is inlined at the door of the entry page, with the company's name as its accessible name; without one, an `.ok-inst` chip says the name there. The icon of the tab goes with the look: the site's own (`/brand/favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`) when the installation has a logo and its default theme is `company`, and the frame's otherwise |
| Navigation rail and drawer | `.ok-rail`, `.ok-brand`, `.ok-inst` (`.ok-inst-mark`), `.ok-nav-group` (the title of a work area), `.ok-nav`, `.ok-nav-more` (a folded group on `<details>`), `.ok-count`, `.ok-rail-foot`, `.ok-me` (the person: a link to Mi perfil), `.ok-avatar`, `.ok-menu-btn`, `.ok-scrim` | The current page is `aria-current="page"`. Only the list of entries (`[data-ok-menu]`) scrolls: the foot (`.ok-rail-foot`: Administración and the person) stays at the bottom of the rail and of the drawer, on a laptop of 768 px too; below a few entries' height the whole rail scrolls. The edge of the list that still hides entries shows a soft shade (top, bottom or both), drawn under the entries; none when everything fits. Below 960 px the rail is a drawer opened with `data-open`: focus moves into it, the page behind is `inert`, Escape closes it and focus returns to the menu button. Widening past 960 px closes an open drawer and clears `inert` |
| Page heading and breadcrumbs | `.ok-ph`, `.ok-ph-main`, `.ok-h1`, `.ok-h2`, `.ok-lede`, `.ok-mark`, `.ok-meta`, `.ok-crumbs`, `.ok-fresh` (`.is-stale`) | One `.ok-h1` per page. A heading with links (Inicio's blocks) is a `div.ok-h2` row holding the `h2.ok-h2` and the links beside it, never inside it: the heading's name is its title. The first link shown goes to the end of the row and the next follow it |
| Button and link | `.ok-btn` (`.is-primary`, `.is-quiet`, `.is-sm`, `.is-lg`, `.is-icon`), `.ok-btn-mark`, `.ok-link` | One primary action per view. Disabled through `disabled` or `aria-disabled="true"` |
| Text field | `.ok-field` (`.is-inline`: label beside the control; on a phone a text box goes under its label and takes the row), `.ok-field-label`, `.ok-input`, `.ok-hint`, `.ok-field-error` | An invalid field carries `aria-invalid="true"` and `aria-describedby` to its error text |
| Select and filters | `.ok-select` around a native `<select>`, `.ok-seg`, `.ok-filters` (`.is-bar`: a row of filters above what they filter) | Segments use `aria-pressed` or `aria-checked` |
| Tabs | `.ok-tabs`, `.ok-tab` | Links between pages inside a `<nav>`, the current one with `aria-current="page"`. Tabs that swap panels in place use `role="tab"` with `aria-selected`, and then the page must implement the whole pattern (panels, arrow keys, roving `tabindex`). Scrolls sideways when it does not fit |
| Card and section | `.ok-section`, `.ok-card` (`.is-sunk`), `.ok-cols`, `.ok-grid` (cards side by side, as many as fit; `.is-pairs`: an even number of cards, two by two and of one height, an `.ok-app-card` there with what it holds from its top; `.is-fill`: the cards there are share the whole row, at one height), `.ok-app-card` with `.ok-app-head`, `.ok-app-ic` (the icon of the application, in the accent), `.ok-app-more` and `.ok-app-actions`, `.ok-org` (the content of «Mi organización»: the area's name, the figures and the table under them), `.ok-block` (a card that holds one list), `.ok-area` (on a card: a work area with its counters flush to the card's edges and its applications as buttons; no page draws one since #1234) | A section inside the sheet needs no card; cards are never nested |
| Metric and comparison | `.ok-metrics` (`.is-strip`: the strip of notices of Inicio, as many across as fit and two on a phone; the last row shares the whole width, so an odd notice out takes both columns and no cell is empty), `.ok-metric`, `.ok-figure` (`.is-unknown`), `.ok-delta` (`.is-good`, `.is-bad`), `.ok-pace` on `<progress>` (`.is-over`), `.ok-num`, `.ok-notice` (`.is-hot`: a metric that is a link to something waiting) | An unknown value is «—» with `.is-unknown`, never zero. A delta painted as good or bad also says so in words (visible, or `.ok-sr` in a dense table) |
| Data table | `.ok-table-wrap`, `.ok-table` (`.is-dense`), `.is-num` | Row and column headers with `scope`. The wrapper scrolls sideways and is focusable. A heading much longer than its figures shows a short text at every width and on paper, and keeps the whole one for screen readers, read once (the short one `aria-hidden`, the whole one `.ok-sr`). On a phone (≤30rem) the column headings and the badges in cells wrap and cells keep half the room, so a table of a few columns fits before it scrolls. The wrapper is `tableBox(attrs, table)` of `dom.js`: it is a keyboard stop (`tabindex="0"`) while it can scroll, and not on a phone when its table is in its phone form, where there is nothing to scroll. A table of figures per row takes its **phone form** with `.is-rows` (`phoneRows(table)` of `dom.js`): on a phone each row is a block, its row heading on top and each figure on its own line beside the name of its column (`data-ok-label` on the cell, taken from the column heading; drawn with `::before` and silent for a screen reader, which keeps the column headings off screen). `phoneRows` also writes the table roles (`table`, `rowgroup`, `row`, `columnheader`, `rowheader`, `cell`), which a table drawn as blocks would lose. A cell that spans columns stands alone; a row held behind «Ver N más» stays held; wider than a phone, and on paper, the table is a table. With `.is-text` beside `.is-rows` the cells are sentences, not figures: the name of the column goes above its text, both from the left («Qué vive dónde» of «Cómo se conecta», which the build writes with the roles and labels already in place; `tableBoxes()` of `dom.js`, called by `page.js`, treats the box of such a table as `tableBox` does). `dom.js` listens to the width only from the first table box on: a page without tables, as the bridge on a v1 page, gets no listener |
| The path and the line | `.ok-track` (its steps: `.is-done`, `.is-now`, `.is-stopped`), `.ok-spark` on an inline `<svg>` (a `polyline` and a `circle` for the last day) | The steps of a piece or a campaign, drawn; always with the step in words beside it, and the drawing itself `aria-hidden`. A line only where a daily series exists. Widths come from the number of steps and from SVG attributes: never an inline style |
| Status badge and alert | `.ok-badge` (`.is-accent`, `.is-good`, `.is-bad`, `.is-warn`, `.is-info`), `.ok-dot` (`.is-bad`), `.ok-alert` (same modifiers) | Status always carries text; colour is never the only signal. An alert's last child, after its text, is its action: at the end of the line, or under the text on a phone when both do not fit |
| Video | `.ok-videos`, `.ok-video` (`.is-featured`), `.ok-video-poster` (`.is-soon`), `.ok-video-len`, `.ok-video-body`, `.ok-chapters`, `.ok-more` on `<details>`, `dialog.ok-dialog.ok-player` | The poster is a `<button>` named with the title and the length; nothing of the video loads before it is pressed. The current chapter carries `aria-current` |
| Chips | `.ok-chips`, `.ok-chip` with `.ok-chip-n` | Buttons with `aria-pressed` that choose one of a set; the number is how many it holds |
| Board | `.ok-boards`, `.ok-board`, `.ok-board-h`, `.ok-board-row` (`.ok-board-cols` for its headings), `.ok-board-who`, `.ok-board-cell` (`.is-prev`), `.ok-board-when`, `.ok-piece` (`.has-alert`) with `.ok-piece-alert`, `.ok-piece-tags`, `.ok-piece-kpis`, `.ok-piece-foot`, `.ok-facts` on `<dl>` | Rows of one thing across two moments. On a narrow screen each cell is named (`.ok-board-when`) and the column headings leave. An alert is a sentence, not only a border |
| Form | `.ok-form`, `.ok-form-row`, `.ok-fieldset` (`.is-inline`) with a `<legend>` | A form is a column of rows; a row wraps. Fields keep their `<label>` |
| Report and chart | `.ok-report`, `.ok-report-unit`, `.ok-chart` on `<figure>` with `.ok-chart-grid`, `.ok-chart-now`, `.ok-chart-before`, `.ok-legend` (`.is-now`, `.is-before`) | Two periods on one scale: the current one solid, the previous one dashed, so they differ by more than colour. Every chart offers its values as a table |
| Map of connections | `.ok-map` on `<figure>`, `.ok-dg-wide` around `svg.ok-dg` (`.ok-dg-node`, `.ok-dg-center`, `.ok-dg-core`, `.ok-dg-label`, `.ok-dg-sub`, `.ok-dg-core-label`, `.ok-dg-start`, `.ok-dg-edge`, `.ok-dg-dashed`, `.ok-dg-head`, `.ok-dg-flow-number`), `.ok-dg-legend` with `.ok-dg-n`, `.ok-dg-tall` | The drawing has a title and each box is a link; its numbered arrows are explained in the legend. Up to 60rem the drawing gives way to the same graph in words (`.ok-dg-tall`). By touch the name of each box of the map in words and each of its connections is a 44 px line, as is a link that stands alone under a card, under a video or beside the page heading («Ficha en Aplicaciones», «Ver guía», «Qué vive dónde»); a link in a cell of a table keeps its size and takes the 44 px around it |
| Document and address | `.ok-doc` (a written document inside a page: headings, prose and a table), `.ok-copy` (an address in `<code>` with the button that copies it) | The button says what it did («Copiado») in its own text |
| Choice and approval | `label.ok-check` around a checkbox, `.ok-approval-actions`, `dialog.ok-dialog.ok-approval` | What is chosen is listed again in the dialog before anything is sent |
| Dialog | `dialog.ok-dialog`, `.ok-dialog-h`, `.ok-dialog-b`, `.ok-dialog-f` | A native `<dialog>` opened with `showModal()` |
| Work list and feed | `.ok-list` (`.is-plain`: rows without the marker column), `.ok-item` (`.is-now`: on now, the marker filled with the accent; `.is-late`: late, the marker in the bad tone, as the `.ok-label` of its group; `.is-link`: the row is one link, the title's link covers it and `.ok-item-go` is its chevron, `aria-hidden`), `.ok-item-title`, `.ok-feed` (`.is-people`: who did what, with an `.ok-avatar`, an `.ok-feed-link`, and `.is-unread` on the row with an `.ok-dot` when the person has not read it), `.ok-prose` | `.is-now` marks what asks something of the person today. `.ok-prose` holds published text (paragraphs, lists, links, code) |
| States | `.ok-skel` (`.is-figure`), `.ok-loading` (a list on its way: lines of `.ok-skel`, its text for screen readers), `.ok-state` (`.is-center`), `.ok-outside` with `.ok-outside-title` (a whole page with no rail: «not found»), `.ok-standin-actions` (the ways out of a page that stands in for a module: «The stand-in pages») | Loading, empty, failed and denied are different states with their own text |
| Helpers | `.ok-sr`, `.ok-ic`, `.ok-label`, `.ok-skip` | Visually hidden text, line icons, small labels; «skip to content», the first link of the rail (`data-ok-skip`), shown only with the focus: it moves the focus to the page's `<main>` |

No text lives in the CSS. Interface strings stay in the page that renders them.

## The pages and the entry page at `/next/`

The BFF decides which built file answers an address (`src/frame-entry.mjs`, called from `src/server.mjs`).

| Request | No session | With a session |
|---|---|---|
| `GET /next/` | The entry page | Inicio (a guest gets the page of a guest) |
| `GET /next` | 302 to `/next/` | 302 to `/next/` |
| `GET /next/<page>/` of a page of `pages.js`, or of one of the two written guides that are not in it | 302 to `/next/?next=/next/<page>/`: the entry page, which brings the person back after signing in | The page, after the checks of the session (a guest gets the page of a guest) |
| Anything else under `/next/` | 404 | 404 |

If authentication ends a session during a page request, the same request follows the signed-out route,
including the checked return path. This applies to portal, tool and module pages, including Administración.
API calls keep their 401.
A temporary outage that leaves the session valid still reports a failure. The two local examples issue
48-hour sessions. The default lifetime of a real portal session remains eight hours.

**Usual addresses.** People keep addresses in bookmarks, in messages and in the texts of the portal: `/noticias/`,
`/apps/plane/`, `/incidencias/`… A `GET` or `HEAD` of one answers `302` to its page, with the query string kept and
`Cache-Control: no-store`, with or without a session. The addresses are the paths of the one table
`src/frame-pages.mjs` (also as `…/index.html` or without the final slash), and `/` itself, which leads to `/next/`.
A section of Inicio (`/#plan`, `/#results`…) is no path: the redirect
of `/` adds no fragment, the browser keeps the one it had, and Inicio sends it to its page (`MOVED` in
`menu-model.js` holds two more: `/#tus-incidencias` leads to Incidencias and `/movil/#cliente` to Clientes). Five
addresses that no page has any more go on working:
- `/shell/` (also `/shell/index.html`) leads to Inicio (`ALIASES` in `src/frame-pages.mjs`); `/shell/#webs` then goes on from Inicio like any fragment of `/`.
- `/bienvenida/` leads to Guías (`ALIASES`): the videos of that page are there, and the notice about the role is in Inicio.
- `/movil/` leads to Inicio (`ALIASES`): it is where the application installed on a phone opens (the `start_url` of `/manifest.webmanifest`, which stays as it is).
- `/tu-proyecto/` leads to Inicio (`ALIASES`): the BFF serves the page of a guest at whatever address a guest asks for.
- `/next/aplicaciones/#conexiones` (what `/aplicaciones/#conexiones` becomes) is replaced by `/next/conexiones/` when the page loads (`page.js`, before the frame starts).

Nothing else is
redirected (`/api/*`, `/auth/*`, `/_shell/*`, `/_frame/*`, the modules, `/m/*`, `/next/*`). A test fails if `pages.js`
and the table differ. The settings `OIKSYS_BFF_NEW_FRAME` and `OIKSYS_BFF_FRAME_DEFAULT`, which turned this interface
on beside the previous one, are not read any more: an installation that still has them starts as any other.

- **No new session, cookie, token or header.** The pages use what the BFF already serves: `/auth/metodos` and the
  sign-in routes on the entry page; `/auth/session`, `/roles.json`, `/api/herramientas/v1`, `/auth/logout` and, for a
  person without a role, `/api/bff/v1/my-permissions` in the frame.
- **The installation decides the menu.** The frame reads its role matrix and the optional `areas` and
  `menuLabels` described in [the access contract](oiksys-access-v1.md#installation-matrix). An area with no visible
  entries disappears. Ungrouped sections go above the areas, except for administration at the foot. The external
  Plane link belongs in the area that contains `studio`, or the first area otherwise. With a flat menu it goes at
  the top. A module whose `health` answers with a 5xx, not at all or after 5 s has «No disponible» beside its name
  ([the shell's contract](oiksys-shell-v1.md#how-the-module-appears-in-the-menu)); its link stays. The interface and first-day guides use those same names and groups. Signing out is in Mi perfil.
  The server decides access on every request.
  A team member **without a role** also gets Anuncios, CRM and Tableros when their own grants
  let them read that app (`leer` with `all: true` or with some client in `GET /api/bff/v1/my-permissions`,
  `readableApps` of `menu-model.js`). Only that person asks, with a 4 s limit; a failure, a late or a malformed answer
  leaves the menu without them. Inicio's «Áreas» follows the same menu. With a role, or for a guest, nothing changes.
- **The menu and the person are always in view**. On
  a wide screen the rail shows both. Where the rail is a drawer (up to 960 px), the bar that stays at the top has
  the menu button, the brand (`.ok-top-brand`, a link to Inicio) and, at its end, the person: `.ok-top-me`, the
  avatar with the person's initials as a link to Mi perfil (`[data-ok-top-me]`, `[data-ok-top-initials]`; its name
  for a screen reader is «Mi perfil»; 44 px to touch; `aria-current="page"` in Mi perfil). Both are part of the bar's
  markup (`frameChrome`, so `frame.json` and the bridge carry them into every module with no change to the module) and
  are not shown on a wide screen, where the rail has them. The bar is drawn in the order of the document.
- **An old link to a section, without a session.** `/#results` and the like reach the entry page with their fragment
  (the redirect of `/` keeps it), and signing in would lose it. `entry.js` reads it: the way back it gives the
  sign-in routes is that section's page (`pageOfFragment`, the same rule Inicio uses with a session). A `next` in the
  address comes first; an unknown fragment or `#home` leads to Inicio.
- **The emergency link** (`src/auth-oidc/emergencia.mjs`). `/#emergencia=<43 characters>` carries a code of one use.
  `entry.js` takes it out of the address and the history before anything else and sends it only in the body of
  `POST /auth/callback` (`{ emergency }`); with a session it goes to Inicio, and otherwise one of two notices says that
  the link is not valid or that it could not be completed.
- **Installation.** `content/site.json` → `installation: { name, theme, plane }` gives the name shown under
  «OikSys», the default theme (`data-ok-theme-default`) and the address of its Plane (and `newInterfaceUntil`, «The line of the first week» below). A person changes theme and mode in Mi perfil → Aspecto (`/next/perfil/`), never in the rail: the rail only links to the profile and signs out. Any `[data-ok-theme-set]` or `[data-ok-mode-set]` button on a page is wired by `shell.js`.
- **Inicio is the panel**. Top to
  bottom, and in one column on a phone: «Avisos», one strip; «Accesos rápidos», one row; «Te toca hoy» with «Notificaciones» beside it; «Mi
  organización»; then «Tus clientes» with «Por clasificar» beside it.
  - **«Avisos»** (`work.notices`) is one strip (`.ok-metrics.is-strip`) with what waits in the departments the
    person sees (`GET /api/sections/notices`, `nexo-avisos.v1`), **the most important first**: Jev's alerts, offers
    with ads still running, pieces in review, pieces ready to publish, conversations to classify (the order of
    `NOTICES` in `notices-model.js`). Each notice is a link: to its page, and
    Reception's to «Por clasificar» below. Nothing is shown at zero; with nothing waiting the block says «Nada espera
    ahora»; when the notices do not answer it says so in one line with «Reintentar». The cards per area of the first
    panel are gone.
  - **«Accesos rápidos»** (`quick.access`) is a block of its own under the strip: a row of small buttons, each
    with the icon and the name of its entry, **the first entries of the person's view** (`view.menu` of
    [`oiksys-views.v1`](oiksys-views-v1.md)), in the view's order and without Inicio: at most six (`QUICK_MAX`), sections,
    modules and team tools alike. `quickAccess` in `views-model.js` decides them from the entries `menuFor` returned
    for this person, so one they may not see takes no place and the row and the rail always agree. Without a view
    that arranges (the built-in one, Views off, a failed read) they are the first of the frame's own menu: the top,
    the work areas (Plane opens in a new tab) and the tools. It reads and stores nothing: the person chooses their
    shortcuts by ordering the menu in Mi perfil → Mi vista, whose editor marks them («Acceso rápido»). The section
    is built hidden and stays so with no entry; a view that does not name the block has no shortcuts.
  - **«Mi organización»** (`org.work`, `org-model.js`, `.ok-org`) is the open work of the team per person, one part
    per area under the area's name. Today it has one, «Estudio», from the
    read of its page (`GET /api/sections/studio`, `nexo-estudio.v1` and `v2`, with no filter): three figures (open
    pieces, late ones, pieces to review) and one row per person with the same three, from the most late pieces to
    the fewest. `pending` gives the open pieces and who has them (`assignees`), and a piece is late when its
    `due_date` is before today; `to_review` gives what waits for each reviewer (`reviewers`). A piece counts once in
    the totals and once for each person assigned to it; a piece with nobody is «Sin asignar». A person's name leads
    to Piezas with that person's pieces (`/next/estudio/?persona=<id>`: the address Piezas itself defines, `opening`
    in `pieces-model.js`, see «Estudio › Piezas»; only for an ID that is a UUID, the one it accepts). **Both lists are paged by
    cursor**: Inicio reads up to four pages (`ORG_READS`; one request carries the cursor of every list with a page
    left), and asks for no further page once 8 s have gone by since the first read started (`ORG_BUDGET_MS`; a
    further page waits only for what is left of them, `orgNext`). When a list still has one, its figures carry «+» («o más» for a screen reader) and a line says they
    are a minimum; a page after the first that fails leaves what was read, also as a minimum. A list that does not
    arrive is «—» and is named, never zero; with neither list the block says «no disponible» with «Reintentar». Who
    does not see Estudio in the role matrix, or gets 403, has no block. Only Estudio has a read with people today.
  Notifications show what happened in the person's pieces (`GET /api/sections/notifications`,
  `nexo-notificaciones.v1`) and hide on 403. «Por clasificar» first reads `GET /api/reception/v1/summary`.
  A first-page 403 or 404 there tries `GET /api/sections/inbox` (`nexo-recepcion.v1`), which reads Plane's
  intake under the signed-in person's own Plane authorization. «Más antiguos» keeps using the selected
  source and its cursor. If access is denied after source selection, «Por clasificar» stays visible with
  an access message and no items or count. A missing Plane link uses the state below. A timeout or outage
  offers a retry on the selected source. The first page shows six
  conversations and keeps the rest of that page (Plane returns up to fifty) behind «Ver N más», which reveals them
  without another request and then offers «Más antiguos»; a page asked for with «Más antiguos» is shown whole. «Te toca hoy»
  is the daily plan the BFF already builds (`GET /api/sections/plan`, `nexo-plan.v1`):
  at most seven actions, Jev and offers only for who sees Paid Media, and the sources that did not answer
  named. Those seven are grouped **by urgency**, from the date each one brings, against the plan's own day and zone
  (`day`, `timezone`; the browser's without them): «Con retraso» (before today), «Hoy», «Esta semana» (up to
  Sunday), «Más adelante» and «Sin fecha», each group in the order the BFF gave (`urgencyOf` and `groups` in
  `work-model.js`). A group has its title unless the only group is today's. **Only a deadline makes something
  late**: a piece's due date or an offer's last day. For Reception and Jev the date is the day it arrived, so what
  came in before today is in «Hoy» and keeps its relative date («Ayer»). Its links open the installation's Plane (`installation.plane` in `content/site.json`) and only inside the
  person's workspace. The clients block is the Ads summary with the numbers of `/inicio-anuncios.js` (same
  arithmetic). It reads `GET /api/anuncios/v1/clients` and then every client's totals in one request,
  `GET /api/anuncios/v1/clients/totals?period=last_30_days` (`oiksys-ads.clients-totals.v1`): a client with `error`
  is named as not read, a client the answer omits is not shown. Only when that read answers 404 or 405 (an Anuncios
  image without it) does Inicio ask `/clients/<id>/totals` once per client, as before, for the rest of the page load;
  any other failure of the batch read is the block's failure, never zeros. Each block fails alone; loading, empty, denied, incomplete and failed are separate states.
- **Plane section connection.** GET `results`, `studio`, `paid`, `today`,
  `inbox`, `notifications`, `notices`, `plan` and `planner` under `/api/sections/` require Plane. After authentication
  and section permission checks, an OikSys session without Plane credentials receives 409 with
  `{"error":{"code":"plane_link_required","connect":"/auth/plane/connect"}}` and `Cache-Control: private, no-store`.
  `connect` is omitted when the installation does not enable the existing connection route, when the session uses
  emergency access, or when the identity map does not link the person to a Plane user: that route rejects all
  three, and the page then tells the person to ask an administrator. When present it is a
  fixed same-site path. The response preserves the session and makes no Plane request. Anonymous and forbidden
  requests retain 401 and 403. Plane outages and rejected credentials retain their existing handling.
- **Without a Plane link.** The frame reads that 409 as its own state, never as a failure (`/_frame/v1/plane-link.js`):
  nothing is retried and no «Reintentar» is offered, because asking again gives the same answer. A whole block or
  page that reads Plane («Te toca hoy», Estudio, Paid Media, Plan, Resultados) shows «Falta conectar tu
  cuenta de Plane» with one sentence and, when the answer brings `connect`, the button «Conectar con Plane» to that
  address; without `connect` it says to ask who administers, naming them when it can («Who administers»), and offers
  no link. A small block (Notificaciones, Por clasificar, the counters of an area card) says it in one line with no
  link: every read of Plane needs the same link, so the main block of the page («Te toca hoy» in Inicio) always shows
  the whole state and the only button. In Inicio, when the role notice is shown too, it moves below the row of «Te
  toca hoy»: what blocks everything is read first. `connect` is used only when it
  is a path of this site (it starts with one `/`); anything else is treated as absent. The link adds
  `?next=<the page's path>` when the BFF would accept that address, so the connection comes back to the page the
  person was on. Resultados reads the report of one client, and a session without Plane has none: there
  the state comes from the session (`plane_connected: false`, with the link only when `plane_connectable` is true)
  instead of «No tienes proyectos a la vista». Mi perfil reads no section, so it takes the state from the session too
  and shows it whole above «Tu rol»: a person on their first day reads there what is missing and who to ask. A 409 with another code, and every other status, keep their meaning.
- **«Avisos de tus clientes».** Where the session says `capabilities.eventos_avisos`, Inicio asks once for
  `GET /api/inicio/avisos` (`oiksys.bff.avisos.v1`) and shows, under the agents' notices and outside the person's view,
  one line per notice: the client, what happened, how many times, in which application and when, with the link the BFF
  gives (only a path of this site). With no notices, an application it does not know or a read that fails, there is
  nothing: neither the title.
- **«Tus aplicaciones»**. Inicio shows, above the notices and outside the person's view, one card per
  application the person signs in to with their OikSys account, from the list in `/_frame/v1/apps-model.js` (Plane
  only, for now). The state comes from the session already read, with no other request: «Conectada» when
  `plane_connected` is true (with «Abrir Plane»), «Conectar» when `plane_connected` is false and `plane_connectable`
  is true. «Conectar» is the BFF's `/auth/plane/connect` with `?next=` set to Inicio, so the person comes back there.
  An application with neither state is not listed, and with nothing to list the card stays hidden. With this card,
  the automatic hop through Plane at sign-in (`OIKSYS_BFF_PLANE_AUTOLINK`) is switched off.
  `plane_connectable` is the decision of `/auth/plane/connect` for this session: true only for an OIDC-only session
  (never one already connected to Plane, also while Plane is down), linked to a Plane user by the identity map, and not
  a known client while clients are switched off. Before enforcement (membership modes `0` and `sombra`), only Plane's
  last answer (`identities`) classifies: a person who has never entered through Plane stays a guest for data, whatever
  Administración says, and Administración's classification only denies the connection (a client there is a known
  client). Otherwise the person may connect, and Plane's answer then classifies them. The guest page
  offers the same connection instead of «Acceso no activo» in that case.
- **Mi perfil** (`/next/perfil/`) holds what is personal: Aspecto, then **Mi agente**, then the rest of what this
  section names, and signing out. Mi agente has three parts. «Conecta tu asistente» is static: what the connector is
  and a link to each written guide (`/conectar/`, `/conectar/plane/`, `/conectar/correo/`, `/conectar/clickup/`).
  «Agente de WhatsApp» is drawn by `profile.js` only when `GET /api/whatsapp-binding` answers with `state`
  `verified` («Aceptar acceso», `opt_in`) or `opted_in` («Revocar acceso», `revoke`) (`whatsappBlock` in
  `profile-model.js`); otherwise the part is omitted. After a write that works the state is read again and the
  page says what happened; a failure says so and leaves the button usable; a 401 says the session ended.
  «Plugins para tu rol» is written by the build, one card per role (`data-ok-plugins="<role>"`), from the installation's
  `roles-plugins.json`: what to install, with the link to its instructions, and what is on its way. A role with neither
  has no card.
- **What depends on the person in Mi perfil** comes `hidden` in the markup, and `profile.js` shows it from the session
  and the menu: «Preferencias de las aplicaciones», the links that `content/roles.json` gives a section
  (`preferences: { label, href }`), each only while that section is in the person's menu; the card of plugins of their
  role; and «Segundo factor», the link to the installation's own sign-in, only with `login_propio: true`.
- **«Ver como»** is for who administers (`user.can_manage_roles`). Choosing a role draws the menu that role has
  (`previewMenu` in `shell.js`, with the same `menuFor`), its preferences and its plugins, and a line says whose view it
  is. It asks for nothing, changes neither the person nor their permissions, lasts while they stay on the page and is
  not kept. Administración is there for the roles that administer (`administrators` of the matrix, which comes from
  the installation), whatever the row of the section says, and for no other; the team tools of another
  person are not known, so only the gallery is shown. The role of a client is not offered: a guest has a page of their own.
- **«Quién ve qué»** is a table to read, for anybody of the team: the sections each role has in the installation's
  matrix (`whoSeesWhat` in `src/render-frame.mjs`). The build writes it, folded (`[data-ok-who-sees]`), and it asks for
  nothing. Administración follows `administrators`, as in the menu. A section that is still to come (`soon`) is not a
  column, Inicio is for all and is not one either, and a client is not a row: they have a page of their own. It is the
  distribution the installation starts with, and it says so: what Administración changed later is read in its panel.
- **«Lo que {marca} guarda de tu perfil»** shows everything the stored profile holds of the person (`storedOf` in the
  frame's `profile-model.js`), from the same `GET /api/profile` as Tu rol: the proposal, and what they chose in the
  previous interface. «Borrar lo guardado» asks first and then sends `DELETE /api/profile`, with the CSRF token. The
  proposal goes with it and Tu rol starts again; the confirmed role, the permissions and the views do not change. An
  answer with `profile: null` is empty and says that nothing is stored, whatever its `status`: a saved proposal can also
  be `new`. One that cannot be read says so, and there is nothing to delete.
- **Tu rol** opens Mi perfil. It shows the role who administers confirmed (`user.role` of the session:
  «Confirmado», or «Sin confirmar» when there is none) and what the person proposes, and lets them propose a role
  and, optionally, a department. The proposal lives where it always did: `GET`/`PUT /api/profile`, the document
  of the person's profile, with the options of `/profile-model.js` (`ROLES` and `DEPARTMENTS`); Administración reads it from there. `profile.js` saves with `PATCH /api/profile` and only
  `proposed_role` and `proposed_department` (`proposalPatch` in the frame's `profile-model.js`), so what another
  tab changed in the rest of the document is not overwritten; a document that was `new` stays `new`. **Only when
  PATCH answers 405** (a BFF image without it) does it do what it did before, for the rest of that page load:
  because `PUT` replaces the whole document, it reads it again just before the save and sends it back as it is
  with only the two fields changed (`withProposal`); if that read fails nothing is written, and a document that
  was `new` is saved as `complete`. Any other failure of PATCH (400, 403, 5xx, no answer) is the save's failure:
  it says so, keeps what was chosen and leaves the button, without falling back. One save at a time; a 401 is
  the end of the session. Theme, blocks, applications and interests of that document are shown and can be deleted, as
  above, and are not used.
- **Profile proposal API.** `PATCH /api/profile` accepts a nonempty JSON object containing only
  `proposed_role` and/or `proposed_department`, with the same allowed values and nulls as PUT. It atomically
  changes only the supplied fields, creating a default profile if needed, and returns `{ profile }` like PUT.
  Guests receive 400; session, Origin and CSRF rules are the same as PUT. Unknown keys and invalid values
  receive 400. A stored proposal whose role or department was removed reads as null for that field. PATCH preserves
  the other choices when replacing it. PATCH does not protect against a later PUT with stale data: PUT still replaces the entire
  document. Older BFF images return 405 `{ "error": "method_not_allowed" }` for PATCH after authentication
  and CSRF checks; the frame can fall back to GET+PUT on that response, with the same last-writer limitation.
- **Lo que puedes ver y hacer** comes after Tu rol and writes nothing. `profile.js` reads the person's own grants
  (`GET /api/bff/v1/my-permissions`, [`oiksys.bff-my-permissions.v1`](oiksys-bff-my-permissions-v1.md)), their tools
  (`GET /api/bff/v1/my-tools`, [`oiksys.bff-my-tools.v1`](oiksys-bff-my-tools-v1.md)) and the client names
  (`GET /api/bff/v1/clientes`, [`oiksys.bff-clientes.v1`](oiksys-bff-clientes-v1.md)); `permissionsView` in
  `profile-model.js` decides what is shown. One row per application (Plane, Anuncios, CRM, Tableros, MCP) with Ver,
  Editar and Borrar: «Todos los clientes», «N clientes» or «No» for an application with client scope, «Sí» or «No»
  for one without. Eligible installed applications follow the table, each with its own action names and scopes.
  The count is the answer's own; the names behind it open on demand and, as the client list only
  names clients the person can read in Anuncios, the ones without a name there are counted, not dropped. If the
  names cannot be read the counts stay and a line says so. «Tus herramientas» lists the tools with a link to each
  `path` (only a path inside the site); with none, one line; with 404 (tools off) the block is not shown; if it
  cannot be read it says so alone. Permissions that cannot be read are «no se han podido leer» with «Reintentar»,
  never «No»; a 401 of any of the three reads is the end of the session; a 403 (a guest) hides the section. No
  names of other people and no source of a grant: the reads carry neither.
  The table is a data table in its box (`tableBox`) and takes the phone form (`phoneRows`): at 390 px each
  application is a block with «Ver», «Editar» and «Borrar» named beside their answers, and nothing scrolls sideways.
- **The notice of Inicio.** A person without a confirmed role (and who is not the owner) gets one line at the top
  of Inicio that leads to Tu rol: to propose a role, or, with a proposal saved, to say that it waits for who
  administers. Only for that person does `frame.js` ask for `role-notice.js` (a dynamic `import()`) and read
  `/api/profile`; without an answer nothing is said.
- **The line of the first week.** Where the installation names the last day (`content/site.json` →
  `installation.newInterfaceUntil`, `YYYY-MM-DD`; anything else is no day, and no line is built), Inicio carries
  one line above the notice of the role, hidden in the markup: `<p class="ok-alert ok-new" data-ok-new-interface
  data-ok-until="<day>" hidden>` with one sentence, the link to the written guide «La interfaz nueva» and a
  button (`[data-ok-new-interface-close]`, «Entendido»); `.ok-new` keeps the button in line with the sentence.
  `frame.js` asks for `new-interface.js` only where the
  line is; it shows it through that day (the browser's own date) to a person who has not closed it. Closing is
  remembered per person in that browser (`localStorage`, `ok:new-interface:<person's id>`), hides the line and
  gives the focus to the page; past the day it is never shown, closed or not. Where the browser keeps nothing it
  shows, and closing lasts the visit. Paper does not carry it. Nothing is asked of the BFF. The line and its
  setting are removed once the day has passed.

## The page of a guest

The client of a project who signs in with their own account. The BFF serves this one document
(`src/render-frame-guest.mjs`, built as `next/invitado/index.html`) at any address they ask for that is a page, so
nothing of the team is loaded: it has no rail, no search and no link to another page, and its file is no address of its
own (404).

`guest.js` reads the session and nothing else, and `guestView` in `guest-model.js` decides from it:

| The session says | What the guest sees |
|---|---|
| Nothing special | Their projects, each with its link into the installation's Plane, and the guide that explains how to read one |
| `plane_connectable` and not `plane_connected` | Also «Conecta tu cuenta de Plane», or that it was tried and failed (`plane_autolink_attempted`) |
| `client_access: false` | «Acceso no activo», with whom to ask, and nothing else |
| `client_access: false`, and Plane can still be connected | «Termina de entrar», with the button that connects it |
| Not a guest | Their own Inicio: their role in Plane has just changed |
| `installed.plane: false` and `member_type: null` | «Tu alta está pendiente»: their account works and somebody has to confirm it |
| `installed.plane: false` | A greeting with their name, and whom to ask («Acceso de invitado» when the session has no name), or «Tu acceso no está activo» with `client_access: false`. No project, no guide and nothing to connect |
| 401, or `authenticated: false` | «Tu sesión ha terminado», with the way to sign in |
| Any other failure, or an answer without the exact values: `authenticated`, `is_guest` and `client_access` as booleans, `projects` as a list and, with Plane, `workspace.slug` | That it could not be read, with «Reintentar». No project is shown: what cannot be read is a no |

«Salir» is there while the session is. An ended or unreadable session takes the place of everything else, and a page the
browser kept is asked again on «Back». It is the same page in a company without Plane. `startFrame` never runs in it.

## Views

The person's view ([`oiksys-views.v1`](oiksys-views-v1.md)) arranges the menu
and Inicio. **A view never grants or removes access:** everything the person may see stays reachable; the frame
only arranges. The rules live in `public/_frame/v1/views-model.js` (no DOM); `shell.js`, `frame.js`,
`inicio-view.js` and `views.js` apply them.

- **The signal.** `GET /auth/session` answers `views: true` unless `OIKSYS_BFF_VIEWS=0` turns them off, and only when the person is
  of the team (as `search: true`); absent or anything else means no view. Without it no page asks for anything.
- **The read.** With the signal, `shell.js` asks `GET /api/views/v1/active` once per page, beside the role matrix
  (`activeView()`). With `source: "builtin"`, a 404, a failed read or an answer that is not the contract's, the
  menu is exactly `menuFor` (the same object) and Inicio is the whole panel. Only a 200 turns Mi vista on.
- **The menu** (rule 2). With any other source, the entries of `view.menu` go first, at the top, in the view's
  order, `home` always first; an ID that `menuFor` did not return for this person adds nothing. Every other entry
  stays where `menuFor` put it, in its order: an entry of the top group not listed (`plan`) stays in the top
  group after the view's entries; the rest in their area (Estudio, Paid Media, Herramientas). An area left without
  entries is not shown. `more` is not rendered as a group. Administration (the foot), Ayuda, the person and Plane's
  link stay where they are: Estudio keeps Plane's link even when its entries went to the top. «Clientes» (D3) is
  the frame's own entry, not one of the catalogue: no view moves or removes it, and it stays at the end of the top
  group, after the view's entries and `plan`. A team tool is named
  by its stable ID (`tool:<id>`); only then the frame reads `GET /api/views/v1/catalogue` to learn its address.
  `menuReady` (Inicio's «Áreas», search) stays the whole menu: the cards of «Áreas» are the work areas, not the rail.
- **Inicio** (rule 3). The built page marks each block `data-ok-block` (`work.notices`, `work.today`,
  `plane.notifications`, `org.work`, `ads.clients`, `reception.inbox`: the keys of `BLOCKS` in `views-model.js`, in
  the order of the page) and its two rows `data-ok-row`. `org.work` is offered to who sees Estudio
  (`GET /catalogue`: owner route `GET /api/sections/studio`). With a view, `inicio-view.js`
  keeps only the blocks of `view.inicio`, in that order; a wide block (`work.today`, `ads.clients`) followed by a
  narrow one (`plane.notifications`, `reception.inbox`) share a `.ok-cols` row, anything else (`work.notices` and
  `org.work` take the whole width) is one block per row
  (a narrow block before a wide one is not paired: the narrow column is the second one). A block that is not in the
  view leaves the page before it is mounted, so nothing asks for it; an unknown ID is skipped. `inicio: []` leaves
  the header and one `.ok-state`, «Tu vista no tiene bloques», with a link to `/next/perfil/#mi-vista`.
- **Mi perfil → Mi vista** (rule 4). A section after «Aspecto» (`#mi-vista`, `data-ok-views-section`, `hidden` in the
  markup), shown only when the first `GET /active` answered 200; its script (`views.js`) is asked only then. It says
  which view applies and why (`source`), lists the person's views and the shared ones (`GET /`) with «Usar»
  (`PUT /active`), «Copiar» (`POST /<id>/copy`) and, for the author, «Editar» and «Borrar» (asked for in the page
  before the `DELETE`), and «Volver a la vista por defecto» (`PUT /active {view_id: null}`). The editor creates and
  changes a view: name, description, shared, the entries on top and the blocks of Inicio from `GET /catalogue`, each
  with a checkbox and «Subir» / «Bajar» (`aria-disabled` at the ends, so focus stays; after a move focus returns
  to the button used); `home` is fixed and first. Every write sends `X-CSRF-Token`, a change the `revision` it read;
  one write at a time. 409 `revision_conflict` shows the current view and «Guardar mis cambios encima» (the same
  draft with the current revision); 400, 403, 404, other 409s and a failure say what happened and keep the form;
  401 is the frame's «Tu sesión ha terminado». After a write the list and the menu (`applyView`) show the result
  without a reload. Every action draws the list again, so the focus is placed where the person goes on: on the
  message after a write (it takes the focus: `tabindex="-1"`), on «Sí, borrar» after «Borrar» and back on «Borrar»
  after «Cancelar», on «Editar» or «Nueva vista» when the editor closes, on the problem (or the current view) when a
  save fails, and on «Entrar de nuevo» when the session ends on a write. Names and descriptions go in as text. The defaults per role and installation (`PUT /defaults`)
  belong to Administración, not here. No new class: the section uses `.ok-item`, `.ok-form`, `.ok-form-row`,
  `.ok-check`, `.ok-field`, `.ok-badge`, `.ok-alert` and `.ok-state`.
- **Checked by** `tests/views-model.test.mjs` (every role of `deploy/example/roles.json`: no view, built-in, 404 and
  malformed answers give the menu of `menuFor` byte for byte; no view adds or removes a destination; the rows of Inicio; the
  editor's moves; what each write answer means) and `tests/frame-views.test.mjs` (the built scripts on a fake page:
  every write, 409, 401, failures, the double click, the menu after «Usar», where the focus lands after each action, and Inicio mounting only the view's blocks).
  `?vistas=no|si` in `test-support/frame-dev.mjs` (no, the default: no `views` in the session and 404; si: `views: true` and the real BFF with Views on).

## Search

The top bar carries a search box for clients and tools the person may see. It is part of the markup of
`frameChrome` (`src/render-frame.mjs`), so the pages of modules get it through `frame.json` and the bridge too.

- **The signal.** The box is `hidden` until `GET /auth/session` answers `search: true`; absent or anything else
  means off. `shell.js` (`startFrame`) reveals it. Search itself is `GET /api/bff/v1/buscar`
  (`oiksys-busqueda-v1.md`), on unless `OIKSYS_BFF_BUSCADOR=0`.
- **Nothing is requested before use.** Revealing the box asks for nothing. Its script, `search.js` (with
  `search-model.js`), is a dynamic `import()` of `shell.js` on the first focus of the input: a click, the button of
  narrow screens and the shortcut all end there. The build gives both files their `?v=` hash.
- **The control.** `.ok-search-box` holds `.ok-search` (the lens, the input `.ok-search-input` and the shortcut
  in a `<kbd>`), the button `.ok-search-open` and the panel `.ok-search-panel`. Up to 960 px only the button is
  shown, at the end of the bar; open (`data-open` on the box), the input lies over the bar with its
  `.ok-search-close` button. The panel has one line, `.ok-search-note` (`role="status"`), and the list
  `.ok-search-list`: a `.ok-search-group` title per source («Clientes», «Herramientas») and one
  `.ok-search-option` link per result, to the `url` the BFF gives, used only when it is a path of this origin. In the
  frame a client whose `id` is an OikSys client ID (`cl_…`) goes to its page of Clientes instead
  (`/next/clientes/?cliente=<cl_>`, `clientPageOf` of `client-id.js`); every other result keeps the BFF's address.
- **Behaviour.** It asks 200 ms after the last key, takes back the request in flight when another key comes, and
  never asks with fewer than 2 characters. The line says «Escribe al menos dos letras», «Buscando…»,
  «Sin resultados» or «No se pudo buscar»; a source that failed while the other answered is named («No se pudo
  buscar en Herramientas»), and so is one with more results than fit. A list is never left empty without its
  reason. A 401 is the end of the session, as everywhere in the frame; any other failure is «No se pudo buscar».
  It closes when the focus goes to something else. On a touch screen, closing the keyboard takes the focus nowhere and
  leaves the results where they are; a press outside the box closes them.
- **The request limit.** The BFF answers 429 past 10 searches at once and 5 a second per session
  (`oiksys-busqueda-v1.md`). One box asks at most once every 200 ms, so it stays within that alone; several tabs
  may not. A 429 is not a failure to show: the results on screen stay, the list stays `aria-busy` and the last
  query is asked **once** more after `Retry-After` (seconds; 1 s without the header, 3 s at most; `retryDelay` in
  `search-model.js`). A key typed meanwhile replaces that wait, as it does the wait after a key: there is one
  timer. Only if the retry gets 429 too does the line say «Demasiadas búsquedas seguidas. Espera un momento y
  sigue escribiendo.»; the list that was there stays, and since it is not the answer to what the box holds,
  Enter goes only to a result chosen with the arrows, never to «the first one». The next key or focus asks again.
- **Pages («Ir a»).** The box also finds pages, in the browser and without the network (`pagesOf` and
  `pagesFor` in `search-model.js`): the entries of this person's menu (`menuReady` of `shell.js`: top, areas,
  tools, foot and Help, so only what the person may see; a link that leaves the portal is not one) and the
  application sheets, written guides and connection guides of `pages.js` that have a name in `es.js` (`search.pages`), Mi
  perfil, which is not an entry of the menu and every person has (`search.profile`), and the videos of Guías by their
  title, each at its place in that page. A guide of Guías that is not recorded yet is found too: its place has the steps
  in writing («Guía»; the recorded ones say «Vídeo»). The titles are the one thing read for this: `/guias/titles.json`
  (`{ "<id>": { "title", "video" } }`, `src/guides.mjs`), once per page, when the person comes to the box; where the
  installation has no guides (an incomplete service set) they are not read, and no sheet is offered. The menu and the
  titles may arrive after somebody typed: the open list is then painted again, with the option in hand kept. A page is
  found when every word typed starts a word of its name, whatever the accents and the case, from 2 letters; at
  most 5, in the order of the menu. They are the first group, «Ir a», painted at the key, before the 200 ms wait:
  what the BFF answers goes under them and never moves them, and a result with the address of a page already
  shown is not repeated. They answer what the box holds from the first moment, so Enter goes to the first of
  them (or to the one in hand) even while the BFF is being asked. A 429, a 503 or any failure of the BFF leaves
  them in place under the line that says what happened. With search off the box is not shown, so neither are they.
- **Keyboard.** `/` and Ctrl or ⌘+K focus the input, unless the person is typing in another field, the drawer is
  open or the bar is not on screen. ↓ and ↑ move through the results and go round; Enter goes to the result in
  hand, or to the first one; Escape closes and gives the focus back to where it was. The input is a WAI-ARIA
  combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`) over a
  `role="listbox"` whose options carry `aria-selected`; focus never leaves the input.

## A page of the shell

A page the build renders inside the frame (`src/render-frame.mjs`):

```js
frameDocument({ site, lockup, title, current: "plan", main: "<header class=\"ok-ph\">…", script: "/_frame/v1/planner.js" })
```

- `current` is the menu entry the page belongs to; the menu marks it with `aria-current="page"`.
- `script` is the page's module script. It starts the frame and then its own content, and stops if there is no
  session to work with:

  ```js
  import { startFrame } from "./shell.js";
  const session = await startFrame();
  if (session) { /* the page's own content */ }
  ```

- The page is built under `/next/<page>/` (`src/build.mjs`), and one line in `pages.js` makes `src/frame-entry.mjs`
  serve it and sends the menu there. The simplest is Noticias (`newsPage`, with `page.js`); Guías adds a script of its
  own (`guidesPage`, `guides.js`).
- The document has the frame of «The frame written by the server», and says under its title that the page has not changed
  yet.
- **A long list folds** (`fold` in `dom.js`). The pages of Estudio and Paid Media show the first rows
  of each group and keep the rest of what the page already has behind one button «Ver N más» (`frame.rest`,
  `data-ok-rest`): N is what that group holds after the page's filters, it asks for nothing, and it moves the focus
  to the first row it shows (`tabindex="-1"`). One row more than the limit is shown, never left alone behind the
  button; the counts of a heading or a chip stay the totals. The same at every width, with limits chosen so a usual
  month or list has no button:
  - **Plan** shows all rows in the selected month and filters, including in long lists.
  - **Paid Media:** a block shows five rows, the button right after its list. «Siguiente página» replaces the list
    with the next page of the server, so it stays hidden while the block holds rows and appears once they are
    shown; the next page is folded again. The filters are a new read, so the fold applies after them. «Rendimiento
    creativo» of Estudio follows the same rule.
  - **Estudio › Piezas** has its own rule: see «Estudio › Piezas».
  - **Clientes** has no fold: its Estudio block already cuts its lists and links to Estudio, and its Plan
    block is figures only. «Por clasificar» on Inicio keeps its own button (above).

## Estudio › Piezas

The page of the pieces (`/next/estudio/`): in which step each one is, and approving the ones that wait. It is the page of
who makes, approves or picks up pieces; a company that does not work with them does not have it. It reads
`GET /api/sections/studio` (`nexo-estudio.v1`/`v2`) and `GET /api/sections/paid` (`nexo-paid.v1`). The document is
`piecesPage` in `src/render-pieces.mjs`; `pieces.js` joins `pieces-model.js` (what is read, as rows), `pieces-state.js`
(what is remembered and sent, no DOM), `pieces-view.js` (only draws) and `es-pieces.js` (the text). What a write needs
and answers is in `oiksys-work-v1.md`.

- In the combined example, `studio` and `results` catalogue entries include `reads`, the allowed subset of their own
  section and `paid`. Each can appear with `["paid"]` alone. This never grants a report, creative work or approval.
  Readers of an older catalogue fall back to the original section IDs. The server checks every request independently.
  In this example the old addresses for Resumen, Bandeja, Herramientas and Aplicaciones lead to Resultados, Avisos,
  Menú and Ayuda respectively. The detailed connection map remains a reference in Ayuda.
- **Each part has its own permission,** the role matrix as the page's `catalogue` says it: Estudio gives the steps, the
  filters by person, the team and the creative performance; Paid Media gives «Por publicar». Who only has Paid Media sees
  that list and nothing else, with no views to choose. A refused part leaves the page; a failure is said in its own step.
  The menu entry «Piezas» still follows Estudio alone (`person-menu.mjs`).
- **Steps.** Four figures say how many pieces each step has, and pressing one leaves only that step. The list goes in the
  order of what has to be decided: in review, in progress, to do, to publish; six rows of each, «Ver N más», and «Cargar
  más» asks for the next page of that list.

  | Step | Read | What is in it |
  |---|---|---|
  | Por hacer (`todo`) | `pending` of Estudio | `phase` `briefing`, `needs_information` or `ready_for_design` |
  | En curso (`doing`) | `pending` of Estudio | `phase` `producing` or `needs_attention` (and a phase the page does not know), except a piece that `to_review` lists |
  | En revisión (`review`) | `to_review` of Estudio | every row: a proposal, a final package or a format (`what`) |
  | Por publicar (`approved`) | `ready_to_publish` of Paid Media | every row: finally approved in the period and with no linked ad |

  Plane folds its native phases `generating_proposal`, `proposal_review`, `producing_deliverables` and `final_review` into
  `producing`, so a piece that waits for review also comes in `pending`: the page shows it once, in review. `to_review` and
  `ready_to_publish` follow the period of the read (without one, the last 30 days); `pending` does not. «Published» has no
  step: no read says it today.
- **A count is true.** The lists are paged by cursor and carry no total: a whole number when the list was read to the end,
  «al menos N» while it has more pages, and «N a la vista» for «En curso» while `to_review` is not whole, with a line that
  says why. In the four figures a minimum carries «+», and what is only in view has no figure.
- **A row** says the name, the client, who has it («Sin asignar» when the read says nobody) and what matters of its step:
  since when it waits, for when it is, «Con retraso, …» in words, or when it was approved. In review, what this person can
  approve goes first and the rest after («Es tuya»); inside each part, what has waited longest. In the other steps, the
  earliest due date first.
- **The open piece** (`?abre=<key>`) is the panel of Inicio, with the turn among the ones in review. After «Aprobar» the next
  one opens by itself; after «Pedir cambios», the list comes back.
- **What is approved is the version that is seen**, here and in Inicio, with the same file (`piece-sheet.js`, that Inicio asks
  for only with its `pieces` source). The panel says which one it is and, above its buttons, what nobody has answered,
  whenever it arrived, and what has arrived after it (`version` and `news`). A version that arrives while a piece is open does not change under the person's eyes: the
  panel says so, offers to open it, and nothing is approved until then. The lists are read again on coming back to the tab.
- **Taking an approval back** is offered only when the server says until when (`undo_until`), and never promised otherwise.
- **Several at once** (`?aprobar=1`): each piece that can be approved, with its picture, its news and its own mark. «Marcar»
  leaves out the ones with something new. One request of up to twenty; the ones that fail stay, each with its reason.
- **An answer that never came** is «No se sabe si se ha guardado»: nothing is sent again, «Comprobar» reads the lists and
  says what it has found.
- **Filters.** Whose pieces (the team's, `mine=1`, or one person's `assignee_ids`), the client (`project_id`), the kind and
  the dates (both or none, 180 days at most). They reach both reads, except the kind: Paid Media's read has none, and that
  step says so.
- **The address says what is seen** (`placeOf` and `addressOf` of `pieces-model.js`): `?mias=1` (the person's own),
  `?persona=<id>` (one person's; the id is the one `assignee_ids` takes), `?proyecto=<project id>`, `?tipo=design|video`,
  `?desde=` and `?hasta=` (`YYYY-MM-DD`), `?paso=hacer|curso|revision|publicar`, `?vista=equipo|rendimiento`, `?abre=` and
  `?aprobar=1`. Each change is a step of the history; Back, a refresh and a copied link lead to the same place. A value that
  cannot be read is ignored and never reaches a read.
- **«Equipo»** (`?vista=equipo`) is «Mi organización» of the first Inicio (`org-model.js`, same rules of what is a minimum):
  what each person has open, late and to review, and each one leads to their pieces.
- **«Rendimiento creativo»** (`?vista=rendimiento`): the `performance` list of the same read, with the filters it had. It is
  linked from the foot of the list. A figure without a reading is «—», never zero.

## Clientes

Decided on 12-11. One address,
`/next/clientes/` (`clientsPage` in `src/render-frame.mjs`, `clients.js`, `clients-model.js`): the list, and with
`?cliente=<cl_…>` the page of that client. The same document; the script decides. It has no usual address:
it is in `FRAME_OWN` of `src/frame-pages.mjs`, never in `CANONICAL` or `ALIASES`. It writes nothing.

- **Menu.** «Clientes» goes at the top, after Inicio and Plan, for the team and never for a guest. It is the
  frame's own entry, like Ayuda: `menuFor` adds it when `pages.js` has the page; it is not a section of the role
  matrix and no view moves it. The search box finds it under «Ir a» with the other entries of the menu, and a client
  it finds opens that client's page («Search»). In Inicio, «Tus clientes» carries «Ver todos» to the list beside
  «Abrir Anuncios», `hidden` in the markup until the menu (`menuReady`) has the entry.
- **Everything waits for the list:** `GET /api/bff/v1/my-clients` (`oiksys.bff-my-clients.v1`). 401 is the frame's
  «sesión terminada»; 403 «esta página es del equipo», which says who to ask as every denial does («Who
  administers»: a sentence,
  then the names); 404 (an older BFF), 503 or an answer of another shape, the
  page's failure with «Reintentar». An empty list is a state («Todavía no ves ningún cliente»), not an error: it
  says who to ask for a client that is missing, as every denial does («Who administers»), and its lede does not
  promise ads («Los clientes que puedes ver en alguna aplicación.»).
  With `plane_membership_known: false` (the BFF could not apply Plane membership) the list includes direct directory,
  Anuncios and CRM grants but a client seen only through Plane may be missing: one line above it, not an error — the frame's
  missing link when the session says `plane_connected: false` («Sin tu cuenta de Plane puede faltar algún cliente»,
  with «Conectar con Plane» when the session says `plane_connectable`: it is the only place of the page that says
  it), else «Plane no responde ahora: puede faltar algún cliente». Without the field (an older BFF) or with `true`,
  nothing.
- **Directory-only entries.** With `directory_only: true`, the page shows the name and registry reference.
  It skips application requests for that client. A list made entirely of directory entries requests no figures.
- **The list** is a table sorted by name, each name a link to its page, with the Ads figures of the last 30 days
  for the clients the person reads in Anuncios, read exactly as Inicio reads them (`GET /api/anuncios/v1/clients`,
  then the batch `GET /clients/totals?period=last_30_days`, one read per client only when the batch answers 404 or
  405; the sums of `/inicio-anuncios.js`). Anuncios names a client by its Plane project (`id`) and gives its OikSys
  ID apart (`oiksys_id`): the list matches by `oiksys_id`, and by `id` when that is itself a `cl_` ID; only clients
  with a wall. A client without figures has one cell that says, visibly, «Sin anuncios a la vista»; one Anuncios did
  not answer for says «Anuncios no ha respondido para este cliente» and is named above the table. Three states
  stay apart, and none counts what the person does not see:
  - **figures**: the columns above;
  - **no figures** (Anuncios answers and no client of the list has any): one line, «Ninguno de tus clientes tiene
    anuncios a la vista en estos 30 días»;
  - **denied** (403 to `GET /clients`, the batch read leaving every client out, or 403 to every client read one by
    one): one notice says the person has no access to Anuncios and whom to ask («Who administers»: a sentence,
  then the names), and the lede and the table's name stop promising ads.

  The last two remove the figure columns and the line of the period; each row is then only its name, in a cell
  (not a row header with nothing to head) and in the table's own form at every width. Anuncios down is a failure,
  not an empty list: it says so once, with «Reintentar»; the names stay and their rows say nothing more. A filter box only past twelve clients; what it holds lives in the address
  (`?buscar=`, written with `history.replaceState` while typing, so a filtered list can be shared and Back still
  leaves the list). On a phone the table takes its phone form (`.is-rows`). In Inicio,
  the names of «Tus clientes» lead to the page of the client when it has a `cl_` ID.
- **The page of a client is composed in the browser, block by block, each asked to its owner with the person's
  session**, as Inicio does. No block waits for another owner read. CRM may redraw its costs when Ads arrives, without another request. Each loads alone, fails alone, is omitted when its owner
  answers 403 or 404, says so when its owner does not answer (with «Reintentar») and never shows zeros for what was
  not read. When its owner denies every block, the page says so.

  | Block | Read | Shows |
  |---|---|---|
  | Anuncios | `GET /api/anuncios/v1/clients/<cl_>/totals?<period query>` | each group of the answer (one per currency and way of counting) apart, never added: its spend, leads, cost per lead and the change against the previous equivalent period, and under them its own «Cifras incompletas: con datos X de Y días» when its `coverage` has fewer `days_with_rows` than `requested_days`. With several, each has the heading «Gasto en <currency>»; «Abrir en Anuncios» → `/anuncios/?cliente=<cl_>` |
  | Lo que pide una mirada | `GET /api/anuncios/v1/clients/<cl_>/ads?<period query>&order=attention&limit=5` (`oiksys-ads.ads.v1`) | how many adverts Jev has in each verdict (one that Anuncios did not count is left out, never a zero), and up to five that are expensive or to be watched, each with its spend and cost per lead, «Jev duda» when Jev is not sure, and how many more there are |
  | Resultados del CRM | `GET /api/anuncios/v1/clients/<cl_>/crm?<period query>` (`oiksys-ads.crm.v1`) | `ok`: the dates of its `from` and `to`, then leads, appointments and sales of each source apart (a total the CRM did not give is «sin dato»); `unlinked`, `no_window`, `not_in_crm`: one sentence each; labelled «según el CRM, leído por Anuncios» |
  | Plan | `GET /api/sections/planner?month=<YYYY-MM>&project_id=<plane_project_id>`, following its cursors | the month's pieces, how many are published and how many carry an alert of Plan |
  | Piezas abiertas | `GET /api/sections/studio?project_id=<plane_project_id>` | up to five pending and five in review, each a link into the installation's Plane, and how many more |

  - **Shared period.** `&periodo=last_7_days|last_30_days|month|last_month|last_90_days`
    selects «Últimos 7 días», «Últimos 30 días», «Este mes», «Mes pasado» or «Últimos 90 días». Missing, unknown or repeated values
    select the last 30 days. Choosing a period writes the address with `history.pushState` (the first one leaves it) and
    reads again only the three blocks that depend on it, without loading the page; Back and Forward return to the
    period of before, and to another client or the list by reading the page whole. The three reads receive exactly the same query: `last_30_days` and `month` directly; the other three
    use the existing `period=custom&from=YYYY-MM-DD&to=YYYY-MM-DD`. Last month is the whole preceding calendar
    month; 7 and 90 days end yesterday. Custom bounds use the browser's calendar, once per page load; presets resolve
    in the account's timezone. A change navigates to that address, replacing the three blocks together. The period
    does not change the current month's Plan or open pieces. Each Ads/CRM block names the choice, the dates returned by its owner and its source
    in one metadata line; absent or incompatible dates say «Fechas no disponibles en esta lectura».
  - **CRM costs.** Each source stays separate. Show the owner's `cost.lead`, `cost.appointment`, `cost.sale`
    only when the visible Ads spend and CRM spend match in amount, currency and exact dates. No synthetic or
    additional metric groups, missing spend, partial source, unknown/zero denominator or owner refusal can yield
    a cost. Reuse the owner's certified values (including timezone and coverage checks); never compute ratios.
    Without eligible costs, only the read counts remain; with some costs, unavailable cells say «Sin dato».
  - **Webs.** Only when the list discloses the client's Plane project: `GET /api/webs`, filtered by the exact
    `project_id` from the registry, then `GET /api/webs/<slug>/versions` for those entries only. A nonempty version
    list proves publication in Vista (ingestion publishes immutable files, independently of approval state).
    Empty, denied or missing webs are omitted; an unavailable read has its own retry. No name matching, unlinked
    web or other client's entry. Each web opens `/next/webs/?web=<slug>` at its versions, through Webs' permission
    check; a malformed slug cannot become an API path. The existing catalog and write controls are preserved.
  - **Reception deferred.** No read per client exists: `/api/reception/v1/items` accepts only `state`, `cursor`,
    `limit` and rejects other filters; the summary is also global. No Reception request or block in this cut.
    No global inbox is fetched to filter in the browser.
  - **List alerts deferred.** The list only reads my-clients and Anuncios, never the planner. Reading alerts
    would add requests, so this cut preserves the list's existing read budget.
  - **Plan links.** Plan independently reads my-clients once. Each client heading and the client in the panel link through
    its unique disclosed `plane_project_id` to `/next/clientes/?cliente=<cl_…>`. Before the list arrives, or on
    failure, an absent/ambiguous match stays text. A Plane UUID never becomes the client-page address.

  The two Plane blocks exist only when `plane_project_id` is not null; otherwise one line says why they are not
  there. A 401 of a BFF read ends the session as everywhere; a 401 of Anuncios is the module's failure.
  `409 plane_link_required` puts `planeLinkState` once on the page, above the blocks, and takes the Plane blocks out.
- **An unknown `?cliente=`** (not in `my-clients`, malformed, repeated or empty) gives one state, «No encontramos ese
  cliente», with a link to the list: the same words for «does not exist» and «not yours». The ID of the address is
  never written into the page and never sent to any API unless it matched `my-clients` first.
- **Semantics.** One `h1` (the client's name on its page), the page's one `role="status"` line, named tables in a
  `role="group"` box, and the document title «<Client> · Clientes · OikSys». No new class.
- **Not in this version:** anything to write, Reception by client, tool blocks, questions, CRM sources and health, Tableros, the client's own
  account. `tests/frame-clients.test.mjs` checks the rules and runs the built script on a fake page.

## Bandeja

Decided on 17-11. One
address, `/next/bandeja/` (`trayPage` in `src/render-frame.mjs`, `tray.js`, `tray-model.js`): what is waiting for the
person, from the sources Inicio already reads. It has no usual address: it is in `FRAME_OWN` of
`src/frame-pages.mjs`. It adds no API route.

- **Menu.** «Bandeja» is the second entry, right after Inicio, for whoever sees Inicio: `menuFor` adds it when
  `pages.js` has the page. It is not a section of the role matrix and no view moves it (`FRAME_ENTRIES`): under a
  view it stays right after Inicio. It carries no number.
- **Sources, each asked once of its owner with the person's session, each failing alone:**
  `GET /api/reception/v1/summary` (first-page 403 or 404 falls back to the viewer's own authorized Plane intake via
  `GET /api/sections/inbox`, using the same `incomingReader` as Inicio), `GET /api/sections/notifications`, `GET /api/sections/notices` and
  `GET /api/agentes/v2/notices`. The models are Inicio's. 403 withholds the source's rows and count. «Ha entrado»
  remains visible with the same access message as Inicio so the link from «Por clasificar» can reach it. 404 for the
  agents' notices means the installation does not have them; 409 `plane_link_required` is not a failure (the section about a
  person without a Plane link, above): the page says «Falta conectar tu cuenta de Plane», with «Conectar con Plane»
  when the person can do it, in «Para mí» and in «En mis piezas», and «Necesita tu cuenta de Plane.» in the other
  sections that read Plane; any other failure says so in the source's place («No se ha podido leer «En mis
  piezas».»), with «Reintentar» that asks only for what failed. Never a zero for a source that was not read.
- **Two views of the same reads, in the address:** none is «Para mí», `?ver=todo` is «Todo». The latter is preserved
  by the slash redirect and through sign-in. Choosing one is a step of the history, without a new read.
  «Para mí» is what waits: the notices of the departments as Inicio's strip of tiles
  (`noticeStrip` of `notices-view.js`, the one Inicio draws), at most three, by importance, with «Y n avisos más.»
  and «Ver todos en «Avisos»» for the rest; and under it one list of what is dated, newest first: the conversations
  to sort, the unread notifications of the person's pieces and the unread notices of the agents. In «Todo» the
  departments' notices are the same tiles, all of them.
  «Todo» is three sections, each with its heading, its count and its state: «Ha entrado»
  (`#ha-entrado`), «En mis piezas» (`#en-mis-piezas`) and «Avisos» (`#avisos`). The notice that counts what has
  come in is not repeated: it is «Ha entrado» itself.
- **A row** says its source in words («Correo», «WhatsApp», «Pieza», «Aviso»), what it is, the client or the project
  when the source names one, when (relative, with the full date in its `title`), and its way on. Bandeja is read-only.
- **States.** The skeleton is in the markup; while a source is still being read the page says «Cargando…» and
  never «nothing»; with everything read and empty, «No hay nada esperándote» (and, above it, what could not be
  read). One status line: «Te esperan n cosas.», where n is never short: it counts what waits beyond the rows too
  (the notices past the first three and the conversations not read yet), and says «al menos n» when only the
  existence of more is known.
- **Classes of its own:** `.ok-tray-mine` (what «Para mí» holds), `.ok-tray-body` (what a section of «Todo» holds)
  and the row `.ok-tray-row` in four parts: `.ok-tray-mark` (its source, in words), `.ok-tray-what` (what it is and,
  under it, `.ok-tray-line`), `.ok-tray-when` and `.ok-tray-actions` (its way on). From 900 px a row is one line,
  with the details cut when they do not fit; narrower, the parts stack. The rest are the frame's (`.ok-list`,
  `.ok-item`, `.ok-metrics`).
- **Read and unread** only where the source keeps that state per person (Plane's notifications and the agents'
  notices): an unread row has the mark «Sin leer» and its title in the strong weight; a read one, the regular
  weight (`.ok-item.is-read`). No filter by it.
- **A redraw keeps the focus.** Each source redraws the page when it answers; the focus returns to the same control
  of the same row (`data-ok-row`, `data-ok-control`), or to its list when the row is gone.
- **Inicio** keeps its short blocks, and each has «Ver todo en Bandeja» to its section of «Todo».
- Questions, client filtering and a menu count are outside this release.

## Mi perfil and Ayuda, proposal of 25-12

**A proposal, not in `main`.** Both are screens of the proposed interface (`workDocument` of `src/render-layout.mjs`).
Where this section and the ones above disagree, this one describes the proposal. What the BFF checks is the same.

- **Mi perfil** (`/next/perfil/`, `src/render-profile.mjs`; `profile.js`, `profile-state.js`, `profile-rows.js`,
  `profile-view.js`): one row per matter, with its value; each opens beside the list. The one that is open is in the
  address, `?ver=menu|puesto|permisos|plane|claves|asistente|puestos|guardado`. The marks of before (`#mi-vista`,
  `#ok-s-role`…) lead to the same place. A part that the installation does not have is not named.
- **Ayuda** (`/next/guias/`, `src/render-help.mjs`; `help.js`, `help-model.js`, `help-state.js`, `help-view.js`): the
  answers, the guides, the news, what the person has told and how to connect an assistant. `?ver=novedades` and
  `?ver=problemas` are the news and the problems; `#pedir` opens the form to ask for a tool, which is an issue whose
  title begins «Herramienta: »; `#crear`, `#ver=…`, `#admin` and `?tipo=…` of Incidencias keep their meaning.
- **`/next/noticias/` and `/next/incidencias/`** answer `302` to those two views, with the query string kept
  (`IN_HELP` of `src/frame-entry.mjs`). Without a session the sign-in comes first and keeps the address.
- **Only in the example, with nothing behind in the BFF:** the order of the menu in an installation with one
  application (`menuDesk`) and the access keys kept in memory (`keyDesk`), both in `deploy/example/profile-data.mjs`.

## Herramientas (the gallery)

Decided on 17-11. One address, `/next/herramientas/` (`toolsPage` in `src/render-frame.mjs`, `tools.js`,
`tools-model.js`): the team tools this person may use, and how to make one. It has no usual address: it
is in `FRAME_OWN` of `src/frame-pages.mjs`. It writes nothing.

- **Menu.** «Herramientas» (it was «Galería») is the first entry of its group, for the team and never for a guest, wherever
  the installation serves team tools (`capabilities.herramientas` of the session): `menuFor` adds it with
  `gallery: true` when `pages.js` has the page. It does not wait for the person to have a tool, because it is where
  a person finds out how to make one; it is not a section of the role matrix and no view moves it.
- **One read, the menu's own:** `GET /api/herramientas/v1` (`oiksys-herramientas.menu.v1`). The BFF decides which
  tools the person may use; the page lists those by title, each with its description and «Abrir». A tool whose
  address is not a tool's (`/m/<name>/`) or that has no title is left out, as in the menu. 401 is the frame's
  «sesión terminada»; 404 says the installation has no team tools; any other failure says so with «Reintentar».
  With no tool the page says who gives them; it never lists a tool the person may not use.
  Each tool's title is an `h2` (`.ok-item-title` keeps its size), as «Crea la tuya» is: the page has one `h1` and
  no heading level is skipped.
- **«Crea la tuya»** is fixed text of the build: four steps and, when the installation names its kit
  (`devkitUrl` of `content/site.json`, an https address), a link to it that opens outside the portal. It is
  `hidden` in the markup and the script shows it to the team, never to a guest.
- Areas declared by a tool and tool blocks (`area`, `bloques[]` of `oiksys-modulo.v1`) are not part of this page yet.

## A page of a module

A module keeps serving its own page, and links the frame instead of bundling it:

```html
<head>
  <script src="/_frame/v1/pre.js"></script>
  <link rel="stylesheet" href="/_frame/v1/tokens.css">
  <link rel="stylesheet" href="/_frame/v1/frame.css">
  <script type="module" src="/_frame/v1/mount.js"></script>
</head>
<body class="ok">
  <main data-ok-frame data-ok-current="ads">…the module's content…</main>
</body>
```

- `mount.js` loads the bridge, which inserts the frame before the host and adds `.ok-sheet` to it. The host stays
  where the module put it, with its content, focus and handlers intact. `data-ok-current` names its menu entry.
- **The host is any element.** It is `<main>` only when the content brings no `<main>` of its own; a module whose
  screens each render theirs (Anuncios) uses a `<div data-ok-frame>`, so the page keeps one `<main>`.
- **The module does not depend on the frame.** If `frame.json` or the session cannot be read, the content stays, the
  host gets `data-ok-frame-error` and a plain link to Inicio; a notice about the session goes above the content,
  never in its place.
- **No module logic enters the shell, and no shell logic enters the module.** The module adopts the frame in its own
  release; its previous slot keeps the page that links `oiksys-shell.v1`, so it rolls back alone.
- The module's own styles use the tokens and the `.ok-*` components; they do not redefine either.

## The bridge

Both `mount.js` and `/_shell/v1/shell.js` use the same bridge. The latter remains available to existing modules.
Neither entry runs inside another page. The connector consent page has no host. A team tool runs inside the box
of [oiksys-caja.v1](oiksys-caja-v1.md), whose outer page already has the person's frame.

- **One request for the menu.** The bridge reads `/_frame/v1/frame.json?current=<entry>` with the session and no
  caching. The entry comes from `data-ok-current` or the shell's `data-oiksys-module`. With neither attribute it
  sends `?path=<pathname>` (no query or fragment). The server matches only an entry the person may open. It writes
  the same first six entries and footer, first four tabs and Todo, title and account menu as the portal. A page
  outside the shortcuts is under Todo. An unknown entry gets no extra link and uses the module's heading as text.
- **Personal and complete.** The response is always `private, no-store`, including errors. A guest receives no menu.
  Search uses the same catalogue. There is no second request for the session, roles or tools to assemble the menu.
  A page kept for Back is hidden and reloaded on return. Signing out in another tab also reloads the page.
  A background tab hides its frame. On return it checks the menu and catalogue again before showing them.
  A change reloads the page and a failed check leaves only the module and its way home.
- **One additional sheet.** A frame page loads `work.css`, a shell page `bridge.all.css`. The bridge starts the
  shared controls in `.ok.ok-work.ok-bridge`. On a shell page this is the first child of `[data-oiksys-shell]`,
  which gets `data-ok-bridge`. The module keeps its own content, styles, scripts, release and rollback.
- **Failure leaves the module usable.** If the response, sheet, markup or startup fails, the bridge removes its
  additions and listeners. The entry marks the host with `data-ok-frame-error` or `data-shell-error` and gives
  a link to Inicio. A session notice goes above the content, including any error the module is already showing.
- **The content takes the look of the frame, from its first paint.** The properties the module's
  stylesheets paint with (`--ox-*` of `/_shell/v1/shell.css` and the older names of `/styles.css` and `/nexo-ui.css`:
  grounds, surfaces, lines, text, the main action, states, focus, shadows, corners, the font, and what a chart draws
  besides its series: grid, axis, reference, cursor and the one-series line and area) get the values of the frame's
  tokens, on `<body>`, in the person's theme and mode. There is one mapping, `src/frame-first-paint.css`: the build
  (`src/frame-first-paint.mjs`) appends to the served `/_shell/v1/shell.css` a block with
  `tokens.css` itself, every rule keyed on `:root[data-ok-look="next"]`, and then the mapping, on
  `:root:root:root[data-ok-look="next"] body` (it outweighs `:root[data-theme="dark"] body.ox`, in that sheet
  and in the copy a tool brings in its own stylesheet). To the served `/_shell/v1/pre.js` it appends the frame's own
  built `pre.js`: `data-ok-theme` and `data-ok-mode` are set by the same code as on a
  page of the frame, and the module's light or dark follows (`data-theme` takes the value of `data-ok-mode`, there
  and again on every `oiksys:theme`). So nothing changes colour or font when `bridge.all.css` arrives.
  Sizes, spacing, the colours of a chart's series (`--ox-chart-1` to `-5`) and any colour a module writes
  as a literal are the module's.
- **A module that says nothing of its looks is born with that of OikSys.** The own values of `/_shell/v1/shell.css`,
  the ones that count where the build puts nothing after them (the kit, a tool on its own, the pages of the
  connector), are those of the theme `oiksys`, light and dark: `tests/frame-tokens.test.mjs` compares them one by one.
- **Two attributes, two meanings.** `data-ok-frame="next"` says «the rail is coming»: `/_shell/v1/pre.js` sets it on a
  page that is not inside another. `data-ok-look="next"` says «paint with the frame's
  look»: the appended `pre.js` sets it together with theme and mode, and the first-paint block is keyed on it.
- **Inside a team tool.** A tool's document runs in a frame of opaque origin (`oiksys-caja.v1`): no storage and no
  rail. The box's script gives that frame the name `ok:frame=next;theme=<id>;mode=light|dark` with the look of its own
  page, and the appended `pre.js` reads `window.name` only in a framed document whose storage is closed, and only if
  it is exactly that form with a theme of the frame's list: it then sets the look, that theme and that mode, and no
  `data-ok-frame`. Any other name: the tool paints with the own values of the shell, in light unless the device is in
  dark. The name is read once, so a tool that writes its own `window.name` changes nothing.
  **Limit:** a change of theme or mode made while the tool is open reaches it when the page is loaded again.
- **Layout from first paint.** The build appends `bridge.css` to both `frame.css` and the shell sheet. Module hosts
  reserve room for the 14 rem side menu and 3.5 rem header on desktop, or the two-row header and bottom bar on
  a phone, including safe areas. The header is present with or without search. No storage hint or placeholder
  bars are needed. A failed mount releases the space.
- **The button of `/styles.css`.** `.btn` inside `.ox-main` takes the declarations of the
  frame's button (`.ok .ok-btn`: height, shape, type, colours): `.btn` is the primary one and `.btn-outline` the plain
  one. The rules are in the first-paint block.

## Pages with something of their own

- **Incidencias is a page of the frame** (`/next/incidencias/`, `src/render-frame-issues.mjs`; listed in `pages.js`
  and built only where the installation has Incidencias). The document is the frame's (`data-ok-current="incidencias"`) with one host, `[data-ok-ix]`;
  `/_frame/v1/issues.js` builds everything else there with the frame's components (no class of its own), and
  `issues-model.js` holds what it decides without the DOM. It uses the API of the module `issues`
  (`/api/issues/me`, `issues`, `issue`, `create`, `admin`, `admin/grant`, `admin/user`,
  `admin/pending`, and `/api/admin/people` for the team), with the CSRF token of the session. A send goes once, with the same `requestId` until it works; a failure keeps what was typed and
  offers to send it again; only a 401 ends the page (`T.frame.noSession`, nothing left to use and nothing asked
  again), a 403 says why and names who to ask (the names of `admins-model.js`, read before the alert is painted, so it is
  said once; the sentence without names when there are none) and no answer or a 5xx offers to retry. The 30 s refresh
  does not repaint a state already on the screen; a «Reintentar» that fails again answers once and keeps the
  focus on its button. What an action did is said in the page (or in
  the open dialog), not in a toast. The links `#ver=<owner>/<repo>/<number>`, `#admin` and `#crear` open that issue, the
  administration and the form.
- **The sheets of the applications and the written guides are pages of the frame** (`src/render-frame-sheets.mjs`): the sheet of each application (`/next/apps/<id>/`, from `/apps/<id>/`) and the two
  written guides (`/next/guias/webs/`, `/next/guias/movil/`). Each is listed in `pages.js` (`app-<id>`,
  `guia-<slug>`); the build fails if `pages.js` names one
  with no renderer. Each is a `frameDocument` with `page.js` and menu entry Aplicaciones or
  Guías: a sheet reads `content/apps.json` (and `content/webs.json`), with its headings in
  `es.js` (`sheets`, and `apps.steps` and `apps.connects`); the copy of the two guides is written in the renderer, on
  the build's side. `tests/frame-sheets.test.mjs` checks that a sheet says all that the catalogue says of its
  application. A sheet is: the crumbs back to Aplicaciones, the icon, name, tagline and host as the heading, and beside
  it what opens the application (`.ok-btn.is-primary`, left out when it would only lead back to the sheet, as CRM's
  «Ver estado»), its guide for Claude and ChatGPT and its video or script in Guías; then four cards two by two
  (`.ok-grid.is-pairs` of `.ok-app-card`): «Qué es», «Para qué sirve», «Cómo se entra» and «Con qué se conecta»,
  the last with what it draws on and how it connects (the facts of «Cómo se conecta», from the architecture model)
  and «Ver el mapa completo», which leads to the application on `/next/conexiones/#app-<id>`. A guide is the crumbs
  back to Guías, its title, lede and the button that opens what it explains (Administrar Webs opens
  `/next/webs/?webs=admin`), then its parts. Every link to a page of the portal is its final address, not the
  usual one.
- **«La interfaz nueva»** (`/next/guias/interfaz/`, `src/render-frame-guide.mjs`) is a written guide for who knew the
  interface of before: where each thing is now. A page like the others (`frameDocument`, `page.js`, menu entry Guías)
  though it is not in `pages.js`: it has no usual address and is no entry of the menu (`INTERFACE_GUIDE` in
  `src/frame-entry.mjs`). It is the first of the written guides
  of `/next/guias/`. Its table «Antes → Ahora» is built from the menu itself
  (`TOP`, `AREAS`, `FOOT` and `HELP` of `menu-model.js`, with the names of `es.js`) beside the groups of the menu of
  before, so an entry added to the menu is a row of the guide; `tests/frame-interface-guide.test.mjs` fails if one
  is missing.
  **It says only what the session has.** A row that is true only for some sessions comes `hidden` in the markup
  and `shell.js` shows it: `data-ok-if="search"` (the search box and its key) when the session says
  `search === true`, and `data-ok-if="views"` («Mi vista» in Mi perfil) when it says `views === true`. `data-ok-if` is
  open to any page of the frame; only `true` shows a row. Nothing outside those rows names the search box, Mi
  vista as if it were there.
- **A video recorded with the interface of before says so.** `content/guides.json` marks it (`"old_interface":
  true`: the tour of the app, Incidencias and the three of Webs) and `/next/guias/` puts one line under its text,
  «Grabado con la interfaz anterior. Dónde está ahora cada cosa: La interfaz nueva», with the link to the written
  guide. A video recorded again loses it.

### Saved addresses

A signed-in user denied access to the local administration panel or Webs receives the frame's static
403 page with a link back to Inicio. A missing Webs installation serves the 404 page. These responses
are private and uncached. They do not load a team menu or the protected page.
The Webs checks also apply to `/webs/` and the page's `index.html` address.

### The stand-in pages

«No disponible» (`/_shell/no-disponible/<section>/`, what the proxy serves with 503 when a module does not answer)
and «sin acceso» (`/_shell/sin-acceso/<module>/`, where the BFF sends a navigation without the permission) keep the
addresses and status codes of `oiksys-shell.v1`. They are documents of the frame (`frameDocument` with `page.js`), so
the person keeps the menu:

- **«No disponible»**: the module's entry as current, one sentence as `.ok-outside-title`, «Reintentar» (the module's
  address) and «Volver a Inicio» in `.ok-standin-actions`, and the link to Incidencias where the installation has it.
- **«Sin acceso»**, for a person of the team: no entry of the menu is current, who gives the permission («Who
  administers») and «Volver a Inicio».
- **«Sin acceso» for a guest** is another file, `next/invitado/sin-acceso/<module>/`, that the BFF serves at the same
  address: with no rail, no script but `pre.js` and no link to a page of the team. Its file is no address of its own.
- Text: `es.js`, `standIn`. Renderers: `src/render-stand-in.mjs`. Tests: `tests/frame-stand-in.test.mjs`.

### Who administers

Seven places tell a person to ask who administers. In Clientes (`clients.js`): the list denied
(`clients.states.deniedNamed`), the empty list (`clients.states.emptyNamed`) and Anuncios denied
(`clients.adsDeniedNamed`); `clients.js` asks only when it draws one of them. Then «sin acceso» (`page.js`, in the sentence marked `data-ok-admins-named`), in Mi perfil → Tu
rol, the sentence under a proposal that waits (`profile.js`), in Mi perfil → «Lo que puedes ver y hacer», the line
that says who gives the permissions (`profile.js`), and the state «Falta conectar tu cuenta de Plane» when
the answer brings no `connect` (`plane-link.js`). All paint the sentence with no names, and then
read `GET /api/bff/v1/administrators` (`oiksys.bff-administrators.v1`) through one model, `admins-model.js`:

- A 2xx answer that follows the contract and has names changes the sentence to one that names them (`standIn.denied.named`,
  `role.waitsNamed`, `role.changeNamed`, `permissions.ledeNamed`, `planeLink.askNamed`; `{who}` from `admins`): one name, «A o B», «A, B o C», and with more
  than three the first three «u otra persona que administra {marca}». Names go in as text.
- Anything else (404 of an older BFF, 401, 403, an empty list, a failure, an answer that is not the contract)
  leaves that sentence and shows no error. A 401 is not treated here: each page already handles its session.
- `profile.js` asks once per page load, and the
  places of Mi perfil that name them (the permissions line, a proposal that waits, the missing Plane link) share
  that one answer; `plane-link.js` asks only when it draws the state without `connect` (never for the one-line blocks).
- Tests: `tests/frame-admins.test.mjs`, `tests/frame-role.test.mjs`, `tests/frame-first-day.test.mjs`, `tests/frame-clients.test.mjs`.

### Semantics

What a screen reader gets, kept by `tests/frame-semantics.test.mjs`:

- Every page under `/next/` has one `<h1>`, heading levels that never skip one, one `<main>`, `lang="es"` and a
  document title of its own, «Página · {marca}». The sheet of an
  application is «Ficha de <name> · {marca}» (`apps.sheetTitle`), since «Webs» and the guides of the MCP and of
  Correo are pages with the same name.
- Landmarks of the frame: the rail is `<aside aria-label>` («Barra de {marca}», `frame.rail`); inside it the menu
  host is `role="navigation"` named «Navegación de {marca}» (`frame.nav`); the links at the foot are a second
  navigation, «Administración de {marca}» (`frame.navFoot`), which `shell.js` names only when the person has any;
  the top bar is `role="banner"`. In the menu, each list after the first is named by what stands above it
  (`aria-labelledby`: the group's label, and for Ayuda its `<summary>`).
- What happens says itself once: a live region is never put around another. In Resultados the report is not a live
  region: one hidden `role="status"` says the client and whether it goes better or worse.

## Resultados

- **The address is what is seen:** `?cliente=` (a `cl_…`, the ID of a project, or `todos`), `desde` and `hasta`, and only
  when they are not the usual ones `antes_desde` and `antes_hasta`, `dato` (the unit), `fuente`, `por` (`channels`, `models`)
  and `serie` (`day`, `week`). It carries dates and not «the last 30 days», so whoever receives it sees the same figures on
  any day. `?periodo=` with a key of Clientes is accepted and turned into its dates. An address that names nobody opens the
  last client and period of this person, which stay in this browser (`ok:results:<person>`) without names or figures.
- **Each part has its permission:** without `results` there is no report, without `paid` there are no ads, alerts or offers,
  and with neither the page says so. The menu shows Resultados only with `results`.
- **What is not known is said:** with readings missing, a change that could be only what is missing has no verdict and no
  colour. Leads and opportunities are never added, nor the leads of the CRM and those of the ads.
- **The alerts are those of now,** whatever period is chosen: they are read without dates.

## Print

Every page of the frame prints as a document: one `@media print` block at the end of `frame.css` (only the rule
that makes `hidden` win comes after it), and nothing in JavaScript.

- **Not printed:** the rail, its scrim, the top bar, «skip to content», every button
  and `<form>`, filters (`.ok-filters`, `.ok-chips`, `.ok-seg`, `.ok-select`, a field that holds only a control),
  the way back to the list and the «Abrir …» line of each block on a client's page (`[data-ok-clients-crumb]`,
  `[data-ok-client-open]`),
  what opens an application or its guides beside the heading of a sheet or a written guide (`.ok-ph > .ok-app-actions`),
  the links beside a heading of Inicio («Ver todas en Plane», «Abrir Anuncios», «Ver todos»: `.ok-h2 > .ok-link`),
  an action repeated on every row («Llevar a proyecto en Plane ↗» of Por clasificar, «Ver entrega en Plane ↗» of Paid
  Media: the paragraph that holds it carries `data-ok-row-action`),
  skeletons, dialogs and a section whose card is a form of switches (the look of Mi perfil). On a page of a module, `bridge.css` keeps the rail and its
  bar off the paper (`.ok.ok-bridge`); a module's own content and a team tool's frame are theirs.
- **Printed:** the page heading and the content, whole: a row held behind «Ver N más» (`data-ok-held`) is hidden by a
  `@media screen` rule only, so paper prints every row of Plan, Estudio and Paid Media and not the button. What the hidden filters chose is said by the page itself:
  Resultados names the client in its `h2` and both periods under it, Plan the month and selected filters above the rows.
- **Always the light palette** of the theme in use: the dark blocks of `tokens.css` are `@media screen`, and the print
  block sets tokens on `.ok` (`--ok-bg` and `--ok-surface-2` take `--ok-surface`, `--ok-shadow` is `none`, `--ok-link`
  is `--ok-fg`). Badges get a border, so status still reads in black and white.
- **The sheet** has no border, padding or radius and takes the paper's width; nothing scrolls (`.ok-table-wrap`,
  tabs and code show whole) and nothing keeps a screen height. A4 is under 60rem: the narrow layout applies.
- **Plan** prints the filtered rows under their headings, with the selected campaign below them if open.
  A row stays together on one sheet.
- **Estudio and Paid Media** print as blocks (`.ok-grid[data-ok-dept]`) that follow one another
  at full width without a card frame, a rule between them, and a block breaks between its pieces, never between its heading and line and the first piece. A block longer
  than a sheet that could not break was pushed whole to the next page, leaving the first with only the heading. A unit of a report (`.ok-report-unit`) is a block too, so the reading of a metric stays
  with its chart. Checked with a real PDF from Chromium, not with the print rules applied on screen, which does
  not paginate.
- **The area cards** (`.ok-area`; no page draws one today) end after their figures, or their one line: the buttons to the
  applications do not print, so a card keeps neither their room nor the line above them, the figures reach the
  card's edge, and a card is not stretched to the height of the one beside it.
- **Folded parts** (`.ok-more`) print open (`::details-content`, where the browser supports it), except a chart's
  table of values: the chart is on the paper.
- **Links** print as text, without underline and without their URL.
- **Pages break** outside a table row, a metric, a card (a whole board and a block of Estudio or Paid Media excepted), a piece, a chart, an item, an
  alert, a state or a folded part that fits on a page; a heading stays with what follows it; table headers repeat. `@page` sets the margins and
  leaves the paper size to the person.

## Versioning

- `v1` may gain tokens, classes and themes, and may change values. A page sees them on reload.
- Removing or renaming a token or a class, or changing what one means, goes to `/_frame/v2/`; `v1` stays while a
  page uses it.
- Font files carry their version in the name, so a new version is a new URL.

## How it is checked

- `tests/frame-tokens.test.mjs`: the four palettes define the same colours and reach AA; fonts exist and are same-origin.
- `tests/frame-css.test.mjs`: the print block (one, the last, hiding the frame and the controls, setting the light
  tokens, adding no class), tried against mutations; every selector of `frame.css` stays inside `.ok` and `tokens.css` only touches the root
  (the check is tried against selectors that escape); components name no theme and no colour; every token used is
  defined; every class and token is named in this document; the sample uses only existing classes and nothing
  inline; `pre.js` resolves theme and mode, also with storage blocked.
- `tests/static-cache.test.mjs`: the frame's scripts and stylesheets revalidate on every load.
- `tests/frame-entry.test.mjs`: the routes with a session and without one, the menu of every role against the role
  matrix, the real BFF serving the entry page, the pages with the menu written and their versioned assets, and
  `frame.json`. `tests/person-menu.test.mjs` and `tests/work-frame.test.mjs`: what the server writes, and the frame in both
  engines. `tests/frame-pages.test.mjs`: the usual addresses.
- `tests/frame-bridge.test.mjs` checks the built entry sheets and mappings. `tests/work-modules.test.mjs` checks
  both entry scripts, layout while the menu arrives, search, sign-out, Back and failure in both engines.
  `tests/tool-frame-look.test.mjs`: the look inside the box of a tool.
- `tests/previous-look.test.mjs`: nothing the portal, the kit, the modules, the connector or this documentation shows
  carries the look the product had before; `tools/start.test.mjs` looks at it in a browser.
- The two pages against a real BFF with synthetic data: `node --import ./test-support/tmp.mjs
  test-support/frame-dev.mjs 4879`, then `http://localhost:4879/next/` (`/__entrar` and `/__salir` switch the session;
  `/__modulo/` is a page as a module would serve it, with the frame mounted by `mount.js`).
- By eye: `node test-support/frame-preview.mjs 4392`, then `http://127.0.0.1:4392/?theme=oiksys&mode=dark`. The
  preview serves a strict same-origin CSP.


## Plan: campaign chain and area queues

The shared stylesheet still provides `.ok-plan-chain` for the four campaign stages, `.ok-plan-area`
for a list of campaigns in one area and `.ok-plan-heading` for its heading.

The agency proposal keeps entry `plan` at `/next/planificador/` with the server-written frame and
the existing installation and role checks. It is read-only. Campaign facts come from
`GET /api/sections/planner?month=YYYY-MM` and its cursors. The separate `my-clients` read supplies
links only (see «Plan links»). A link to the client's pieces uses the `studio` block in the person's
frame and `?proyecto=<plane_project_id>`. A work item opens in Plane only if its path belongs to
the installation's workspace.

**Mes** groups campaigns by client, urgent work first, and identifies missing cycles. On a phone
the list groups by urgency, naming the client on each row. A wide row includes all four steps and
the previous month's leads where Plane identifies a predecessor. Other previous campaigns have
their own rows. Opening a row shows the steps, alerts, order, continuity and results beside the
list or over it on a phone. Arrows or J and K move between rows. Enter opens the campaign and
Escape closes it and returns focus.

**Addresses.** `month`, `proyecto`, `show`, `vista=accounts|studio|paid` and `#campaign-<work_item.id>`
preserve the selection across Back, Forward and refresh. Only a change of month or «Actualizar»
reads the month again. Choices push an entry when they change. The old `dealer` maps to the project,
`#campaign-previous-<id>` still opens a row, and `?vista=areas` is replaced by the person's area
(Cuentas by default). Other views open Mes. The sector-specific `brand`, `model` and `type`
filters are retired. Unrelated query parameters survive. Both Mes and the queues use the same
project and status filters. «Sin publicar» requires zero linked ads and excludes cancelled items.

**The read.** `nexo-planificador.v1` supplies one root per campaign, its native state and creative
phase, offer and legal status, ad counts and Analysis groups. The four steps are offer, legal
texts, principal piece and publication. Only `phase=production` establishes approval. Native
completion alone establishes only completion. The page neither counts children nor infers approval
from names. Active and paused ads both establish publication. Missing ad data cannot establish
a delay or a need to publish. The panel shows each results group in its currency, keeping missing
and empty readings distinct. A sum requires complete, comparable euro groups with one lead
definition and origin. The page merges up to 20 pages by root ID. With cursors left, counts are
lower bounds, there is no monetary total and an empty queue describes only the pages read.

**Timing.** Only the example adds optional `due_date: YYYY-MM-DD|null` (planned launch) and
`assignees: [{id, display_name}]` on visible roots. Dotted labels explain this dependency. Without
these fields no date or person is inferred. An explicit null date means «Sin fecha». Relative to
the server's `today`, an unpublished campaign is late after its launch day or when the offer
has expired according to Plane. It is at risk on launch day, within three days if preparation
remains, or in the last seven days of an offer. Cancelled campaigns are excluded.

**Area queues** use the selected month only. A campaign may need several tasks, but counts once
per area with work to do. Waiting on another area is shown separately and excluded from that count.

- Cuentas handles missing, undated and expired offers and reported legal problems.
- Estudio prepares or reviews the piece, including checking approval after native completion. It
  waits for a missing offer and has no preparation task once ads are linked.
- Paid Media handles approved pieces with zero linked ads (waiting if Cuentas still has checks)
  and active ads with expired offers.

Tests for this proposal are in `tests/frame-plan*.test.mjs`. No production API or migration changes.

## Installations with optional services

`GET /auth/session` may add `installed: {plane: boolean, correo: boolean, vault: boolean}`. The BFF takes these values from `site.json` at startup. The object is omitted for a fully configured installation, preserving the original v1 response. Its absence keeps the original menu and link rules. A network failure, missing session or denied request never changes these flags.

| State | Evidence | Behaviour |
|---|---|---|
| Absent | `installed.plane === false` | No Plane navigation, credentials, project queries, missing-link notices or retry controls. Plane sign-in, project sections and my-pieces return 404 |
| Denied | A current permission check refuses the person | Keep the restricted section out of navigation. The protected call denies access |
| Disconnected | Plane is installed and the BFF reports `plane_connected: false` or `409 plane_link_required` | Offer the connection only when the BFF allows it |
| Temporarily unavailable | A configured source fails or returns 503 | The source remains installed. Data is unknown, and a retry is possible |

Without Plane, `GET /auth/metodos` returns `{"plane":false,"propio":true,"unico":true}`. Inicio shows the team's available shortcuts and [their clients](oiksys-bff-my-clients-v1.md). Clientes uses that same list to resolve a client reference. A guest receives [the page of a guest](#the-page-of-a-guest), with sign-out and no internal reads. The BFF serves the administration page at `/equipo/` when it is a section of the installation. The page and all writes require the current session’s management capability. The additive `capabilities.invitations` boolean in this mode indicates whether the invitation gateway is configured.

Under Administración → Permisos, a local administrator can add a client to the registry and grant the `clientes · leer` permission to a role or person. A global grant includes new clients. Reading a directory entry grants no application data. The panel keeps existing grants editable even when a module was removed.

With an incomplete service set, the frame omits the combined application guides and connection catalogue. The remaining links come from the installed sections, current session and permitted tools. A missing `correoUrl` suppresses mail preferences. A missing `vaultUrl` removes password manager instructions. No link is inferred from an error.
