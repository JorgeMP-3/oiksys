# The frame: `oiksys-frame.v1`

The look and the menu of OikSys, as the portal publishes them under `/_frame/v1/`. A module links these files and does not copy them, so a change of the look reaches it on the next load, without building it again. A tool gets the same look through the shell.

This is the promise to modules, tools and whoever installs OikSys. How each page of the portal is made inside is not promised: it is in the code and its tests. A company can call its clients by another word: the [vocabulary of the installation](installation-vocabulary.md).

[What a page links](#what-a-page-links) · [A page of a module](#a-page-of-a-module) · [The bridge](#the-bridge) · [The end of the session](#the-end-of-the-session) · [Themes and modes](#themes-and-modes) · [Tokens](#tokens) · [Components](#components) · [The bar at the top](#the-bar-at-the-top) · [A piece in large](#a-piece-in-large) · [What an application may use](#what-an-application-may-use) · [On paper](#on-paper) · [Addresses](#addresses) · [What the server says](#what-the-server-says) · [Versions](#versions)

## What a page links

This is for a page that the proxy serves directly: a module. **A [tool](oiksys-caja-v1.md) runs in a box that blocks these files,** all but the fonts: it links `shell.css` and `pre.js` of [`oiksys-shell.v1`](oiksys-shell-v1.md), and the menu stays outside, in the page around it.

| File | What it is |
|---|---|
| `/_frame/v1/pre.js` | A classic script, before the stylesheets. It sets theme and mode before the first paint, leaves `oiksysTheme`, and on a page of a module already asks for its frame, and says so if the script of the module does not arrive |
| `/_frame/v1/tokens.css` | The values of the look, `--ok-*`, for every theme and mode, and the fonts |
| `/_frame/v1/frame.css` | The base and the components |
| `/_frame/v1/mount.js` | A module script that puts around the content of the page the frame of the portal: its menu, its band and, on a phone, its tabs |
| `/_frame/v1/module.html` | What `mount.js` reads: the frame as the server writes it for whoever is signed in. Without a session it answers 401, and to a guest, 403 |
| `/_frame/v1/frame.json` | What [the bridge](#the-bridge) reads. Without a session it answers 401 |
| `/_frame/v1/fonts/` | Archivo and JetBrains Mono (SIL OFL), with their version in the file name |
| `/_frame/v1/session.js` | A module, only if the page makes requests with the session of the person: [`ask`](#the-end-of-the-session) |

[Some more](#what-an-application-may-use) can be used to draw people, clients and pieces. The rest of the folder belongs to the pages of the portal: do not link it.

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
- **The host** is the one element with `data-ok-frame`. It becomes the sheet of the page and gets the class `ok-sheet`, so `:not(.ok-sheet)` styles it until then, or if the frame never comes. Use `<main>`, or a `<div>` if the content already has its own `<main>`. `data-ok-current` is the entry of the menu to mark.
- **On a computer the frame is [the bar at the top](#the-bar-at-the-top)** (from 60 rem), with the name of this page lit in it, and under the bar one sheet with its margins. The module changes nothing for that. One that lays out its first screen up to the edges of the window says so in the host:

  | In the host | What it does |
  |---|---|
  | `data-ok-wide` | No sheet and no margins, at any width: the module draws its own. The ground of the page is `--ok-bg` |
  | `data-ok-ground="hero"` | The first half of the bar is over the blue ground: its text is `--ok-on-hero`. The module gives the ground, as below |
  | `data-ok-ground="hero-whole"` | Both halves are over it, with `--ok-hero` already given. From 137.5 rem by 56.25 rem only the first one, because a page has one more column there |

  Its own sheet sets the columns and the grounds of the bar in `.ok-work[data-ok-current="…"]`, with the four `--ok-topbar-*` of [the bar at the top](#the-bar-at-the-top), and only from 60 rem: under that width there is no bar.
- **Until the frame comes** the content is not seen, and in its place there is the shape of the frame. After 4 seconds without it, the content is seen as it is.
- **The title** of the page is in the band, and on a computer in the bar, with the name that the entry has in the menu. A `.ok-ph h1` that says the same is only for a screen reader; one that says something else is seen too.
- **The window scrolls,** not a box inside the page. What the module keeps in sight with `position: sticky` or `fixed` in its own sheets stays free of the frame on a phone: what is at the `bottom` goes over the tabs, and what is `sticky` at the `top` goes down by the height of the clock. Count 3.75 rem for the band, and nothing for the bar of a computer, which goes up with the page. A `<dialog>` goes over everything, and nothing in it is moved.
- **When the person comes back** to a page that was open, the menu is put as it is for them now, without touching the content. If this entry is not theirs any more, the page is loaded again.
- **If the frame fails, the content stays,** without a menu: when `mount.js` cannot read `module.html`, also for lack of a session (401), or the sheet of the frame, the host gets `data-ok-frame-error` and a link to `/`. A session that ends later, with the page open, is [another matter](#the-end-of-the-session): the content goes.
- **A guest** has no menu: the page takes them to `/`, which is theirs.
- **If `mount.js` does not even arrive,** `frame-link.js` shows the hidden link. Each module serves its own copy of that file, the same in all: [`modulos/example/web/frame-link.js`](../../modulos/example/web/frame-link.js), beside a page to copy.
- **If the script of the module does not arrive,** or one that it imports, `pre.js` says so in the host, while it is empty: one line and «Reintentar», which loads the same address again once the script, and every file named beforehand with `modulepreload` that did not arrive either, answers. The frame stays around it. It counts every `<script type="module">` of the page but `mount.js` and `frame-link.js`, without which the module opens. It says nothing of a script that is only slow, nor once `oiksys:session-ended` has been sent; if the session ended between the page and its script, the button leads to the sign-in. It goes away as soon as the module paints something in the host. The module does nothing for it.
- **The styles of a module** read the tokens and use the components. They do not define `--ok-*` nor write a colour by hand.

## The bridge

A page that links the shell ([`oiksys-shell.v1`](oiksys-shell-v1.md)), as the tools of the kit do, does nothing to have the look and the menu of the frame: the shell puts them.

- **What changes.** The menu and the top bar go beside the content. The variables `--ox-*` of the shell take the values of the frame, in the theme and mode of the person, from the first paint: grounds, lines, text, the main action, states, focus, shadows, corners and type.
- The older names of `/styles.css` and `/nexo-ui.css` take them too, and so do the grid, the axes and the single line of a chart. `.btn` and `.btn-outline` inside `.ox-main` become the button of the frame, with its height and padding. `data-theme` on `<html>` follows the mode, also when it changes.
- **What does not.** The content of the page and its scripts, the rest of the sizes and spacing, the colours of the series of a chart (`--ox-chart-1` to `-5`) and any colour written by hand.
- **All or nothing.** If the menu cannot be put, nothing of it stays: the page goes on alone, with `data-shell-error` on its host and a link to `/`. When `frame.json` came and the session has ended (401), or cannot be read (503, no answer), the page keeps the frame, with a notice above the content and a link to sign in again or to try again. A guest is taken to `/`.
- **With the search on,** the top bar also shows on wide screens, and the content starts 3.5 rem lower.
- **Inside the box of a tool** there is no storage and no menu, so the portal gives the look in the name of the browser frame, exactly `ok:frame=next;theme=<theme>;mode=light|dark` ([`oiksys-caja.v1`](oiksys-caja-v1.md)). With any other name the tool keeps the values of the shell. The name is read once: a theme or a mode changed with the tool open reaches it on the next load.

### The stand-in pages

«No disponible» and «Sin acceso» are pages of [`oiksys-shell.v1`](oiksys-shell-v1.md), which says their addresses and status codes. Both keep the menu for the team; a guest gets «Sin acceso» without it. «Sin acceso» names who can give the permission when [`oiksys.bff-administrators.v1`](oiksys-bff-administrators-v1.md) answers with names, and keeps a sentence without names otherwise. In any page, `page.js` puts the names in the sentence of `data-ok-admins-named`, or in that of `data-ok-admins-there` for whoever administers and is not an owner, without their own name. An element with `data-ok-own hidden` is for an owner: they see it instead of that sentence.

## The end of the session

One rule for every page with the frame, by `mount.js` or by the bridge, once the page knows who the person is.

- **What ends it.** A 401 of `GET /auth/session`, and nothing else. It is asked once after any 401 to a request made with `ask`, because a module answers 401 of its own and so does a list of the portal that Plane refuses. The reads of the frame and of its pages use `ask`; the health of the modules and signing out do not. Any other status, or no answer, never ends it: it is the failure of whoever asked.
- **A page of a module** has the same rule as the pages that the server writes for the person, and leaves nothing on screen: it empties itself whole, the content of the module included, and loads again. The sign-in says why and leads back ([`oiksys-work.v1`](oiksys-work-v1.md#the-frame-around-it)).
- **What stays on screen with the bridge.** The mark, «Tu sesión ha terminado» and «Entrar de nuevo», with the focus. Taken out of the document, not only hidden: the menu, the name of the person, the search box with what was typed and found, every dialog, open or closed, and **the content of the module**. The title of the page goes back to the one it opened with.
- **What was on its way** gives no answer and no failure, and `ask` sends nothing else.
- **The way back** is the same address. Its query and fragment wait in this tab, in `ok:place` of `sessionStorage`, and `pre.js` puts them back once. Without storage, the page opens without them, and so does the Inicio that `shell.js` draws.
- **Somebody else signs in,** or signs out, on another tab of the same browser: the page of a module that was open is emptied at once and loaded again, for whoever is there now.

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
| Mark | `--ok-piece-people`, `--ok-piece-agents`, `--ok-piece-apps`, `--ok-wordmark`; `--ok-logo-ground` (behind the logo of a company that is only seen on a light ground, in both modes) |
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
| Tool review | `.ok-tools-review`, `.ok-tool-decision`, `.ok-tool-history` | On a wide screen keep the trial and decision beside the expandable version history |
| Section and card | `.ok-section`, `.ok-card` (`.is-sunk`), `.ok-cols`, `.ok-grid` (`.is-pairs`, `.is-fill`), `.ok-block`, `.ok-app-card` with `.ok-app-head`, `.ok-app-ic`, `.ok-app-more`, `.ok-app-actions` | A card does not go inside another |
| Figure | `.ok-metrics` (`.is-strip`), `.ok-metric`, `.ok-figure` (`.is-unknown`), `.ok-delta` (`.is-good`, `.is-bad`), `.ok-pace` on `<progress>` (`.is-over`), `.ok-num`, `.ok-notice` (`.is-hot`) | An unknown figure is «—» with `.is-unknown`, never zero. Good or bad is also said in words |
| Table | `.ok-table-wrap`, `.ok-table` (`.is-dense`, `.is-rows`, `.is-text`), `.is-num` | Headings with `scope`. The wrapper scrolls sideways and takes the focus. With `.is-rows` each row is a block on a phone: its cells need `data-ok-label` and the roles of a table |
| Status and notice | `.ok-badge` (`.is-accent`, `.is-good`, `.is-bad`, `.is-warn`, `.is-info`), `.ok-dot` (`.is-bad`), `.ok-alert` (the same as the badge) | Always with text: a colour alone is not enough |
| List | `.ok-list` (`.is-plain`), `.ok-item` (`.is-now`, `.is-late`, `.is-link`, `.is-read`), `.ok-item-title`, `.ok-item-go`, `.ok-feed` (`.is-people`, `.is-unread`), `.ok-feed-link`, `.ok-avatar`, `.ok-count` | |
| Text | `.ok-prose` (published), `.ok-doc` (a document inside a page), `.ok-copy` (an address and its button), `.ok-facts` on `<dl>`, `.ok-more` on `<details>` | |
| Chart | `.ok-report`, `.ok-report-unit`, `.ok-chart` on `<figure>`, `.ok-chart-grid`, `.ok-chart-now`, `.ok-chart-before`, `.ok-legend` (`.is-now`, `.is-before`), `.ok-spark`, `.ok-track` (`.is-done`, `.is-now`, `.is-stopped`) | It also gives its values in a table or in words |
| Board | `.ok-boards`, `.ok-board`, `.ok-board-h`, `.ok-board-row`, `.ok-board-cols`, `.ok-board-who`, `.ok-board-cell` (`.is-prev`), `.ok-board-when`, `.ok-piece` (`.has-alert`), `.ok-piece-alert`, `.ok-piece-tags`, `.ok-piece-kpis`, `.ok-piece-foot` | An alert is a sentence, not only a border |
| Video | `.ok-videos`, `.ok-video` (`.is-featured`), `.ok-video-poster` (`.is-soon`), `.ok-video-len`, `.ok-video-body`, `.ok-chapters` | The poster is a `<button>`. Nothing of the video loads before it is pressed |
| Dialog | `dialog.ok-dialog`, `.ok-dialog-h`, `.ok-dialog-b`, `.ok-dialog-f` | Opened with `showModal()`. In a page with the frame, when any `<dialog>` opens or closes, the second of two quick presses in the same place does nothing on what is now there |
| States | `.ok-skel` (`.is-figure`), `.ok-loading`, `.ok-state` (`.is-center`) | Loading, empty, failed and denied are four states, each with its text |
| Helpers | `.ok-sr` (only for a screen reader), `.ok-ic` (an icon), `.ok-label` | |

**Made for the portal.** The menu and the portal's own pages use these. They are promised like the others, but a module does not need them, except `.ok-sheet`, which `mount.js` puts on its host.

| Where | Classes |
|---|---|
| The menu and the bar | `.ok-app`, `.ok-main`, `.ok-sheet` (`.is-bare`), `.ok-top`, `.ok-top-grow`, `.ok-top-brand`, `.ok-top-me`, `.ok-rail`, `.ok-rail-foot`, `.ok-nav`, `.ok-nav-group`, `.ok-nav-more`, `.ok-me`, `.ok-menu-btn`, `.ok-scrim`, `.ok-skip` |
| The bar at the top | `.ok-topbar`, `.ok-topbar-main`, `.ok-topbar-me`, `.ok-topnav`, `.ok-topbar-own`, `.ok-topbar-day` |
| A person, an agent and the work, seen | `.ok-face` and `.ok-agent` (`.is-s`, `.is-m`, `.is-l`), `.ok-shot`, `.ok-wall` (`.is-large`), of `pieces.css`; `faces.js` and `wall.js` draw them |
| The mark and the company | `.ok-brand`, `.ok-brandset` (`.is-beside`, `.is-above`), `.ok-brand-mark`, `.ok-brand-name`, `.ok-brand-company`, `.ok-company-logo`, `.ok-inst`, `.ok-inst-mark`, `.ok-lockup`, `.ok-wordmark`, `.ok-piece-people`, `.ok-piece-agents`, `.ok-piece-apps` |
| The search | In the bar, `.ok-search-box` and its button `.ok-search-open`. What it opens: `.ok-search-layer`, `.ok-search`, `.ok-search-input`, `.ok-search-close`, `.ok-search-panel`, `.ok-search-list`, `.ok-search-note` and `.ok-search-option`, each with its picture in `.ok-search-look`: `.ok-search-piece`, `.ok-search-logo`, `.ok-search-letter` (a client without a logo), `.ok-search-face` or `.ok-search-tile`. The markup is one for every page (`src/render-search.mjs`) |
| Search with no matches | `.ok-search-empty` gives the scope of the search and `.ok-search-admin` names whom to ask for access. In `.ok-search-ask`, `.ok-search-places` lists the available destinations with `.is-office` first when present. Choosing one opens `.ok-search-question` with the shared `.ok-fill` form and its `.ok-search-actions` buttons. |
| One page | `.ok-org`, `.ok-area`, `.ok-new`, `.ok-approval`, `.ok-approval-actions`, `.ok-player`, `.ok-plan-heading`, `.ok-plan-chain`, `.ok-plan-area`, `.ok-tray-mine`, `.ok-tray-body`, `.ok-tray-row`, `.ok-tray-mark`, `.ok-tray-what`, `.ok-tray-line`, `.ok-tray-when`, `.ok-tray-actions` |
| The map of connections | `.ok-map`, `.ok-dg`, `.ok-dg-wide`, `.ok-dg-tall`, `.ok-dg-node`, `.ok-dg-center`, `.ok-dg-core`, `.ok-dg-core-label`, `.ok-dg-label`, `.ok-dg-sub`, `.ok-dg-start`, `.ok-dg-edge`, `.ok-dg-dashed`, `.ok-dg-head`, `.ok-dg-flow-number`, `.ok-dg-legend`, `.ok-dg-n` |
| Pages without a menu | `.ok-outside`, `.ok-outside-title`, `.ok-standin-actions` |

## The bar at the top

From 60 rem the bar links Inicio, Clientes and Aplicaciones (`PAGES.all`), then Administración only for those who administer.
An application has its own name lit after the links. The bar includes search where enabled, the company day and notices.
On a phone the same three destinations and search stay in sight at the foot (at the side in landscape), independently of the saved menu.
The top scrolls away. On both sizes the agent and the account open downwards. The face leads to Mi perfil, Avisos on a phone
where Inicio is available, Contar un problema, Ayuda, Administración where allowed, light or dark and sign-out. Updates come only
from what the page has already read. The agent links to Mi perfil (`?ver=agente`). Only opening this menu asks for the person's
[own agent record](oiksys-agent-reads-v1.md) to show up to three recent activities. A read or request has the last time of its
group, a proposal the time it was prepared. Closing the menu discards these rows. When a page already reads the person's
connections, an empty list of active agents leaves the mark outlined and offers to connect one if allowed. An empty record
does not say whether an agent is connected. The phone highlights Aplicaciones inside applications, never for a page of the face.

A page has one sheet under the bar,
with its margins, and what moves is that sheet; with `sheet: false` it has columns of its own, up to the edges of the window, and the window moves.

| What a page may set, on its `.ok-work` | What for |
|---|---|
| `--ok-topbar-cols` | The columns of the bar, the same as the ones of the page: the first is the bar, and the last holds the day and the person |
| `--ok-topbar-ground`, `--ok-topbar-me-ground` | The ground of each half. With `ground: "hero"` the text of the first one is `--ok-on-hero`. The ground comes from the page, and is `--ok-hero` |
| `--ok-topbar-pad` | The space at its sides |

`--ok-topbar-h`, its height, is only read: what stays in sight goes under it. A `<details data-ok-drop>` in the bar closes with Escape, with a press outside
and when another one opens.

## A piece in large

`/_frame/v1/layer.js` opens a piece over the page, nearly as large as the window: the version before and the one of now, who made it, what was asked for and the
answers that its application takes ([`oiksys-work.v1`](oiksys-work-v1.md#answering-a-row-of-an-application)). It is for the pages of the portal, and **it does not
know which page it is in**. It brings its own styles.

```js
import { openLayer, openWork } from "/_frame/v1/layer.js";
await openLayer({ series, at, changed });   // a series, in the order of the page, and the key of the one that opens
await openWork(row, { changed });           // one alone, also one that waits for nobody
```

- **Each one** is what `application-work.js` gives, with `key`, its client, `label` (the application) and `href`: a row of Inicio, or a work of a client.
  Its client may bring its `logo`, as `GET /api/bff/v1/my-clients` gives it; without one it is the first letter of its name. Its words are not said beside its
  picture and its answers: in a list they say how to get here.
- **`changed(key)`** is called when the application has said yes, and never before. The promise ends when the layer closes, with the focus where it was.
- **Six seconds.** An answer is held for six seconds with «Deshacer», and then it is sent. The next answer, closing the page or signing out send it at once.
  With the server busy, what is sent on closing arrives when the next page of that tab has already read. That one reads again two and six seconds after it opens, as when its person comes back to it.
  Closing the layer does not: a page that gives its own `decisions` (`decisions.js`), as Inicio and Clientes do, goes on saying it, with «Deshacer», until the six seconds end.
  Signing out waits for its answer. If the session ends in another tab, or by itself, what waited is dropped before the page is loaded again: nothing is sent without a session, or with the one of somebody else.
  The buttons that decide are off until what a sending needs, the token of the session, has been read: whoever presses and leaves at once loses nothing.
  `back` opens the piece with the words that were taken back.
  Until its application says yes, nobody is told «Aprobada»: what was pressed is there, with «Enviando…». When it says no, the piece takes answers again and the reason is beside them.
- **Once decided, it stays in front** and the next one that waits is a button: it does not come by itself, so a double click decides once.
- **Nobody answers about what they have not seen:** the buttons wait until the whole picture has loaded. If another version comes meanwhile, it is said, and it has to be seen too.
- **A text half written** stays with its piece when somebody passes to another one, closes the layer or loads the page again, as [every draft](oiksys-work-v1.md#the-frame-around-it).
- **It goes with the client.** On coming back to the tab, and every two minutes while it is open, the layer asks for the clients of this person by itself, so it is the same over any page.
  It also asks the application of each one for its small picture, because the client may still be theirs and the application not. A piece whose client is not there any more, or whose application
  answers 403 or 404, closes, and leaves the series if it was not in front. After more than a minute out of sight, so does one that nobody can say is still there:
  the page says it (`reread`), or without a page of its own, the list of clients. One that somebody else has decided, with the client still theirs, stays until they close it.
- **It goes when it is withdrawn.** When the application answers `409` `withdrawn`, its picture, the version before, what was said of it and what they had written go at once. Its name stays, with
  the reason, and the next one that waits is a button. A 403 or 404 for a picture is only of that piece: the others of its client are asked for before they go.
- **Keys:** ← and → pass through the series, the space bar shows the version before while it is held, Intro sends what is written, Ctrl Z takes back, and Esc leaves the words first and then the layer.

## What an application may use

A page that [links the frame](#a-page-of-a-module) can draw the people, the clients and the work as Inicio does. It links the two sheets itself, after
`frame.css`: `mount.js` brings only the styles of the frame. Campañas does.

| From `/_frame/v1/` | What it gives |
|---|---|
| `pieces.css` | `.ok-face`, `.ok-agent` and `.ok-logo` (`.is-s`, `.is-m`, `.is-l`), `.ok-shot`, and `.ok-wall`: rows of one height that fill the width. Each `li` says its proportion, width by height, in `--r`; the height is `--rh` |
| `layer.css` | The look of [a piece in large](#a-piece-in-large), on a `<dialog class="ok-layer ok-work">`: `.ok-layer-top` (`-app`, `-go`, `-shut`), `.ok-layer-see` (`-pics`, `-vs`) and `.ok-layer-side` (`-text`, `-client`, `-due`, `-hist`, `-act`, `-next`), and `.ok-layer-said` over it |
| `faces.js` | `face(person, size)`, `agentFace(person, size)` and `logo(client, size)`, with what [people](oiksys-bff-people-v1.md) and [my-clients](oiksys-bff-my-clients-v1.md) answer |
| `wall.js` | `shot(picture)`: a picture, or its frame when there is none |
| `set-vars.js` | `vars({ "--r": 0.7 })`, on an element of a template: the content policy takes no `style=` |
| `decisions.js` | `createDecisions({ run, ready })` and `sentOnLeaving(decisions, { out })`: six seconds with «Deshacer», one decision at a time, and it is sent when the page is left. `ready` reads what a sending needs, and until `decisions.can()` the buttons that decide are off: nothing is held before |
| `work-frame.js` | Only `leaving`, for that `out`: what has to be sent before whoever signs out has no session |
| `lib/lit-html.js`, `lib/directives/repeat.js` | `html`, `svg`, `nothing`, `render` and `repeat`, to draw what the ones above return |

- **`openLayer()` is not one of them.** It is of the pages of the portal, that do not know the inside of any application. One that has more to show of a piece
  (every version, its original file) draws its own, with these classes, and answers from its own server.
- **The names and the photos are of the portal.** An application has the identifier of a person and of a client. What the portal does not say, it does not
  say either: «otra persona», and no logo.
- **Nothing is «Aprobado» before the server of the application has said so.** `run` gives `{ ok: true }`, or `{ ok: false, problem }` with what is said.
- Fields, classes and sizes are added, and the ones above are not taken away while this is `v1`.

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
| `/next/<page>/` | 302 to the entry page, which comes back here after signing in, without what followed the address. | The page, or 404 if this installation does not have it. The news and the issues answer 302 to their part of Ayuda |
| Saved links to /next/bandeja/ or /next/paid-media/ | 302 to /next/ | 302 to Inicio, including the former ?ver=todo view. The #paid fragment stays in Inicio |
| Any other under `/next/` | 404 | 404 |

A session that turns out to have ended while the page is asked for counts as none.

The usual addresses, those people know and keep (`/`, `/noticias/`, `/apps/crm/`…), answer 302 to their page with the same query, and are the ones to link: **`/` for Inicio, not `/next/`.** `src/frame-pages.mjs` has the list. A guest gets their own page at any of them.

- `/api/`, `/auth/`, `/m/<tool>/` and the addresses of the modules are not in that list. The page of a tool or of a module, without a session, does go to the sign-in, by `/?next=<path>`, and comes back.
- Piezas (including its team view), Plan and Resultados retired on 30 December 2026. Their saved paths under /next/ and their old fragments open Inicio. The query no longer selects a project, month or person.
- Webs, its sheet and its old fragment open Inicio. Its written guide opens Ayuda. [Previously shared previews](nexo-webs-v2.md) show a withdrawal notice on their own host.
- The remaining fragments of the home that came before still lead to their page: `/#perfil`, `/#tus-incidencias`, and `/movil/#cliente`. `/#por-clasificar` stays in Inicio, on the first conversation without a client. They also survive the sign-in, unless the address says another `next`.
- `/#emergencia=<code>` is the [emergency sign-in](../without-plane.md#emergency-sign-in). The page takes the code out of the address and the history, and sends it once, in the body of `POST /auth/callback`.
- Every page of the portal links `/manifest.webmanifest`, so it can be installed. A phone that has it opens `/movil/`, or `/next/` in an installation without Plane. Once installed, `/sw.js` keeps only files with `?v=` that the portal marks as public and unchanging, and is emptied on signing out.

These can be linked and shared. Nothing in an address gives access: the page asks again.

| Address | What it opens |
|---|---|
| `/next/clientes/?cliente=<cl_…>` | The page of a client. The same answer if it does not exist and if the person may not see it. `periodo`: `last_7_days`, `last_30_days`, `month`, `last_month` or `last_90_days` |
| `/next/clientes/?cliente=<cl_…>&texto=<uuid>&version=<n>` | The same page focused on a text it can still show. [Search](oiksys-busqueda-v1.md) may add `desde` and `hasta` to mark a passage |
| `/next/clientes/?cliente=<cl_…>&contacto=<uuid>` | The same page with who to call there. One that is not there any more opens the page, and says nothing |
| `/next/clientes/?buscar=<text>` | The list, filtered, 80 characters at most |
| `/next/clientes/#q=<text>` | The same search by client, contact or phone. The office is separate and its readable texts are searched too |
| `/next/clientes/#nuevo=<name>` | Start registering a client with this name. Administrators only |
| `/next/clientes/#archivados` | Archived clients and recovery. Administrators only |
| `/next/incidencias/#ver=<owner>/<repository>/<number>` | An issue. `#crear`: the form. `#admin`: its administration |
| `/next/noticias/?tipo=<application>` | The news of that application |
| `/next/guias/?tipo=<application>` | The guides of that application |
| `/next/conexiones/#app-<application>` | Its place in the map |
| `/next/perfil/?ver=<part>` | A part of Mi perfil: `menu`, `puesto`, `permisos`, `plane`, `claves`, `agente`, `registro`, `puestos` or `guardado`. The older `#mi-vista` leads to `menu` and `#mi-agente` to `agente` |
| `/equipo/?ver=<view>` | Administración: `puestos`, `registro` or `ajustes`, and without it, the people. `abre=<id>` opens one of its list. The tabs of the page before (`#permisos`, `#altas`…) lead to the same place |

A filter that is not one of these is ignored.

## What the server says

`GET /auth/session` tells the frame what this installation has and what this person may use. A field that is missing is a no, except `installed`.

| Field | It is there when |
|---|---|
| `search: true` | The [search](oiksys-busqueda-v1.md) is on and the person is of the team |
| `views: true` | The [views](oiksys-views-v1.md) are on and the person is of the team |
| `handed_in: true` | The company has a collector of [tools handed in](oiksys-handed-in-v1.md) and the person administers |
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

The portal serves Administración at `/equipo/` if the installation has that section, and `capabilities.invitations` of `/auth/session` says whether invitations can be sent. Without Plane, `GET /auth/metodos` answers `{"plane":false,"propio":true,"unico":true}`.

## Versions

- `v1` may gain files, tokens, components and themes, and change their values. A page sees it on the next load.
- Removing or renaming a token or a component, or changing what it means, is `/_frame/v2/`. `v1` stays while a page uses it.
