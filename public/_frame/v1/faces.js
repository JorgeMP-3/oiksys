// OikSys frame v1 · who somebody is, drawn: a person is a circle with their photo, or with their initials, and an agent is a square
// with the agents' piece of the mark and the small face of its person. The name goes beside it, in words: here nothing is said aloud.
// Its styles are in pieces.css.
import { html, nothing, svg } from "./lib/lit-html.js";
import { Directive, directive } from "./lib/directive.js";
import { keyed } from "./lib/directives/keyed.js";

/** The first letter of the first two words, as the server writes them in the frame (src/frame-person.mjs). */
export const initialsOf = (name) => String(name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");

// The one of brand/oiksys-mark-small.svg.
const PIECE = svg`<path d="M63.14,3.82c9.59,2.72 17.95,8.35 24.08,15.87c-1,0.18 -2,0.37 -3,0.56c-5.59,1.08 -11.04,0.84 -15.83,4.52c-6.26,4.82 -8.61,13.98 -9.99,21.38c-1.76,9.4 -1.95,19.14 -4.65,28.35c-1.17,3.97 -3.16,7.53 -5.07,11.17c-1.95,3.74 -4.35,7.48 -8.24,9.45c-1.01,0.51 -2.14,0.87 -3.32,1.13c-9.7,-2.69 -18.16,-8.36 -24.35,-15.95c1,-0.18 2,-0.36 3,-0.56c5.4,-1.05 10.52,-0.86 15.28,-4.12c5.16,-3.54 7.69,-10.34 9.26,-16.14c3.5,-12.9 2.04,-27.62 8.15,-39.74c2.71,-5.37 5.42,-12 11.09,-14.87c1.06,-0.54 2.35,-0.82 3.58,-1.06z"/>`;

/**
 * @param {{ id?: string, name?: string, photo?: { src: string, width: number, height: number } | null } | null} person
 * @param {"s" | "m" | "l"} [size]  24, 36 or 48 px
 */
export const face = (person, size = "m") => html`<span class="ok-face is-${size}" aria-hidden="true">${initialsOf(person?.name)}${!person?.photo ? nothing
  // A photo that has just been taken away is no longer served: the initials are under it.
  : keyed(person.photo.src, html`<img src=${person.photo.src} width=${person.photo.width} height=${person.photo.height} alt="" decoding="async" @error=${(event) => event.target.remove()}>`)}</span>`;

/** The agent of `person`. */
export const agentFace = (person, size = "m") => html`<span class="ok-agent is-${size}" aria-hidden="true"><svg viewBox="22 -3 72 106">${PIECE}</svg>${face(person, "s")}</span>`;

/** Properties that the styles read, one for each name: the content policy takes no `style=`. */
export const given = directive(class extends Directive {
  render() { return nothing; }
  update({ element }, [values]) { for (const [name, value] of Object.entries(values)) value == null ? element.style.removeProperty(name) : element.style.setProperty(name, value); return nothing; }
});
/**
 * The logo of a client, whole in a square. Without one, its initial over its colour, or over the one of OikSys.
 * @param {{ name: string, logo?: { src: string, width: number, height: number, on: "light" | "dark" | "any" } | null, colour?: { value: string, ink: string } | null }} client
 * @param {"s" | "m" | "l"} [size]  28, 48 or 84 px
 */
export const logo = ({ name, logo: own, colour }, size = "m") => (own
  ? html`<span class="ok-logo is-${size}" data-on=${own.on} aria-hidden="true"><img src=${own.src} width=${own.width} height=${own.height} alt="" decoding="async"></span>`
  : html`<span class="ok-logo is-${size} is-none" aria-hidden="true" ${given({ "--c": colour?.value, "--i": colour?.ink })}>${initialsOf(name).slice(0, 1)}</span>`);

const GLOW = 6_000;
/** Marks for a moment what somebody has come to see. */
export function glow(place) { place.toggleAttribute("data-found", true); setTimeout(() => place.toggleAttribute("data-found", false), GLOW); }
