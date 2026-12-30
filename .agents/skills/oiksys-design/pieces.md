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

## What the frame lacks

Copy what you use into the sheet of the page, with a prefix of its own instead of `x-`. The first page that stays moves them to `public/_frame/v1/` and to its contract, and takes them out of here.

```css
/* The page: groups far apart. Two unequal columns at the top. */
.x-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ok-sp-7); font-size: var(--ok-t-lead); line-height: var(--ok-lh-body); }
.x-top { display: grid; grid-template-columns: minmax(0, 2fr) minmax(15rem, 1fr); gap: var(--ok-sp-6); align-items: start; }
.x-h { margin: 0 0 var(--ok-sp-3); font: 650 var(--ok-t-title) / 1.3 var(--ok-font); }

/* The lead: soft, or .is-full. Without a picture, .is-words. */
.x-lead { display: grid; grid-template-columns: minmax(0, 17rem) minmax(0, 1fr); gap: var(--ok-sp-6); align-items: center; padding: var(--ok-sp-5); border-radius: var(--ok-r-sheet); background: var(--ok-accent-soft); color: var(--ok-fg); }
.x-lead.is-words { grid-template-columns: minmax(0, 1fr); }
.x-say { margin: 0 0 var(--ok-sp-3); font: var(--ok-head-weight) clamp(2.25rem, 4.2vw, 5.5rem) / 1.02 var(--ok-font-head); font-stretch: var(--ok-head-stretch); letter-spacing: var(--ok-head-tracking); text-wrap: balance; }

/* The work: its picture, or its frame when there is none. */
.x-shot { display: block; width: 100%; height: auto; border-radius: var(--ok-r-card); outline: 1px solid rgb(127 127 127 / .2); outline-offset: -1px; background: var(--ok-surface-2); }
.x-noshot { display: grid; align-content: end; gap: var(--ok-sp-1); padding: var(--ok-sp-3); color: var(--ok-fg-2); font-size: var(--ok-t-body); }
.x-noshot b { color: var(--ok-fg); font-size: var(--ok-t-title); line-height: 1.2; }
.is-4x5 { aspect-ratio: 4 / 5; }
.is-1x1 { aspect-ratio: 1; }
.is-9x16 { aspect-ratio: 9 / 16; }
.is-16x10 { aspect-ratio: 16 / 10; }
.x-tiles { display: flex; gap: var(--ok-sp-4); align-items: start; margin: -.375rem; padding: .375rem; list-style: none; overflow-x: auto; scroll-snap-type: x proximity; scroll-padding: .375rem; }
.x-tile { flex: 0 0 auto; scroll-snap-align: start; }
.x-tile a { display: grid; gap: var(--ok-sp-2); color: inherit; text-decoration: none; }
.x-tile .x-shot { width: auto; height: 15rem; }
.x-tile small { color: var(--ok-fg-2); font-size: var(--ok-t-body); }
.x-tile a:hover .x-shot { outline: 2px solid var(--ok-accent); }

/* The same work on a computer: rows that fill the width, one height in each, nothing cropped. --r is width / height, one class for each. */
.x-wall { display: flex; flex-wrap: wrap; gap: var(--ok-sp-5) var(--ok-sp-4); }
.x-wall::after { content: ""; flex: 8 1 0; }
.x-wall > * { flex: var(--r) 1 calc(var(--r) * 10.5rem); min-width: 0; max-width: calc(var(--r) * 20rem); }
.x-wall .x-shot { aspect-ratio: var(--r); }

/* What waits stays beside what is open. The list is as high as the window. */
.x-beside { display: grid; grid-template-columns: minmax(0, 1fr) clamp(20.5rem, 25.8vw, 27.5rem); gap: var(--ok-sp-5); align-items: start; }
.x-stay { position: sticky; top: 0; height: 100vh; overflow: auto; }

/* A sentence beside its face or its sign, and a row of buttons. */
.x-who { display: flex; align-items: center; gap: var(--ok-sp-3); margin: 0 0 var(--ok-sp-4); }
.x-who > :first-child { flex: none; }
.x-do { display: flex; flex-wrap: wrap; gap: var(--ok-sp-3); }

/* A person, and an agent with the face of its person on the corner. */
.x-face { display: inline-grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 50%; object-fit: cover; background: var(--ok-accent-soft); color: var(--ok-on-accent-soft); font: 650 var(--ok-t-body) / 1 var(--ok-font); }
.x-lead .x-face { background: var(--ok-surface); color: var(--ok-fg); }
.x-agent { position: relative; display: inline-grid; place-items: center; width: 2.25rem; height: 2.25rem; margin: 0 .5rem .5rem 0; border-radius: var(--ok-r-ctl); background: var(--ok-accent); color: var(--ok-on-accent); }
.x-agent > svg { width: 1.6rem; height: 1.6rem; fill: currentColor; }
.x-agent > .x-face { position: absolute; right: -.5rem; bottom: -.5rem; width: 1.375rem; height: 1.375rem; font-size: .625rem; box-shadow: 0 0 0 2px var(--ok-surface); }
.x-change { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ok-sp-4); margin: 0 0 var(--ok-sp-4); padding: var(--ok-sp-4); border: 1.5px dashed var(--ok-line-strong); border-radius: var(--ok-r-card); background: var(--ok-surface); color: var(--ok-fg); }
.x-change dt { color: var(--ok-fg-2); font-size: var(--ok-t-body); }
.x-change dd { margin: 0; }

/* A figure that is the content. */
.x-fig { margin: 0; font: 700 3rem / 1 var(--ok-font); font-variant-numeric: tabular-nums; letter-spacing: -.03em; }

/* The full blue is only for light: in dark the lead keeps its soft ground. */
:root:not([data-ok-mode="dark"]) .x-lead.is-full { background: var(--ok-accent); color: var(--ok-on-accent); }
:root:not([data-ok-mode="dark"]) .x-lead.is-full .ok-btn { border-color: currentColor; background: transparent; color: inherit; }
:root:not([data-ok-mode="dark"]) .x-lead.is-full :is(.ok-btn.is-primary, .x-agent) { border-color: transparent; background: var(--ok-on-accent); color: var(--ok-accent); }
/* Links and the ring of the keyboard are blue too: on the blue they would not be seen. */
:root:not([data-ok-mode="dark"]) .x-lead.is-full a:not(.ok-btn) { color: inherit; text-decoration-color: currentColor; }
:root:not([data-ok-mode="dark"]) .x-lead.is-full :focus-visible { outline-color: var(--ok-on-accent); }

@media (max-width: 52rem) {
  .x-page { gap: var(--ok-sp-6); }
  .x-top, .x-lead, .x-change, .x-beside { grid-template-columns: minmax(0, 1fr); }
  .x-stay { position: static; height: auto; }
  .x-lead { gap: var(--ok-sp-4); padding: var(--ok-sp-4); }
  .x-lead .x-shot { width: auto; max-width: 100%; max-height: 20rem; }
  .x-tile .x-shot { height: 12rem; }
}
```

The lead, and a tile without a picture:

```html
<section class="x-lead is-full">
  <img class="x-shot" src="…" width="1080" height="1350" alt="Cartel con un roscón visto desde arriba">
  <div>
    <h2 class="x-say">El cartel de Reyes es para mañana</h2>
    <p class="x-who"><span class="x-face" aria-hidden="true">N</span> <span>Nora espera tu respuesta desde ayer.</span></p>
    <p class="x-do"><a class="ok-btn is-primary" href="…">Verlo en grande</a></p>
  </div>
</section>

<ul class="x-tiles">
  <li class="x-tile"><a href="…"><span class="x-shot x-noshot is-9x16"><b>Historia de la inauguración</b> Vídeo · Sin vista previa</span></a></li>
</ul>
```
