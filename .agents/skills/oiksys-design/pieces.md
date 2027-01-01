# Pieces and their CSS

Read it when you write the CSS of a page.

## What there is

The page links `/_frame/v1/tokens.css` and `/_frame/v1/frame.css`, and its root has the class `ok`. The contract lists [every token](../../../docs/contracts/oiksys-frame-v1.md#tokens) and [every component](../../../docs/contracts/oiksys-frame-v1.md#components). A page reads the tokens and defines none. No `style=`, no inline script and nothing from another site: the content policy stops them.

| | |
|---|---|
| Text, in px | `--ok-t-caption` 12, `--ok-t-body` 14, `--ok-t-lead` 16, `--ok-t-title` 18, `--ok-t-h2` 22, `--ok-t-h1` 28, `--ok-t-figure` 32 |
| Space, in px | `--ok-sp-1` to `--ok-sp-7`: 4, 8, 12, 16, 24, 32, 48 |
| Use as they are | `.ok-btn` (`.is-primary`, `.is-quiet`), `.ok-h1` (one in each page), `.ok-badge`, `.ok-table`, `.ok-dialog`, `.ok-input`, `.ok-seg`, `.ok-spark`, `.ok-skel`, `.ok-sr` |
| Avoid as the body of a page | `.ok-item`, `.ok-list`, `.ok-app-card`, `.ok-card`, `.ok-metrics` and `.ok-label`: they made every screen the same |

## What Inicio and the page of a client left made

Since 30 December 2026 these are in the frame. A page of the portal uses them as they are; [the contract](../../../docs/contracts/oiksys-frame-v1.md#the-bar-at-the-top) says how.

| What | Where |
|---|---|
| The menu in a bar at the top, over the columns of the page | `workDocument({ bar: true, ground })`; the page gives `--ok-topbar-cols` |
| A person, an agent with the face of its person | `face()` and `agentFace()` of `faces.js`: `.ok-face`, `.ok-agent` with `.is-s`, `.is-m`, `.is-l` |
| The mark of an application | `icon()` of `work-controls.js` in `.ok-programs-sign`, which is already quiet in dark |
| The logo of a client, or its initial over its colour | `logo()` of `faces.js`: `.ok-logo` with `.is-s`, `.is-m`, `.is-l` |
| One picture, and the work in rows of one height that fill the width | `shot()` and `wall()` of `wall.js`: `.ok-shot`, `.ok-wall` |
| A piece nearly as large as the window, with its answers | `openLayer()` of `layer.js` |
| The lead, what waits beside it, the day, the clients | `home.css` and `home-view.js`: copy its measures, not its classes |
| Who somebody is, still, with the work between them and what is known | `client.css` and `client-view.js`: the same |

The styles of the faces and of the work are in `pieces.css`, which the page links. For a percentage or a proportion there is `vars()` of `set-vars.js`: the content policy takes no `style=`.

- A picture held to a height needs a cell with a height: `grid-template: minmax(0, 1fr) / minmax(0, 1fr)`. Without it, a tall one comes out of its tile.
- What stays under the bar starts at `--ok-topbar-h`.
- What comes late is never put over a row: at the foot of the list.

## What the frame lacks

Copy what you use into the sheet of the page, with a prefix of its own instead of `x-`. The first page that stays moves them to `public/_frame/v1/` and to its contract, and takes them out of here.

```css
/* The page: groups far apart. Two unequal columns at the top. */
.x-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ok-sp-7); font-size: var(--ok-t-lead); line-height: var(--ok-lh-body); }
.x-top { display: grid; grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr); gap: var(--ok-sp-6); align-items: start; }
.x-h { margin: 0 0 var(--ok-sp-3); font: 650 var(--ok-t-title) / 1.3 var(--ok-font); }

/* The lead of a page of an application: soft, or .is-full. Without a picture, .is-words. */
.x-lead { display: grid; grid-template-columns: minmax(0, 17rem) minmax(0, 1fr); gap: var(--ok-sp-6); align-items: center; padding: var(--ok-sp-5); border-radius: var(--ok-r-sheet); background: var(--ok-surface-2); color: var(--ok-fg); }
.x-lead.is-words { grid-template-columns: minmax(0, 1fr); }
.x-say { margin: 0 0 var(--ok-sp-3); font: var(--ok-head-weight) clamp(2.25rem, 4.2vw, 5.5rem) / 1.02 var(--ok-font-head); font-stretch: var(--ok-head-stretch); letter-spacing: var(--ok-head-tracking); text-wrap: balance; }
.x-lead > img { display: block; width: 100%; height: auto; }

/* A sentence beside its face or its sign, and a row of buttons. */
.x-who { display: flex; align-items: center; gap: var(--ok-sp-3); margin: 0 0 var(--ok-sp-4); }
.x-who > :first-child { flex: none; }
.x-do { display: flex; flex-wrap: wrap; gap: var(--ok-sp-3); }

/* What there is now, beside what there would be. */
.x-change { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ok-sp-4); margin: 0 0 var(--ok-sp-4); padding: var(--ok-sp-4); border: 1.5px dashed var(--ok-line-strong); border-radius: var(--ok-r-card); background: var(--ok-surface); color: var(--ok-fg); }
.x-change dt { color: var(--ok-fg-2); font-size: var(--ok-t-body); }
.x-change dd { margin: 0; }

/* A figure that is the content. */
.x-fig { margin: 0; font: 700 3rem / 1 var(--ok-font); font-variant-numeric: tabular-nums; letter-spacing: -.03em; }

/* The strong ground: the blue in light, the night in dark. The token already changes. */
.x-lead.is-full { background: var(--ok-hero); color: var(--ok-on-hero); }
:root:not([data-ok-mode="dark"]) .x-lead.is-full .ok-btn { border-color: currentColor; background: transparent; color: inherit; }
:root:not([data-ok-mode="dark"]) .x-lead.is-full .ok-btn.is-primary { border-color: transparent; background: var(--ok-on-accent); color: var(--ok-accent); }
/* Buttons, links and the ring of the keyboard are blue too: on the blue they would not be seen. */
:root:not([data-ok-mode="dark"]) .x-lead.is-full a:not(.ok-btn) { color: inherit; text-decoration-color: currentColor; }
:root:not([data-ok-mode="dark"]) .x-lead.is-full :focus-visible { outline-color: var(--ok-on-accent); }

@media (max-width: 52rem) {
  .x-page { gap: var(--ok-sp-6); }
  .x-top, .x-lead, .x-change { grid-template-columns: minmax(0, 1fr); }
  .x-lead { gap: var(--ok-sp-4); padding: var(--ok-sp-4); }
  .x-lead > img { width: auto; max-width: 100%; max-height: 20rem; }
}
```

The lead of a page of an application:

```html
<section class="x-lead is-full">
  <img src="…" width="1080" height="1350" alt="Cartel con un roscón visto desde arriba">
  <div>
    <h2 class="x-say">El cartel de Reyes es para mañana</h2>
    <p class="x-who"><span class="ok-face is-m" aria-hidden="true">N</span> <span>Nora espera tu respuesta desde ayer.</span></p>
    <p class="x-do"><a class="ok-btn is-primary" href="…">Verlo en grande</a></p>
  </div>
</section>
```

**Where this guide comes from.** Ideas, not text, of [`frontend-design`](https://github.com/anthropics/skills/tree/main/skills/frontend-design), Anthropic, Apache-2.0, and [`interface-design`](https://github.com/Dammyjay93/interface-design), Damola Akinleye, MIT.
