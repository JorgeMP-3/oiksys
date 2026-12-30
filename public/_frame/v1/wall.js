// OikSys frame v1 · the work, seen: pieces in rows of one height that fill the width, each one whole and in its own proportion. The page
// says what each one is; here it is only drawn (pieces.css).
import { html, nothing } from "./lib/lit-html.js";
import { Directive, directive } from "./lib/directive.js";
import { repeat } from "./lib/directives/repeat.js";
import { face } from "./faces.js";
import { plain } from "./work-controls.js";
import T from "./es-work.js";

// Nothing is so wide or so tall that it takes a row alone or cannot be seen: beyond this it has ground at its sides.
const LEAST = 0.45, MOST = 2.6, SQUARE = 1;
/** Its width by its height, in the property that the styles read: the content policy takes no `style=`. */
const ratio = directive(class extends Directive {
  render() { return nothing; }
  update({ element }, [picture]) { element.style.setProperty("--r", String(picture ? Math.min(MOST, Math.max(LEAST, picture.width / picture.height)).toFixed(4) : SQUARE)); return nothing; }
});

/** A picture, or its frame when it has none. `whole`: the large file, where it is what leads. */
export const shot = (picture, { whole = false } = {}) => (picture
  ? html`<img class="ok-shot" src=${whole ? picture.src : picture.small} width=${picture.width} height=${picture.height} alt=${picture.alt} loading=${whole ? nothing : "lazy"} decoding="async">`
  : html`<span class="ok-shot is-none">${T.piece.none}</span>`);

/**
 * @param {{ key: string, name: string, picture: object | null, person: object | null, line: string, href: string }[]} pieces  `line`: how it is, in words
 * @param {{ open?: (key: string) => void, large?: boolean }} [o]  `open`: here, and not in its application. `large`: there is nothing beside it
 */
export const wall = (pieces, { open, large = false } = {}) => html`<ul class="ok-wall ${large ? "is-large" : ""}">${repeat(pieces, ({ key }) => key, (piece) => html`<li data-key=${piece.key} ${ratio(piece.picture)}>
  <a href=${piece.href} @click=${(event) => { if (open && plain(event)) { event.preventDefault(); open(piece.key); } }}>
    ${shot(piece.picture)}<b>${piece.name}</b>
    ${piece.line || piece.person ? html`<small>${piece.person?.name ? face(piece.person, "s") : nothing}<span>${piece.line}</span></small>` : nothing}
  </a></li>`)}</ul>`;
