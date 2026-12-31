// The search of every page (docs/contracts/oiksys-busqueda-v1.md): a button in the bar, and the layer that it opens, which search.js gives life to.
import { esc } from "./render.mjs";

const drawn = (shapes) => `<svg class="ok-ic" viewBox="0 0 24 24" aria-hidden="true">${shapes}</svg>`;
const LENS = drawn('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'), CLOSE = drawn('<path d="m6 6 12 12M18 6 6 18"/>');

/** @param {object} t  the `search` words of es.js. `hidden`: until the page knows that the search is on.
 * `data-ok-piece`: what opens a piece in large. The document says it, with its version: search.js cannot name it, because it stands on the frame that brings the search. */
export const searchBox = (t, { hidden = false } = {}) => `<div class="ok-search-box" data-ok-search data-ok-piece="/_frame/v1/layer.js"${hidden ? " hidden" : ""}>
<button class="ok-search-open" type="button" aria-label="${esc(t.open)}" aria-haspopup="dialog" aria-expanded="false" aria-keyshortcuts="/ Control+K Meta+K" data-ok-search-open>${LENS}<span>${esc(t.open)}</span><kbd aria-hidden="true">/</kbd></button>
<dialog class="ok-search-layer" aria-label="${esc(t.open)}" data-ok-search-layer>
<div class="ok-search">
${LENS}
<input class="ok-search-input" type="text" role="combobox" aria-label="${esc(t.hint)}" placeholder="${esc(t.ask)}" aria-expanded="false" aria-controls="ok-search-list" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="100" enterkeyhint="search" data-ok-search-input>
<kbd aria-hidden="true">Esc</kbd>
<button class="ok-btn is-quiet is-icon ok-search-close" type="button" data-ok-search-close>${CLOSE}<span class="ok-sr">${esc(t.close)}</span></button>
</div>
<div class="ok-search-panel" data-ok-search-panel>
<p class="ok-search-note" role="status" data-ok-search-lead></p>
<div class="ok-search-list" role="listbox" id="ok-search-list" aria-label="${esc(t.results)}" data-ok-search-list></div>
<p class="ok-search-note" role="status" data-ok-search-note></p>
</div>
</dialog>
</div>`;
